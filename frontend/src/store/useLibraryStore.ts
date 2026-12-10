import { create } from 'zustand';
import {
  ApiError,
  apiClient,
  isPlanLimitError,
  isShelfNotEmptyError,
} from '../api/client';
import { useStudyStore } from './useStudyStore';
import type {
  AchievementDTO,
  BookCreatePayload,
  BookDetailDTO,
  BookSummaryDTO,
  BookUpdatePayload,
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
  demoBooksById: Record<string, BookDetailDTO>;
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
  achievementQueue: AchievementDTO[];
  knownUnlockedKeys: string[] | null;
  loading: boolean;
  error: string | null;

  initialize: () => Promise<void>;
  syncGamification: (seedOnly?: boolean) => Promise<void>;
  dismissAchievement: (key: string) => void;
  loadDemoLibrary: () => Promise<void>;
  loadSharedLibrary: (kind: 'slug' | 'token', key: string) => Promise<void>;
  updateVisibility: (
    payload: LibraryVisibilityUpdatePayload,
  ) => Promise<LibraryPayload | null>;
  createBookInMemory: (payload: BookCreatePayload) => BookDetailDTO | null;
  updateBookInMemory: (
    bookId: string,
    payload: BookUpdatePayload,
  ) => Promise<BookDetailDTO | null>;
  deleteBookInMemory: (bookId: string) => void;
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
  setUser: (user: UserProfile | null) => void;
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
    demoBooksById: {},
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
    achievementQueue: [],
    knownUnlockedKeys: null,
    loading: false,
    error: null,

    initialize: async () => {
      set({
        loading: true,
        error: null,
        sharedSource: null,
        demoBooksById: {},
        activeBook: null,
        targetPageSnippet: null,
        highlightedBook: null,
        cameraFocus: 'overview',
      });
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
          demoBooksById: {},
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
      if (get().knownUnlockedKeys !== null) {
        void get().syncGamification(false);
      }
      return updated;
    },

    createBookInMemory: (payload) => {
      const { library, demoBooksById } = get();
      if (!library) return null;
      const targetShelfId = payload.shelf_id ?? library.shelves[0]?.id ?? '';
      if (!targetShelfId) return null;
      const shelfBooks = library.books.filter((b) => b.shelf_id === targetShelfId);
      const now = new Date().toISOString();
      const id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `demo-book-${Date.now()}`;
      const detail: BookDetailDTO = {
        id,
        library_id: library.id,
        shelf_id: targetShelfId,
        position_on_shelf: payload.position_on_shelf ?? shelfBooks.length,
        title: payload.title.trim(),
        content_md: payload.content_md ?? '',
        spine_color: payload.spine_color ?? '#6b2d26',
        spine_style: payload.spine_style ?? 'classic',
        source_type: 'manual',
        visibility: payload.visibility ?? 'public',
        embedding_status: 'ready',
        created_at: now,
        updated_at: now,
      };
      const { content_md: _content, library_id: _libId, ...summary } = detail;
      set({
        demoBooksById: { ...demoBooksById, [id]: detail },
        library: {
          ...library,
          books: [...library.books, summary],
          shelves: library.shelves.map((s) =>
            s.id === targetShelfId ? { ...s, book_count: s.book_count + 1 } : s,
          ),
        },
      });
      return detail;
    },

    updateBookInMemory: async (bookId, payload) => {
      const { library, demoBooksById } = get();
      if (!library) return null;
      let base = demoBooksById[bookId];
      if (!base) {
        try {
          base = await apiClient.getDemoBook(bookId);
        } catch {
          const summary = library.books.find((b) => b.id === bookId);
          if (!summary) return null;
          base = { ...summary, library_id: library.id, content_md: '' };
        }
      }
      const nextShelfId = payload.shelf_id ?? base.shelf_id;
      const updated: BookDetailDTO = {
        ...base,
        title: payload.title !== undefined ? payload.title.trim() : base.title,
        content_md:
          payload.content_md !== undefined ? payload.content_md : base.content_md,
        shelf_id: nextShelfId,
        spine_color: payload.spine_color ?? base.spine_color,
        spine_style: payload.spine_style ?? base.spine_style,
        visibility: payload.visibility ?? base.visibility,
        updated_at: new Date().toISOString(),
      };
      const { content_md: _content, library_id: _libId, ...summary } = updated;
      const nextBooks = library.books.map((b) => (b.id === bookId ? summary : b));
      const countByShelf = new Map<string, number>();
      for (const b of nextBooks) {
        countByShelf.set(b.shelf_id, (countByShelf.get(b.shelf_id) ?? 0) + 1);
      }
      set({
        demoBooksById: { ...demoBooksById, [bookId]: updated },
        activeBook:
          get().activeBook?.id === bookId ? updated : get().activeBook,
        library: {
          ...library,
          books: nextBooks,
          shelves: library.shelves.map((s) => ({
            ...s,
            book_count: countByShelf.get(s.id) ?? 0,
          })),
        },
      });
      return updated;
    },

    deleteBookInMemory: (bookId) => {
      const { library, demoBooksById } = get();
      if (!library) return;
      const target = library.books.find((b) => b.id === bookId);
      const nextCache = { ...demoBooksById };
      delete nextCache[bookId];
      set({
        demoBooksById: nextCache,
        activeBook: get().activeBook?.id === bookId ? null : get().activeBook,
        library: {
          ...library,
          books: library.books.filter((b) => b.id !== bookId),
          shelves: target
            ? library.shelves.map((s) =>
                s.id === target.shelf_id
                  ? { ...s, book_count: Math.max(0, s.book_count - 1) }
                  : s,
              )
            : library.shelves,
        },
      });
    },

    loadDemoLibrary: async () => {
      apiClient.clearTokens();
      useStudyStore.getState().resetStore();
      set({ loading: true, error: null });
      try {
        const [catalog, demoLibrary] = await Promise.all([
          get().catalog ? Promise.resolve(get().catalog!) : apiClient.getCatalog(),
          apiClient.getDemoLibrary(),
        ]);
        set({
          mode: 'demo',
          sharedSource: null,
          demoBooksById: {},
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
      useStudyStore.getState().resetStore();
      set({ loading: true, error: null });
      try {
        const tokenRes = await apiClient.login({ email, password });
        const [catalog, library] = await Promise.all([
          get().catalog ? Promise.resolve(get().catalog!) : apiClient.getCatalog(),
          apiClient.getMyLibrary(),
        ]);
        set({
          mode: 'authenticated',
          sharedSource: null,
          demoBooksById: {},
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
      useStudyStore.getState().resetStore();
      set({ loading: true, error: null });
      try {
        const tokenRes = await apiClient.register(payload);
        const [catalog, library] = await Promise.all([
          get().catalog ? Promise.resolve(get().catalog!) : apiClient.getCatalog(),
          apiClient.getMyLibrary(),
        ]);
        set({
          mode: 'authenticated',
          sharedSource: null,
          demoBooksById: {},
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
        if (get().knownUnlockedKeys !== null) {
          void get().syncGamification(false);
        }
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
      const { mode, sharedSource, demoBooksById } = get();
      if (mode === 'demo' && demoBooksById[bookId]) {
        set({
          activeBook: demoBooksById[bookId],
          targetPageSnippet: targetSnippet,
          loading: false,
          error: null,
        });
        return;
      }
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
      const { mode, sharedSource, library, demoBooksById } = get();
      if (mode === 'shared_readonly' && sharedSource) {
        return sharedSource.kind === 'slug'
          ? apiClient.searchSharedBySlug(sharedSource.key, query, limit)
          : apiClient.searchSharedByToken(sharedSource.key, query, limit);
      }
      if (mode === 'demo') {
        const res = await apiClient.searchDemo(query, limit);
        const currentBookIds = new Set(library?.books.map((b) => b.id) ?? []);
        const trimmed = query.trim().toLowerCase();
        // Exclude backend hits for books that have been edited or created in memory
        const filteredHits = res.hits.filter(
          (hit) => currentBookIds.has(hit.book_id) && !(hit.book_id in demoBooksById),
        );
        if (trimmed) {
          for (const book of Object.values(demoBooksById)) {
            if (!currentBookIds.has(book.id)) continue;
            const titleIdx = book.title.toLowerCase().indexOf(trimmed);
            const contentIdx = book.content_md.toLowerCase().indexOf(trimmed);
            if (titleIdx >= 0 || contentIdx >= 0) {
              let highlight: string;
              if (contentIdx >= 0) {
                const start = Math.max(0, contentIdx - 50);
                const end = Math.min(book.content_md.length, contentIdx + trimmed.length + 90);
                const before = book.content_md.slice(start, contentIdx);
                const matched = book.content_md.slice(contentIdx, contentIdx + trimmed.length);
                const after = book.content_md.slice(contentIdx + trimmed.length, end);
                highlight = `${start > 0 ? '...' : ''}${before}<mark>${matched}</mark>${after}${end < book.content_md.length ? '...' : ''}`;
              } else {
                highlight = book.content_md.slice(0, 140);
              }
              filteredHits.unshift({
                book_id: book.id,
                title: book.title,
                shelf_id: book.shelf_id,
                chunk_index: 0,
                heading_context: null,
                highlight,
                score: 1,
                match_type: 'fts',
                embedding_status: book.embedding_status,
              });
            }
          }
        }
        return {
          query: res.query,
          total: filteredHits.length,
          hits: filteredHits.slice(0, limit),
        };
      }
      return apiClient.searchLibrary(query, limit);
    },

    setActiveBook: (book, targetSnippet = null) =>
      set({ activeBook: book, targetPageSnippet: targetSnippet }),

    setHighlightedBook: (highlightedBook) => set({ highlightedBook }),

    setLibrary: (library) => set({ library }),

    setUser: (user) => set({ user }),

    setCameraFocus: (focus) =>
      set({
        cameraFocus: focus,
        zoomMultiplier: focus === 'overview' || !focus ? 1 : get().zoomMultiplier,
      }),

    setZoomMultiplier: (zoom) =>
      set({ zoomMultiplier: Math.min(3.5, Math.max(0.85, zoom)) }),

    setAuthModalOpen: (open) => set({ authModalOpen: open }),

    dismissAchievement: (key) =>
      set((state) => ({
        achievementQueue: state.achievementQueue.filter((a) => a.key !== key),
      })),

    syncGamification: async (seedOnly = false) => {
      if (get().mode !== 'authenticated') return;
      try {
        const profile = await apiClient.getProfile();
        const unlocked = profile.achievements.filter((a) => a.unlocked);
        const unlockedKeys = unlocked.map((a) => a.key);
        const prevKeys = get().knownUnlockedKeys;
        const newlyUnlocked =
          !seedOnly && prevKeys !== null
            ? unlocked.filter((a) => !prevKeys.includes(a.key))
            : [];

        const currentUser = get().user;
        set((state) => ({
          knownUnlockedKeys: unlockedKeys,
          achievementQueue:
            newlyUnlocked.length > 0
              ? [
                  ...state.achievementQueue,
                  ...newlyUnlocked.filter(
                    (n) => !state.achievementQueue.some((q) => q.key === n.key),
                  ),
                ]
              : state.achievementQueue,
          user: currentUser
            ? {
                ...currentUser,
                name: profile.name,
                avatar_url: profile.avatar_url,
                level: profile.stats.level,
                elo: profile.stats.elo,
              }
            : currentUser,
        }));
      } catch {
        // Gamification sync must never disrupt main library flows
      }
    },

    clearPlanLimitModal: () => set({ planLimitModal: null }),

    clearError: () => set({ error: null }),
  };
});
