import { useState, type FormEvent } from 'react';
import { BookOpen, KeyRound, Loader2, Sparkles, X } from 'lucide-react';
import { ApiError } from '../api/client';
import { useLibraryStore } from '../store/useLibraryStore';

const EVALUATOR_EMAIL = 'demo-premium@biblioteca.local';
const EVALUATOR_PASSWORD = 'BibliotecaDemo2026!';

export function AuthModal() {
  const authModalOpen = useLibraryStore((s) => s.authModalOpen);
  const setAuthModalOpen = useLibraryStore((s) => s.setAuthModalOpen);
  const login = useLibraryStore((s) => s.login);
  const register = useLibraryStore((s) => s.register);

  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [libraryName, setLibraryName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  if (!authModalOpen) {
    return null;
  }

  const handleClose = () => {
    if (submitting) return;
    setLocalError(null);
    setAuthModalOpen(false);
  };

  const handleFillEvaluator = () => {
    setTab('login');
    setEmail(EVALUATOR_EMAIL);
    setPassword(EVALUATOR_PASSWORD);
    setLocalError(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLocalError(null);
    setSubmitting(true);
    try {
      if (tab === 'login') {
        await login(email.trim(), password);
      } else {
        await register({
          email: email.trim(),
          password,
          name: name.trim(),
          library_name: libraryName.trim() || undefined,
        });
      }
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          setLocalError('E-mail ou senha inválidos.');
        } else if (err.status === 409) {
          setLocalError('Este e-mail já está cadastrado.');
        } else {
          setLocalError(err.detail || 'Não foi possível concluir a autenticação.');
        }
      } else {
        setLocalError('Erro de conexão ao autenticar.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="relative w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-950 p-6 shadow-2xl">
        <button
          type="button"
          onClick={handleClose}
          aria-label="Fechar janela de autenticação"
          className="absolute right-4 top-4 rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-400">
            <BookOpen className="h-5 w-5" />
          </div>
          <div>
            <h2 id="auth-modal-title" className="text-lg font-semibold text-zinc-100">
              {tab === 'login' ? 'Entrar na Biblioteca' : 'Criar Conta Gratuita'}
            </h2>
            <p className="text-xs text-zinc-400">
              Salve seus livros, estantes personalizadas e notas em Markdown.
            </p>
          </div>
        </div>

        <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl border border-zinc-800 bg-zinc-900/70 p-1">
          <button
            type="button"
            onClick={() => {
              setTab('login');
              setLocalError(null);
            }}
            className={`rounded-lg py-2 text-sm font-medium transition ${
              tab === 'login'
                ? 'bg-zinc-800 text-zinc-100 shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Entrar
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('register');
              setLocalError(null);
            }}
            className={`rounded-lg py-2 text-sm font-medium transition ${
              tab === 'register'
                ? 'bg-zinc-800 text-zinc-100 shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Criar Conta
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {tab === 'register' && (
            <>
              <div>
                <label
                  htmlFor="auth-name"
                  className="mb-1.5 block text-xs font-medium text-zinc-300"
                >
                  Seu nome
                </label>
                <input
                  id="auth-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex.: Maria Oliveira"
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500/60 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="auth-library-name"
                  className="mb-1.5 block text-xs font-medium text-zinc-300"
                >
                  Nome da biblioteca (opcional)
                </label>
                <input
                  id="auth-library-name"
                  type="text"
                  value={libraryName}
                  onChange={(e) => setLibraryName(e.target.value)}
                  placeholder="Minha Biblioteca"
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500/60 focus:outline-none"
                />
              </div>
            </>
          )}

          <div>
            <label
              htmlFor="auth-email"
              className="mb-1.5 block text-xs font-medium text-zinc-300"
            >
              E-mail
            </label>
            <input
              id="auth-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="voce@exemplo.com"
              className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500/60 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="auth-password"
              className="mb-1.5 block text-xs font-medium text-zinc-300"
            >
              Senha
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={tab === 'register' ? 6 : 1}
              autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={tab === 'register' ? 'Mínimo de 6 caracteres' : 'Sua senha'}
              className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500/60 focus:outline-none"
            />
          </div>

          {localError && (
            <div
              role="alert"
              className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300"
            >
              {localError}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Processando...
              </>
            ) : tab === 'login' ? (
              <>
                <KeyRound className="h-4 w-4" />
                Entrar
              </>
            ) : (
              'Criar minha biblioteca'
            )}
          </button>
        </form>

        <div className="mt-5 rounded-xl border border-zinc-800/80 bg-zinc-900/50 p-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <p className="flex items-center gap-1.5 text-xs font-medium text-amber-300">
                <Sparkles className="h-3.5 w-3.5" />
                Conta avaliadora Premium
              </p>
              <p className="text-[11px] leading-relaxed text-zinc-400">
                Use <span className="font-mono text-zinc-200">{EVALUATOR_EMAIL}</span>{' '}
                para testar temas, múltiplas estantes e importação completa.
              </p>
            </div>
            <button
              type="button"
              onClick={handleFillEvaluator}
              className="shrink-0 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-medium text-amber-300 transition hover:bg-amber-500/20"
            >
              Preencher
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
