import type { GameResult, PastGame, PlayerInfo } from '@/lib/formats/types';

export interface PgnExportInput {
  tournamentName: string;
  venue?: string | null;
  startDate?: string | null;
  players: PlayerInfo[];
  games: PastGame[];
}

function toPgnResult(result: GameResult): string {
  switch (result) {
    case 'white_win':
    case 'black_forfeit_win':
      return '1-0';
    case 'black_win':
    case 'white_forfeit_win':
      return '0-1';
    case 'draw':
      return '1/2-1/2';
    default:
      return '*';
  }
}

/**
 * Generates PGN game skeletons for all non-bye games in the tournament.
 */
export function generatePgnExport(input: PgnExportInput): string {
  const { tournamentName, venue, startDate, players, games } = input;
  const playerMap = new Map(players.map((p) => [p.id, p]));
  const dateStr = startDate ? startDate.slice(0, 10).replace(/-/g, '.') : '????.??.??';
  const site = venue || 'Open-Chess';

  const sortedGames = [...games]
    .filter((g) => g.whiteId && g.blackId && g.result !== 'bye' && g.result !== 'half_point_bye' && g.result !== 'zero_point_bye')
    .sort((a, b) => a.roundNumber - b.roundNumber || a.board - b.board);

  return sortedGames
    .map((g) => {
      const white = playerMap.get(g.whiteId!);
      const black = playerMap.get(g.blackId!);
      const pgnRes = toPgnResult(g.result);
      const headers = [
        `[Event "${tournamentName.replace(/"/g, "'")}"]`,
        `[Site "${site.replace(/"/g, "'")}"]`,
        `[Date "${dateStr}"]`,
        `[Round "${g.roundNumber}.${g.board}"]`,
        `[White "${(white?.name || 'Unknown').replace(/"/g, "'")}"]`,
        `[Black "${(black?.name || 'Unknown').replace(/"/g, "'")}"]`,
        `[Result "${pgnRes}"]`,
        ...(white?.rating ? [`[WhiteElo "${white.rating}"]`] : []),
        ...(black?.rating ? [`[BlackElo "${black.rating}"]`] : []),
      ];
      return `${headers.join('\n')}\n\n${pgnRes}\n`;
    })
    .join('\n');
}
