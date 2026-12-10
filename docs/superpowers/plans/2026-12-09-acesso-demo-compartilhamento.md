# Bloco 1: Acesso, Demo Efêmero e Compartilhamento — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implementar visibilidade de biblioteca (`private` / `unlisted` / `public`) com visualização 100% somente leitura via `react-router-dom`, sandbox demo com anotações gerais e edições efêmeras em memória, confirmação de senha no cadastro e remoção total da conta avaliadora do login público.

**Architecture:** O backend adiciona `public_slug` em `Library`, um módulo dedicado `shared` para leitura/busca de bibliotecas compartilhadas, validação de `password_confirm` no cadastro e separação completa entre a biblioteca demo de visitantes e a conta admin Premium no `seed.py`. O frontend introduz `react-router-dom` (`/` , `/b/:slug`, `/s/:token`), um modo `shared_readonly` que suprime toda UI de escrita, edições em memória para `demo`, modal `ShareModal` e limpeza do `AuthModal`.

**Tech Stack:** Python 3.12, FastAPI, SQLAlchemy 2, Alembic, PostgreSQL 16 + pgvector, Pytest, React 18, TypeScript, `react-router-dom`, Zustand, Tailwind CSS, Vitest + Testing Library.

**Spec:** [2026-12-09-acesso-demo-compartilhamento-design.md](file:///home/guilherme/Documentos/projetos/library/docs/superpowers/specs/2026-12-09-acesso-demo-compartilhamento-design.md)

## Global Constraints

- Nunca expor credenciais, e-mail ou atalho da conta admin/avaliadora no bundle do frontend.
- Em `mode === 'shared_readonly'` (`/b/:slug` e `/s/:token`), **nenhum** controle de alteração (criar, editar, importar, excluir, customizar, renomear prateleira) pode ser renderizado.
- Alterações em `mode === 'demo'` devem existir apenas na memória do Zustand e desaparecer completamente ao recarregar a página (sem `localStorage` e sem chamadas de escrita à API).
- Livros do seed demo não devem ser de programação/TI; devem ser anotações gerais de estudo em português.
- Manter os tetos de plano atuais em `backend/app/plans.py` intactos.

## Review Focus

- Biblioteca alterada de `public` ou `unlisted` de volta para `private` deve passar a retornar HTTP `404` imediatamente nas URLs `/b/:slug` e `/s/:token`.
- Regenerar `share_token` deve invalidar o link antigo (HTTP `404`) e ativar o novo link imediatamente.
- Slugs com acentos, espaços ou caracteres inválidos devem ser normalizados ou rejeitados com HTTP `422`, e slugs duplicados devem retornar HTTP `409` (`SLUG_ALREADY_TAKEN`).
- Livros individuais marcados com `visibility == "private"` nunca devem aparecer em `/api/shared/slug/*` nem `/api/shared/token/*` (nem na listagem, nem no detalhe, nem na busca).
- Editar ou criar um livro em `mode === 'demo'` e depois buscar ou abrir esse livro deve refletir a versão em memória sem disparar `POST`/`PATCH` para o backend.

---

### Task 1: Migração Alembic e campo `public_slug` em `Library`

**Files:**
- Modify: `backend/app/models.py:38-77`
- Create: `backend/alembic/versions/0002_library_public_slug.py`
- Modify: `backend/app/modules/library/schemas.py`
- Test: `backend/tests/test_db_schema.py`

**Interfaces:**
- Produces: coluna `Library.public_slug: Mapped[str | None]` (`String(80)`, `unique=True`, `index=True`, `nullable=True`) e campos `visibility`, `public_slug`, `share_token` serializados em `LibraryOut` / `LibraryResponse`.

- [ ] **Step 1: Escrever teste falhando validando a coluna `public_slug` no ORM**

Adicionar teste em `backend/tests/test_db_schema.py`:

```python
def test_library_has_public_slug_column():
    columns = Library.__table__.columns
    assert "public_slug" in columns
    assert columns["public_slug"].nullable is True
    assert columns["public_slug"].unique is True
```

- [ ] **Step 2: Rodar o teste para confirmar que falha**

Run: `backend/.venv/bin/pytest backend/tests/test_db_schema.py::test_library_has_public_slug_column -v`
Expected: FAIL (`AssertionError: assert 'public_slug' in columns`).

- [ ] **Step 3: Adicionar `public_slug` em `backend/app/models.py`, criar migração `0002_library_public_slug.py` e expor no schema**

Em `Library`, adicionar `public_slug: Mapped[str | None] = mapped_column(String(80), unique=True, index=True, nullable=True)`. Criar migração Alembic encadeada a `0001_initial` adicionando a coluna e índice único. Garantir que `LibraryResponse` em `backend/app/modules/library/schemas.py` exponha `visibility: Literal["private", "unlisted", "public"]`, `public_slug: str | None` e `share_token: str | None` (este último apenas para o dono autenticado; omitido/nulo nas respostas compartilhadas).

- [ ] **Step 4: Rodar os testes e migração para confirmar que passam**

Run: `backend/.venv/bin/pytest backend/tests/test_db_schema.py -v`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/app/models.py backend/alembic/versions/0002_library_public_slug.py backend/app/modules/library/schemas.py backend/tests/test_db_schema.py
git commit -m "feat(db): add public_slug column to libraries"
```

---

### Task 2: Endpoint de visibilidade (`PATCH /api/library/visibility`) e módulo `shared` somente leitura

**Files:**
- Create: `backend/app/modules/shared/__init__.py`
- Create: `backend/app/modules/shared/usecases.py`
- Create: `backend/app/routers/shared.py`
- Modify: `backend/app/modules/library/schemas.py`
- Modify: `backend/app/modules/library/usecases.py`
- Modify: `backend/app/routers/library.py`
- Modify: `backend/app/main.py`
- Test: `backend/tests/test_library_sharing.py`

**Interfaces:**
- Consumes: `Library.public_slug`, `Library.share_token`, `Library.visibility`, `build_library_response`, `hybrid_search`, `build_search_response`.
- Produces:
  - `PATCH /api/library/visibility` com payload `LibraryVisibilityUpdateRequest(visibility: Literal["private", "unlisted", "public"], public_slug: str | None = None, regenerate_share_token: bool = False) -> LibraryResponse`
  - `GET /api/shared/slug/{slug}`, `GET /api/shared/slug/{slug}/books/{book_id}`, `GET /api/shared/slug/{slug}/search`
  - `GET /api/shared/token/{token}`, `GET /api/shared/token/{token}/books/{book_id}`, `GET /api/shared/token/{token}/search`

- [ ] **Step 1: Escrever testes falhando cobrindo visibilidade, revogação de token, colisão de slug e isolamento de livros privados**

Criar `backend/tests/test_library_sharing.py` com testes para:
- `test_private_library_is_not_accessible_by_slug_or_token`: biblioteca `private` retorna `404` em `/api/shared/slug/*` e `/api/shared/token/*`.
- `test_unlisted_library_generates_token_and_regenerating_revokes_old_link`: alternar para `unlisted` gera `share_token`, permite leitura em `/api/shared/token/{token}`, e `regenerate_share_token=True` invalida o token anterior (`404`).
- `test_public_library_slug_normalization_uniqueness_and_readonly_access`: alternar para `public` aceita/normaliza `public_slug`, retorna `409` se outro usuário tentar o mesmo slug, e permite `GET /api/shared/slug/{slug}`, detalhe de livro e busca.
- `test_shared_endpoints_never_expose_private_books_or_share_token`: livro com `visibility="private"` não aparece na listagem, detalhe (`404`) nem busca; resposta pública omite `share_token`.

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `backend/.venv/bin/pytest backend/tests/test_library_sharing.py -v`
Expected: FAIL (`404` nas rotas novas).

- [ ] **Step 3: Implementar `update_library_visibility` e o módulo/router `shared`**

Em `backend/app/modules/library/usecases.py`, implementar `update_library_visibility(db, user, payload)` normalizando `public_slug` com regex `^[a-z0-9]+(?:-[a-z0-9]+)*$` (3–60 chars), gerando slug único automático quando ausente no modo `public`, verificando conflito (`HTTP 409`, `code: "SLUG_ALREADY_TAKEN"`) e gerando `share_token = secrets.token_urlsafe(24)` quando necessário. Em `backend/app/modules/shared/usecases.py` e `backend/app/routers/shared.py`, implementar resolução por `slug` (exigindo `visibility == "public"`) e por `token` (exigindo `visibility in ("unlisted", "public")`), reutilizando `build_library_response(..., exclude_private_books=True)` e `hybrid_search(..., exclude_private_books=True)` e limpando `share_token=None` no DTO público. Registrar `shared.router` em `backend/app/main.py`.

- [ ] **Step 4: Rodar os testes para confirmar que passam**

Run: `backend/.venv/bin/pytest backend/tests/test_library_sharing.py -v`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/app/modules/shared backend/app/routers/shared.py backend/app/modules/library backend/app/routers/library.py backend/app/main.py backend/tests/test_library_sharing.py
git commit -m "feat(sharing): add library visibility controls and read-only shared endpoints"
```

---

### Task 3: Validação de confirmação de senha no backend e separação Demo vs Admin no `seed.py`

**Files:**
- Modify: `backend/app/modules/auth/schemas.py:75-83`
- Modify: `backend/app/seed.py`
- Modify: `backend/app/modules/demo/usecases.py:13-42`
- Modify: `backend/tests/test_auth_and_plans.py`
- Modify: `backend/tests/test_demo_mode.py`

**Interfaces:**
- Produces:
  - `RegisterRequest` validando `password_confirm` quando fornecido (`HTTP 422` se diferente de `password`).
  - `DEMO_SANDBOX_EMAIL = "demo-sandbox@biblioteca.local"` para a biblioteca demo de visitantes (5–6 anotações gerais de estudo, sem conteúdo de programação).
  - Conta admin/avaliadora separada configurada via `ADMIN_EMAIL` (default `admin@biblioteca.local` ou `DEMO_PREMIUM_EMAIL` se legado) e `ADMIN_PASSWORD` / `DEMO_PREMIUM_PASSWORD`.

- [ ] **Step 1: Escrever testes falhando para confirmação de senha e conteúdo não-técnico da biblioteca demo**

Adicionar em `backend/tests/test_auth_and_plans.py`:
- `test_register_rejects_mismatched_password_confirm`: `POST /api/auth/register` com `password != password_confirm` retorna `422`.
- `test_register_accepts_matching_password_confirm`: `POST /api/auth/register` com `password == password_confirm` retorna `201`.

Adicionar em `backend/tests/test_demo_mode.py`:
- `test_demo_library_contains_general_study_notes_not_programming`: verifica que os títulos/conteúdos do demo não contêm termos como `FastAPI`, `PostgreSQL`, `Sistemas Distribuídos` e pertencem à biblioteca demo isolada da conta admin.

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `backend/.venv/bin/pytest backend/tests/test_auth_and_plans.py backend/tests/test_demo_mode.py -v`
Expected: FAIL.

- [ ] **Step 3: Atualizar `RegisterRequest`, `seed.py` e `demo/usecases.py`**

Adicionar `password_confirm: str | None = Field(default=None, max_length=128)` e `@model_validator(mode="after")` em `RegisterRequest`. Em `seed.py`, separar `_ensure_demo_sandbox_user` (`demo-sandbox@biblioteca.local`, plano `free`, 1 estante, 4 prateleiras temáticas gerais, 5–6 livros de anotações gerais: sono/memória, história antiga, filosofia estoica, biologia celular, método científico, culinária/fermentação) de `_ensure_admin_user` (plano `premium`, biblioteca privada própria). Atualizar `get_demo_library_row` em `backend/app/modules/demo/usecases.py` para buscar prioritariamente `DEMO_SANDBOX_EMAIL`.

- [ ] **Step 4: Rodar a suíte de testes do backend**

Run: `backend/.venv/bin/pytest backend/tests -v`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/app/modules/auth/schemas.py backend/app/seed.py backend/app/modules/demo/usecases.py backend/tests/test_auth_and_plans.py backend/tests/test_demo_mode.py
git commit -m "feat(auth,demo): validate password confirmation and decouple general demo sandbox from admin"
```

---

### Task 4: Frontend — `react-router-dom`, modo `shared_readonly` e `ShareModal`

**Files:**
- Modify: `frontend/package.json`
- Modify: `frontend/src/types/api.ts`
- Modify: `frontend/src/api/client.ts`
- Modify: `frontend/src/store/useLibraryStore.ts`
- Modify: `frontend/src/main.tsx`
- Modify: `frontend/src/App.tsx`
- Create: `frontend/src/components/ShareModal.tsx`
- Modify: `frontend/src/components/BookOverlay.tsx`
- Modify: `frontend/src/components/ShelfDrawer.tsx`
- Test: `frontend/src/__tests__/sharedReadonly.test.tsx`

**Interfaces:**
- Consumes: endpoints `/api/library/visibility`, `/api/shared/slug/{slug}*`, `/api/shared/token/{token}*`.
- Produces:
  - `AppMode = 'demo' | 'authenticated' | 'shared_readonly'`
  - Rotas em `App.tsx`: `/` (app normal), `/b/:slug` (biblioteca pública), `/s/:token` (biblioteca por link).
  - `useLibraryStore.loadSharedLibrary(kind: 'slug' | 'token', key: string): Promise<void>`
  - `useLibraryStore.updateVisibility(payload: LibraryVisibilityUpdatePayload): Promise<void>`

- [ ] **Step 1: Instalar `react-router-dom` e escrever testes falhando para `shared_readonly` e `ShareModal`**

Run: `cd frontend && npm install react-router-dom`

Criar `frontend/src/__tests__/sharedReadonly.test.tsx` usando `MemoryRouter` validando:
- Em `/b/minha-estante`, o app chama `apiClient.getSharedLibraryBySlug('minha-estante')`, entra em `mode === 'shared_readonly'` e **não** renderiza botões de "Novo Livro", "Importar", "Personalizar", "Compartilhar" nem aba "Editar" ao abrir um livro.
- Em `/s/tok123`, o app chama `apiClient.getSharedLibraryByToken('tok123')` com o mesmo comportamento somente leitura.
- Em `ShareModal`, alternar para `Pública` ou `Apenas com link` envia `PATCH /api/library/visibility` e exibe o link pronto para cópia.

- [ ] **Step 2: Rodar o teste para confirmar que falha**

Run: `cd frontend && npm test -- --run src/__tests__/sharedReadonly.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implementar cliente HTTP, store `shared_readonly`, rotas com `react-router-dom` e `ShareModal`**

Atualizar `types/api.ts` (`LibraryVisibility = 'private' | 'unlisted' | 'public'`, `public_slug`, `share_token`, `LibraryVisibilityUpdatePayload`) e `api/client.ts` com métodos `updateLibraryVisibility`, `getSharedLibraryBySlug`, `getSharedBookBySlug`, `searchSharedBySlug`, `getSharedLibraryByToken`, `getSharedBookByToken`, `searchSharedByToken`. Atualizar `useLibraryStore` com `sharedSource: { kind: 'slug' | 'token'; key: string } | null`, `loadSharedLibrary`, `updateVisibility`, e roteamento em `openBook`/`search` para usar endpoints compartilhados quando `mode === 'shared_readonly'`. Envolver `App` com `BrowserRouter` em `main.tsx` e ocultar todos os controles de escrita/customização quando `mode === 'shared_readonly'` em `App.tsx`, `BookOverlay.tsx` e `ShelfDrawer.tsx`. Criar `ShareModal.tsx`.

- [ ] **Step 4: Rodar testes do frontend**

Run: `cd frontend && npm test -- --run`
Expected: PASS (ajustar wrappers `MemoryRouter` nos testes existentes de `App` se necessário).

- [ ] **Step 5: Commit**

```bash
git add frontend/package.json frontend/package-lock.json frontend/src
git commit -m "feat(frontend): add react-router-dom, shared_readonly mode and ShareModal"
```

---

### Task 5: Frontend — Confirmação de senha, remoção do card avaliador e edições efêmeras no modo Demo

**Files:**
- Modify: `frontend/src/components/AuthModal.tsx`
- Modify: `frontend/src/components/DemoBanner.tsx`
- Modify: `frontend/src/store/useLibraryStore.ts`
- Modify: `frontend/src/App.tsx`
- Modify: `frontend/src/components/BookInlineEditor.tsx`
- Modify: `frontend/src/components/ShelfDrawer.tsx`
- Test: `frontend/src/__tests__/authAndDemoUi.test.tsx`

**Interfaces:**
- Produces:
  - `AuthModal` sem nenhuma referência a `EVALUATOR_EMAIL`/`EVALUATOR_PASSWORD` e com campo obrigatório `Confirmar senha` na aba de cadastro.
  - Ações em memória no `useLibraryStore` para `mode === 'demo'`: criar livro temporário, editar livro temporário, excluir livro temporário, renomear prateleira temporariamente (e manter cache `demoBooksById: Record<string, BookDetailDTO>` para que reabrir um livro editado no demo mostre as mudanças até o F5).

- [ ] **Step 1: Atualizar/escrever testes falhando em `authAndDemoUi.test.tsx`**

Validar:
- `AuthModal` não exibe `"Conta avaliadora Premium"` nem `"demo-premium@biblioteca.local"`.
- Na aba `Criar Conta`, enviar senhas diferentes mostra `"As senhas não coincidem."` e não chama `register`.
- No modo `demo`, criar/editar um livro atualiza o estado em memória na store sem chamar `apiClient.createBook`/`updateBook` e sem abrir `AuthModal`.

- [ ] **Step 2: Rodar o teste para confirmar que falha**

Run: `cd frontend && npm test -- --run src/__tests__/authAndDemoUi.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Limpar `AuthModal`, atualizar `DemoBanner` e habilitar mutações em memória no modo `demo`**

Remover `EVALUATOR_EMAIL`, `EVALUATOR_PASSWORD`, `handleFillEvaluator` e o card inferior de `AuthModal.tsx`. Adicionar `confirmPassword` na aba `register` enviando `password_confirm` no payload. Atualizar `DemoBanner.tsx` informando que alterações são temporárias e somem ao recarregar. Em `useLibraryStore.ts`, adicionar `demoBooksById` e helpers locais para criar/editar/excluir livros e renomear prateleiras quando `mode === 'demo'`, conectando `App.tsx`, `BookInlineEditor.tsx` e `ShelfDrawer.tsx` para usar a store em memória no modo `demo` (mantendo `shared_readonly` 100% bloqueado).

- [ ] **Step 4: Rodar testes e build de produção do frontend**

Run: `cd frontend && npm test -- --run && npm run build`
Expected: PASS e build limpo sem erros de TypeScript.

- [ ] **Step 5: Commit**

```bash
git add frontend/src
git commit -m "feat(auth,demo): add password confirmation, hide evaluator card and enable ephemeral demo edits"
```
