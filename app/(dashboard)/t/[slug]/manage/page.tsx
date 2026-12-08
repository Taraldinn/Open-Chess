import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import {
  BellIcon,
  ExternalLinkIcon,
  FlameIcon,
  SettingsIcon,
  ShieldCheckIcon,
  UsersIcon,
} from 'lucide-react';
import { getTournamentBySlugAction } from '@/lib/actions/tournaments';
import { verifyUserIsTournamentAdmin } from '@/lib/actions/authGuards';
import { TournamentManageHeader } from '@/components/tournament/TournamentManageHeader';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

interface Props {
  params: Promise<{ slug: string }>;
}

export default async function ManageOverviewPage({ params }: Props) {
  const { slug } = await params;
  const isAuthorized = await verifyUserIsTournamentAdmin(slug);
  if (!isAuthorized) {
    redirect(`/t/${slug}?error=unauthorized`);
  }

  const tournament = await getTournamentBySlugAction(slug);
  if (!tournament) notFound();

  const isTeam = tournament.format === 'team_swiss';
  const players = (tournament.players ?? []) as Array<{ status?: string }>;
  const activePlayers = players.filter((p) => p.status !== 'withdrawn').length;
  const rounds = (tournament.rounds ?? []) as Array<{ status: string }>;
  const draftRounds = rounds.filter((r) => r.status === 'draft').length;

  const base = `/t/${slug}/manage`;
  const actions = [
    {
      href: `${base}/${isTeam ? 'teams' : 'players'}`,
      icon: UsersIcon,
      title: isTeam ? 'Teams' : 'Players',
      description: `${activePlayers} active ${activePlayers === 1 ? 'player' : 'players'} registered.`,
    },
    {
      href: `${base}/rounds`,
      icon: FlameIcon,
      title: 'Rounds & results',
      description:
        draftRounds > 0
          ? `${draftRounds} draft round${draftRounds === 1 ? '' : 's'} waiting to be published.`
          : `Round ${tournament.current_round} of ${tournament.total_rounds}. Pair rounds and enter results.`,
    },
    {
      href: `${base}/arbiters`,
      icon: ShieldCheckIcon,
      title: 'Arbiters',
      description: 'Invite co-arbiters and manage who can run this tournament.',
    },
    {
      href: `${base}/notices`,
      icon: BellIcon,
      title: 'Notices',
      description: 'Send notifications to everyone with a private player link.',
    },
    {
      href: `${base}/settings`,
      icon: SettingsIcon,
      title: 'Configuration',
      description: 'Edit name, format, rounds, scoring, tie-breaks, visibility and homepage.',
    },
  ];

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6">
      <TournamentManageHeader
        name={tournament.name}
        slug={tournament.slug}
        format={tournament.format}
        status={tournament.status}
        currentRound={tournament.current_round}
        totalRounds={tournament.total_rounds}
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {actions.map(({ href, icon: Icon, title, description }) => (
          <Link key={href} href={href} className="group">
            <Card className="h-full transition-colors group-hover:border-primary/60">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Icon className="size-4" />
                  {title}
                </CardTitle>
                <CardDescription>{description}</CardDescription>
              </CardHeader>
            </Card>
          </Link>
        ))}
      </div>

      <Card className="mt-4">
        <CardContent className="flex flex-wrap items-center gap-2 pt-6">
          <Link href={`/t/${slug}`} target="_blank" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
            Public page
            <ExternalLinkIcon />
          </Link>
          <Link href={`/t/${slug}/register`} target="_blank" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
            Registration form
            <ExternalLinkIcon />
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
