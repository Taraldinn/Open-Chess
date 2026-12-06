import Link from 'next/link';
import { ShieldAlertIcon } from 'lucide-react';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { buttonVariants } from '@/components/ui/button';
import { verifyArbiterInviteAction } from '@/lib/actions/arbiters';
import { ArbiterInviteClient } from './ArbiterInviteClient';

interface Props {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ token?: string }>;
}

export default async function ArbiterInvitePage({ params, searchParams }: Props) {
  const { slug } = await params;
  const { token } = await searchParams;

  if (!token) {
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-md items-center justify-center px-4 py-12">
        <Card className="w-full text-center">
          <CardHeader>
            <ShieldAlertIcon className="mx-auto mb-2 size-7 text-destructive" aria-hidden="true" />
            <CardTitle>Missing Arbiter Token</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              This arbiter invite link is missing a verification token. Please ask the Chief Arbiter for the complete link.
            </p>
          </CardContent>
          <CardFooter>
            <Link href={`/t/${slug}`} className={buttonVariants({ variant: 'outline', className: 'w-full' })}>
              View Tournament
            </Link>
          </CardFooter>
        </Card>
      </div>
    );
  }

  try {
    const inviteData = await verifyArbiterInviteAction({
      tournamentSlug: slug,
      token,
    });

    return (
      <div className="mx-auto min-h-[70vh] max-w-xl px-4 py-12">
        <ArbiterInviteClient
          slug={slug}
          token={token}
          tournament={inviteData.tournament}
          role={inviteData.role}
          invitedEmail={inviteData.invitedEmail}
          isLoggedIn={inviteData.isLoggedIn}
          userEmail={inviteData.userEmail}
          alreadyArbiter={inviteData.alreadyArbiter}
        />
      </div>
    );
  } catch (err: any) {
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-md items-center justify-center px-4 py-12">
        <Card className="w-full text-center">
          <CardHeader>
            <ShieldAlertIcon className="mx-auto mb-2 size-7 text-destructive" aria-hidden="true" />
            <CardTitle>Invalid or Expired Invitation</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              {err.message || 'This arbiter invite link is invalid or has expired. Please contact the tournament organizer for a fresh invite link.'}
            </p>
          </CardContent>
          <CardFooter className="flex flex-col gap-2">
            <Link href={`/t/${slug}`} className={buttonVariants({ variant: 'outline', className: 'w-full' })}>
              View Tournament
            </Link>
            <Link href="/dashboard" className={buttonVariants({ variant: 'ghost', className: 'w-full text-xs text-muted-foreground' })}>
              Go to Dashboard
            </Link>
          </CardFooter>
        </Card>
      </div>
    );
  }
}
