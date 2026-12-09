import uuid

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.main import app
from app.models import Book, BookChunk, Library, RoomItem, Shelf, User


async def test_pgvector_extension_and_cascade_schema(db_session: AsyncSession) -> None:
    """Verify pgvector extension, full model hierarchy, cascade delete, and GIN/HNSW indexes."""
    # 1. Verify vector extension is installed
    ext_result = await db_session.execute(
        text("SELECT extname FROM pg_extension WHERE extname = 'vector'")
    )
    assert ext_result.scalar_one_or_none() == "vector"

    # 2. Create User -> Library -> RoomItem -> Shelf -> Book -> BookChunk
    user = User(
        email=f"test-{uuid.uuid4().hex[:8]}@example.com",
        password_hash="hashed-secret",
        name="Leitor Teste",
        plan_tier="free",
    )
    db_session.add(user)
    await db_session.flush()

    library = Library(
        user_id=user.id,
        name="Biblioteca Principal",
        room_theme="classic_mahogany",
        lighting_preset="warm_lamp",
        visibility="private",
        share_token=f"share-{uuid.uuid4().hex[:12]}",
    )
    db_session.add(library)
    await db_session.flush()

    room_item = RoomItem(
        library_id=library.id,
        slot_key="wall_left_main",
        item_type="bookshelf",
        style_variant="classic",
        finish_variant="mahogany",
    )
    db_session.add(room_item)
    await db_session.flush()

    shelf = Shelf(
        library_id=library.id,
        room_item_id=room_item.id,
        name="Prateleira 1",
        position_index=0,
        capacity=12,
    )
    db_session.add(shelf)
    await db_session.flush()

    book = Book(
        library_id=library.id,
        shelf_id=shelf.id,
        position_on_shelf=0,
        title="Algoritmos e Estruturas de Dados",
        content_md="# Introdução\n\nEstudo sobre árvores balanceadas e grafos.",
        spine_color="#6b2d26",
        spine_style="classic",
        source_type="manual",
        visibility="inherit",
        embedding_status="ready",
        search_tsv=func.to_tsvector("portuguese", "Algoritmos e Estruturas de Dados"),
    )
    db_session.add(book)
    await db_session.flush()

    chunk = BookChunk(
        book_id=book.id,
        chunk_index=0,
        heading_context="Introdução",
        content="Estudo sobre árvores balanceadas e grafos.",
        content_tsv=func.to_tsvector(
            "portuguese", "Estudo sobre árvores balanceadas e grafos."
        ),
        embedding=[0.01] * 384,
    )
    db_session.add(chunk)
    await db_session.flush()

    # Verify chunk exists
    chunk_count = await db_session.execute(
        select(func.count()).select_from(BookChunk).where(BookChunk.book_id == book.id)
    )
    assert chunk_count.scalar_one() == 1

    # 3. Delete Book and verify BookChunk is removed via cascade
    await db_session.delete(book)
    await db_session.flush()

    remaining_chunks = await db_session.execute(
        select(func.count()).select_from(BookChunk).where(BookChunk.book_id == book.id)
    )
    assert remaining_chunks.scalar_one() == 0

    # 4. Verify GIN and HNSW indexes exist
    idx_result = await db_session.execute(
        text(
            """
            SELECT indexname, indexdef
            FROM pg_indexes
            WHERE tablename IN ('books', 'book_chunks')
            """
        )
    )
    indexes = {row.indexname: row.indexdef for row in idx_result}

    gin_books = [
        name
        for name, defn in indexes.items()
        if "books" in defn and "USING gin" in defn and "search_tsv" in defn
    ]
    gin_chunks = [
        name
        for name, defn in indexes.items()
        if "book_chunks" in defn and "USING gin" in defn and "content_tsv" in defn
    ]
    hnsw_chunks = [
        name
        for name, defn in indexes.items()
        if "book_chunks" in defn
        and "USING hnsw" in defn
        and "vector_cosine_ops" in defn
    ]

    assert gin_books, f"Missing GIN index on books.search_tsv. Found: {indexes}"
    assert gin_chunks, f"Missing GIN index on book_chunks.content_tsv. Found: {indexes}"
    assert hnsw_chunks, f"Missing HNSW cosine index on book_chunks.embedding. Found: {indexes}"


async def test_health_endpoint() -> None:
    """Verify GET /api/health returns 200 ok."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_library_has_public_slug_column() -> None:
    """Verify Library ORM model defines nullable unique public_slug column."""
    columns = Library.__table__.columns
    assert "public_slug" in columns
    assert columns["public_slug"].nullable is True
    assert columns["public_slug"].unique is True
