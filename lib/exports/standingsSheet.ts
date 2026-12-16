import type { StandingRow } from '@/lib/formats/types';
import type { TeamStandingRow } from '@/lib/formats/teamSwiss';
import { formatTieBreak, selectedTieBreaks, TIEBREAK_META } from '@/lib/tiebreaks/labels';
import type { TieBreakType } from '@/types/database';

/** A standings table as plain text, shared by the screen and every download. */
export interface Sheet {
  title: string;
  subtitle: string;
  columns: string[];
  rows: string[][];
}

export function teamSheet(title: string, subtitle: string, standings: TeamStandingRow[]): Sheet {
  // "Wins" and Buchholz already have their own columns.
  const extra = (Object.keys(standings[0]?.tiebreaks ?? {}) as TieBreakType[]).filter(
    (key) => key !== 'wins' && key !== 'buchholz'
  );
  // Teams level on everything that ranks them share a place, shown as "2=", as on screen.
  const place = (row: TeamStandingRow) => {
    const tied = standings.filter(
      (o) => o.matchPoints === row.matchPoints && o.gamePoints === row.gamePoints && o.teamBuchholz === row.teamBuchholz
    );
    return tied.length > 1 ? `${tied[0].rank}=` : String(row.rank);
  };
  return {
    title,
    subtitle,
    columns: ['#', 'Team', 'W', 'D', 'L', 'Match pts', 'Board pts', 'Buchholz', ...extra.map((k) => TIEBREAK_META[k].label)],
    rows: standings.map((s) =>
      [place(s), s.teamName, s.matchWins, s.matchDraws, s.matchLosses, s.matchPoints, s.gamePoints, s.teamBuchholz]
        .map(String)
        .concat(extra.map((key) => formatTieBreak(key, s.tiebreaks?.[key])))
    ),
  };
}

export function playerSheet(
  title: string,
  subtitle: string,
  standings: StandingRow[],
  tieBreaks: TieBreakType[] | undefined,
  teamOf?: (playerId: string) => string | undefined
): Sheet {
  const keys = selectedTieBreaks(tieBreaks).filter((key) => key !== 'wins');
  return {
    title,
    subtitle,
    columns: ['#', 'Player', ...(teamOf ? ['Team'] : []), 'Played', 'W', 'D', 'L', 'Points', ...keys.map((k) => TIEBREAK_META[k].label)],
    rows: standings.map((s) => [
      String(s.rank),
      s.playerName,
      ...(teamOf ? [teamOf(s.playerId) ?? '—'] : []),
      ...[s.played, s.wins, s.draws, s.losses, s.score].map(String),
      ...keys.map((key) => formatTieBreak(key, s.tiebreaks?.[key])),
    ]),
  };
}
