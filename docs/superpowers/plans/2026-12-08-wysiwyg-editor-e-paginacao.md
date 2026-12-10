# Editor Visual (WYSIWYG), Quebra de Página e Importação Formatada — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Substituir o editor Markdown bruto por um editor visual WYSIWYG estilo Word/LibreOffice com quebra de página explícita e importação limpa de arquivos externos, mantendo `content_md` como formato de persistência.

**Architecture:** O frontend usa TipTap (ProseMirror) com serialização bidirecional para Markdown (`content_md`), estilizado no tema escuro existente (`book-prose book-prose-dark`). Quebras de página usam `---` como marcador canônico (alinhado ao que o backend já emite ao separar páginas de PDF) e são processadas antes da paginação por tamanho em `paginateMarkdown.ts`. O backend refina a extração de PDF/TXT para remover artefatos de layout e preservar estrutura e separação de páginas.

**Tech Stack:** React 18, TypeScript, TipTap (`@tiptap/react`, `@tiptap/starter-kit`, `tiptap-markdown`, extensões de TaskList, Link, Table, Placeholder), Tailwind CSS, Vitest + Testing Library, Python FastAPI + pypdf + pytest.

**Spec:** [2026-12-08-wysiwyg-editor-e-paginacao-design.md](file:///home/guilherme/Documentos/projetos/library/docs/superpowers/specs/2026-12-08-wysiwyg-editor-e-paginacao-design.md)

## Global Constraints

- Manter `content_md` como string Markdown no contrato da API e no banco de dados (zero alteração de schema).
- Não exibir abas *Editor / Dividido / Prévia* nem sintaxe `.md` exposta ao cliente final no editor.
- Manter 100% de compatibilidade com `BookFlipReader`, `BookPdfView`, busca e livros existentes.
- Preservar sanitização contra XSS (`DOMPurify`) em `renderSafeMarkdown`.

## Review Focus

- `---` dentro de blocos de código cercados (```` ``` ````) nunca deve ser interpretado como quebra de página.
- Quebras de página consecutivas, no início ou no fim do documento não devem criar páginas vazias acidentais no leitor.
- Colagem de conteúdo HTML rico (Word/Google Docs/navegador) no editor não deve injetar estilos inline que quebrem o tema escuro.
- PDFs com `extraction_mode="layout"` cheio de espaços múltiplos para alinhamento de colunas não devem virar linhas com dezenas de espaços no editor visual.
- Livros em modo `demo` continuam exibindo o banner de aviso e bloqueando salvar/excluir abrindo o modal de autenticação.

---

### Task 1: Quebra de página explícita em `paginateMarkdown`

**Files:**
- Modify: `frontend/src/utils/paginateMarkdown.ts:90-213`
- Test: `frontend/src/__tests__/bookReaderAndSanitize.test.tsx`

**Interfaces:**
- Produces: `paginateMarkdown(md: string, charsPerPage?: number): BookPage[]` respeitando `---`, `<!-- pagebreak -->` e `\f` fora de blocos de código como quebras de página explícitas.

- [ ] **Step 1: Escrever testes falhando para quebra de página explícita**

Adicionar ao `describe('renderSafeMarkdown e paginateMarkdown', ...)` em `frontend/src/__tests__/bookReaderAndSanitize.test.tsx`:

```ts
  it('splits pages on explicit page breaks (---, <!-- pagebreak -->, \\f) outside code fences', () => {
    const md = [
      '# Página 1',
      '',
      'Texto curto na primeira página.',
      '',
      '---',
      '',
      '# Página 2',
      '',
      '```md',
      '---',
      '```',
      '',
      '<!-- pagebreak -->',
      '',
      '# Página 3',
      '',
      'Última página.',
    ].join('\n');

    const pages = paginateMarkdown(md, 1100);
    expect(pages).toHaveLength(3);
    expect(pages[0].markdown).toContain('Texto curto na primeira página.');
    expect(pages[0].markdown).not.toContain('Página 2');
    expect(pages[1].markdown).toContain('```md\n---\n```');
    expect(pages[2].markdown).toContain('Última página.');
  });

  it('ignores leading, trailing, and consecutive empty page breaks without creating blank pages', () => {
    const md = '\n---\n\n---\n\nConteúdo único\n\n---\n\n';
    const pages = paginateMarkdown(md, 1100);
    expect(pages).toHaveLength(1);
    expect(pages[0].markdown).toBe('Conteúdo único');
  });
```

- [ ] **Step 2: Rodar o teste para confirmar que falha**

Run: `cd frontend && npm test -- --run src/__tests__/bookReaderAndSanitize.test.tsx`
Expected: FAIL (atualmente `paginateMarkdown` agrupa tudo em 1 página pois ignora `---` como quebra).

- [ ] **Step 3: Implementar `splitByExplicitPageBreaks(md: string): string[]` em `frontend/src/utils/paginateMarkdown.ts`**

Criar helper `splitByExplicitPageBreaks` que percorre as linhas rastreando `inFence` (```` ``` ```` ou `~~~`): quando `!inFence` e a linha `trimmed` for `---`, `<!-- pagebreak -->` ou `\f` (ou conter `\f`), fecha a seção atual. Em `paginateMarkdown`, aplicar `splitByExplicitPageBreaks(trimmed)` filtrando seções vazias e paginar cada seção separadamente pelo algoritmo de `charsPerPage`, concatenando os resultados e renumerando `pageNumber` sequencialmente (`1..N`).

- [ ] **Step 4: Rodar os testes para confirmar que passam**

Run: `cd frontend && npm test -- --run src/__tests__/bookReaderAndSanitize.test.tsx`
Expected: PASS (todos os testes do arquivo passam).

- [ ] **Step 5: Commit**

```bash
git add frontend/src/utils/paginateMarkdown.ts frontend/src/__tests__/bookReaderAndSanitize.test.tsx
git commit -m "feat(reader): respect explicit page breaks in paginateMarkdown"
```

---

### Task 2: Limpeza de formatação e preservação de páginas na importação (`importers.py`)

**Files:**
- Modify: `backend/app/services/importers.py:19-134`
- Test: `backend/tests/test_books_and_import.py`

**Interfaces:**
- Produces: `extract_document_content(filename: str, data: bytes, max_bytes: int) -> tuple[str, str, str]` retornando texto normalizado e com `\n\n---\n\n` para quebras de página em `.pdf` e `\f` em `.txt`.

- [ ] **Step 1: Escrever testes falhando para limpeza de PDF e quebras `\f` em TXT**

Adicionar ao final de `backend/tests/test_books_and_import.py`:

```python
def test_extract_document_content_normalizes_txt_formfeed_and_whitespace():
    from app.services.importers import extract_document_content

    raw = "Primeiro parágrafo.\n\n\n\nSegundo parágrafo.\fPágina dois.\n"
    title, content_md, source_type = extract_document_content(
        "notas.txt", raw.encode("utf-8"), 1024 * 1024
    )
    assert title == "notas"
    assert source_type == "txt"
    assert "\f" not in content_md
    assert "---" in content_md
    assert "Primeiro parágrafo.\n\nSegundo parágrafo." in content_md
    assert "Página dois." in content_md


def test_extract_pdf_text_collapses_layout_spaces_and_keeps_page_breaks():
    from app.services.importers import _clean_extracted_pdf_page

    noisy = "   Capítulo   1   Introdução   \n\n\n   •   Primeiro   item  \n   Texto   com   espaços   largos.   "
    cleaned = _clean_extracted_pdf_page(noisy)
    assert "Capítulo 1 Introdução" in cleaned
    assert "- Primeiro item" in cleaned
    assert "Texto com espaços largos." in cleaned
    assert "\n\n\n" not in cleaned
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `cd backend && .venv/bin/pytest tests/test_books_and_import.py -k "normalizes_txt or collapses_layout" -v`
Expected: FAIL (`ImportError: cannot import name '_clean_extracted_pdf_page'` e `\f` não convertido).

- [ ] **Step 3: Implementar `_clean_extracted_pdf_page(raw_text: str) -> str` e normalização de `.txt` em `backend/app/services/importers.py`**

- Extrair `_clean_extracted_pdf_page(raw_text: str) -> str`:
  - Remover `\x00`, colapsar sequências de 2+ espaços horizontais por linha em 1 espaço (`re.sub(r"[ \t]{2,}", " ", line).strip()`), converter marcadores `• `, `◦ `, `▪ `, `– ` no início da linha para `- `, e colapsar 3+ quebras de linha consecutivas em `\n\n`.
- Em `extract_document_content` para `.txt`:
  - Dividir por `\f`, limpar cada seção (colapsando `\n{3,}` em `\n\n` e removendo espaços finais de linha), ignorar seções vazias e juntar com `\n\n---\n\n`.

- [ ] **Step 4: Rodar os testes do backend**

Run: `cd backend && .venv/bin/pytest tests/test_books_and_import.py -v`
Expected: PASS (todos os testes de importação passam).

- [ ] **Step 5: Commit**

```bash
git add backend/app/services/importers.py backend/tests/test_books_and_import.py
git commit -m "feat(import): normalize extracted PDF/TXT formatting and page breaks"
```

---

### Task 3: Instalar TipTap, extensão de Quebra de Página e ponte Markdown

**Files:**
- Modify: `frontend/package.json`
- Create: `frontend/src/components/editor/PageBreakExtension.ts`
- Create: `frontend/src/components/editor/markdownBridge.ts`
- Test: `frontend/src/__tests__/markdownBridge.test.ts`

**Interfaces:**
- Produces:
  - `PageBreakExtension` (nó TipTap `pageBreak` com comando `setPageBreak()`, atalho `Mod-Enter`, renderização visual `"Quebra de página"`, serialização para `---` em Markdown e parse de `<hr>` / `---`).
  - `createEditorExtensions(placeholder?: string)` retornando o array configurado de extensões TipTap (incluindo `StarterKit`, `TaskList`, `TaskItem`, `Link`, `Table`, `TableRow`, `TableCell`, `TableHeader`, `Placeholder`, `PageBreakExtension`, `Markdown`).
  - `getEditorMarkdown(editor: Editor): string` extraindo o Markdown limpo do editor.

- [ ] **Step 1: Instalar dependências TipTap no frontend**

Run: `cd frontend && npm install @tiptap/react @tiptap/pm @tiptap/starter-kit @tiptap/extension-task-list @tiptap/extension-task-item @tiptap/extension-link @tiptap/extension-table @tiptap/extension-table-row @tiptap/extension-table-cell @tiptap/extension-table-header @tiptap/extension-placeholder tiptap-markdown`

- [ ] **Step 2: Escrever teste falhando para round-trip Markdown <-> TipTap (incluindo quebra de página, checklist e tabela)**

Criar `frontend/src/__tests__/markdownBridge.test.ts`:

```ts
import { Editor } from '@tiptap/core';
import { describe, expect, it } from 'vitest';
import { createEditorExtensions, getEditorMarkdown } from '../components/editor/markdownBridge';

describe('markdownBridge', () => {
  it('round-trips headings, formatting, task lists, tables, and page breaks', () => {
    const initialMd = [
      '# Capítulo 1',
      '',
      'Texto com **negrito** e *itálico*.',
      '',
      '- [ ] Tarefa pendente',
      '- [x] Tarefa concluída',
      '',
      '---',
      '',
      '## Página 2',
      '',
      '| Col A | Col B |',
      '| --- | --- |',
      '| 1 | 2 |',
    ].join('\n');

    const editor = new Editor({
      extensions: createEditorExtensions(),
      content: initialMd,
    });

    const output = getEditorMarkdown(editor);
    expect(output).toContain('# Capítulo 1');
    expect(output).toContain('**negrito**');
    expect(output).toContain('*itálico*');
    expect(output).toContain('- [ ] Tarefa pendente');
    expect(output).toContain('- [x] Tarefa concluída');
    expect(output).toContain('---');
    expect(output).toContain('## Página 2');
    expect(output).toContain('| Col A | Col B |');

    editor.destroy();
  });

  it('inserts page break via setPageBreak command and serializes as ---', () => {
    const editor = new Editor({
      extensions: createEditorExtensions(),
      content: 'Primeiro bloco',
    });

    editor.commands.focus('end');
    editor.commands.setPageBreak();
    editor.commands.insertContent('Segundo bloco');

    const output = getEditorMarkdown(editor);
    expect(output).toContain('Primeiro bloco');
    expect(output).toContain('---');
    expect(output).toContain('Segundo bloco');

    editor.destroy();
  });
});
```

- [ ] **Step 3: Rodar o teste para confirmar que falha**

Run: `cd frontend && npm test -- --run src/__tests__/markdownBridge.test.ts`
Expected: FAIL (`Cannot find module '../components/editor/markdownBridge'`).

- [ ] **Step 4: Criar `PageBreakExtension.ts` e `markdownBridge.ts`**

- Em `frontend/src/components/editor/PageBreakExtension.ts`:
  - Definir `Node.create({ name: 'pageBreak', group: 'block', atom: true, ... })` (ou estendendo `HorizontalRule` para interceptar `<hr>` do parser Markdown e renderizar como divisor visual `"Quebra de página"` com `data-type="page-break"`), adicionando `addCommands()` (`setPageBreak`) e `addKeyboardShortcuts()` (`'Mod-Enter': () => this.editor.commands.setPageBreak()`), e `addStorage()` com `markdown: { serialize(state, node) { state.write('---'); state.closeBlock(node); }, parse: { ... } }`.
- Em `frontend/src/components/editor/markdownBridge.ts`:
  - Configurar `StarterKit.configure({ horizontalRule: false })` (para não conflitar com `PageBreakExtension` que assume `hr`/`---`), `TaskList`, `TaskItem.configure({ nested: true })`, `Link.configure({ openOnClick: false })`, `Table.configure({ resizable: false })`, `TableRow`, `TableHeader`, `TableCell`, `Placeholder`, `PageBreakExtension`, e `Markdown.configure({ html: false, tightLists: true, breaks: true, transformPastedText: true, transformCopiedText: true })`.
  - Exportar `createEditorExtensions(placeholder?: string)` e `getEditorMarkdown(editor: Editor): string` (lendo `(editor.storage as { markdown: { getMarkdown: () => string } }).markdown.getMarkdown()`).

- [ ] **Step 5: Rodar os testes para confirmar que passam**

Run: `cd frontend && npm test -- --run src/__tests__/markdownBridge.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add frontend/package.json frontend/package-lock.json frontend/src/components/editor/PageBreakExtension.ts frontend/src/components/editor/markdownBridge.ts frontend/src/__tests__/markdownBridge.test.ts
git commit -m "feat(editor): add TipTap markdown bridge and PageBreak extension"
```

---

### Task 4: Barra de ferramentas Word/LibreOffice e `BookInlineEditor` WYSIWYG

**Files:**
- Create: `frontend/src/components/editor/EditorToolbar.tsx`
- Modify: `frontend/src/components/BookInlineEditor.tsx`
- Modify: `frontend/src/index.css`
- Test: `frontend/src/__tests__/bookInlineEditor.test.tsx`

**Interfaces:**
- Consumes: `createEditorExtensions`, `getEditorMarkdown` de `./editor/markdownBridge`.
- Produces: `BookInlineEditor` mantendo `BookInlineEditorProps` (`book: BookDetailDTO`, `onSaved: (updated: BookDetailDTO) => void`, `onDeleted: () => void`) com editor visual TipTap, barra estilo Word/LibreOffice e sem abas `Editor / Dividido / Prévia`.

- [ ] **Step 1: Escrever testes falhando para `BookInlineEditor` WYSIWYG**

Criar `frontend/src/__tests__/bookInlineEditor.test.tsx`:

```tsx
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '../api/client';
import { BookInlineEditor } from '../components/BookInlineEditor';
import { useLibraryStore } from '../store/useLibraryStore';
import type { BookDetailDTO } from '../types/api';

const sampleBook: BookDetailDTO = {
  id: 'book-1',
  library_id: 'lib-1',
  shelf_id: 'shelf-1',
  position_on_shelf: 0,
  title: 'Livro Teste',
  spine_color: '#6b2d26',
  spine_style: 'classic',
  source_type: 'md',
  visibility: 'private',
  embedding_status: 'ready',
  created_at: '2026-12-08T00:00:00Z',
  updated_at: '2026-12-08T00:00:00Z',
  content_md: '# Capítulo Inicial\n\nParágrafo com **destaque**.',
};

describe('BookInlineEditor (WYSIWYG)', () => {
  beforeEach(() => {
    useLibraryStore.setState({
      mode: 'authenticated',
      library: {
        id: 'lib-1',
        user_id: 'user-1',
        name: 'Biblioteca',
        room_theme: 'nogueira_classica',
        lighting_preset: 'warm',
        visibility: 'private',
        room_items: [],
        shelves: [
          {
            id: 'shelf-1',
            room_item_id: 'item-1',
            name: 'Estante 1',
            position_index: 0,
            capacity: 18,
            book_count: 1,
          },
        ],
        books: [sampleBook],
      },
    });
  });

  it('renders rich-text editor without Markdown textarea or split/preview tabs', () => {
    render(<BookInlineEditor book={sampleBook} onSaved={vi.fn()} onDeleted={vi.fn()} />);

    expect(screen.queryByLabelText('Conteúdo Markdown')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Dividido' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Prévia' })).not.toBeInTheDocument();

    expect(screen.getByRole('button', { name: /Negrito/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Quebra de página/i })).toBeInTheDocument();
    expect(screen.getByText('Capítulo Inicial')).toBeInTheDocument();
  });

  it('inserts a visual page break and saves serialized Markdown', async () => {
    const updateSpy = vi.spyOn(apiClient, 'updateBook').mockResolvedValue(sampleBook);
    vi.spyOn(apiClient, 'getMyLibrary').mockResolvedValue(useLibraryStore.getState().library!);

    render(<BookInlineEditor book={sampleBook} onSaved={vi.fn()} onDeleted={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: /Quebra de página/i }));
    fireEvent.click(screen.getByRole('button', { name: /Salvar alterações/i }));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(
        'book-1',
        expect.objectContaining({
          content_md: expect.stringContaining('---'),
        }),
      );
    });
  });
});
```

- [ ] **Step 2: Rodar o teste para confirmar que falha**

Run: `cd frontend && npm test -- --run src/__tests__/bookInlineEditor.test.tsx`
Expected: FAIL (ainda renderiza `<textarea aria-label="Conteúdo Markdown">` e botões `Dividido`/`Prévia`).

- [ ] **Step 3: Implementar `EditorToolbar.tsx`, estilos em `index.css` e atualizar `BookInlineEditor.tsx`**

- Criar `frontend/src/components/editor/EditorToolbar.tsx`:
  - Botões com `aria-label` e `title` claros em português e estado ativo destacado (`bg-amber-500/20 text-amber-300`):
    - Desfazer (`Undo2`), Refazer (`Redo2`)
    - Seletor de estilo (`<select aria-label="Estilo do texto">` com `Texto normal`, `Título 1`, `Título 2`, `Título 3`)
    - Negrito (`Bold`), Itálico (`Italic`), Tachado (`Strikethrough`)
    - Lista (`List`), Lista numerada (`ListOrdered`), Checklist (`CheckSquare`)
    - Citação (`Quote`), Bloco de código (`Code`)
    - Link (`Link2` abrindo popover/input inline com URL + Aplicar/Remover)
    - Tabela (`Table` para inserir 3x3; quando `editor.isActive('table')`, mostrar ações rápidas: `+ Linha`, `+ Coluna`, `Excluir tabela`)
    - Quebra de página (`SeparatorHorizontal` / `FilePlus2` com label visível `"Quebra de página"` em telas `sm:` e `aria-label="Quebra de página"`)
- Atualizar `frontend/src/index.css`:
  - Adicionar estilos para `.ProseMirror` dentro de `.book-prose-dark` (foco sem outline feio, placeholder `p.is-editor-empty:first-child::before`, task lists `ul[data-type="taskList"]`, tabelas `.book-prose table/th/td`, e divisor `[data-type="page-break"]` com linha tracejada e rótulo `"Quebra de página"`).
- Atualizar `frontend/src/components/BookInlineEditor.tsx`:
  - Usar `useEditor` com `createEditorExtensions('Comece a escrever seu livro aqui...')`, sincronizando `book.id`/`book.content_md` se `book.id` mudar, mantendo `contentMd` atualizado via `getEditorMarkdown(editor)` no `onUpdate` e ao salvar.
  - Remover `textareaRef`, `insertMarkdown`, `paneMode` (`edit`/`split`/`preview`), e renderizar `<EditorToolbar editor={editor} />` + `<EditorContent editor={editor} />`.

- [ ] **Step 4: Rodar os testes de `BookInlineEditor` e `BookOverlay`**

Run: `cd frontend && npm test -- --run src/__tests__/bookInlineEditor.test.tsx src/__tests__/bookReaderAndSanitize.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/components/editor/EditorToolbar.tsx frontend/src/components/BookInlineEditor.tsx frontend/src/index.css frontend/src/__tests__/bookInlineEditor.test.tsx
git commit -m "feat(editor): replace Markdown textarea with Word-like WYSIWYG editor"
```

---

### Task 5: Ajustar modal "Novo Livro" em `App.tsx` e verificação completa

**Files:**
- Modify: `frontend/src/App.tsx:472-483`

- [ ] **Step 1: Atualizar rótulo e placeholder em `frontend/src/App.tsx`**

Alterar `"Conteúdo inicial (Markdown)"` para `"Conteúdo inicial (opcional)"` e `placeholder="# Capítulo 1..."` para `placeholder="Escreva uma introdução ou deixe em branco para editar depois..."`.

- [ ] **Step 2: Rodar todos os testes e build do frontend**

Run: `cd frontend && npm test -- --run && npm run build`
Expected: PASS (todos os testes Vitest passam e `tsc --noEmit && vite build` conclui com código 0).

- [ ] **Step 3: Rodar todos os testes do backend**

Run: `cd backend && .venv/bin/pytest -v`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add frontend/src/App.tsx
git commit -m "chore(ui): remove Markdown jargon from new book modal"
```
