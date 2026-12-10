import uuid
from collections.abc import AsyncGenerator

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.database import engine, get_db
from app.main import app
from app.models import Book, Library, RoomItem, Shelf, User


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


async def _register_user(
    client: AsyncClient,
    name: str = "Leitor Teste",
) -> tuple[str, uuid.UUID]:
    """Helper to register a fresh user and return (access_token, user_id)."""
    email = f"lib-{uuid.uuid4().hex[:8]}@example.com"
    resp = await client.post(
        "/api/auth/register",
        json={
            "email": email,
            "password": "strong-password-123",
            "name": name,
        },
    )
    assert resp.status_code == 201
    data = resp.json()
    return data["access_token"], uuid.UUID(data["user"]["id"])


async def _upgrade_user_to_premium(
    db: AsyncSession,
    user_id: uuid.UUID,
) -> None:
    """Promote a user directly to premium in the test database."""
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one()
    user.plan_tier = "premium"
    await db.commit()


async def test_get_library_returns_theme_items_shelves_and_books_summary(
    client: AsyncClient,
    db_session_isolated: AsyncSession,
) -> None:
    """GET /api/catalog is public and GET /api/library returns full room state with book summaries."""
    unauth_lib = await client.get("/api/library")
    assert unauth_lib.status_code == 401

    catalog_resp = await client.get("/api/catalog")
    assert catalog_resp.status_code == 200
    catalog = catalog_resp.json()
    assert set(catalog["themes"].keys()) == {
        "nogueira_classica",
        "estudio_carvalho",
        "biblioteca_noturna",
        "jardim_botanico",
        "atelier_minimalista",
    }
    assert set(catalog["slots"].keys()) == {
        "wall_left_1",
        "wall_left_2",
        "wall_right_1",
        "wall_right_2",
        "corner_left",
        "corner_right",
        "center_floor",
        "seating",
        "side_table",
    }
    assert "bookcase" in catalog["items"]

    token, user_id = await _register_user(client)

    lib_row = (
        await db_session_isolated.execute(
            select(Library).where(Library.user_id == user_id)
        )
    ).scalar_one()
    first_shelf = (
        await db_session_isolated.execute(
            select(Shelf)
            .where(Shelf.library_id == lib_row.id)
            .order_by(Shelf.position_index)
        )
    ).scalars().first()
    assert first_shelf is not None

    sample_book = Book(
        library_id=lib_row.id,
        shelf_id=first_shelf.id,
        position_on_shelf=0,
        title="Arquitetura Limpa",
        content_md="# Cap 1\n\nConteudo extenso do livro.",
        spine_color="#6b2d26",
        spine_style="classic",
        source_type="manual",
    )
    db_session_isolated.add(sample_book)
    await db_session_isolated.commit()

    resp = await client.get(
        "/api/library",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 200
    data = resp.json()

    assert data["room_theme"] == "nogueira_classica"
    assert data["lighting_preset"] == "warm"
    assert len(data["room_items"]) == 1
    assert data["room_items"][0]["slot_key"] == "wall_left_1"
    assert data["room_items"][0]["item_type"] == "bookcase"

    assert len(data["shelves"]) == 4
    assert [s["name"] for s in data["shelves"]] == [
        "Estudos Gerais",
        "Tecnologia",
        "Referências",
        "Anotações",
    ]
    assert data["shelves"][0]["book_count"] == 1
    assert data["shelves"][1]["book_count"] == 0

    assert len(data["books"]) == 1
    book_summary = data["books"][0]
    assert book_summary["id"] == str(sample_book.id)
    assert book_summary["shelf_id"] == str(first_shelf.id)
    assert book_summary["title"] == "Arquitetura Limpa"
    assert book_summary["spine_color"] == "#6b2d26"
    assert "content_md" not in book_summary


async def test_free_user_blocked_from_premium_theme_and_second_bookcase(
    client: AsyncClient,
) -> None:
    """Free users receive 403 PLAN_LIMIT_REACHED on premium themes, >1 bookcase, and >2 furniture items."""
    token, _ = await _register_user(client)
    headers = {"Authorization": f"Bearer {token}"}

    # Premium themes are blocked
    for premium_theme in ("estudio_carvalho", "biblioteca_noturna"):
        resp = await client.patch(
            "/api/library/theme",
            json={"room_theme": premium_theme},
            headers=headers,
        )
        assert resp.status_code == 403
        assert resp.json() == {
            "code": "PLAN_LIMIT_REACHED",
            "resource": "themes",
            "limit": 1,
            "current_plan": "free",
        }

    # Base theme remains allowed (and lighting preset can be updated)
    ok_theme = await client.patch(
        "/api/library/theme",
        json={"room_theme": "nogueira_classica", "lighting_preset": "warm"},
        headers=headers,
    )
    assert ok_theme.status_code == 200
    assert ok_theme.json()["room_theme"] == "nogueira_classica"

    # Adding a second bookcase in wall_left_2 is blocked
    second_bookcase = await client.put(
        "/api/library/slots/wall_left_2",
        json={
            "item_type": "bookcase",
            "style_variant": "classic_walnut",
            "finish_variant": "walnut",
        },
        headers=headers,
    )
    assert second_bookcase.status_code == 403
    assert second_bookcase.json() == {
        "code": "PLAN_LIMIT_REACHED",
        "resource": "bookcases",
        "limit": 1,
        "current_plan": "free",
    }

    # Updating style/finish of the existing bookcase in wall_left_1 is allowed
    update_existing = await client.put(
        "/api/library/slots/wall_left_1",
        json={
            "item_type": "bookcase",
            "style_variant": "minimal_oak",
            "finish_variant": "oak",
        },
        headers=headers,
    )
    assert update_existing.status_code == 200
    assert update_existing.json()["room_items"][0]["style_variant"] == "minimal_oak"
    assert len(update_existing.json()["shelves"]) == 4

    # Up to 2 decorative furniture items allowed for free users
    lamp = await client.put(
        "/api/library/slots/corner_left",
        json={
            "item_type": "floor_lamp",
            "style_variant": "brass_arch",
            "finish_variant": "brass",
        },
        headers=headers,
    )
    assert lamp.status_code == 200

    rug = await client.put(
        "/api/library/slots/center_floor",
        json={
            "item_type": "rug",
            "style_variant": "persian_woven",
            "finish_variant": "burgundy",
        },
        headers=headers,
    )
    assert rug.status_code == 200

    # 3rd decorative furniture item is blocked
    chair = await client.put(
        "/api/library/slots/seating",
        json={
            "item_type": "armchair",
            "style_variant": "chesterfield",
            "finish_variant": "cognac_leather",
        },
        headers=headers,
    )
    assert chair.status_code == 403
    assert chair.json() == {
        "code": "PLAN_LIMIT_REACHED",
        "resource": "furniture_items",
        "limit": 2,
        "current_plan": "free",
    }


async def test_premium_user_can_add_up_to_4_bookcases_and_switch_themes(
    client: AsyncClient,
    db_session_isolated: AsyncSession,
) -> None:
    """Premium users can switch all themes, place 4 bookcases (auto-creating 4 shelves each), and add all furniture."""
    token, user_id = await _register_user(client)
    await _upgrade_user_to_premium(db_session_isolated, user_id)
    headers = {"Authorization": f"Bearer {token}"}

    # Switch between premium themes
    for theme in ("estudio_carvalho", "biblioteca_noturna"):
        resp = await client.patch(
            "/api/library/theme",
            json={"room_theme": theme},
            headers=headers,
        )
        assert resp.status_code == 200
        assert resp.json()["room_theme"] == theme

    # Add 3 extra bookcases (wall_left_1 already exists with 3 shelves)
    for slot_key in ("wall_left_2", "wall_right_1", "wall_right_2"):
        resp = await client.put(
            f"/api/library/slots/{slot_key}",
            json={
                "item_type": "bookcase",
                "style_variant": "amber_library",
                "finish_variant": "amber_wood",
            },
            headers=headers,
        )
        assert resp.status_code == 200

    # Add decorative items across remaining slots
    for slot_key, payload in (
        (
            "corner_left",
            {"item_type": "plant", "style_variant": "fiddle_leaf", "finish_variant": "terracotta"},
        ),
        (
            "center_floor",
            {"item_type": "rug", "style_variant": "herringbone_wool", "finish_variant": "oatmeal"},
        ),
        (
            "seating",
            {"item_type": "armchair", "style_variant": "lounge_nordic", "finish_variant": "olive_velvet"},
        ),
    ):
        resp = await client.put(
            f"/api/library/slots/{slot_key}",
            json=payload,
            headers=headers,
        )
        assert resp.status_code == 200

    lib_resp = await client.get("/api/library", headers=headers)
    assert lib_resp.status_code == 200
    lib_data = lib_resp.json()

    bookcases = [i for i in lib_data["room_items"] if i["item_type"] == "bookcase"]
    assert len(bookcases) == 4
    assert len(lib_data["room_items"]) == 7

    # 4 shelves on initial wall_left_1 + 4 shelves on each of the 3 added bookcases = 16
    assert len(lib_data["shelves"]) == 16
    for added_bc in bookcases:
        if added_bc["slot_key"] != "wall_left_1":
            bc_shelves = [s for s in lib_data["shelves"] if s["room_item_id"] == added_bc["id"]]
            assert len(bc_shelves) == 4
            assert [s["position_index"] for s in bc_shelves] == [0, 1, 2, 3]


async def test_deleting_bookcase_slot_with_books_returns_409_shelf_not_empty(
    client: AsyncClient,
    db_session_isolated: AsyncSession,
) -> None:
    """Deleting (or replacing) a bookcase slot that contains books fails with 409 SHELF_NOT_EMPTY."""
    token, user_id = await _register_user(client)
    await _upgrade_user_to_premium(db_session_isolated, user_id)
    headers = {"Authorization": f"Bearer {token}"}

    # Add a second bookcase in wall_right_1
    add_bc = await client.put(
        "/api/library/slots/wall_right_1",
        json={
            "item_type": "bookcase",
            "style_variant": "classic_walnut",
            "finish_variant": "walnut",
        },
        headers=headers,
    )
    assert add_bc.status_code == 200
    data = add_bc.json()
    bc_right = next(i for i in data["room_items"] if i["slot_key"] == "wall_right_1")
    bc_right_shelf = next(s for s in data["shelves"] if s["room_item_id"] == bc_right["id"])

    # Put a book on one of wall_right_1's shelves
    lib_row = (
        await db_session_isolated.execute(
            select(Library).where(Library.user_id == user_id)
        )
    ).scalar_one()
    book = Book(
        library_id=lib_row.id,
        shelf_id=uuid.UUID(bc_right_shelf["id"]),
        position_on_shelf=0,
        title="Sistemas Distribuidos",
        content_md="# Consenso\n\nRaft e Paxos.",
    )
    db_session_isolated.add(book)
    await db_session_isolated.commit()

    # Attempt to delete the bookcase slot -> 409 SHELF_NOT_EMPTY
    del_resp = await client.delete("/api/library/slots/wall_right_1", headers=headers)
    assert del_resp.status_code == 409
    del_body = del_resp.json()
    assert del_body["code"] == "SHELF_NOT_EMPTY"

    # Attempt to replace the bookcase slot with a desk -> also 409 SHELF_NOT_EMPTY
    replace_resp = await client.put(
        "/api/library/slots/wall_right_1",
        json={
            "item_type": "desk",
            "style_variant": "classic_desk",
            "finish_variant": "walnut",
        },
        headers=headers,
    )
    assert replace_resp.status_code == 409
    assert replace_resp.json()["code"] == "SHELF_NOT_EMPTY"

    # Bookcase and book are still intact
    after_fail = await client.get("/api/library", headers=headers)
    assert any(i["slot_key"] == "wall_right_1" for i in after_fail.json()["room_items"])
    assert len(after_fail.json()["books"]) == 1

    # Remove the book, then deleting the empty bookcase slot succeeds
    await db_session_isolated.delete(book)
    await db_session_isolated.commit()

    del_ok = await client.delete("/api/library/slots/wall_right_1", headers=headers)
    assert del_ok.status_code == 200
    assert not any(i["slot_key"] == "wall_right_1" for i in del_ok.json()["room_items"])
    assert len(del_ok.json()["shelves"]) == 4


async def test_rename_shelf_updates_name_and_blocks_other_users(
    client: AsyncClient,
) -> None:
    """PATCH /api/shelves/{shelf_id} renames the owner's shelf and blocks other users with 404."""
    token_a, _ = await _register_user(client, name="Usuario A")
    token_b, _ = await _register_user(client, name="Usuario B")

    lib_a = await client.get(
        "/api/library",
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert lib_a.status_code == 200
    shelf_a = lib_a.json()["shelves"][0]
    shelf_id = shelf_a["id"]

    # Owner renames shelf
    rename_ok = await client.patch(
        f"/api/shelves/{shelf_id}",
        json={"name": "Arquitetura & Sistemas"},
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert rename_ok.status_code == 200
    assert rename_ok.json()["id"] == shelf_id
    assert rename_ok.json()["name"] == "Arquitetura & Sistemas"

    # Other user is blocked (404) and name stays intact
    rename_other = await client.patch(
        f"/api/shelves/{shelf_id}",
        json={"name": "Tentativa Indevida"},
        headers={"Authorization": f"Bearer {token_b}"},
    )
    assert rename_other.status_code == 404

    lib_a_after = await client.get(
        "/api/library",
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert lib_a_after.json()["shelves"][0]["name"] == "Arquitetura & Sistemas"

    # Blank name is rejected
    blank_resp = await client.patch(
        f"/api/shelves/{shelf_id}",
        json={"name": "   "},
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert blank_resp.status_code == 422


async def test_catalog_exposes_new_slots_items_and_premium_themes(
    client: AsyncClient,
) -> None:
    """Catalog exposes the 2 new slots, 5 premium furniture items, and 2 premium themes."""
    resp = await client.get("/api/catalog")
    assert resp.status_code == 200
    catalog = resp.json()

    for theme_key in ("jardim_botanico", "atelier_minimalista"):
        assert theme_key in catalog["themes"]
        assert catalog["themes"][theme_key]["plan_tier"] == "premium"

    assert "corner_right" in catalog["slots"]
    assert "side_table" in catalog["slots"]
    assert "coffee_table" in catalog["slots"]["side_table"]["allowed_item_types"]
    assert "globe_stand" in catalog["slots"]["corner_right"]["allowed_item_types"]
    assert "trophy_pedestal" in catalog["slots"]["corner_right"]["allowed_item_types"]

    for item_key in (
        "coffee_table",
        "globe_stand",
        "wall_clock",
        "study_board",
        "trophy_pedestal",
    ):
        assert item_key in catalog["items"]
        assert catalog["items"][item_key]["plan_tier"] == "premium"

    for base_item in ("bookcase", "desk", "wall_art", "floor_lamp", "plant", "rug", "armchair"):
        assert catalog["items"][base_item]["plan_tier"] == "free"


async def test_free_user_cannot_place_premium_furniture_item_or_new_premium_theme(
    client: AsyncClient,
) -> None:
    """Free users receive 403 PLAN_LIMIT_REACHED for premium furniture items and new premium themes."""
    token, _ = await _register_user(client)
    headers = {"Authorization": f"Bearer {token}"}

    slot_resp = await client.put(
        "/api/library/slots/corner_right",
        json={
            "item_type": "globe_stand",
            "style_variant": "antique_brass",
            "finish_variant": "brass",
        },
        headers=headers,
    )
    assert slot_resp.status_code == 403
    assert slot_resp.json()["code"] == "PLAN_LIMIT_REACHED"

    theme_resp = await client.patch(
        "/api/library/theme",
        json={"room_theme": "jardim_botanico"},
        headers=headers,
    )
    assert theme_resp.status_code == 403
    assert theme_resp.json()["code"] == "PLAN_LIMIT_REACHED"


async def test_premium_user_can_place_new_items_in_new_slots_and_switch_to_new_themes(
    client: AsyncClient,
    db_session_isolated: AsyncSession,
) -> None:
    """Premium users can place the new furniture items in the new slots and use new premium themes."""
    token, user_id = await _register_user(client, name="Premium Bloco 4")
    await _upgrade_user_to_premium(db_session_isolated, user_id)
    headers = {"Authorization": f"Bearer {token}"}

    corner_resp = await client.put(
        "/api/library/slots/corner_right",
        json={
            "item_type": "trophy_pedestal",
            "style_variant": "elo_pedestal",
            "finish_variant": "obsidian",
        },
        headers=headers,
    )
    assert corner_resp.status_code == 200
    assert any(
        i["slot_key"] == "corner_right" and i["item_type"] == "trophy_pedestal"
        for i in corner_resp.json()["room_items"]
    )

    side_resp = await client.put(
        "/api/library/slots/side_table",
        json={
            "item_type": "coffee_table",
            "style_variant": "round_side",
            "finish_variant": "walnut",
        },
        headers=headers,
    )
    assert side_resp.status_code == 200
    assert any(
        i["slot_key"] == "side_table" and i["item_type"] == "coffee_table"
        for i in side_resp.json()["room_items"]
    )

    theme_resp = await client.patch(
        "/api/library/theme",
        json={"room_theme": "atelier_minimalista"},
        headers=headers,
    )
    assert theme_resp.status_code == 200
    assert theme_resp.json()["room_theme"] == "atelier_minimalista"
