import asyncio
import json
import uuid

from httpx import ASGITransport, AsyncClient
import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.main import app
from app.models import Library, Shelf, StudyCard


async def _register_and_get_shelf(
    client: AsyncClient, db_session: AsyncSession, email: str
) -> tuple[str, uuid.UUID, uuid.UUID]:
    res = await client.post(
        "/api/auth/register",
        json={
            "email": email,
            "password": "Password123!",
            "password_confirm": "Password123!",
            "name": "Pesquisador",
        },
    )
    assert res.status_code == 201, res.text
    data = res.json()
    user_id = uuid.UUID(data["user"]["id"])
    shelf = (
        await db_session.execute(
            select(Shelf)
            .join(Library, Shelf.library_id == Library.id)
            .where(Library.user_id == user_id)
            .order_by(Shelf.position_index.asc())
        )
    ).scalars().first()
    assert shelf is not None
    return data["access_token"], user_id, shelf.id


@pytest.mark.asyncio
async def test_chat_runs_rag_and_returns_citations_from_user_library(
    db_session: AsyncSession,
) -> None:
    """POST /api/assistant/chat retrieves RAG citations from the user's library."""
    from app.services.llm import MockLLMProvider

    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    app.state.llm_provider = MockLLMProvider(
        fixed_reply="Com base nas suas notas, a fotossíntese converte luz em energia química."
    )
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            token, _, shelf_id = await _register_and_get_shelf(
                client, db_session, f"rag-{uuid.uuid4().hex[:8]}@example.com"
            )
            headers = {"Authorization": f"Bearer {token}"}

            book_res = await client.post(
                "/api/books",
                json={
                    "shelf_id": str(shelf_id),
                    "title": "Biologia Celular",
                    "content_md": "# Fotossíntese\n\nA fotossíntese ocorre nos cloroplastos e converte luz solar em energia química.",
                },
                headers=headers,
            )
            assert book_res.status_code == 201, book_res.text

            chat_res = await client.post(
                "/api/assistant/chat",
                json={"message": "O que é fotossíntese?"},
                headers=headers,
            )
            assert chat_res.status_code == 200, chat_res.text
            body = chat_res.json()
            assert "fotossíntese" in body["reply"].lower()
            assert len(body["citations"]) >= 1
            assert body["citations"][0]["title"] == "Biologia Celular"
    finally:
        app.state.llm_provider = None
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_chat_executes_start_pomodoro_tool_and_returns_client_action(
    db_session: AsyncSession,
) -> None:
    """Assistant returns client_action START_POMODORO when LLM emits start_pomodoro tool JSON."""
    from app.services.llm import MockLLMProvider

    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    app.state.llm_provider = MockLLMProvider(
        fixed_reply=json.dumps({"tool": "start_pomodoro", "args": {"minutes": 25}})
    )
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            token, _, _ = await _register_and_get_shelf(
                client, db_session, f"pomo-ai-{uuid.uuid4().hex[:8]}@example.com"
            )
            chat_res = await client.post(
                "/api/assistant/chat",
                json={"message": "Inicie um Pomodoro de 25 minutos"},
                headers={"Authorization": f"Bearer {token}"},
            )
            assert chat_res.status_code == 200, chat_res.text
            body = chat_res.json()
            assert body["client_action"] is not None
            assert body["client_action"]["type"] == "START_POMODORO"
            assert body["client_action"]["minutes"] == 25
    finally:
        app.state.llm_provider = None
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_chat_executes_generate_study_cards_tool_for_owned_book(
    db_session: AsyncSession,
) -> None:
    """generate_study_cards tool creates StudyCards for a book owned by the user."""
    from app.services.llm import MockLLMProvider

    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            token, user_id, shelf_id = await _register_and_get_shelf(
                client, db_session, f"gencards-{uuid.uuid4().hex[:8]}@example.com"
            )
            headers = {"Authorization": f"Bearer {token}"}
            book_res = await client.post(
                "/api/books",
                json={
                    "shelf_id": str(shelf_id),
                    "title": "História Moderna",
                    "content_md": "# Iluminismo\n\nO Iluminismo valorizou a razão e o método científico.\n\n# Revolução Industrial\n\nA mecanização transformou a produção no século XVIII.",
                },
                headers=headers,
            )
            book_id = book_res.json()["id"]

            app.state.llm_provider = MockLLMProvider(
                fixed_reply=json.dumps(
                    {
                        "tool": "generate_study_cards",
                        "args": {"book_id": book_id, "count": 2},
                    }
                )
            )
            chat_res = await client.post(
                "/api/assistant/chat",
                json={"message": "Gere 2 cards deste livro", "book_id": book_id},
                headers=headers,
            )
            assert chat_res.status_code == 200, chat_res.text
            body = chat_res.json()
            assert len(body["tool_results"]) == 1
            assert body["tool_results"][0]["ok"] is True

            cards = (
                await db_session.execute(
                    select(StudyCard).where(StudyCard.user_id == user_id)
                )
            ).scalars().all()
            assert len(cards) == 2
    finally:
        app.state.llm_provider = None
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_chat_rejects_tool_access_to_another_users_book(
    db_session: AsyncSession,
) -> None:
    """generate_study_cards tool cannot read or generate cards from another user's book."""
    from app.services.llm import MockLLMProvider

    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            token_a, _, shelf_a = await _register_and_get_shelf(
                client, db_session, f"owner-{uuid.uuid4().hex[:8]}@example.com"
            )
            book_res = await client.post(
                "/api/books",
                json={
                    "shelf_id": str(shelf_a),
                    "title": "Diário Secreto",
                    "content_md": "# Segredo\n\nInformação privada do usuário A.",
                },
                headers={"Authorization": f"Bearer {token_a}"},
            )
            book_a_id = book_res.json()["id"]

            token_b, user_b_id, _ = await _register_and_get_shelf(
                client, db_session, f"intruder-{uuid.uuid4().hex[:8]}@example.com"
            )
            app.state.llm_provider = MockLLMProvider(
                fixed_reply=json.dumps(
                    {
                        "tool": "generate_study_cards",
                        "args": {"book_id": book_a_id, "count": 2},
                    }
                )
            )
            chat_res = await client.post(
                "/api/assistant/chat",
                json={"message": "Gere cards do livro"},
                headers={"Authorization": f"Bearer {token_b}"},
            )
            assert chat_res.status_code == 200
            body = chat_res.json()
            assert len(body["tool_results"]) == 1
            assert body["tool_results"][0]["ok"] is False

            cards_b = (
                await db_session.execute(
                    select(StudyCard).where(StudyCard.user_id == user_b_id)
                )
            ).scalars().all()
            assert len(cards_b) == 0
    finally:
        app.state.llm_provider = None
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_chat_handles_malformed_tool_json_gracefully_without_500(
    db_session: AsyncSession,
) -> None:
    """Malformed tool JSON or unknown tool name degrades gracefully to text reply."""
    from app.services.llm import MockLLMProvider

    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    app.state.llm_provider = MockLLMProvider(
        fixed_reply='{"tool": "nonexistent_tool", "args": {bad json'
    )
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            token, _, _ = await _register_and_get_shelf(
                client, db_session, f"malformed-{uuid.uuid4().hex[:8]}@example.com"
            )
            chat_res = await client.post(
                "/api/assistant/chat",
                json={"message": "Teste JSON inválido"},
                headers={"Authorization": f"Bearer {token}"},
            )
            assert chat_res.status_code == 200
            body = chat_res.json()
            assert body["tool_results"] == []
            assert isinstance(body["reply"], str)
            assert len(body["reply"]) > 0
    finally:
        app.state.llm_provider = None
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_local_gguf_provider_unloads_model_after_idle_timeout() -> None:
    """LocalGGUFProvider loads lazily under Semaphore(1) and unloads after idle timeout."""
    from app.services.llm import LocalGGUFProvider

    load_calls = 0

    class FakeLlama:
        def create_chat_completion(self, messages, max_tokens=256, temperature=0.3):
            return {"choices": [{"message": {"content": "Resposta local GGUF"}}]}

    def fake_loader(path: str) -> FakeLlama:
        nonlocal load_calls
        load_calls += 1
        return FakeLlama()

    provider = LocalGGUFProvider(
        model_path="/tmp/fake-model.gguf",
        idle_unload_seconds=0.05,
        loader=fake_loader,
    )
    assert provider.is_loaded is False

    reply = await provider.generate([{"role": "user", "content": "Olá"}])
    assert reply == "Resposta local GGUF"
    assert load_calls == 1
    assert provider.is_loaded is True

    await asyncio.sleep(0.12)
    assert provider.is_loaded is False
    await provider.close()


@pytest.mark.asyncio
async def test_local_gguf_provider_serializes_concurrent_calls_and_unloads_on_error() -> None:
    """Concurrent calls load the model once under Semaphore(1), and errors still schedule unload."""
    from app.services.llm import LocalGGUFProvider

    load_calls = 0

    class FlakyLlama:
        def __init__(self) -> None:
            self.calls = 0

        def create_chat_completion(self, messages, max_tokens=256, temperature=0.3):
            self.calls += 1
            if self.calls == 2:
                raise RuntimeError("Context overflow")
            return {"choices": [{"message": {"content": "OK"}}]}

    def fake_loader(path: str) -> FlakyLlama:
        nonlocal load_calls
        load_calls += 1
        return FlakyLlama()

    provider = LocalGGUFProvider(
        model_path="/tmp/fake-model.gguf",
        idle_unload_seconds=0.05,
        loader=fake_loader,
    )

    res1, res2 = await asyncio.gather(
        provider.generate([{"role": "user", "content": "1"}]),
        provider.generate([{"role": "user", "content": "2"}]),
        return_exceptions=True,
    )
    assert res1 == "OK"
    assert isinstance(res2, RuntimeError)
    assert load_calls == 1
    assert provider.is_loaded is True

    await asyncio.sleep(0.12)
    assert provider.is_loaded is False
    await provider.close()


@pytest.mark.asyncio
async def test_chat_404_book_does_not_consume_daily_ai_quota(
    db_session: AsyncSession,
) -> None:
    """Invalid book_id (404) must not decrement the user's daily AI message quota."""
    from app.models import UserStudyPreference
    from app.services.llm import MockLLMProvider

    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    app.state.llm_provider = MockLLMProvider(fixed_reply="OK")
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            token, user_id, _ = await _register_and_get_shelf(
                client, db_session, f"quota-{uuid.uuid4().hex[:8]}@example.com"
            )
            res = await client.post(
                "/api/assistant/chat",
                json={"message": "Oi", "book_id": str(uuid.uuid4())},
                headers={"Authorization": f"Bearer {token}"},
            )
            assert res.status_code == 404

            pref = (
                await db_session.execute(
                    select(UserStudyPreference).where(UserStudyPreference.user_id == user_id)
                )
            ).scalar_one_or_none()
            assert pref is None or pref.ai_messages_today == 0
    finally:
        app.state.llm_provider = None
        app.dependency_overrides.clear()
