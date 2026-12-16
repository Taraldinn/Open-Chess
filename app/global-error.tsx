'use client';

import { ErrorScreen } from '@/components/ErrorScreen';
import './globals.css';

export default function GlobalError({ error }: { error: unknown }) {
  return (
    <html lang="en" className="dark">
      <body className="bg-background text-foreground">
        <ErrorScreen error={error} />
      </body>
    </html>
  );
}
