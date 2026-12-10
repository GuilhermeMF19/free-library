# Bloco 3: Second Brain, Estudo e Assistente IA Gratuito — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Adicionar Pomodoro persistente, Repetição Espaçada (SM-2) + Active Recall com lembretes gratuitos (Google Calendar / `.ics` / SMTP) e um Assistente IA 100% gratuito com RAG e tools dimensionado para operar com folga na VPS de 1 vCPU / 4 GB RAM.

**Architecture:** O backend cria os módulos `study` (Pomodoro, SM-2, cards, `.ics` e scheduler SMTP opcional) e `assistant` (abstração `LLMProvider` com driver `local_gguf` sob demanda + idle-unload + `Semaphore(1)` + `n_threads=1` e driver `openai_compatible`, RAG via `hybrid_search` existente e 4 tools estruturadas). O frontend adiciona `PomodoroWidget`, a rota `/estudo` (`StudyPage`) e o painel `AssistantDrawer`.

**Tech Stack:** Python 3.12, FastAPI, SQLAlchemy 2, Alembic, `llama-cpp-python` (CPU-only opcional em produção), `aiosmtplib` ou `smtplib` em thread, Pytest, React 18, TypeScript, `react-router-dom`, Zustand, Tailwind CSS, Vitest + Testing Library.

**Spec:** [2026-12-09-second-brain-estudo-ia-design.md](file:///home/guilherme/Documentos/projetos/library/docs/superpowers/specs/2026-12-09-second-brain-estudo-ia-design.md)

## Global Constraints

- Custo zero de API: o assistente deve funcionar 100% gratuitamente com `LLM_PROVIDER=local_gguf` (ou `openai_compatible` apontando para endpoint gratuito/local) e `LLM_PROVIDER=mock` nos testes.
- A inferência local na VPS deve usar `asyncio.Semaphore(1)`, `n_threads=1` e descarregar o modelo da RAM após `LLM_IDLE_UNLOAD_SECONDS` (padrão `300s`).
- Soma dos `mem_limit` em `docker-compose.prod.yml` deve permanecer `<= 3000m` (`db: 1000m`, `backend: 1800m`, `frontend: 200m`).
- Concluir Pomodoro ou revisão SM-2 deve chamar `record_gamification_event` do Bloco 2 (`pomodoro_completed` / `review_completed`).
- Modo `shared_readonly` não pode exibir `AssistantDrawer`, criar cards nem salvar sessões Pomodoro.

## Review Focus

- `quality=0` ("Errei") em um card que já estava em intervalo de 30 dias deve resetar `repetitions=0` e `interval_days=1`, mantendo `ease_factor >= 1.3`.
- Duas requisições simultâneas a `/api/assistant/chat` com `local_gguf` devem ser serializadas pelo `Semaphore(1)` sem carregar duas cópias do modelo na RAM.
- Se a LLM emitir JSON malformado ou nome de tool inexistente, o orquestrador deve degradar graciosamente para resposta em texto sem lançar HTTP 500.
- Uma tool `generate_study_cards` ou `schedule_review` nunca pode acessar ou alterar `book_id`/`card_id` pertencente a outro usuário.
- Se `SMTP_HOST` não estiver configurado no `.env`, o `ReminderScheduler` não deve falhar nem gerar spam de erros nos logs; apenas permanece inativo.

---

### Task 1: Schema de Estudo (`pomodoro_sessions`, `study_cards`, `study_review_logs`, `user_study_preferences`) e ajustes de VPS

**Files:**
- Modify: `backend/app/models.py`
- Create: `backend/alembic/versions/0004_second_brain_study.py`
- Modify: `backend/app/config.py` (settings de LLM e SMTP)
- Modify: `backend/app/plans.py` (adicionar `max_study_cards` e `max_daily_ai_messages`)
- Modify: `docker-compose.prod.yml` e `deploy/postgresql.conf` (ajustar `mem_limit` e `shared_buffers`)
- Test: `backend/tests/test_study_schema.py`

**Interfaces:**
- Produces: modelos `PomodoroSession`, `StudyCard`, `StudyReviewLog`, `UserStudyPreference`, settings `llm_provider`, `llm_model_path`, `llm_idle_unload_seconds`, `smtp_host`, `smtp_port`, `smtp_user`, `smtp_password`, `smtp_from`.

- [ ] **Step 1: Escrever teste falhando validando tabelas de estudo e novos limites de plano**

Criar `backend/tests/test_study_schema.py` validando presença das 4 tabelas no metadata do SQLAlchemy e campos `max_study_cards` (`50` free / `1000` premium) e `max_daily_ai_messages` (`15` free / `150` premium) em `PLAN_LIMITS`.

- [ ] **Step 2: Rodar o teste para confirmar que falha**

Run: `backend/.venv/bin/pytest backend/tests/test_study_schema.py -v`
Expected: FAIL.

- [ ] **Step 3: Implementar modelos, migração `0004_second_brain_study.py`, settings e rebalanceamento de memória da VPS**

Adicionar os 4 modelos ORM em `backend/app/models.py`, criar a migração Alembic encadeada a `0003_profile_and_gamification`, estender `PlanLimits` em `plans.py`, adicionar configurações `llm_*` e `smtp_*` em `config.py` e ajustar `docker-compose.prod.yml` (`db: 1000m`, `backend: 1800m`, `frontend: 200m`, volume `llm_models:/app/llm_models`) e `deploy/postgresql.conf` (`shared_buffers = 192MB`).

- [ ] **Step 4: Rodar os testes para confirmar que passam**

Run: `backend/.venv/bin/pytest backend/tests/test_study_schema.py -v`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/app/models.py backend/alembic/versions/0004_second_brain_study.py backend/app/config.py backend/app/plans.py docker-compose.prod.yml deploy/postgresql.conf backend/tests/test_study_schema.py
git commit -m "feat(study): add database schema, plan quotas and VPS memory tuning for Second Brain"
```

---

### Task 2: Algoritmo SM-2, Pomodoro, CRUD de Cards, Export `.ics` e Scheduler SMTP

**Files:**
- Create: `backend/app/modules/study/__init__.py`
- Create: `backend/app/modules/study/sm2.py`
- Create: `backend/app/modules/study/calendar_ics.py`
- Create: `backend/app/modules/study/schemas.py`
- Create: `backend/app/modules/study/usecases.py`
- Create: `backend/app/services/reminders.py`
- Create: `backend/app/routers/study.py`
- Modify: `backend/app/main.py` (registrar `study.router` e `ReminderScheduler` no lifespan)
- Test: `backend/tests/test_study_sm2_and_api.py`

**Interfaces:**
- Consumes: `PomodoroSession`, `StudyCard`, `StudyReviewLog`, `UserStudyPreference`, `record_gamification_event`.
- Produces:
  - `calculate_next_sm2(ease_factor: float, interval_days: int, repetitions: int, quality: int, now: datetime) -> Sm2Result`
  - `build_review_ics(card: StudyCard, library_url: str) -> str`
  - Endpoints:
    - `POST /api/study/pomodoro`, `GET /api/study/pomodoro/summary`
    - `GET /api/study/cards`, `GET /api/study/cards/due`, `POST /api/study/cards`, `DELETE /api/study/cards/{card_id}`
    - `POST /api/study/cards/{card_id}/review` (payload `{ quality: int }` 0..5)
    - `GET /api/study/cards/{card_id}/calendar.ics`
    - `GET /api/study/preferences`, `PATCH /api/study/preferences`

- [ ] **Step 1: Escrever testes falhando para SM-2, Pomodoro, `.ics`, limites de cards e lembretes**

Criar `backend/tests/test_study_sm2_and_api.py` cobrindo:
- `test_sm2_progression_and_reset_on_lapse`: testa sequência `quality=4` (`1d -> 6d -> 15d`), depois `quality=0` reseta para `repetitions=0, interval_days=1` e `ease_factor >= 1.3`.
- `test_pomodoro_completion_persists_and_awards_gamification_xp`
- `test_due_cards_review_flow_updates_next_review_and_logs_review`
- `test_card_ics_export_returns_valid_vcalendar`
- `test_reminder_scheduler_skips_cleanly_when_smtp_unconfigured`

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `backend/.venv/bin/pytest backend/tests/test_study_sm2_and_api.py -v`
Expected: FAIL.

- [ ] **Step 3: Implementar `sm2.py`, `calendar_ics.py`, `study/usecases.py`, `routers/study.py` e `services/reminders.py`**

Implementar SM-2 puro, gerador RFC 5545 `.ics` (`BEGIN:VCALENDAR` / `VEVENT`), endpoints autenticados verificando propriedade do `book_id`/`card_id` e cota `max_study_cards`, integração com `record_gamification_event(..., "pomodoro_completed" | "review_completed")` e `ReminderScheduler` assíncrono opcional quando `settings.smtp_host` estiver definido.

- [ ] **Step 4: Rodar os testes para confirmar que passam**

Run: `backend/.venv/bin/pytest backend/tests/test_study_sm2_and_api.py -v`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/app/modules/study backend/app/services/reminders.py backend/app/routers/study.py backend/app/main.py backend/tests/test_study_sm2_and_api.py
git commit -m "feat(study): add Pomodoro sessions, SM-2 spaced repetition, ICS export and SMTP reminders"
```

---

### Task 3: Serviço LLM 100% Gratuito (`LLMProvider`), RAG e Tools Estruturadas

**Files:**
- Create: `backend/app/services/llm.py`
- Create: `backend/app/modules/assistant/__init__.py`
- Create: `backend/app/modules/assistant/schemas.py`
- Create: `backend/app/modules/assistant/tools.py`
- Create: `backend/app/modules/assistant/usecases.py`
- Create: `backend/app/routers/assistant.py`
- Modify: `backend/app/main.py` (registrar `assistant.router` e fechar provider no shutdown)
- Test: `backend/tests/test_assistant_and_tools.py`

**Interfaces:**
- Consumes: `hybrid_search`, `StudyCard`, `Book`, `get_plan_limits`.
- Produces:
  - `LLMProvider` (Protocol) com implementações `MockLLMProvider`, `LocalGGUFProvider` (`Semaphore(1)`, `n_threads=1`, `idle_unload_seconds` automático) e `OpenAICompatibleProvider` (via `httpx`).
  - `POST /api/assistant/chat` -> `AssistantChatResponse(reply: str, citations: list[CitationOut], tool_results: list[ToolResultOut], client_action: ClientActionOut | None)`
  - `POST /api/assistant/books/{book_id}/generate-cards` -> gera flashcards de Active Recall diretamente de um livro (com fallback heurístico por headings/parágrafos caso o modelo retorne formato inesperado).

- [ ] **Step 1: Escrever testes falhando cobrindo RAG, execução segura de tools, fallback de JSON inválido e isolamento entre usuários**

Criar `backend/tests/test_assistant_and_tools.py` usando `MockLLMProvider` para testar:
- `test_chat_runs_rag_and_returns_citations_from_user_library`
- `test_chat_executes_start_pomodoro_tool_and_returns_client_action`
- `test_chat_executes_generate_study_cards_tool_for_owned_book`
- `test_chat_rejects_tool_access_to_another_users_book`
- `test_chat_handles_malformed_tool_json_gracefully_without_500`
- `test_local_gguf_provider_unloads_model_after_idle_timeout` (com loader mockado validando o ciclo load -> semaphore -> unload).

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `backend/.venv/bin/pytest backend/tests/test_assistant_and_tools.py -v`
Expected: FAIL.

- [ ] **Step 3: Implementar `services/llm.py`, `modules/assistant/*` e `routers/assistant.py`**

Em `services/llm.py`, implementar `LocalGGUFProvider` com carregamento lazy em `asyncio.to_thread`, `asyncio.Semaphore(1)`, `n_threads=1`, `n_ctx=2048` e timer de unload por inatividade (`_unload_after_idle`). Em `modules/assistant/tools.py`, implementar o parser seguro de bloco JSON `{"tool": ..., "args": ...}` com validação Pydantic estrita para `search_library`, `generate_study_cards`, `schedule_review` e `start_pomodoro`, garantindo escopo estrito a `user.id`. Em `routers/assistant.py`, aplicar controle de cota diária por plano.

- [ ] **Step 4: Rodar toda a suíte do backend**

Run: `backend/.venv/bin/pytest backend/tests -v`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/app/services/llm.py backend/app/modules/assistant backend/app/routers/assistant.py backend/app/main.py backend/tests/test_assistant_and_tools.py
git commit -m "feat(assistant): add free on-demand GGUF LLM provider, RAG and structured study tools"
```

---

### Task 4: Frontend — `PomodoroWidget`, Rota `/estudo` (`StudyPage`) e `AssistantDrawer`

**Files:**
- Modify: `frontend/src/types/api.ts`
- Modify: `frontend/src/api/client.ts`
- Create: `frontend/src/store/useStudyStore.ts`
- Create: `frontend/src/utils/googleCalendarLink.ts`
- Create: `frontend/src/components/PomodoroWidget.tsx`
- Create: `frontend/src/components/AssistantDrawer.tsx`
- Create: `frontend/src/pages/StudyPage.tsx`
- Modify: `frontend/src/App.tsx` (rota `/estudo`, botão Estudar, `PomodoroWidget`, `AssistantDrawer`)
- Modify: `frontend/src/components/BookOverlay.tsx` (atalho "Gerar questões / Perguntar à IA" quando autenticado)
- Test: `frontend/src/__tests__/studyAndAssistant.test.tsx`

**Interfaces:**
- Consumes: endpoints `/api/study/*` e `/api/assistant/*`.
- Produces:
  - `useStudyStore`: estado do timer Pomodoro (`startPomodoro(minutes, bookId?)`, `pause`, `reset`), fila de revisão `dueCards`, histórico do chat IA.
  - `buildGoogleCalendarReviewUrl(card: StudyCardDTO): string`
  - Rota `/estudo` (`StudyPage`) e componentes `PomodoroWidget` e `AssistantDrawer`.

- [ ] **Step 1: Escrever testes falhando em `studyAndAssistant.test.tsx`**

Validar:
- `PomodoroWidget` inicia contagem, pausa/reseta e chama `apiClient.completePomodoro` ao zerar o timer.
- `StudyPage` exibe pergunta de Active Recall ocultando a resposta até clicar em "Revelar resposta", envia `reviewCard(id, 4)` e gera URL válida do Google Calendar.
- `AssistantDrawer` envia mensagem, exibe citações clicáveis e dispara `useStudyStore.startPomodoro` quando a resposta contém `client_action.type === 'START_POMODORO'`.
- Em `mode === 'shared_readonly'`, `PomodoroWidget` e `AssistantDrawer` não são exibidos.

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `cd frontend && npm test -- --run src/__tests__/studyAndAssistant.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implementar `useStudyStore`, `googleCalendarLink`, `PomodoroWidget`, `StudyPage`, `AssistantDrawer` e integrar no `App.tsx`**

Implementar a store de estudo separada para não sobrecarregar `useLibraryStore`, conectar todos os endpoints em `api/client.ts`, adicionar rota `/estudo` em `App.tsx` e ocultar recursos de estudo/IA em `shared_readonly`.

- [ ] **Step 4: Rodar testes e build do frontend**

Run: `cd frontend && npm test -- --run && npm run build`
Expected: PASS e build limpo.

- [ ] **Step 5: Commit**

```bash
git add frontend/src
git commit -m "feat(frontend): add PomodoroWidget, Spaced Repetition StudyPage and AI AssistantDrawer"
```
