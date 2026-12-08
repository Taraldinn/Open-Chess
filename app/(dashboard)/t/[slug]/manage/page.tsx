import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getTournamentBySlugAction } from '@/lib/actions/tournaments';
import { verifyUserIsTournamentAdmin } from '@/lib/actions/authGuards';
import { TournamentManageHeader } from '@/components/tournament/TournamentManageHeader';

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
  const sections = [
    {
      href: `${base}/${isTeam ? 'teams' : 'players'}`,
      title: isTeam ? 'Teams' : 'Players',
      status: `${activePlayers} active ${activePlayers === 1 ? 'player' : 'players'}`,
    },
    {
      href: `${base}/rounds`,
      title: 'Rounds & results',
      status:
        draftRounds > 0
          ? `${draftRounds} draft ${draftRounds === 1 ? 'round' : 'rounds'} to publish`
          : `Round ${tournament.current_round} of ${tournament.total_rounds}`,
    },
    {
      href: `${base}/arbiters`,
      title: 'Arbiters',
      status: 'Co-arbiters and access',
    },
    {
      href: `${base}/notices`,
      title: 'Notices',
      status: 'Announce to players',
    },
    {
      href: `${base}/settings`,
      title: 'Settings',
      status: 'Format, rounds, scoring, visibility',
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

      <ul className="divide-y rounded-lg border">
        {sections.map(({ href, title, status }) => (
          <li key={href}>
            <Link
              href={href}
              className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-4 py-3 transition-colors hover:bg-muted/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
            >
              <span className="font-medium">{title}</span>
              <span className="text-sm tabular-nums text-muted-foreground">{status}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
