# Design: Bloco 1 — Acesso, Demo Efêmero e Compartilhamento de Bibliotecas

**Data:** 2026-12-09
**Escopo:** Backend (`models`, `alembic`, `seed`, `auth`, `library`, `shared`, `demo`) e Frontend (`react-router-dom`, `AuthModal`, `useLibraryStore`, `App`, `ShareModal`, `DemoBanner`)

## 1. Intenção e Porquê

Antes de evoluir a Biblioteca 3D para um *Second Brain* com gamificação e estudo ativo, a base de acesso, demonstração e compartilhamento precisa refletir o produto real:

1. Usuários precisam controlar quem vê seus conhecimentos (**Restrita**, **Apenas com link** ou **Pública**), compartilhando a biblioteca em modo estritamente somente leitura.
2. Visitantes deslogados precisam experimentar o produto em uma visão básica com anotações gerais de estudo (não de programação), podendo editar livros e testar customizações livremente em memória — com tudo desaparecendo ao recarregar a página.
3. O cadastro precisa validar confirmação de senha para evitar erros de digitação.
4. A conta avaliadora Premium não pode ficar exposta no modal de login; ela deve ser de uso exclusivo do administrador.

## 2. Objetivos, Não-Objetivos e Anti-Objetivos

- **Objetivos:**
  - Suportar três níveis de visibilidade na biblioteca: `private` (restrita ao dono), `unlisted` (acessível apenas via `/s/:token`) e `public` (acessível via `/b/:slug`).
  - Garantir que visitas a bibliotecas públicas ou por link abram em modo `shared_readonly`: navegação 3D, leitura folheável, visão PDF e busca híbrida funcionam normalmente, mas **todos** os controles de edição, criação, importação, exclusão e customização desaparecem da interface.
  - Separar a biblioteca demo dos visitantes da conta avaliadora/admin Premium.
  - Substituir os livros técnicos do seed demo por anotações gerais de estudo e habilitar edições efêmeras em memória para visitantes deslogados.
  - Adicionar confirmação de senha no cadastro (frontend + backend) e remover completamente credenciais/botão da conta avaliadora do bundle do frontend.
  - Introduzir `react-router-dom` (Abordagem B) preparando o app para as rotas dos Blocos 2 (`/perfil`) e 3 (`/estudo`).
- **Não-objetivos:**
  - Não criar página/vitrine "Explorar" para descoberta de bibliotecas públicas nesta fase.
  - Não permitir clonar/copiar livros de bibliotecas compartilhadas para a própria conta nesta fase.
  - Não alterar os tetos numéricos atuais de Free vs Premium em `plans.py` (já cobrem livros, estantes, prateleiras, móveis e temas).
- **Anti-objetivos:**
  - Nunca expor email, senha ou atalho de login da conta admin/avaliadora no código cliente (`frontend/`).
  - Nunca persistir alterações feitas por usuário deslogado no banco nem em `localStorage`.
  - Nunca vazar livros com `Book.visibility == "private"` ou bibliotecas `private` em rotas compartilhadas.

## 3. Abordagens Consideradas

1. **Abordagem A — Roteamento nativo leve via `window.location.pathname`**
   - *Trade-off:* zero dependências novas, mas exigiria refatoração posterior quando o app ganhar páginas dedicadas de Perfil (Bloco 2) e Estudo/Revisão (Bloco 3).
2. **Abordagem B — `react-router-dom` desde o Bloco 1 *(Escolhida)***
   - *Como funciona:* `BrowserRouter` com rotas `/` (biblioteca do usuário logado ou demo), `/b/:slug` (biblioteca pública somente leitura) e `/s/:token` (biblioteca por link somente leitura).
   - *Prós:* estrutura de navegação limpa e pronta para `/perfil` e `/estudo` nos próximos blocos; `MemoryRouter` facilita testes determinísticos em Vitest.
   - *Contras:* exige adicionar `react-router-dom` e envolver os testes de `App` em `MemoryRouter`.

## 4. Decisões de Produto e Arquitetura

### 4.1. Visibilidade e Compartilhamento
- **Banco de Dados (`Library`):**
  - Adicionar coluna `public_slug: Mapped[str | None] = mapped_column(String(80), unique=True, index=True, nullable=True)` via migração Alembic `0002_library_public_slug.py`.
  - Manter `visibility` aceitando `"private" | "unlisted" | "public"` (padrão `"private"` para novos cadastros).
  - Manter `share_token` (`String(128), unique=True, nullable=True`), gerado com `secrets.token_urlsafe(24)` ao ativar `unlisted` ou ao clicar em "Gerar novo link" (revogando imediatamente o link anterior).
- **API Autenticada:**
  - `PATCH /api/library/visibility`: recebe `{ visibility, public_slug?, regenerate_share_token? }`.
    - Se `visibility == "public"` e `public_slug` não informado/existente, gera slug automático único a partir do nome da biblioteca (normalizado `[a-z0-9-]`, 3–60 chars). Valida unicidade retornando HTTP `409` (`SLUG_ALREADY_TAKEN`) em caso de conflito.
    - Se `visibility == "unlisted"` e `share_token` for nulo (ou `regenerate_share_token=True`), gera novo token seguro.
- **API Pública / Compartilhada (sem autenticação obrigatória):**
  - `GET /api/shared/slug/{slug}` -> biblioteca `public` (404 se não existir ou não for `public`).
  - `GET /api/shared/slug/{slug}/books/{book_id}` -> detalhe do livro (excluindo `Book.visibility == "private"`).
  - `GET /api/shared/slug/{slug}/search?q=...` -> busca híbrida escopada à biblioteca pública.
  - `GET /api/shared/token/{token}` -> biblioteca `unlisted` ou `public` com `share_token == token` (404 se `private` ou token inválido).
  - `GET /api/shared/token/{token}/books/{book_id}` e `GET /api/shared/token/{token}/search?q=...`.
- **Interface de Compartilhamento (`ShareModal.tsx`):**
  - Botão "Compartilhar" no header do usuário autenticado abre modal com seleção de visibilidade (`Restrita`, `Apenas com link`, `Pública`), campo editável de slug (para Pública), botão copiar link e botão "Gerar novo link" (para Apenas com link).
- **Modo `shared_readonly` no Frontend:**
  - Ao abrir `/b/:slug` ou `/s/:token`, `useLibraryStore` entra em `mode: 'shared_readonly'`.
  - Oculta completamente: botão Novo Livro, Importar, Customizar, Compartilhar, aba "Editar" do `BookOverlay`, exclusão de livro, renomear/mover prateleira no `ShelfDrawer` e controles de alteração de tema/móveis.
  - Exibe um banner discreto indicando o nome da biblioteca compartilhada em modo somente leitura, com botão para voltar à própria biblioteca (`/`).

### 4.2. Separação Demo vs Conta Admin/Avaliadora e Edições Efêmeras
- **Seed separado (`backend/app/seed.py`):**
  - **Conta Admin/Avaliadora:** configurada exclusivamente por variáveis de ambiente (`ADMIN_EMAIL` / `ADMIN_PASSWORD`, com fallback para `DEMO_PREMIUM_PASSWORD` por compatibilidade). Só é criada se a senha estiver configurada; não serve mais como fonte da biblioteca demo.
  - **Biblioteca Demo de Visitantes:** conta interna `demo-sandbox@biblioteca.local` (sem login exposto) com biblioteca `public` básica (1 estante, 4 prateleiras, tema `nogueira_classica`, 2 móveis decorativos) e 5–6 livros de **anotações gerais de estudo** (ex.: *Sono, Memória e Aprendizado*, *Resumo de História Antiga*, *Caderno de Filosofia Estoica*, *Notas de Biologia Celular*, *Método Científico e Estatística*, *Diário de Receitas e Fermentação*).
- **Edições Efêmeras no Frontend (`mode === 'demo'`):**
  - Visitante deslogado pode: editar título/conteúdo/lombada de livros, criar novos livros, excluir livros, renomear prateleiras e alterar tema/móveis — **tudo operando apenas no estado em memória do Zustand**, sem chamar APIs de escrita e sem salvar em `localStorage`.
  - `DemoBanner` deixa explícito: *"Modo Visitante: suas alterações funcionam apenas nesta sessão e desaparecem ao recarregar a página. Crie uma conta gratuita para salvar."*

### 4.3. Cadastro com Confirmação de Senha e Remoção do Card Avaliador
- **`AuthModal.tsx`:**
  - Remover completamente `EVALUATOR_EMAIL`, `EVALUATOR_PASSWORD`, `handleFillEvaluator` e o bloco visual "Conta avaliadora Premium".
  - Na aba `Criar Conta`, adicionar campo obrigatório `Confirmar senha` (`id="auth-password-confirm"`). Bloquear envio com mensagem clara (`"As senhas não coincidem."`) se divergir.
- **Backend (`RegisterRequest`):**
  - Adicionar campo `password_confirm: str | None = None` com `@model_validator`: se fornecido e diferente de `password`, retorna HTTP `422` (`"As senhas não coincidem"`). (Opcional para manter compatibilidade com clientes/testes legados que só enviam `password`, enquanto o frontend sempre envia `password_confirm`.)

### 4.4. Planos Free vs Premium
- Manter limites já estruturados em `backend/app/plans.py`:
  - **Free:** 15 livros, 1 estante, 4 prateleiras, 2 móveis decorativos, 1 tema (`nogueira_classica`).
  - **Premium:** 300 livros, 4 estantes, 16 prateleiras, móveis livres (99), todos os temas (e futuramente novos temas/móveis do Bloco 4).

## 5. O que Fica a Cargo do Implementador

- Copy exata das 5–6 anotações gerais de estudo no `seed.py` (desde que não contenham conteúdo de programação/TI).
- Detalhes visuais do `ShareModal.tsx` e do banner de modo `shared_readonly` seguindo o design system atual (`zinc-950` / `amber-500` / `lucide-react`).
- Tratamento de erro amigável 404 na tela quando um link `/b/:slug` ou `/s/:token` for inválido ou tiver sido revogado.
