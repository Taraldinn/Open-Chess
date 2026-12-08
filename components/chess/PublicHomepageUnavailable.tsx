import Link from 'next/link';
import { LockIcon } from 'lucide-react';

export function PublicHomepageUnavailable() {
  return (
    <div className="mx-auto flex min-h-[60vh] w-full max-w-md items-center justify-center px-4 py-12">
      <div className="w-full rounded-xl border bg-card p-6 text-center shadow-sm">
        <div className="mx-auto mb-4 flex size-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <LockIcon className="size-5" />
        </div>
        <h1 className="mb-2 text-lg font-semibold tracking-tight">
          Public homepage unavailable
        </h1>
        <p className="mb-6 text-sm text-muted-foreground">
          The public homepage for this tournament is not enabled or the tournament is private.
        </p>
        <Link
          href="/"
          className="inline-flex h-9 items-center justify-center rounded-lg border border-border bg-background px-4 text-sm font-medium transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
        >
          Back to home
        </Link>
      </div>
    </div>
  );
}
