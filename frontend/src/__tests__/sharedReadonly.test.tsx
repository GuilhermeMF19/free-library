import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { ShareModal } from '../components/ShareModal';
import { apiClient } from '../api/client';
import { useLibraryStore } from '../store/useLibraryStore';
import type { BookDetailDTO, CatalogPayload, LibraryPayload } from '../types/api';

vi.mock('../scene/LibraryCanvas', () => ({
  LibraryCanvas: () => <div data-testid="mock-library-canvas" />,
}));

const mockCatalog: CatalogPayload = {
  themes: {
    nogueira_classica: {
      key: 'nogueira_classica',
      name: 'Nogueira Clássica',
      description: 'Clássica',
      plan_tier: 'free',
      default_lighting: 'warm_lamp',
      palette: {
        wall: '#2b241d',
        floor: '#3a2c20',
        trim: '#8f6b43',
        accent: '#d6a45b',
      },
    },
  },
  lighting_presets: {
    warm_lamp: {
      key: 'warm_lamp',
      name: 'Luz Quente',
    },
  },
  slots: {},
  items: {},
};

const mockSharedLibrary: LibraryPayload = {
  id: 'lib-shared-1',
  user_id: 'user-owner-1',
  name: 'Biblioteca Compartilhada de Filosofia',
  room_theme: 'nogueira_classica',
  lighting_preset: 'warm_lamp',
  visibility: 'public',
  public_slug: 'minha-estante',
  share_token: null,
  room_items: [
    {
      id: 'ri-1',
      slot_key: 'wall_left_1',
      item_type: 'bookcase',
      style_variant: 'classic_walnut',
      finish_variant: 'walnut',
    },
  ],
  shelves: [
    {
      id: 'shelf-1',
      room_item_id: 'ri-1',
      name: 'Estoicismo',
      position_index: 0,
      capacity: 12,
      book_count: 1,
    },
  ],
  books: [
    {
      id: 'book-shared-1',
      shelf_id: 'shelf-1',
      position_on_shelf: 0,
      title: 'Meditações de Marco Aurélio',
      spine_color: '#6b2d26',
      spine_style: 'classic',
      source_type: 'manual',
      visibility: 'public',
      embedding_status: 'ready',
      created_at: '2026-12-09T00:00:00Z',
      updated_at: '2026-12-09T00:00:00Z',
    },
  ],
};

const mockSharedBookDetail: BookDetailDTO = {
  ...mockSharedLibrary.books[0],
  library_id: mockSharedLibrary.id,
  content_md: '# Meditações\n\nO que impede a ação favorece a ação.',
};

describe('shared_readonly mode and ShareModal', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useLibraryStore.setState({
      mode: 'demo',
      user: null,
      library: null,
      catalog: null,
      activeBook: null,
      highlightedBook: null,
      targetPageSnippet: null,
      planLimitModal: null,
      authModalOpen: false,
      loading: false,
      error: null,
    });
  });

  it('loads /b/:slug in shared_readonly mode and hides all write controls', async () => {
    vi.spyOn(apiClient, 'getCatalog').mockResolvedValue(mockCatalog);
    const slugSpy = vi
      .spyOn(apiClient, 'getSharedLibraryBySlug')
      .mockResolvedValue(mockSharedLibrary);
    vi.spyOn(apiClient, 'getSharedBookBySlug').mockResolvedValue(mockSharedBookDetail);

    render(
      <MemoryRouter initialEntries={['/b/minha-estante']}>
        <App />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(slugSpy).toHaveBeenCalledWith('minha-estante');
    });
    expect(useLibraryStore.getState().mode).toBe('shared_readonly');
    expect(screen.queryByRole('button', { name: /Novo Livro/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Importar/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Personalizar/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Compartilhar/i })).not.toBeInTheDocument();

    await useLibraryStore.getState().openBook('book-shared-1');
    const overlay = await screen.findByTestId('book-overlay');
    expect(overlay).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /Editar/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Editar/i })).not.toBeInTheDocument();
  });

  it('loads /s/:token in shared_readonly mode via getSharedLibraryByToken', async () => {
    vi.spyOn(apiClient, 'getCatalog').mockResolvedValue(mockCatalog);
    const tokenSpy = vi
      .spyOn(apiClient, 'getSharedLibraryByToken')
      .mockResolvedValue({ ...mockSharedLibrary, visibility: 'unlisted' });

    render(
      <MemoryRouter initialEntries={['/s/tok123']}>
        <App />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(tokenSpy).toHaveBeenCalledWith('tok123');
    });
    expect(useLibraryStore.getState().mode).toBe('shared_readonly');
    expect(screen.queryByRole('button', { name: /Novo Livro/i })).not.toBeInTheDocument();
  });

  it('ShareModal updates visibility via store and renders copyable link', async () => {
    const updateSpy = vi
      .spyOn(apiClient, 'updateLibraryVisibility')
      .mockResolvedValue({
        ...mockSharedLibrary,
        visibility: 'unlisted',
        share_token: 'tok-generated-99',
      });

    useLibraryStore.setState({
      mode: 'authenticated',
      library: { ...mockSharedLibrary, visibility: 'private', public_slug: null, share_token: null },
    });

    render(<ShareModal open={true} onClose={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: /Apenas com link/i }));
    fireEvent.click(screen.getByRole('button', { name: /Salvar compartilhamento/i }));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith({
        visibility: 'unlisted',
        public_slug: undefined,
        regenerate_share_token: false,
      });
    });

    expect(screen.getByDisplayValue(/\/s\/tok-generated-99/)).toBeInTheDocument();
  });
});
