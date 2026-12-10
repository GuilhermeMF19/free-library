import { Trophy, X } from 'lucide-react';
import type { AchievementDTO } from '../types/api';

interface AchievementToastProps {
  achievement: AchievementDTO;
  onDismiss: () => void;
}

export function AchievementToast({
  achievement,
  onDismiss,
}: AchievementToastProps) {
  return (
    <div
      role="status"
      className="pointer-events-auto flex w-80 items-start gap-3 rounded-xl border border-amber-500/40 bg-zinc-900/95 p-3.5 text-zinc-100 shadow-xl backdrop-blur-md"
    >
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-500/20 text-amber-400">
        <Trophy className="h-5 w-5" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-400">
          Conquista desbloqueada!
        </p>
        <p className="truncate text-sm font-semibold text-zinc-100">
          {achievement.title}
        </p>
        <p className="mt-0.5 text-xs text-zinc-400">{achievement.description}</p>
        <p className="mt-1 text-xs font-medium text-emerald-400">
          +{achievement.xp_reward} XP
        </p>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Fechar notificação"
        className="rounded-md p-1 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-200"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
