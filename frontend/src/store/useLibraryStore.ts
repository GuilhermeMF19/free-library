import { create } from 'zustand';
import {
  ApiError,
  apiClient,
  isPlanLimitError,
  isShelfNotEmptyError,
} from '../api/client';
import type {
  BookDetailDTO,
  BookSummaryDTO,
  CatalogPayload,
  LibraryPayload,
  LibraryThemeUpdatePayload,
  LibraryVisibilityUpdatePayload,
  PlanLimitError,
  PlanTier,
  RegisterPayload,
  RoomItemDTO,
  RoomSlotUpsertPayload,
  SearchResponseDTO,
  UserProfile,
} from '../types/api';

export type AppMode = 'demo' | 'authenticated' | 'shared_readonly';

export interface SharedSource {
  kind: 'slug' | 'token';
  key: string;
}

export interface LibraryStoreState {
  mode: AppMode;
  sharedSource: SharedSource | null;
  user: UserProfile | null;
  library: LibraryPayload | null;
  catalog: CatalogPayload | null;
  activeBook: BookDetailDTO | null;
  highlightedBook: { book: BookSummaryDTO; isTouch: boolean } | null;
  targetPageSnippet: string | null;
  cameraFocus: string | null;
  zoomMultiplier: number;
  planLimitModal: PlanLimitError | null;
  authModalOpen: boolean;
  loading: boolean;
  error: string | null;

  initialize: () => Promise<void>;
  loadDemoLibrary: () => Promise<void>;
  loadSharedLibrary: (kind: 'slug' | 'token', key: string) => Promise<void>;
  updateVisibility: (
    payload: LibraryVisibilityUpdatePayload,
  ) => Promise<LibraryPayload | null>;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: RegisterPayload) => Promise<void>;
  logout: () => Promise<void>;
  switchDemoPlan: (planTier: PlanTier) => Promise<void>;
  setTheme: (payload: LibraryThemeUpdatePayload) => Promise<void>;
  setSlotItem: (slotKey: string, payload: RoomSlotUpsertPayload) => Promise<void>;
  removeSlotItem: (slotKey: string) => Promise<void>;
  openBook: (bookId: string, targetSnippet?: string | null) => Promise<void>;
  closeBook: () => void;
  search: (query: string, limit?: number) => Promise<SearchResponseDTO>;
  setActiveBook: (book: BookDetailDTO | null, targetSnippet?: string | null) => void;
  setHighlightedBook: (
    item: { book: BookSummaryDTO; isTouch: boolean } | null,
  ) => void;
  setLibrary: (library: LibraryPayload | null) => void;
  setCameraFocus: (focus: string | null) => void;
  setZoomMultiplier: (zoom: number) => void;
  setAuthModalOpen: (open: boolean) => void;
  clearPlanLimitModal: () => void;
  clearError: () => void;
}

function getFriendlyErrorMessage(err: unknown): string {
  if (isShelfNotEmptyError(err)) {
    return `A estante no espaço "${err.payload.slot_key}" ainda contém ${err.payload.book_count} livro(s). Mova ou exclua os livros antes de removê-la.`;
  }
  if (err instanceof ApiError) {
    return err.detail || err.message;
  }
  if (err instanceof Error) {
    return err.message;
  }
  return 'Ocorreu um erro inesperado.';
}

export const useLibraryStore = create<LibraryStoreState>((set, get) => {
  apiClient.onAuthFailure(() => {
    void get().loadDemoLibrary();
  });

  return {
    mode: 'demo',
    sharedSource: null,
    user: null,
    library: null,
    catalog: null,
    activeBook: null,
    highlightedBook: null,
    targetPageSnippet: null,
    cameraFocus: 'overview',
    zoomMultiplier: 1,
    planLimitModal: null,
    authModalOpen: false,
    loading: false,
    error: null,

    initialize: async () => {
      set({ loading: true, error: null, sharedSource: null });
      try {
        const catalogPromise = get().catalog
          ? Promise.resolve(get().catalog!)
          : apiClient.getCatalog();

        const hasToken = Boolean(apiClient.getAccessToken());
        if (hasToken) {
          try {
            const [catalog, user, library] = await Promise.all([
              catalogPromise,
              apiClient.getMe(),
              apiClient.getMyLibrary(),
            ]);
            set({
              mode: 'authenticated',
              sharedSource: null,
              catalog,
              user,
              library,
              loading: false,
            });
            return;
          } catch {
            apiClient.clearTokens();
          }
        }

        const [catalog, demoLibrary] = await Promise.all([
          catalogPromise,
          apiClient.getDemoLibrary(),
        ]);
        set({
          mode: 'demo',
          sharedSource: null,
          user: null,
          catalog,
          library: demoLibrary,
          loading: false,
        });
      } catch (err) {
        set({
          loading: false,
          error: getFriendlyErrorMessage(err),
        });
      }
    },

    loadSharedLibrary: async (kind, key) => {
      set({
        mode: 'shared_readonly',
        sharedSource: { kind, key },
        loading: true,
        error: null,
        activeBook: null,
        targetPageSnippet: null,
        planLimitModal: null,
        authModalOpen: false,
        cameraFocus: 'overview',
      });
      try {
        const catalogPromise = get().catalog
          ? Promise.resolve(get().catalog!)
          : apiClient.getCatalog();
        const libraryPromise =
          kind === 'slug'
            ? apiClient.getSharedLibraryBySlug(key)
            : apiClient.getSharedLibraryByToken(key);
        const [catalog, sharedLibrary] = await Promise.all([
          catalogPromise,
          libraryPromise,
        ]);
        set({
          mode: 'shared_readonly',
          sharedSource: { kind, key },
          user: null,
          catalog,
          library: sharedLibrary,
          loading: false,
        });
      } catch (err) {
        set({
          mode: 'shared_readonly',
          sharedSource: { kind, key },
          library: null,
          loading: false,
          error: getFriendlyErrorMessage(err),
        });
      }
    },

    updateVisibility: async (payload) => {
      if (get().mode !== 'authenticated') return null;
      const updated = await apiClient.updateLibraryVisibility(payload);
      set({ library: updated, error: null });
      return updated;
    },

    loadDemoLibrary: async () => {
      apiClient.clearTokens();
      set({ loading: true, error: null });
      try {
        const [catalog, demoLibrary] = await Promise.all([
          get().catalog ? Promise.resolve(get().catalog!) : apiClient.getCatalog(),
          apiClient.getDemoLibrary(),
        ]);
        set({
          mode: 'demo',
          user: null,
          catalog,
          library: demoLibrary,
          activeBook: null,
          targetPageSnippet: null,
          planLimitModal: null,
          cameraFocus: 'overview',
          loading: false,
        });
      } catch (err) {
        set({
          loading: false,
          error: getFriendlyErrorMessage(err),
        });
      }
    },

    login: async (email, password) => {
      set({ loading: true, error: null });
      try {
        const tokenRes = await apiClient.login({ email, password });
        const [catalog, library] = await Promise.all([
          get().catalog ? Promise.resolve(get().catalog!) : apiClient.getCatalog(),
          apiClient.getMyLibrary(),
        ]);
        set({
          mode: 'authenticated',
          user: tokenRes.user,
          catalog,
          library,
          activeBook: null,
          targetPageSnippet: null,
          planLimitModal: null,
          authModalOpen: false,
          cameraFocus: 'overview',
          loading: false,
        });
      } catch (err) {
        set({
          loading: false,
        });
        throw err;
      }
    },

    register: async (payload) => {
      set({ loading: true, error: null });
      try {
        const tokenRes = await apiClient.register(payload);
        const [catalog, library] = await Promise.all([
          get().catalog ? Promise.resolve(get().catalog!) : apiClient.getCatalog(),
          apiClient.getMyLibrary(),
        ]);
        set({
          mode: 'authenticated',
          user: tokenRes.user,
          catalog,
          library,
          activeBook: null,
          targetPageSnippet: null,
          planLimitModal: null,
          authModalOpen: false,
          cameraFocus: 'overview',
          loading: false,
        });
      } catch (err) {
        set({
          loading: false,
        });
        throw err;
      }
    },

    logout: async () => {
      await get().loadDemoLibrary();
    },

    switchDemoPlan: async (planTier) => {
      if (get().mode !== 'authenticated') return;
      try {
        const updatedUser = await apiClient.switchDemoPlan(planTier);
        set({ user: updatedUser, planLimitModal: null });
      } catch (err) {
        set({ error: getFriendlyErrorMessage(err) });
      }
    },

    setTheme: async (payload) => {
      const { mode, library } = get();
      if (!library || mode === 'shared_readonly') return;

      if (mode === 'demo') {
        set({
          library: {
            ...library,
            room_theme: payload.room_theme ?? library.room_theme,
            lighting_preset: payload.lighting_preset ?? library.lighting_preset,
          },
        });
        return;
      }

      try {
        const updated = await apiClient.updateLibraryTheme(payload);
        set({ library: updated, error: null });
      } catch (err) {
        if (isPlanLimitError(err)) {
          set({ planLimitModal: err.payload });
          return;
        }
        set({ error: getFriendlyErrorMessage(err) });
      }
    },

    setSlotItem: async (slotKey, payload) => {
      const { mode, library } = get();
      if (!library || mode === 'shared_readonly') return;

      if (mode === 'demo') {
        const existingIndex = library.room_items.findIndex(
          (item) => item.slot_key === slotKey,
        );
        const nextItem: RoomItemDTO = {
          id:
            existingIndex >= 0
              ? library.room_items[existingIndex].id
              : `demo-${slotKey}`,
          slot_key: slotKey,
          item_type: payload.item_type,
          style_variant: payload.style_variant,
          finish_variant: payload.finish_variant,
        };

        const nextItems =
          existingIndex >= 0
            ? library.room_items.map((item, idx) =>
                idx === existingIndex ? nextItem : item,
              )
            : [...library.room_items, nextItem];

        set({
          library: {
            ...library,
            room_items: nextItems,
          },
        });
        return;
      }

      try {
        const updated = await apiClient.upsertRoomSlot(slotKey, payload);
        set({ library: updated, error: null });
      } catch (err) {
        if (isPlanLimitError(err)) {
          set({ planLimitModal: err.payload });
          return;
        }
        set({ error: getFriendlyErrorMessage(err) });
      }
    },

    removeSlotItem: async (slotKey) => {
      const { mode, library } = get();
      if (!library || mode === 'shared_readonly') return;

      if (mode === 'demo') {
        const targetItem = library.room_items.find((item) => item.slot_key === slotKey);
        if (!targetItem) return;

        if (targetItem.item_type === 'bookcase') {
          const shelfIds = new Set(
            library.shelves
              .filter((shelf) => shelf.room_item_id === targetItem.id)
              .map((shelf) => shelf.id),
          );
          const bookCount = library.books.filter((book) =>
            shelfIds.has(book.shelf_id),
          ).length;
          if (bookCount > 0) {
            set({
              error: `A estante no espaço "${slotKey}" ainda contém ${bookCount} livro(s). Mova ou exclua os livros antes de removê-la.`,
            });
            return;
          }
        }

        set({
          library: {
            ...library,
            room_items: library.room_items.filter((item) => item.slot_key !== slotKey),
          },
        });
        return;
      }

      try {
        const updated = await apiClient.deleteRoomSlot(slotKey);
        set({ library: updated, error: null });
      } catch (err) {
        if (isPlanLimitError(err)) {
          set({ planLimitModal: err.payload });
          return;
        }
        set({ error: getFriendlyErrorMessage(err) });
      }
    },

    openBook: async (bookId, targetSnippet = null) => {
      const { mode, sharedSource } = get();
      set({ loading: true, error: null });
      try {
        let book: BookDetailDTO;
        if (mode === 'shared_readonly' && sharedSource) {
          book =
            sharedSource.kind === 'slug'
              ? await apiClient.getSharedBookBySlug(sharedSource.key, bookId)
              : await apiClient.getSharedBookByToken(sharedSource.key, bookId);
        } else if (mode === 'demo') {
          book = await apiClient.getDemoBook(bookId);
        } else {
          book = await apiClient.getBook(bookId);
        }
        set({
          activeBook: book,
          targetPageSnippet: targetSnippet,
          loading: false,
        });
      } catch (err) {
        set({
          loading: false,
          error: getFriendlyErrorMessage(err),
        });
      }
    },

    closeBook: () => set({ activeBook: null, targetPageSnippet: null }),

    search: async (query, limit = 12) => {
      const { mode, sharedSource } = get();
      if (mode === 'shared_readonly' && sharedSource) {
        return sharedSource.kind === 'slug'
          ? apiClient.searchSharedBySlug(sharedSource.key, query, limit)
          : apiClient.searchSharedByToken(sharedSource.key, query, limit);
      }
      return mode === 'demo'
        ? apiClient.searchDemo(query, limit)
        : apiClient.searchLibrary(query, limit);
    },

    setActiveBook: (book, targetSnippet = null) =>
      set({ activeBook: book, targetPageSnippet: targetSnippet }),

    setHighlightedBook: (highlightedBook) => set({ highlightedBook }),

    setLibrary: (library) => set({ library }),

    setCameraFocus: (focus) =>
      set({
        cameraFocus: focus,
        zoomMultiplier: focus === 'overview' || !focus ? 1 : get().zoomMultiplier,
      }),

    setZoomMultiplier: (zoom) =>
      set({ zoomMultiplier: Math.min(3.5, Math.max(0.85, zoom)) }),

    setAuthModalOpen: (open) => set({ authModalOpen: open }),

    clearPlanLimitModal: () => set({ planLimitModal: null }),

    clearError: () => set({ error: null }),
  };
});
