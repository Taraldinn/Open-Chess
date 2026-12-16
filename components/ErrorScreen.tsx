'use client';

import { useEffect } from 'react';
import { TriangleAlertIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { recoverFromMissingChunk } from '@/lib/chunkRecovery';

export function ErrorScreen({ error }: { error: unknown }) {
  useEffect(() => {
    console.error(error);
    void recoverFromMissingChunk(error);
  }, [error]);

  const reload = async () => {
    if (!(await recoverFromMissingChunk(error, { force: true }))) window.location.reload();
  };

  return (
    <div role="alert" className="mx-auto flex max-w-md flex-col items-start gap-3 px-4 py-24">
      <TriangleAlertIcon className="size-8" />
      <h1 className="text-2xl font-semibold">This page couldn’t load</h1>
      <p className="text-sm text-muted-foreground">Reload to try again, or go back.</p>
      <div className="flex gap-2">
        <Button onClick={reload}>Reload</Button>
        <Button variant="outline" onClick={() => window.history.back()}>
          Back
        </Button>
      </div>
    </div>
  );
}
