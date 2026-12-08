# Biblioteca Digital de Conhecimentos Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Construir a v1 full-stack da Biblioteca Digital de Conhecimentos — uma biblioteca virtual em 3D isométrico realista (React Three Fiber) com leitura folheável, edição inline em Markdown, visão estilo PDF, importação de documentos, busca híbrida (PostgreSQL FTS + `pgvector`/ONNX) e base Freemium pronta para rodar em uma VPS de 1 vCPU / 4 GB RAM.

**Architecture:** Frontend SPA responsivo em React + TypeScript + Vite + React Three Fiber (preparado para PWA e empacotamento futuro via Capacitor), servido por Nginx em produção; backend assíncrono em Python 3.12 + FastAPI + SQLAlchemy 2 conectado ao PostgreSQL 16 com `pgvector` e Full-Text Search (GIN em português). Indexação semântica roda em worker único assíncrono com `fastembed` (ONNX quantizado, sem PyTorch) atrás de uma interface `EmbeddingProvider` intercambiável.

**Tech Stack:** Python 3.12 (`uv`), FastAPI, SQLAlchemy 2 (asyncpg), Alembic, PostgreSQL 16 + `pgvector`, `fastembed` (ONNX), `pypdf`, Argon2 + JWT, React 18, TypeScript, Vite, Three.js, `@react-three/fiber`, `@react-three/drei`, Zustand, Tailwind CSS, DOMPurify, Vitest, Pytest, Docker Compose, Nginx.

**Spec:** `docs/superpowers/specs/2026-12-08-biblioteca-digital-design.md`

## Global Constraints

- **VPS alvo (Beta):** 1 vCPU, 4 GB RAM, 50 GB NVMe, 4 TB banda — proibido PyTorch; embeddings locais devem usar ONNX Runtime quantizado (`fastembed`, 384 dims) com fila sequencial (1 job por vez) para não saturar CPU/RAM.
- **Visual 3D:** Cômodo isométrico quadrado com duas paredes de fundo e duas laterais frontais abertas sobre fundo `#000000`, estética PBR realista (nunca cartunesca/neon).
- **Câmera:** Visualização sempre externa ao cômodo; nunca haverá movimentação em primeira pessoa nem personagem. Permitir zoom suave em qualquer local/estante da biblioteca e retorno à vista geral.
- **Idioma:** Interface, dicionário FTS (`portuguese`), seed demo e modelo de embeddings multilingue voltados a pt-BR.
- **Mobile-ready:** Frontend único responsivo com interações mouse + toque, DPR adaptativo e sem dependências incompatíveis com PWA/Capacitor.
- **Freemium na v1:** Limites aplicados obrigatoriamente no backend (`PLAN_LIMIT_REACHED`, HTTP 403): Free = 15 livros, 1 estante (3 prateleiras ativas), 2 móveis decorativos, 1 tema base; Premium = 300 livros, 4 estantes (até 16 prateleiras), todos os móveis e temas. Sem gateway de pagamento nem SMTP na v1.

## Review Focus

- **Visitante no Modo Demo tentando mutar dados ou abusar de uploads:** endpoints `/api/demo/*` devem ser estritamente `GET` (somente leitura); customização no modo demo fica apenas no estado do cliente; criar/editar/importar exige cadastro (testado nas Tasks 6 e 7).
- **Busca imediata após salvar/importar livro com `embedding_status = 'pending'`:** busca híbrida deve fazer fallback transparente para FTS síncrono em português e retornar resultados sem erro (testado na Task 5).
- **Upload de arquivo > 10 MB, PDF corrompido/criptografado ou vazio:** backend deve rejeitar > 10 MB com HTTP `413` e PDFs ilegíveis/vazios com HTTP `422` sem derrubar o worker (testado na Task 4).
- **Remoção de estante com livros ou estouro de cota Freemium:** backend deve bloquear com `409 SHELF_NOT_EMPTY` ou `403 PLAN_LIMIT_REACHED`, nunca descartando livros silenciosamente (testado nas Tasks 3 e 4).
- **HTML malicioso em Markdown importado e prateleiras com > 18 livros no 3D/mobile:** HTML renderizado deve passar por DOMPurify; prateleiras limitam lombadas 3D visíveis a 18 e exibem indicador `+N livros` para a gaveta (testado nas Tasks 9 e 10).

---

## Mapa de Arquivos

- **Raiz & Deploy:** `docker-compose.yml`, `docker-compose.prod.yml`, `.gitignore`, `deploy/nginx.conf`, `deploy/postgresql.conf`, `README.md`
- **Backend (`backend/`):** `pyproject.toml`, `Dockerfile`, `alembic.ini`, `alembic/env.py`, `alembic/versions/0001_initial.py`, `app/config.py`, `app/database.py`, `app/models.py`, `app/schemas.py`, `app/auth.py`, `app/plans.py`, `app/catalog.py`, `app/seed.py`, `app/main.py`, `app/routers/{auth,library,books,search,demo}.py`, `app/services/{importers,chunker,embeddings,indexer,search}.py`, `tests/conftest.py`, `tests/test_*.py`
- **Frontend (`frontend/`):** `package.json`, `Dockerfile`, `vite.config.ts`, `tsconfig.json`, `src/types/api.ts`, `src/api/client.ts`, `src/store/useLibraryStore.ts`, `src/scene/{materials,themes,RoomDiorama,FurnitureModels,CameraRig,Book3D,ShelfGroup,LibraryCanvas}.tsx`, `src/utils/paginateMarkdown.ts`, `src/components/{AuthModal,DemoBanner,CustomizationDrawer,ShelfDrawer,BookOverlay,BookFlipReader,BookInlineEditor,BookPdfView,ImportBookModal,SearchModal}.tsx`, `src/__tests__/*.test.ts(x)`

---

### Task 1: Infraestrutura Base, PostgreSQL (`pgvector`) e Schema do Banco

**Files:**
- Create: `.gitignore`, `docker-compose.yml`
- Create: `backend/pyproject.toml`, `backend/alembic.ini`, `backend/alembic/env.py`, `backend/alembic/versions/0001_initial.py`
- Create: `backend/app/config.py`, `backend/app/database.py`, `backend/app/models.py`, `backend/app/main.py`
- Test: `backend/tests/conftest.py`, `backend/tests/test_db_schema.py`

**Interfaces:**
- Consumes: nenhum (tarefa inicial).
- Produces:
  - `backend/app/config.py`: `Settings` (`database_url`, `jwt_secret`, `embedding_provider`, `embedding_model`, `allow_demo_plan_switch`, `max_upload_bytes=10_485_760`), `get_settings() -> Settings`
  - `backend/app/database.py`: `Base`, `engine`, `async_session_factory`, `get_db() -> AsyncGenerator[AsyncSession, None]`
  - `backend/app/models.py`: ORM models `User`, `Library`, `RoomItem`, `Shelf`, `Book`, `BookChunk` com colunas exatas da spec (incluindo `search_tsv` `TSVECTOR` + `GIN`, `embedding` `Vector(384)` + `HNSW` cosine, `visibility`, `share_token`, `embedding_status`)
  - `backend/app/main.py`: `app: FastAPI` com `GET /api/health`

- [ ] **Step 1: Inicializar repositório git, `.gitignore`, `docker-compose.yml` (PostgreSQL 16 `pgvector/pgvector:pg16` na porta 5432) e `backend/pyproject.toml` (Python 3.12 via `uv`)**
  - Subir Postgres local com `docker compose up -d db` e criar ambiente virtual com `uv venv --python 3.12 backend/.venv && uv pip install --python backend/.venv -e "backend[dev]"`.
- [ ] **Step 2: Escrever o teste de falha `backend/tests/test_db_schema.py`**
  ```python
  async def test_pgvector_extension_and_cascade_schema(db_session):
      # Verifica extensão vector ativa, criação de User -> Library -> RoomItem -> Shelf -> Book -> BookChunk
      # Verifica que deletar Book remove BookChunk em cascata e que índices GIN/HNSW existem
      ...
  ```
- [ ] **Step 3: Rodar o teste e confirmar falha**
  - Run: `backend/.venv/bin/pytest backend/tests/test_db_schema.py -v`
  - Expected: FAIL (`ModuleNotFoundError: No module named 'app'`)
- [ ] **Step 4: Implementar `config.py`, `database.py`, `models.py`, migration `0001_initial.py` (habilitando `CREATE EXTENSION IF NOT EXISTS vector`) e `main.py` (`/api/health`)**
  - Aplicar migration com `cd backend && .venv/bin/alembic upgrade head`.
- [ ] **Step 5: Rodar o teste e confirmar sucesso**
  - Run: `backend/.venv/bin/pytest backend/tests/test_db_schema.py -v`
  - Expected: PASS
- [ ] **Step 6: Commit**
  - `git add .gitignore docker-compose.yml backend && git commit -m "feat: bootstrap backend with PostgreSQL pgvector schema"`

---

### Task 2: Autenticação JWT, Provisionamento de Biblioteca e Limites Freemium

**Files:**
- Create: `backend/app/auth.py`, `backend/app/plans.py`, `backend/app/schemas.py`, `backend/app/routers/auth.py`
- Modify: `backend/app/main.py` (registrar router `/api/auth` e exception handler `PlanLimitExceededError`)
- Test: `backend/tests/test_auth_and_plans.py`

**Interfaces:**
- Consumes: `User`, `Library`, `RoomItem`, `Shelf`, `get_db`, `get_settings` (Task 1).
- Produces:
  - `backend/app/auth.py`: `hash_password(password: str) -> str`, `verify_password(plain: str, hashed: str) -> bool`, `create_access_token(user_id: UUID) -> str`, `create_refresh_token(user_id: UUID) -> str`, `get_current_user(db, token) -> User`
  - `backend/app/plans.py`: `PlanLimits` dataclass, `PLAN_LIMITS: dict[str, PlanLimits]` (`free`: 15 books, 1 bookcase, 3 active shelves, 2 furniture items, 1 theme; `premium`: 300 books, 4 bookcases, 16 shelves, all furniture/themes), `PlanLimitExceededError(resource: str, limit: int, current_plan: str)` → HTTP `403` JSON `{"code": "PLAN_LIMIT_REACHED", "resource": ..., "limit": ..., "current_plan": ...}`
  - `backend/app/routers/auth.py`: `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/refresh`, `GET /api/auth/me`, `POST /api/auth/demo-plan`

- [ ] **Step 1: Escrever os testes de falha em `backend/tests/test_auth_and_plans.py`**
  - `test_register_auto_provisions_single_library_with_default_bookcase_and_3_shelves`
  - `test_duplicate_email_returns_409`
  - `test_login_refresh_and_me_flow`
  - `test_demo_plan_switch_forbidden_when_flag_disabled` (Review Focus)
  - `test_demo_plan_switch_updates_tier_when_flag_enabled`
- [ ] **Step 2: Rodar os testes e confirmar falha**
  - Run: `backend/.venv/bin/pytest backend/tests/test_auth_and_plans.py -v`
  - Expected: FAIL
- [ ] **Step 3: Implementar `auth.py`, `plans.py`, schemas de auth em `schemas.py` e `routers/auth.py`**
  - No `register`: criar `User(plan_tier="free")`, `Library(room_theme="nogueira_classica", lighting_preset="warm")`, `RoomItem(slot_key="wall_left_1", item_type="bookcase", style_variant="classic_walnut", finish_variant="walnut")` e 3 `Shelf` padrão ("Estudos Gerais", "Tecnologia", "Referências").
- [ ] **Step 4: Rodar os testes e confirmar sucesso**
  - Run: `backend/.venv/bin/pytest backend/tests/test_auth_and_plans.py -v`
  - Expected: PASS
- [ ] **Step 5: Commit**
  - `git add backend && git commit -m "feat: add JWT auth, auto library provisioning, and Freemium plan limits"`

---

### Task 3: Catálogo Curado, Customização da Sala e Gerenciamento de Prateleiras

**Files:**
- Create: `backend/app/catalog.py`, `backend/app/routers/library.py`
- Modify: `backend/app/schemas.py`, `backend/app/main.py`
- Test: `backend/tests/test_library_customization.py`

**Interfaces:**
- Consumes: `Library`, `RoomItem`, `Shelf`, `Book`, `get_current_user`, `PLAN_LIMITS`, `PlanLimitExceededError` (Tasks 1–2).
- Produces:
  - `backend/app/catalog.py`: `ROOM_THEMES` (`nogueira_classica` [free], `estudio_carvalho` [premium], `biblioteca_noturna` [premium]), `ROOM_SLOTS` (`wall_left_1`, `wall_left_2`, `wall_right_1`, `wall_right_2`, `corner_left`, `center_floor`, `seating`), `ITEM_CATALOG`, `get_catalog_payload() -> dict`
  - `backend/app/routers/library.py`: `GET /api/catalog`, `GET /api/library`, `PATCH /api/library/theme`, `PUT /api/library/slots/{slot_key}`, `DELETE /api/library/slots/{slot_key}`, `PATCH /api/shelves/{shelf_id}`

- [ ] **Step 1: Escrever os testes de falha em `backend/tests/test_library_customization.py`**
  - `test_get_library_returns_theme_items_shelves_and_books_summary`
  - `test_free_user_blocked_from_premium_theme_and_second_bookcase` (`403 PLAN_LIMIT_REACHED` — Review Focus)
  - `test_premium_user_can_add_up_to_4_bookcases_and_switch_themes`
  - `test_deleting_bookcase_slot_with_books_returns_409_shelf_not_empty` (Review Focus)
  - `test_rename_shelf_updates_name_and_blocks_other_users`
- [ ] **Step 2: Rodar os testes e confirmar falha**
  - Run: `backend/.venv/bin/pytest backend/tests/test_library_customization.py -v`
  - Expected: FAIL
- [ ] **Step 3: Implementar `catalog.py` e `routers/library.py`**
  - Ao adicionar uma nova estante em slot de parede, criar automaticamente suas prateleiras fixas (4 prateleiras no Premium); ao deletar um slot de estante, checar se há livros vinculados e retornar `409 {"code": "SHELF_NOT_EMPTY"}` caso existam.
- [ ] **Step 4: Rodar os testes e confirmar sucesso**
  - Run: `backend/.venv/bin/pytest backend/tests/test_library_customization.py -v`
  - Expected: PASS
- [ ] **Step 5: Commit**
  - `git add backend && git commit -m "feat: add curated room catalog, slot customization, and shelf endpoints"`

---

### Task 4: CRUD de Livros e Importação de Documentos (`.md`, `.txt`, `.pdf`)

**Files:**
- Create: `backend/app/services/importers.py`, `backend/app/routers/books.py`
- Modify: `backend/app/schemas.py`, `backend/app/main.py`
- Test: `backend/tests/test_books_and_import.py`

**Interfaces:**
- Consumes: `Book`, `Shelf`, `Library`, `get_current_user`, `PLAN_LIMITS`, `PlanLimitExceededError`, `get_settings` (Tasks 1–2).
- Produces:
  - `backend/app/services/importers.py`: `ImportValidationError(status_code: int, detail: str)`, `extract_document_content(filename: str, data: bytes, max_bytes: int) -> tuple[str, str, str]` (retorna `(title, content_md, source_type)`)
  - `backend/app/routers/books.py`: `GET /api/books`, `POST /api/books`, `GET /api/books/{book_id}`, `PATCH /api/books/{book_id}`, `DELETE /api/books/{book_id}`, `POST /api/books/import`
  - Hook opcional `enqueue_book_indexing(book_id: UUID)` (injetável, conectado à fila real na Task 5)

- [ ] **Step 1: Escrever os testes de falha em `backend/tests/test_books_and_import.py`**
  - `test_create_read_update_move_and_delete_book_updates_search_tsv`
  - `test_free_user_cannot_exceed_15_books_limit` (`403 PLAN_LIMIT_REACHED` — Review Focus)
  - `test_import_md_txt_and_valid_pdf_creates_book`
  - `test_import_rejects_oversized_file_with_413_and_corrupted_pdf_with_422` (Review Focus)
  - `test_user_cannot_read_or_modify_another_users_book` (`404`)
- [ ] **Step 2: Rodar os testes e confirmar falha**
  - Run: `backend/.venv/bin/pytest backend/tests/test_books_and_import.py -v`
  - Expected: FAIL
- [ ] **Step 3: Implementar `services/importers.py` (`pypdf` + decodificação UTF-8/latin-1) e `routers/books.py`**
  - Atualizar `books.search_tsv = func.to_tsvector('portuguese', title || ' ' || content_md)` sincronamente em toda gravação e marcar `embedding_status = 'pending'`.
- [ ] **Step 4: Rodar os testes e confirmar sucesso**
  - Run: `backend/.venv/bin/pytest backend/tests/test_books_and_import.py -v`
  - Expected: PASS
- [ ] **Step 5: Commit**
  - `git add backend && git commit -m "feat: add book CRUD and md/txt/pdf document importer"`

---

### Task 5: Chunking, Embeddings ONNX (`fastembed`), Worker Assíncrono e Busca Híbrida

**Files:**
- Create: `backend/app/services/chunker.py`, `backend/app/services/embeddings.py`, `backend/app/services/indexer.py`, `backend/app/services/search.py`, `backend/app/routers/search.py`
- Modify: `backend/app/routers/books.py` (enfileirar `indexer.enqueue(book.id)`), `backend/app/main.py` (iniciar/encerrar worker no `lifespan` e registrar `/api/search`)
- Test: `backend/tests/test_search_hybrid.py`

**Interfaces:**
- Consumes: `Book`, `BookChunk`, `Shelf`, `Library`, `get_current_user`, `get_settings` (Tasks 1–4).
- Produces:
  - `backend/app/services/chunker.py`: `ChunkDraft(chunk_index: int, heading_context: str | None, content: str)`, `chunk_markdown(content_md: str, max_words: int = 350, overlap_words: int = 50) -> list[ChunkDraft]`
  - `backend/app/services/embeddings.py`: `EmbeddingProvider` (`Protocol`: `embed_documents(texts: list[str]) -> list[list[float]]`, `embed_query(text: str) -> list[float]`), `FastEmbedProvider` (`intfloat/multilingual-e5-small`, 384 dims, prefixos `"passage: "` / `"query: "`), `HashTestEmbeddingProvider` (determinístico para testes rápidos), `get_embedding_provider() -> EmbeddingProvider`
  - `backend/app/services/indexer.py`: `BookIndexer` (`enqueue(book_id)`, `process_book(db, book_id, provider)`, loop único assíncrono no `lifespan`)
  - `backend/app/services/search.py`: `hybrid_search(db, library_id: UUID, query: str, provider: EmbeddingProvider | None, limit: int = 12) -> list[SearchHit]` (RRF entre FTS português `GIN` e `pgvector` cosine `<=>`, com fallback automático para FTS puro se embeddings estiverem `pending` ou provider indisponível)
  - `backend/app/routers/search.py`: `GET /api/search?q=...`

- [ ] **Step 1: Escrever os testes de falha em `backend/tests/test_search_hybrid.py`**
  - `test_chunk_markdown_preserves_headings_and_overlap`
  - `test_indexer_generates_chunks_and_marks_book_ready`
  - `test_hybrid_search_merges_fts_and_vector_hits_with_highlights`
  - `test_search_returns_fts_hits_when_book_embedding_is_still_pending` (Review Focus)
  - `test_search_handles_portuguese_accents_and_punctuation_only_queries` (Review Focus)
- [ ] **Step 2: Rodar os testes e confirmar falha**
  - Run: `backend/.venv/bin/pytest backend/tests/test_search_hybrid.py -v`
  - Expected: FAIL
- [ ] **Step 3: Implementar `chunker.py`, `embeddings.py`, `indexer.py`, `search.py` e `routers/search.py`**
- [ ] **Step 4: Rodar os testes e confirmar sucesso**
  - Run: `backend/.venv/bin/pytest backend/tests/test_search_hybrid.py -v`
  - Expected: PASS
- [ ] **Step 5: Commit**
  - `git add backend && git commit -m "feat: add async ONNX chunk indexer and PostgreSQL hybrid search"`

---

### Task 6: Seed da Biblioteca Demo, Conta Premium Avaliadora e Endpoints `/api/demo/*`

**Files:**
- Create: `backend/app/seed.py`, `backend/app/routers/demo.py`
- Modify: `backend/app/main.py` (registrar `/api/demo`)
- Test: `backend/tests/test_demo_mode.py`

**Interfaces:**
- Consumes: `User`, `Library`, `RoomItem`, `Shelf`, `Book`, `hybrid_search`, `BookIndexer`, `hash_password` (Tasks 1–5).
- Produces:
  - `backend/app/seed.py`: `seed_demo_data(db: AsyncSession, provider: EmbeddingProvider | None) -> dict` (idempotente: cria biblioteca pública demo com 6 livros ricos de estudo em pt-BR em 3 prateleiras + conta `demo-premium@biblioteca.local` com plano `premium`)
  - `backend/app/routers/demo.py`: `GET /api/demo/library`, `GET /api/demo/books/{book_id}`, `GET /api/demo/search?q=...` (estritamente somente leitura)

- [ ] **Step 1: Escrever os testes de falha em `backend/tests/test_demo_mode.py`**
  - `test_seed_demo_data_is_idempotent`
  - `test_demo_endpoints_allow_unauthenticated_read_and_hybrid_search`
  - `test_demo_endpoints_reject_write_methods` (`405` — Review Focus)
- [ ] **Step 2: Rodar os testes e confirmar falha**
  - Run: `backend/.venv/bin/pytest backend/tests/test_demo_mode.py -v`
  - Expected: FAIL
- [ ] **Step 3: Implementar `seed.py` (com comando executável `python -m app.seed`) e `routers/demo.py`**
- [ ] **Step 4: Rodar os testes e confirmar sucesso**
  - Run: `backend/.venv/bin/pytest backend/tests/test_demo_mode.py -v`
  - Expected: PASS
- [ ] **Step 5: Commit**
  - `git add backend && git commit -m "feat: add idempotent demo library seed and read-only demo endpoints"`

---

### Task 7: Scaffolding do Frontend (React + Vite + TS + Tailwind + PWA + Store Auth/Demo)

**Files:**
- Create: `frontend/package.json`, `frontend/vite.config.ts`, `frontend/tsconfig.json`, `frontend/index.html`, `frontend/src/index.css`, `frontend/src/main.tsx`, `frontend/src/App.tsx`
- Create: `frontend/src/types/api.ts`, `frontend/src/api/client.ts`, `frontend/src/store/useLibraryStore.ts`
- Create: `frontend/src/components/AuthModal.tsx`, `frontend/src/components/DemoBanner.tsx`
- Test: `frontend/src/__tests__/libraryStore.test.ts`

**Interfaces:**
- Consumes: contratos REST das Tasks 2–6.
- Produces:
  - `frontend/src/types/api.ts`: tipos `UserProfile`, `LibraryPayload`, `RoomItemDTO`, `ShelfDTO`, `BookSummaryDTO`, `BookDetailDTO`, `SearchHitDTO`, `CatalogPayload`, `PlanLimitError`
  - `frontend/src/api/client.ts`: `apiClient` (métodos tipados para auth, demo, library, shelves, books, import, search, com refresh automático de JWT)
  - `frontend/src/store/useLibraryStore.ts`: `useLibraryStore` (estado `mode: 'demo' | 'authenticated'`, `library`, `catalog`, `activeBook`, `targetPageSnippet`, `cameraFocus`, `planLimitModal`, ações para tema/slots com modo efêmero no demo e persistência real quando autenticado)

- [ ] **Step 1: Inicializar projeto Vite React TS em `frontend/` (via `nvm` Node 22 + `npm`) com Tailwind, R3F, Drei, Zustand, Lucide, Marked, DOMPurify, `vite-plugin-pwa` e Vitest**
- [ ] **Step 2: Escrever o teste de falha `frontend/src/__tests__/libraryStore.test.ts`**
  - Testa que no modo `demo` trocar tema/móvel altera apenas o estado local sem chamar `PATCH /api/library/theme` (Review Focus).
  - Testa que no modo `authenticated` trocar tema chama a API e que `PLAN_LIMIT_REACHED` abre `planLimitModal`.
- [ ] **Step 3: Rodar o teste e confirmar falha**
  - Run: `cd frontend && npm test -- --run src/__tests__/libraryStore.test.ts`
  - Expected: FAIL
- [ ] **Step 4: Implementar `types/api.ts`, `api/client.ts`, `useLibraryStore.ts`, `AuthModal.tsx`, `DemoBanner.tsx` e shell `App.tsx`**
- [ ] **Step 5: Rodar o teste e confirmar sucesso**
  - Run: `cd frontend && npm test -- --run src/__tests__/libraryStore.test.ts`
  - Expected: PASS
- [ ] **Step 6: Commit**
  - `git add frontend && git commit -m "feat: scaffold React Vite PWA frontend with API client and demo/auth store"`

---

### Task 8: Cena 3D Isométrica Realista, Materiais PBR, Móveis e Câmera Externa com Zoom

**Files:**
- Create: `frontend/src/scene/materials.ts`, `frontend/src/scene/themes.ts`, `frontend/src/scene/slotLayout.ts`
- Create: `frontend/src/scene/RoomDiorama.tsx`, `frontend/src/scene/FurnitureModels.tsx`, `frontend/src/scene/CameraRig.tsx`, `frontend/src/scene/LibraryCanvas.tsx`
- Modify: `frontend/src/App.tsx` (montar `LibraryCanvas` sobre fundo `#000000` com botão "Vista Geral" quando em zoom)
- Test: `frontend/src/__tests__/sceneLayout.test.ts`

**Interfaces:**
- Consumes: `useLibraryStore`, `RoomItemDTO`, `ShelfDTO`, `BookSummaryDTO` (Task 7).
- Produces:
  - `frontend/src/scene/slotLayout.ts`: `SLOT_TRANSFORMS` (coordenadas 3D e rotações exatas dos 7 slots nas 2 paredes e chão), `CAMERA_PRESETS` (`overview` + alvos de zoom por estante/área + `clampCameraZoom`)
  - `frontend/src/scene/themes.ts`: `THEME_CONFIGS` (materiais PBR, cores de parede/piso/madeira, temperatura de luz para `nogueira_classica`, `estudio_carvalho`, `biblioteca_noturna`)
  - `frontend/src/scene/LibraryCanvas.tsx`: `<LibraryCanvas />` pronto para receber `<ShelfGroup />` (Task 9)

- [ ] **Step 1: Escrever o teste de falha `frontend/src/__tests__/sceneLayout.test.ts`**
  - Verifica que todos os 7 `slot_key` da spec têm transformações 3D válidas sem colisão nas 2 paredes abertas.
  - Verifica que `clampCameraZoom` mantém a câmera sempre externa ao cômodo (nunca dentro do quarto / primeira pessoa).
- [ ] **Step 2: Rodar o teste e confirmar falha**
  - Run: `cd frontend && npm test -- --run src/__tests__/sceneLayout.test.ts`
  - Expected: FAIL
- [ ] **Step 3: Implementar `materials.ts` (texturas PBR procedurais de madeira, estuque, tecido, metal), `themes.ts`, `slotLayout.ts`, `RoomDiorama.tsx`, `FurnitureModels.tsx`, `CameraRig.tsx` e `LibraryCanvas.tsx`**
- [ ] **Step 4: Rodar testes e build de produção**
  - Run: `cd frontend && npm test -- --run && npm run build`
  - Expected: PASS e build sem erros de TypeScript
- [ ] **Step 5: Commit**
  - `git add frontend && git commit -m "feat: build realistic isometric 3D library room with PBR materials and zoom camera"`

---

### Task 9: Livros 3D Interativos nas Prateleiras, Gaveta de Estantes e Customização

**Files:**
- Create: `frontend/src/scene/shelfPacking.ts`, `frontend/src/scene/Book3D.tsx`, `frontend/src/scene/ShelfGroup.tsx`
- Create: `frontend/src/components/CustomizationDrawer.tsx`, `frontend/src/components/ShelfDrawer.tsx`
- Modify: `frontend/src/scene/FurnitureModels.tsx` (renderizar `ShelfGroup` nas prateleiras das estantes), `frontend/src/App.tsx` (HUD flutuante: Customizar, Estantes, Novo Livro, Importar, Login/Conta)
- Test: `frontend/src/__tests__/shelfPacking.test.ts`

**Interfaces:**
- Consumes: `useLibraryStore`, `BookSummaryDTO`, `ShelfDTO`, `CatalogPayload`, `LibraryCanvas` (Tasks 7–8).
- Produces:
  - `frontend/src/scene/shelfPacking.ts`: `MAX_VISIBLE_SPINES_PER_SHELF = 18`, `packShelfBooks(books: BookSummaryDTO[]) -> { visible: PlacedBook[]; overflowCount: number }`
  - `frontend/src/scene/Book3D.tsx`: livro 3D com textura de lombada, animação suave de avanço no hover (desktop) / primeiro toque (mobile) e abertura no clique / segundo toque
  - `frontend/src/components/CustomizationDrawer.tsx` e `ShelfDrawer.tsx`

- [ ] **Step 1: Escrever o teste de falha `frontend/src/__tests__/shelfPacking.test.ts`**
  - Verifica que `packShelfBooks` com 25 livros retorna exatamente 18 visíveis sem sobreposição de eixo X e `overflowCount === 7` (Review Focus).
  - Verifica estado de toque em 2 etapas (1º toque destaca/avança, 2º toque abre).
- [ ] **Step 2: Rodar o teste e confirmar falha**
  - Run: `cd frontend && npm test -- --run src/__tests__/shelfPacking.test.ts`
  - Expected: FAIL
- [ ] **Step 3: Implementar `shelfPacking.ts`, `Book3D.tsx`, `ShelfGroup.tsx`, `CustomizationDrawer.tsx`, `ShelfDrawer.tsx` e integrar ao `App.tsx`**
- [ ] **Step 4: Rodar testes e build**
  - Run: `cd frontend && npm test -- --run && npm run build`
  - Expected: PASS
- [ ] **Step 5: Commit**
  - `git add frontend && git commit -m "feat: add interactive 3D books with pull-out hover/touch and room customization UI"`

---

### Task 10: Leitor Folheável, Edição Inline em Markdown, Visão PDF e Importação

**Files:**
- Create: `frontend/src/utils/paginateMarkdown.ts`
- Create: `frontend/src/components/BookOverlay.tsx`, `frontend/src/components/BookFlipReader.tsx`, `frontend/src/components/BookInlineEditor.tsx`, `frontend/src/components/BookPdfView.tsx`, `frontend/src/components/ImportBookModal.tsx`
- Modify: `frontend/src/index.css` (estilos `@media print` para modo PDF e animação 3D de virar página), `frontend/src/App.tsx`
- Test: `frontend/src/__tests__/bookReaderAndSanitize.test.tsx`

**Interfaces:**
- Consumes: `useLibraryStore`, `apiClient`, `BookDetailDTO` (Task 7).
- Produces:
  - `frontend/src/utils/paginateMarkdown.ts`: `renderSafeMarkdown(md: string) -> string` (via `marked` + `DOMPurify`), `paginateMarkdown(md: string, charsPerPage?: number) -> BookPage[]`, `findPageIndexForSnippet(pages: BookPage[], snippet: string) -> number`
  - `frontend/src/components/BookOverlay.tsx`: modal integrado sobre a cena 3D com abas `Ler` (folheável), `Editar` (inline Markdown + metadados + excluir) e `Documento (PDF)` (páginas A4 contínuas + botão imprimir/salvar PDF)
  - `frontend/src/components/ImportBookModal.tsx`: upload `.md`, `.txt`, `.pdf` com validação de 10 MB no cliente

- [ ] **Step 1: Escrever os testes de falha em `frontend/src/__tests__/bookReaderAndSanitize.test.tsx`**
  - Verifica que `renderSafeMarkdown` remove `<script>` e `onerror=` via DOMPurify (Review Focus).
  - Verifica paginação de Markdown longo em múltiplas páginas e `findPageIndexForSnippet` localizando a página certa.
  - Verifica alternância entre modos Ler / Editar / PDF sem desmontar o `BookOverlay`.
- [ ] **Step 2: Rodar os testes e confirmar falha**
  - Run: `cd frontend && npm test -- --run src/__tests__/bookReaderAndSanitize.test.tsx`
  - Expected: FAIL
- [ ] **Step 3: Implementar `paginateMarkdown.ts`, `BookFlipReader.tsx`, `BookInlineEditor.tsx`, `BookPdfView.tsx`, `BookOverlay.tsx` e `ImportBookModal.tsx`**
- [ ] **Step 4: Rodar testes e build**
  - Run: `cd frontend && npm test -- --run && npm run build`
  - Expected: PASS
- [ ] **Step 5: Commit**
  - `git add frontend && git commit -m "feat: add page-flip reader, inline Markdown editor, PDF view, and document import"`

---

### Task 11: Pesquisa Global de Conhecimentos (`Ctrl+K`) e Navegação ao Trecho

**Files:**
- Create: `frontend/src/components/SearchModal.tsx`
- Modify: `frontend/src/App.tsx` (atalho global `Ctrl+K` / `Cmd+K` e botão de busca flutuante)
- Test: `frontend/src/__tests__/searchModal.test.tsx`

**Interfaces:**
- Consumes: `useLibraryStore`, `apiClient`, `SearchHitDTO`, `findPageIndexForSnippet` (Tasks 7, 10).
- Produces:
  - `frontend/src/components/SearchModal.tsx`: barra de busca híbrida com debounce (250 ms), exibição de trechos destacados sanitizados e abertura direta do livro na página correspondente ao clicar no resultado.

- [ ] **Step 1: Escrever o teste de falha `frontend/src/__tests__/searchModal.test.tsx`**
  - Verifica abertura por `Ctrl+K`, chamada a `/api/demo/search` no modo demo vs `/api/search` autenticado, e que clicar num resultado abre o livro passando o trecho alvo.
- [ ] **Step 2: Rodar o teste e confirmar falha**
  - Run: `cd frontend && npm test -- --run src/__tests__/searchModal.test.tsx`
  - Expected: FAIL
- [ ] **Step 3: Implementar `SearchModal.tsx` e integrar ao `App.tsx`**
- [ ] **Step 4: Rodar testes e build**
  - Run: `cd frontend && npm test -- --run && npm run build`
  - Expected: PASS
- [ ] **Step 5: Commit**
  - `git add frontend && git commit -m "feat: add global hybrid search modal with direct navigation to book page"`

---

### Task 12: Empacotamento de Produção para VPS (1 vCPU / 4 GB RAM), Nginx e Documentação

**Files:**
- Create: `backend/Dockerfile`, `frontend/Dockerfile`, `deploy/nginx.conf`, `deploy/postgresql.conf`, `docker-compose.prod.yml`, `README.md`

**Interfaces:**
- Consumes: aplicação completa de `backend/` e `frontend/` (Tasks 1–11).
- Produces: stack containerizada pronta para deploy na VPS de 1 vCPU / 4 GB RAM (`docker compose -f docker-compose.prod.yml up -d --build`) e `README.md` completo para portfólio/LinkedIn (incluindo arquitetura, credenciais da conta avaliadora Premium e guia de empacotamento Capacitor).

- [ ] **Step 1: Criar `backend/Dockerfile` (Python 3.12-slim + `uv`, 1 worker Uvicorn), `frontend/Dockerfile` (Node 22 build → Nginx Alpine), `deploy/nginx.conf` (`client_max_body_size 12m`, gzip, SPA fallback + proxy `/api`), `deploy/postgresql.conf` (`shared_buffers = 256MB`, `effective_cache_size = 1GB`, `work_mem = 8MB`, `max_connections = 50`) e `docker-compose.prod.yml` (com limites `mem_limit` adequados para 4 GB RAM)**
- [ ] **Step 2: Escrever `README.md` com visão geral, arquitetura, execução local, deploy na VPS, conta avaliadora Premium e passos futuros para mobile (Capacitor)**
- [ ] **Step 3: Verificar configuração Docker Compose, suíte completa de testes backend e frontend e build de produção**
  - Run: `docker compose -f docker-compose.prod.yml config -q`
  - Run: `backend/.venv/bin/pytest backend/tests -v`
  - Run: `cd frontend && npm test -- --run && npm run build`
  - Expected: Todos os comandos retornam exit code `0` com 100% dos testes passando.
- [ ] **Step 4: Commit**
  - `git add backend/Dockerfile frontend/Dockerfile deploy docker-compose.prod.yml README.md && git commit -m "chore: add production Docker/Nginx config tuned for 4GB VPS and README"`
