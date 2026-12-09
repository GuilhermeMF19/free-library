import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { apiClient } from '../api/client';
import { useLibraryStore } from '../store/useLibraryStore';
import type { BookDetailDTO, CatalogPayload, LibraryPayload, UserProfile } from '../types/api';

vi.mock('../scene/LibraryCanvas', () => ({
  LibraryCanvas: () => <div data-testid="mock-library-canvas" />,
}));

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

const demoLibrary: LibraryPayload = {
  id: 'lib-demo',
  user_id: 'user-demo',
  name: 'Biblioteca de Estudos Gerais',
  room_theme: 'nogueira_classica',
  lighting_preset: 'warm',
  visibility: 'public',
  room_items: [],
  shelves: [
    {
      id: 'shelf-demo-1',
      room_item_id: 'ri-demo-1',
      name: 'Ciências & Saúde',
      position_index: 0,
      capacity: 12,
      book_count: 1,
    },
  ],
  books: [
    {
      id: 'book-demo-1',
      shelf_id: 'shelf-demo-1',
      position_on_shelf: 0,
      title: 'Sono, Memória e Aprendizado',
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

const demoBookDetail: BookDetailDTO = {
  ...demoLibrary.books[0],
  library_id: demoLibrary.id,
  content_md: '# Sono\n\nTexto original.',
};

const regularUser: UserProfile = {
  id: 'user-1',
  email: 'maria@exemplo.com',
  name: 'Maria Oliveira',
  plan_tier: 'premium',
  created_at: '2026-12-08T00:00:00Z',
  limits: {
    max_books: 300,
    max_bookcases: 4,
    max_shelves: 16,
    max_furniture_items: 99,
    max_themes: 3,
    allowed_themes: ['nogueira_classica', 'estudio_carvalho', 'biblioteca_noturna'],
  },
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('AuthModal, DemoBanner and ephemeral demo edits', () => {
  beforeEach(() => {
    localStorage.clear();
    apiClient.clearTokens();
    useLibraryStore.setState({
      mode: 'demo',
      sharedSource: null,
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
    cleanup();
    vi.restoreAllMocks();
  });

  it('hides evaluator card and authenticates via email/password in AuthModal', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/catalog')) return jsonResponse(mockCatalog);
      if (url.endsWith('/api/demo/library')) return jsonResponse(demoLibrary);
      if (url.endsWith('/api/auth/login') && init?.method === 'POST') {
        return jsonResponse({
          access_token: 'tok-access',
          refresh_token: 'tok-refresh',
          token_type: 'bearer',
          user: regularUser,
        });
      }
      if (url.endsWith('/api/library')) {
        return jsonResponse({
          ...demoLibrary,
          id: 'lib-user',
          user_id: regularUser.id,
          name: 'Biblioteca Pessoal',
        });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    render(
      <MemoryRouter>
        <App />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Modo Visitante:/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Entrar ou Criar Conta/i }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeInTheDocument();

    expect(within(dialog).queryByText(/Conta avaliadora Premium/i)).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/demo-premium@biblioteca\.local/i)).not.toBeInTheDocument();

    fireEvent.change(within(dialog).getByLabelText(/E-mail/i), {
      target: { value: 'maria@exemplo.com' },
    });
    fireEvent.change(within(dialog).getByLabelText(/^Senha$/i), {
      target: { value: 'SenhaSegura123' },
    });
    const submitButton = dialog.querySelector('button[type="submit"]');
    expect(submitButton).not.toBeNull();
    fireEvent.click(submitButton!);

    await waitFor(() => {
      expect(useLibraryStore.getState().mode).toBe('authenticated');
    });

    expect(screen.queryByText(/Modo Visitante:/i)).not.toBeInTheDocument();
    expect(screen.getByText('Plano Premium')).toBeInTheDocument();
  });

  it('validates password confirmation on register tab before calling register API', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/catalog')) return jsonResponse(mockCatalog);
      if (url.endsWith('/api/demo/library')) return jsonResponse(demoLibrary);
      throw new Error(`Unexpected fetch: ${url}`);
    });
    const registerSpy = vi.spyOn(apiClient, 'register');

    render(
      <MemoryRouter>
        <App />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(useLibraryStore.getState().library).not.toBeNull();
    });

    fireEvent.click(screen.getByRole('button', { name: /Entrar ou Criar Conta/i }));
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /Criar Conta/i }));

    fireEvent.change(within(dialog).getByLabelText(/Seu nome/i), {
      target: { value: 'Maria' },
    });
    fireEvent.change(within(dialog).getByLabelText(/E-mail/i), {
      target: { value: 'maria@exemplo.com' },
    });
    fireEvent.change(within(dialog).getByLabelText(/^Senha$/i), {
      target: { value: 'Senha123!' },
    });
    fireEvent.change(within(dialog).getByLabelText(/Confirmar senha/i), {
      target: { value: 'OutraSenha123!' },
    });

    const submitButton = dialog.querySelector('button[type="submit"]');
    fireEvent.click(submitButton!);

    expect(await within(dialog).findByText(/As senhas não coincidem\./i)).toBeInTheDocument();
    expect(registerSpy).not.toHaveBeenCalled();
  });

  it('allows creating and editing books in memory during demo mode without calling write APIs', async () => {
    vi.spyOn(apiClient, 'getCatalog').mockResolvedValue(mockCatalog);
    vi.spyOn(apiClient, 'getDemoLibrary').mockResolvedValue(demoLibrary);
    vi.spyOn(apiClient, 'getDemoBook').mockResolvedValue(demoBookDetail);
    const createSpy = vi.spyOn(apiClient, 'createBook');
    const updateSpy = vi.spyOn(apiClient, 'updateBook');

    render(
      <MemoryRouter>
        <App />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(useLibraryStore.getState().library).not.toBeNull();
    });

    // Create book in demo mode
    fireEvent.click(screen.getByRole('button', { name: /Novo Livro/i }));
    expect(useLibraryStore.getState().authModalOpen).toBe(false);

    const modal = await screen.findByRole('dialog', { name: /Novo Livro/i });
    fireEvent.change(within(modal).getByPlaceholderText(/Notas de Arquitetura/i), {
      target: { value: 'Anotação Efêmera' },
    });
    fireEvent.click(within(modal).getByRole('button', { name: /Criar Livro/i }));

    await waitFor(() => {
      expect(
        useLibraryStore
          .getState()
          .library?.books.some((b) => b.title === 'Anotação Efêmera'),
      ).toBe(true);
    });
    expect(createSpy).not.toHaveBeenCalled();

    // Update book in memory via store and reopen it
    const createdId = useLibraryStore
      .getState()
      .library!.books.find((b) => b.title === 'Anotação Efêmera')!.id;
    await act(async () => {
      await useLibraryStore.getState().updateBookInMemory(createdId, {
        title: 'Anotação Editada em Memória',
        content_md: '# Editado\n\nConteúdo efêmero.',
      });
    });
    expect(updateSpy).not.toHaveBeenCalled();

    await act(async () => {
      await useLibraryStore.getState().openBook(createdId);
    });
    expect(useLibraryStore.getState().activeBook?.title).toBe(
      'Anotação Editada em Memória',
    );

    // Search reflects in-memory edits (skips stale backend hits and finds new content)
    vi.spyOn(apiClient, 'searchDemo').mockResolvedValue({
      query: 'original',
      total: 1,
      hits: [
        {
          book_id: 'book-demo-1',
          title: 'Sono, Memória e Aprendizado',
          shelf_id: 'shelf-demo-1',
          chunk_index: 0,
          heading_context: null,
          highlight: 'Texto <mark>original</mark>.',
          score: 0.9,
          match_type: 'fts',
          embedding_status: 'ready',
        },
      ],
    });
    await act(async () => {
      await useLibraryStore.getState().updateBookInMemory('book-demo-1', {
        title: 'Sono Atualizado',
        content_md: '# Sono\n\nConteúdo completamente reescrito com palavraunica77.',
      });
    });

    const staleSearch = await useLibraryStore.getState().search('original');
    expect(staleSearch.hits.some((h) => h.book_id === 'book-demo-1')).toBe(false);

    const freshSearch = await useLibraryStore.getState().search('palavraunica77');
    const matchedHit = freshSearch.hits.find((h) => h.book_id === 'book-demo-1');
    expect(matchedHit).toBeDefined();
    expect(matchedHit?.title).toBe('Sono Atualizado');
    expect(matchedHit?.highlight).toContain('palavraunica77');

    // loadDemoLibrary resets demoBooksById
    await act(async () => {
      await useLibraryStore.getState().loadDemoLibrary();
    });
    expect(useLibraryStore.getState().demoBooksById).toEqual({});
  });

  it('renders PlanLimitModal when planLimitModal is populated', async () => {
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

    act(() => {
      useLibraryStore.setState({
        planLimitModal: {
          code: 'PLAN_LIMIT_REACHED',
          resource: 'themes',
          limit: 1,
          current_plan: 'free',
        },
      });
    });

    await waitFor(() => {
      expect(
        screen.getByText('Limite do Plano Gratuito Atingido'),
      ).toBeInTheDocument();
    });
    expect(screen.getByText(/1 tema de ambiente/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Entendi' }));
    expect(useLibraryStore.getState().planLimitModal).toBeNull();
  });
});
