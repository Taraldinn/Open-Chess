import { notFound, redirect } from 'next/navigation';
import { getTournamentBySlugAction } from '@/lib/actions/tournaments';
import { verifyUserIsTournamentAdmin } from '@/lib/actions/authGuards';
import { createClient } from '@/lib/supabase/server';
import { TournamentManageHeader } from '@/components/tournament/TournamentManageHeader';
import { supportsAvailability } from '@/lib/availability';
import { AvailabilityClient } from './AvailabilityClient';

interface Props {
  params: Promise<{ slug: string; round: string }>;
}

export default async function AvailabilityPage({ params }: Props) {
  const { slug, round } = await params;
  const n = Number(round);
  if (!Number.isInteger(n) || n < 1) notFound();
  if (!(await verifyUserIsTournamentAdmin(slug))) redirect(`/t/${slug}?error=unauthorized`);

  const tournament = await getTournamentBySlugAction(slug);
  if (!tournament || n > tournament.total_rounds) notFound();

  const isTeam = tournament.format === 'team_swiss';
  let teams: { id: string; name: string }[] = [];
  if (isTeam) {
    const supabase = (await createClient()) as any;
    const { data } = await supabase
      .from('teams')
      .select('id, name, seed, status')
      .eq('tournament_id', tournament.id)
      .eq('status', 'active')
      .order('seed', { ascending: true });
    teams = (data as any[]) || [];
  }

  const players = ((tournament.players || []) as any[])
    .filter((p) => p.status === 'active')
    .sort((a, b) => (a.seed ?? 9999) - (b.seed ?? 9999))
    .map((p) => ({ id: p.id, name: p.name, teamId: p.team_id ?? null, substitute: p.team_role === 'substitute' }));

  const rounds = (tournament.rounds || []) as any[];
  const thisRound = rounds.find((r) => r.number === n);
  const previous = rounds.find((r) => r.number === n - 1);
  // The next round can be drawn once the one before it has every result.
  const canDraw =
    !thisRound &&
    n === (tournament.current_round ?? 0) + 1 &&
    (n === 1 || (previous?.games ?? []).every((g: any) => g.result !== 'unplayed'));
  const unavailable = tournament.settings?.roundUnavailable || {};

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
      <AvailabilityClient
        key={n}
        tournamentId={tournament.id}
        slug={slug}
        roundNumber={n}
        players={players}
        teams={teams}
        initialAway={unavailable[String(n)] ?? []}
        previousAway={n > 1 ? (unavailable[String(n - 1)] ?? []) : null}
        roundStatus={thisRound?.status ?? null}
        canDraw={canDraw}
        supported={supportsAvailability(tournament.format)}
      />
    </div>
  );
}
