import { useState } from 'react';
import type { Editor } from '@tiptap/react';
import {
  Bold,
  CheckSquare,
  Code,
  Italic,
  Link2,
  List,
  ListOrdered,
  Quote,
  Redo2,
  SeparatorHorizontal,
  Strikethrough,
  Table,
  Undo2,
} from 'lucide-react';

interface EditorToolbarProps {
  editor: Editor | null;
}

const baseBtnClass =
  'rounded-lg p-1.5 text-zinc-300 transition hover:bg-zinc-800 hover:text-amber-300 disabled:opacity-35 disabled:pointer-events-none';
const activeBtnClass = 'bg-amber-500/20 text-amber-300';

export function EditorToolbar({ editor }: EditorToolbarProps) {
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');

  if (!editor) {
    return null;
  }

  const currentHeading = editor.isActive('heading', { level: 1 })
    ? 'h1'
    : editor.isActive('heading', { level: 2 })
      ? 'h2'
      : editor.isActive('heading', { level: 3 })
        ? 'h3'
        : 'paragraph';

  const handleStyleChange = (value: string) => {
    const chain = editor.chain().focus();
    if (value === 'h1') {
      chain.toggleHeading({ level: 1 }).run();
    } else if (value === 'h2') {
      chain.toggleHeading({ level: 2 }).run();
    } else if (value === 'h3') {
      chain.toggleHeading({ level: 3 }).run();
    } else {
      chain.setParagraph().run();
    }
  };

  const handleToggleLinkPopover = () => {
    if (!linkOpen) {
      const existingHref = (editor.getAttributes('link').href as string | undefined) ?? '';
      setLinkUrl(existingHref);
    }
    setLinkOpen((prev) => !prev);
  };

  const handleApplyLink = () => {
    const trimmed = linkUrl.trim();
    if (!trimmed) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
    } else {
      editor.chain().focus().extendMarkRange('link').setLink({ href: trimmed }).run();
    }
    setLinkOpen(false);
  };

  const handleRemoveLink = () => {
    editor.chain().focus().extendMarkRange('link').unsetLink().run();
    setLinkUrl('');
    setLinkOpen(false);
  };

  const inTable = editor.isActive('table');

  return (
    <div className="flex flex-col gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/80 px-2.5 py-1.5">
      <div className="flex flex-wrap items-center gap-1">
        {/* Undo / Redo */}
        <button
          type="button"
          aria-label="Desfazer"
          title="Desfazer"
          disabled={!editor.can().undo()}
          onClick={() => editor.chain().focus().undo().run()}
          className={baseBtnClass}
        >
          <Undo2 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          aria-label="Refazer"
          title="Refazer"
          disabled={!editor.can().redo()}
          onClick={() => editor.chain().focus().redo().run()}
          className={baseBtnClass}
        >
          <Redo2 className="h-3.5 w-3.5" />
        </button>

        <span className="mx-1 h-4 w-px bg-zinc-800" aria-hidden="true" />

        {/* Block Style Select */}
        <select
          aria-label="Estilo do texto"
          title="Estilo do texto"
          value={currentHeading}
          onChange={(e) => handleStyleChange(e.target.value)}
          className="rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-200 focus:border-amber-500 focus:outline-none"
        >
          <option value="paragraph">Texto normal</option>
          <option value="h1">Título 1</option>
          <option value="h2">Título 2</option>
          <option value="h3">Título 3</option>
        </select>

        <span className="mx-1 h-4 w-px bg-zinc-800" aria-hidden="true" />

        {/* Inline Marks */}
        <button
          type="button"
          aria-label="Negrito"
          title="Negrito"
          onClick={() => editor.chain().focus().toggleBold().run()}
          className={`${baseBtnClass} ${editor.isActive('bold') ? activeBtnClass : ''}`}
        >
          <Bold className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          aria-label="Itálico"
          title="Itálico"
          onClick={() => editor.chain().focus().toggleItalic().run()}
          className={`${baseBtnClass} ${editor.isActive('italic') ? activeBtnClass : ''}`}
        >
          <Italic className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          aria-label="Tachado"
          title="Tachado"
          onClick={() => editor.chain().focus().toggleStrike().run()}
          className={`${baseBtnClass} ${editor.isActive('strike') ? activeBtnClass : ''}`}
        >
          <Strikethrough className="h-3.5 w-3.5" />
        </button>

        <span className="mx-1 h-4 w-px bg-zinc-800" aria-hidden="true" />

        {/* Lists */}
        <button
          type="button"
          aria-label="Lista"
          title="Lista"
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          className={`${baseBtnClass} ${editor.isActive('bulletList') ? activeBtnClass : ''}`}
        >
          <List className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          aria-label="Lista numerada"
          title="Lista numerada"
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          className={`${baseBtnClass} ${editor.isActive('orderedList') ? activeBtnClass : ''}`}
        >
          <ListOrdered className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          aria-label="Checklist"
          title="Checklist"
          onClick={() => editor.chain().focus().toggleTaskList().run()}
          className={`${baseBtnClass} ${editor.isActive('taskList') ? activeBtnClass : ''}`}
        >
          <CheckSquare className="h-3.5 w-3.5" />
        </button>

        <span className="mx-1 h-4 w-px bg-zinc-800" aria-hidden="true" />

        {/* Quote & Code */}
        <button
          type="button"
          aria-label="Citação"
          title="Citação"
          onClick={() => editor.chain().focus().toggleBlockquote().run()}
          className={`${baseBtnClass} ${editor.isActive('blockquote') ? activeBtnClass : ''}`}
        >
          <Quote className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          aria-label="Bloco de código"
          title="Bloco de código"
          onClick={() => editor.chain().focus().toggleCodeBlock().run()}
          className={`${baseBtnClass} ${editor.isActive('codeBlock') ? activeBtnClass : ''}`}
        >
          <Code className="h-3.5 w-3.5" />
        </button>

        {/* Link */}
        <button
          type="button"
          aria-label="Link"
          title="Link"
          onClick={handleToggleLinkPopover}
          className={`${baseBtnClass} ${editor.isActive('link') || linkOpen ? activeBtnClass : ''}`}
        >
          <Link2 className="h-3.5 w-3.5" />
        </button>

        {/* Table */}
        <button
          type="button"
          aria-label="Tabela"
          title="Inserir tabela 3×3"
          onClick={() =>
            editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
          }
          className={`${baseBtnClass} ${inTable ? activeBtnClass : ''}`}
        >
          <Table className="h-3.5 w-3.5" />
        </button>

        {inTable && (
          <div className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => editor.chain().focus().addRowAfter().run()}
              className="rounded px-1.5 py-0.5 text-zinc-300 hover:bg-zinc-800 hover:text-amber-300"
            >
              + Linha
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().addColumnAfter().run()}
              className="rounded px-1.5 py-0.5 text-zinc-300 hover:bg-zinc-800 hover:text-amber-300"
            >
              + Coluna
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().deleteTable().run()}
              className="rounded px-1.5 py-0.5 text-red-300 hover:bg-red-950/60"
            >
              Excluir tabela
            </button>
          </div>
        )}

        <span className="mx-1 h-4 w-px bg-zinc-800" aria-hidden="true" />

        {/* Page Break */}
        <button
          type="button"
          aria-label="Quebra de página"
          title="Quebra de página (Ctrl+Enter)"
          onClick={() => editor.chain().focus().setPageBreak().run()}
          className={`inline-flex items-center gap-1.5 px-2 text-xs ${baseBtnClass}`}
        >
          <SeparatorHorizontal className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Quebra de página</span>
        </button>
      </div>

      {linkOpen && (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-zinc-800/80 pt-1.5">
          <input
            type="url"
            aria-label="URL do link"
            placeholder="https://exemplo.com"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleApplyLink();
              } else if (e.key === 'Escape') {
                setLinkOpen(false);
              }
            }}
            className="min-w-[180px] flex-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-xs text-zinc-100 focus:border-amber-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={handleApplyLink}
            className="rounded-lg bg-amber-500 px-2.5 py-1 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
          >
            Aplicar
          </button>
          <button
            type="button"
            onClick={handleRemoveLink}
            className="rounded-lg border border-zinc-700 px-2.5 py-1 text-xs text-zinc-300 hover:bg-zinc-800"
          >
            Remover
          </button>
        </div>
      )}
    </div>
  );
}
