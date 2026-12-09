import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { apiClient } from '../api/client';
import { useLibraryStore } from '../store/useLibraryStore';
import type {
  BookDetailDTO,
  CatalogPayload,
  LibraryPayload,
  SearchResponseDTO,
  UserProfile,
} from '../types/api';

const mockCatalog: CatalogPayload = {
  themes: {
    nogueira_classica: {
      key: 'nogueira_classica',
      name: 'Nogueira Clássica',
      description: 'Madeira nogueira quente.',
      plan_tier: 'free',
      default_lighting: 'warm',
      palette: {
        wall: '#efe7da',
        floor: '#6d4c37',
        trim: '#3d281c',
        accent: '#b8944f',
      },
    },
  },
  slots: {},
  items: {},
  lighting_presets: {
    warm: { key: 'warm', name: 'Luz Quente' },
  },
};

const demoBook: BookDetailDTO = {
  id: 'book-arch',
  library_id: 'lib-demo',
  shelf_id: 'shelf-1',
  position_on_shelf: 0,
  title: 'Arquitetura de Sistemas',
  spine_color: '#6b2d26',
  spine_style: 'classic',
  source_type: 'md',
  visibility: 'public',
  embedding_status: 'ready',
  created_at: '2026-12-08T00:00:00Z',
  updated_at: '2026-12-08T00:00:00Z',
  content_md: [
    '# Capítulo 1: Introdução',
    '',
    Array.from(
      { length: 9 },
      (_, idx) =>
        `Parágrafo introdutório ${idx + 1} sobre fundamentos gerais de engenharia de software e organização de módulos.`,
    ).join(' '),
    '',
    '# Capítulo 2: Busca Híbrida',
    '',
    'A combinação de PostgreSQL FTS com pgvector via Reciprocal Rank Fusion permite recuperar trechos relevantes com alta precisão.',
  ].join('\n'),
};

const demoLibrary: LibraryPayload = {
  id: 'lib-demo',
  user_id: 'user-demo',
  name: 'Biblioteca Digital Demo',
  room_theme: 'nogueira_classica',
  lighting_preset: 'warm',
  visibility: 'public',
  room_items: [
    {
      id: 'item-1',
      slot_key: 'wall_left_1',
      item_type: 'bookcase',
      style_variant: 'classic',
      finish_variant: 'walnut',
    },
  ],
  shelves: [
    {
      id: 'shelf-1',
      room_item_id: 'item-1',
      name: 'Estante de Engenharia',
      position_index: 0,
      capacity: 18,
      book_count: 1,
    },
  ],
  books: [demoBook],
};

const authUser: UserProfile = {
  id: 'user-1',
  email: 'leitor@biblioteca.local',
  name: 'Leitor Teste',
  plan_tier: 'free',
  created_at: '2026-12-08T00:00:00Z',
  limits: {
    max_books: 30,
    max_bookcases: 1,
    max_shelves: 4,
    max_furniture_items: 1,
    max_themes: 1,
    allowed_themes: ['nogueira_classica'],
  },
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('SearchModal (Ctrl+K) e navegação direta ao trecho', () => {
  beforeEach(() => {
    localStorage.clear();
    apiClient.clearTokens();
    useLibraryStore.setState({
      mode: 'demo',
      user: null,
      library: null,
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
    vi.useRealTimers();
    cleanup();
    vi.restoreAllMocks();
  });

  it('opens with Ctrl+K, debounces 250ms, calls /api/demo/search in demo mode, sanitizes highlight, and opens book at target page', async () => {
    const searchPayload: SearchResponseDTO = {
      query: 'Reciprocal Rank Fusion',
      total: 1,
      hits: [
        {
          book_id: demoBook.id,
          title: demoBook.title,
          shelf_id: 'shelf-1',
          chunk_index: 1,
          heading_context: 'Capítulo 2: Busca Híbrida',
          highlight:
            'A combinação com <mark>Reciprocal Rank Fusion</mark> permite recuperar trechos.<script>alert("xss")</script><img src="x" onerror="alert(1)" />',
          score: 0.92,
          match_type: 'hybrid',
          embedding_status: 'ready',
        },
      ],
    };

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/catalog')) return jsonResponse(mockCatalog);
      if (url.endsWith('/api/demo/library')) return jsonResponse(demoLibrary);
      if (url.includes('/api/demo/search')) return jsonResponse(searchPayload);
      if (url.endsWith(`/api/demo/books/${demoBook.id}`)) return jsonResponse(demoBook);
      throw new Error(`Unexpected fetch: ${url}`);
    });

    render(
      <MemoryRouter>
        <App />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(useLibraryStore.getState().library).not.toBeNull();
    });

    expect(screen.queryByRole('dialog', { name: /Buscar na biblioteca/i })).not.toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });

    const modal = screen.getByRole('dialog', { name: /Buscar na biblioteca/i });
    expect(modal).toBeInTheDocument();

    vi.useFakeTimers();

    const input = within(modal).getByRole('searchbox');
    fireEvent.change(input, { target: { value: 'Reciprocal Rank Fusion' } });

    // Must not call search before 250ms debounce
    await act(async () => {
      vi.advanceTimersByTime(150);
    });
    expect(
      fetchSpy.mock.calls.some(([url]) => String(url).includes('/api/demo/search')),
    ).toBe(false);

    // After 250ms debounce, calls /api/demo/search
    await act(async () => {
      vi.advanceTimersByTime(120);
      await Promise.resolve();
    });

    vi.useRealTimers();

    await waitFor(() => {
      expect(
        fetchSpy.mock.calls.some(([url]) => String(url).includes('/api/demo/search')),
      ).toBe(true);
    });

    expect(within(modal).getByText('Arquitetura de Sistemas')).toBeInTheDocument();
    expect(within(modal).getByText('Estante de Engenharia')).toBeInTheDocument();
    expect(within(modal).queryByText('híbrida')).not.toBeInTheDocument();

    // Preserves <mark> safely while stripping <script> and onerror=
    const markEl = modal.querySelector('mark');
    expect(markEl).not.toBeNull();
    expect(markEl?.textContent).toBe('Reciprocal Rank Fusion');
    expect(modal.innerHTML).not.toContain('<script');
    expect(modal.innerHTML).not.toContain('onerror');

    // Click result: closes SearchModal, focuses shelf slot, opens book on target page
    fireEvent.click(within(modal).getByRole('button', { name: /Arquitetura de Sistemas/i }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /Buscar na biblioteca/i })).not.toBeInTheDocument();
      expect(useLibraryStore.getState().activeBook?.id).toBe(demoBook.id);
    });

    expect(useLibraryStore.getState().cameraFocus).toBe('wall_left_1');
    expect(
      fetchSpy.mock.calls.some(([url]) => String(url).endsWith(`/api/demo/books/${demoBook.id}`)),
    ).toBe(true);

    // BookFlipReader lands directly on the matching page (page 2, not page 1)
    const overlay = await screen.findByTestId('book-overlay');
    expect(within(overlay).getByText(/Trecho localizado na página 2/i)).toBeInTheDocument();
    expect(within(overlay).getByText(/Reciprocal Rank Fusion/i)).toBeInTheDocument();
  });

  it('closes SearchModal on Escape without triggering extra searches', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/catalog')) return jsonResponse(mockCatalog);
      if (url.endsWith('/api/demo/library')) return jsonResponse(demoLibrary);
      throw new Error(`Unexpected fetch: ${url}`);
    });

    render(
      <MemoryRouter>
        <App />
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(useLibraryStore.getState().library).not.toBeNull();
    });

    fireEvent.keyDown(window, { key: 'k', metaKey: true });
    expect(screen.getByRole('dialog', { name: /Buscar na biblioteca/i })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: /Buscar na biblioteca/i })).not.toBeInTheDocument();
  });

  it('calls /api/search instead of /api/demo/search when authenticated', async () => {
    apiClient.setTokens('tok-access', 'tok-refresh');

    const authSearchPayload: SearchResponseDTO = {
      query: 'pgvector',
      total: 1,
      hits: [
        {
          book_id: demoBook.id,
          title: 'Notas Privadas',
          shelf_id: 'shelf-1',
          chunk_index: 0,
          heading_context: null,
          highlight: 'Índice <mark>pgvector</mark> configurado.',
          score: 0.88,
          match_type: 'vector',
          embedding_status: 'ready',
        },
      ],
    };

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/catalog')) return jsonResponse(mockCatalog);
      if (url.endsWith('/api/auth/me')) return jsonResponse(authUser);
      if (url.endsWith('/api/library')) {
        return jsonResponse({ ...demoLibrary, id: 'lib-auth', user_id: authUser.id });
      }
      if (url.includes('/api/search?') && !url.includes('/api/demo/search')) {
        return jsonResponse(authSearchPayload);
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    render(
      <MemoryRouter>
        <App />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(useLibraryStore.getState().mode).toBe('authenticated');
    });

    // Open via visible search button in top HUD
    fireEvent.click(screen.getByRole('button', { name: /Buscar/i }));
    const modal = screen.getByRole('dialog', { name: /Buscar na biblioteca/i });

    vi.useFakeTimers();
    fireEvent.change(within(modal).getByRole('searchbox'), { target: { value: 'pgvector' } });

    await act(async () => {
      vi.advanceTimersByTime(260);
      await Promise.resolve();
    });
    vi.useRealTimers();

    await waitFor(() => {
      expect(
        fetchSpy.mock.calls.some(
          ([url]) => String(url).includes('/api/search?') && !String(url).includes('/api/demo/search'),
        ),
      ).toBe(true);
    });

    expect(
      fetchSpy.mock.calls.some(([url]) => String(url).includes('/api/demo/search')),
    ).toBe(false);
    expect(within(modal).getByText('Notas Privadas')).toBeInTheDocument();
    expect(within(modal).queryByText('vetorial')).not.toBeInTheDocument();
  });
});
