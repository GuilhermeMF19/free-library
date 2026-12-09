import { useEffect } from 'react';
import { BookOpen, LogIn, LogOut, Maximize2, Palette, User } from 'lucide-react';
import { AuthModal } from './components/AuthModal';
import { DemoBanner } from './components/DemoBanner';
import { PlanLimitModal } from './components/PlanLimitModal';
import { LibraryCanvas } from './scene/LibraryCanvas';
import { getCameraPreset } from './scene/slotLayout';
import { useLibraryStore } from './store/useLibraryStore';

export function App() {
  const mode = useLibraryStore((s) => s.mode);
  const user = useLibraryStore((s) => s.user);
  const library = useLibraryStore((s) => s.library);
  const catalog = useLibraryStore((s) => s.catalog);
  const cameraFocus = useLibraryStore((s) => s.cameraFocus);
  const loading = useLibraryStore((s) => s.loading);
  const error = useLibraryStore((s) => s.error);
  const initialize = useLibraryStore((s) => s.initialize);
  const logout = useLibraryStore((s) => s.logout);
  const setTheme = useLibraryStore((s) => s.setTheme);
  const setCameraFocus = useLibraryStore((s) => s.setCameraFocus);
  const setAuthModalOpen = useLibraryStore((s) => s.setAuthModalOpen);
  const clearError = useLibraryStore((s) => s.clearError);

  useEffect(() => {
    void initialize();
  }, [initialize]);

  const currentTheme = library && catalog ? catalog.themes[library.room_theme] : null;
  const themesList = catalog ? Object.values(catalog.themes) : [];
  const isZoomedIn = Boolean(cameraFocus && cameraFocus !== 'overview');
  const focusLabel = isZoomedIn ? getCameraPreset(cameraFocus).label : null;

  return (
    <div className="relative flex h-screen w-full flex-col overflow-hidden bg-black text-zinc-100">
      <header className="z-20 flex flex-wrap items-center justify-between gap-3 border-b border-zinc-900 bg-black/90 px-4 py-3 backdrop-blur-md sm:px-6">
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
                  mode === 'demo'
                    ? 'bg-zinc-800 text-zinc-300'
                    : user?.plan_tier === 'premium'
                      ? 'bg-amber-500/15 text-amber-300'
                      : 'bg-emerald-500/15 text-emerald-300'
                }`}
              >
                {mode === 'demo'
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
          {mode === 'authenticated' && user ? (
            <>
              <div className="hidden items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-300 sm:flex">
                <User className="h-3.5 w-3.5 text-zinc-400" />
                <span>{user.name}</span>
              </div>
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

      <main className="relative flex-1 overflow-hidden bg-black">
        {/* Top floating notices */}
        <div className="pointer-events-none absolute inset-x-0 top-3 z-20 flex flex-col items-center gap-2 px-4">
          <div className="pointer-events-auto w-full max-w-4xl">
            <DemoBanner />
          </div>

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
        </div>

        {/* 3D Isometric Scene */}
        {loading && !library ? (
          <div className="flex h-full w-full items-center justify-center bg-black">
            <p className="text-sm text-zinc-400">Carregando biblioteca...</p>
          </div>
        ) : library ? (
          <LibraryCanvas />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-black">
            <p className="text-sm text-zinc-500">
              Não foi possível carregar os dados iniciais da biblioteca.
            </p>
          </div>
        )}

        {/* Bottom HUD: Vista Geral (when zoomed) and quick theme switcher */}
        {library && (isZoomedIn || themesList.length > 0) && (
          <div className="pointer-events-none absolute inset-x-0 bottom-5 z-20 flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6">
            {isZoomedIn && (
              <button
                type="button"
                onClick={() => setCameraFocus('overview')}
                className="pointer-events-auto inline-flex items-center gap-2 rounded-xl border border-amber-500/40 bg-zinc-950/90 px-3.5 py-2 text-xs font-medium text-amber-200 shadow-lg backdrop-blur-md transition hover:border-amber-400 hover:bg-zinc-900"
              >
                <Maximize2 className="h-3.5 w-3.5 text-amber-400" />
                Vista Geral
                {focusLabel && (
                  <span className="hidden text-[11px] text-zinc-400 sm:inline">
                    · {focusLabel}
                  </span>
                )}
              </button>
            )}

            {themesList.length > 0 && (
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

      <AuthModal />
      <PlanLimitModal />
    </div>
  );
}

export default App;
