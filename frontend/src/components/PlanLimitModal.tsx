import { useEffect } from 'react';
import { Crown, X } from 'lucide-react';
import { useLibraryStore } from '../store/useLibraryStore';

const RESOURCE_LABELS: Record<string, { singular: string; plural: string }> = {
  books: { singular: 'livro', plural: 'livros' },
  bookcases: { singular: 'estante', plural: 'estantes' },
  shelves: { singular: 'prateleira', plural: 'prateleiras' },
  furniture_items: { singular: 'móvel decorativo', plural: 'móveis decorativos' },
  themes: { singular: 'tema de ambiente', plural: 'temas de ambiente' },
  study_cards: { singular: 'card de estudo', plural: 'cards de estudo' },
  daily_ai_messages: { singular: 'mensagem diária da IA', plural: 'mensagens diárias da IA' },
};

const PLAN_LABELS: Record<string, string> = {
  free: 'Gratuito',
  premium: 'Premium',
};

export function PlanLimitModal() {
  const planLimitModal = useLibraryStore((s) => s.planLimitModal);
  const clearPlanLimitModal = useLibraryStore((s) => s.clearPlanLimitModal);

  useEffect(() => {
    if (!planLimitModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        clearPlanLimitModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [planLimitModal, clearPlanLimitModal]);

  if (!planLimitModal) {
    return null;
  }

  const labelEntry = RESOURCE_LABELS[planLimitModal.resource];
  const resourceLabel = labelEntry
    ? planLimitModal.limit === 1
      ? labelEntry.singular
      : labelEntry.plural
    : planLimitModal.resource;
  const planLabel =
    PLAN_LABELS[planLimitModal.current_plan] ?? planLimitModal.current_plan;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) clearPlanLimitModal();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="plan-limit-title"
    >
      <div className="relative w-full max-w-md rounded-2xl border border-amber-500/30 bg-zinc-950 p-6 shadow-2xl">
        <button
          type="button"
          onClick={clearPlanLimitModal}
          aria-label="Fechar aviso de limite do plano"
          className="absolute right-4 top-4 rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/15 text-amber-400">
            <Crown className="h-5 w-5" />
          </div>
          <div>
            <h2 id="plan-limit-title" className="text-base font-semibold text-zinc-100">
              Limite do Plano {planLabel} Atingido
            </h2>
            <p className="text-xs text-zinc-400">
              Plano atual: <span className="font-medium text-zinc-200">{planLabel}</span>
            </p>
          </div>
        </div>

        <p className="mb-4 text-sm leading-relaxed text-zinc-300">
          {planLimitModal.resource === 'premium_furniture' ? (
            <>
              Este móvel decorativo é{' '}
              <span className="font-semibold text-amber-300">
                exclusivo do plano Premium
              </span>
            </>
          ) : (
            <>
              Seu plano permite até{' '}
              <span className="font-semibold text-amber-300">
                {planLimitModal.limit} {resourceLabel}
              </span>
            </>
          )}
          . No plano <span className="font-semibold text-zinc-100">Premium</span> você
          desbloqueia até 300 livros, 4 estantes (16 prateleiras), todos os móveis
          decorativos e os 5 temas de biblioteca.
        </p>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={clearPlanLimitModal}
            className="rounded-xl bg-amber-500 px-4 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-amber-400"
          >
            Entendi
          </button>
        </div>
      </div>
    </div>
  );
}
