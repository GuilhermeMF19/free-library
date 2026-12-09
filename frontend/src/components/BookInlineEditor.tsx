import { useEffect, useMemo, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import {
  ChevronDown,
  ChevronUp,
  Lock,
  Save,
  Trash2,
} from 'lucide-react';
import { apiClient, isPlanLimitError } from '../api/client';
import { useLibraryStore } from '../store/useLibraryStore';
import type { BookDetailDTO } from '../types/api';
import { CustomSelect } from './CustomSelect';
import { EditorToolbar } from './editor/EditorToolbar';
import {
  createEditorExtensions,
  getEditorMarkdown,
  normalizeMarkdownForEditor,
} from './editor/markdownBridge';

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
  const [detailsOpen, setDetailsOpen] = useState(false);

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const lastBookIdRef = useRef(book.id);

  const extensions = useMemo(
    () => createEditorExtensions('Comece a escrever seu livro aqui...'),
    [],
  );

  const editorProps = useMemo(
    () => ({
      attributes: {
        class: 'book-prose book-prose-dark min-h-full focus:outline-none',
      },
    }),
    [],
  );

  const editor = useEditor({
    extensions,
    content: normalizeMarkdownForEditor(book.content_md),
    editorProps,
  });

  useEffect(() => {
    if (lastBookIdRef.current !== book.id) {
      lastBookIdRef.current = book.id;
      setTitle(book.title);
      setShelfId(book.shelf_id);
      setSpineColor(book.spine_color || '#6b2d26');
      setSpineStyle(book.spine_style || 'classic');
      setConfirmDelete(false);
      setStatusMessage(null);
      setErrorMessage(null);
      if (editor) {
        editor.commands.setContent(normalizeMarkdownForEditor(book.content_md));
      }
    }
  }, [
    book.id,
    book.title,
    book.shelf_id,
    book.spine_color,
    book.spine_style,
    book.content_md,
    editor,
  ]);

  const handleSave = async () => {
    if (mode === 'demo') {
      setAuthModalOpen(true);
      return;
    }
    if (!title.trim()) {
      setErrorMessage('O título do livro não pode ficar vazio.');
      return;
    }

    const latestContentMd = editor ? getEditorMarkdown(editor) : book.content_md;

    setSaving(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const updated = await apiClient.updateBook(book.id, {
        title: title.trim(),
        content_md: latestContentMd,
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
              <CustomSelect
                ariaLabel="Prateleira"
                value={shelfId}
                options={(library?.shelves ?? []).map((shelf) => ({
                  value: shelf.id,
                  label: shelf.name,
                }))}
                onChange={setShelfId}
              />
            </div>

            <div className="md:col-span-2">
              <label className="mb-1 block text-[11px] font-medium text-zinc-400">
                Estilo da lombada
              </label>
              <CustomSelect
                ariaLabel="Estilo da lombada"
                value={spineStyle}
                options={SPINE_STYLES.map((style) => ({
                  value: style.key,
                  label: style.label,
                }))}
                onChange={setSpineStyle}
              />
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

      {/* Word/LibreOffice-style WYSIWYG Toolbar */}
      <EditorToolbar editor={editor} />

      {/* Visual Rich-Text Editor */}
      <div
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            editor?.commands.focus();
          }
        }}
        className="flex-1 cursor-text overflow-y-auto rounded-xl border border-zinc-800 bg-zinc-950/90 p-5 focus-within:border-amber-500/60"
      >
        <EditorContent editor={editor} className="h-full" />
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
