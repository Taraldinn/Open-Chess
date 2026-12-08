export type MarkdownFormat = 'bold' | 'italic' | 'link' | 'bullet' | 'heading';

export interface FormatResult {
  text: string;
  selStart: number;
  selEnd: number;
}

function wrap(text: string, start: number, end: number, mark: string): FormatResult {
  const selected = text.slice(start, end);
  return {
    text: text.slice(0, start) + mark + selected + mark + text.slice(end),
    selStart: start + mark.length,
    selEnd: end + mark.length,
  };
}

function prefixLines(
  text: string,
  start: number,
  end: number,
  prefix: string,
  singleLine: boolean
): FormatResult {
  const lineStart = text.lastIndexOf('\n', start - 1) + 1;
  const found = text.indexOf('\n', singleLine ? start : end);
  const lineEnd = found === -1 ? text.length : found;
  const lines = text.slice(lineStart, lineEnd).split('\n');
  const block = lines.map((l) => prefix + l).join('\n');
  return {
    text: text.slice(0, lineStart) + block + text.slice(lineEnd),
    selStart: start + prefix.length,
    selEnd: end + prefix.length * lines.length,
  };
}

/** Applies a toolbar action to the selected range of a markdown string. */
export function applyMarkdownFormat(
  text: string,
  selStart: number,
  selEnd: number,
  kind: MarkdownFormat
): FormatResult {
  switch (kind) {
    case 'bold':
      return wrap(text, selStart, selEnd, '**');
    case 'italic':
      return wrap(text, selStart, selEnd, '_');
    case 'bullet':
      return prefixLines(text, selStart, selEnd, '- ', false);
    case 'heading':
      return prefixLines(text, selStart, selEnd, '## ', true);
    case 'link': {
      const label = text.slice(selStart, selEnd) || 'link text';
      const before = text.slice(0, selStart);
      const inserted = `[${label}](url)`;
      const urlStart = before.length + label.length + 3;
      return {
        text: before + inserted + text.slice(selEnd),
        selStart: urlStart,
        selEnd: urlStart + 3,
      };
    }
  }
}
