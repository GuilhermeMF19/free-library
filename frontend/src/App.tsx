import { useEffect, useState, type FormEvent } from 'react';
import { useMatch, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  Brain,
  Layers,
  LogIn,
  LogOut,
  Maximize2,
  Palette,
  Plus,
  Search,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Upload,
  User,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { apiClient, isPlanLimitError } from './api/client';
import { AchievementToast } from './components/AchievementToast';
import { AssistantDrawer } from './components/AssistantDrawer';
import { AuthModal } from './components/AuthModal';
import { BookOverlay } from './components/BookOverlay';
import { CustomSelect } from './components/CustomSelect';
import { CustomizationDrawer } from './components/CustomizationDrawer';
import { DemoBanner } from './components/DemoBanner';
import { EloBadge, getEloRingClass } from './components/EloBadge';
import { ImportBookModal } from './components/ImportBookModal';
import { PlanLimitModal } from './components/PlanLimitModal';
import { PomodoroWidget } from './components/PomodoroWidget';
import { SearchModal } from './components/SearchModal';
import { ShareModal } from './components/ShareModal';
import { ShelfDrawer } from './components/ShelfDrawer';
import { ProfilePage } from './pages/ProfilePage';
import { StudyPage } from './pages/StudyPage';
import { LibraryCanvas } from './scene/LibraryCanvas';
import { getCameraPreset } from './scene/slotLayout';
import { useLibraryStore } from './store/useLibraryStore';
import { useStudyStore } from './store/useStudyStore';

export function App() {
  const mode = useLibraryStore((s) => s.mode);
  const user = useLibraryStore((s) => s.user);
  const library = useLibraryStore((s) => s.library);
  const catalog = useLibraryStore((s) => s.catalog);
  const cameraFocus = useLibraryStore((s) => s.cameraFocus);
  const zoomMultiplier = useLibraryStore((s) => s.zoomMultiplier);
  const setZoomMultiplier = useLibraryStore((s) => s.setZoomMultiplier);
  const loading = useLibraryStore((s) => s.loading);
  const error = useLibraryStore((s) => s.error);
  const initialize = useLibraryStore((s) => s.initialize);
  const loadSharedLibrary = useLibraryStore((s) => s.loadSharedLibrary);
  const logout = useLibraryStore((s) => s.logout);
  const setTheme = useLibraryStore((s) => s.setTheme);
  const setLibrary = useLibraryStore((s) => s.setLibrary);
  const setActiveBook = useLibraryStore((s) => s.setActiveBook);
  const setCameraFocus = useLibraryStore((s) => s.setCameraFocus);
  const setAuthModalOpen = useLibraryStore((s) => s.setAuthModalOpen);
  const clearError = useLibraryStore((s) => s.clearError);
  const achievementQueue = useLibraryStore((s) => s.achievementQueue);
  const dismissAchievement = useLibraryStore((s) => s.dismissAchievement);
  const syncGamification = useLibraryStore((s) => s.syncGamification);

  const [customizerOpen, setCustomizerOpen] = useState(false);
  const [shelfDrawerOpen, setShelfDrawerOpen] = useState(false);
  const [shelfDrawerInitialId, setShelfDrawerInitialId] = useState<string | null>(null);
  const [shareModalOpen, setShareModalOpen] = useState(false);

  const navigate = useNavigate();
  const profileMatch = useMatch('/perfil');
  const studyMatch = useMatch('/estudo');
  const slugMatch = useMatch('/b/:slug');
  const tokenMatch = useMatch('/s/:token');
  const sharedSlug = slugMatch?.params.slug;
  const sharedToken = tokenMatch?.params.token;
  const isSharedReadOnly = mode === 'shared_readonly';

  const assistantOpen = useStudyStore((s) => s.assistantOpen);
  const setAssistantOpen = useStudyStore((s) => s.setAssistantOpen);

  const [newBookModalOpen, setNewBookModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [newBookShelfId, setNewBookShelfId] = useState<string>('');
  const [newBookTitle, setNewBookTitle] = useState('');
  const [newBookContent, setNewBookContent] = useState('');
  const [creatingBook, setCreatingBook] = useState(false);
  const [localNotice, setLocalNotice] = useState<string | null>(null);

  useEffect(() => {
    if (sharedSlug) {
      void loadSharedLibrary('slug', sharedSlug);
    } else if (sharedToken) {
      void loadSharedLibrary('token', sharedToken);
    } else {
      void initialize();
    }
  }, [sharedSlug, sharedToken, initialize, loadSharedLibrary]);

  useEffect(() => {
    if (mode === 'authenticated') {
      void syncGamification(true);
    }
  }, [mode, syncGamification]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const currentTheme = library && catalog ? catalog.themes[library.room_theme] : null;
  const themesList = catalog ? Object.values(catalog.themes) : [];
  const isZoomedIn = Boolean(cameraFocus && cameraFocus !== 'overview');
  const focusLabel = isZoomedIn ? getCameraPreset(cameraFocus).label : null;

  const handleOpenNewBook = (preferredShelfId?: string) => {
    if (isSharedReadOnly) {
      return;
    }
    const defaultShelfId = preferredShelfId ?? library?.shelves[0]?.id ?? '';
    setNewBookShelfId(defaultShelfId);
    setNewBookTitle('');
    setNewBookContent('');
    setNewBookModalOpen(true);
  };

  const handleOpenImport = () => {
    if (mode === 'demo') {
      setAuthModalOpen(true);
      return;
    }
    setImportModalOpen(true);
  };

  const handleCreateBook = async (e: FormEvent) => {
    e.preventDefault();
    if (!newBookTitle.trim() || !library) return;
    if (mode === 'demo') {
      const created = useLibraryStore.getState().createBookInMemory({
        title: newBookTitle.trim(),
        content_md: newBookContent,
        shelf_id: newBookShelfId || null,
      });
      if (created) {
        setActiveBook(created);
      }
      setNewBookModalOpen(false);
      return;
    }
    setCreatingBook(true);
    try {
      const created = await apiClient.createBook({
        title: newBookTitle.trim(),
        content_md: newBookContent,
        shelf_id: newBookShelfId || null,
      });
      const refreshed = await apiClient.getMyLibrary();
      setLibrary(refreshed);
      setActiveBook(created);
      setNewBookModalOpen(false);
      void syncGamification(false);
    } catch (err) {
      if (isPlanLimitError(err)) {
        useLibraryStore.setState({ planLimitModal: err.payload });
        setNewBookModalOpen(false);
      } else {
        setLocalNotice(err instanceof Error ? err.message : 'Erro ao criar livro.');
      }
    } finally {
      setCreatingBook(false);
    }
  };

  const activeToast = achievementQueue[0] ?? null;

  if (studyMatch) {
    return (
      <>
        <StudyPage />
        <PomodoroWidget />
        <PlanLimitModal />
        {activeToast && (
          <div className="pointer-events-none fixed right-4 top-4 z-50">
            <AchievementToast
              achievement={activeToast}
              onDismiss={() => dismissAchievement(activeToast.key)}
            />
          </div>
        )}
      </>
    );
  }

  if (profileMatch) {
    return (
      <>
        <ProfilePage />
        {activeToast && (
          <div className="pointer-events-none fixed right-4 top-4 z-50">
            <AchievementToast
              achievement={activeToast}
              onDismiss={() => dismissAchievement(activeToast.key)}
            />
          </div>
        )}
      </>
    );
  }

  return (
    <div className="relative flex h-screen w-full flex-col overflow-hidden bg-black text-zinc-100 print:h-auto print:overflow-visible print:bg-white">
      <header className="no-print z-20 flex flex-wrap items-center justify-between gap-3 border-b border-zinc-900 bg-black/90 px-4 py-3 backdrop-blur-md sm:px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-400">
            <BookOpen className="h-4 w-4" />
          </div>
          <div>
            <h1 className="text-sm font-semibold tracking-tight text-zinc-100 sm:text-base">
              {library?.name ?? 'Biblioteca Digital 3D'}
            </h1>
            <div className="flex items-center gap-2 text-[11px] text-zinc-400">
              <span
                className={`inline-flex items-center rounded-full px-2 py-0.5 font-medium ${
                  isSharedReadOnly
                    ? 'bg-sky-500/15 text-sky-300'
                    : mode === 'demo'
                      ? 'bg-zinc-800 text-zinc-300'
                      : user?.plan_tier === 'premium'
                        ? 'bg-amber-500/15 text-amber-300'
                        : 'bg-emerald-500/15 text-emerald-300'
                }`}
              >
                {isSharedReadOnly
                  ? 'Somente leitura'
                  : mode === 'demo'
                    ? 'Modo Demo'
                    : user?.plan_tier === 'premium'
                      ? 'Plano Premium'
                      : 'Plano Gratuito'}
              </span>
              {currentTheme && <span>Tema: {currentTheme.name}</span>}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label="Buscar conhecimentos (Ctrl+K)"
            className="inline-flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-amber-500/50 hover:text-amber-200"
          >
            <Search className="h-3.5 w-3.5 text-amber-400" />
            <span>Buscar</span>
            <kbd className="hidden rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400 sm:inline">
              Ctrl+K
            </kbd>
          </button>

          {isSharedReadOnly ? (
            <button
              type="button"
              onClick={() => navigate('/')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-zinc-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Ir para minha biblioteca
            </button>
          ) : mode === 'authenticated' && user ? (
            <>
              <button
                type="button"
                onClick={() => navigate('/estudo')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-amber-500/50 hover:text-amber-200"
              >
                <Brain className="h-3.5 w-3.5 text-amber-400" />
                Estudar
              </button>
              <button
                type="button"
                data-testid="assistant-toggle-button"
                onClick={() => setAssistantOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-amber-500/50 hover:text-amber-200"
              >
                <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                IA
              </button>
              <button
                type="button"
                onClick={() => setShareModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-amber-500/50 hover:text-amber-200"
              >
                <Share2 className="h-3.5 w-3.5 text-amber-400" />
                Compartilhar
              </button>
              <button
                type="button"
                onClick={() => navigate('/perfil')}
                className="inline-flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-xs text-zinc-200 transition hover:border-amber-500/50 hover:bg-zinc-900"
              >
                <span
                  className={`flex h-6 w-6 items-center justify-center overflow-hidden rounded-full bg-zinc-800 ring-2 ${getEloRingClass(user.elo?.key)}`}
                >
                  {user.avatar_url ? (
                    <img
                      src={user.avatar_url}
                      alt={user.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <User className="h-3.5 w-3.5 text-zinc-400" />
                  )}
                </span>
                <span className="hidden sm:inline">{user.name}</span>
                {user.elo && (
                  <span className="hidden md:inline-flex">
                    <EloBadge elo={user.elo} level={user.level ?? 1} size="sm" />
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => void logout()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-zinc-800"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sair
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400"
            >
              <LogIn className="h-3.5 w-3.5" />
              Entrar
            </button>
          )}
        </div>
      </header>

      <main className="no-print relative flex-1 overflow-hidden bg-black">
        {/* Top floating notices */}
        <div className="pointer-events-none absolute inset-x-0 top-3 z-20 flex flex-col items-center gap-2 px-4">
          {!isSharedReadOnly && (
            <div className="pointer-events-auto w-full max-w-4xl">
              <DemoBanner />
            </div>
          )}

          {isSharedReadOnly && library && (
            <div className="pointer-events-auto flex w-full max-w-4xl items-center justify-between gap-3 rounded-xl border border-sky-500/30 bg-zinc-950/90 px-4 py-2 text-xs text-sky-200 backdrop-blur-md">
              <span>
                Visualizando <strong>{library.name}</strong> em modo somente leitura.
              </span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="pointer-events-auto flex w-full max-w-4xl items-center justify-between gap-3 rounded-xl border border-red-500/30 bg-red-950/80 px-4 py-2.5 text-xs text-red-200 backdrop-blur-md"
            >
              <span>{error}</span>
              <button
                type="button"
                onClick={clearError}
                className="rounded-md px-2 py-1 text-red-300 hover:bg-red-500/20"
              >
                Fechar
              </button>
            </div>
          )}

          {localNotice && (
            <div className="pointer-events-auto flex w-full max-w-4xl items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-zinc-950/90 px-4 py-2.5 text-xs text-amber-200 backdrop-blur-md">
              <span>{localNotice}</span>
              <button
                type="button"
                onClick={() => setLocalNotice(null)}
                className="rounded-md px-2 py-1 text-amber-300 hover:bg-amber-500/20"
              >
                Fechar
              </button>
            </div>
          )}
        </div>

        {/* 3D Isometric Scene */}
        {loading && !library ? (
          <div className="flex h-full w-full items-center justify-center bg-black">
            <p className="text-sm text-zinc-400">Carregando biblioteca...</p>
          </div>
        ) : library ? (
          <LibraryCanvas
            onOpenShelfDrawer={(shelfId) => {
              setShelfDrawerInitialId(shelfId);
              setShelfDrawerOpen(true);
              setCustomizerOpen(false);
            }}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-black">
            <p className="text-sm text-zinc-500">
              Não foi possível carregar os dados iniciais da biblioteca.
            </p>
          </div>
        )}

        {/* Bottom Floating HUD */}
        {library && (
          <div className="pointer-events-none absolute inset-x-0 bottom-5 z-20 flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6">
            <div className="pointer-events-auto flex flex-wrap items-center gap-2">
              {isZoomedIn && (
                <>
                  <button
                    type="button"
                    onClick={() => setCameraFocus('overview')}
                    className="inline-flex items-center gap-2 rounded-xl border border-amber-500/40 bg-zinc-950/90 px-3.5 py-2 text-xs font-medium text-amber-200 shadow-lg backdrop-blur-md transition hover:border-amber-400 hover:bg-zinc-900"
                  >
                    <Maximize2 className="h-3.5 w-3.5 text-amber-400" />
                    Vista Geral
                    {focusLabel && (
                      <span className="hidden text-[11px] text-zinc-400 sm:inline">
                        · {focusLabel}
                      </span>
                    )}
                  </button>
                  <div className="inline-flex items-center rounded-xl border border-zinc-700 bg-zinc-950/90 p-0.5 shadow-lg backdrop-blur-md">
                    <button
                      type="button"
                      onClick={() => setZoomMultiplier(zoomMultiplier - 0.35)}
                      disabled={zoomMultiplier <= 0.9}
                      aria-label="Diminuir zoom"
                      className="rounded-lg p-1.5 text-zinc-200 transition hover:bg-zinc-800 disabled:opacity-35"
                    >
                      <ZoomOut className="h-3.5 w-3.5" />
                    </button>
                    <span className="px-1.5 text-[11px] font-medium tabular-nums text-zinc-300">
                      {zoomMultiplier.toFixed(1)}×
                    </span>
                    <button
                      type="button"
                      onClick={() => setZoomMultiplier(zoomMultiplier + 0.35)}
                      disabled={zoomMultiplier >= 3.45}
                      aria-label="Aumentar zoom"
                      className="rounded-lg p-1.5 text-zinc-200 transition hover:bg-zinc-800 disabled:opacity-35"
                    >
                      <ZoomIn className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {cameraFocus?.startsWith('wall_') && (
                    <button
                      type="button"
                      onClick={() => {
                        const focusedItem = library.room_items.find(
                          (item) => item.slot_key === cameraFocus,
                        );
                        const firstShelf = focusedItem
                          ? library.shelves.find(
                              (s) => s.room_item_id === focusedItem.id,
                            )
                          : undefined;
                        setShelfDrawerInitialId(firstShelf?.id ?? null);
                        setShelfDrawerOpen(true);
                        setCustomizerOpen(false);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-950/90 px-3 py-2 text-xs font-medium text-zinc-100 shadow-lg backdrop-blur-md transition hover:border-amber-500/50 hover:text-amber-200"
                    >
                      <Layers className="h-3.5 w-3.5 text-amber-400" />
                      Organizar estante
                    </button>
                  )}
                </>
              )}

              {!isSharedReadOnly && (
                <button
                  type="button"
                  onClick={() => {
                    setCustomizerOpen((prev) => !prev);
                    setShelfDrawerOpen(false);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950/90 px-3 py-2 text-xs font-medium text-zinc-200 shadow-lg backdrop-blur-md transition hover:border-amber-500/50 hover:text-amber-200"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 text-amber-400" />
                  Customizar
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setShelfDrawerInitialId(null);
                  setShelfDrawerOpen((prev) => !prev);
                  setCustomizerOpen(false);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950/90 px-3 py-2 text-xs font-medium text-zinc-200 shadow-lg backdrop-blur-md transition hover:border-amber-500/50 hover:text-amber-200"
              >
                <Layers className="h-3.5 w-3.5 text-amber-400" />
                Estantes
              </button>

              {!isSharedReadOnly && (
                <>
                  <button
                    type="button"
                    onClick={() => handleOpenNewBook()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950/90 px-3 py-2 text-xs font-medium text-zinc-200 shadow-lg backdrop-blur-md transition hover:border-amber-500/50 hover:text-amber-200"
                  >
                    <Plus className="h-3.5 w-3.5 text-amber-400" />
                    Novo Livro
                  </button>

                  <button
                    type="button"
                    onClick={handleOpenImport}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950/90 px-3 py-2 text-xs font-medium text-zinc-200 shadow-lg backdrop-blur-md transition hover:border-amber-500/50 hover:text-amber-200"
                  >
                    <Upload className="h-3.5 w-3.5 text-amber-400" />
                    Importar
                  </button>
                </>
              )}
            </div>

            {!isSharedReadOnly && themesList.length > 0 && (
              <div
                className={`pointer-events-auto ml-auto flex-wrap items-center gap-1.5 rounded-2xl border border-zinc-800/80 bg-zinc-950/85 p-1.5 backdrop-blur-md ${
                  isZoomedIn ? 'hidden sm:flex' : 'flex'
                }`}
              >
                <Palette className="ml-1.5 h-3.5 w-3.5 text-amber-400" />
                {themesList.map((theme) => {
                  const active = library.room_theme === theme.key;
                  return (
                    <button
                      key={theme.key}
                      type="button"
                      onClick={() => void setTheme({ room_theme: theme.key })}
                      className={`rounded-xl px-2.5 py-1 text-[11px] font-medium transition ${
                        active
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
                      }`}
                    >
                      {theme.name}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </main>

      <CustomizationDrawer
        open={customizerOpen && !isSharedReadOnly}
        onClose={() => setCustomizerOpen(false)}
      />

      <ShareModal
        open={shareModalOpen && mode === 'authenticated'}
        onClose={() => setShareModalOpen(false)}
      />

      <ShelfDrawer
        open={shelfDrawerOpen}
        initialShelfId={shelfDrawerInitialId}
        onClose={() => setShelfDrawerOpen(false)}
        onNewBook={(shelfId) => {
          setShelfDrawerOpen(false);
          handleOpenNewBook(shelfId);
        }}
      />

      {newBookModalOpen && library && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-book-title"
        >
          <div className="relative w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-950 p-6 shadow-2xl">
            <button
              type="button"
              onClick={() => setNewBookModalOpen(false)}
              aria-label="Fechar criação de livro"
              className="absolute right-4 top-4 rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            >
              <X className="h-4 w-4" />
            </button>

            <h2 id="new-book-title" className="mb-4 text-base font-semibold text-zinc-100">
              Novo Livro
            </h2>

            <form onSubmit={(e) => void handleCreateBook(e)} className="space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-400">
                  Título
                </label>
                <input
                  type="text"
                  required
                  value={newBookTitle}
                  onChange={(e) => setNewBookTitle(e.target.value)}
                  placeholder="Ex.: Notas de Arquitetura"
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 focus:border-amber-500 focus:outline-none"
                />
              </div>

              {library.shelves.length > 0 && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-400">
                    Prateleira
                  </label>
                  <CustomSelect
                    ariaLabel="Prateleira"
                    value={newBookShelfId}
                    buttonClassName="rounded-xl bg-zinc-900 px-3 py-2 text-sm"
                    options={library.shelves.map((shelf) => ({
                      value: shelf.id,
                      label: shelf.name,
                    }))}
                    onChange={setNewBookShelfId}
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-400">
                  Conteúdo inicial (opcional)
                </label>
                <textarea
                  rows={4}
                  value={newBookContent}
                  onChange={(e) => setNewBookContent(e.target.value)}
                  placeholder="Escreva uma introdução ou deixe em branco para editar depois..."
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setNewBookModalOpen(false)}
                  className="rounded-xl border border-zinc-800 px-4 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-900"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={creatingBook}
                  className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
                >
                  {creatingBook ? 'Criando...' : 'Criar Livro'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <BookOverlay />
      {!isSharedReadOnly && <PomodoroWidget />}
      {!isSharedReadOnly && (
        <AssistantDrawer
          open={assistantOpen}
          onClose={() => setAssistantOpen(false)}
        />
      )}
      <SearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
      <ImportBookModal open={importModalOpen} onClose={() => setImportModalOpen(false)} />
      <AuthModal />
      <PlanLimitModal />
      {activeToast && (
        <div className="pointer-events-none fixed right-4 top-4 z-50">
          <AchievementToast
            achievement={activeToast}
            onDismiss={() => dismissAchievement(activeToast.key)}
          />
        </div>
      )}
    </div>
  );
}

export default App;
