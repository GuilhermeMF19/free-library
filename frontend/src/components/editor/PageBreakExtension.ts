import { canInsertNode, isNodeSelection, mergeAttributes, Node, nodeInputRule } from '@tiptap/core';
import { NodeSelection, TextSelection } from '@tiptap/pm/state';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    pageBreak: {
      /**
       * Insert a page break block (serialized as `---` in Markdown) and move cursor after it.
       */
      setPageBreak: () => ReturnType;
    };
  }
}

export const PageBreakExtension = Node.create({
  name: 'pageBreak',

  group: 'block',

  atom: true,

  selectable: true,

  draggable: false,

  parseHTML() {
    return [
      { tag: 'hr' },
      { tag: 'div[data-type="page-break"]' },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'page-break',
        class: 'page-break-divider',
        contenteditable: 'false',
      }),
      ['span', { class: 'page-break-label' }, 'Quebra de página'],
    ];
  },

  addCommands() {
    return {
      setPageBreak:
        () =>
        ({ chain, state }) => {
          if (!canInsertNode(state, state.schema.nodes[this.name])) {
            return false;
          }

          const { selection } = state;
          const { $from, $to: $originTo } = selection;
          const currentChain = chain();

          // Never nest pageBreak inside tables, lists, or blockquotes:
          // insert at document root right after the enclosing top-level block.
          if ($from.depth > 1) {
            currentChain.insertContentAt($from.after(1), { type: this.name });
          } else if (isNodeSelection(selection)) {
            currentChain.insertContentAt($originTo.pos, { type: this.name });
          } else {
            currentChain.insertContent({ type: this.name });
          }

          return currentChain
            .command(({ state: chainState, tr, dispatch }) => {
              if (dispatch) {
                const { $to } = tr.selection;
                const posAfter = $to.end();

                if ($to.nodeAfter) {
                  if ($to.nodeAfter.isTextblock) {
                    tr.setSelection(TextSelection.create(tr.doc, $to.pos + 1));
                  } else if ($to.nodeAfter.isBlock) {
                    tr.setSelection(NodeSelection.create(tr.doc, $to.pos));
                  } else {
                    tr.setSelection(TextSelection.create(tr.doc, $to.pos));
                  }
                } else {
                  const nodeType =
                    chainState.schema.nodes.paragraph ||
                    $to.parent.type.contentMatch.defaultType;
                  const node = nodeType?.create();

                  if (node) {
                    tr.insert(posAfter, node);
                    tr.setSelection(TextSelection.create(tr.doc, posAfter + 1));
                  }
                }

                tr.scrollIntoView();
              }

              return true;
            })
            .run();
        },
    };
  },

  addKeyboardShortcuts() {
    return {
      'Mod-Enter': () => this.editor.commands.setPageBreak(),
    };
  },

  addInputRules() {
    const rule = nodeInputRule({
      find: /^(?:---|—-|___\s|\*\*\*\s)$/,
      type: this.type,
    });
    const originalHandler = rule.handler;
    rule.handler = (props) => {
      if (props.state.selection.$from.depth > 1) {
        return null;
      }
      return originalHandler(props);
    };
    return [rule];
  },

  addStorage() {
    return {
      markdown: {
        serialize(
          state: { write: (text: string) => void; closeBlock: (node: unknown) => void },
          node: unknown,
        ) {
          state.write('---');
          state.closeBlock(node);
        },
        parse: {
          // Handled by markdown-it (<hr> -> parseHTML)
        },
      },
    };
  },
});
