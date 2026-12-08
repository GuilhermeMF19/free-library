# Design Document: Biblioteca Digital de Conhecimentos

**Data:** 2026-12-08  
**Status:** Aprovado

---

## 1. Intenção e Propósito

Desenvolver uma plataforma web de gestão pessoal de conhecimentos e estudos — com proposta funcional semelhante ao Obsidian, mas diferenciada por uma **experiência visual 3D realista de biblioteca virtual**.

- **Objetivo imediato:** Projeto de alto impacto para destacar portfólio e LinkedIn, demonstrando domínio full-stack (3D interativo no frontend, API e persistência em Python/FastAPI + PostgreSQL, busca híbrida semântica e arquitetura preparada para produção).
- **Objetivo de médio/longo prazo:** Base sólida para comercialização futura no modelo **Freemium**, distribuição mobile sem duplicar o frontend, compartilhamento de bibliotecas/livros entre usuários e integração futura com LLM (RAG sobre os próprios conhecimentos).

---

## 2. Objetivos, Não-Objetivos e Anti-Objetivos

### Objetivos (v1)
- Entregar uma **biblioteca virtual em 3D isométrico realista** (cômodo com duas laterais abertas sobre fundo preto, sem movimentação em primeira pessoa), interativa por mouse e toque.
- Permitir **customização do cômodo por slots e estilos curados** (móveis, estantes, acabamentos e iluminação).
- Permitir criar, organizar em prateleiras, editar, excluir e **importar livros** (`.md`, `.txt`, `.pdf`).
- Proporcionar **interação tátil nos livros**: destaque/avanço na prateleira ao passar mouse ou tocar, abertura em **leitor folheável**, **edição inline** sem sair do contexto da biblioteca e **visualização contínua estilo PDF** (com impressão/exportação).
- Implementar **pesquisa global de conhecimentos** em todos os livros do usuário combinando busca lexical (FTS/índice invertido) e semântica (embeddings/vetorial) dentro do próprio PostgreSQL.
- Nascer **full-stack desde o início** (autenticação, banco relacional, isolamento por usuário e limites Freemium no backend) com **modo demo imediato** para visitantes do portfólio/LinkedIn.
- Rodar com folga na VPS alvo do beta (**1 vCPU, 4 GB RAM, 50 GB NVMe**).

### Não-Objetivos (fora da v1)
- Integração com gateway de pagamento real (Stripe, MercadoPago, checkout).
- Fluxo completo de compartilhamento social/colaboração em tempo real (apenas preparação no modelo de dados).
- Interface de chat com LLM / assistente de IA (apenas fundação de chunking + embeddings pronta).
- Posicionamento livre de móveis em grade estilo *The Sims* ou física de colisão livre.
- Movimentação em primeira pessoa (WASD/FPS).
- Código separado para app nativo mobile.

### Anti-Objetivos (o que seria um fracasso mesmo funcionando tecnicamente)
- Estética cartunesca, low-poly "infantil" ou ilustrada — o visual precisa transmitir realismo, materiais convincentes e iluminação cuidada.
- Obrigar um recrutador/visitante vindo do LinkedIn a criar conta antes de ver e interagir com a biblioteca 3D.
- Tirar o usuário da biblioteca para um painel CRUD genérico toda vez que quiser editar uma anotação.
- Estourar memória ou travar a VPS de 1 vCPU / 4 GB RAM por carregar frameworks pesados (ex.: PyTorch) ou gerar embeddings de forma síncrona bloqueando requisições.
- Experiência quebrada em telas mobile/touch (interações que só funcionam com hover de mouse).

---

## 3. Restrições Técnicas e de Infraestrutura

- **VPS alvo para Beta:**
  - 1 núcleo de vCPU
  - 4 GB de RAM
  - 50 GB de disco NVMe
  - 4 TB de largura de banda
- **Orçamento de recursos na VPS (meta operacional):**
  - PostgreSQL 16 + `pgvector`: ~512 MB–1 GB RAM (`shared_buffers` ajustado para ambiente de 4 GB).
  - Backend FastAPI + modelo ONNX quantizado de embeddings: ~400–600 MB RAM em pico, **sem PyTorch**.
  - Nginx (arquivos estáticos do frontend + proxy reverso `/api`): ~30–50 MB RAM.
  - Sobra segura (~2 GB) para sistema operacional, picos de importação de PDF e cache de disco.
- **Mobile futuro sem dois frontends:** Toda decisão de frontend deve preservar compatibilidade com **PWA** e empacotamento via **Capacitor** (layout responsivo, eventos mouse + touch, controle de DPR/qualidade 3D para GPUs móveis).
- **Idioma principal:** Português (pt-BR) na interface, no dicionário de Full-Text Search do PostgreSQL e no modelo de embeddings multilingue.

---

## 4. Abordagens Consideradas e Decisão

### Frontend 3D + Futuro Mobile
1. **Opção A — React (Vite + TypeScript) + React Three Fiber (Three.js) + PWA/Capacitor *(Escolhida)***
   - *Trade-offs:* Ecossistema mais maduro para Three.js realista (PBR, sombras, pós-processamento, raycasting mouse/touch), bibliotecas web maduras para editor Markdown e visualização PDF, zero duplicação de frontend quando empacotado com Capacitor. Exige atenção a otimização 3D e gestos touch para rodar bem em WebView mobile.
2. **Opção B — Expo (React Native + React Native Web) + `expo-gl` + React Three Fiber *(Descartada)***
   - *Trade-offs:* UI nativa no mobile, porém `expo-gl` impõe limitações sérias para 3D realista (pós-processamento, sombras, shaders) e componentes ricos (editor, folhear páginas, visualização PDF) exigem bifurcações Web vs. Native, recriando o custo de dois frontends.
3. **Opção C — Monorepo com núcleo compartilhado + Web (React) agora e Mobile (React Native) depois *(Descartada)***
   - *Trade-offs:* Maior fidelidade nativa no futuro, mas exige manter duas camadas de UI separadas — explicitamente fora do desejado.

### Backend, Banco de Dados e Pesquisa
- **Backend:** Python + FastAPI (decisão do autor), ideal para parsing de documentos, geração de embeddings leve e evolução futura para LLM.
- **Banco de Dados:** PostgreSQL 16 com extensão `pgvector` (decisão do autor).
- **Estratégia de Pesquisa — Busca Híbrida no PostgreSQL *(Escolhida)*:**
  - **Full-Text Search (FTS) com Índice Invertido (`tsvector` + índice `GIN` em português):** resolve buscas exatas, radicais, acentos e destaque de trechos (`ts_headline`) em milissegundos, com custo zero e atualização síncrona ao salvar.
  - **Busca Vetorial (`pgvector` com índice `HNSW`):** busca por similaridade semântica em *chunks* dos livros.
  - **Combinação:** Reciprocal Rank Fusion (RRF) unindo o ranking lexical (FTS) e o semântico (`pgvector`).
  - **Modelo de Embeddings (para VPS 1 vCPU / 4 GB RAM):** `fastembed` (ONNX Runtime quantizado, sem PyTorch) rodando um modelo multilingue leve de 384 dimensões (ex.: `intfloat/multilingual-e5-small`), encapsulado atrás de uma interface `EmbeddingProvider` para permitir troca futura por API externa (Gemini/OpenAI) via variável de ambiente sem mudar o banco ou a lógica de busca.
  - **Indexação Assíncrona:** Ao salvar ou importar um livro, o `tsvector` é atualizado na hora (o livro já aparece na busca imediatamente); o chunking e a geração de embeddings rodam em fila/worker assíncrono em background (1 tarefa por vez) para não saturar a 1 vCPU.

---

## 5. Experiência do Produto e Requisitos Funcionais

### 5.1 Cena 3D Isométrica e Customização (Slots e Estilos Curados)
- **Enquadramento (baseado na referência visual):** Diorama isométrico quadrado com duas paredes ao fundo encontrando-se em 90°, piso com borda limpa e duas laterais frontais abertas (estilo perspectiva de jogo), flutuando sobre fundo predominantemente preto (`#000000`). A referência define apenas o **enquadramento isométrico aberto**, não a estética — o visual da biblioteca deve ser **realista** (madeira, estuque, couro, latão, iluminação arquitetural), sem estilo neon/gamer ou cartunesco.
- **Câmera:** Visualização sempre externa ao cômodo (nunca haverá movimentação em primeira pessoa nem personagem). O usuário pode dar zoom suave em qualquer local ou estante da biblioteca quando quiser, com botão imediato para retornar à vista geral do cômodo.
- **Realismo:** Materiais PBR realistas (madeira, tecido, metal escovado, papel), iluminação ambiente + pontos de luz quentes/frios (luminária de mesa/chão) e sombras suaves.
- **Slots Curados (compatíveis com Free e Premium):**
  - Parede esquerda: `wall_left_1` (estante principal — liberada no Free) e `wall_left_2` (estante secundária — Premium).
  - Parede direita: `wall_right_1` (estante ou escrivaninha — Premium para estante extra) e `wall_right_2` (estante complementar ou escrivaninha/quadro — Premium).
  - Canto/chão: `corner_left` (luminária de chão ou planta), `center_floor` (tapete), `seating` (poltrona de leitura).
- **Prateleiras e Capacidade Visual 3D *(Decisão proposta)*:**
  - Cada modelo 3D de estante possui prateleiras físicas fixas (ex.: 4 prateleiras por estante; no Free, 1 estante com 3 prateleiras ativas). O usuário pode **renomear e organizar** cada prateleira (não há criação de prateleiras flutuantes soltas fora de estantes).
  - Cada prateleira renderiza até ~18–20 lombadas 3D clicáveis confortavelmente; se o usuário armazenar mais livros naquela prateleira (ex.: em contas Premium com centenas de livros), um indicador visual discreto (`+N livros`) na ponta da prateleira abre a gaveta da prateleira com a lista completa, preservando performance e área de toque no mobile.
- **Estilos Curados:** Conjunto de temas realistas prontos que alteram acabamentos (ex.: *Nogueira Clássica*, *Estúdio Carvalho & Preto Fosco*, *Biblioteca Noturna Âmbar*), além da escolha de itens disponíveis por slot.
- **Interação Mouse e Toque:**
  - *Desktop:* passar o mouse sobre um livro faz o volume deslizar suavemente para fora da prateleira, destacando título e estante; clique abre o livro.
  - *Mobile/Touch:* primeiro toque destaca/avança o livro exibindo um cartão rápido com título e botão "Abrir" (evitando cliques acidentais); um botão de acesso rápido lista estantes e livros em gaveta lateral como atalho complementar para telas pequenas.

### 5.2 Livros, Leitura Folheável, Edição Inline e Visão PDF
- **Organização:** Usuários criam e gerenciam estantes/prateleiras (nos limites do plano) e posicionam livros nelas. Cada livro tem título, estante, cor/acabamento da lombada, conteúdo em Markdown e metadados de criação/atualização.
- **Abertura sobre a biblioteca:** Ao selecionar um livro, ele abre em um overlay focado sobre a cena 3D escurecida/desfocada — o usuário nunca sente que saiu da biblioteca.
- **Três modos integrados dentro do livro aberto:**
  1. **Modo Leitura (Livro Físico Folheável):** layout de página dupla no desktop (página única no mobile) com textura sutil de papel, numeração, sumário rápido (baseado nos títulos Markdown) e animação fluida de virar páginas. O conteúdo Markdown é paginado automaticamente.
  2. **Modo Edição Inline:** alternado por um botão dentro do próprio livro aberto. Permite editar título, estante, estilo da lombada e conteúdo (editor Markdown / texto rico estilo Obsidian: títulos, listas, checklists, blocos de código, citações, negrito/itálico, links) com salvamento automático/explícito e retorno imediato ao modo folheável.
  3. **Modo Documento (Estilo PDF):** alterna a visualização do mesmo livro para páginas A4 contínuas com tipografia editorial limpa, ideal para leitura tradicional longa e com ação direta para imprimir / salvar como PDF via navegador.
- **Gerenciamento:** Criar livro novo (a partir de um botão na prateleira ou barra flutuante), mover de prateleira, editar e excluir (com confirmação).
- **Importação de Documentos Externos:** Upload de arquivos `.md`, `.txt` e `.pdf` (limite de tamanho controlado no backend, ex.: 10 MB na v1). O backend extrai o texto estruturado (via `pypdf` para PDFs) e cria o livro pronto para leitura, edição e busca.

### 5.3 Pesquisa Global de Conhecimentos
- **Acesso:** Barra de pesquisa flutuante (atalho `Ctrl+K` / `Cmd+K` e ícone visível no topo da biblioteca).
- **Comportamento:** Busca híbrida (FTS + semântica) restrita aos livros do usuário autenticado (ou aos livros da biblioteca demo no modo visitante).
- **Resultados:** Lista ranqueada exibindo título do livro, prateleira, trecho relevante destacado (*snippet*) e indicador de relevância.
- **Navegação direta:** Clicar em um resultado fecha a busca, destaca o livro na prateleira e o abre diretamente na página/seção correspondente ao trecho encontrado.

### 5.4 Modo Demo, Autenticação e Modelo Freemium
- **Modo Visitante / Demo Imediato *(Decisão proposta)*:**
  - Quem acessa a URL sem login entra imediatamente em uma biblioteca 3D de demonstração pré-populada no PostgreSQL (somente leitura no servidor), com livros realistas de estudo em português.
  - Visitantes podem explorar o 3D, destacar e folhear livros, alternar para modo PDF, executar **busca híbrida real** (via endpoints públicos somente leitura `/api/demo/*`) e testar customizações de tema/móveis **efemeramente no cliente (estado local)**.
  - Criar, editar ou importar livros exige cadastro gratuito — isso protege a VPS (1 vCPU / 4 GB RAM) contra gravações anônimas, uploads de PDF e abuso de geração de embeddings. Um banner discreto convida o visitante a criar sua conta para salvar sua própria biblioteca.
- **Biblioteca por Usuário na v1 *(Decisão proposta)*:**
  - Cada conta recebe **1 biblioteca provisionada automaticamente** no cadastro (sem tela de criação/troca de múltiplas bibliotecas na v1), mas o banco mantém a relação `users 1:N libraries` pronta para suportar múltiplas bibliotecas e compartilhamento no futuro.
- **Autenticação Real *(Decisão proposta)*:**
  - Cadastro e login por e-mail e senha, senhas com hash seguro (`argon2` ou `bcrypt`), JWT com access/refresh tokens.
  - **Sem verificação de e-mail nem fluxo de "esqueci minha senha" via SMTP na v1**, mantendo a aplicação 100% autocontida na VPS sem depender de provedor externo de e-mail (campo `email_verified` fica preparado no schema para evolução futura).
- **Modelo Freemium (estrutural na v1, sem cobrança real):**
  - Campo `plan_tier` (`free` | `premium`) no usuário.
  - Limites validados obrigatoriamente no backend (retornando código estruturado `PLAN_LIMIT_REACHED` para o frontend exibir aviso de upgrade):
    - **Free *(Decisão proposta)*:** até 15 livros, 1 estante (3 prateleiras ativas), até 2 móveis decorativos, 1 tema de cômodo base.
    - **Premium *(Decisão proposta)*:** até 300 livros (com overflow em gaveta além da capacidade visual da prateleira), até 4 estantes (até 16 prateleiras), todos os slots de móveis e todos os temas realistas desbloqueados.
  - **Teste de Planos no Portfólio *(Decisão proposta)*:** Seed de uma conta avaliadora Premium documentada no README + um alternador de plano em runtime **bloqueado por variável de ambiente** (`ALLOW_DEMO_PLAN_SWITCH=false` por padrão em produção, ativável em ambiente de demonstração/local).

---

## 6. Arquitetura Técnica e Modelo de Dados

### Estrutura de Repositório (Proposta)
- `frontend/` — React + TypeScript + Vite + React Three Fiber (`three`, `@react-three/fiber`, `@react-three/drei`) + Tailwind CSS + estrutura pronta para PWA/Capacitor.
- `backend/` — Python 3.12 + FastAPI + SQLAlchemy 2 (async) + Alembic + `pgvector` + `fastembed` + `pypdf`.
- `deploy/` / `docker-compose.yml` — PostgreSQL 16 (`pgvector/pgvector:pg16`), serviço `backend`, serviço `nginx` servindo o build estático do `frontend` e fazendo proxy de `/api`.

### Modelo de Dados Principal (PostgreSQL)
- **`users`**: `id`, `email` (unique), `password_hash`, `name`, `plan_tier` (`free` | `premium`), `created_at`.
- **`libraries`**: `id`, `user_id` (FK), `name`, `room_theme`, `lighting_preset`, `visibility` (`private` | `unlisted` | `public` — pronto para compartilhamento futuro), `share_token` (nullable, unique), `created_at`, `updated_at`.
- **`room_items`**: `id`, `library_id` (FK), `slot_key` (ex.: `wall_left_main`, `corner_lamp`, `floor_rug`), `item_type`, `style_variant`, `finish_variant`.
- **`shelves`**: `id`, `library_id` (FK), `room_item_id` (FK), `name`, `position_index`, `capacity`.
- **`books`**: `id`, `library_id` (FK), `shelf_id` (FK), `position_on_shelf`, `title`, `content_md`, `spine_color`, `spine_style`, `source_type` (`manual` | `md` | `txt` | `pdf`), `visibility` (`inherit` | `private` | `public`), `embedding_status` (`pending` | `ready` | `failed`), `search_tsv` (`tsvector` gerado em português + índice `GIN`), `created_at`, `updated_at`.
- **`book_chunks`**: `id`, `book_id` (FK, cascade delete), `chunk_index`, `heading_context`, `content`, `content_tsv` (`tsvector` + índice `GIN`), `embedding` (`vector(384)` + índice `HNSW` cosseno), `created_at`. *(Já deixa pronta a base para RAG/LLM futuro.)*

### Fluxo de Indexação e Busca
1. Usuário cria/edita/importa um livro → Backend salva `books`, atualiza `search_tsv` imediatamente e marca `embedding_status = 'pending'`.
2. Worker assíncrono em processo (fila interna leve ou tabela de pendências processada sequencialmente por 1 worker) quebra `content_md` em chunks semânticos (~300–500 palavras com overlap), calcula `content_tsv` e gera embeddings via `fastembed` (ONNX), salvando em `book_chunks` e marcando `embedding_status = 'ready'`.
3. Na pesquisa (`GET /api/search?q=...`), o backend executa em paralelo no PostgreSQL:
   - Consulta FTS (`websearch_to_tsquery('portuguese', q)`) sobre `book_chunks.content_tsv` + `books.search_tsv`.
   - Consulta vetorial (`embedding <=> query_embedding`) sobre `book_chunks.embedding` (com fallback gracioso para FTS puro se o embedding ainda estiver `pending` ou desabilitado).
   - Combina pontuações via RRF e retorna trechos destacados (`ts_headline`) com `book_id`, `shelf_id` e posição aproximada para abrir o livro no ponto certo.

---

## 7. O Que Fica a Cargo do Implementador (Builder)

- Estratégia exata de criação/obtenção dos modelos 3D realistas e texturas PBR (geometria procedural PBR otimizada, assets CC0 em `.glb` com compressão Draco/WebP, ou combinação híbrida), desde que respeite estética realista, fundo preto e bom desempenho em desktop e mobile.
- Escolha da biblioteca específica de editor Markdown/rich-text (ex.: Tiptap, CodeMirror ou Milkdown) e da mecânica exata de animação de virar páginas (CSS 3D / canvas / biblioteca dedicada).
- Organização interna detalhada de módulos do FastAPI, migrations Alembic, validação Pydantic, suíte de testes automatizados e ajustes finos de `postgresql.conf` e Nginx para a VPS de 4 GB.
- Detalhes de microinterações, paleta exata de cores dos temas curados e conteúdo exato dos livros de demonstração (desde que sejam textos realistas de estudo em português).
