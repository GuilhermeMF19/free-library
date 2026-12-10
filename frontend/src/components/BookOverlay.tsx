import { useEffect, useState } from 'react';
import { BookOpen, FileText, Pencil, Sparkles, X } from 'lucide-react';
import { useLibraryStore } from '../store/useLibraryStore';
import { useStudyStore } from '../store/useStudyStore';
import { BookFlipReader } from './BookFlipReader';
import { BookInlineEditor } from './BookInlineEditor';
import { BookPdfView } from './BookPdfView';

type OverlayTab = 'read' | 'edit' | 'pdf';

export function BookOverlay() {
  const mode = useLibraryStore((s) => s.mode);
  const activeBook = useLibraryStore((s) => s.activeBook);
  const targetPageSnippet = useLibraryStore((s) => s.targetPageSnippet);
  const library = useLibraryStore((s) => s.library);
  const closeBook = useLibraryStore((s) => s.closeBook);
  const setActiveBook = useLibraryStore((s) => s.setActiveBook);
  const openAssistantWithPrompt = useStudyStore((s) => s.openAssistantWithPrompt);

  const [activeTab, setActiveTab] = useState<OverlayTab>('read');
  const isReadOnly = mode === 'shared_readonly';

  useEffect(() => {
    if (activeBook?.id) {
      setActiveTab('read');
    }
  }, [activeBook?.id]);

  useEffect(() => {
    if (isReadOnly && activeTab === 'edit') {
      setActiveTab('read');
    }
  }, [isReadOnly, activeTab]);

  useEffect(() => {
    if (!activeBook) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.key === 'Escape') {
        closeBook();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeBook, closeBook]);

  if (!activeBook) {
    return null;
  }

  const shelfName =
    library?.shelves.find((shelf) => shelf.id === activeBook.shelf_id)?.name ??
    'Prateleira';

  return (
    <div
      data-testid="book-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="book-overlay-title"
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-2 backdrop-blur-md sm:p-5 print:static print:block print:bg-white print:p-0"
    >
      <div className="flex h-full max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950/95 shadow-2xl print:block print:h-auto print:max-h-none print:max-w-none print:overflow-visible print:rounded-none print:border-none print:bg-white print:shadow-none">
        {/* Header & Mode Switcher */}
        <header className="no-print flex flex-col gap-2.5 border-b border-zinc-800 bg-zinc-950 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:px-6">
          <div className="flex items-center justify-between gap-2 sm:min-w-0 sm:flex-1">
            <div className="min-w-0 flex-1">
              <h2
                id="book-overlay-title"
                className="truncate text-sm font-semibold text-zinc-100 sm:text-base"
              >
                {activeBook.title}
              </h2>
              <p className="truncate text-[11px] text-zinc-400">
                {shelfName} · Formato {activeBook.source_type.toUpperCase()}
              </p>
            </div>
            <button
              type="button"
              onClick={closeBook}
              aria-label="Fechar livro"
              className="shrink-0 rounded-xl border border-zinc-800 p-2 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100 sm:hidden"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div
              role="tablist"
              aria-label="Modos de visualização do livro"
              className="flex flex-1 items-center gap-1 overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-900 p-1 sm:flex-initial"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'read'}
                onClick={() => setActiveTab('read')}
                className={`inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition sm:flex-initial sm:px-3 ${
                  activeTab === 'read'
                    ? 'bg-amber-500 text-zinc-950'
                    : 'text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" />
                Ler
              </button>
              {!isReadOnly && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'edit'}
                  onClick={() => setActiveTab('edit')}
                  className={`inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition sm:flex-initial sm:px-3 ${
                    activeTab === 'edit'
                      ? 'bg-amber-500 text-zinc-950'
                      : 'text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100'
                  }`}
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Editar
                </button>
              )}
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'pdf'}
                onClick={() => setActiveTab('pdf')}
                className={`inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition sm:flex-initial sm:px-3 ${
                  activeTab === 'pdf'
                    ? 'bg-amber-500 text-zinc-950'
                    : 'text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100'
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                <span className="sm:hidden">PDF</span>
                <span className="hidden sm:inline">Documento (PDF)</span>
              </button>
            </div>

            {mode === 'authenticated' && (
              <button
                type="button"
                onClick={() =>
                  openAssistantWithPrompt(
                    `Gere 3 questões de Active Recall sobre o livro "${activeBook.title}".`,
                  )
                }
                className="hidden items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-300 transition hover:bg-amber-500/20 sm:inline-flex"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Perguntar à IA
              </button>
            )}

            <button
              type="button"
              onClick={closeBook}
              aria-label="Fechar livro"
              className="hidden shrink-0 rounded-xl border border-zinc-800 p-2 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100 sm:inline-flex"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Active Tab Content */}
        <div className="flex-1 overflow-hidden p-3 sm:p-5 print:overflow-visible print:p-0">
          {activeTab === 'read' && (
            <BookFlipReader
              book={activeBook}
              targetPageSnippet={targetPageSnippet}
              onEditClick={isReadOnly ? undefined : () => setActiveTab('edit')}
            />
          )}

          {activeTab === 'edit' && (
            <BookInlineEditor
              book={activeBook}
              onSaved={(updated) => setActiveBook(updated, null)}
              onDeleted={() => closeBook()}
            />
          )}

          {activeTab === 'pdf' && <BookPdfView book={activeBook} />}
        </div>
      </div>
    </div>
  );
}
