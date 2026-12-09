'use client';

import { useMemo } from 'react';
import { renderMarkdownToHtml } from '@/lib/markdown/render';
import { cn } from '@/lib/utils';

interface MarkdownContentProps {
  markdown: string;
  className?: string;
}

/** Renders organizer markdown as sanitized HTML. */
export function MarkdownContent({ markdown, className }: MarkdownContentProps) {
  const html = useMemo(() => renderMarkdownToHtml(markdown), [markdown]);
  return (
    <div
      className={cn(
        'space-y-2 break-words text-sm',
        '[&_a]:text-primary [&_a]:underline [&_a]:underline-offset-2',
        '[&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5',
        '[&_h1]:text-base [&_h1]:font-semibold [&_h2]:text-base [&_h2]:font-semibold [&_h3]:font-semibold',
        '[&_blockquote]:border-l-2 [&_blockquote]:pl-3 [&_blockquote]:text-muted-foreground',
        '[&_img]:max-h-80 [&_img]:max-w-full [&_img]:rounded-md',
        '[&_code]:rounded [&_code]:bg-muted [&_code]:px-1',
        className
      )}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
