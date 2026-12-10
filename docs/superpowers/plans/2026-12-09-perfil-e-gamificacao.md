# Bloco 2: Perfil do Usuário e Gamificação — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implementar perfil de usuário configurável com upload seguro de avatar, sistema de conquistas, XP, níveis, streak e 7 Elos visuais (Ferro a Mestre) integrados à rota `/perfil` e ao header da biblioteca.

**Architecture:** O backend adiciona colunas `bio`/`avatar_url` em `User`, novas tabelas `user_stats` e `user_achievements`, processamento seguro de imagem em WebP `256x256` com `Pillow` em volume local, e um `GamificationService` orientado a eventos invocado pelos usecases existentes (e futuro Bloco 3). O frontend adiciona a rota `/perfil` (`ProfilePage`), `EloBadge` reutilizável e `AchievementToast`.

**Tech Stack:** Python 3.12, FastAPI, SQLAlchemy 2, Alembic, Pillow, Pytest, React 18, TypeScript, `react-router-dom`, Zustand, Tailwind CSS, Vitest + Testing Library.

**Spec:** [2026-12-09-perfil-e-gamificacao-design.md](file:///home/guilherme/Documentos/projetos/library/docs/superpowers/specs/2026-12-09-perfil-e-gamificacao-design.md)

## Global Constraints

- Upload de avatar aceita apenas JPEG, PNG ou WebP válidos (validados via Pillow/magic bytes) com teto estrito de `2_097_152` bytes (2 MB), convertidos para WebP `256x256`.
- `GET /api/uploads/avatars/{filename}` deve aceitar apenas nomes no padrão `^[a-f0-9-]+\.webp$` (zero risco de *path traversal*).
- Conquistas devem ser 100% idempotentes (`UniqueConstraint("user_id", "achievement_key")`).
- O catálogo de Elos deve incluir exatamente: `iron` (Ferro), `bronze` (Bronze), `silver` (Prata), `gold` (Ouro), `platinum` (Platina), `diamond` (Diamante), `master` (Mestre).
- Volume de uploads persistente configurado no `docker-compose.prod.yml` sem aumentar `mem_limit` do backend.

## Review Focus

- Upload de arquivo `.svg`, `.html` ou binário renomeado para `.png` deve ser rejeitado com HTTP `400` (`INVALID_IMAGE`).
- Upload maior que 2 MB deve ser rejeitado com HTTP `413` (`AVATAR_TOO_LARGE`).
- Tentar acessar `/api/uploads/avatars/../../.env` deve retornar HTTP `400`/`404` sem ler fora do diretório de avatares.
- Criar dois livros no mesmo dia incrementa `total_books_created` duas vezes, mas mantém `current_streak_days` em `1` (sem contar o mesmo dia em dobro) e concede `first_book` apenas uma vez.
- Remover avatar (`DELETE /api/profile/avatar`) limpa `user.avatar_url` e apaga o arquivo físico antigo do disco sem erro caso o arquivo já não exista.

---

### Task 1: Schema do banco (`bio`, `avatar_url`, `user_stats`, `user_achievements`) e migração Alembic

**Files:**
- Modify: `backend/app/models.py`
- Create: `backend/alembic/versions/0003_profile_and_gamification.py`
- Modify: `backend/pyproject.toml` (adicionar `pillow>=10.0`)
- Modify: `backend/app/config.py` (adicionar `uploads_dir: str = "/app/uploads"`)
- Modify: `docker-compose.prod.yml` (montar volume `uploads_data:/app/uploads`)
- Test: `backend/tests/test_gamification_schema.py`

**Interfaces:**
- Produces: modelos ORM `UserStats` e `UserAchievement`, campos `User.bio` e `User.avatar_url`, setting `settings.uploads_dir`.

- [ ] **Step 1: Escrever teste falhando para as novas tabelas e colunas**

Criar `backend/tests/test_gamification_schema.py` verificando colunas de `User` (`bio`, `avatar_url`), tabela `user_stats` (`xp`, `level`, `current_streak_days`, `total_books_created`, `total_pomodoros_completed`, `total_reviews_completed`) e `UniqueConstraint` em `user_achievements(user_id, achievement_key)`.

- [ ] **Step 2: Rodar o teste para confirmar que falha**

Run: `backend/.venv/bin/pytest backend/tests/test_gamification_schema.py -v`
Expected: FAIL (`ImportError` para `UserStats` / `UserAchievement`).

- [ ] **Step 3: Implementar modelos ORM, migração `0003_profile_and_gamification.py`, config e dependência `pillow`**

Adicionar `bio` e `avatar_url` em `User`, criar `UserStats` e `UserAchievement` em `backend/app/models.py`. Criar migração Alembic encadeada a `0002_library_public_slug`. Adicionar `pillow` em `backend/pyproject.toml`, `uploads_dir` em `config.py` e volume `uploads_data` em `docker-compose.prod.yml`.

- [ ] **Step 4: Rodar os testes para confirmar que passam**

Run: `backend/.venv/bin/pytest backend/tests/test_gamification_schema.py -v`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/app/models.py backend/alembic/versions/0003_profile_and_gamification.py backend/pyproject.toml backend/app/config.py docker-compose.prod.yml backend/tests/test_gamification_schema.py
git commit -m "feat(db): add user profile fields, user_stats and user_achievements tables"
```

---

### Task 2: Motor de Gamificação (`catalog`, cálculo de Nível/Elo, Streak e Conquistas)

**Files:**
- Create: `backend/app/modules/gamification/__init__.py`
- Create: `backend/app/modules/gamification/catalog.py`
- Create: `backend/app/modules/gamification/service.py`
- Create: `backend/app/modules/gamification/schemas.py`
- Test: `backend/tests/test_gamification_service.py`

**Interfaces:**
- Consumes: `UserStats`, `UserAchievement`.
- Produces:
  - `calculate_level(xp: int) -> int` e `get_elo_for_level(level: int) -> EloTierInfo`
  - `record_gamification_event(db: AsyncSession, user_id: UUID, event_type: str, xp_delta: int = 0) -> GamificationEventResult` (retorna `xp_gained`, `leveled_up`, `new_elo`, `unlocked_achievements`)
  - `get_user_gamification_summary(db: AsyncSession, user_id: UUID) -> GamificationSummaryOut`

- [ ] **Step 1: Escrever testes falhando cobrindo cálculo de nível/elo, streak diário e idempotência de conquistas**

Criar `backend/tests/test_gamification_service.py` com testes para:
- `test_level_and_elo_progression`: `xp=0 -> level 1 (iron)`, `xp=1600 -> level 5 (bronze)`, `xp=8100 -> level 10 (silver)`, `xp=19600 -> level 15 (gold)`, `xp=36100 -> level 20 (platinum)`, `xp=57600 -> level 25 (diamond)`, `xp=84100 -> level 30 (master)`.
- `test_record_book_created_unlocks_first_book_once_and_updates_streak`: chamar `record_gamification_event(..., "book_created")` duas vezes no mesmo dia desbloqueia `first_book` só na primeira chamada e mantém `current_streak_days == 1`.
- `test_consecutive_days_increment_streak_and_unlock_streak_3`: simular atividade em 3 dias seguidos desbloqueia `streak_3` e soma XP.

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `backend/.venv/bin/pytest backend/tests/test_gamification_service.py -v`
Expected: FAIL (`ModuleNotFoundError`).

- [ ] **Step 3: Implementar `catalog.py`, `schemas.py` e `service.py` em `backend/app/modules/gamification/`**

Definir `ELO_TIERS` (7 elos), `ACHIEVEMENTS` (12 conquistas iniciais com `key`, `title`, `description`, `xp_reward`, `icon`, `category`), fórmula `level = 1 + math.isqrt(xp // 100)`, atualização de streak baseada em `date.today()` (com parâmetro `today` opcional para testes) e avaliação idempotente das regras de conquista.

- [ ] **Step 4: Rodar os testes para confirmar que passam**

Run: `backend/.venv/bin/pytest backend/tests/test_gamification_service.py -v`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/app/modules/gamification backend/tests/test_gamification_service.py
git commit -m "feat(gamification): add XP, level, elo tiers, streak and achievements engine"
```

---

### Task 3: Endpoints de Perfil, Upload Seguro de Avatar e Integração nos Usecases

**Files:**
- Create: `backend/app/modules/profile/__init__.py`
- Create: `backend/app/modules/profile/schemas.py`
- Create: `backend/app/modules/profile/usecases.py`
- Create: `backend/app/routers/profile.py`
- Modify: `backend/app/modules/auth/schemas.py` (adicionar `avatar_url`, `level`, `elo` em `UserResponse`)
- Modify: `backend/app/modules/books/usecases.py` (disparar evento `book_created` / `book_imported`)
- Modify: `backend/app/modules/library/usecases.py` (disparar `customizer` e `library_shared`)
- Modify: `backend/app/main.py` (registrar `profile.router`)
- Test: `backend/tests/test_profile_and_avatar.py`

**Interfaces:**
- Consumes: `record_gamification_event`, `get_user_gamification_summary`, `settings.uploads_dir`.
- Produces:
  - `GET /api/profile -> ProfileResponse`
  - `PATCH /api/profile -> ProfileResponse`
  - `POST /api/profile/avatar -> ProfileResponse`
  - `DELETE /api/profile/avatar -> ProfileResponse`
  - `GET /api/uploads/avatars/{filename}`

- [ ] **Step 1: Escrever testes falhando para CRUD de perfil, upload/remoção de avatar e proteções de segurança**

Criar `backend/tests/test_profile_and_avatar.py` cobrindo:
- `test_get_and_update_profile_name_and_bio`
- `test_upload_valid_png_converts_to_webp_and_serves_file`
- `test_upload_rejects_svg_or_corrupt_bytes_with_400`
- `test_upload_rejects_file_over_2mb_with_413`
- `test_avatar_endpoint_blocks_path_traversal`
- `test_creating_book_increments_xp_and_unlocks_first_book`

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `backend/.venv/bin/pytest backend/tests/test_profile_and_avatar.py -v`
Expected: FAIL.

- [ ] **Step 3: Implementar módulo `profile`, router e hooks de gamificação**

Em `backend/app/modules/profile/usecases.py`, processar upload em thread (`asyncio.to_thread`) usando `PIL.Image.open`, validar formato `("JPEG", "PNG", "WEBP")`, aplicar `ImageOps.fit(..., (256, 256))`, salvar como `{uuid4().hex}.webp` em `settings.uploads_dir / "avatars"` e remover arquivo anterior. Disparar `profile_ready` quando usuário tiver `bio` preenchida e `avatar_url` presente. Conectar `record_gamification_event` (envolvido em `try/except` com log para nunca quebrar a operação principal) na criação/importação de livros, customização e compartilhamento.

- [ ] **Step 4: Rodar toda a suíte de testes do backend**

Run: `backend/.venv/bin/pytest backend/tests -v`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/app/modules/profile backend/app/routers/profile.py backend/app/modules/auth/schemas.py backend/app/modules/books/usecases.py backend/app/modules/library/usecases.py backend/app/main.py backend/tests/test_profile_and_avatar.py
git commit -m "feat(profile): add configurable profile, WebP avatar upload and gamification hooks"
```

---

### Task 4: Frontend — Rota `/perfil`, `EloBadge`, Upload de Avatar e `AchievementToast`

**Files:**
- Modify: `frontend/src/types/api.ts`
- Modify: `frontend/src/api/client.ts`
- Modify: `frontend/src/store/useLibraryStore.ts`
- Create: `frontend/src/components/EloBadge.tsx`
- Create: `frontend/src/components/AchievementToast.tsx`
- Create: `frontend/src/pages/ProfilePage.tsx`
- Modify: `frontend/src/App.tsx` (adicionar rota `/perfil` e botão Avatar+Elo no header)
- Test: `frontend/src/__tests__/profileAndGamification.test.tsx`

**Interfaces:**
- Consumes: `GET/PATCH /api/profile`, `POST/DELETE /api/profile/avatar`, campos `avatar_url`, `level`, `elo` em `UserProfile`.
- Produces:
  - Componente `EloBadge({ elo, level, size }: EloBadgeProps)`
  - Página `/perfil` (`ProfilePage`) com formulário de perfil, seletor/upload de foto, barra de progresso de XP/Elo, streak e grade de conquistas.

- [ ] **Step 1: Escrever testes falhando em `profileAndGamification.test.tsx`**

Validar:
- `EloBadge` renderiza rótulo e estilo distintos para cada elo (`Ferro`, `Ouro`, `Platina`, `Diamante`, `Mestre`).
- `ProfilePage` exibe nível, barra de XP, streak, conquistas desbloqueadas e bloqueadas, e permite salvar `name` + `bio` via `apiClient.updateProfile`.
- Upload de arquivo maior que 2 MB exibe erro amigável antes de enviar ao backend.

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `cd frontend && npm test -- --run src/__tests__/profileAndGamification.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implementar `EloBadge`, `AchievementToast`, `ProfilePage` e integrar na rota `/perfil` e header do `App.tsx`**

Adicionar métodos `getProfile`, `updateProfile`, `uploadAvatar`, `deleteAvatar` em `api/client.ts`. Criar `EloBadge.tsx` com paleta visual dedicada para os 7 elos. Criar `ProfilePage.tsx` acessível pela rota `/perfil` (redirecionando ou abrindo login se não autenticado) com botão "Voltar para Biblioteca". Exibir avatar + `EloBadge` compacto no header de `App.tsx` quando autenticado.

- [ ] **Step 4: Rodar testes e build do frontend**

Run: `cd frontend && npm test -- --run && npm run build`
Expected: PASS e build limpo.

- [ ] **Step 5: Commit**

```bash
git add frontend/src
git commit -m "feat(frontend): add ProfilePage, avatar upload, EloBadge and achievements UI"
```
