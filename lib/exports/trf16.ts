import type { PastGame, PlayerInfo, StandingRow, TournamentFormat } from '@/lib/formats/types';

export interface Trf16Input {
  tournamentName: string;
  venue?: string | null;
  startDate?: string | null;
  timeControl?: string | null;
  format: TournamentFormat | string;
  totalRounds: number;
  players: PlayerInfo[];
  games: PastGame[];
  standings: StandingRow[];
}

function padRight(val: string, len: number): string {
  return val.slice(0, len).padEnd(len, ' ');
}

function padLeft(val: string | number, len: number): string {
  return String(val).slice(0, len).padStart(len, ' ');
}

function formatTournamentType(format: string): string {
  switch (format) {
    case 'round_robin':
      return 'Individual: Round-Robin';
    case 'double_round_robin':
      return 'Individual: Double Round-Robin';
    case 'team_swiss':
      return 'Team: Swiss-System';
    default:
      return 'Individual: Swiss-System';
  }
}

/**
 * Generates a FIDE-compliant TRF16 (.trf) tournament report string.
 */
export function generateTrf16Export(input: Trf16Input): string {
  const { tournamentName, venue, startDate, timeControl, format, totalRounds, players, games, standings } = input;

  const sortedBySeed = [...players].sort((a, b) => (a.seed ?? 9999) - (b.seed ?? 9999));
  const startRankById = new Map<string, number>();
  sortedBySeed.forEach((p, idx) => startRankById.set(p.id, idx + 1));

  const standingById = new Map<string, StandingRow>();
  standings.forEach((s) => standingById.set(s.playerId, s));

  const ratedCount = sortedBySeed.filter((p) => (p.rating ?? 0) > 0).length;
  const dateStr = startDate ? startDate.slice(0, 10).replace(/-/g, '/') : '';

  const lines: string[] = [
    `012 ${tournamentName}`,
    ...(venue ? [`022 ${venue}`] : []),
    ...(dateStr ? [`042 ${dateStr}`] : []),
    `062 ${sortedBySeed.length}`,
    `072 ${ratedCount}`,
    `092 ${formatTournamentType(format)}`,
    ...(timeControl ? [`122 ${timeControl}`] : []),
  ];

  for (const p of sortedBySeed) {
    const startRank = startRankById.get(p.id) ?? 0;
    const st = standingById.get(p.id);
    const title = padLeft(p.title ?? '', 3);
    const name = padRight(p.name, 33);
    const rating = padLeft(p.rating && p.rating > 0 ? p.rating : 0, 4);
    const fed = padLeft((p.federation ?? '').toUpperCase(), 3);
    const fideId = padLeft(p.fideId ?? '', 11);
    const birthYear = padLeft(p.birthYear ?? '', 4);
    const pts = padLeft((st?.score ?? 0).toFixed(1), 4);
    const finalRank = padLeft(st?.rank ?? startRank, 4);

    let roundCols = '';
    for (let r = 1; r <= totalRounds; r++) {
      const g = games.find(
        (game) => game.roundNumber === r && (game.whiteId === p.id || game.blackId === p.id)
      );

      if (!g) {
        roundCols += '  0000 - Z';
        continue;
      }

      if (g.result === 'bye') {
        roundCols += '  0000 - F';
        continue;
      }
      if (g.result === 'half_point_bye') {
        roundCols += '  0000 - H';
        continue;
      }
      if (g.result === 'zero_point_bye') {
        roundCols += '  0000 - Z';
        continue;
      }
      if (g.result === 'unplayed') {
        roundCols += '  0000 - U';
        continue;
      }

      const isWhite = g.whiteId === p.id;
      const oppId = isWhite ? g.blackId : g.whiteId;
      const oppRank = oppId ? padLeft(startRankById.get(oppId) ?? 0, 4).replace(/ /g, '0') : '0000';
      const colorChar = isWhite ? 'w' : 'b';

      let resChar = '0';
      if (g.result === 'draw') {
        resChar = '=';
      } else if (g.result === 'double_forfeit') {
        resChar = '-';
      } else if (isWhite) {
        if (g.result === 'white_win') resChar = '1';
        else if (g.result === 'black_forfeit_win') resChar = '+';
        else if (g.result === 'white_forfeit_win') resChar = '-';
      } else {
        if (g.result === 'black_win') resChar = '1';
        else if (g.result === 'white_forfeit_win') resChar = '+';
        else if (g.result === 'black_forfeit_win') resChar = '-';
      }

      roundCols += `  ${oppRank} ${colorChar} ${resChar}`;
    }

    lines.push(
      `001 ${padLeft(startRank, 4)}   ${title} ${name} ${rating} ${fed} ${fideId} ${birthYear}      ${pts} ${finalRank}${roundCols}`
    );
  }

  return lines.join('\n') + '\n';
}
