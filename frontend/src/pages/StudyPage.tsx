import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Brain,
  Calendar,
  Download,
  Mail,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { apiClient, isPlanLimitError } from '../api/client';
import { useLibraryStore } from '../store/useLibraryStore';
import type {
  PomodoroSummaryDTO,
  StudyCardDTO,
  StudyPreferencesDTO,
} from '../types/api';
import { buildGoogleCalendarReviewUrl } from '../utils/googleCalendarLink';

const QUALITY_OPTIONS = [
  { quality: 0, label: 'Errei', hint: '1 dia', cls: 'border-red-500/40 bg-red-950/50 text-red-200 hover:bg-red-900/60' },
  { quality: 3, label: 'Difícil', hint: 'Curto', cls: 'border-amber-500/40 bg-amber-950/40 text-amber-200 hover:bg-amber-900/50' },
  { quality: 4, label: 'Bom', hint: 'Normal', cls: 'border-emerald-500/40 bg-emerald-950/40 text-emerald-200 hover:bg-emerald-900/50' },
  { quality: 5, label: 'Fácil', hint: 'Longo', cls: 'border-sky-500/40 bg-sky-950/40 text-sky-200 hover:bg-sky-900/50' },
] as const;

export function StudyPage() {
  const navigate = useNavigate();
  const mode = useLibraryStore((s) => s.mode);
  const storeLoading = useLibraryStore((s) => s.loading);
  const library = useLibraryStore((s) => s.library);
  const syncGamification = useLibraryStore((s) => s.syncGamification);

  const [dueCards, setDueCards] = useState<StudyCardDTO[]>([]);
  const [allCards, setAllCards] = useState<StudyCardDTO[]>([]);
  const [summary, setSummary] = useState<PomodoroSummaryDTO | null>(null);
  const [prefs, setPrefs] = useState<StudyPreferencesDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [reviewing, setReviewing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [recallInput, setRecallInput] = useState('');
  const [answerRevealed, setAnswerRevealed] = useState(false);

  const [newPrompt, setNewPrompt] = useState('');
  const [newAnswer, setNewAnswer] = useState('');
  const [selectedBookId, setSelectedBookId] = useState('');
  const [creating, setCreating] = useState(false);

  const loadStudyData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [due, all, pomo, preferences] = await Promise.all([
        apiClient.getDueStudyCards(),
        apiClient.getStudyCards(),
        apiClient.getPomodoroSummary(),
        apiClient.getStudyPreferences(),
      ]);
      setDueCards(due);
      setAllCards(all);
      setSummary(pomo);
      setPrefs(preferences);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar dados de estudo.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (mode === 'authenticated') {
      void loadStudyData();
    } else {
      setLoading(false);
    }
  }, [mode, loadStudyData]);

  const currentCard = dueCards[0] ?? null;

  const handleReview = async (quality: number) => {
    if (!currentCard || reviewing) return;
    const reviewedId = currentCard.id;
    setReviewing(true);
    try {
      await apiClient.reviewStudyCard(reviewedId, quality);
      setAnswerRevealed(false);
      setRecallInput('');
      setDueCards((prev) => prev.filter((c) => c.id !== reviewedId));
      const updatedAll = await apiClient.getStudyCards();
      setAllCards(updatedAll);
      void syncGamification(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao registrar revisão.');
    } finally {
      setReviewing(false);
    }
  };

  const handleCreateCard = async (e: FormEvent) => {
    e.preventDefault();
    if (!newPrompt.trim() || !newAnswer.trim()) return;
    setCreating(true);
    setError(null);
    try {
      await apiClient.createStudyCard({
        prompt: newPrompt.trim(),
        answer: newAnswer.trim(),
        book_id: selectedBookId || null,
        card_type: 'flashcard',
      });
      setNewPrompt('');
      setNewAnswer('');
      await loadStudyData();
    } catch (err) {
      if (isPlanLimitError(err)) {
        useLibraryStore.setState({ planLimitModal: err.payload });
      } else {
        setError(err instanceof Error ? err.message : 'Erro ao criar card.');
      }
    } finally {
      setCreating(false);
    }
  };

  const handleGenerateFromBook = async () => {
    if (!selectedBookId) return;
    setCreating(true);
    setError(null);
    try {
      await apiClient.generateBookCards(selectedBookId, 3);
      await loadStudyData();
    } catch (err) {
      if (isPlanLimitError(err)) {
        useLibraryStore.setState({ planLimitModal: err.payload });
      } else {
        setError(err instanceof Error ? err.message : 'Erro ao gerar cards do livro.');
      }
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteCard = async (cardId: string) => {
    try {
      await apiClient.deleteStudyCard(cardId);
      setAllCards((prev) => prev.filter((c) => c.id !== cardId));
      setDueCards((prev) => prev.filter((c) => c.id !== cardId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao excluir card.');
    }
  };

  const handleDownloadIcs = async (cardId: string) => {
    try {
      const blob = await apiClient.downloadCardIcs(cardId);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `revisao-${cardId}.ics`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao baixar .ics.');
    }
  };

  const handleToggleEmailReminders = async () => {
    if (!prefs) return;
    try {
      const updated = await apiClient.updateStudyPreferences({
        email_reminders_enabled: !prefs.email_reminders_enabled,
      });
      setPrefs(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar preferências.');
    }
  };

  if (storeLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-950 text-xs text-zinc-400">
        Carregando área de estudo...
      </div>
    );
  }

  if (mode !== 'authenticated') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-zinc-950 p-6 text-center text-zinc-100">
        <Brain className="h-10 w-10 text-amber-400" />
        <h1 className="text-lg font-semibold">Second Brain · Estudo & Revisão</h1>
        <p className="max-w-md text-xs text-zinc-400">
          Faça login na sua conta para criar flashcards de Active Recall, acompanhar revisões SM-2 e receber lembretes.
        </p>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Voltar para Biblioteca 3D
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <header className="border-b border-zinc-900 bg-black/80 px-4 py-4 sm:px-8">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Biblioteca 3D
            </button>
            <div className="flex items-center gap-2">
              <Brain className="h-5 w-5 text-amber-400" />
              <h1 className="text-base font-semibold sm:text-lg">
                Second Brain · Estudo & Revisão
              </h1>
            </div>
          </div>

          {prefs && (
            <button
              type="button"
              onClick={() => void handleToggleEmailReminders()}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                prefs.email_reminders_enabled
                  ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-300'
                  : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Mail className="h-3.5 w-3.5" />
              {prefs.email_reminders_enabled ? 'Lembretes SMTP: ON' : 'Lembretes SMTP: OFF'}
            </button>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 p-4 sm:p-8">
        {error && (
          <div className="rounded-xl border border-red-500/30 bg-red-950/60 px-4 py-3 text-xs text-red-200">
            {error}
          </div>
        )}

        {/* Summary Cards */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
            <p className="text-xs text-zinc-400">Vencidos hoje</p>
            <p className="mt-1 text-2xl font-bold text-amber-400">{dueCards.length}</p>
          </div>
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
            <p className="text-xs text-zinc-400">Total de cards</p>
            <p className="mt-1 text-2xl font-bold text-zinc-100">{allCards.length}</p>
          </div>
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
            <p className="text-xs text-zinc-400">Pomodoros na semana</p>
            <p className="mt-1 text-2xl font-bold text-emerald-400">
              {summary?.week_sessions ?? 0}{' '}
              <span className="text-xs font-normal text-zinc-400">
                ({summary?.week_minutes ?? 0} min)
              </span>
            </p>
          </div>
        </section>

        {/* Active Recall Session */}
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-6">
          <h2 className="mb-4 text-sm font-semibold text-zinc-200">
            Sessão de Active Recall (SM-2)
          </h2>

          {loading ? (
            <p className="text-xs text-zinc-400">Carregando fila de revisão...</p>
          ) : currentCard ? (
            <div className="space-y-4">
              {currentCard.heading_context && (
                <span className="inline-block rounded-full border border-zinc-700 bg-zinc-800 px-2.5 py-0.5 text-[11px] text-zinc-300">
                  {currentCard.heading_context}
                </span>
              )}
              <p className="text-base font-medium text-zinc-100">{currentCard.prompt}</p>

              <textarea
                rows={3}
                value={recallInput}
                onChange={(e) => setRecallInput(e.target.value)}
                placeholder="Tente escrever sua resposta de memória antes de revelar..."
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:border-amber-500 focus:outline-none"
              />

              {!answerRevealed ? (
                <button
                  type="button"
                  onClick={() => setAnswerRevealed(true)}
                  className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
                >
                  Revelar resposta
                </button>
              ) : (
                <div className="space-y-4">
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm text-zinc-200">
                    {currentCard.answer}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {QUALITY_OPTIONS.map((opt) => (
                      <button
                        key={opt.quality}
                        type="button"
                        disabled={reviewing}
                        onClick={() => void handleReview(opt.quality)}
                        className={`rounded-xl border px-3.5 py-2 text-xs font-medium transition disabled:opacity-50 ${opt.cls}`}
                      >
                        {opt.label}{' '}
                        <span className="ml-1 opacity-75">({opt.hint})</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 border-t border-zinc-800 pt-3">
                <a
                  href={buildGoogleCalendarReviewUrl(currentCard)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-300 hover:border-amber-500/50 hover:text-amber-300"
                >
                  <Calendar className="h-3.5 w-3.5" />
                  Adicionar ao Google Calendar
                </a>
                <button
                  type="button"
                  onClick={() => void handleDownloadIcs(currentCard.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-300 hover:border-amber-500/50 hover:text-amber-300"
                >
                  <Download className="h-3.5 w-3.5" />
                  Baixar .ics
                </button>
              </div>
            </div>
          ) : (
            <p className="text-xs text-zinc-400">
              Nenhum card vencido no momento. Crie novos cards abaixo ou gere a partir de um livro!
            </p>
          )}
        </section>

        {/* Create / Generate Cards */}
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-6">
          <h2 className="mb-4 text-sm font-semibold text-zinc-200">
            Criar ou Gerar Cards de Estudo
          </h2>
          <form onSubmit={handleCreateCard} className="space-y-3">
            {library && library.books.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={selectedBookId}
                  onChange={(e) => setSelectedBookId(e.target.value)}
                  aria-label="Selecionar livro"
                  className="flex-1 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100"
                >
                  <option value="">Sem vínculo com livro</option>
                  {library.books.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.title}
                    </option>
                  ))}
                </select>
                {selectedBookId && (
                  <button
                    type="button"
                    disabled={creating}
                    onClick={() => void handleGenerateFromBook()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-300 hover:bg-amber-500/20 disabled:opacity-50"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Gerar 3 cards do livro
                  </button>
                )}
              </div>
            )}

            <input
              type="text"
              value={newPrompt}
              onChange={(e) => setNewPrompt(e.target.value)}
              placeholder="Pergunta (Active Recall)"
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:border-amber-500 focus:outline-none"
            />
            <textarea
              rows={2}
              value={newAnswer}
              onChange={(e) => setNewAnswer(e.target.value)}
              placeholder="Resposta esperada"
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:border-amber-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={creating || !newPrompt.trim() || !newAnswer.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Adicionar Card
            </button>
          </form>

          {allCards.length > 0 && (
            <div className="mt-6 space-y-2 border-t border-zinc-800 pt-4">
              <h3 className="text-xs font-medium text-zinc-400">Seus cards ({allCards.length})</h3>
              <ul className="space-y-2">
                {allCards.map((card) => (
                  <li
                    key={card.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-zinc-200">{card.prompt}</p>
                      <p className="text-[11px] text-zinc-500">
                        Intervalo: {card.interval_days}d · Repetições: {card.repetitions}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteCard(card.id)}
                      aria-label={`Excluir card ${card.prompt}`}
                      className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-900 hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
