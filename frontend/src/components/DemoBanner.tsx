import { useState } from 'react';
import { LogIn, Sparkles, X } from 'lucide-react';
import { useLibraryStore } from '../store/useLibraryStore';

export function DemoBanner() {
  const mode = useLibraryStore((s) => s.mode);
  const setAuthModalOpen = useLibraryStore((s) => s.setAuthModalOpen);
  const [dismissed, setDismissed] = useState(false);

  if (mode !== 'demo' || dismissed) {
    return null;
  }

  return (
    <div
      role="status"
      className="pointer-events-auto flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/25 bg-zinc-950/90 px-4 py-2.5 text-xs text-zinc-200 shadow-lg backdrop-blur-md"
    >
      <div className="flex items-center gap-2.5">
        <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400">
          <Sparkles className="h-3.5 w-3.5" />
        </span>
        <p className="text-zinc-300">
          <span className="font-medium text-zinc-100">Modo Demonstração:</span>{' '}
          personalizações visuais são temporárias. Crie sua conta gratuita para salvar sua
          própria biblioteca e importar livros.
        </p>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setAuthModalOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400"
        >
          <LogIn className="h-3.5 w-3.5" />
          Entrar ou Criar Conta
        </button>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Ocultar aviso do modo demonstração"
          className="rounded-lg p-1 text-zinc-500 transition hover:bg-zinc-800 hover:text-zinc-200"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
