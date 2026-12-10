# Design: Editor Visual (WYSIWYG), Quebra de Página e Importação Formatada

**Data:** 2026-12-08
**Escopo:** Frontend (`BookInlineEditor`, `paginateMarkdown`, `App`) e Backend (`importers`)

## 1. Intenção e Porquê

O editor atual ([BookInlineEditor.tsx](file:///home/guilherme/Documentos/projetos/library/frontend/src/components/BookInlineEditor.tsx)) expõe Markdown bruto em um `<textarea>`, obrigando o cliente final a lidar com símbolos como `#`, `**` e `- [ ]`. Além disso, textos longos ou importados não permitem ao usuário controlar onde uma página termina e a próxima começa, e arquivos importados (como PDFs que já geram separadores `---`) não quebram página no leitor nem mantêm formatação limpa ao editar.

O objetivo é oferecer uma experiência de edição equivalente ao Word ou LibreOffice — direta, visual e sem exigir conhecimento de Markdown — preservando a compatibilidade com o armazenamento em `content_md`, o leitor 3D ([BookFlipReader.tsx](file:///home/guilherme/Documentos/projetos/library/frontend/src/components/BookFlipReader.tsx)), a visualização/impressão em PDF ([BookPdfView.tsx](file:///home/guilherme/Documentos/projetos/library/frontend/src/components/BookPdfView.tsx)) e a busca do backend.

## 2. Objetivos, Não-Objetivos e Anti-Objetivos

- **Objetivos:**
  - Substituir o `<textarea>` de Markdown por um editor visual WYSIWYG com barra de ferramentas familiar (estilo Word/LibreOffice) e atalhos de teclado padrão (`Ctrl+B`, `Ctrl+I`, `Ctrl+Z`, `Ctrl+Y`, `Ctrl+Enter` para quebra de página).
  - Permitir inserção de **Quebra de página** explícita no editor, visível como separador claro durante a edição e respeitada fielmente na paginação do leitor 3D e da aba PDF.
  - Garantir que arquivos externos importados (`.pdf`, `.txt`, `.md`) cheguem com formatação limpa, parágrafos/listas preservados e páginas separadas corretamente no editor e no leitor.
  - Manter `content_md` como formato de persistência no backend para não quebrar busca, seed, API nem livros já existentes.
- **Não-objetivos:**
  - Não adicionar formatação fora do escopo Markdown (cores de fonte arbitrárias, escolha de família tipográfica por trecho, alinhamento customizado de texto ou upload de imagens binárias).
  - Não alterar o modelo de banco de dados (`content_md` continua sendo string Markdown).
- **Anti-objetivos:**
  - Não exibir abas de "Prévia" ou símbolos `.md` para o usuário final por padrão.
  - Não permitir que colagens vindas do Word/navegador injetem HTML sujo ou estilos quebrados no tema escuro da aplicação.

## 3. Abordagens Consideradas

1. **TipTap (ProseMirror) + serialização Markdown (`tiptap-markdown`) — Escolhida**
   - *Como funciona:* Editor headless em React integrado ao design system atual (`zinc-950` / `amber-500` / `lucide-react`), carregando `content_md` no editor visual e serializando de volta para `content_md` ao editar/salvar.
   - *Prós:* Comportamento sólido de Word/LibreOffice (seleção, listas, checklists, tabelas, desfazer/refazer, colagem limpa), controle total do visual no tema escuro, zero impacto no contrato da API.
   - *Contras:* Adiciona pacotes `@tiptap/*` ao bundle do frontend.
2. **`contentEditable` manual sem biblioteca**
   - *Descartada:* Problemas crônicos entre navegadores (cursor, `Enter` em listas, pilha de `Ctrl+Z`, colagem suja).
3. **Editores prontos com UI própria (ex.: MDXEditor, Quill)**
   - *Descartada:* CSS fechado que conflita com o tema da biblioteca, ou falta de suporte limpo a Markdown/React 18.

## 4. Decisões de Produto e Arquitetura

### 4.1. Editor Visual no `BookInlineEditor`
- **Sem abas Editor / Dividido / Prévia** *(decisão nossa)*: Como o editor já mostra o texto formatado ao vivo, removemos os três modos de visualização para simplificar a interface. O espaço inteiro fica para a folha de edição.
- **Sem código Markdown exposto** *(decisão nossa)*: Para não confundir o cliente final, não exibimos sintaxe `.md`.
- **Barra de ferramentas estilo Word/LibreOffice:**
  - Histórico: **Desfazer** (`Ctrl+Z`), **Refazer** (`Ctrl+Y`).
  - Estilo de bloco (select compacto): **Texto normal**, **Título 1**, **Título 2**, **Título 3**.
  - Formatação inline: **Negrito** (`Ctrl+B`), **Itálico** (`Ctrl+I`), **Tachado**.
  - Estrutura: **Lista com marcadores**, **Lista numerada**, **Lista de tarefas (checklist)**, **Citação**, **Bloco de código**, **Inserir/editar Link** (popover ou prompt simples inline, sem precisar digitar `[texto](url)`), **Inserir Tabela** (com ações contextuais simples de linha/coluna quando o cursor estiver dentro da tabela).
  - Paginação: **Quebra de página** (botão dedicado na barra + atalho `Ctrl+Enter`).
- **Área de edição:** Estilizada com `book-prose book-prose-dark` (mesma tipografia e espaçamento do leitor/prévia), com foco limpo e placeholder amigável (ex.: `"Comece a escrever seu livro aqui..."`).

### 4.2. Quebra de Página (`---` / `<!-- pagebreak -->`)
- **Representação em Markdown:**
  - O separador `---` (linha horizontal isolada) e `<!-- pagebreak -->` (ou `\f` vindo de `.txt`) serão tratados por `paginateMarkdown` como **quebra de página explícita**.
  - No editor TipTap, o botão **Quebra de página** (e `Ctrl+Enter`) insere um nó visual dedicado (ex.: linha tracejada horizontal com rótulo centralizado `"Quebra de página"`), que serializa para `---` em `content_md`.
  - *Nota:* Como `importers.py` já une páginas de PDF com `\n\n---\n\n`, usar `---` como marcador canônico unifica automaticamente livros criados no editor e PDFs importados.
- **Comportamento em `paginateMarkdown.ts`:**
  - Primeiro, dividir `content_md` em seções pelos marcadores explícitos de quebra de página (ignorando `---` dentro de blocos de código ```` ``` ````).
  - Em seguida, cada seção passa pelo algoritmo atual de paginação por `charsPerPage` — ou seja, uma seção curta ocupa apenas sua página e já passa para a próxima; uma seção muito longa continua quebrando automaticamente no limite de caracteres para não transbordar o leitor 3D nem a página A4 do PDF.
  - Seções vazias consecutivas de quebra de página não devem gerar páginas em branco acidentais, exceto quando houver conteúdo antes/depois (garantindo pelo menos 1 página no livro vazio).

### 4.3. Importação de Arquivos Externos (`importers.py` e `ImportBookModal`)
- **PDF (`.pdf`):**
  - Manter a extração por página em `_extract_pdf_text`, melhorando a limpeza de layout:
    - Normalizar espaçamentos excessivos de `extraction_mode="layout"` (colapsar múltiplos espaços internos que `pypdf` usa para alinhamento visual e preservar parágrafos reais).
    - Detectar listas (`•`, `◦`, `▪`, `–`, e listas numeradas `1. `) e preservar títulos curtos/isolados quando identificáveis, mantendo `\n\n---\n\n` entre páginas.
- **Texto puro (`.txt`):**
  - Converter quebras de página form-feed (`\f`) em `\n\n---\n\n`.
  - Normalizar quebras de linha simples dentro de parágrafos vs. linhas em branco para que o texto abra como parágrafos legíveis no editor visual.
- **Markdown (`.md`):**
  - Preservar integralmente; eventuais `---` já existentes passam a funcionar como quebras de página no leitor e aparecem como divisores visuais de página no editor.
- **Modal "Novo Livro" em `App.tsx`:**
  - Alterar o rótulo `"Conteúdo inicial (Markdown)"` para `"Conteúdo inicial (opcional)"` e o placeholder `"# Capítulo 1..."` para `"Escreva uma introdução ou deixe em branco para editar depois..."`.

## 5. O que Fica a Cargo do Implementador

- Escolha exata das extensões TipTap (`@tiptap/starter-kit`, `@tiptap/extension-task-list`, `@tiptap/extension-task-item`, `@tiptap/extension-link`, `@tiptap/extension-table*`, `@tiptap/extension-placeholder`, `tiptap-markdown` ou equivalente compatível com TipTap v2/v3).
- Implementação do popover/input inline de link e controles contextuais de tabela na barra de ferramentas.
- Ajuste fino da heurística de limpeza de texto do `pypdf` em `importers.py` e cobertura de testes unitários no frontend (Vitest) e backend (pytest).
