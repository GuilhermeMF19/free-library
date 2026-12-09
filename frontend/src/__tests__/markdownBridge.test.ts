import { Editor } from '@tiptap/core';
import { describe, expect, it } from 'vitest';
import { createEditorExtensions, getEditorMarkdown } from '../components/editor/markdownBridge';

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
});
