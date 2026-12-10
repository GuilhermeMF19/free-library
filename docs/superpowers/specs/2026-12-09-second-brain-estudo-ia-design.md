# Design: Bloco 3 — Second Brain (Pomodoro, Repetição Espaçada + Active Recall, Lembretes e Assistente IA 100% Gratuito)

**Data:** 2026-12-09
**Escopo:** Backend (`models`, `alembic`, `modules/study`, `modules/assistant`, `services/llm`, `services/reminders`, `docker-compose.prod.yml`) e Frontend (`PomodoroWidget`, `StudyPage` em `/estudo`, `AssistantDrawer`, integração com `BookOverlay`)

## 1. Intenção e Porquê

Transformar a Biblioteca 3D de um lugar passivo de armazenamento de notas em um **Second Brain ativo para estudo**, combinando três pilares comprovados de aprendizagem — **foco cronometrado (Pomodoro)**, **Repetição Espaçada (SM-2) + Prática Ativa (Active Recall)** com lembretes progressivos, e um **assistente LLM leve com tools** capaz de responder perguntas sobre os livros do usuário, gerar questões de revisão e acionar ferramentas do sistema — mantendo **custo zero de API** e operando dentro dos limites rígidos da VPS (**1 vCPU / 4 GB RAM / 50 GB NVMe**).

## 2. Objetivos, Não-Objetivos e Anti-Objetivos

- **Objetivos:**
  - **Pomodoro integrado:** widget flutuante disponível na biblioteca 3D e durante a leitura de livros, com durações configuráveis (padrão 25m foco / 5m pausa curta / 15m pausa longa), vínculo opcional ao livro atual, persistência de sessões concluídas e integração com o motor de XP/conquistas do Bloco 2.
  - **Repetição Espaçada + Active Recall:** cards de revisão vinculados a livros/trechos, fila diária na rota `/estudo` onde o usuário tenta lembrar/responder antes de revelar a resposta, cálculo progressivo SM-2 (`Errei / Difícil / Bom / Fácil`), e lembretes gratuitos (link direto "Adicionar ao Google Calendar", download `.ics` e envio opcional de e-mail diário via SMTP gratuito configurável em `.env`).
  - **Assistente IA 100% gratuito com Tools:** responder dúvidas usando RAG sobre os chunks/embeddings já existentes (`hybrid_search`), gerar questões/flashcards a partir de um livro, agendar revisões e acionar o Pomodoro via protocolo enxuto de tools.
  - **Orçamento estrito de VPS (1 vCPU / 4 GB RAM):** rodar inferência local GGUF quantizada sob demanda (`Q4_K_M`) com **fila única (`Semaphore(1)`)**, **1 thread CPU**, e **descarga automática de memória após inatividade** para nunca causar OOM no PostgreSQL ou no `fastembed`.
- **Não-objetivos:**
  - Não usar APIs pagas de LLM nem depender de GPU dedicada.
  - Não construir um cliente completo de calendário dentro do app (integração via Google Calendar URL + `.ics` + SMTP gratuito resolve o agendamento sem custo nem complexidade de verificação OAuth do Google).
- **Anti-objetivos:**
  - Nunca manter o modelo LLM residente em RAM 24/7 quando ninguém está usando o chat.
  - Nunca permitir que múltiplas requisições simultâneas à LLM travem o *event loop* do FastAPI ou estourem os 4 GB de RAM da VPS.
  - Nunca deixar uma tool executada pela LLM alterar dados de outro usuário ou burlar limites de plano.

## 3. Abordagens Consideradas (LLM 100% Gratuita na VPS)

1. **Abstração `LLMProvider` com `local_gguf` sob demanda (`llama-cpp-python` + `Qwen2.5-0.5B-Instruct` ou `1.5B-Instruct` Q4_K_M) + `openai_compatible` opcional *(Escolhida)***
   - *Como funciona:* O backend expõe a interface `LLMProvider`. No modo padrão `local_gguf`, o modelo GGUF quantizado (`~400 MB` no 0.5B ou `~950 MB` no 1.5B) só é carregado em RAM quando o usuário envia uma mensagem, roda em thread separada com `n_threads=1` e `asyncio.Semaphore(1)` (1 geração por vez), e é descarregado automaticamente após `LLM_IDLE_UNLOAD_SECONDS` (padrão `300s`), devolvendo toda a RAM ao sistema. A mesma interface permite apontar `LLM_PROVIDER=openai_compatible` para um Ollama remoto ou outro endpoint gratuito sem reescrever o código.
   - *Prós:* 100% gratuito, privado, funciona offline na própria VPS, e respeita 1 vCPU / 4 GB RAM com folga quando ocioso.
   - *Contras:* Velocidade modesta na 1 vCPU (~4–10 tokens/s no 0.5B; ~2–5 tokens/s no 1.5B), exigindo streaming/feedback claro e prompts curtos.
2. **Container Ollama permanente rodando 24/7 na mesma VPS**
   - *Descartada:* Overhead adicional de daemon + gerenciamento duplicado de RAM junto com Postgres e `fastembed` dentro de 4 GB.
3. **Execução exclusiva via WebLLM no navegador do cliente**
   - *Descartada como padrão único:* Exige WebGPU (indisponível em muitos celulares/notebooks) e download de >500 MB no browser do visitante; pode ser adicionada no futuro como otimização opcional.

## 4. Decisões de Produto e Arquitetura

### 4.1. Orçamento de Memória na VPS (`docker-compose.prod.yml`)
- Rebalancear tetos para comportar o pico da LLM local sob demanda sem OOM:
  - `db` (PostgreSQL 16 + pgvector): `1000m` (`shared_buffers = 192MB`, `effective_cache_size = 768MB`).
  - `backend` (FastAPI + `fastembed` + `llama-cpp-python` on-demand): `1800m` (com `Qwen2.5-0.5B-Instruct-Q4_K_M` padrão ~400 MB; ou `1.5B` ~950 MB se configurado via `LLM_MODEL_PATH`, ambos descarregados após 5 min ociosos).
  - `frontend` (Nginx Alpine): `200m`.
  - Soma máxima em pico simultâneo: `3,0 GB` — mantendo `~1,0 GB` livres para SO e cache de kernel.

### 4.2. Modelo de Dados (Migração `0004_second_brain_study.py`)
- **`pomodoro_sessions`:**
  - `id` (UUID), `user_id` (FK `users.id`), `book_id` (FK `books.id`, nullable, ON DELETE SET NULL), `duration_minutes` (int), `completed_at` (DateTime), `notes` (String(300), nullable).
- **`study_cards`:**
  - `id` (UUID), `user_id` (FK `users.id`), `book_id` (FK `books.id`, nullable, ON DELETE SET NULL), `heading_context` (String(500), nullable), `prompt` (Text), `answer` (Text), `card_type` (`"flashcard" | "open_question"`), `ease_factor` (Float, default `2.5`), `interval_days` (Integer, default `0`), `repetitions` (Integer, default `0`), `next_review_at` (DateTime(timezone=True), index=True), `last_reviewed_at` (DateTime(timezone=True), nullable), `created_at` (DateTime).
- **`study_review_logs`:**
  - `id` (UUID), `card_id` (FK `study_cards.id` ON DELETE CASCADE), `user_id` (FK `users.id`), `quality` (Integer 0..5), `reviewed_at` (DateTime).
- **`user_study_preferences`:**
  - `user_id` (PK/FK `users.id`), `pomodoro_focus_min` (`25`), `pomodoro_short_break_min` (`5`), `pomodoro_long_break_min` (`15`), `email_reminders_enabled` (Boolean, default `False`), `reminder_hour_utc` (Integer, default `12`), `last_reminder_sent_at` (DateTime, nullable).

### 4.3. Algoritmo de Repetição Espaçada (SM-2) e Lembretes
- **SM-2 puro em `backend/app/modules/study/sm2.py`:**
  - `quality < 3` ("Errei"): `repetitions = 0`, `interval_days = 1`.
  - `quality >= 3` ("Difícil=3", "Bom=4", "Fácil=5"):
    - `repetitions == 0` -> `interval_days = 1`
    - `repetitions == 1` -> `interval_days = 6`
    - `repetitions >= 2` -> `interval_days = round(interval_days * ease_factor)`
    - `repetitions += 1`
  - `ease_factor = max(1.3, ease_factor + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)))`.
  - `next_review_at = now + timedelta(days=interval_days)`.
- **Lembretes gratuitos:**
  - **Calendário instantâneo:** endpoint `GET /api/study/cards/{card_id}/calendar.ics` (gera arquivo `.ics` RFC 5545) + helper no frontend gerando URL `https://calendar.google.com/calendar/render?action=TEMPLATE&...` com título, resumo e data de `next_review_at`.
  - **E-mail diário via SMTP gratuito (opcional):** `ReminderScheduler` leve em `asyncio` no lifespan do FastAPI (roda a cada 60 min). Se `SMTP_HOST` estiver configurado no `.env`, envia 1 resumo diário para usuários com `email_reminders_enabled=True` e cards vencidos (`next_review_at <= now`).

### 4.4. Assistente IA com RAG e Tools Enxutas
- **Protocolo de Tools compatível com modelos 0.5B–1.5B:**
  - O sistema injeta contexto curto recuperado via `hybrid_search` (top 3 chunks, máx. ~900 tokens) e instrui o modelo a responder em texto normal **ou** emitir um bloco JSON estruturado `{"tool": "<nome>", "args": {...}}` quando uma ação for solicitada.
  - **Tools suportadas (`backend/app/modules/assistant/tools.py`):**
    1. `search_library(query: str)` -> consulta `hybrid_search` na biblioteca do usuário e retorna trechos relevantes.
    2. `generate_study_cards(book_id: str, count: int = 3)` -> extrai trechos do livro e cria até 5 `study_cards` de Active Recall salvos na fila de revisão do usuário.
    3. `schedule_review(card_id: str, days_from_now: int)` -> reprograma `next_review_at` e retorna link `.ics` / Google Calendar.
    4. `start_pomodoro(minutes: int = 25, book_id: str | None = None)` -> retorna objeto `client_action: { type: "START_POMODORO", minutes, book_id }` para o frontend disparar o timer automaticamente.
  - **Limites de plano:** Free tem cota diária conservadora de interações com a LLM (ex.: 15 mensagens/dia) e até 50 `study_cards`; Premium tem cota ampliada (ex.: 150 mensagens/dia) e até 1.000 `study_cards` (protegendo a 1 vCPU da VPS).

### 4.5. Interface Frontend
- **Widget Pomodoro (`PomodoroWidget.tsx`):** pill discreta no canto inferior (expansível para controles de play/pause/reset/duração e vínculo ao livro aberto); ao concluir um ciclo de foco, chama `POST /api/study/pomodoro` (creditando XP/conquista) e toca um alerta sonoro suave opcional (Web Audio API, sem arquivos MP3 externos).
- **Página `/estudo` (`StudyPage.tsx`):**
  - Painel de resumo (cards vencidos hoje, total de cards, pomodoros da semana).
  - Sessão de **Active Recall**: exibe a pergunta + campo opcional para o usuário escrever sua resposta de memória -> botão "Revelar resposta" -> botões `Errei`, `Difícil`, `Bom`, `Fácil` mostrando o próximo intervalo previsto (`1 dia`, `6 dias`, etc.) + botão "Agendar no Google Calendar / `.ics`".
  - Gerenciamento de cards (criar manualmente, gerar a partir de um livro, excluir) e toggle de lembrete por e-mail.
- **Assistente IA (`AssistantDrawer.tsx`):** painel lateral acessível na biblioteca e dentro do leitor de livros (`BookOverlay`), com atalhos rápidos ("Explicar este capítulo", "Criar 3 questões deste livro", "Iniciar Pomodoro de 25m") e execução automática de `client_action`.

## 5. O que Fica a Cargo do Implementador

- Escolha exata do arquivo GGUF padrão no script/documentação de setup (recomendado `Qwen2.5-0.5B-Instruct-Q4_K_M.gguf` por padrão para máxima segurança de RAM, com `Qwen2.5-1.5B-Instruct-Q4_K_M.gguf` documentado como opção).
- Design visual da barra de progresso do Pomodoro e dos cartões de Active Recall seguindo o tema escuro `zinc-950` / `amber-500`.
- Rate limiting básico por usuário nas rotas `/api/assistant/chat` para proteger a única vCPU.
