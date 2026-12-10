import {
  Award,
  Crown,
  Flame,
  Gem,
  Shield,
  Sparkles,
  Star,
} from 'lucide-react';
import type { EloOut, EloTierKey } from '../types/api';

interface EloBadgeProps {
  elo: EloOut;
  level: number;
  size?: 'sm' | 'md' | 'lg';
}

const ELO_STYLES: Record<
  EloTierKey,
  { badgeClass: string; icon: typeof Shield; ringClass: string }
> = {
  iron: {
    badgeClass: 'border-zinc-500/40 bg-zinc-800/80 text-zinc-200',
    ringClass: 'ring-zinc-500/60',
    icon: Shield,
  },
  bronze: {
    badgeClass: 'border-amber-700/50 bg-amber-950/70 text-amber-300',
    ringClass: 'ring-amber-700/70',
    icon: Award,
  },
  silver: {
    badgeClass: 'border-slate-300/50 bg-slate-800/80 text-slate-200',
    ringClass: 'ring-slate-300/70',
    icon: Star,
  },
  gold: {
    badgeClass: 'border-yellow-400/50 bg-yellow-950/60 text-yellow-300',
    ringClass: 'ring-yellow-400/80',
    icon: Flame,
  },
  platinum: {
    badgeClass: 'border-cyan-400/50 bg-cyan-950/60 text-cyan-300',
    ringClass: 'ring-cyan-400/80',
    icon: Sparkles,
  },
  diamond: {
    badgeClass: 'border-blue-400/60 bg-blue-950/70 text-blue-200',
    ringClass: 'ring-blue-400/80',
    icon: Gem,
  },
  master: {
    badgeClass:
      'border-purple-400/60 bg-purple-950/70 text-purple-200 shadow-sm shadow-purple-500/30',
    ringClass: 'ring-purple-400/90',
    icon: Crown,
  },
};

export function getEloRingClass(key?: EloTierKey): string {
  return key ? ELO_STYLES[key].ringClass : ELO_STYLES.iron.ringClass;
}

export function EloBadge({ elo, level, size = 'md' }: EloBadgeProps) {
  const style = ELO_STYLES[elo.key] ?? ELO_STYLES.iron;
  const Icon = style.icon;
  const sizeClass =
    size === 'sm'
      ? 'px-2 py-0.5 text-[11px] gap-1'
      : size === 'lg'
        ? 'px-3.5 py-1.5 text-sm gap-2'
        : 'px-2.5 py-1 text-xs gap-1.5';
  const iconSize = size === 'sm' ? 'h-3 w-3' : size === 'lg' ? 'h-4 w-4' : 'h-3.5 w-3.5';

  return (
    <span
      className={`inline-flex items-center rounded-full border font-semibold ${sizeClass} ${style.badgeClass}`}
    >
      <Icon className={iconSize} aria-hidden="true" />
      <span>{elo.label}</span>
      <span className="opacity-75">Nv. {level}</span>
    </span>
  );
}
