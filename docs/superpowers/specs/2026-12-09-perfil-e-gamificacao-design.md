# Design: Bloco 2 — Perfil do Usuário e Gamificação (Conquistas, Níveis e Elos)

**Data:** 2026-12-09
**Escopo:** Backend (`models`, `alembic`, `modules/profile`, `modules/gamification`, `docker-compose.prod.yml`) e Frontend (`ProfilePage`, `EloBadge`, `AchievementToast`, `useLibraryStore`, rota `/perfil`)

## 1. Intenção e Porquê

Para transformar a Biblioteca 3D em um ambiente de estudo contínuo, o usuário precisa de identidade visual (perfil configurável com foto) e feedback tangível de progresso. Conquistas acumuladas que geram XP, sobem de nível e evoluem o **Elo** do perfil (**Ferro → Bronze → Prata → Ouro → Platina → Diamante → Mestre**) criam motivação constante sem exigir custo de infraestrutura adicional na VPS.

## 2. Objetivos, Não-Objetivos e Anti-Objetivos

- **Objetivos:**
  - Permitir que o usuário autenticado edite seu perfil (`name`, `bio`) e faça upload de foto de perfil (`.jpg`, `.png`, `.webp` até 2 MB), armazenada localmente em volume Docker persistente (zero custo de S3/CDN).
  - Criar um motor de gamificação baseado em eventos (`GamificationService`) que acumula XP, calcula nível e elo automaticamente, mantém streak diário de estudo e desbloqueia conquistas de forma idempotente.
  - Exibir o Elo atual com insígnia visual distinta (cor, ícone e moldura) tanto na página `/perfil` quanto no avatar compacto no topo da biblioteca 3D.
  - Preparar ganchos de eventos prontos para o Bloco 3 (`pomodoro_completed`, `review_completed`, `flashcard_created`) além dos eventos imediatos (`book_created`, `book_imported`, `profile_completed`, `library_shared`).
- **Não-objetivos:**
  - Não criar ranking global/leaderboard competitivo entre usuários nesta fase.
  - Não criar loja de moedas virtuais nem microtransações.
- **Anti-objetivos:**
  - Nunca permitir upload de arquivos arbitrários (SVG com scripts, binários executáveis ou imagens > 2 MB) nem *path traversal* no nome do arquivo do avatar.
  - Nunca conceder a mesma conquista duas vezes para o mesmo usuário.
  - Nunca quebrar ou bloquear o fluxo principal (ex.: criar livro) se um evento de gamificação falhar.

## 3. Abordagens Consideradas

1. **Armazenamento de Avatar em Volume Local (`uploads/avatars/`) + Motor de Conquistas em Código/Banco *(Escolhida)***
   - *Como funciona:* Avatares são validados (magic bytes + Pillow resize para `256x256` WebP), salvos em volume Docker `uploads_data` e servidos pelo FastAPI/Nginx. Definições de conquistas e tabela de elos ficam versionadas em Python (`catalog.py`), enquanto o progresso desbloqueado (`user_achievements`) e estatísticas (`user_stats`) ficam no PostgreSQL.
   - *Prós:* 100% gratuito, zero dependência externa, avatares sempre leves (< 30 KB após conversão WebP) e catálogo de conquistas fácil de evoluir sem migrações constantes.
   - *Contras:* Backup precisa incluir o volume `uploads_data` além do `pgdata`.
2. **Armazenamento de Avatar em Object Storage externo (S3/R2)**
   - *Descartada:* Adiciona configuração e potencial custo/conta externa desnecessária para uma VPS com 50 GB NVMe.
3. **Salvar imagem em Base64 diretamente na coluna `users`**
   - *Descartada:* Infla o payload de `GET /api/auth/me` e aumenta uso de memória do PostgreSQL (restrito a 1,2 GB na VPS).

## 4. Decisões de Produto e Arquitetura

### 4.1. Modelo de Dados (Migração `0003_profile_and_gamification.py`)
- **`users` (novas colunas):**
  - `bio: Mapped[str | None] = mapped_column(String(400), nullable=True)`
  - `avatar_url: Mapped[str | None] = mapped_column(String(255), nullable=True)`
- **`user_stats` (1:1 com `users`):**
  - `user_id` (PK/FK `users.id` ON DELETE CASCADE)
  - `xp: Mapped[int]` (default `0`)
  - `level: Mapped[int]` (default `1`)
  - `current_streak_days: Mapped[int]` (default `0`)
  - `longest_streak_days: Mapped[int]` (default `0`)
  - `last_activity_date: Mapped[date | None]` (nullable)
  - `total_books_created: Mapped[int]` (default `0`)
  - `total_pomodoros_completed: Mapped[int]` (default `0`)
  - `total_reviews_completed: Mapped[int]` (default `0`)
  - `updated_at: Mapped[datetime]`
- **`user_achievements`:**
  - `id` (UUID PK), `user_id` (FK `users.id`), `achievement_key` (`String(64)`), `unlocked_at` (`DateTime(timezone=True)`).
  - Restrição `UniqueConstraint("user_id", "achievement_key")` garantindo idempotência.

### 4.2. Progressão de Níveis e Elos
- **Fórmula de Nível:** `level = 1 + floor(sqrt(xp / 100))` (Nível 1 = 0 XP, Nível 2 = 100 XP, Nível 5 = 1.600 XP, Nível 10 = 8.100 XP, etc.), mantendo curva progressiva equilibrada.
- **Tabela de Elos (`ELO_TIERS`):**
  - **Ferro (`iron`):** Níveis 1–4 (`#71717a`)
  - **Bronze (`bronze`):** Níveis 5–9 (`#b45309`)
  - **Prata (`silver`):** Níveis 10–14 (`#cbd5e1`)
  - **Ouro (`gold`):** Níveis 15–19 (`#eab308`)
  - **Platina (`platinum`):** Níveis 20–24 (`#22d3ee`)
  - **Diamante (`diamond`):** Níveis 25–29 (`#60a5fa`)
  - **Mestre (`master`):** Nível 30+ (`#c084fc`)
- **Catálogo Inicial de Conquistas (`ACHIEVEMENTS`):**
  - `first_book` (+100 XP): Criar ou importar o primeiro livro.
  - `collector_5` (+250 XP): Acumular 5 livros na biblioteca.
  - `collector_15` (+500 XP): Acumular 15 livros na biblioteca.
  - `customizer` (+100 XP): Personalizar tema ou móvel da biblioteca.
  - `knowledge_sharer` (+150 XP): Compartilhar a biblioteca (pública ou por link).
  - `profile_ready` (+100 XP): Adicionar foto de perfil e bio.
  - `streak_3` (+200 XP) e `streak_7` (+500 XP): Manter 3 e 7 dias consecutivos de atividade.
  - `pomodoro_1` (+100 XP), `pomodoro_10` (+400 XP), `review_10` (+250 XP), `review_50` (+600 XP): Conectados automaticamente quando o Bloco 3 registrar sessões e revisões.

### 4.3. API e Interface
- **Endpoints:**
  - `GET /api/profile` -> perfil do usuário autenticado + `stats` (`xp`, `level`, `elo`, `next_level_xp`, `streak`) + lista de conquistas (desbloqueadas e bloqueadas com progresso).
  - `PATCH /api/profile` -> atualiza `name` e `bio`.
  - `POST /api/profile/avatar` -> `multipart/form-data`, valida magic bytes JPEG/PNG/WebP e tamanho <= 2 MB, redimensiona para `256x256` WebP via `Pillow`, remove avatar antigo e retorna novo `avatar_url`.
  - `DELETE /api/profile/avatar` -> remove avatar atual.
  - `GET /api/uploads/avatars/{filename}` -> serve imagem com `Cache-Control: public, max-age=86400` e validação estrita de nome (`^[a-f0-9-]+\.webp$`).
  - `GET /api/auth/me` -> passa a incluir `avatar_url`, `level` e `elo` resumidos para renderizar no header sem requisição extra.
- **Frontend:**
  - Rota `/perfil` (`ProfilePage.tsx`): cartão do usuário com moldura colorida do Elo, upload/remoção de foto, edição de nome e bio, barra de XP para o próximo nível/elo, contadores de streak e grade de conquistas (desbloqueadas em destaque, pendentes em cinza com dica de como ganhar).
  - `EloBadge.tsx`: componente reutilizável de insígnia do Elo (usado no header da biblioteca 3D e no `/perfil`).
  - `AchievementToast.tsx`: notificação discreta no canto superior quando uma ação desbloqueia conquista ou sobe de elo.

## 5. O que Fica a Cargo do Implementador

- Ícones `lucide-react` ou SVGs leves específicos para cada um dos 7 Elos em `EloBadge.tsx`.
- Adição de `pillow` ao `backend/pyproject.toml` e volume `uploads_data` no `docker-compose.prod.yml`.
- Exibição opcional do Elo e avatar do dono no banner somente leitura de bibliotecas compartilhadas (sem expor e-mail).
