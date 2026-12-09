import { Editor } from '@tiptap/core';
import { describe, expect, it } from 'vitest';
import {
  createEditorExtensions,
  getEditorMarkdown,
  normalizeMarkdownForEditor,
} from '../components/editor/markdownBridge';

describe('markdownBridge', () => {
  it('round-trips headings, formatting, task lists, tables, and page breaks', () => {
    const initialMd = [
      '# Capítulo 1',
      '',
      'Texto com **negrito** e *itálico*.',
      '',
      '- [ ] Tarefa pendente',
      '- [x] Tarefa concluída',
      '',
      '---',
      '',
      '## Página 2',
      '',
      '| Col A | Col B |',
      '| --- | --- |',
      '| 1 | 2 |',
    ].join('\n');

    const editor = new Editor({
      extensions: createEditorExtensions(),
      content: initialMd,
    });

    const output = getEditorMarkdown(editor);
    expect(output).toContain('# Capítulo 1');
    expect(output).toContain('**negrito**');
    expect(output).toContain('*itálico*');
    expect(output).toContain('- [ ] Tarefa pendente');
    expect(output).toContain('- [x] Tarefa concluída');
    expect(output).toContain('---');
    expect(output).toContain('## Página 2');
    expect(output).toContain('| Col A | Col B |');

    editor.destroy();
  });

  it('inserts page break via setPageBreak command and serializes as ---', () => {
    const editor = new Editor({
      extensions: createEditorExtensions(),
      content: 'Primeiro bloco',
    });

    editor.commands.focus('end');
    editor.commands.setPageBreak();
    editor.commands.insertContent('Segundo bloco');

    const output = getEditorMarkdown(editor);
    expect(output).toContain('Primeiro bloco');
    expect(output).toContain('---');
    expect(output).toContain('Segundo bloco');

    editor.destroy();
  });

  it('never produces [table] or [hardBreak] on Enter, Shift+Enter, splitBlock, or setPageBreak inside a table cell', () => {
    const initialMd = [
      '| Col A | Col B |',
      '| --- | --- |',
      '| Cell 1 | Cell 2 |',
    ].join('\n');

    const editor = new Editor({
      extensions: createEditorExtensions(),
      content: initialMd,
    });

    // Move cursor into "Cell 1"
    let cellPos = 0;
    editor.state.doc.descendants((node, pos) => {
      if (node.isText && node.text?.includes('Cell 1')) {
        cellPos = pos + node.text.length;
        return false;
      }
      return true;
    });
    expect(cellPos).toBeGreaterThan(0);

    editor.commands.setTextSelection(cellPos);

    // 1. Hard break (Shift+Enter) inside table cell
    editor.commands.setHardBreak();
    editor.commands.insertContent('Linha 2');

    // 2. Multi-paragraph inside table cell (even if splitBlock is forced)
    editor.commands.splitBlock();
    editor.commands.insertContent('Linha 3');

    // 3. setPageBreak while cursor is inside table cell
    editor.commands.setPageBreak();

    const output = getEditorMarkdown(editor);
    expect(output).not.toContain('[table]');
    expect(output).not.toContain('[hardBreak]');
    expect(output).toContain('| Col A | Col B |');
    expect(output).toContain('Cell 1');
    expect(output).toContain('Linha 2');
    expect(output).toContain('Linha 3');
    expect(output).toContain('---');

    // Ensure pageBreak is at doc root, not inside table
    let pageBreakParentType = '';
    editor.state.doc.descendants((node, _pos, parent) => {
      if (node.type.name === 'pageBreak') {
        pageBreakParentType = parent?.type.name ?? '';
      }
    });
    expect(pageBreakParentType).toBe('doc');

    editor.destroy();
  });

  it('inserts pageBreak at document root when cursor is inside a list or blockquote', () => {
    const editor = new Editor({
      extensions: createEditorExtensions(),
      content: '- Item 1\n- Item 2',
    });

    let itemPos = 0;
    editor.state.doc.descendants((node, pos) => {
      if (node.isText && node.text?.includes('Item 1')) {
        itemPos = pos + 2;
        return false;
      }
      return true;
    });
    editor.commands.setTextSelection(itemPos);
    editor.commands.setPageBreak();

    let pageBreakParentType = '';
    editor.state.doc.descendants((node, _pos, parent) => {
      if (node.type.name === 'pageBreak') {
        pageBreakParentType = parent?.type.name ?? '';
      }
    });
    expect(pageBreakParentType).toBe('doc');

    const output = getEditorMarkdown(editor);
    expect(output).toContain('- Item 1');
    expect(output).toContain('---');

    editor.destroy();
  });

  it('normalizes standalone <!-- pagebreak --> outside fenced code blocks', () => {
    const raw = [
      '# Página 1',
      '',
      '<!-- pagebreak -->',
      '',
      '```md',
      '<!-- pagebreak -->',
      '```',
      '',
      '~~~html',
      '  <!-- pagebreak -->  ',
      '~~~',
      '',
      '  <!-- PAGEBREAK -->  ',
    ].join('\n');

    const normalized = normalizeMarkdownForEditor(raw);
    const lines = normalized.split('\n');
    expect(lines[2]).toBe('---');
    expect(lines[5]).toBe('<!-- pagebreak -->');
    expect(lines[9]).toBe('  <!-- pagebreak -->  ');
    expect(lines[12]).toBe('---');

    const editor = new Editor({
      extensions: createEditorExtensions(),
      content: normalized,
    });
    const roundTripped = getEditorMarkdown(editor);
    expect(roundTripped).toContain('---');
    expect(roundTripped).toContain('```md\n<!-- pagebreak -->\n```');

    editor.destroy();
  });
});
