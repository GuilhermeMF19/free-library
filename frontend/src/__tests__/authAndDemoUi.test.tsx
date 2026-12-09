import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { apiClient } from '../api/client';
import { useLibraryStore } from '../store/useLibraryStore';
import type { CatalogPayload, LibraryPayload, UserProfile } from '../types/api';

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
  name: 'Biblioteca Digital de Estudos',
  room_theme: 'nogueira_classica',
  lighting_preset: 'warm',
  visibility: 'public',
  room_items: [],
  shelves: [],
  books: [],
};

const premiumUser: UserProfile = {
  id: 'user-premium',
  email: 'demo-premium@biblioteca.local',
  name: 'Avaliador Premium',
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

describe('AuthModal, DemoBanner e PlanLimitModal', () => {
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
    cleanup();
    vi.restoreAllMocks();
  });

  it('shows DemoBanner in demo mode and authenticates through AuthModal', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/catalog')) return jsonResponse(mockCatalog);
      if (url.endsWith('/api/demo/library')) return jsonResponse(demoLibrary);
      if (url.endsWith('/api/auth/login') && init?.method === 'POST') {
        return jsonResponse({
          access_token: 'tok-access',
          refresh_token: 'tok-refresh',
          token_type: 'bearer',
          user: premiumUser,
        });
      }
      if (url.endsWith('/api/library')) {
        return jsonResponse({
          ...demoLibrary,
          id: 'lib-premium',
          user_id: premiumUser.id,
          name: 'Biblioteca Pessoal',
        });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText(/Modo Demonstração:/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Entrar ou Criar Conta/i }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Preencher' }));
    const submitButton = dialog.querySelector('button[type="submit"]');
    expect(submitButton).not.toBeNull();
    fireEvent.click(submitButton!);

    await waitFor(() => {
      expect(useLibraryStore.getState().mode).toBe('authenticated');
    });

    expect(screen.queryByText(/Modo Demonstração:/i)).not.toBeInTheDocument();
    expect(screen.getByText('Plano Premium')).toBeInTheDocument();
  });

  it('renders PlanLimitModal when planLimitModal is populated', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/catalog')) return jsonResponse(mockCatalog);
      if (url.endsWith('/api/demo/library')) return jsonResponse(demoLibrary);
      throw new Error(`Unexpected fetch: ${url}`);
    });

    render(<App />);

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
    expect(screen.getByText(/1 temas de ambiente/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Entendi' }));
    expect(useLibraryStore.getState().planLimitModal).toBeNull();
  });
});
