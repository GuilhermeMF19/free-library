import { useEffect } from 'react';
import { BookOpen, LogIn, LogOut, Palette, User } from 'lucide-react';
import { AuthModal } from './components/AuthModal';
import { DemoBanner } from './components/DemoBanner';
import { PlanLimitModal } from './components/PlanLimitModal';
import { useLibraryStore } from './store/useLibraryStore';

export function App() {
  const mode = useLibraryStore((s) => s.mode);
  const user = useLibraryStore((s) => s.user);
  const library = useLibraryStore((s) => s.library);
  const catalog = useLibraryStore((s) => s.catalog);
  const loading = useLibraryStore((s) => s.loading);
  const error = useLibraryStore((s) => s.error);
  const initialize = useLibraryStore((s) => s.initialize);
  const logout = useLibraryStore((s) => s.logout);
  const setTheme = useLibraryStore((s) => s.setTheme);
  const setAuthModalOpen = useLibraryStore((s) => s.setAuthModalOpen);
  const clearError = useLibraryStore((s) => s.clearError);

  useEffect(() => {
    void initialize();
  }, [initialize]);

  const currentTheme = library && catalog ? catalog.themes[library.room_theme] : null;
  const themesList = catalog ? Object.values(catalog.themes) : [];

  return (
    <div className="relative flex min-h-screen w-full flex-col bg-black text-zinc-100">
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

      <main className="relative flex flex-1 flex-col items-center justify-center p-4 sm:p-6">
        <div className="mb-4 w-full max-w-4xl">
          <DemoBanner />
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 flex w-full max-w-4xl items-center justify-between gap-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-200"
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

        <section className="flex w-full max-w-4xl flex-1 flex-col items-center justify-center rounded-2xl border border-zinc-900 bg-zinc-950/50 p-6 text-center">
          {loading && !library ? (
            <p className="text-sm text-zinc-400">Carregando biblioteca...</p>
          ) : library ? (
            <div className="w-full max-w-xl space-y-5">
              <div className="space-y-1.5">
                <p className="text-xs font-medium uppercase tracking-widest text-amber-400/90">
                  Ambiente 3D Isométrico
                </p>
                <h2 className="text-xl font-semibold text-zinc-100">
                  {library.name}
                </h2>
                <p className="text-sm text-zinc-400">
                  {library.books.length} livro(s) em {library.shelves.length} prateleira(s) ·{' '}
                  {library.room_items.length} item(ns) posicionado(s) no cômodo
                </p>
              </div>

              {themesList.length > 0 && (
                <div className="space-y-2 rounded-2xl border border-zinc-800/80 bg-zinc-900/40 p-4">
                  <p className="flex items-center justify-center gap-1.5 text-xs font-medium text-zinc-300">
                    <Palette className="h-3.5 w-3.5 text-amber-400" />
                    Prévia rápida de temas
                  </p>
                  <div className="flex flex-wrap justify-center gap-2">
                    {themesList.map((theme) => {
                      const active = library.room_theme === theme.key;
                      return (
                        <button
                          key={theme.key}
                          type="button"
                          onClick={() => void setTheme({ room_theme: theme.key })}
                          className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                            active
                              ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                              : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700'
                          }`}
                        >
                          {theme.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <p className="text-sm text-zinc-500">
              Não foi possível carregar os dados iniciais da biblioteca.
            </p>
          )}
        </section>
      </main>

      <AuthModal />
      <PlanLimitModal />
    </div>
  );
}

export default App;
