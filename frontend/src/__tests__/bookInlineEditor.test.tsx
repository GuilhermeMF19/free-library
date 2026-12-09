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
    if (!Range.prototype.getClientRects) {
      Range.prototype.getClientRects = () =>
        ({ length: 0, item: () => null, [Symbol.iterator]: function* () {} }) as unknown as DOMRectList;
    }
    if (!Range.prototype.getBoundingClientRect) {
      Range.prototype.getBoundingClientRect = () =>
        ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    }
    if (!HTMLElement.prototype.getClientRects) {
      HTMLElement.prototype.getClientRects = () =>
        ({ length: 0, item: () => null, [Symbol.iterator]: function* () {} }) as unknown as DOMRectList;
    }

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

  it('updates toolbar state on formatting, table, and selection changes', async () => {
    render(<BookInlineEditor book={sampleBook} onSaved={vi.fn()} onDeleted={vi.fn()} />);

    const styleSelect = screen.getByLabelText('Estilo do texto') as HTMLSelectElement;
    // Initial cursor is inside "# Capítulo Inicial" (h1)
    expect(styleSelect.value).toBe('h1');

    // Selecting h1 again keeps it h1 (setHeading, not toggleHeading)
    fireEvent.change(styleSelect, { target: { value: 'h1' } });
    expect(styleSelect.value).toBe('h1');

    // Changing to h2 and then paragraph updates select value
    fireEvent.change(styleSelect, { target: { value: 'h2' } });
    expect(styleSelect.value).toBe('h2');
    fireEvent.change(styleSelect, { target: { value: 'paragraph' } });
    expect(styleSelect.value).toBe('paragraph');

    // Toggling bold updates active class via useEditorState
    const boldBtn = screen.getByRole('button', { name: /Negrito/i });
    expect(boldBtn.className).not.toContain('bg-amber-500/20');
    fireEvent.click(boldBtn);
    await waitFor(() => {
      expect(boldBtn.className).toContain('bg-amber-500/20');
    });

    // Inserting and deleting a table toggles contextual table controls
    expect(screen.queryByRole('button', { name: '+ Linha' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Tabela/i }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '+ Linha' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '+ Coluna' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Excluir tabela' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Excluir tabela' }));
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: '+ Linha' })).not.toBeInTheDocument();
    });
  });

  it('handles Escape inside the Link popover without propagating to window close handlers', async () => {
    const windowEscapeListener = vi.fn();
    const guardListener = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.key === 'Escape') {
        windowEscapeListener();
      }
    };
    window.addEventListener('keydown', guardListener);

    try {
      render(<BookInlineEditor book={sampleBook} onSaved={vi.fn()} onDeleted={vi.fn()} />);

      const linkBtn = screen.getByRole('button', { name: /^Link$/i });
      expect(linkBtn).toHaveAttribute('aria-expanded', 'false');
      expect(linkBtn).toHaveAttribute('aria-pressed', 'false');

      fireEvent.click(linkBtn);
      expect(linkBtn).toHaveAttribute('aria-expanded', 'true');

      const urlInput = screen.getByLabelText('URL do link');
      const notCanceled = fireEvent.keyDown(urlInput, { key: 'Escape' });

      expect(notCanceled).toBe(false); // defaultPrevented === true
      expect(screen.queryByLabelText('URL do link')).not.toBeInTheDocument();
      expect(linkBtn).toHaveAttribute('aria-expanded', 'false');
      expect(windowEscapeListener).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener('keydown', guardListener);
    }
  });
});
