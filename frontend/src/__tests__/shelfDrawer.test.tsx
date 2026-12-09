import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ShelfDrawer } from '../components/ShelfDrawer';
import { useLibraryStore } from '../store/useLibraryStore';
import type { LibraryPayload } from '../types/api';

const libraryWithTwoShelves: LibraryPayload = {
  id: 'lib-1',
  user_id: 'user-1',
  name: 'Biblioteca Teste',
  room_theme: 'nogueira_classica',
  lighting_preset: 'warm',
  visibility: 'private',
  room_items: [
    {
      id: 'item-1',
      slot_key: 'bookcase_left',
      item_type: 'bookcase',
      style_variant: 'classic',
      finish_variant: 'walnut',
    },
  ],
  shelves: [
    {
      id: 'shelf-1',
      room_item_id: 'item-1',
      name: 'Prateleira Superior',
      position_index: 0,
      capacity: 18,
      book_count: 1,
    },
    {
      id: 'shelf-2',
      room_item_id: 'item-1',
      name: 'Prateleira Inferior',
      position_index: 1,
      capacity: 18,
      book_count: 1,
    },
  ],
  books: [
    {
      id: 'book-1',
      shelf_id: 'shelf-1',
      position_on_shelf: 0,
      title: 'Livro da Prateleira 1',
      spine_color: '#6e2c26',
      spine_style: 'classic',
      source_type: 'manual',
      visibility: 'private',
      embedding_status: 'ready',
      created_at: '2026-12-08T00:00:00Z',
      updated_at: '2026-12-08T00:00:00Z',
    },
    {
      id: 'book-2',
      shelf_id: 'shelf-2',
      position_on_shelf: 0,
      title: 'Livro da Prateleira 2',
      spine_color: '#264653',
      spine_style: 'minimal',
      source_type: 'manual',
      visibility: 'private',
      embedding_status: 'ready',
      created_at: '2026-12-08T00:00:00Z',
      updated_at: '2026-12-08T00:00:00Z',
    },
  ],
};

describe('ShelfDrawer', () => {
  beforeEach(() => {
    useLibraryStore.setState({
      mode: 'demo',
      user: null,
      library: libraryWithTwoShelves,
      catalog: null,
      activeBook: null,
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

  it('allows switching to another shelf and collapsing shelves even when initialShelfId is provided', () => {
    render(
      <ShelfDrawer
        open={true}
        initialShelfId="shelf-2"
        onClose={vi.fn()}
      />,
    );

    // Initializes to initialShelfId on open
    expect(screen.getByText('Livro da Prateleira 2')).toBeInTheDocument();
    expect(screen.queryByText('Livro da Prateleira 1')).not.toBeInTheDocument();

    // Clicking another shelf switches expansion and does not revert to shelf-2
    fireEvent.click(screen.getByRole('button', { name: /^Prateleira Superior/i }));
    expect(screen.getByText('Livro da Prateleira 1')).toBeInTheDocument();
    expect(screen.queryByText('Livro da Prateleira 2')).not.toBeInTheDocument();

    // Clicking the expanded shelf collapses it without reverting
    fireEvent.click(screen.getByRole('button', { name: /^Prateleira Superior/i }));
    expect(screen.queryByText('Livro da Prateleira 1')).not.toBeInTheDocument();
    expect(screen.queryByText('Livro da Prateleira 2')).not.toBeInTheDocument();
  });

  it('allows collapsing the first shelf when initialShelfId is not provided and re-initializes when reopened', () => {
    const { rerender } = render(
      <ShelfDrawer
        open={true}
        initialShelfId={null}
        onClose={vi.fn()}
      />,
    );

    // Defaults to first shelf on open
    expect(screen.getByText('Livro da Prateleira 1')).toBeInTheDocument();

    // Collapsing first shelf stays collapsed
    fireEvent.click(screen.getByRole('button', { name: /^Prateleira Superior/i }));
    expect(screen.queryByText('Livro da Prateleira 1')).not.toBeInTheDocument();

    // Closing and reopening with initialShelfId initializes to the requested shelf
    rerender(
      <ShelfDrawer
        open={false}
        initialShelfId={null}
        onClose={vi.fn()}
      />,
    );
    rerender(
      <ShelfDrawer
        open={true}
        initialShelfId="shelf-2"
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByText('Livro da Prateleira 2')).toBeInTheDocument();
  });
});
