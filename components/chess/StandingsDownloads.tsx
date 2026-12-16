'use client';

import Link from 'next/link';
import { DownloadIcon, PresentationIcon } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import type { Sheet } from '@/lib/exports/standingsSheet';
import { buildPdf } from '@/lib/exports/pdf';
import { buildPptx } from '@/lib/exports/pptx';
import { notify } from '@/lib/notify';

const ROWS_PER_PAGE = 22;

/** Draws the table on a canvas: white, sharp enough to print, and as wide as its text needs. */
function draw(sheet: Sheet, rows: string[][], page: string): HTMLCanvasElement {
  const [pad, rowHeight, top] = [32, 36, 110];
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const font = (size: number, bold = false) => `${bold ? 700 : 400} ${size}px system-ui, sans-serif`;
  const isName = (i: number) => sheet.columns[i] === 'Team' || sheet.columns[i] === 'Player';

  const widths = sheet.columns.map((column, i) => {
    ctx.font = font(15, true);
    const header = ctx.measureText(column).width;
    ctx.font = font(15);
    return Math.ceil(Math.max(header, ...sheet.rows.map((r) => ctx.measureText(r[i]).width))) + 28;
  });
  const tableWidth = widths.reduce((a, b) => a + b, 0);
  ctx.font = font(26, true);
  const width = Math.max(tableWidth, Math.ceil(ctx.measureText(sheet.title).width), 600) + pad * 2;
  const height = top + rowHeight * (rows.length + 1) + pad;
  canvas.width = width * 2;
  canvas.height = height * 2;
  ctx.scale(2, 2);

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#111827';
  ctx.font = font(26, true);
  ctx.fillText(sheet.title, pad, 46);
  ctx.fillStyle = '#6b7280';
  ctx.font = font(15);
  ctx.fillText(sheet.subtitle + page, pad, 80);

  [sheet.columns, ...rows].forEach((cells, line) => {
    const y = top + line * rowHeight;
    ctx.fillStyle = line === 0 ? '#047857' : line % 2 === 0 ? '#f3f4f6' : '#ffffff';
    ctx.fillRect(pad, y, width - pad * 2, rowHeight);
    ctx.fillStyle = line === 0 ? '#ffffff' : '#111827';
    ctx.font = font(15, line === 0);
    let x = pad;
    cells.forEach((cell, i) => {
      ctx.textAlign = isName(i) ? 'left' : 'center';
      ctx.fillText(cell, isName(i) ? x + 14 : x + widths[i] / 2, y + rowHeight / 2);
      x += widths[i];
    });
    ctx.textAlign = 'left';
  });
  return canvas;
}

const toBlob = (canvas: HTMLCanvasElement, type: string) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The picture is too large to create.'))), type, 0.92)
  );

async function render(sheet: Sheet, format: 'png' | 'pdf' | 'pptx'): Promise<Blob> {
  if (format === 'png') return toBlob(draw(sheet, sheet.rows, ''), 'image/png');
  if (format === 'pptx') {
    return new Blob([buildPptx(sheet)], { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' });
  }
  const count = Math.max(1, Math.ceil(sheet.rows.length / ROWS_PER_PAGE));
  const pages = [];
  for (let i = 0; i < count; i++) {
    const rows = sheet.rows.slice(i * ROWS_PER_PAGE, (i + 1) * ROWS_PER_PAGE);
    const canvas = draw(sheet, rows, count > 1 ? ` (page ${i + 1} of ${count})` : '');
    const jpeg = new Uint8Array(await (await toBlob(canvas, 'image/jpeg')).arrayBuffer());
    pages.push({ jpeg, width: canvas.width, height: canvas.height });
  }
  return new Blob([buildPdf(pages)], { type: 'application/pdf' });
}

export function StandingsDownloads({ sheet, filename, presentHref }: { sheet: Sheet; filename: string; presentHref: string }) {
  const download = async (format: 'png' | 'pdf' | 'pptx') => {
    try {
      const url = URL.createObjectURL(await render(sheet, format));
      const link = document.createElement('a');
      link.href = url;
      link.download = `${filename}.${format}`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (err) {
      notify({ title: 'Download failed', message: err instanceof Error ? err.message : 'Try again.', color: 'red' });
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Link href={presentHref} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
        <PresentationIcon />
        Present
      </Link>
      {(['pptx', 'png', 'pdf'] as const).map((format) => (
        <Button key={format} variant="outline" size="sm" disabled={sheet.rows.length === 0} onClick={() => download(format)}>
          <DownloadIcon />
          {format.toUpperCase()}
        </Button>
      ))}
    </div>
  );
}
