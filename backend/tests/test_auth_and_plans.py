import uuid
from collections.abc import AsyncGenerator

import pytest
import pytest_asyncio
from fastapi import APIRouter
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import (
    create_access_token,
    create_refresh_token,
    get_current_user,
    hash_password,
    verify_password,
)
from app.config import get_settings
from app.database import engine, get_db
from app.main import app
from app.models import Library, RoomItem, Shelf, User
from app.plans import PLAN_LIMITS, PlanLimitExceededError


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
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as async_client:
        yield async_client
    app.dependency_overrides.clear()
    get_settings.cache_clear()


async def test_register_auto_provisions_single_library_with_default_bookcase_and_3_shelves(
    client: AsyncClient,
    db_session_isolated: AsyncSession,
) -> None:
    """Register creates a free user and provisions 1 library, 1 bookcase, and 3 shelves."""
    email = f"leitor-{uuid.uuid4().hex[:8]}@example.com"
    response = await client.post(
        "/api/auth/register",
        json={
            "email": email,
            "password": "strong-password-123",
            "name": "Ana Leitora",
        },
    )
    assert response.status_code == 201
    data = response.json()
    assert "access_token" in data
    assert "refresh_token" in data
    assert data["token_type"] == "bearer"
    assert data["user"]["email"] == email
    assert data["user"]["name"] == "Ana Leitora"
    assert data["user"]["plan_tier"] == "free"

    user_id = uuid.UUID(data["user"]["id"])

    # Verify exactly 1 Library with expected theme and lighting preset
    libs_result = await db_session_isolated.execute(
        select(Library).where(Library.user_id == user_id)
    )
    libraries = libs_result.scalars().all()
    assert len(libraries) == 1
    library = libraries[0]
    assert library.room_theme == "nogueira_classica"
    assert library.lighting_preset == "warm"

    # Verify default bookcase RoomItem
    items_result = await db_session_isolated.execute(
        select(RoomItem).where(RoomItem.library_id == library.id)
    )
    items = items_result.scalars().all()
    assert len(items) == 1
    bookcase = items[0]
    assert bookcase.slot_key == "wall_left_1"
    assert bookcase.item_type == "bookcase"
    assert bookcase.style_variant == "classic_walnut"
    assert bookcase.finish_variant == "walnut"

    # Verify 3 default Shelves attached to that bookcase
    shelves_result = await db_session_isolated.execute(
        select(Shelf)
        .where(Shelf.library_id == library.id)
        .order_by(Shelf.position_index)
    )
    shelves = shelves_result.scalars().all()
    assert len(shelves) == 4
    assert [s.name for s in shelves] == ["Estudos Gerais", "Tecnologia", "Referências", "Anotações"]
    assert all(s.room_item_id == bookcase.id for s in shelves)


async def test_duplicate_email_returns_409(client: AsyncClient) -> None:
    """Registering the same email twice returns HTTP 409 Conflict."""
    email = f"dup-{uuid.uuid4().hex[:8]}@example.com"
    payload = {
        "email": email,
        "password": "password123",
        "name": "Primeiro Usuario",
    }
    first = await client.post("/api/auth/register", json=payload)
    assert first.status_code == 201

    second = await client.post(
        "/api/auth/register",
        json={
            "email": email.upper(),
            "password": "other-password-456",
            "name": "Segundo Usuario",
        },
    )
    assert second.status_code == 409


async def test_login_refresh_and_me_flow(client: AsyncClient) -> None:
    """User can login, fetch /me with access token, and rotate tokens via /refresh."""
    email = f"flow-{uuid.uuid4().hex[:8]}@example.com"
    password = "secret-password-99"

    reg = await client.post(
        "/api/auth/register",
        json={"email": email, "password": password, "name": "Carlos Silva"},
    )
    assert reg.status_code == 201

    login = await client.post(
        "/api/auth/login",
        json={"email": email, "password": password},
    )
    assert login.status_code == 200
    login_data = login.json()
    access_token = login_data["access_token"]
    refresh_token = login_data["refresh_token"]

    me = await client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {access_token}"},
    )
    assert me.status_code == 200
    assert me.json()["email"] == email
    assert me.json()["plan_tier"] == "free"

    # Access token must not be accepted on /refresh
    bad_refresh = await client.post(
        "/api/auth/refresh",
        json={"refresh_token": access_token},
    )
    assert bad_refresh.status_code == 401

    # Valid refresh token yields new access & refresh tokens usable on /me
    refreshed = await client.post(
        "/api/auth/refresh",
        json={"refresh_token": refresh_token},
    )
    assert refreshed.status_code == 200
    new_access = refreshed.json()["access_token"]

    me_after = await client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {new_access}"},
    )
    assert me_after.status_code == 200
    assert me_after.json()["email"] == email


async def test_demo_plan_switch_forbidden_when_flag_disabled(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """POST /api/auth/demo-plan returns 403 by default when flag is not enabled."""
    monkeypatch.delenv("ALLOW_DEMO_PLAN_SWITCH", raising=False)
    get_settings.cache_clear()
    assert get_settings().allow_demo_plan_switch is False

    email = f"demo-off-{uuid.uuid4().hex[:8]}@example.com"
    reg = await client.post(
        "/api/auth/register",
        json={"email": email, "password": "password123", "name": "Visitante"},
    )
    assert reg.status_code == 201
    token = reg.json()["access_token"]

    resp = await client.post(
        "/api/auth/demo-plan",
        json={"plan_tier": "premium"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 403


async def test_demo_plan_switch_updates_tier_when_flag_enabled(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """POST /api/auth/demo-plan updates plan_tier when ALLOW_DEMO_PLAN_SWITCH is true."""
    email = f"demo-on-{uuid.uuid4().hex[:8]}@example.com"
    reg = await client.post(
        "/api/auth/register",
        json={"email": email, "password": "password123", "name": "Avaliador"},
    )
    assert reg.status_code == 201
    token = reg.json()["access_token"]

    monkeypatch.setenv("ALLOW_DEMO_PLAN_SWITCH", "true")
    get_settings.cache_clear()

    to_premium = await client.post(
        "/api/auth/demo-plan",
        json={"plan_tier": "premium"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert to_premium.status_code == 200
    assert to_premium.json()["plan_tier"] == "premium"

    me = await client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert me.status_code == 200
    assert me.json()["plan_tier"] == "premium"

    to_free = await client.post(
        "/api/auth/demo-plan",
        json={"plan_tier": "free"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert to_free.status_code == 200
    assert to_free.json()["plan_tier"] == "free"


async def test_plan_limits_and_exception_handler(client: AsyncClient) -> None:
    """Verify PLAN_LIMITS values and PlanLimitExceededError -> 403 JSON format."""
    assert PLAN_LIMITS["free"].max_books == 15
    assert PLAN_LIMITS["free"].max_bookcases == 1
    assert PLAN_LIMITS["free"].max_shelves == 4
    assert PLAN_LIMITS["free"].max_furniture_items == 2
    assert PLAN_LIMITS["free"].max_themes == 1

    assert PLAN_LIMITS["premium"].max_books == 300
    assert PLAN_LIMITS["premium"].max_bookcases == 4
    assert PLAN_LIMITS["premium"].max_shelves == 16

    test_router = APIRouter()

    @test_router.get("/api/_test_plan_limit")
    async def trigger_plan_limit() -> None:
        raise PlanLimitExceededError(resource="books", limit=15, current_plan="free")

    app.include_router(test_router)
    try:
        resp = await client.get("/api/_test_plan_limit")
        assert resp.status_code == 403
        assert resp.json() == {
            "code": "PLAN_LIMIT_REACHED",
            "resource": "books",
            "limit": 15,
            "current_plan": "free",
        }
    finally:
        app.router.routes = [
            r for r in app.router.routes if getattr(r, "path", "") != "/api/_test_plan_limit"
        ]


async def test_auth_helpers_and_invalid_credentials(
    client: AsyncClient,
    db_session_isolated: AsyncSession,
) -> None:
    """Verify password hashing, get_current_user direct call, and 401 responses."""
    hashed = hash_password("my-secret-pw")
    assert hashed.startswith("$argon2")
    assert verify_password("my-secret-pw", hashed) is True
    assert verify_password("wrong-pw", hashed) is False
    assert verify_password("my-secret-pw", "not-a-valid-hash") is False

    email = f"invalid-{uuid.uuid4().hex[:8]}@example.com"
    reg = await client.post(
        "/api/auth/register",
        json={"email": email, "password": "correct-password", "name": "Joao"},
    )
    assert reg.status_code == 201
    user_id = uuid.UUID(reg.json()["user"]["id"])
    access_token = reg.json()["access_token"]

    # Direct invocation of get_current_user(db, token)
    resolved_user = await get_current_user(db_session_isolated, access_token)
    assert resolved_user.id == user_id
    assert resolved_user.email == email

    # Wrong password -> 401
    wrong_pw = await client.post(
        "/api/auth/login",
        json={"email": email, "password": "wrong-password"},
    )
    assert wrong_pw.status_code == 401

    # Unknown email -> 401
    unknown = await client.post(
        "/api/auth/login",
        json={"email": "nobody@example.com", "password": "correct-password"},
    )
    assert unknown.status_code == 401

    # Unauthenticated /me -> 401
    no_auth = await client.get("/api/auth/me")
    assert no_auth.status_code == 401

    # Refresh token passed as Bearer to /me -> 401
    refresh_token = create_refresh_token(user_id)
    bad_me = await client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {refresh_token}"},
    )
    assert bad_me.status_code == 401

    # Access token helper produces a valid token for get_current_user
    fresh_access = create_access_token(user_id)
    assert (await get_current_user(db_session_isolated, fresh_access)).id == user_id


async def test_register_rejects_mismatched_password_confirm(client: AsyncClient) -> None:
    """POST /api/auth/register with mismatched password_confirm returns HTTP 422."""
    resp = await client.post(
        "/api/auth/register",
        json={
            "email": f"mismatch-{uuid.uuid4().hex[:8]}@example.com",
            "password": "Password123!",
            "password_confirm": "Different123!",
            "name": "Mismatch User",
        },
    )
    assert resp.status_code == 422


async def test_register_accepts_matching_password_confirm(client: AsyncClient) -> None:
    """POST /api/auth/register with matching password_confirm returns HTTP 201."""
    resp = await client.post(
        "/api/auth/register",
        json={
            "email": f"match-{uuid.uuid4().hex[:8]}@example.com",
            "password": "Password123!",
            "password_confirm": "Password123!",
            "name": "Match User",
        },
    )
    assert resp.status_code == 201
