import { useEffect, useMemo, useRef, useState } from 'react';
import DOMPurify from 'dompurify';
import { BookOpen, Loader2, Search, Sparkles, X } from 'lucide-react';
import { useLibraryStore } from '../store/useLibraryStore';
import type { SearchHitDTO } from '../types/api';

const SEARCH_DEBOUNCE_MS = 250;

interface SearchModalProps {
  open: boolean;
  onClose: () => void;
}

const MATCH_TYPE_META: Record<
  SearchHitDTO['match_type'],
  { label: string; badgeClass: string }
> = {
  hybrid: {
    label: 'híbrida',
    badgeClass: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  },
  fts: {
    label: 'FTS',
    badgeClass: 'border-sky-500/40 bg-sky-500/15 text-sky-300',
  },
  vector: {
    label: 'vetorial',
    badgeClass: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
  },
};

function sanitizeHighlight(html: string): string {
  return DOMPurify.sanitize(html ?? '', {
    ALLOWED_TAGS: ['mark'],
    ALLOWED_ATTR: [],
  });
}

export function SearchModal({ open, onClose }: SearchModalProps) {
  const mode = useLibraryStore((s) => s.mode);
  const library = useLibraryStore((s) => s.library);
  const search = useLibraryStore((s) => s.search);
  const openBook = useLibraryStore((s) => s.openBook);
  const setCameraFocus = useLibraryStore((s) => s.setCameraFocus);

  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<SearchHitDTO[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const requestIdRef = useRef(0);

  const shelfById = useMemo(
    () => new Map((library?.shelves ?? []).map((shelf) => [shelf.id, shelf])),
    [library?.shelves],
  );
  const roomItemById = useMemo(
    () => new Map((library?.room_items ?? []).map((item) => [item.id, item])),
    [library?.room_items],
  );

  useEffect(() => {
    if (!open) return;
    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 0);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;

    const trimmed = query.trim();
    if (!trimmed) {
      requestIdRef.current += 1;
      setHits([]);
      setTotal(0);
      setLoading(false);
      setError(null);
      setHasSearched(false);
      return;
    }

    const currentRequestId = ++requestIdRef.current;
    setLoading(true);
    setError(null);

    const timer = window.setTimeout(() => {
      void search(trimmed, 12)
        .then((res) => {
          if (requestIdRef.current !== currentRequestId) return;
          setHits(res.hits);
          setTotal(res.total);
          setHasSearched(true);
          setLoading(false);
        })
        .catch((err: unknown) => {
          if (requestIdRef.current !== currentRequestId) return;
          setHits([]);
          setTotal(0);
          setHasSearched(true);
          setLoading(false);
          setError(
            err instanceof Error ? err.message : 'Erro ao executar a busca.',
          );
        });
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
    };
  }, [open, query, search]);

  if (!open) {
    return null;
  }

  const handleSelectHit = (hit: SearchHitDTO) => {
    const shelf = shelfById.get(hit.shelf_id);
    const roomItem = shelf ? roomItemById.get(shelf.room_item_id) : undefined;
    if (roomItem?.slot_key) {
      setCameraFocus(roomItem.slot_key);
    }
    onClose();
    void openBook(hit.book_id, sanitizeHighlight(hit.highlight));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/80 px-4 pt-16 pb-6 backdrop-blur-sm sm:pt-24"
      role="dialog"
      aria-modal="true"
      aria-label="Buscar na biblioteca"
      onClick={onClose}
    >
      <div
        className="flex max-h-[78vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input Header */}
        <div className="flex items-center gap-3 border-b border-zinc-800 px-4 py-3.5">
          <Search className="h-4 w-4 shrink-0 text-amber-400" />
          <input
            ref={inputRef}
            type="search"
            role="searchbox"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar títulos, conceitos ou trechos nos seus livros..."
            aria-label="Termo de busca"
            className="w-full bg-transparent text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
          />
          {loading && (
            <Loader2
              aria-label="Buscando"
              className="h-4 w-4 shrink-0 animate-spin text-amber-400"
            />
          )}
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Limpar busca"
              className="rounded-lg p-1 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
            >
              <X className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar busca"
            className="rounded-lg border border-zinc-800 px-2 py-1 text-[11px] font-medium text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
          >
            Esc
          </button>
        </div>

        {/* Results Body */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4">
          {!query.trim() ? (
            <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-500/25 bg-amber-500/10 text-amber-400">
                <Sparkles className="h-5 w-5" />
              </div>
              <p className="text-sm font-medium text-zinc-200">
                Busca Híbrida de Conhecimentos
              </p>
              <p className="max-w-md text-xs text-zinc-400">
                Digite termos exatos ou ideias semânticas para localizar trechos
                {mode === 'demo' ? ' no acervo de demonstração' : ' na sua biblioteca'}.
              </p>
            </div>
          ) : error ? (
            <div
              role="alert"
              className="rounded-xl border border-red-500/30 bg-red-950/60 px-4 py-3 text-xs text-red-200"
            >
              {error}
            </div>
          ) : !loading && hasSearched && hits.length === 0 ? (
            <div className="py-10 text-center text-xs text-zinc-400">
              Nenhum trecho encontrado para &ldquo;{query.trim()}&rdquo;.
            </div>
          ) : (
            <div className="space-y-2">
              {hasSearched && hits.length > 0 && (
                <p className="px-1 text-[11px] text-zinc-500">
                  {total} {total === 1 ? 'resultado encontrado' : 'resultados encontrados'}
                </p>
              )}

              <ul className="space-y-2">
                {hits.map((hit, idx) => {
                  const shelfName = shelfById.get(hit.shelf_id)?.name ?? 'Prateleira';
                  const matchMeta = MATCH_TYPE_META[hit.match_type] ?? MATCH_TYPE_META.hybrid;
                  const safeHighlight = sanitizeHighlight(hit.highlight);

                  return (
                    <li key={`${hit.book_id}-${hit.chunk_index ?? 'meta'}-${idx}`}>
                      <button
                        type="button"
                        onClick={() => handleSelectHit(hit)}
                        className="group flex w-full flex-col gap-1.5 rounded-xl border border-zinc-800/90 bg-zinc-900/50 p-3.5 text-left transition hover:border-amber-500/50 hover:bg-zinc-900"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <BookOpen className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                            <span className="truncate text-sm font-semibold text-zinc-100 group-hover:text-amber-200">
                              {hit.title}
                            </span>
                          </div>
                          <span
                            className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium ${matchMeta.badgeClass}`}
                          >
                            {matchMeta.label}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-400">
                          <span>{shelfName}</span>
                          {hit.heading_context && (
                            <>
                              <span className="text-zinc-600">·</span>
                              <span className="truncate text-zinc-400">
                                {hit.heading_context}
                              </span>
                            </>
                          )}
                        </div>

                        {safeHighlight && (
                          <p
                            className="line-clamp-3 text-xs leading-relaxed text-zinc-300 [&_mark]:rounded [&_mark]:bg-amber-500/30 [&_mark]:px-0.5 [&_mark]:text-amber-200"
                            dangerouslySetInnerHTML={{ __html: safeHighlight }}
                          />
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
