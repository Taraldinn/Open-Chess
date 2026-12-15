'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button, buttonVariants } from '@/components/ui/button';
import { acceptArbiterInviteAction } from '@/lib/actions/arbiters';

interface Invite {
  tournamentName: string;
  slug: string;
  role: string;
  token: string;
}

export function PendingInvites({ invites }: { invites: Invite[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (invites.length === 0) return null;

  const accept = async (invite: Invite) => {
    setBusy(invite.token);
    setError(null);
    try {
      await acceptArbiterInviteAction({ tournamentSlug: invite.slug, token: invite.token });
      router.refresh();
    } catch (err: any) {
      setError(err.message || 'Could not accept the invitation.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <section aria-labelledby="invites-heading" className="mb-8 flex flex-col gap-3">
      <h2 id="invites-heading" className="text-sm font-semibold">
        Invitations ({invites.length})
      </h2>
      <ul className="divide-y rounded-lg border border-primary/40 bg-primary/5">
        {invites.map((invite) => (
          <li key={invite.token} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 p-4">
            <div className="min-w-0">
              <h3 className="font-semibold leading-snug">{invite.tournamentName}</h3>
              <p className="mt-0.5 text-sm text-muted-foreground">
                You are invited as <span className="capitalize">{invite.role.replace(/_/g, ' ')}</span>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" disabled={busy === invite.token} onClick={() => accept(invite)}>
                {busy === invite.token ? 'Accepting...' : 'Accept'}
              </Button>
              <Link
                href={`/t/${invite.slug}/arbiter-invite?token=${invite.token}`}
                className={buttonVariants({ variant: 'ghost', size: 'sm' })}
              >
                Details
              </Link>
            </div>
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
