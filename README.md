# Biblioteca Digital de Conhecimentos (3D)

Plataforma web full-stack de gestão pessoal de conhecimentos e estudos em formato de **biblioteca virtual 3D isométrica realista**, com leitura em livro físico folheável, edição inline em Markdown, visualização contínua estilo PDF, importação de documentos (`.md`, `.txt`, `.pdf`) e **busca híbrida** (Full-Text Search em português + vetorial com `pgvector` e embeddings ONNX locais via `fastembed`), projetada para operar com folga em uma VPS de **1 vCPU / 4 GB RAM**.

---

## Visão Geral

- **Experiência 3D Isométrica Realista:** Diorama quadrado com duas paredes de fundo e duas laterais frontais abertas sobre fundo `#000000`, câmera externa com zoom suave por estante e retorno à vista geral, materiais PBR e suporte a mouse e toque (`React Three Fiber` + `Three.js`).
- **Modo Demo Imediato (Somente Leitura):** Visitantes entram diretamente em uma biblioteca pública pré-populada (`GET /api/demo/*`) podendo explorar o 3D, folhear livros, alternar para visão PDF, executar busca híbrida real e testar customizações localmente no cliente antes de criar conta.
- **Leitura Folheável, Edição Inline e Visão PDF:** Ao abrir um livro sobre a cena 3D escurecida, o usuário alterna entre:
  1. **Ler:** páginas duplas no desktop (página única no mobile) com paginação automática de Markdown, sumário rápido e animação de virar página;
  2. **Editar:** edição inline de título, prateleira, cor/estilo da lombada e conteúdo Markdown sem sair da biblioteca;
  3. **Documento (PDF):** páginas A4 contínuas com ação para imprimir ou salvar como PDF pelo navegador.
- **Importação de Documentos:** Upload de arquivos `.md`, `.txt` e `.pdf` (extração de texto via `pypdf`, limite de 10 MB / `10_485_760` bytes com rejeição HTTP `413` acima do teto).
- **Pesquisa Global Híbrida (`Ctrl+K` / `Cmd+K`):** Combina busca lexical PostgreSQL FTS (`to_tsvector('portuguese', ...)` + índice `GIN`) e busca semântica (`pgvector` `vector(384)` + índice `HNSW` cosseno com modelo `intfloat/multilingual-e5-small` via `fastembed`) usando **Reciprocal Rank Fusion (RRF)**. Enquanto um livro recém-salvo está com `embedding_status = 'pending'`, o fallback lexical síncrono garante resultados imediatos. Ao clicar em um resultado, o livro abre diretamente na página do trecho encontrado.
- **Modelo Freemium no Backend:**
  - **Free:** até 15 livros, 1 estante, 3 prateleiras ativas, 2 móveis decorativos e 1 tema (`nogueira_classica`).
  - **Premium:** até 300 livros (lombadas excedentes acima de 18 por prateleira acessíveis via gaveta `+N livros`), 4 estantes, 16 prateleiras, todos os móveis e os 3 temas (`nogueira_classica`, `estudio_carvalho`, `biblioteca_noturna`).

---

## Arquitetura

```text
+-------------------------------------------------------------------------+
|                        Browser / PWA / Capacitor                        |
|   React 18 + TypeScript + Vite + React Three Fiber + Zustand + Tailwind |
+------------------------------------+------------------------------------+
                                     | HTTP (:80)
                                     v
+-------------------------------------------------------------------------+
|                    Nginx Alpine (deploy/nginx.conf)                     |
|   - Arquivos estáticos SPA (try_files $uri $uri/ /index.html) + gzip    |
|   - client_max_body_size 12m                                            |
|   - Proxy reverso /api/  --->  http://backend:8000/api/                 |
+------------------------------------+------------------------------------+
                                     |
                                     v
+-------------------------------------------------------------------------+
|          Backend FastAPI + Uvicorn (1 worker, Python 3.12 + uv)         |
|   - Auth JWT (Argon2id + access/refresh) & regras Freemium (403)        |
|   - CRUD de biblioteca/slots/prateleiras/livros + importação .md/.txt/.pdf
|   - Worker sequencial assíncrono (BookIndexer) + fastembed (ONNX 384d)  |
+------------------------------------+------------------------------------+
                                     | asyncpg
                                     v
+-------------------------------------------------------------------------+
|            PostgreSQL 16 + pgvector (deploy/postgresql.conf)            |
|   - Tabelas: users, libraries, room_items, shelves, books, book_chunks  |
|   - Índices: GIN (FTS português) + HNSW (vector_cosine_ops 384 dims)    |
+-------------------------------------------------------------------------+
```

### Estrutura de Arquivos

```text
.
├── backend/
│   ├── alembic/                 # Migrations Alembic (0001_initial habilita pgvector)
│   ├── app/
│   │   ├── routers/             # auth, library, books, search, demo
│   │   ├── services/            # importers, chunker, embeddings, indexer, search, text
│   │   ├── auth.py              # Hash Argon2id e geração/validação JWT
│   │   ├── catalog.py           # Catálogo curado de temas, slots e móveis
│   │   ├── config.py            # Settings (Pydantic Settings)
│   │   ├── database.py          # Engine asyncpg e sessão SQLAlchemy 2
│   │   ├── main.py              # App FastAPI, lifespan do worker e handlers de erro
│   │   ├── models.py            # ORM models + índices GIN/HNSW
│   │   ├── plans.py             # PLAN_LIMITS (free / premium)
│   │   ├── schemas.py           # Schemas Pydantic v2
│   │   └── seed.py              # Seed idempotente da conta e biblioteca demo
│   ├── tests/                   # Suíte Pytest
│   ├── .dockerignore
│   ├── Dockerfile               # Python 3.12-slim + uv (1 worker Uvicorn)
│   └── pyproject.toml
├── frontend/
│   ├── src/
│   │   ├── api/client.ts        # Cliente HTTP /api com refresh automático de JWT
│   │   ├── components/          # AuthModal, BookOverlay, BookFlipReader, BookInlineEditor,
│   │   │                        # BookPdfView, CustomizationDrawer, ShelfDrawer,
│   │   │                        # ImportBookModal, SearchModal, DemoBanner, PlanLimitModal
│   │   ├── scene/               # LibraryCanvas, RoomDiorama, FurnitureModels, ShelfGroup,
│   │   │                        # Book3D, CameraRig, materials, themes, slotLayout, shelfPacking
│   │   ├── store/               # useLibraryStore (Zustand)
│   │   ├── utils/               # paginateMarkdown (marked + DOMPurify)
│   │   └── __tests__/           # Suíte Vitest + Testing Library
│   ├── .dockerignore
│   ├── Dockerfile               # Build Node 22-slim -> Nginx Alpine
│   ├── package.json
│   └── vite.config.ts           # Configuração Vite + Vitest + VitePWA
├── deploy/
│   ├── nginx.conf               # Proxy /api, fallback SPA, gzip e upload até 12 MB
│   └── postgresql.conf          # Tuning PostgreSQL 16 para VPS de 4 GB RAM
├── docker-compose.yml           # PostgreSQL + pgvector para desenvolvimento local
└── docker-compose.prod.yml      # Stack completa de produção (db, backend, frontend)
```

### Principais Endpoints da API

- **Saúde:** `GET /api/health`
- **Autenticação:** `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/refresh`, `GET /api/auth/me`, `POST /api/auth/demo-plan` *(habilitado apenas se `ALLOW_DEMO_PLAN_SWITCH=true`)*
- **Biblioteca & Catálogo:** `GET /api/catalog`, `GET /api/library`, `PATCH /api/library/theme`, `PUT /api/library/slots/{slot_key}`, `DELETE /api/library/slots/{slot_key}`, `PATCH /api/shelves/{shelf_id}`
- **Livros & Importação:** `GET /api/books`, `POST /api/books`, `POST /api/books/import`, `GET /api/books/{book_id}`, `PATCH /api/books/{book_id}`, `DELETE /api/books/{book_id}`
- **Busca:** `GET /api/search?q=...`
- **Modo Demo (somente leitura):** `GET /api/demo/library`, `GET /api/demo/books/{book_id}`, `GET /api/demo/search?q=...`

---

## Stack Tecnológica

- **Backend:** Python 3.12 (`uv`), FastAPI, Uvicorn, SQLAlchemy 2 (`asyncpg`), Alembic, Pydantic Settings, `argon2-cffi`, `pyjwt`, `pypdf`, `fastembed` (ONNX Runtime, sem PyTorch), `pgvector`.
- **Banco de Dados:** PostgreSQL 16 com extensão `pgvector` (`pgvector/pgvector:pg16`).
- **Frontend:** React 18, TypeScript, Vite, Three.js, `@react-three/fiber`, `@react-three/drei`, Zustand, Tailwind CSS v4, `marked`, `dompurify`, `lucide-react`, `vite-plugin-pwa`.
- **Infraestrutura & Testes:** Docker Compose, Nginx Alpine, Pytest (`pytest-asyncio`, `httpx`), Vitest (`@testing-library/react`, `jsdom`).

---

## Como Rodar Localmente (venv + Docker)

### Pré-requisitos
- Docker e Docker Compose
- Python 3.12 e `uv`
- Node.js 22+ e `npm`

### 1. Subir o PostgreSQL (`pgvector`)

```bash
docker compose up -d db
```

### 2. Configurar e iniciar o Backend

```bash
uv venv --python 3.12 backend/.venv
uv pip install --python backend/.venv -e "backend[dev]"

cd backend
.venv/bin/alembic upgrade head
.venv/bin/python -m app.seed
.venv/bin/uvicorn app.main:app --reload --port 8000
```

> Na primeira execução com `EMBEDDING_PROVIDER=fastembed`, o modelo `intfloat/multilingual-e5-small` (~120 MB) será baixado automaticamente para o cache local.

### 3. Iniciar o Frontend

Em outro terminal:

```bash
cd frontend
npm ci
npm run dev
```

A aplicação ficará disponível em `http://localhost:5173` com proxy automático de `/api` para `http://localhost:8000`.

### 4. Executar Testes e Build

```bash
# Backend (requer o serviço db ativo)
backend/.venv/bin/pytest backend/tests -v

# Frontend (testes unitários/componentes + verificação TypeScript + build Vite)
cd frontend && npm test -- --run && npm run build
```

---

## Deploy na VPS (1 vCPU / 4 GB RAM)

O empacotamento em `docker-compose.prod.yml` foi dimensionado explicitamente para uma VPS de **1 vCPU / 4 GB RAM**:

| Serviço | Imagem / Runtime | Limite (`mem_limit`) | Ajustes de Produção |
| :--- | :--- | :---: | :--- |
| `db` | `pgvector/pgvector:pg16` | `1200m` | `deploy/postgresql.conf` (`shared_buffers = 256MB`, `effective_cache_size = 1GB`, `work_mem = 8MB`, `max_connections = 50`) |
| `backend` | `python:3.12-slim` + `uv` | `1200m` | `uvicorn --workers 1`, `fastembed` ONNX sem PyTorch, fila sequencial única, volume `fastembed_cache` |
| `frontend` | `nginx:alpine` | `256m` | `deploy/nginx.conf` (`client_max_body_size 12m`, gzip, cache de assets, fallback SPA e proxy `/api/`) |

Somando os tetos (`~2,65 GB`), sobra cerca de `1,35 GB` para o sistema operacional, cache de página do kernel e picos pontuais de importação de PDF.

### Passo a passo de deploy

1. Copie `.env.example` para `.env` na raiz do projeto (não versionado) e preencha os segredos reais (`POSTGRES_PASSWORD` e `JWT_SECRET` são obrigatórios no `docker-compose.prod.yml`):

```bash
cp .env.example .env
```

Exemplo de variáveis em `.env`:

```env
POSTGRES_USER=library
POSTGRES_PASSWORD=troque-por-uma-senha-forte
POSTGRES_DB=library
JWT_SECRET=troque-por-um-segredo-jwt-longo-e-aleatorio
DEMO_PREMIUM_PASSWORD=BibliotecaDemo2026!
ALLOW_DEMO_PLAN_SWITCH=false
HTTP_PORT=80
```

2. Suba a stack de produção:

```bash
docker compose -f docker-compose.prod.yml up -d --build
```

Na inicialização, o container `backend` aguarda o PostgreSQL ficar saudável, executa `alembic upgrade head`, roda `python -m app.seed` de forma idempotente e sobe 1 worker Uvicorn na porta interna `8000`, exposta via Nginx na porta `80` (ou `HTTP_PORT`).

---

## Conta Avaliadora Premium (Portfólio / Demonstração)

Além do acesso imediato sem login no Modo Demo (somente leitura), o seed (`backend/app/seed.py`) cria automaticamente uma conta **Premium** pronta para avaliadores testarem criação/edição/importação de livros, múltiplos temas e estantes adicionais:

- **E-mail:** `demo-premium@biblioteca.local`
- **Senha padrão:** `BibliotecaDemo2026!` *(ou o valor definido na variável de ambiente `DEMO_PREMIUM_PASSWORD`)*
- **Plano:** `premium` (até 300 livros, 4 estantes / 16 prateleiras, todos os móveis decorativos e os 3 temas curados desbloqueados)
- **Conteúdo inicial:** Biblioteca pública `"Biblioteca Digital de Estudos"` com 3 prateleiras e 6 livros técnicos em português já indexados.

---

## Roadmap Mobile com Capacitor

O frontend foi estruturado desde a v1 como aplicação única compatível com **PWA** (`vite-plugin-pwa` configurado em `frontend/vite.config.ts`) e empacotamento nativo via **Capacitor** sem duplicar código de UI:

- Layout responsivo com suporte completo a mouse e toque (`ShelfDrawer` e cartões de destaque por toque em telas pequenas).
- `LibraryCanvas` com DPR adaptativo e limite de lombadas 3D visíveis por prateleira (`+N livros` para overflow na gaveta).
- Sem dependências incompatíveis com WebView mobile.

### Passos futuros para gerar apps Android/iOS

1. Instalar o Capacitor dentro de `frontend/`:
   ```bash
   cd frontend
   npm install @capacitor/core
   npm install -D @capacitor/cli
   npx cap init "Biblioteca Digital 3D" "br.dev.biblioteca.digital" --web-dir dist
   ```
2. Gerar o build web de produção e adicionar as plataformas desejadas:
   ```bash
   npm run build
   npm install @capacitor/android @capacitor/ios
   npx cap add android
   npx cap add ios
   ```
3. Configurar a URL da API em produção (via proxy/base URL no cliente HTTP ou `server` no `capacitor.config.ts`) e sincronizar os assets:
   ```bash
   npx cap sync
   npx cap open android
   ```
