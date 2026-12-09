import uuid
from collections.abc import AsyncGenerator

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import engine, get_db
from app.main import app
from app.models import Library
from app.services.embeddings import HashTestEmbeddingProvider
from app.services.indexer import BookIndexer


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
    app.state.enqueue_book_indexing = None

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as async_client:
        yield async_client

    app.dependency_overrides.clear()
    app.state.embedding_provider = None


async def _register_user(client: AsyncClient, prefix: str = "share") -> tuple[str, dict]:
    email = f"{prefix}-{uuid.uuid4().hex[:8]}@example.com"
    resp = await client.post(
        "/api/auth/register",
        json={
            "email": email,
            "password": "Password123!",
            "name": f"User {prefix}",
        },
    )
    assert resp.status_code == 201, resp.text
    token = resp.json()["access_token"]
    lib_resp = await client.get(
        "/api/library",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert lib_resp.status_code == 200
    return token, lib_resp.json()


async def test_private_library_is_not_accessible_by_slug_or_token(
    client: AsyncClient,
    db_session_isolated: AsyncSession,
) -> None:
    """Private libraries return 404 on both /api/shared/slug/* and /api/shared/token/*."""
    token, lib = await _register_user(client, "priv")
    headers = {"Authorization": f"Bearer {token}"}

    # Make it public with a slug, then unlisted, then back to private
    slug = f"priv-lib-{uuid.uuid4().hex[:6]}"
    pub_resp = await client.patch(
        "/api/library/visibility",
        headers=headers,
        json={"visibility": "public", "public_slug": slug},
    )
    assert pub_resp.status_code == 200, pub_resp.text

    unlisted_resp = await client.patch(
        "/api/library/visibility",
        headers=headers,
        json={"visibility": "unlisted"},
    )
    assert unlisted_resp.status_code == 200
    share_token = unlisted_resp.json()["share_token"]
    assert share_token

    priv_resp = await client.patch(
        "/api/library/visibility",
        headers=headers,
        json={"visibility": "private"},
    )
    assert priv_resp.status_code == 200
    assert priv_resp.json()["visibility"] == "private"

    assert (await client.get(f"/api/shared/slug/{slug}")).status_code == 404
    assert (await client.get(f"/api/shared/token/{share_token}")).status_code == 404


async def test_unlisted_library_generates_token_and_regenerating_revokes_old_link(
    client: AsyncClient,
) -> None:
    """Switching to unlisted generates share_token and regenerating it revokes the previous token."""
    token, _ = await _register_user(client, "unlisted")
    headers = {"Authorization": f"Bearer {token}"}

    first_resp = await client.patch(
        "/api/library/visibility",
        headers=headers,
        json={"visibility": "unlisted"},
    )
    assert first_resp.status_code == 200, first_resp.text
    first_token = first_resp.json()["share_token"]
    assert first_token

    shared_first = await client.get(f"/api/shared/token/{first_token}")
    assert shared_first.status_code == 200
    assert shared_first.json()["share_token"] is None

    regen_resp = await client.patch(
        "/api/library/visibility",
        headers=headers,
        json={"visibility": "unlisted", "regenerate_share_token": True},
    )
    assert regen_resp.status_code == 200
    second_token = regen_resp.json()["share_token"]
    assert second_token
    assert second_token != first_token

    assert (await client.get(f"/api/shared/token/{first_token}")).status_code == 404
    assert (await client.get(f"/api/shared/token/{second_token}")).status_code == 200


async def test_public_library_slug_normalization_uniqueness_and_readonly_access(
    client: AsyncClient,
    db_session_isolated: AsyncSession,
) -> None:
    """Public visibility normalizes slug, enforces uniqueness (409), and serves read-only endpoints."""
    token_a, lib_a = await _register_user(client, "puba")
    token_b, _ = await _register_user(client, "pubb")
    headers_a = {"Authorization": f"Bearer {token_a}"}
    headers_b = {"Authorization": f"Bearer {token_b}"}

    shelf_id = lib_a["shelves"][0]["id"]
    book_resp = await client.post(
        "/api/books",
        headers=headers_a,
        json={
            "shelf_id": shelf_id,
            "title": "Caderno de Botânica",
            "content_md": "# Botânica\n\nEstudo sobre fotossíntese e clorofila.",
            "spine_color": "#2f5d3a",
            "spine_style": "classic",
            "visibility": "inherit",
        },
    )
    assert book_resp.status_code == 201, book_resp.text
    book_id = book_resp.json()["id"]

    indexer = BookIndexer(provider=HashTestEmbeddingProvider())
    await indexer.process_book(db_session_isolated, uuid.UUID(book_id), HashTestEmbeddingProvider())

    raw_slug = f"Estante Botânica {uuid.uuid4().hex[:5]}"
    pub_resp = await client.patch(
        "/api/library/visibility",
        headers=headers_a,
        json={"visibility": "public", "public_slug": raw_slug},
    )
    assert pub_resp.status_code == 200, pub_resp.text
    normalized_slug = pub_resp.json()["public_slug"]
    assert normalized_slug
    assert " " not in normalized_slug
    assert normalized_slug == normalized_slug.lower()

    # Second user cannot claim the same slug
    conflict_resp = await client.patch(
        "/api/library/visibility",
        headers=headers_b,
        json={"visibility": "public", "public_slug": normalized_slug},
    )
    assert conflict_resp.status_code == 409
    assert conflict_resp.json()["code"] == "SLUG_ALREADY_TAKEN"

    # Public read-only endpoints work without auth
    lib_get = await client.get(f"/api/shared/slug/{normalized_slug}")
    assert lib_get.status_code == 200
    assert lib_get.json()["share_token"] is None
    assert len(lib_get.json()["books"]) == 1

    book_get = await client.get(f"/api/shared/slug/{normalized_slug}/books/{book_id}")
    assert book_get.status_code == 200
    assert book_get.json()["title"] == "Caderno de Botânica"

    search_get = await client.get(
        f"/api/shared/slug/{normalized_slug}/search",
        params={"q": "fotossíntese"},
    )
    assert search_get.status_code == 200
    assert any(hit["book_id"] == book_id for hit in search_get.json()["hits"])


async def test_shared_endpoints_never_expose_private_books_or_share_token(
    client: AsyncClient,
    db_session_isolated: AsyncSession,
) -> None:
    """Books with visibility='private' are excluded from shared list, detail (404), and search."""
    token, lib = await _register_user(client, "filter")
    headers = {"Authorization": f"Bearer {token}"}
    shelf_id = lib["shelves"][0]["id"]

    pub_book = await client.post(
        "/api/books",
        headers=headers,
        json={
            "shelf_id": shelf_id,
            "title": "História Antiga",
            "content_md": "# Roma\n\nRepública e Império Romano.",
            "spine_color": "#6b2d26",
            "spine_style": "classic",
            "visibility": "inherit",
        },
    )
    priv_book = await client.post(
        "/api/books",
        headers=headers,
        json={
            "shelf_id": shelf_id,
            "title": "Diário Secreto",
            "content_md": "# Segredo\n\nPalavraChaveSecretaUnica987.",
            "spine_color": "#111111",
            "spine_style": "classic",
            "visibility": "private",
        },
    )
    assert pub_book.status_code == 201
    assert priv_book.status_code == 201
    priv_id = priv_book.json()["id"]

    indexer = BookIndexer(provider=HashTestEmbeddingProvider())
    await indexer.process_book(
        db_session_isolated, uuid.UUID(priv_id), HashTestEmbeddingProvider()
    )

    slug = f"filtro-{uuid.uuid4().hex[:6]}"
    vis_resp = await client.patch(
        "/api/library/visibility",
        headers=headers,
        json={"visibility": "public", "public_slug": slug},
    )
    assert vis_resp.status_code == 200

    # Also test unlisted token path on same library
    share_token_resp = await client.patch(
        "/api/library/visibility",
        headers=headers,
        json={"visibility": "public", "public_slug": slug, "regenerate_share_token": True},
    )
    share_token = share_token_resp.json()["share_token"]
    assert share_token

    for prefix in (f"/api/shared/slug/{slug}", f"/api/shared/token/{share_token}"):
        list_resp = await client.get(prefix)
        assert list_resp.status_code == 200
        assert list_resp.json()["share_token"] is None
        book_ids = {b["id"] for b in list_resp.json()["books"]}
        assert priv_id not in book_ids

        detail_resp = await client.get(f"{prefix}/books/{priv_id}")
        assert detail_resp.status_code == 404

        search_resp = await client.get(
            f"{prefix}/search", params={"q": "PalavraChaveSecretaUnica987"}
        )
        assert search_resp.status_code == 200
        assert all(hit["book_id"] != priv_id for hit in search_resp.json()["hits"])
