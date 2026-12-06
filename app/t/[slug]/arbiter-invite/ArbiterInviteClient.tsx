'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRightIcon,
  CheckCircle2Icon,
  ExternalLinkIcon,
  LogInIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  TrophyIcon,
} from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { acceptArbiterInviteAction } from '@/lib/actions/arbiters';

interface InviteClientProps {
  slug: string;
  token: string;
  tournament: {
    name: string;
    slug: string;
    format: string;
    status: string;
  };
  role: string;
  invitedEmail?: string;
  isLoggedIn: boolean;
  userEmail?: string;
  alreadyArbiter: boolean;
}

export function ArbiterInviteClient({
  slug,
  token,
  tournament,
  role,
  invitedEmail,
  isLoggedIn,
  userEmail,
  alreadyArbiter,
}: InviteClientProps) {
  const router = useRouter();
  const [isAccepting, setIsAccepting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [accepted, setAccepted] = useState(false);

  const handleAccept = async () => {
    setIsAccepting(true);
    setError(null);

    try {
      const res = await acceptArbiterInviteAction({
        tournamentSlug: slug,
        token,
      });

      setAccepted(true);
      setTimeout(() => {
        router.push(res.redirectUrl || `/t/${slug}/manage/rounds`);
      }, 1500);
    } catch (err: any) {
      setError(err.message || 'Failed to accept invitation');
      setIsAccepting(false);
    }
  };

  const loginUrl = `/login?next=${encodeURIComponent(`/t/${slug}/arbiter-invite?token=${token}`)}`;

  if (alreadyArbiter) {
    return (
      <Card className="mx-auto max-w-lg">
        <CardHeader className="text-center">
          <CheckCircle2Icon className="mx-auto mb-2 size-8 text-emerald-600" aria-hidden="true" />
          <CardTitle className="text-xl">You are already an Arbiter</CardTitle>
          <CardDescription>
            You already have full arbiter management privileges for{' '}
            <span className="font-semibold text-foreground">{tournament.name}</span>.
          </CardDescription>
        </CardHeader>
        <CardFooter className="flex flex-col gap-2">
          <Link
            href={`/t/${slug}/manage/rounds`}
            className={buttonVariants({ className: 'w-full gap-2' })}
          >
            Go to Tournament Management
            <ArrowRightIcon className="size-4" />
          </Link>
          <Link
            href={`/t/${slug}`}
            className={buttonVariants({ variant: 'outline', className: 'w-full' })}
          >
            View Public Standings
          </Link>
        </CardFooter>
      </Card>
    );
  }

  if (accepted) {
    return (
      <Card className="mx-auto max-w-lg border-emerald-500/30 bg-emerald-500/5">
        <CardHeader className="text-center">
          <ShieldCheckIcon className="mx-auto mb-2 size-8 text-emerald-600" aria-hidden="true" />
          <CardTitle className="text-xl text-emerald-700 dark:text-emerald-300">
            Joined as Co-Arbiter
          </CardTitle>
          <CardDescription>
            You have successfully joined as a Co-Arbiter for{' '}
            <span className="font-semibold text-foreground">{tournament.name}</span>. Redirecting to tournament management...
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <Card className="mx-auto max-w-lg">
      <CardHeader className="text-center">
        <ShieldCheckIcon className="mx-auto mb-2 size-8 text-primary" aria-hidden="true" />
        <CardTitle className="text-2xl font-bold">Co-Arbiter Invitation</CardTitle>
        <CardDescription>
          You have been invited to join the arbiter team for this tournament
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Tournament Info Box */}
        <div className="rounded-xl border border-border/80 bg-muted/30 p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-semibold text-base">{tournament.name}</h3>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <Badge variant="outline" className="text-[11px] capitalize">
                  {tournament.format.replace(/_/g, ' ')}
                </Badge>
                <Badge variant={tournament.status === 'running' ? 'default' : 'secondary'} className="text-[10px]">
                  {tournament.status}
                </Badge>
              </div>
            </div>
            <TrophyIcon className="size-8 text-primary/40 shrink-0" />
          </div>
        </div>

        {/* Invited Role & Details */}
        <div className="space-y-2 rounded-lg border border-border p-3 text-sm">
          <div className="flex justify-between">
            <span className="text-muted-foreground">Designated Role:</span>
            <span className="font-medium capitalize">{role.replace('_', ' ')}</span>
          </div>
          {invitedEmail && (
            <div className="flex justify-between">
              <span className="text-muted-foreground">Invited Email:</span>
              <span className="font-medium">{invitedEmail}</span>
            </div>
          )}
          {isLoggedIn && userEmail && (
            <div className="flex justify-between border-t border-border/60 pt-2 text-xs">
              <span className="text-muted-foreground">Signed in as:</span>
              <span className="font-medium text-foreground">{userEmail}</span>
            </div>
          )}
        </div>

        {/* Arbiter Responsibilities Note */}
        <div className="rounded-md bg-muted/40 p-3 text-xs text-muted-foreground">
          <p className="font-medium text-foreground mb-1">What can Co-Arbiters do?</p>
          <ul className="list-disc pl-4 space-y-0.5">
            <li>Generate &amp; publish pairings with Swiss / Round Robin engines</li>
            <li>Record and update game results &amp; byes</li>
            <li>Check in players and accept registration requests</li>
          </ul>
        </div>

        {error && (
          <div className="rounded-md bg-destructive/10 p-3 text-sm text-destructive flex items-center gap-2">
            <ShieldAlertIcon className="size-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </CardContent>

      <CardFooter className="flex flex-col gap-2">
        {isLoggedIn ? (
          <Button
            size="lg"
            onClick={handleAccept}
            disabled={isAccepting}
            className="w-full gap-2 text-base font-semibold"
          >
            {isAccepting ? 'Accepting Role...' : 'Accept Co-Arbiter Role'}
            <ArrowRightIcon className="size-4" />
          </Button>
        ) : (
          <Link
            href={loginUrl}
            className={buttonVariants({ size: 'lg', className: 'w-full gap-2 text-base font-semibold' })}
          >
            <LogInIcon className="size-4" />
            Sign in to Accept Invitation
          </Link>
        )}

        <Link
          href={`/t/${slug}`}
          target="_blank"
          className={buttonVariants({ variant: 'ghost', size: 'sm', className: 'w-full text-xs text-muted-foreground' })}
        >
          View Tournament Public Page
          <ExternalLinkIcon className="size-3" />
        </Link>
      </CardFooter>
    </Card>
  );
}
