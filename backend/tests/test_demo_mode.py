import contextlib
import json
import types
import uuid
from collections.abc import AsyncGenerator

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

import app.seed as seed_module
from app.auth import verify_password
from app.config import get_settings
from app.database import engine, get_db
from app.main import app
from app.models import Book, BookChunk, Library, RoomItem, Shelf, User
from app.seed import (
    DEMO_PREMIUM_EMAIL,
    DEMO_PREMIUM_PASSWORD,
    DEMO_SANDBOX_EMAIL,
    seed_demo_data,
)
from app.services.embeddings import HashTestEmbeddingProvider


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


async def test_seed_demo_data_is_idempotent(
    db_session_isolated: AsyncSession,
) -> None:
    """seed_demo_data creates evaluator premium account + 6 Portuguese books across 3 shelves idempotently."""
    provider = HashTestEmbeddingProvider()

    first_summary = await seed_demo_data(db_session_isolated, provider=provider)
    second_summary = await seed_demo_data(db_session_isolated, provider=provider)

    assert first_summary["email"] == DEMO_SANDBOX_EMAIL
    assert first_summary["plan_tier"] == "free"
    assert first_summary["books_count"] == 6
    assert first_summary["shelves_count"] == 4
    assert second_summary["books_count"] == 6
    assert second_summary["books_created"] == 0

    users_res = await db_session_isolated.execute(
        select(User).where(User.email == DEMO_SANDBOX_EMAIL)
    )
    users = list(users_res.scalars().all())
    assert len(users) == 1
    demo_user = users[0]
    assert demo_user.plan_tier == "free"

    libs_res = await db_session_isolated.execute(
        select(Library).where(Library.user_id == demo_user.id)
    )
    libraries = list(libs_res.scalars().all())
    assert len(libraries) == 1
    demo_library = libraries[0]
    assert demo_library.visibility == "public"

    items_res = await db_session_isolated.execute(
        select(RoomItem).where(RoomItem.library_id == demo_library.id)
    )
    room_items = list(items_res.scalars().all())
    assert any(item.item_type == "bookcase" for item in room_items)

    shelves_res = await db_session_isolated.execute(
        select(Shelf).where(Shelf.library_id == demo_library.id)
    )
    shelves = list(shelves_res.scalars().all())
    assert len(shelves) == 4

    books_res = await db_session_isolated.execute(
        select(Book).where(Book.library_id == demo_library.id)
    )
    books = list(books_res.scalars().all())
    assert len(books) == 6
    assert len({book.shelf_id for book in books}) == 4

    for book in books:
        assert book.embedding_status == "ready"
        assert book.search_tsv is not None
        assert len(book.content_md.strip()) >= 200
        chunk_count_res = await db_session_isolated.execute(
            select(func.count(BookChunk.id)).where(BookChunk.book_id == book.id)
        )
        assert chunk_count_res.scalar_one() >= 1


async def test_seed_demo_data_works_without_provider_and_upgrades_on_reseed(
    db_session_isolated: AsyncSession,
) -> None:
    """Seeding with provider=None populates FTS chunks and re-seeding with a provider indexes embeddings."""
    summary_no_vec = await seed_demo_data(db_session_isolated, provider=None)
    assert summary_no_vec["books_count"] == 6

    lib_id = uuid.UUID(summary_no_vec["library_id"])
    books_res = await db_session_isolated.execute(
        select(Book).where(Book.library_id == lib_id)
    )
    books = list(books_res.scalars().all())
    assert len(books) == 6
    assert all(book.search_tsv is not None for book in books)
    assert all(book.embedding_status == "pending" for book in books)

    summary_with_vec = await seed_demo_data(
        db_session_isolated, provider=HashTestEmbeddingProvider()
    )
    assert summary_with_vec["books_created"] == 0
    assert summary_with_vec["books_indexed"] == 6

    refreshed_res = await db_session_isolated.execute(
        select(Book).where(Book.library_id == lib_id)
    )
    assert all(book.embedding_status == "ready" for book in refreshed_res.scalars().all())


async def test_demo_endpoints_allow_unauthenticated_read_and_hybrid_search(
    client: AsyncClient,
    db_session_isolated: AsyncSession,
) -> None:
    """Unauthenticated visitors can read the demo library, book detail, and run hybrid search."""
    await seed_demo_data(db_session_isolated, provider=HashTestEmbeddingProvider())

    # Create a separate private user & book to verify demo endpoints never leak private data
    reg_resp = await client.post(
        "/api/auth/register",
        json={
            "email": f"private-{uuid.uuid4().hex[:8]}@example.com",
            "password": "password123",
            "name": "Privado",
        },
    )
    assert reg_resp.status_code == 201
    priv_token = reg_resp.json()["access_token"]
    priv_book_resp = await client.post(
        "/api/books",
        headers={"Authorization": f"Bearer {priv_token}"},
        json={
            "title": "Segredo Exclusivo Privado",
            "content_md": "Conteúdo confidencial sobre pgvector que nunca deve vazar no demo.",
        },
    )
    assert priv_book_resp.status_code == 201
    priv_book_id = priv_book_resp.json()["id"]

    # 1. GET /api/demo/library without auth
    lib_resp = await client.get("/api/demo/library")
    assert lib_resp.status_code == 200
    lib_data = lib_resp.json()
    assert lib_data["visibility"] == "public"
    assert len(lib_data["shelves"]) == 4
    assert len(lib_data["books"]) == 6
    assert "content_md" not in lib_data["books"][0]

    # 2. GET /api/demo/books/{book_id} without auth
    first_book_id = lib_data["books"][0]["id"]
    book_resp = await client.get(f"/api/demo/books/{first_book_id}")
    assert book_resp.status_code == 200
    book_data = book_resp.json()
    assert book_data["id"] == first_book_id
    assert len(book_data["content_md"]) > 100

    # Private book must not be readable via /api/demo/books/{book_id}
    leaked_book_resp = await client.get(f"/api/demo/books/{priv_book_id}")
    assert leaked_book_resp.status_code == 404

    # 3. GET /api/demo/search?q=... without auth (hybrid + Portuguese accent handling)
    search_resp = await client.get("/api/demo/search", params={"q": "memoria sono"})
    assert search_resp.status_code == 200
    search_data = search_resp.json()
    assert search_data["query"] == "memoria sono"
    assert search_data["total"] >= 1
    hit_ids = {hit["book_id"] for hit in search_data["hits"]}
    assert priv_book_id not in hit_ids
    top_hit = search_data["hits"][0]
    assert top_hit["match_type"] == "hybrid"
    assert "<mark>" in top_hit["highlight"]

    # Punctuation-only query returns empty hits without error
    empty_resp = await client.get("/api/demo/search", params={"q": "???"})
    assert empty_resp.status_code == 200
    assert empty_resp.json()["total"] == 0
    assert empty_resp.json()["hits"] == []


async def test_demo_endpoints_reject_write_methods(
    client: AsyncClient,
    db_session_isolated: AsyncSession,
) -> None:
    """All /api/demo/* routes strictly reject write HTTP methods with 405 Method Not Allowed."""
    await seed_demo_data(db_session_isolated, provider=HashTestEmbeddingProvider())
    lib_resp = await client.get("/api/demo/library")
    assert lib_resp.status_code == 200
    book_id = lib_resp.json()["books"][0]["id"]

    endpoints = [
        "/api/demo/library",
        f"/api/demo/books/{book_id}",
        "/api/demo/search",
    ]
    for path in endpoints:
        for method in ("post", "put", "patch", "delete"):
            resp = await getattr(client, method)(path)
            assert resp.status_code == 405, f"Expected 405 for {method.upper()} {path}, got {resp.status_code}"


async def test_evaluator_premium_account_can_login_and_access_premium_limits(
    client: AsyncClient,
    db_session_isolated: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """When ADMIN_PASSWORD is configured, the admin account authenticates with premium limits."""
    admin_email = f"admin-{uuid.uuid4().hex[:8]}@biblioteca.local"
    admin_pass = "AdminTestPass2026!"
    monkeypatch.setattr(seed_module, "ADMIN_EMAIL", admin_email)
    monkeypatch.setattr(seed_module, "ADMIN_PASSWORD", admin_pass)
    await seed_demo_data(db_session_isolated, provider=HashTestEmbeddingProvider())

    login_resp = await client.post(
        "/api/auth/login",
        json={"email": admin_email, "password": admin_pass},
    )
    assert login_resp.status_code == 200
    login_data = login_resp.json()
    assert login_data["user"]["email"] == admin_email
    assert login_data["user"]["plan_tier"] == "premium"
    assert login_data["user"]["limits"]["max_books"] == 300
    assert login_data["user"]["limits"]["max_bookcases"] == 4

    me_resp = await client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {login_data['access_token']}"},
    )
    assert me_resp.status_code == 200
    assert me_resp.json()["plan_tier"] == "premium"


async def test_seed_skips_admin_when_password_not_configured(
    db_session_isolated: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """_ensure_admin_user returns None and skips creation when ADMIN_PASSWORD is empty."""
    admin_email = f"noadmin-{uuid.uuid4().hex[:8]}@biblioteca.local"
    monkeypatch.setattr(seed_module, "ADMIN_EMAIL", admin_email)
    monkeypatch.setattr(seed_module, "ADMIN_PASSWORD", "")

    result = await seed_module._ensure_admin_user(db_session_isolated)
    assert result is None
    row = await db_session_isolated.execute(select(User).where(User.email == admin_email))
    assert row.scalar_one_or_none() is None


async def test_seed_cli_entrypoint_outputs_summary_json(
    db_session_isolated: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    """_run_cli executes seed_demo_data with the configured provider and prints JSON summary."""

    @contextlib.asynccontextmanager
    async def fake_session_factory() -> AsyncGenerator[AsyncSession, None]:
        yield db_session_isolated

    async def fake_dispose() -> None:
        return None

    monkeypatch.setattr(seed_module, "async_session_factory", fake_session_factory)
    monkeypatch.setattr(
        seed_module, "get_embedding_provider", lambda: HashTestEmbeddingProvider()
    )
    monkeypatch.setattr(
        seed_module, "engine", types.SimpleNamespace(dispose=fake_dispose)
    )

    await seed_module._run_cli()
    captured = capsys.readouterr()
    summary = json.loads(captured.out.strip())
    assert summary["email"] == DEMO_SANDBOX_EMAIL
    assert summary["plan_tier"] == "free"
    assert summary["books_count"] == 6
    assert summary["books_indexed"] == 6


async def test_demo_endpoints_hide_private_books_inside_demo_library(
    client: AsyncClient,
    db_session_isolated: AsyncSession,
) -> None:
    """Books marked visibility='private' inside the demo library are excluded from all /api/demo/* routes."""
    provider = HashTestEmbeddingProvider()
    summary = await seed_demo_data(db_session_isolated, provider=provider)
    demo_lib_id = uuid.UUID(summary["library_id"])

    shelf_res = await db_session_isolated.execute(
        select(Shelf).where(Shelf.library_id == demo_lib_id).order_by(Shelf.position_index)
    )
    shelf = shelf_res.scalars().first()
    assert shelf is not None

    from app.services.indexer import BookIndexer
    from app.services.text import build_portuguese_tsvector

    secret_token = f"segredounicoxpto{uuid.uuid4().hex[:6]}"
    private_book = Book(
        library_id=demo_lib_id,
        shelf_id=shelf.id,
        position_on_shelf=99,
        title=f"Notas Confidenciais {secret_token}",
        content_md=f"# Confidencial\n\nEste texto contém {secret_token} e é privado.",
        spine_color="#111111",
        spine_style="classic",
        source_type="manual",
        visibility="private",
        embedding_status="pending",
        search_tsv=build_portuguese_tsvector(f"Notas Confidenciais {secret_token}"),
    )
    db_session_isolated.add(private_book)
    await db_session_isolated.commit()

    indexer = BookIndexer(provider=provider)
    await indexer.process_book(db_session_isolated, private_book.id, provider)

    lib_resp = await client.get("/api/demo/library")
    assert lib_resp.status_code == 200
    lib_book_ids = {book["id"] for book in lib_resp.json()["books"]}
    assert str(private_book.id) not in lib_book_ids
    assert len(lib_book_ids) == 6

    book_resp = await client.get(f"/api/demo/books/{private_book.id}")
    assert book_resp.status_code == 404

    search_resp = await client.get("/api/demo/search", params={"q": secret_token})
    assert search_resp.status_code == 200
    search_data = search_resp.json()
    hit_ids = {hit["book_id"] for hit in search_data["hits"]}
    assert str(private_book.id) not in hit_ids
    assert all(secret_token not in hit["highlight"] for hit in search_data["hits"])


async def test_demo_library_contains_general_study_notes_not_programming(
    client: AsyncClient,
    db_session_isolated: AsyncSession,
) -> None:
    """Demo sandbox library uses general study notes (no IT/programming) and is isolated from admin."""
    from app.seed import DEMO_SANDBOX_EMAIL

    summary = await seed_demo_data(db_session_isolated, provider=HashTestEmbeddingProvider())
    assert summary["email"] == DEMO_SANDBOX_EMAIL
    assert summary["plan_tier"] == "free"

    lib_resp = await client.get("/api/demo/library")
    assert lib_resp.status_code == 200
    books = lib_resp.json()["books"]
    assert len(books) >= 5

    forbidden_terms = ("fastapi", "postgresql", "sistemas distribuídos", "pgvector")
    for book in books:
        detail_resp = await client.get(f"/api/demo/books/{book['id']}")
        assert detail_resp.status_code == 200
        combined = f"{book['title']} {detail_resp.json()['content_md']}".lower()
        for term in forbidden_terms:
            assert term not in combined, f"Forbidden programming term '{term}' found in {book['title']}"

