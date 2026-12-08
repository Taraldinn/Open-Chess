import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTournamentBySlugAction } from '@/lib/actions/tournaments';
import type { PastGame, PlayerInfo } from '@/lib/formats';
import { createClient } from '@/lib/supabase/server';
import { computeStandingsEngine } from '@/lib/tiebreaks/engine';
import { isPublicHomepageEnabled } from '@/lib/tournament-settings';
import type { GameResult, PlayerStatus, RoundStatus, TournamentNoticeRow } from '@/types/database';
import { PlayerPortalClient, type PortalGameItem } from './PlayerPortalClient';

interface Props {
  params: Promise<{ slug: string; token: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, token } = await params;
  return {
    manifest: `/t/${encodeURIComponent(slug)}/my/${encodeURIComponent(token)}/manifest.webmanifest`,
  };
}

interface TournamentRoundRow {
  number: number;
  status: RoundStatus;
  games?: Array<{
    id: string;
    board: number;
    white_id: string;
    black_id: string | null;
    result: GameResult;
  }>;
}

interface TournamentPlayerRow {
  id: string;
  name: string;
  rating: number | null;
  club: string | null;
  seed: number | null;
  status: PlayerStatus;
}

type ResolvePortalRpcClient = {
  rpc(
    fn: 'resolve_player_portal',
    args: { p_slug: string; p_token: string }
  ): Promise<{
    data: { player_id: string; tournament_id: string }[] | null;
    error: { message?: string } | null;
  }>;
  rpc(
    fn: 'get_portal_notices',
    args: { p_slug: string; p_token: string }
  ): Promise<{
    data: TournamentNoticeRow[] | null;
    error: { message?: string } | null;
  }>;
};

function buildPortalGameItem(
  game: {
    id: string;
    roundNumber: number;
    roundStatus: RoundStatus;
    board: number;
    whiteId: string;
    blackId: string | null;
    result: GameResult;
  },
  playerId: string,
  playerMap: Map<string, TournamentPlayerRow>,
  scoring: { winPoints: number; drawPoints: number; byePoints: number }
): PortalGameItem {
  const isBye = game.result === 'bye' || game.blackId === null;
  const isWhite = game.whiteId === playerId;
  const oppId = isWhite ? game.blackId : game.whiteId;
  const opp = oppId ? playerMap.get(oppId) : null;

  let outcomeText = 'Unplayed';
  let outcomeTone: PortalGameItem['outcomeTone'] = 'unplayed';
  let points: number | null = null;

  if (game.result === 'half_point_bye') {
    outcomeText = '0.5 (Half-point Bye)';
    outcomeTone = 'bye';
    points = scoring.drawPoints;
  } else if (game.result === 'zero_point_bye') {
    outcomeText = '0 (Zero-point Bye)';
    outcomeTone = 'bye';
    points = 0;
  } else if (game.result === 'double_forfeit') {
    outcomeText = '0F - 0F';
    outcomeTone = 'loss';
    points = 0;
  } else if (isBye) {
    outcomeText = '1 - 0 (Bye)';
    outcomeTone = 'bye';
    points = scoring.byePoints;
  } else if (game.result === 'draw') {
    outcomeText = '½ - ½';
    outcomeTone = 'draw';
    points = scoring.drawPoints;
  } else if (
    (isWhite && (game.result === 'white_win' || game.result === 'black_forfeit_win')) ||
    (!isWhite && (game.result === 'black_win' || game.result === 'white_forfeit_win'))
  ) {
    outcomeText = 'Won';
    outcomeTone = 'win';
    points = scoring.winPoints;
  } else if (game.result !== 'unplayed') {
    outcomeText = 'Lost';
    outcomeTone = 'loss';
    points = 0;
  }

  return {
    id: game.id,
    roundNumber: game.roundNumber,
    roundStatus: game.roundStatus,
    board: game.board,
    color: isBye ? 'bye' : isWhite ? 'white' : 'black',
    opponentId: isBye ? null : oppId,
    opponentName: isBye ? null : opp?.name || 'Unknown',
    opponentRating: isBye ? null : opp?.rating ?? null,
    result: game.result,
    outcomeText,
    outcomeTone,
    points,
  };
}

export default async function PrivatePlayerPortalPage({ params }: Props) {
  const { slug, token } = await params;

  const supabase = (await createClient()) as unknown as ResolvePortalRpcClient;
  const { data: resolved, error: resolveError } = await supabase.rpc(
    'resolve_player_portal',
    {
      p_slug: slug,
      p_token: token,
    }
  );

  const portalMatch = Array.isArray(resolved) ? resolved[0] : resolved;
  if (resolveError || !portalMatch?.player_id || !portalMatch?.tournament_id) {
    notFound();
  }

  const [tournament, noticesResult] = await Promise.all([
    getTournamentBySlugAction(slug),
    supabase.rpc('get_portal_notices', {
      p_slug: slug,
      p_token: token,
    }),
  ]);

  if (noticesResult.error) {
    throw new Error(noticesResult.error.message || 'Failed to load tournament notices');
  }
  const notices = noticesResult.data || [];

  if (!tournament || tournament.id !== portalMatch.tournament_id) {
    notFound();
  }

  const rawPlayers: TournamentPlayerRow[] = tournament.players || [];
  const player = rawPlayers.find((p) => p.id === portalMatch.player_id);
  if (!player) {
    notFound();
  }

  const playerMap = new Map<string, TournamentPlayerRow>();
  for (const p of rawPlayers) {
    playerMap.set(p.id, p);
  }

  const allGames: PastGame[] = [];
  const visiblePlayerGames: Array<{
    id: string;
    roundNumber: number;
    roundStatus: RoundStatus;
    board: number;
    whiteId: string;
    blackId: string | null;
    result: GameResult;
  }> = [];

  const sortedRounds: TournamentRoundRow[] = [...(tournament.rounds || [])].sort(
    (a, b) => a.number - b.number
  );

  for (const r of sortedRounds) {
    const isVisibleRound = r.status === 'published' || r.status === 'completed';
    if (!isVisibleRound) continue;

    for (const g of r.games || []) {
      allGames.push({
        id: g.id,
        roundNumber: r.number,
        board: g.board,
        whiteId: g.white_id,
        blackId: g.black_id,
        result: g.result,
      });

      if (g.white_id === player.id || g.black_id === player.id) {
        visiblePlayerGames.push({
          id: g.id,
          roundNumber: r.number,
          roundStatus: r.status,
          board: g.board,
          whiteId: g.white_id,
          blackId: g.black_id,
          result: g.result,
        });
      }
    }
  }

  const players: PlayerInfo[] = rawPlayers.map((p) => ({
    id: p.id,
    name: p.name,
    rating: p.rating,
    club: p.club,
    seed: p.seed,
    status: p.status,
  }));

  const standings = computeStandingsEngine({
    players,
    games: allGames,
    settings: tournament.settings,
  });

  const playerStanding = standings.find((s) => s.playerId === player.id);

  const scoring = {
    winPoints: tournament.settings?.winPoints ?? 1,
    drawPoints: tournament.settings?.drawPoints ?? 0.5,
    byePoints: tournament.settings?.byePoints ?? 1,
  };

  const gameHistory = visiblePlayerGames.map((g) =>
    buildPortalGameItem(g, player.id, playerMap, scoring)
  );

  const currentMatchup =
    gameHistory.length > 0 ? gameHistory[gameHistory.length - 1] : null;

  return (
    <PlayerPortalClient
      tournament={{
        id: tournament.id,
        slug: tournament.slug,
        name: tournament.name,
        status: tournament.status,
        currentRound: tournament.current_round ?? 0,
        totalRounds: tournament.total_rounds ?? 0,
        timeControl: tournament.time_control ?? null,
        venue: tournament.venue ?? null,
      }}
      player={{
        id: player.id,
        name: player.name,
        rating: player.rating,
        club: player.club,
        seed: player.seed,
        status: player.status,
      }}
      score={playerStanding?.score ?? 0}
      rank={playerStanding?.rank ?? null}
      totalPlayers={players.length}
      colorHistory={playerStanding?.colorHistory ?? []}
      currentMatchup={currentMatchup}
      gameHistory={gameHistory}
      notices={notices}
      publicHomepageEnabled={isPublicHomepageEnabled(tournament)}
      token={token}
      vapidPublicKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || null}
    />
  );
}
