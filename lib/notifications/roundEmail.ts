import { isSmtpConfigured } from '@/lib/email/smtp';
import { sendEmailBatch } from '@/lib/email/notice';
import { buildRoundEmail, type RoundEmailKind, type StandingsTable } from '@/lib/email/round';
import { ensurePortalTokens } from '@/lib/email/portalTokens';
import { getRequestOrigin } from '@/lib/utils/origin';
import { logEmail } from '@/lib/email/log';
import { loadPlayerEmails } from '@/lib/participantContacts';
import { computeStandingsEngine } from '@/lib/tiebreaks/engine';
import { computeTeamStandings } from '@/lib/formats/teamSwiss';
import type { PastGame, PlayerInfo, TeamInfo } from '@/lib/formats/types';

export interface RoundEmailSummary {
  sent: number;
  failed: number;
  skippedNoEmail: number;
  error?: string;
}

const STANDINGS_LIMIT = 30;

/**
 * Emails every player of the tournament the draw or results of one round.
 * Admin context only. Never throws: a mail problem must not undo a publish or a pairing.
 */
export async function sendRoundEmails(
  supabase: any,
  tournamentId: string,
  roundNumber: number,
  kind: RoundEmailKind
): Promise<RoundEmailSummary> {
  const none = { sent: 0, failed: 0, skippedNoEmail: 0 };
  try {
    if (!isSmtpConfigured()) return { ...none, error: 'Email is not set up.' };

    const [t, p, r, g, tm] = await Promise.all([
      supabase.from('tournaments').select('name, slug, format, settings').eq('id', tournamentId).single(),
      supabase.from('players').select('*').eq('tournament_id', tournamentId),
      supabase.from('rounds').select('id, number').eq('tournament_id', tournamentId),
      supabase.from('games').select('round_id, board, white_id, black_id, result').eq('tournament_id', tournamentId),
      supabase.from('teams').select('id, name, seed, status').eq('tournament_id', tournamentId),
    ]);
    const failure = [t, p, r, g, tm].find((x) => x.error);
    if (failure) throw new Error(failure.error.message);

    const tournament = t.data;
    const numberByRound = new Map<string, number>((r.data || []).map((x: any) => [x.id, x.number]));
    const games: PastGame[] = (g.data || [])
      .map((x: any, i: number) => ({
        id: String(i),
        roundNumber: numberByRound.get(x.round_id) ?? 0,
        board: x.board,
        whiteId: x.white_id,
        blackId: x.black_id,
        result: x.result,
      }))
      // Standings and draw never include anything later than the round being announced.
      .filter((x: PastGame) => x.roundNumber > 0 && x.roundNumber <= roundNumber);
    const roundGames = games.filter((x) => x.roundNumber === roundNumber);
    if (roundGames.length === 0) return none;

    const players: PlayerInfo[] = (p.data || []).map((x: any) => ({
      id: x.id,
      name: x.name,
      rating: x.rating,
      club: x.club,
      seed: x.seed,
      status: x.status,
      teamId: x.team_id,
      teamRole: x.team_role,
    }));
    const teams: TeamInfo[] = tm.data || [];
    const teamName = new Map(teams.map((x) => [x.id, x.name]));
    const labelById = new Map(
      players.map((x) => {
        const team = x.teamId ? teamName.get(x.teamId) : undefined;
        return [x.id, team ? `${x.name} (${team})` : x.name];
      })
    );

    const standings =
      kind === 'results'
        ? standingsTable(tournament.format === 'team_swiss', players, games, tournament.settings, teams)
        : null;

    const emails = await loadPlayerEmails(supabase, tournamentId);
    const active = players.filter((x) => x.status !== 'withdrawn');
    const targets = active.filter((x) => emails.has(x.id));
    const skippedNoEmail = active.length - targets.length;
    if (targets.length === 0) return { ...none, skippedNoEmail };

    const tokens = await ensurePortalTokens(supabase, tournamentId, targets.map((x) => x.id));
    const origin = await getRequestOrigin();
    const batch = await sendEmailBatch(
      targets.map((x) => ({
        to: emails.get(x.id)!,
        ...buildRoundEmail(
          { tournamentName: tournament.name, roundNumber, kind, games: roundGames, labelById, standings },
          {
            id: x.id,
            name: x.name,
            portalUrl: tokens[x.id] ? `${origin}/t/${tournament.slug}/my/${tokens[x.id]}` : null,
          }
        ),
      }))
    );
    await logEmail(supabase, tournamentId, {
      subject: `Round ${roundNumber} ${kind === 'draw' ? 'draw' : 'results and standings'}`,
      sent: batch.sent,
      failed: batch.failed.length,
      skipped: skippedNoEmail,
    });
    return { sent: batch.sent, failed: batch.failed.length, skippedNoEmail };
  } catch (err: any) {
    console.warn(`Round ${roundNumber} ${kind} email failed:`, err);
    return { ...none, error: err?.message || 'Email delivery failed.' };
  }
}

function standingsTable(
  isTeam: boolean,
  players: PlayerInfo[],
  games: PastGame[],
  settings: any,
  teams: TeamInfo[]
): StandingsTable {
  if (isTeam) {
    return {
      header: ['#', 'Team', 'Match pts', 'Board pts'],
      rows: computeTeamStandings({ players, games, settings, teams }).map((s) => [
        s.rank,
        s.teamName,
        s.matchPoints,
        s.gamePoints,
      ]),
    };
  }
  return {
    header: ['#', 'Player', 'Points'],
    rows: computeStandingsEngine({ players, games, settings })
      .slice(0, STANDINGS_LIMIT)
      .map((s) => [s.rank, s.playerName, s.score]),
  };
}
