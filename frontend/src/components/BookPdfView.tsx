import { useMemo } from 'react';
import { Printer } from 'lucide-react';
import type { BookDetailDTO } from '../types/api';
import { paginateMarkdown } from '../utils/paginateMarkdown';

interface BookPdfViewProps {
  book: BookDetailDTO;
}

export function BookPdfView({ book }: BookPdfViewProps) {
  const pages = useMemo(() => paginateMarkdown(book.content_md, 1750), [book.content_md]);

  return (
    <div className="flex h-full flex-col gap-3 overflow-hidden print:block print:h-auto print:overflow-visible">
      <div className="no-print flex flex-wrap items-center justify-between gap-2 px-1">
        <p className="text-xs text-zinc-400">
          Visualização editorial em formato A4 ({pages.length}{' '}
          {pages.length === 1 ? 'página' : 'páginas'})
        </p>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400"
        >
          <Printer className="h-3.5 w-3.5" />
          Imprimir / Salvar PDF
        </button>
      </div>

      <div className="pdf-print-root flex-1 space-y-6 overflow-y-auto rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 sm:p-8">
        {pages.map((page) => (
          <article
            key={page.pageNumber}
            className="pdf-a4-page mx-auto flex min-h-[297mm] w-full max-w-[210mm] flex-col justify-between rounded-md border border-stone-300 bg-white p-10 text-zinc-900 shadow-xl sm:p-14"
          >
            <div>
              {page.pageNumber === 1 && (
                <header className="mb-6 border-b border-stone-300 pb-4">
                  <p className="font-sans text-[10px] font-semibold uppercase tracking-widest text-stone-500">
                    Biblioteca Digital 3D · Documento ({book.source_type.toUpperCase()})
                  </p>
                  <h1 className="mt-1 font-serif text-2xl font-bold text-zinc-950">
                    {book.title}
                  </h1>
                </header>
              )}

              <div
                className="book-prose font-serif"
                dangerouslySetInnerHTML={{
                  __html: page.html || '<p class="text-stone-400 italic">Página em branco.</p>',
                }}
              />
            </div>

            <footer className="mt-10 flex items-center justify-between border-t border-stone-200 pt-3 font-sans text-[11px] text-stone-500">
              <span className="truncate">{book.title}</span>
              <span>
                Página {page.pageNumber} de {pages.length}
              </span>
            </footer>
          </article>
        ))}
      </div>
    </div>
  );
}
