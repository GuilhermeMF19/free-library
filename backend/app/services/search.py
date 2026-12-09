import asyncio
import logging
import re
from dataclasses import dataclass
from typing import Literal
from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Book, BookChunk
from app.services.embeddings import EmbeddingProvider, HashTestEmbeddingProvider
from app.services.text import strip_accents

logger = logging.getLogger(__name__)

_WORD_CHAR_RE = re.compile(r"\w", re.UNICODE)
_RRF_K = 60
_HEADLINE_OPTS = "StartSel=<mark>, StopSel=</mark>, MaxWords=35, MinWords=15"


@dataclass(frozen=True)
class SearchHit:
    """Single hybrid search result for a book in the user's library."""

    book_id: UUID
    title: str
    shelf_id: UUID
    chunk_index: int | None
    heading_context: str | None
    highlight: str
    score: float
    match_type: Literal["hybrid", "fts", "vector"]
    embedding_status: str


@dataclass
class _Candidate:
    book_id: UUID
    title: str
    shelf_id: UUID
    chunk_index: int | None
    heading_context: str | None
    highlight: str
    embedding_status: str
    raw_score: float


def _truncate_snippet(text: str, max_chars: int = 220) -> str:
    """Return a clean single-line excerpt for vector-only hits without FTS highlights."""
    compact = " ".join(text.split())
    if len(compact) <= max_chars:
        return compact
    return f"{compact[: max_chars - 3].rstrip()}..."


async def _run_fts_search(
    db: AsyncSession,
    library_id: UUID,
    query: str,
    candidate_limit: int,
    exclude_private_books: bool = False,
) -> list[_Candidate]:
    """Run Portuguese full-text search across indexed chunks and book-level fallback."""
    tsq = func.websearch_to_tsquery("portuguese", query)
    plain_query = strip_accents(query)
    has_accents = plain_query != query
    tsq_plain = func.websearch_to_tsquery("portuguese", plain_query) if has_accents else None
    candidates: dict[UUID, _Candidate] = {}

    chunk_match = (
        or_(BookChunk.content_tsv.op("@@")(tsq), BookChunk.content_tsv.op("@@")(tsq_plain))
        if tsq_plain is not None
        else BookChunk.content_tsv.op("@@")(tsq)
    )
    chunk_stmt = (
        select(
            Book.id,
            Book.title,
            Book.shelf_id,
            Book.embedding_status,
            BookChunk.chunk_index,
            BookChunk.heading_context,
            func.ts_headline("portuguese", BookChunk.content, tsq, _HEADLINE_OPTS).label(
                "highlight"
            ),
            func.ts_rank_cd(BookChunk.content_tsv, tsq).label("fts_rank"),
        )
        .join(Book, BookChunk.book_id == Book.id)
        .where(
            Book.library_id == library_id,
            chunk_match,
            *( [Book.visibility != "private"] if exclude_private_books else [] ),
        )
        .order_by(func.ts_rank_cd(BookChunk.content_tsv, tsq).desc())
        .limit(candidate_limit)
    )
    chunk_rows = (await db.execute(chunk_stmt)).all()
    for row in chunk_rows:
        score = float(row.fts_rank or 0.0)
        existing = candidates.get(row.id)
        if existing is None or score > existing.raw_score:
            candidates[row.id] = _Candidate(
                book_id=row.id,
                title=row.title,
                shelf_id=row.shelf_id,
                chunk_index=row.chunk_index,
                heading_context=row.heading_context,
                highlight=row.highlight or "",
                embedding_status=row.embedding_status,
                raw_score=score,
            )

    book_body = func.coalesce(func.nullif(Book.content_md, ""), Book.title)
    book_match = (
        or_(Book.search_tsv.op("@@")(tsq), Book.search_tsv.op("@@")(tsq_plain))
        if tsq_plain is not None
        else Book.search_tsv.op("@@")(tsq)
    )
    book_stmt = (
        select(
            Book.id,
            Book.title,
            Book.shelf_id,
            Book.embedding_status,
            func.ts_headline("portuguese", book_body, tsq, _HEADLINE_OPTS).label(
                "body_highlight"
            ),
            func.ts_headline(
                "portuguese", Book.title, tsq, "StartSel=<mark>, StopSel=</mark>, HighlightAll=true"
            ).label("title_highlight"),
            func.ts_rank_cd(Book.search_tsv, tsq).label("fts_rank"),
        )
        .where(
            Book.library_id == library_id,
            book_match,
            *( [Book.visibility != "private"] if exclude_private_books else [] ),
        )
        .order_by(func.ts_rank_cd(Book.search_tsv, tsq).desc())
        .limit(candidate_limit)
    )
    book_rows = (await db.execute(book_stmt)).all()
    for row in book_rows:
        if row.id in candidates:
            continue
        highlight = row.body_highlight or ""
        if "<mark>" not in highlight and row.title_highlight:
            highlight = row.title_highlight
        candidates[row.id] = _Candidate(
            book_id=row.id,
            title=row.title,
            shelf_id=row.shelf_id,
            chunk_index=None,
            heading_context=None,
            highlight=highlight,
            embedding_status=row.embedding_status,
            raw_score=float(row.fts_rank or 0.0),
        )

    return sorted(candidates.values(), key=lambda c: c.raw_score, reverse=True)


async def _run_vector_search(
    db: AsyncSession,
    library_id: UUID,
    query: str,
    provider: EmbeddingProvider,
    candidate_limit: int,
    exclude_private_books: bool = False,
) -> list[_Candidate]:
    """Run pgvector cosine similarity search across ready book chunks."""
    try:
        query_vec = await asyncio.to_thread(provider.embed_query, query)
    except Exception:
        logger.warning("Embedding provider failed during search; falling back to FTS-only", exc_info=True)
        return []

    distance_expr = BookChunk.embedding.cosine_distance(query_vec)
    stmt = (
        select(
            Book.id,
            Book.title,
            Book.shelf_id,
            Book.embedding_status,
            BookChunk.chunk_index,
            BookChunk.heading_context,
            BookChunk.content,
            distance_expr.label("distance"),
        )
        .join(Book, BookChunk.book_id == Book.id)
        .where(
            Book.library_id == library_id,
            Book.embedding_status == "ready",
            BookChunk.embedding.is_not(None),
            *( [Book.visibility != "private"] if exclude_private_books else [] ),
        )
        .order_by(distance_expr.asc())
        .limit(candidate_limit)
    )
    rows = (await db.execute(stmt)).all()

    seen_books: dict[UUID, _Candidate] = {}
    for row in rows:
        if row.id in seen_books:
            continue
        seen_books[row.id] = _Candidate(
            book_id=row.id,
            title=row.title,
            shelf_id=row.shelf_id,
            chunk_index=row.chunk_index,
            heading_context=row.heading_context,
            highlight=_truncate_snippet(row.content),
            embedding_status=row.embedding_status,
            raw_score=1.0 - float(row.distance or 0.0),
        )
    return list(seen_books.values())


def _filter_vector_candidates(
    vec_list: list[_Candidate],
    fts_book_ids: set[UUID],
    query_word_count: int,
    is_hash_provider: bool,
) -> list[_Candidate]:
    """Filter out weak semantic tail candidates using absolute floor + relative drop-off."""
    if not vec_list:
        return []

    top_score = vec_list[0].raw_score
    if is_hash_provider:
        abs_floor = 0.15
        rel_floor = top_score * (0.70 if fts_book_ids and query_word_count <= 2 else 0.55)
    else:
        abs_floor = 0.79
        # Tighter relative drop-off when FTS already matched a specific 1-2 word term
        drop_off = 0.04 if (fts_book_ids and query_word_count <= 2) else 0.045
        rel_floor = top_score - drop_off

    min_score = max(abs_floor, rel_floor)
    return [
        cand
        for cand in vec_list
        if cand.book_id in fts_book_ids or cand.raw_score >= min_score
    ]


async def hybrid_search(
    db: AsyncSession,
    library_id: UUID,
    query: str,
    provider: EmbeddingProvider | None,
    limit: int = 12,
    exclude_private_books: bool = False,
) -> list[SearchHit]:
    """Combine Portuguese FTS and pgvector cosine search via Reciprocal Rank Fusion (RRF)."""
    normalized_query = query.strip()
    if not normalized_query or not _WORD_CHAR_RE.search(normalized_query):
        return []

    candidate_limit = max(limit * 3, 20)
    fts_list = await _run_fts_search(
        db,
        library_id,
        normalized_query,
        candidate_limit,
        exclude_private_books=exclude_private_books,
    )

    vec_list: list[_Candidate] = []
    if provider is not None:
        vec_list = await _run_vector_search(
            db,
            library_id,
            normalized_query,
            provider,
            candidate_limit,
            exclude_private_books=exclude_private_books,
        )

    fts_by_book: dict[UUID, tuple[int, _Candidate]] = {
        cand.book_id: (rank, cand) for rank, cand in enumerate(fts_list, start=1)
    }

    if vec_list:
        query_word_count = len(_WORD_CHAR_RE.findall(normalized_query))
        # Count space-separated tokens for query specificity
        token_count = len(normalized_query.split())
        vec_list = _filter_vector_candidates(
            vec_list,
            fts_book_ids=set(fts_by_book.keys()),
            query_word_count=token_count if query_word_count > 0 else 1,
            is_hash_provider=isinstance(provider, HashTestEmbeddingProvider),
        )

    vec_by_book: dict[UUID, tuple[int, _Candidate]] = {
        cand.book_id: (rank, cand) for rank, cand in enumerate(vec_list, start=1)
    }

    hits: list[SearchHit] = []
    for book_id in fts_by_book.keys() | vec_by_book.keys():
        fts_entry = fts_by_book.get(book_id)
        vec_entry = vec_by_book.get(book_id)

        rrf_score = 0.0
        if fts_entry is not None:
            rrf_score += 1.0 / (_RRF_K + fts_entry[0])
        if vec_entry is not None:
            rrf_score += 1.0 / (_RRF_K + vec_entry[0])

        if fts_entry is not None and vec_entry is not None:
            match_type: Literal["hybrid", "fts", "vector"] = "hybrid"
            primary = fts_entry[1]
        elif fts_entry is not None:
            match_type = "fts"
            primary = fts_entry[1]
        else:
            assert vec_entry is not None
            match_type = "vector"
            primary = vec_entry[1]

        hits.append(
            SearchHit(
                book_id=primary.book_id,
                title=primary.title,
                shelf_id=primary.shelf_id,
                chunk_index=primary.chunk_index,
                heading_context=primary.heading_context,
                highlight=primary.highlight,
                score=round(rrf_score, 6),
                match_type=match_type,
                embedding_status=primary.embedding_status,
            )
        )

    hits.sort(key=lambda h: (-h.score, h.title.lower()))
    return hits[:limit]
