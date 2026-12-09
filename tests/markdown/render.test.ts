import { describe, expect, it } from 'vitest';
import { markdownToPlainText, renderMarkdownToHtml } from '@/lib/markdown/render';

describe('renderMarkdownToHtml', () => {
  it('strips script tags', () => {
    expect(renderMarkdownToHtml('<script>alert(1)</script>hi')).not.toContain('<script');
  });

  it('removes javascript: links', () => {
    expect(renderMarkdownToHtml('[x](javascript:alert(1))')).not.toContain('javascript:');
  });

  it('drops images from hosts that are not allowed', () => {
    const html = renderMarkdownToHtml('![a](https://evil.test/a.png)', {
      allowedImageHosts: ['cdn.test'],
    });
    expect(html).not.toContain('<img');
  });

  it('keeps images from allowed hosts', () => {
    const html = renderMarkdownToHtml('![a](https://cdn.test/a.png)', {
      allowedImageHosts: ['cdn.test'],
    });
    expect(html).toContain('<img');
    expect(html).toContain('https://cdn.test/a.png');
  });

  it('removes event handler attributes', () => {
    expect(
      renderMarkdownToHtml('<img src="https://cdn.test/a.png" onerror=alert(1)>', {
        allowedImageHosts: ['cdn.test'],
      })
    ).not.toContain('onerror');
  });

  it('adds rel and target to links', () => {
    const html = renderMarkdownToHtml('[l](https://a.test)');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('target="_blank"');
  });

  it('renders bold', () => {
    expect(renderMarkdownToHtml('**b**')).toContain('<strong>b</strong>');
  });
});

describe('markdownToPlainText', () => {
  it('flattens emphasis and links', () => {
    expect(markdownToPlainText('**b** [l](https://a.test)')).toBe('b l (https://a.test)');
  });
});
