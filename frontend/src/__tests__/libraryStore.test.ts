import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
    biblioteca_noturna: {
      key: 'biblioteca_noturna',
      name: 'Biblioteca Noturna Âmbar',
      description: 'Painéis escuros.',
      plan_tier: 'premium',
      default_lighting: 'amber',
      palette: {
        wall: '#2c2927',
        floor: '#3a2a21',
        trim: '#1a1715',
        accent: '#d9943a',
      },
    },
  },
  slots: {
    wall_left_1: {
      key: 'wall_left_1',
      name: 'Parede Esquerda Principal',
      category: 'wall',
      allowed_item_types: ['bookcase'],
    },
    corner_left: {
      key: 'corner_left',
      name: 'Canto Esquerdo',
      category: 'floor',
      allowed_item_types: ['floor_lamp', 'plant'],
    },
  },
  items: {
    bookcase: {
      key: 'bookcase',
      name: 'Estante de Livros',
      category: 'bookcase',
      shelves_per_unit: 4,
      styles: [{ key: 'classic_walnut', name: 'Clássica' }],
      finishes: [{ key: 'walnut', name: 'Nogueira' }],
    },
    plant: {
      key: 'plant',
      name: 'Planta Ornamental',
      category: 'furniture',
      styles: [{ key: 'fiddle_leaf', name: 'Ficus Lyrata' }],
      finishes: [{ key: 'terracotta', name: 'Terracota' }],
    },
  },
  lighting_presets: {
    warm: { key: 'warm', name: 'Luz Quente' },
    amber: { key: 'amber', name: 'Âmbar Noturno' },
  },
};

const makeLibrary = (overrides?: Partial<LibraryPayload>): LibraryPayload => ({
  id: 'lib-1',
  user_id: 'user-1',
  name: 'Biblioteca Digital de Estudos',
  room_theme: 'nogueira_classica',
  lighting_preset: 'warm',
  visibility: 'public',
  room_items: [
    {
      id: 'item-1',
      slot_key: 'wall_left_1',
      item_type: 'bookcase',
      style_variant: 'classic_walnut',
      finish_variant: 'walnut',
    },
    {
      id: 'item-2',
      slot_key: 'corner_left',
      item_type: 'floor_lamp',
      style_variant: 'brass_arch',
      finish_variant: 'brass',
    },
  ],
  shelves: [
    {
      id: 'shelf-1',
      room_item_id: 'item-1',
      name: 'Arquitetura & Sistemas',
      position_index: 0,
      capacity: 18,
      book_count: 1,
    },
  ],
  books: [
    {
      id: 'book-1',
      shelf_id: 'shelf-1',
      position_on_shelf: 0,
      title: 'Arquitetura de Sistemas Distribuídos',
      spine_color: '#6b2d26',
      spine_style: 'classic',
      source_type: 'manual',
      visibility: 'public',
      embedding_status: 'ready',
      created_at: '2026-12-08T00:00:00Z',
      updated_at: '2026-12-08T00:00:00Z',
    },
  ],
  ...overrides,
});

const freeUser: UserProfile = {
  id: 'user-free',
  email: 'leitor@exemplo.com',
  name: 'Leitor Free',
  plan_tier: 'free',
  created_at: '2026-12-08T00:00:00Z',
  limits: {
    max_books: 15,
    max_bookcases: 1,
    max_shelves: 3,
    max_furniture_items: 2,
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

describe('useLibraryStore', () => {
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
    vi.restoreAllMocks();
  });

  it('loads demo library and catalog on initialize in demo mode', async () => {
    const demoLibrary = makeLibrary();
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/demo/library')) return jsonResponse(demoLibrary);
      if (url.endsWith('/api/catalog')) return jsonResponse(mockCatalog);
      throw new Error(`Unexpected fetch: ${url}`);
    });

    await useLibraryStore.getState().initialize();

    const state = useLibraryStore.getState();
    expect(state.mode).toBe('demo');
    expect(state.library?.id).toBe('lib-1');
    expect(state.catalog?.themes.nogueira_classica.name).toBe('Nogueira Clássica');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('mutates only local state when changing theme or slot item in demo mode without calling backend mutations', async () => {
    const demoLibrary = makeLibrary();
    useLibraryStore.setState({
      mode: 'demo',
      library: demoLibrary,
      catalog: mockCatalog,
    });

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      throw new Error('Backend mutation endpoint should not be called in demo mode');
    });

    await useLibraryStore.getState().setTheme({
      room_theme: 'biblioteca_noturna',
      lighting_preset: 'amber',
    });

    let state = useLibraryStore.getState();
    expect(state.library?.room_theme).toBe('biblioteca_noturna');
    expect(state.library?.lighting_preset).toBe('amber');
    expect(fetchMock).not.toHaveBeenCalled();

    await useLibraryStore.getState().setSlotItem('corner_left', {
      item_type: 'plant',
      style_variant: 'fiddle_leaf',
      finish_variant: 'terracotta',
    });

    state = useLibraryStore.getState();
    const cornerItem = state.library?.room_items.find((item) => item.slot_key === 'corner_left');
    expect(cornerItem).toMatchObject({
      slot_key: 'corner_left',
      item_type: 'plant',
      style_variant: 'fiddle_leaf',
      finish_variant: 'terracotta',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('calls PATCH /api/library/theme in authenticated mode and opens planLimitModal on 403 PLAN_LIMIT_REACHED', async () => {
    apiClient.setTokens('access-token-1', 'refresh-token-1');
    const authLibrary = makeLibrary({ user_id: freeUser.id, visibility: 'private' });
    useLibraryStore.setState({
      mode: 'authenticated',
      user: freeUser,
      library: authLibrary,
      catalog: mockCatalog,
    });

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/library/theme') && init?.method === 'PATCH') {
        const body = JSON.parse(String(init.body));
        if (body.room_theme === 'biblioteca_noturna') {
          return jsonResponse(
            {
              code: 'PLAN_LIMIT_REACHED',
              resource: 'themes',
              limit: 1,
              current_plan: 'free',
            },
            403,
          );
        }
        return jsonResponse({
          ...authLibrary,
          lighting_preset: body.lighting_preset ?? authLibrary.lighting_preset,
        });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    await useLibraryStore.getState().setTheme({ lighting_preset: 'amber' });
    expect(useLibraryStore.getState().library?.lighting_preset).toBe('amber');
    expect(useLibraryStore.getState().planLimitModal).toBeNull();

    await useLibraryStore.getState().setTheme({ room_theme: 'biblioteca_noturna' });
    expect(useLibraryStore.getState().planLimitModal).toEqual({
      code: 'PLAN_LIMIT_REACHED',
      resource: 'themes',
      limit: 1,
      current_plan: 'free',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('calls PUT /api/library/slots/{slot_key} in authenticated mode and handles 403 PLAN_LIMIT_REACHED', async () => {
    apiClient.setTokens('access-token-1', 'refresh-token-1');
    const authLibrary = makeLibrary({ user_id: freeUser.id, visibility: 'private' });
    useLibraryStore.setState({
      mode: 'authenticated',
      user: freeUser,
      library: authLibrary,
      catalog: mockCatalog,
    });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/library/slots/wall_left_2') && init?.method === 'PUT') {
        return jsonResponse(
          {
            code: 'PLAN_LIMIT_REACHED',
            resource: 'bookcases',
            limit: 1,
            current_plan: 'free',
          },
          403,
        );
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    await useLibraryStore.getState().setSlotItem('wall_left_2', {
      item_type: 'bookcase',
      style_variant: 'classic_walnut',
      finish_variant: 'walnut',
    });

    expect(useLibraryStore.getState().planLimitModal).toEqual({
      code: 'PLAN_LIMIT_REACHED',
      resource: 'bookcases',
      limit: 1,
      current_plan: 'free',
    });
  });

  it('refreshes JWT automatically on 401 and retries the original authenticated request', async () => {
    apiClient.setTokens('expired-access', 'valid-refresh');
    const authLibrary = makeLibrary({ user_id: freeUser.id });

    let libraryAttempts = 0;
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const headers = new Headers(init?.headers);
      if (url.endsWith('/api/library')) {
        libraryAttempts += 1;
        if (libraryAttempts === 1) {
          expect(headers.get('Authorization')).toBe('Bearer expired-access');
          return jsonResponse({ detail: 'Token expired' }, 401);
        }
        expect(headers.get('Authorization')).toBe('Bearer fresh-access');
        return jsonResponse(authLibrary);
      }
      if (url.endsWith('/api/auth/refresh') && init?.method === 'POST') {
        return jsonResponse({
          access_token: 'fresh-access',
          refresh_token: 'fresh-refresh',
          token_type: 'bearer',
          user: freeUser,
        });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    const loaded = await apiClient.getMyLibrary();
    expect(loaded.id).toBe('lib-1');
    expect(apiClient.getAccessToken()).toBe('fresh-access');
    expect(apiClient.getRefreshToken()).toBe('fresh-refresh');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('does not set global store.error when login or register fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/auth/login') || url.endsWith('/api/auth/register')) {
        return jsonResponse({ detail: 'Invalid credentials' }, 401);
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    await expect(
      useLibraryStore.getState().login('bad@example.com', 'wrong'),
    ).rejects.toThrow();
    expect(useLibraryStore.getState().error).toBeNull();
    expect(useLibraryStore.getState().loading).toBe(false);

    await expect(
      useLibraryStore.getState().register({
        email: 'bad@example.com',
        password: 'wrong',
        name: 'Test',
      }),
    ).rejects.toThrow();
    expect(useLibraryStore.getState().error).toBeNull();
    expect(useLibraryStore.getState().loading).toBe(false);
  });
});
