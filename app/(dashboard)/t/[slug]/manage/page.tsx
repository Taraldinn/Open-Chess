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

  // The one thing to do next, worked out from where the current round stands.
  const current = (
    (tournament.rounds ?? []) as Array<{ number: number; status: string; games?: { result: string }[] }>
  ).find((r) => r.number === tournament.current_round);
  const openBoards = current?.games?.filter((g) => g.result === 'unplayed').length ?? 0;
  const n = tournament.current_round ?? 0;
  const next =
    tournament.status === 'finished'
      ? { text: 'The tournament is finished. See the final standings', href: `${base}/standings` }
      : !current
        ? {
            text: activePlayers < 2 ? `Add ${isTeam ? 'teams' : 'players'} to get started` : 'Check availability and draw Round 1',
            href: activePlayers < 2 ? `${base}/${isTeam ? 'teams' : 'players'}` : `${base}/rounds/1/availability`,
          }
        : current.status === 'draft'
          ? { text: `Check the Round ${n} draw and publish it`, href: `${base}/rounds/${n}/draw` }
          : openBoards > 0
            ? { text: `Enter results for Round ${n} (${openBoards} boards left)`, href: `${base}/rounds/${n}/results` }
            : n < tournament.total_rounds
              ? { text: `Check availability for Round ${n + 1}`, href: `${base}/rounds/${n + 1}/availability` }
              : { text: 'Complete the tournament', href: `${base}/rounds/${n}/results` };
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

      <Link
        href={next.href}
        className="mb-4 flex items-center justify-between gap-3 rounded-lg bg-primary px-4 py-3 font-medium text-primary-foreground hover:bg-primary/90"
      >
        <span>{next.text}</span>
        <span aria-hidden>→</span>
      </Link>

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
