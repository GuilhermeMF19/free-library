import type { Editor, Extensions } from '@tiptap/core';
import HardBreak from '@tiptap/extension-hard-break';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import TaskItem from '@tiptap/extension-task-item';
import TaskList from '@tiptap/extension-task-list';
import StarterKit from '@tiptap/starter-kit';
import { Markdown } from 'tiptap-markdown';
import { PageBreakExtension } from './PageBreakExtension';

interface MarkdownSerializerStateLike {
  write: (text: string) => void;
  ensureNewLine: () => void;
  closeBlock: (node: unknown) => void;
  renderInline: (node: unknown) => void;
  inTable?: boolean;
}

const SafeHardBreak = HardBreak.extend({
  addStorage() {
    return {
      markdown: {
        serialize(
          state: MarkdownSerializerStateLike,
          node: { type: unknown },
          parent: { childCount: number; child: (index: number) => { type: unknown } },
          index: number,
        ) {
          for (let i = index + 1; i < parent.childCount; i++) {
            if (parent.child(i).type !== node.type) {
              state.write(state.inTable ? ' ' : '\\\n');
              return;
            }
          }
        },
        parse: {
          // handled by markdown-it
        },
      },
    };
  },
});

const SafeTable = Table.extend({
  addKeyboardShortcuts() {
    return {
      ...this.parent?.(),
      Enter: () => {
        if (this.editor.isActive('tableCell') || this.editor.isActive('tableHeader')) {
          return this.editor.commands.setHardBreak();
        }
        return false;
      },
    };
  },

  addStorage() {
    return {
      markdown: {
        serialize(
          state: MarkdownSerializerStateLike,
          node: {
            forEach: (
              fn: (
                row: {
                  childCount: number;
                  forEach: (
                    fn: (
                      col: {
                        forEach: (
                          fn: (cellChild: { isTextblock: boolean; textContent: string }) => void,
                        ) => void;
                      },
                      offset: number,
                      index: number,
                    ) => void,
                  ) => void;
                },
                offset: number,
                index: number,
              ) => void,
            ) => void;
          },
        ) {
          state.inTable = true;
          node.forEach((row, _p, i) => {
            state.write('| ');
            row.forEach((col, _p2, j) => {
              if (j) {
                state.write(' | ');
              }
              let wroteInCell = false;
              col.forEach((cellChild) => {
                const text = cellChild.textContent.trim();
                if (!text) return;
                if (wroteInCell) {
                  state.write(' ');
                }
                if (cellChild.isTextblock) {
                  state.renderInline(cellChild);
                } else {
                  state.write(text);
                }
                wroteInCell = true;
              });
            });
            state.write(' |');
            state.ensureNewLine();
            if (!i) {
              const delimiterRow = Array.from({ length: row.childCount })
                .map(() => '---')
                .join(' | ');
              state.write(`| ${delimiterRow} |`);
              state.ensureNewLine();
            }
          });
          state.closeBlock(node);
          state.inTable = false;
        },
        parse: {
          // handled by markdown-it
        },
      },
    };
  },
});

/**
 * Converts standalone `<!-- pagebreak -->` lines outside fenced code blocks
 * into `---` so TipTap parses them as pageBreak nodes when `html: false`.
 */
export function normalizeMarkdownForEditor(md: string): string {
  const lines = md.split(/\r?\n/);
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;

  return lines
    .map((line) => {
      const fenceMatch = line.match(/^\s*(`{3,}|~{3,})/);
      if (fenceMatch) {
        const marker = fenceMatch[1];
        if (!inFence) {
          inFence = true;
          fenceChar = marker[0];
          fenceLen = marker.length;
        } else if (marker[0] === fenceChar && marker.length >= fenceLen) {
          inFence = false;
          fenceChar = '';
          fenceLen = 0;
        }
        return line;
      }

      if (!inFence && /^\s*<!--\s*pagebreak\s*-->\s*$/i.test(line)) {
        return '---';
      }

      return line;
    })
    .join('\n');
}

export function createEditorExtensions(placeholder = 'Comece a escrever...'): Extensions {
  return [
    StarterKit.configure({
      horizontalRule: false,
      link: false,
      hardBreak: false,
    }),
    SafeHardBreak,
    TaskList,
    TaskItem.configure({
      nested: true,
    }),
    Link.configure({
      openOnClick: false,
    }),
    SafeTable.configure({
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
