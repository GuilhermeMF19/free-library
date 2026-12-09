import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '../api/client';
import { BookOverlay } from '../components/BookOverlay';
import { ImportBookModal } from '../components/ImportBookModal';
import { useLibraryStore } from '../store/useLibraryStore';
import type { BookDetailDTO, LibraryPayload } from '../types/api';
import {
  extractToc,
  findPageIndexForSnippet,
  paginateMarkdown,
  renderSafeMarkdown,
} from '../utils/paginateMarkdown';

const sampleBook: BookDetailDTO = {
  id: 'book-1',
  library_id: 'lib-1',
  shelf_id: 'shelf-1',
  position_on_shelf: 0,
  title: 'Arquitetura Limpa na Prática',
  spine_color: '#6b2d26',
  spine_style: 'classic',
  source_type: 'md',
  visibility: 'private',
  embedding_status: 'ready',
  created_at: '2026-12-08T00:00:00Z',
  updated_at: '2026-12-08T00:00:00Z',
  content_md: [
    '# Capítulo 1: Fundamentos',
    '',
    'A separação de responsabilidades permite evoluir sistemas complexos com segurança.',
    '',
    '## Subseção A',
    '',
    Array.from({ length: 12 }, (_, i) => `Parágrafo introdutório número ${i + 1} sobre design modular e acoplamento baixo.`).join(' '),
    '',
    '# Capítulo 2: Inversão de Dependência',
    '',
    'Neste capítulo exploramos como a inversão de dependência protege as regras de negócio contra detalhes de infraestrutura.',
    '',
    '```ts',
    'interface Repository {',
    '  save(entity: unknown): Promise<void>;',
    '}',
    '```',
    '',
    '# Capítulo 3: Conclusão',
    '',
    'A busca híbrida com embeddings ajuda a localizar trechos exatos em grandes acervos.',
  ].join('\n'),
};

const sampleLibrary: LibraryPayload = {
  id: 'lib-1',
  user_id: 'user-1',
  name: 'Minha Biblioteca',
  room_theme: 'nogueira_classica',
  lighting_preset: 'warm',
  visibility: 'private',
  room_items: [],
  shelves: [
    {
      id: 'shelf-1',
      room_item_id: 'item-1',
      name: 'Estante Principal',
      position_index: 0,
      capacity: 18,
      book_count: 1,
    },
  ],
  books: [sampleBook],
};

describe('renderSafeMarkdown e paginateMarkdown', () => {
  it('strips <script>, onerror=, and javascript: URLs via DOMPurify while keeping safe HTML', () => {
    const dirtyMd = [
      '# Título Seguro',
      '',
      'Texto com **negrito**.',
      '',
      '<script>alert("xss")</script>',
      '<img src="x" onerror="alert(1)" />',
      '',
      '[Clique aqui](javascript:alert(2))',
      '<a href="javascript:alert(3)">Link perigoso</a>',
    ].join('\n');

    const safeHtml = renderSafeMarkdown(dirtyMd);

    expect(safeHtml).toContain('Título Seguro');
    expect(safeHtml).toContain('<strong>negrito</strong>');
    expect(safeHtml).not.toContain('<script');
    expect(safeHtml).not.toContain('alert("xss")');
    expect(safeHtml).not.toContain('onerror');
    expect(safeHtml).not.toContain('javascript:');
  });

  it('paginates long Markdown into multiple pages, extracts TOC, and finds snippet page', () => {
    const pages = paginateMarkdown(sampleBook.content_md, 350);
    expect(pages.length).toBeGreaterThan(2);

    const toc = extractToc(pages);
    expect(toc.some((entry) => entry.text.includes('Capítulo 1: Fundamentos'))).toBe(true);
    expect(toc.some((entry) => entry.text.includes('Capítulo 2: Inversão de Dependência'))).toBe(true);

    // Search snippet with <mark> tags and slightly different accent/whitespace
    const snippet = '...como a <mark>inversao</mark> de <mark>dependência</mark> protege as regras...';
    const matchedIndex = findPageIndexForSnippet(pages, snippet);

    expect(matchedIndex).toBeGreaterThan(0);
    expect(pages[matchedIndex].markdown).toContain('inversão de dependência');
  });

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

  it('splits pages on \\f form feeds outside ~~~ fences and numbers pages sequentially', () => {
    const md = [
      'Seção A',
      '\f',
      '~~~text',
      '\f',
      '---',
      '~~~',
      'Seção B\fSeção C',
    ].join('\n');

    const pages = paginateMarkdown(md, 1100);
    expect(pages.map((p) => p.pageNumber)).toEqual([1, 2, 3]);
    expect(pages[0].markdown).toBe('Seção A');
    expect(pages[1].markdown).toContain('~~~text\n\f\n---\n~~~');
    expect(pages[1].markdown).toContain('Seção B');
    expect(pages[2].markdown).toBe('Seção C');
  });
});

describe('BookOverlay, BookFlipReader e ImportBookModal', () => {
  beforeEach(() => {
    useLibraryStore.setState({
      mode: 'authenticated',
      user: null,
      library: sampleLibrary,
      catalog: null,
      activeBook: sampleBook,
      targetPageSnippet: null,
      cameraFocus: 'overview',
      planLimitModal: null,
      authModalOpen: false,
      loading: false,
      error: null,
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('switches between Ler, Editar, and Documento (PDF) without unmounting BookOverlay', () => {
    render(<BookOverlay />);

    const overlay = screen.getByTestId('book-overlay');
    expect(overlay).toBeInTheDocument();

    // Starts in Ler mode
    expect(screen.getByRole('tab', { name: /Ler/i })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText(/Página 1 de/i)).toBeInTheDocument();

    // Switch to Editar without unmounting overlay
    fireEvent.click(screen.getByRole('tab', { name: /Editar/i }));
    expect(screen.getByTestId('book-overlay')).toBe(overlay);
    expect(screen.getByRole('tab', { name: /Editar/i })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('button', { name: /Salvar alterações/i })).toBeInTheDocument();

    // Switch to Documento (PDF) without unmounting overlay
    fireEvent.click(screen.getByRole('tab', { name: /Documento \(PDF\)/i }));
    expect(screen.getByTestId('book-overlay')).toBe(overlay);
    expect(screen.getByRole('tab', { name: /Documento \(PDF\)/i })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('button', { name: /Imprimir \/ Salvar PDF/i })).toBeInTheDocument();

    // Ensure print layout classes prevent multi-page clipping
    const overlayPanel = overlay.firstElementChild as HTMLElement;
    expect(overlayPanel).toHaveClass('print:block', 'print:h-auto', 'print:overflow-visible');

    const pdfWrapper = overlay.querySelector('.pdf-print-root')?.parentElement as HTMLElement;
    expect(pdfWrapper).toHaveClass('print:block', 'print:h-auto', 'print:overflow-visible');
  });

  it('rejects files larger than 10 MB in ImportBookModal without calling API', async () => {
    const importSpy = vi.spyOn(apiClient, 'importBook');
    const onClose = vi.fn();

    render(<ImportBookModal open={true} onClose={onClose} />);

    const fileInput = screen.getByLabelText(/Arquivo/i) as HTMLInputElement;
    const oversizedFile = new File(['x'], 'grande.pdf', { type: 'application/pdf' });
    Object.defineProperty(oversizedFile, 'size', { value: 10_485_761 });

    fireEvent.change(fileInput, { target: { files: [oversizedFile] } });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/10 MB/i);
    expect(importSpy).not.toHaveBeenCalled();
  });

  it('uploads valid .md file through ImportBookModal and opens imported book', async () => {
    const importedBook: BookDetailDTO = {
      ...sampleBook,
      id: 'book-imported',
      title: 'Notas Importadas',
    };
    const importSpy = vi.spyOn(apiClient, 'importBook').mockResolvedValue(importedBook);
    const libSpy = vi.spyOn(apiClient, 'getMyLibrary').mockResolvedValue({
      ...sampleLibrary,
      books: [...sampleLibrary.books, importedBook],
    });
    const onClose = vi.fn();

    render(<ImportBookModal open={true} onClose={onClose} />);

    const fileInput = screen.getByLabelText(/Arquivo/i) as HTMLInputElement;
    const validFile = new File(['# Notas Importadas\n\nConteúdo.'], 'notas.md', {
      type: 'text/markdown',
    });

    fireEvent.change(fileInput, { target: { files: [validFile] } });
    fireEvent.click(screen.getByRole('button', { name: /Importar Livro/i }));

    await waitFor(() => {
      expect(importSpy).toHaveBeenCalledTimes(1);
      expect(libSpy).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(1);
    });
    expect(useLibraryStore.getState().activeBook?.id).toBe('book-imported');
  });
});
