import { notFound, redirect } from 'next/navigation';
import { getTournamentBySlugAction } from '@/lib/actions/tournaments';
import { verifyUserIsTournamentAdmin } from '@/lib/actions/authGuards';
import { TournamentManageHeader } from '@/components/tournament/TournamentManageHeader';
import { RoundsManagementClient } from './RoundsManagementClient';
import { createClient } from '@/lib/supabase/server';

interface ViewProps {
  slug: string;
  view?: 'all' | 'draw' | 'results';
  roundNumber?: number;
}

/** Loads a tournament's rounds and renders the round screen for one view. */
export async function RoundsPageView({ slug, view = 'all', roundNumber }: ViewProps) {
  const isAuthorized = await verifyUserIsTournamentAdmin(slug);
  if (!isAuthorized) {
    redirect(`/t/${slug}?error=unauthorized`);
  }

  const tournament = await getTournamentBySlugAction(slug);

  if (!tournament) {
    notFound();
  }

  // Map games with their corresponding white and black players
  const playerMap = new Map<string, any>();
  for (const p of tournament.players || []) {
    playerMap.set(p.id, p);
  }

  const roundsWithPlayers = (tournament.rounds || [])
    .sort((a: any, b: any) => a.number - b.number)
    .map((r: any) => ({
      id: r.id,
      number: r.number,
      status: r.status,
      pairing_method: r.pairing_method,
      games: (r.games || [])
        .sort((g1: any, g2: any) => g1.board - g2.board)
        .map((g: any) => ({
          id: g.id,
          board: g.board,
          whiteId: g.white_id,
          blackId: g.black_id,
          result: g.result,
          whitePlayer: g.white_id ? playerMap.get(g.white_id) : null,
          blackPlayer: g.black_id ? playerMap.get(g.black_id) : null,
        })),
    }));

  const isTeam = tournament.format === 'team_swiss';
  let teamNames: Record<string, string> = {};
  if (isTeam) {
    const supabase = (await createClient()) as any;
    const { data: teamRows } = await supabase
      .from('teams')
      .select('id, name')
      .eq('tournament_id', tournament.id);
    teamNames = Object.fromEntries(((teamRows as any[]) || []).map((t) => [t.id, t.name]));
  }
  const playerTeam: Record<string, string> = Object.fromEntries(
    (tournament.players || []).filter((p: any) => p.team_id).map((p: any) => [p.id, p.team_id])
  );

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

      <RoundsManagementClient
        tournament={tournament}
        initialRounds={roundsWithPlayers}
        playerTeam={isTeam ? playerTeam : undefined}
        teamNames={isTeam ? teamNames : undefined}
        view={view}
        roundNumber={roundNumber}
      />
    </div>
  );
}
