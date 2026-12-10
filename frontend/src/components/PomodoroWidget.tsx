import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Timer, X } from 'lucide-react';
import { apiClient } from '../api/client';
import { useLibraryStore } from '../store/useLibraryStore';
import { useStudyStore } from '../store/useStudyStore';

function formatClock(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function playSoftChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(528, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.6);
  } catch {
    // Ignore audio context restrictions
  }
}

export function PomodoroWidget() {
  const mode = useLibraryStore((s) => s.mode);
  const activeBook = useLibraryStore((s) => s.activeBook);
  const syncGamification = useLibraryStore((s) => s.syncGamification);

  const running = useStudyStore((s) => s.pomodoroRunning);
  const totalSeconds = useStudyStore((s) => s.pomodoroTotalSeconds);
  const remainingSeconds = useStudyStore((s) => s.pomodoroRemainingSeconds);
  const pomodoroBookId = useStudyStore((s) => s.pomodoroBookId);
  const completedBanner = useStudyStore((s) => s.pomodoroCompletedBanner);
  const startPomodoro = useStudyStore((s) => s.startPomodoro);
  const pausePomodoro = useStudyStore((s) => s.pausePomodoro);
  const resumePomodoro = useStudyStore((s) => s.resumePomodoro);
  const resetPomodoro = useStudyStore((s) => s.resetPomodoro);
  const tickPomodoro = useStudyStore((s) => s.tickPomodoro);
  const clearCompletedBanner = useStudyStore((s) => s.clearCompletedBanner);

  const [expanded, setExpanded] = useState(false);
  const completingRef = useRef(false);

  useEffect(() => {
    if (!running) return;
    const interval = window.setInterval(() => {
      const finished = tickPomodoro();
      if (finished && !completingRef.current) {
        completingRef.current = true;
        playSoftChime();
        const durationMinutes = Math.max(1, Math.round(totalSeconds / 60));
        const targetBookId = pomodoroBookId ?? activeBook?.id ?? null;

        if (mode === 'authenticated') {
          void apiClient
            .completePomodoro({
              duration_minutes: durationMinutes,
              book_id: targetBookId,
            })
            .then((res) => {
              useStudyStore.setState({
                pomodoroCompletedBanner: `Pomodoro concluído! +${res.gamification.xp_gained} XP`,
              });
              void syncGamification(false);
            })
            .catch(() => {
              useStudyStore.setState({
                pomodoroCompletedBanner: 'Ciclo Pomodoro concluído!',
              });
            })
            .finally(() => {
              completingRef.current = false;
            });
        } else {
          useStudyStore.setState({
            pomodoroCompletedBanner: 'Ciclo Pomodoro concluído!',
          });
          completingRef.current = false;
        }
      }
    }, 1000);

    return () => window.clearInterval(interval);
  }, [
    running,
    tickPomodoro,
    totalSeconds,
    pomodoroBookId,
    activeBook?.id,
    mode,
    syncGamification,
  ]);

  if (mode === 'shared_readonly') {
    return null;
  }

  const progressPct =
    totalSeconds > 0
      ? Math.min(100, Math.max(0, ((totalSeconds - remainingSeconds) / totalSeconds) * 100))
      : 0;

  return (
    <div
      data-testid="pomodoro-widget"
      className="no-print fixed bottom-20 left-4 z-50 flex flex-col items-start gap-2"
    >
      {completedBanner && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-zinc-950/95 px-3 py-2 text-xs text-emerald-300 shadow-xl backdrop-blur-md">
          <span>{completedBanner}</span>
          <button
            type="button"
            onClick={clearCompletedBanner}
            aria-label="Fechar aviso do Pomodoro"
            className="text-zinc-400 hover:text-zinc-200"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {expanded ? (
        <div className="w-64 rounded-2xl border border-zinc-800 bg-zinc-950/95 p-4 text-zinc-100 shadow-2xl backdrop-blur-md">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-400">
              <Timer className="h-4 w-4" />
              <span>Pomodoro</span>
            </div>
            <button
              type="button"
              onClick={() => setExpanded(false)}
              aria-label="Recolher Pomodoro"
              className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mb-2 text-center font-mono text-3xl font-bold tracking-tight text-zinc-100">
            {formatClock(remainingSeconds)}
          </div>

          <div className="mb-3 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
            <div
              className="h-full bg-amber-500 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="mb-3 flex items-center justify-center gap-2">
            {running ? (
              <button
                type="button"
                onClick={pausePomodoro}
                aria-label="Pausar"
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
              >
                <Pause className="h-3.5 w-3.5" />
                Pausar
              </button>
            ) : (
              <button
                type="button"
                onClick={() =>
                  remainingSeconds > 0 && remainingSeconds < totalSeconds
                    ? resumePomodoro()
                    : startPomodoro(Math.round(totalSeconds / 60), activeBook?.id ?? null)
                }
                aria-label={
                  remainingSeconds > 0 && remainingSeconds < totalSeconds
                    ? 'Retomar'
                    : 'Iniciar'
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
              >
                <Play className="h-3.5 w-3.5" />
                {remainingSeconds > 0 && remainingSeconds < totalSeconds
                  ? 'Retomar'
                  : 'Iniciar'}
              </button>
            )}

            <button
              type="button"
              onClick={() => resetPomodoro()}
              aria-label="Resetar"
              className="inline-flex items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Resetar
            </button>
          </div>

          <div className="flex items-center justify-between gap-1">
            {[15, 25, 50].map((mins) => (
              <button
                key={mins}
                type="button"
                onClick={() => startPomodoro(mins, activeBook?.id ?? null)}
                className="flex-1 rounded-lg border border-zinc-800 bg-zinc-900/70 py-1 text-[11px] text-zinc-300 hover:border-amber-500/50 hover:text-amber-300"
              >
                {mins}m
              </button>
            ))}
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          aria-label="Abrir Pomodoro"
          className="inline-flex items-center gap-2 rounded-full border border-zinc-800 bg-zinc-950/95 px-3.5 py-2 text-xs font-medium text-zinc-200 shadow-xl backdrop-blur-md transition hover:border-amber-500/50 hover:text-amber-300"
        >
          <Timer className={`h-3.5 w-3.5 ${running ? 'text-amber-400 animate-pulse' : 'text-zinc-400'}`} />
          <span className="font-mono">{formatClock(remainingSeconds)}</span>
        </button>
      )}
    </div>
  );
}
