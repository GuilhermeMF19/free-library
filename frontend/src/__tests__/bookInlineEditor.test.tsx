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
