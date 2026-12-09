import asyncio
import logging
from uuid import UUID

from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.database import async_session_factory
from app.models import Book, BookChunk
from app.services.chunker import chunk_markdown
from app.services.embeddings import EmbeddingProvider
from app.services.text import build_portuguese_tsvector

logger = logging.getLogger(__name__)


class BookIndexer:
    """Sequential single-worker background indexer for book chunks and ONNX embeddings."""

    def __init__(
        self,
        provider: EmbeddingProvider,
        session_factory: async_sessionmaker[AsyncSession] = async_session_factory,
    ) -> None:
        self.provider = provider
        self._session_factory = session_factory
        self._queue: asyncio.Queue[UUID] = asyncio.Queue()
        self._task: asyncio.Task[None] | None = None

    def enqueue(self, book_id: UUID) -> None:
        """Enqueue a book ID for sequential background indexing."""
        self._queue.put_nowait(book_id)

    def start(self) -> None:
        """Start the single sequential background worker task if not already running."""
        if self._task is None or self._task.done():
            self._task = asyncio.create_task(self._worker_loop(), name="book-indexer-worker")

    async def enqueue_pending_books(self) -> int:
        """Scan for books left in 'pending' status and enqueue them for indexing."""
        async with self._session_factory() as db:
            result = await db.execute(
                select(Book.id)
                .where(Book.embedding_status == "pending")
                .order_by(Book.created_at)
            )
            pending_ids = list(result.scalars().all())
        for book_id in pending_ids:
            self.enqueue(book_id)
        return len(pending_ids)

    async def stop(self) -> None:
        """Stop the background worker task gracefully."""
        if self._task is None:
            return
        self._task.cancel()
        try:
            await self._task
        except asyncio.CancelledError:
            pass
        finally:
            self._task = None

    async def process_book(
        self,
        db: AsyncSession,
        book_id: UUID,
        provider: EmbeddingProvider,
    ) -> bool:
        """Chunk a book, compute embeddings, persist BookChunk rows, and mark book ready."""
        result = await db.execute(select(Book).where(Book.id == book_id))
        book = result.scalar_one_or_none()
        if book is None:
            return False

        chunks = chunk_markdown(book.content_md)
        embeddings: list[list[float]] = []
        if chunks:
            texts = [chunk.content for chunk in chunks]
            embeddings = await asyncio.to_thread(provider.embed_documents, texts)

        await db.execute(delete(BookChunk).where(BookChunk.book_id == book_id))

        for chunk, vector in zip(chunks, embeddings, strict=True):
            db.add(
                BookChunk(
                    book_id=book.id,
                    chunk_index=chunk.chunk_index,
                    heading_context=chunk.heading_context,
                    content=chunk.content,
                    content_tsv=build_portuguese_tsvector(chunk.content),
                    embedding=vector,
                )
            )

        book.embedding_status = "ready"
        await db.commit()
        return True

    async def _worker_loop(self) -> None:
        """Process queued books one at a time to protect 1 vCPU / 4 GB RAM budget."""
        while True:
            book_id = await self._queue.get()
            try:
                async with self._session_factory() as db:
                    await self.process_book(db, book_id, self.provider)
            except asyncio.CancelledError:
                raise
            except Exception:
                logger.exception("Failed to index book %s", book_id)
                try:
                    async with self._session_factory() as db:
                        await db.execute(
                            update(Book)
                            .where(Book.id == book_id)
                            .values(embedding_status="failed")
                        )
                        await db.commit()
                except Exception:
                    logger.exception("Failed to mark book %s as failed", book_id)
            finally:
                self._queue.task_done()
