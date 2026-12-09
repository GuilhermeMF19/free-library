import uuid
from collections.abc import AsyncGenerator

import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.database import engine, get_db
from app.main import app
from app.models import Book, BookChunk, Library
from app.services.chunker import chunk_markdown
from app.services.embeddings import HashTestEmbeddingProvider
from app.services.indexer import BookIndexer
from app.services.search import hybrid_search


@pytest_asyncio.fixture
async def db_session_isolated() -> AsyncGenerator[AsyncSession, None]:
    """Provide an async session wrapped in a rolled-back outer transaction."""
    async with engine.connect() as conn:
        trans = await conn.begin()
        session = AsyncSession(
            bind=conn,
            join_transaction_mode="create_savepoint",
            expire_on_commit=False,
        )
        try:
            yield session
        finally:
            await session.close()
            await trans.rollback()
    await engine.dispose()


@pytest_asyncio.fixture
async def client(db_session_isolated: AsyncSession) -> AsyncGenerator[AsyncClient, None]:
    """Provide an AsyncClient wired to the isolated test DB session."""

    async def override_get_db() -> AsyncGenerator[AsyncSession, None]:
        yield db_session_isolated

    app.dependency_overrides[get_db] = override_get_db
    app.state.embedding_provider = HashTestEmbeddingProvider()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as async_client:
        yield async_client
    app.dependency_overrides.clear()
    app.state.enqueue_book_indexing = None
    app.state.embedding_provider = None
    get_settings.cache_clear()


async def _register_and_get_library(
    client: AsyncClient,
) -> tuple[str, uuid.UUID, Library]:
    """Register a fresh user and return (access_token, user_id, library_id)."""
    email = f"search-{uuid.uuid4().hex[:8]}@example.com"
    resp = await client.post(
        "/api/auth/register",
        json={
            "email": email,
            "password": "password123",
            "name": "Pesquisador",
        },
    )
    assert resp.status_code == 201
    data = resp.json()
    token = data["access_token"]
    user_id = uuid.UUID(data["user"]["id"])

    lib_resp = await client.get(
        "/api/library",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert lib_resp.status_code == 200
    library_id = uuid.UUID(lib_resp.json()["id"])
    return token, user_id, library_id  # type: ignore[return-value]


def test_chunk_markdown_preserves_headings_and_overlap() -> None:
    """chunk_markdown tracks heading hierarchy and applies word overlap on long sections."""
    words_sec1 = " ".join(f"palavra{i}" for i in range(120))
    content_md = (
        "# Introdução\n\n"
        "Texto introdutório curto sobre sistemas distribuídos.\n\n"
        "## Arquitetura Hexagonal\n\n"
        f"{words_sec1}\n\n"
        "### Adaptadores\n\n"
        "Detalhes finais dos adaptadores de entrada e saída."
    )

    chunks = chunk_markdown(content_md, max_words=60, overlap_words=15)
    assert len(chunks) >= 4
    assert [c.chunk_index for c in chunks] == list(range(len(chunks)))

    assert chunks[0].heading_context == "Introdução"
    assert "introdutório" in chunks[0].content

    hex_chunks = [c for c in chunks if c.heading_context == "Introdução > Arquitetura Hexagonal"]
    assert len(hex_chunks) >= 2

    first_words = hex_chunks[0].content.split()
    second_words = hex_chunks[1].content.split()
    assert first_words[-15:] == second_words[:15]

    assert chunks[-1].heading_context == "Introdução > Arquitetura Hexagonal > Adaptadores"


async def test_indexer_generates_chunks_and_marks_book_ready(
    client: AsyncClient,
    db_session_isolated: AsyncSession,
) -> None:
    """BookIndexer chunks book Markdown, generates 384-d embeddings, and sets status=ready."""
    token, _user_id, _library_id = await _register_and_get_library(client)

    create_resp = await client.post(
        "/api/books",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "title": "Estruturas de Dados",
            "content_md": (
                "# Árvores Balanceadas\n\n"
                "Árvores AVL e Rubro-Negras garantem busca em tempo logarítmico.\n\n"
                "## Grafos\n\n"
                "Busca em largura e profundidade permitem explorar conexões."
            ),
        },
    )
    assert create_resp.status_code == 201
    book_id = uuid.UUID(create_resp.json()["id"])
    assert create_resp.json()["embedding_status"] == "pending"

    provider = HashTestEmbeddingProvider()
    indexer = BookIndexer(provider=provider)
    processed = await indexer.process_book(db_session_isolated, book_id, provider)
    assert processed is True

    book_res = await db_session_isolated.execute(select(Book).where(Book.id == book_id))
    book = book_res.scalar_one()
    assert book.embedding_status == "ready"

    chunks_res = await db_session_isolated.execute(
        select(BookChunk).where(BookChunk.book_id == book_id).order_by(BookChunk.chunk_index)
    )
    chunks = list(chunks_res.scalars().all())
    assert len(chunks) == 2
    assert chunks[0].heading_context == "Árvores Balanceadas"
    assert chunks[1].heading_context == "Árvores Balanceadas > Grafos"
    assert chunks[0].embedding is not None
    assert len(chunks[0].embedding) == 384
    assert chunks[0].content_tsv is not None


async def test_hybrid_search_merges_fts_and_vector_hits_with_highlights(
    client: AsyncClient,
    db_session_isolated: AsyncSession,
) -> None:
    """GET /api/search merges FTS and vector rankings via RRF and returns <mark> highlights."""
    token, _user_id, _library_id = await _register_and_get_library(client)

    b1 = await client.post(
        "/api/books",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "title": "PostgreSQL e Busca Vetorial",
            "content_md": (
                "# Índices HNSW\n\n"
                "A extensão pgvector permite combinar busca vetorial por cosseno "
                "com índices invertidos GIN em português."
            ),
        },
    )
    b2 = await client.post(
        "/api/books",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "title": "Receitas de Bolo",
            "content_md": "# Massas\n\nMisture farinha, ovos e açúcar para assar.",
        },
    )
    assert b1.status_code == 201 and b2.status_code == 201

    provider = HashTestEmbeddingProvider()
    indexer = BookIndexer(provider=provider)
    await indexer.process_book(db_session_isolated, uuid.UUID(b1.json()["id"]), provider)
    await indexer.process_book(db_session_isolated, uuid.UUID(b2.json()["id"]), provider)

    resp = await client.get(
        "/api/search",
        params={"q": "pgvector cosseno"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 200
    payload = resp.json()
    assert payload["total"] >= 1
    top_hit = payload["hits"][0]
    assert top_hit["book_id"] == b1.json()["id"]
    assert top_hit["match_type"] == "hybrid"
    assert "<mark>" in top_hit["highlight"]
    assert top_hit["heading_context"] == "Índices HNSW"
    assert top_hit["score"] > 0


async def test_search_returns_fts_hits_when_book_embedding_is_still_pending(
    client: AsyncClient,
    db_session_isolated: AsyncSession,
) -> None:
    """Books with embedding_status='pending' are still searchable via PostgreSQL FTS fallback."""
    token, _user_id, library_id = await _register_and_get_library(client)

    resp_book = await client.post(
        "/api/books",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "title": "Compiladores Modernos",
            "content_md": "Análise léxica e sintática usando autômatos finitos determinísticos.",
        },
    )
    assert resp_book.status_code == 201
    assert resp_book.json()["embedding_status"] == "pending"

    # Also verify direct service call with provider=None works cleanly
    hits = await hybrid_search(
        db_session_isolated,
        library_id=library_id,  # type: ignore[arg-type]
        query="autômatos finitos",
        provider=None,
    )
    assert len(hits) == 1
    assert str(hits[0].book_id) == resp_book.json()["id"]
    assert hits[0].match_type == "fts"
    assert hits[0].embedding_status == "pending"
    assert "<mark>" in hits[0].highlight

    # Also verify HTTP endpoint with app.state.embedding_provider active
    http_resp = await client.get(
        "/api/search",
        params={"q": "autômatos"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert http_resp.status_code == 200
    assert len(http_resp.json()["hits"]) == 1
    assert http_resp.json()["hits"][0]["book_id"] == resp_book.json()["id"]


async def test_search_handles_portuguese_accents_and_punctuation_only_queries(
    client: AsyncClient,
    db_session_isolated: AsyncSession,
) -> None:
    """Portuguese stemming/accents match cleanly and punctuation-only queries return empty list."""
    token, _user_id, _library_id = await _register_and_get_library(client)

    book_resp = await client.post(
        "/api/books",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "title": "Programação Funcional",
            "content_md": "Funções puras e imutabilidade facilitam testes determinísticos.",
        },
    )
    assert book_resp.status_code == 201

    # Query without accent should still match Portuguese stemmed content ("funções" / "programação")
    accent_resp = await client.get(
        "/api/search",
        params={"q": "programacao funcoes"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert accent_resp.status_code == 200
    assert len(accent_resp.json()["hits"]) == 1

    # Punctuation-only and whitespace queries must not crash SQL
    for bad_q in ["???", "!!!", "...", "   ", "@#$%"]:
        bad_resp = await client.get(
            "/api/search",
            params={"q": bad_q},
            headers={"Authorization": f"Bearer {token}"},
        )
        assert bad_resp.status_code == 200
        assert bad_resp.json()["hits"] == []
        assert bad_resp.json()["total"] == 0
