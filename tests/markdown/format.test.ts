import { describe, expect, it } from 'vitest';
import { applyMarkdownFormat } from '@/lib/markdown/format';

describe('applyMarkdownFormat', () => {
  it('bold wraps the selection with ** and keeps it selected', () => {
    expect(applyMarkdownFormat('hi there', 0, 2, 'bold')).toEqual({
      text: '**hi** there',
      selStart: 2,
      selEnd: 4,
    });
  });

  it('bold with an empty selection inserts **** and places the cursor between', () => {
    expect(applyMarkdownFormat('', 0, 0, 'bold')).toEqual({
      text: '****',
      selStart: 2,
      selEnd: 2,
    });
  });

  it('italic wraps with underscores', () => {
    expect(applyMarkdownFormat('a b', 2, 3, 'italic').text).toBe('a _b_');
  });

  it('bullet prefixes each selected line with "- "', () => {
    expect(applyMarkdownFormat('a\nb\nc', 0, 3, 'bullet')).toEqual({
      text: '- a\n- b\nc',
      selStart: 2,
      selEnd: 7,
    });
  });

  it('heading prefixes the current line with "## "', () => {
    expect(applyMarkdownFormat('one\ntwo', 5, 5, 'heading').text).toBe('one\n## two');
  });

  it('link wraps the selection as [text](url) and selects url', () => {
    const r = applyMarkdownFormat('see site now', 4, 8, 'link');
    expect(r.text).toBe('see [site](url) now');
    expect(r.text.slice(r.selStart, r.selEnd)).toBe('url');
  });

  it('link with an empty selection uses placeholder text', () => {
    const r = applyMarkdownFormat('', 0, 0, 'link');
    expect(r.text).toBe('[link text](url)');
    expect(r.text.slice(r.selStart, r.selEnd)).toBe('url');
  });
});
