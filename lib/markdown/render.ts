import { marked } from 'marked';
import sanitizeHtml from 'sanitize-html';

export interface RenderMarkdownOptions {
  /** Hosts allowed to serve <img> sources. Defaults to the Supabase project host. */
  allowedImageHosts?: string[];
}

function defaultImageHosts(): string[] {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) return [];
  try {
    return [new URL(url).host];
  } catch {
    return [];
  }
}

function isAllowedImage(src: string | undefined, hosts: string[]): boolean {
  if (!src) return false;
  try {
    const u = new URL(src);
    return (u.protocol === 'https:' || u.protocol === 'http:') && hosts.includes(u.host);
  } catch {
    return false;
  }
}

/** Markdown to sanitized HTML. Safe for the portal, the dashboard and email. */
export function renderMarkdownToHtml(
  markdown: string,
  options: RenderMarkdownOptions = {}
): string {
  const hosts = options.allowedImageHosts ?? defaultImageHosts();
  const raw = marked.parse(markdown ?? '', { async: false, gfm: true, breaks: true }) as string;

  return sanitizeHtml(raw, {
    allowedTags: [
      'p', 'br', 'strong', 'em', 'del', 'ul', 'ol', 'li', 'a', 'img',
      'h1', 'h2', 'h3', 'h4', 'blockquote', 'code', 'pre', 'hr',
    ],
    allowedAttributes: {
      a: ['href', 'title', 'target', 'rel'],
      img: ['src', 'alt', 'title'],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowedSchemesByTag: { img: ['http', 'https'] },
    allowProtocolRelative: false,
    transformTags: {
      a: sanitizeHtml.simpleTransform('a', { rel: 'noopener noreferrer', target: '_blank' }),
    },
    exclusiveFilter: (frame) =>
      frame.tag === 'img' && !isAllowedImage(frame.attribs.src, hosts),
  });
}

/** Markdown to readable plain text for the text/plain email part. */
export function markdownToPlainText(markdown: string): string {
  return (markdown ?? '')
    .replace(/!\[([^\]]*)\]\(([^)\s]+)[^)]*\)/g, (_m, alt, url) =>
      alt ? `${alt} (${url})` : url
    )
    .replace(/\[([^\]]+)\]\(([^)\s]+)[^)]*\)/g, '$1 ($2)')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(\*|_)(.*?)\1/g, '$2')
    .replace(/`([^`]*)`/g, '$1')
    .trim();
}
