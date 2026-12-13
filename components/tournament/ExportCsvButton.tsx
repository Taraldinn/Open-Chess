'use client';

import { DownloadIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** Downloads rows as a CSV file, built in the browser. */
export function ExportCsvButton({ filename, rows }: { filename: string; rows: (string | number)[][] }) {
  const download = () => {
    const cell = (v: string | number) => {
      let text = String(v);
      // Stop spreadsheets from running a name that starts like a formula.
      if (typeof v === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
      return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    };
    const blob = new Blob(['﻿' + rows.map((r) => r.map(cell).join(',')).join('\n')], {
      type: 'text/csv;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Button variant="outline" size="sm" onClick={download}>
      <DownloadIcon className="size-4" /> Export CSV
    </Button>
  );
}
