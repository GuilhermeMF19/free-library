import { useEffect, useState, type FormEvent } from 'react';
import { BookOpen, Send, Sparkles, X } from 'lucide-react';
import { apiClient, isPlanLimitError } from '../api/client';
import { useLibraryStore } from '../store/useLibraryStore';
import { useStudyStore } from '../store/useStudyStore';

interface AssistantDrawerProps {
  open: boolean;
  onClose: () => void;
}

export function AssistantDrawer({ open, onClose }: AssistantDrawerProps) {
  const mode = useLibraryStore((s) => s.mode);
  const library = useLibraryStore((s) => s.library);
  const activeBook = useLibraryStore((s) => s.activeBook);
  const setActiveBook = useLibraryStore((s) => s.setActiveBook);

  const chatMessages = useStudyStore((s) => s.chatMessages);
  const appendChatMessage = useStudyStore((s) => s.appendChatMessage);
  const startPomodoro = useStudyStore((s) => s.startPomodoro);
  const initialPrompt = useStudyStore((s) => s.assistantInitialPrompt);
  const clearInitialPrompt = useStudyStore((s) => s.clearAssistantInitialPrompt);

  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open && initialPrompt) {
      setInput(initialPrompt);
      clearInitialPrompt();
    }
  }, [open, initialPrompt, clearInitialPrompt]);

  if (!open || mode === 'shared_readonly') {
    return null;
  }

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    if (mode === 'demo') {
      setError('Faça login para conversar com o assistente de estudos gratuito.');
      return;
    }

    setError(null);
    const userMsgId = `u-${Date.now()}`;
    appendChatMessage({ id: userMsgId, role: 'user', content: trimmed });
    setInput('');
    setSending(true);

    try {
      const history = chatMessages.slice(-6).map((m) => ({
        role: m.role,
        content: m.content,
      }));
      const res = await apiClient.assistantChat({
        message: trimmed,
        book_id: activeBook?.id ?? null,
        history,
      });

      appendChatMessage({
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: res.reply,
        citations: res.citations,
        toolResults: res.tool_results,
      });

      if (res.client_action?.type === 'START_POMODORO') {
        startPomodoro(res.client_action.minutes, res.client_action.book_id);
      }
    } catch (err) {
      if (isPlanLimitError(err)) {
        useLibraryStore.setState({ planLimitModal: err.payload });
      } else {
        setError(err instanceof Error ? err.message : 'Erro ao consultar assistente.');
      }
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  const handleOpenCitation = async (bookId: string) => {
    if (mode !== 'authenticated') return;
    try {
      const book = await apiClient.getBook(bookId);
      setActiveBook(book, null);
    } catch {
      const summary = library?.books.find((b) => b.id === bookId);
      if (summary) {
        setError(`Abra "${summary.title}" na estante para visualizar.`);
      }
    }
  };

  return (
    <aside
      data-testid="assistant-drawer"
      aria-label="Assistente de Estudos IA"
      className="no-print fixed inset-y-0 right-0 z-40 flex w-full max-w-md flex-col border-l border-zinc-800 bg-zinc-950/95 text-zinc-100 shadow-2xl backdrop-blur-md"
    >
      <header className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-400">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">Assistente Second Brain</h2>
            <p className="text-[11px] text-zinc-400">
              RAG na sua biblioteca · 100% gratuito
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar assistente"
          className="rounded-xl border border-zinc-800 p-2 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
        >
          <X className="h-4 w-4" />
        </button>
      </header>

      <div className="flex flex-wrap gap-1.5 border-b border-zinc-900 px-4 py-2.5">
        <button
          type="button"
          onClick={() => void sendMessage('Explique o capítulo principal do livro aberto')}
          className="rounded-full border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-[11px] text-zinc-300 hover:border-amber-500/50 hover:text-amber-300"
        >
          Explicar este capítulo
        </button>
        <button
          type="button"
          onClick={() => void sendMessage('Crie 3 questões de revisão sobre este livro')}
          className="rounded-full border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-[11px] text-zinc-300 hover:border-amber-500/50 hover:text-amber-300"
        >
          Criar 3 questões
        </button>
        <button
          type="button"
          onClick={() => void sendMessage('Inicie um Pomodoro de 25 minutos')}
          className="rounded-full border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-[11px] text-zinc-300 hover:border-amber-500/50 hover:text-amber-300"
        >
          Pomodoro 25m
        </button>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {chatMessages.length === 0 && (
          <div className="rounded-2xl border border-zinc-800/80 bg-zinc-900/50 p-4 text-xs text-zinc-400">
            Pergunte sobre qualquer nota da sua biblioteca, peça para gerar cards de Active Recall
            ou iniciar um Pomodoro.
          </div>
        )}

        {chatMessages.map((msg) => (
          <div
            key={msg.id}
            className={`flex flex-col gap-1.5 ${
              msg.role === 'user' ? 'items-end' : 'items-start'
            }`}
          >
            <div
              className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                msg.role === 'user'
                  ? 'bg-amber-500 text-zinc-950 font-medium'
                  : 'border border-zinc-800 bg-zinc-900 text-zinc-200'
              }`}
            >
              {msg.content}
            </div>

            {msg.toolResults && msg.toolResults.length > 0 && (
              <div className="flex max-w-[88%] flex-col gap-1">
                {msg.toolResults.map((tr, idx) => (
                  <div
                    key={`${tr.tool}-${idx}`}
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] ${
                      tr.ok
                        ? 'border-emerald-500/30 bg-emerald-950/30 text-emerald-200'
                        : 'border-red-500/30 bg-red-950/30 text-red-200'
                    }`}
                  >
                    <span className="font-mono font-semibold">{tr.tool}</span>: {tr.message}
                  </div>
                ))}
              </div>
            )}

            {msg.citations && msg.citations.length > 0 && (
              <div className="flex max-w-[88%] flex-wrap gap-1.5">
                {msg.citations.map((cit, idx) => (
                  <button
                    key={`${cit.book_id}-${idx}`}
                    type="button"
                    onClick={() => void handleOpenCitation(cit.book_id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900/80 px-2 py-1 text-[11px] text-amber-300 hover:border-amber-500/50"
                  >
                    <BookOpen className="h-3 w-3" />
                    <span>{cit.title}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}

        {sending && (
          <div className="text-xs text-zinc-400">Pensando com base na sua biblioteca...</div>
        )}
        {error && (
          <div className="rounded-xl border border-red-500/30 bg-red-950/60 px-3 py-2 text-xs text-red-200">
            {error}
          </div>
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-t border-zinc-800 bg-zinc-950 p-3"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Pergunte sobre seus livros..."
          className="flex-1 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          aria-label="Enviar mensagem"
          className="inline-flex items-center justify-center rounded-xl bg-amber-500 p-2 text-zinc-950 transition hover:bg-amber-400 disabled:opacity-50"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </aside>
  );
}
