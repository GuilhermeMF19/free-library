import type { Editor, Extensions } from '@tiptap/core';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import TaskItem from '@tiptap/extension-task-item';
import TaskList from '@tiptap/extension-task-list';
import StarterKit from '@tiptap/starter-kit';
import { Markdown } from 'tiptap-markdown';
import { PageBreakExtension } from './PageBreakExtension';

export function createEditorExtensions(placeholder = 'Comece a escrever...'): Extensions {
  return [
    StarterKit.configure({
      horizontalRule: false,
      link: false,
    }),
    TaskList,
    TaskItem.configure({
      nested: true,
    }),
    Link.configure({
      openOnClick: false,
    }),
    Table.configure({
      resizable: false,
    }),
    TableRow,
    TableHeader,
    TableCell,
    Placeholder.configure({
      placeholder,
    }),
    PageBreakExtension,
    Markdown.configure({
      html: false,
      tightLists: true,
      breaks: true,
      transformPastedText: true,
      transformCopiedText: true,
    }),
  ];
}

export function getEditorMarkdown(editor: Editor): string {
  const storage = editor.storage as unknown as {
    markdown?: {
      getMarkdown: () => string;
    };
  };

  return storage.markdown?.getMarkdown() ?? '';
}
