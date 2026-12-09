import { useEffect, useMemo, useRef, useState, type TouchEvent } from 'react';
import { ChevronLeft, ChevronRight, List, Pencil } from 'lucide-react';
import type { BookDetailDTO } from '../types/api';
import {
  extractToc,
  findPageIndexForSnippet,
  paginateMarkdown,
} from '../utils/paginateMarkdown';

interface BookFlipReaderProps {
  book: BookDetailDTO;
  targetPageSnippet?: string | null;
  onEditClick?: () => void;
}

export function BookFlipReader({
  book,
  targetPageSnippet,
  onEditClick,
}: BookFlipReaderProps) {
  const [tocOpen, setTocOpen] = useState(false);
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true,
  );
  const touchStartX = useRef<number | null>(null);

  const charsPerPage = isDesktop ? 1150 : 750;
  const pages = useMemo(
    () => paginateMarkdown(book.content_md, charsPerPage),
    [book.content_md, charsPerPage],
  );
  const toc = useMemo(() => extractToc(pages), [pages]);

  const initialPage = useMemo(() => {
    if (!targetPageSnippet) return 0;
    return findPageIndexForSnippet(pages, targetPageSnippet);
  }, [pages, targetPageSnippet]);

  const [currentPage, setCurrentPage] = useState(initialPage);
  const [flipDirection, setFlipDirection] = useState<'next' | 'prev' | null>(null);

  useEffect(() => {
    setCurrentPage(initialPage);
  }, [book.id, initialPage]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleResize = () => setIsDesktop(window.innerWidth >= 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const step = isDesktop ? 2 : 1;
  const leftIndex = isDesktop ? Math.floor(currentPage / 2) * 2 : currentPage;
  const rightIndex = isDesktop ? leftIndex + 1 : -1;

  const leftPage = pages[leftIndex];
  const rightPage = rightIndex >= 0 && rightIndex < pages.length ? pages[rightIndex] : null;

  const canGoPrev = leftIndex > 0;
  const canGoNext = isDesktop ? leftIndex + 2 < pages.length : leftIndex + 1 < pages.length;

  const goToPage = (targetIndex: number, direction: 'next' | 'prev') => {
    const clamped = Math.max(0, Math.min(pages.length - 1, targetIndex));
    if (clamped === currentPage) return;
    setFlipDirection(direction);
    setCurrentPage(clamped);
  };

  const handlePrev = () => {
    if (!canGoPrev) return;
    goToPage(leftIndex - step, 'prev');
  };

  const handleNext = () => {
    if (!canGoNext) return;
    goToPage(leftIndex + step, 'next');
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (canGoNext) goToPage(leftIndex + step, 'next');
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (canGoPrev) goToPage(leftIndex - step, 'prev');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    if (touchStartX.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const delta = endX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(delta) < 40) return;
    if (delta < 0 && canGoNext) {
      handleNext();
    } else if (delta > 0 && canGoPrev) {
      handlePrev();
    }
  };

  const leftFlipClass =
    flipDirection === 'prev'
      ? 'book-page-turn-prev'
      : !isDesktop && flipDirection === 'next'
        ? 'book-page-turn-next'
        : '';
  const rightFlipClass = flipDirection === 'next' ? 'book-page-turn-next' : '';

  return (
    <div className="relative flex h-full flex-col justify-between gap-3">
      {/* Reader sub-bar: TOC + quick actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="relative">
          <button
            type="button"
            onClick={() => setTocOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/90 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-amber-500/50 hover:text-amber-200"
          >
            <List className="h-3.5 w-3.5 text-amber-400" />
            Sumário ({toc.length})
          </button>

          {tocOpen && (
            <div className="absolute left-0 top-full z-20 mt-1.5 max-h-72 w-72 overflow-y-auto rounded-xl border border-zinc-800 bg-zinc-950 p-2 shadow-2xl">
              {toc.length === 0 ? (
                <p className="px-2 py-2 text-xs text-zinc-500">
                  Nenhum título Markdown encontrado neste livro.
                </p>
              ) : (
                <ul className="space-y-0.5">
                  {toc.map((entry, idx) => (
                    <li key={`${entry.pageIndex}-${idx}`}>
                      <button
                        type="button"
                        onClick={() => {
                          goToPage(
                            entry.pageIndex,
                            entry.pageIndex >= currentPage ? 'next' : 'prev',
                          );
                          setTocOpen(false);
                        }}
                        className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-zinc-300 transition hover:bg-zinc-900 hover:text-amber-300"
                        style={{ paddingLeft: `${0.5 + (entry.level - 1) * 0.6}rem` }}
                      >
                        <span className="truncate">{entry.text}</span>
                        <span className="shrink-0 text-[10px] text-zinc-500">
                          p. {entry.pageIndex + 1}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 text-xs text-zinc-400">
          {targetPageSnippet && (
            <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] text-amber-300">
              Trecho localizado na página {initialPage + 1}
            </span>
          )}
          {onEditClick && (
            <button
              type="button"
              onClick={onEditClick}
              className="inline-flex items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-900/80 px-2.5 py-1.5 text-xs text-zinc-300 transition hover:border-amber-500/40 hover:text-amber-200"
            >
              <Pencil className="h-3 w-3 text-amber-400" />
              Editar
            </button>
          )}
        </div>
      </div>

      {/* Book Spread */}
      <div
        className="book-spread-perspective relative flex-1 overflow-hidden"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        <div
          className="grid h-full grid-cols-1 overflow-hidden rounded-2xl border border-amber-950/40 shadow-[0_25px_60px_rgba(0,0,0,0.75)] md:grid-cols-2"
        >
          {/* Left / Single Page */}
          <article
            key={`left-${leftIndex}`}
            className={`book-paper-surface relative flex h-full flex-col justify-between overflow-y-auto border-b border-stone-300/60 p-6 md:border-b-0 md:border-r md:border-stone-300/70 md:p-8 ${leftFlipClass}`}
          >
            <div
              className="book-prose font-serif"
              dangerouslySetInnerHTML={{
                __html: leftPage?.html || '<p class="text-stone-400 italic">Página em branco.</p>',
              }}
            />
            <footer className="mt-6 flex items-center justify-between border-t border-stone-300/60 pt-3 text-[11px] text-stone-500">
              <span className="truncate font-medium">{book.title}</span>
              <span>
                Página {leftPage?.pageNumber ?? 1} de {pages.length}
              </span>
            </footer>
          </article>

          {/* Right Page (Desktop two-page spread) */}
          <article
            key={`right-${rightIndex}`}
            className={`book-paper-surface relative hidden h-full flex-col justify-between overflow-y-auto p-8 md:flex ${rightFlipClass}`}
          >
            {rightPage ? (
              <>
                <div
                  className="book-prose font-serif"
                  dangerouslySetInnerHTML={{
                    __html: rightPage.html || '<p class="text-stone-400 italic">Página em branco.</p>',
                  }}
                />
                <footer className="mt-6 flex items-center justify-between border-t border-stone-300/60 pt-3 text-[11px] text-stone-500">
                  <span>
                    Página {rightPage.pageNumber} de {pages.length}
                  </span>
                  <span className="uppercase tracking-wider text-stone-400">
                    {book.source_type}
                  </span>
                </footer>
              </>
            ) : (
              <div className="flex h-full items-center justify-center text-xs italic text-stone-400">
                Fim do volume
              </div>
            )}
          </article>
        </div>
      </div>

      {/* Bottom Navigation */}
      <div className="flex items-center justify-between gap-3 px-1 pt-1">
        <button
          type="button"
          onClick={handlePrev}
          disabled={!canGoPrev}
          className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-xs font-medium text-zinc-200 transition hover:border-amber-500/50 hover:text-amber-200 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronLeft className="h-4 w-4" />
          Anterior
        </button>

        <span className="text-xs text-zinc-400">
          {isDesktop && rightPage
            ? `Páginas ${leftPage.pageNumber}–${rightPage.pageNumber} de ${pages.length}`
            : `Página ${leftPage?.pageNumber ?? 1} de ${pages.length}`}
        </span>

        <button
          type="button"
          onClick={handleNext}
          disabled={!canGoNext}
          className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-xs font-medium text-zinc-200 transition hover:border-amber-500/50 hover:text-amber-200 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Próxima
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
