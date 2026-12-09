import { useState } from 'react';
import { type Editor, useEditorState } from '@tiptap/react';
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
  if (!editor) {
    return null;
  }

  return <EditorToolbarContent editor={editor} />;
}

function EditorToolbarContent({ editor }: { editor: Editor }) {
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');

  const state = useEditorState({
    editor,
    selector: ({ editor: activeEditor }) => ({
      canUndo: activeEditor.can().undo(),
      canRedo: activeEditor.can().redo(),
      currentHeading: activeEditor.isActive('heading', { level: 1 })
        ? 'h1'
        : activeEditor.isActive('heading', { level: 2 })
          ? 'h2'
          : activeEditor.isActive('heading', { level: 3 })
            ? 'h3'
            : 'paragraph',
      isBold: activeEditor.isActive('bold'),
      isItalic: activeEditor.isActive('italic'),
      isStrike: activeEditor.isActive('strike'),
      isBulletList: activeEditor.isActive('bulletList'),
      isOrderedList: activeEditor.isActive('orderedList'),
      isTaskList: activeEditor.isActive('taskList'),
      isBlockquote: activeEditor.isActive('blockquote'),
      isCodeBlock: activeEditor.isActive('codeBlock'),
      isLink: activeEditor.isActive('link'),
      isTable: activeEditor.isActive('table'),
    }),
  });

  const handleStyleChange = (value: string) => {
    const chain = editor.chain().focus();
    if (value === 'h1') {
      chain.setHeading({ level: 1 }).run();
    } else if (value === 'h2') {
      chain.setHeading({ level: 2 }).run();
    } else if (value === 'h3') {
      chain.setHeading({ level: 3 }).run();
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

  return (
    <div className="flex flex-col gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/80 px-2.5 py-1.5">
      <div className="flex flex-wrap items-center gap-1">
        {/* Undo / Redo */}
        <button
          type="button"
          aria-label="Desfazer"
          title="Desfazer"
          disabled={!state.canUndo}
          onClick={() => editor.chain().focus().undo().run()}
          className={baseBtnClass}
        >
          <Undo2 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          aria-label="Refazer"
          title="Refazer"
          disabled={!state.canRedo}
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
          value={state.currentHeading}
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
          aria-pressed={state.isBold}
          onClick={() => editor.chain().focus().toggleBold().run()}
          className={`${baseBtnClass} ${state.isBold ? activeBtnClass : ''}`}
        >
          <Bold className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          aria-label="Itálico"
          title="Itálico"
          aria-pressed={state.isItalic}
          onClick={() => editor.chain().focus().toggleItalic().run()}
          className={`${baseBtnClass} ${state.isItalic ? activeBtnClass : ''}`}
        >
          <Italic className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          aria-label="Tachado"
          title="Tachado"
          aria-pressed={state.isStrike}
          onClick={() => editor.chain().focus().toggleStrike().run()}
          className={`${baseBtnClass} ${state.isStrike ? activeBtnClass : ''}`}
        >
          <Strikethrough className="h-3.5 w-3.5" />
        </button>

        <span className="mx-1 h-4 w-px bg-zinc-800" aria-hidden="true" />

        {/* Lists */}
        <button
          type="button"
          aria-label="Lista"
          title="Lista"
          aria-pressed={state.isBulletList}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          className={`${baseBtnClass} ${state.isBulletList ? activeBtnClass : ''}`}
        >
          <List className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          aria-label="Lista numerada"
          title="Lista numerada"
          aria-pressed={state.isOrderedList}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          className={`${baseBtnClass} ${state.isOrderedList ? activeBtnClass : ''}`}
        >
          <ListOrdered className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          aria-label="Checklist"
          title="Checklist"
          aria-pressed={state.isTaskList}
          onClick={() => editor.chain().focus().toggleTaskList().run()}
          className={`${baseBtnClass} ${state.isTaskList ? activeBtnClass : ''}`}
        >
          <CheckSquare className="h-3.5 w-3.5" />
        </button>

        <span className="mx-1 h-4 w-px bg-zinc-800" aria-hidden="true" />

        {/* Quote & Code */}
        <button
          type="button"
          aria-label="Citação"
          title="Citação"
          aria-pressed={state.isBlockquote}
          onClick={() => editor.chain().focus().toggleBlockquote().run()}
          className={`${baseBtnClass} ${state.isBlockquote ? activeBtnClass : ''}`}
        >
          <Quote className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          aria-label="Bloco de código"
          title="Bloco de código"
          aria-pressed={state.isCodeBlock}
          onClick={() => editor.chain().focus().toggleCodeBlock().run()}
          className={`${baseBtnClass} ${state.isCodeBlock ? activeBtnClass : ''}`}
        >
          <Code className="h-3.5 w-3.5" />
        </button>

        {/* Link */}
        <button
          type="button"
          aria-label="Link"
          title="Link"
          aria-pressed={state.isLink}
          aria-expanded={linkOpen}
          onClick={handleToggleLinkPopover}
          className={`${baseBtnClass} ${state.isLink || linkOpen ? activeBtnClass : ''}`}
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
          className={`${baseBtnClass} ${state.isTable ? activeBtnClass : ''}`}
        >
          <Table className="h-3.5 w-3.5" />
        </button>

        {state.isTable && (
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
                e.preventDefault();
                e.stopPropagation();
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
