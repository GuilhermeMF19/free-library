import { useMemo, useRef, useState } from 'react';
import {
  Bold,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Code,
  Heading1,
  Heading2,
  Italic,
  Link2,
  List,
  Lock,
  Quote,
  Save,
  Trash2,
} from 'lucide-react';
import { apiClient, isPlanLimitError } from '../api/client';
import { useLibraryStore } from '../store/useLibraryStore';
import type { BookDetailDTO } from '../types/api';
import { renderSafeMarkdown } from '../utils/paginateMarkdown';

interface BookInlineEditorProps {
  book: BookDetailDTO;
  onSaved: (updated: BookDetailDTO) => void;
  onDeleted: () => void;
}

const SPINE_COLORS = [
  '#6b2d26',
  '#1f4e5f',
  '#2f4f3e',
  '#4a3556',
  '#7c4d25',
  '#27272a',
  '#8b2635',
  '#3b4d6b',
];

const SPINE_STYLES = [
  { key: 'classic', label: 'Clássico' },
  { key: 'minimal', label: 'Minimalista' },
  { key: 'modern', label: 'Moderno' },
  { key: 'ornate', label: 'Ornamentado' },
];

type EditorPaneMode = 'split' | 'edit' | 'preview';

export function BookInlineEditor({
  book,
  onSaved,
  onDeleted,
}: BookInlineEditorProps) {
  const mode = useLibraryStore((s) => s.mode);
  const library = useLibraryStore((s) => s.library);
  const setAuthModalOpen = useLibraryStore((s) => s.setAuthModalOpen);
  const setLibrary = useLibraryStore((s) => s.setLibrary);

  const [title, setTitle] = useState(book.title);
  const [shelfId, setShelfId] = useState(book.shelf_id);
  const [spineColor, setSpineColor] = useState(book.spine_color || '#6b2d26');
  const [spineStyle, setSpineStyle] = useState(book.spine_style || 'classic');
  const [contentMd, setContentMd] = useState(book.content_md);
  const [paneMode, setPaneMode] = useState<EditorPaneMode>('edit');
  const [detailsOpen, setDetailsOpen] = useState(false);

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const previewHtml = useMemo(() => renderSafeMarkdown(contentMd), [contentMd]);

  const insertMarkdown = (prefix: string, suffix = '', placeholder = 'texto') => {
    const el = textareaRef.current;
    if (!el) {
      setContentMd((prev) => `${prev}${prev.endsWith('\n') || !prev ? '' : '\n'}${prefix}${placeholder}${suffix}`);
      return;
    }

    const start = el.selectionStart ?? contentMd.length;
    const end = el.selectionEnd ?? contentMd.length;
    const selected = contentMd.slice(start, end) || placeholder;
    const nextValue =
      contentMd.slice(0, start) + prefix + selected + suffix + contentMd.slice(end);
    setContentMd(nextValue);

    requestAnimationFrame(() => {
      el.focus();
      const cursorStart = start + prefix.length;
      const cursorEnd = cursorStart + selected.length;
      el.setSelectionRange(cursorStart, cursorEnd);
    });
  };

  const handleSave = async () => {
    if (mode === 'demo') {
      setAuthModalOpen(true);
      return;
    }
    if (!title.trim()) {
      setErrorMessage('O título do livro não pode ficar vazio.');
      return;
    }

    setSaving(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const updated = await apiClient.updateBook(book.id, {
        title: title.trim(),
        content_md: contentMd,
        shelf_id: shelfId || undefined,
        spine_color: spineColor,
        spine_style: spineStyle,
      });
      const refreshed = await apiClient.getMyLibrary();
      setLibrary(refreshed);
      onSaved(updated);
      setStatusMessage('Alterações salvas com sucesso.');
    } catch (err) {
      if (isPlanLimitError(err)) {
        useLibraryStore.setState({ planLimitModal: err.payload });
      } else {
        setErrorMessage(
          err instanceof Error ? err.message : 'Não foi possível salvar o livro.',
        );
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (mode === 'demo') {
      setAuthModalOpen(true);
      return;
    }

    setDeleting(true);
    setErrorMessage(null);
    try {
      await apiClient.deleteBook(book.id);
      const refreshed = await apiClient.getMyLibrary();
      setLibrary(refreshed);
      onDeleted();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Não foi possível excluir o livro.',
      );
      setDeleting(false);
    }
  };

  return (
    <div className="flex h-full flex-col gap-3 overflow-hidden">
      {mode === 'demo' && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 shrink-0 text-amber-400" />
            <span>
              Modo Demo: faça login ou crie uma conta para salvar edições ou excluir livros.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className="rounded-lg bg-amber-500 px-3 py-1 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400"
          >
            Entrar / Criar conta
          </button>
        </div>
      )}

      {/* Collapsible Metadata bar */}
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/70">
        <button
          type="button"
          onClick={() => setDetailsOpen((prev) => !prev)}
          className="flex w-full items-center justify-between px-3 py-2 text-left text-xs font-medium text-zinc-300 hover:text-zinc-100"
        >
          <span>Detalhes do livro (Título, Prateleira, Lombada)</span>
          {detailsOpen ? (
            <ChevronUp className="h-4 w-4 text-zinc-400" />
          ) : (
            <ChevronDown className="h-4 w-4 text-zinc-400" />
          )}
        </button>

        {detailsOpen && (
          <div className="grid grid-cols-1 gap-2.5 border-t border-zinc-800/80 p-3 md:grid-cols-12">
        <div className="md:col-span-5">
          <label className="mb-1 block text-[11px] font-medium text-zinc-400">
            Título
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-100 focus:border-amber-500 focus:outline-none"
          />
        </div>

        <div className="md:col-span-3">
          <label className="mb-1 block text-[11px] font-medium text-zinc-400">
            Prateleira
          </label>
          <select
            value={shelfId}
            onChange={(e) => setShelfId(e.target.value)}
            className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-amber-500 focus:outline-none"
          >
            {(library?.shelves ?? []).map((shelf) => (
              <option key={shelf.id} value={shelf.id}>
                {shelf.name}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2">
          <label className="mb-1 block text-[11px] font-medium text-zinc-400">
            Estilo da lombada
          </label>
          <select
            value={spineStyle}
            onChange={(e) => setSpineStyle(e.target.value)}
            className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-amber-500 focus:outline-none"
          >
            {SPINE_STYLES.map((style) => (
              <option key={style.key} value={style.key}>
                {style.label}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2">
          <label className="mb-1 block text-[11px] font-medium text-zinc-400">
            Cor da lombada
          </label>
          <div className="flex flex-wrap items-center gap-1 pt-0.5">
            {SPINE_COLORS.slice(0, 5).map((hex) => (
              <button
                key={hex}
                type="button"
                aria-label={`Cor ${hex}`}
                onClick={() => setSpineColor(hex)}
                className={`h-5 w-5 rounded-full border transition ${
                  spineColor === hex ? 'scale-110 border-amber-400' : 'border-zinc-700'
                }`}
                style={{ backgroundColor: hex }}
              />
            ))}
            <input
              type="color"
              aria-label="Cor personalizada"
              value={spineColor}
              onChange={(e) => setSpineColor(e.target.value)}
              className="h-5 w-6 cursor-pointer rounded border border-zinc-700 bg-transparent p-0"
            />
          </div>
        </div>
          </div>
        )}
      </div>

      {/* Obsidian-style Markdown Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/80 px-2.5 py-1.5">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            title="Título H1"
            onClick={() => insertMarkdown('# ', '', 'Título')}
            className="rounded-lg p-1.5 text-zinc-300 hover:bg-zinc-800 hover:text-amber-300"
          >
            <Heading1 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Subtítulo H2"
            onClick={() => insertMarkdown('## ', '', 'Subtítulo')}
            className="rounded-lg p-1.5 text-zinc-300 hover:bg-zinc-800 hover:text-amber-300"
          >
            <Heading2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Negrito"
            onClick={() => insertMarkdown('**', '**', 'negrito')}
            className="rounded-lg p-1.5 text-zinc-300 hover:bg-zinc-800 hover:text-amber-300"
          >
            <Bold className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Itálico"
            onClick={() => insertMarkdown('*', '*', 'itálico')}
            className="rounded-lg p-1.5 text-zinc-300 hover:bg-zinc-800 hover:text-amber-300"
          >
            <Italic className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Lista"
            onClick={() => insertMarkdown('- ', '', 'Item da lista')}
            className="rounded-lg p-1.5 text-zinc-300 hover:bg-zinc-800 hover:text-amber-300"
          >
            <List className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Checklist"
            onClick={() => insertMarkdown('- [ ] ', '', 'Tarefa')}
            className="rounded-lg p-1.5 text-zinc-300 hover:bg-zinc-800 hover:text-amber-300"
          >
            <CheckSquare className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Bloco de código"
            onClick={() => insertMarkdown('```\n', '\n```', 'código')}
            className="rounded-lg p-1.5 text-zinc-300 hover:bg-zinc-800 hover:text-amber-300"
          >
            <Code className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Citação"
            onClick={() => insertMarkdown('> ', '', 'Citação')}
            className="rounded-lg p-1.5 text-zinc-300 hover:bg-zinc-800 hover:text-amber-300"
          >
            <Quote className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Link"
            onClick={() => insertMarkdown('[', '](https://)', 'texto do link')}
            className="rounded-lg p-1.5 text-zinc-300 hover:bg-zinc-800 hover:text-amber-300"
          >
            <Link2 className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-zinc-950 p-0.5 text-[11px]">
          {(['edit', 'split', 'preview'] as EditorPaneMode[]).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setPaneMode(option)}
              className={`rounded-md px-2 py-1 font-medium transition ${
                paneMode === option
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {option === 'edit' ? 'Editor' : option === 'split' ? 'Dividido' : 'Prévia'}
            </button>
          ))}
        </div>
      </div>

      {/* Editor + Live Preview */}
      <div
        className={`grid flex-1 gap-3 overflow-hidden ${
          paneMode === 'split' ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'
        }`}
      >
        {paneMode !== 'preview' && (
          <textarea
            ref={textareaRef}
            aria-label="Conteúdo Markdown"
            value={contentMd}
            onChange={(e) => setContentMd(e.target.value)}
            placeholder="# Escreva em Markdown..."
            className="h-full w-full resize-none rounded-xl border border-zinc-800 bg-zinc-950 p-4 font-mono text-xs leading-relaxed text-zinc-100 focus:border-amber-500 focus:outline-none"
          />
        )}

        {paneMode !== 'edit' && (
          <div className="h-full overflow-y-auto rounded-xl border border-zinc-800 bg-zinc-950/90 p-5">
            <div
              className="book-prose book-prose-dark"
              dangerouslySetInnerHTML={{
                __html: previewHtml || '<p class="text-zinc-500 italic">Prévia vazia.</p>',
              }}
            />
          </div>
        )}
      </div>

      {/* Footer Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex items-center gap-2">
          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => {
                if (mode === 'demo') {
                  setAuthModalOpen(true);
                  return;
                }
                setConfirmDelete(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/30 bg-red-950/30 px-3 py-2 text-xs font-medium text-red-300 transition hover:bg-red-950/60"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Excluir livro
            </button>
          ) : (
            <div className="flex items-center gap-1.5 rounded-xl border border-red-500/40 bg-red-950/60 px-2.5 py-1.5 text-xs">
              <span className="text-red-200">Confirmar exclusão?</span>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleDelete()}
                className="rounded-lg bg-red-600 px-2.5 py-1 font-semibold text-white hover:bg-red-500 disabled:opacity-50"
              >
                {deleting ? 'Excluindo...' : 'Confirmar'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="rounded-lg px-2 py-1 text-zinc-300 hover:bg-zinc-800"
              >
                Cancelar
              </button>
            </div>
          )}

          {statusMessage && (
            <span className="text-xs text-emerald-400">{statusMessage}</span>
          )}
          {errorMessage && (
            <span role="alert" className="text-xs text-red-400">
              {errorMessage}
            </span>
          )}
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-50"
        >
          <Save className="h-3.5 w-3.5" />
          {saving ? 'Salvando...' : 'Salvar alterações'}
        </button>
      </div>
    </div>
  );
}
