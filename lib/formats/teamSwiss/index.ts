import type {
  FormatEngine,
  PairingBoard,
  PairingContext,
  PairingResult,
  PastGame,
  PlayerInfo,
  StandingRow,
  StandingsContext,
  TeamInfo,
  ValidationResult,
} from '../types';
import type { TieBreakType, TournamentSettings } from '@/types/database';
import { solveSwissMatching, PlayerNode } from '../swiss/matching';
import { assignColors, computeColorProfile } from '../swiss/colors';
import { selectByePlayer } from '../swiss/byes';
import { replacedPairs, shuffled, shuffleForPairs } from '../shuffle';
import { computeStandingsEngine, TIEBREAKS } from '../../tiebreaks/engine';
import { selectedTieBreaks } from '../../tiebreaks/labels';
import {
  teamDirectEncounterClasses,
  teamDirectEncounterPoints,
  type TeamEncounter,
} from '../../tiebreaks/teamDirectEncounter';

const TEAM_BOARD_COUNT = 4;

export interface TeamStandingRow {
  rank: number;
  teamId: string;
  teamName: string;
  matchPoints: number;
  gamePoints: number;
  matchesPlayed: number;
  matchWins: number;
  matchDraws: number;
  matchLosses: number;
  teamBuchholz: number;
  /** The organizer's selected tie-breaks, worked out on match results, in their order. */
  tiebreaks: Partial<Record<TieBreakType, number>>;
  /** Rows with the same value are level on everything the ranking uses and share a place. */
  tieGroup: number;
}

interface ResolvedTeam {
  team: TeamInfo;
  lineup: PlayerInfo[]; // Ordered boards 1..4
}

function resolveTeams(players: PlayerInfo[], teams: TeamInfo[] | undefined, roundNumber: number): ResolvedTeam[] {
  const activePlayers = players.filter(
    (p) =>
      p.status === 'active' &&
      p.teamId &&
      (p.withdrawnAfterRound === null || p.withdrawnAfterRound === undefined || p.withdrawnAfterRound >= roundNumber)
  );

  const byTeam = new Map<string, PlayerInfo[]>();
  for (const p of activePlayers) {
    const tid = p.teamId!;
    if (!byTeam.has(tid)) byTeam.set(tid, []);
    byTeam.get(tid)!.push(p);
  }

  const teamList: TeamInfo[] =
    teams && teams.length > 0
      ? teams.filter((t) => t.status === 'active')
      : Array.from(byTeam.keys()).map((id, idx) => ({
          id,
          name: `Team ${idx + 1}`,
          seed: idx + 1,
          status: 'active',
        }));

  const resolved: ResolvedTeam[] = [];
  for (const team of teamList) {
    const members = byTeam.get(team.id) ?? [];
    if (members.length === 0) continue;

    // Regulars first (ordered by seed ASC, rating DESC), then substitutes if < 4 regulars
    const regulars = members
      .filter((m) => m.teamRole !== 'substitute')
      .sort((a, b) => (a.seed ?? 9999) - (b.seed ?? 9999) || (b.rating ?? 0) - (a.rating ?? 0));
    const subs = members
      .filter((m) => m.teamRole === 'substitute')
      .sort((a, b) => (a.seed ?? 9999) - (b.seed ?? 9999) || (b.rating ?? 0) - (a.rating ?? 0));

    const lineup = [...regulars, ...subs].slice(0, TEAM_BOARD_COUNT);
    resolved.push({ team, lineup });
  }

  resolved.sort((a, b) => (a.team.seed ?? 9999) - (b.team.seed ?? 9999));
  return resolved;
}

function buildTeamPastGames(
  players: PlayerInfo[],
  pastGames: PastGame[],
  settings: TournamentSettings
): {
  teamGames: PastGame[];
  matchScores: Map<string, number>;
  gameScores: Map<string, number>;
  encounters: TeamEncounter[];
} {
  const playerTeam = new Map<string, string>();
  for (const p of players) {
    if (p.teamId) playerTeam.set(p.id, p.teamId);
  }

  const winPts = settings.winPoints ?? 1;
  const drawPts = settings.drawPoints ?? 0.5;

  // Group board games by roundNumber + unordered team pair
  const rounds = new Map<number, PastGame[]>();
  for (const g of pastGames) {
    if (!rounds.has(g.roundNumber)) rounds.set(g.roundNumber, []);
    rounds.get(g.roundNumber)!.push(g);
  }

  const teamGames: PastGame[] = [];
  const matchScores = new Map<string, number>();
  const gameScores = new Map<string, number>();
  const encounters: TeamEncounter[] = [];

  for (const [roundNum, rGames] of Array.from(rounds.entries()).sort((a, b) => a[0] - b[0])) {
    const matchMap = new Map<
      string,
      { teamA: string; teamB: string | null; ptsA: number; ptsB: number; board1WhiteTeam: string }
    >();

    // Teams that have a real opponent this round: their empty boards belong to that match.
    const opposed = new Set<string>();
    for (const g of rGames) {
      const w = g.whiteId ? playerTeam.get(g.whiteId) : undefined;
      const b = g.blackId ? playerTeam.get(g.blackId) : undefined;
      if (w && b && w !== b) {
        opposed.add(w);
        opposed.add(b);
      }
    }
    const walkovers: string[] = [];

    for (const g of rGames) {
      if (g.result === 'unplayed') continue;
      const tW = g.whiteId ? playerTeam.get(g.whiteId) : undefined;
      const tB = g.blackId ? playerTeam.get(g.blackId) : undefined;

      if (!tW && !tB) continue;

      if (g.result === 'bye' || !g.blackId || !tB) {
        const byeTeam = tW || tB;
        if (!byeTeam) continue;
        if (opposed.has(byeTeam)) {
          walkovers.push(byeTeam);
          continue;
        }
        const key = `bye-${byeTeam}`;
        if (!matchMap.has(key)) {
          matchMap.set(key, {
            teamA: byeTeam,
            teamB: null,
            ptsA: 0,
            ptsB: 0,
            board1WhiteTeam: byeTeam,
          });
        }
        matchMap.get(key)!.ptsA += settings.byePoints ?? 1;
        continue;
      }

      if (tW === tB || !tW) continue;
      const [teamA, teamB] = tW < tB ? [tW, tB] : [tB, tW];
      const key = `${teamA}::${teamB}`;
      if (!matchMap.has(key)) {
        matchMap.set(key, {
          teamA,
          teamB,
          ptsA: 0,
          ptsB: 0,
          board1WhiteTeam: tW,
        });
      }
      const entry = matchMap.get(key)!;
      if (g.board % 4 === 1) {
        entry.board1WhiteTeam = tW;
      }

      let wPts = 0;
      let bPts = 0;
      if (g.result === 'white_win' || g.result === 'black_forfeit_win') wPts = winPts;
      else if (g.result === 'black_win' || g.result === 'white_forfeit_win') bPts = winPts;
      else if (g.result === 'draw') {
        wPts = drawPts;
        bPts = drawPts;
      }

      if (tW === teamA) {
        entry.ptsA += wPts;
        entry.ptsB += bPts;
      } else {
        entry.ptsA += bPts;
        entry.ptsB += wPts;
      }
    }

    for (const team of walkovers) {
      const pts = settings.byePoints ?? 1;
      const match = Array.from(matchMap.values()).find((m) => m.teamB && (m.teamA === team || m.teamB === team));
      // No board of that match is decided yet: count the point, leave the match open.
      if (!match) gameScores.set(team, (gameScores.get(team) ?? 0) + pts);
      else if (match.teamA === team) match.ptsA += pts;
      else match.ptsB += pts;
    }

    let matchBoard = 1;
    for (const m of matchMap.values()) {
      gameScores.set(m.teamA, (gameScores.get(m.teamA) ?? 0) + m.ptsA);
      if (m.teamB === null) {
        matchScores.set(m.teamA, (matchScores.get(m.teamA) ?? 0) + 2);
        teamGames.push({
          id: `tm-${roundNum}-${matchBoard}`,
          roundNumber: roundNum,
          board: matchBoard++,
          whiteId: m.teamA,
          blackId: null,
          result: 'bye',
        });
        continue;
      }

      gameScores.set(m.teamB, (gameScores.get(m.teamB) ?? 0) + m.ptsB);
      encounters.push({ teamA: m.teamA, teamB: m.teamB, ptsA: m.ptsA, ptsB: m.ptsB });

      const whiteTeam = m.board1WhiteTeam;
      const blackTeam = whiteTeam === m.teamA ? m.teamB : m.teamA;
      const whitePts = whiteTeam === m.teamA ? m.ptsA : m.ptsB;
      const blackPts = whiteTeam === m.teamA ? m.ptsB : m.ptsA;

      let result: PastGame['result'] = 'draw';
      if (whitePts > blackPts) {
        result = 'white_win';
        matchScores.set(whiteTeam, (matchScores.get(whiteTeam) ?? 0) + 2);
      } else if (blackPts > whitePts) {
        result = 'black_win';
        matchScores.set(blackTeam, (matchScores.get(blackTeam) ?? 0) + 2);
      } else {
        matchScores.set(whiteTeam, (matchScores.get(whiteTeam) ?? 0) + 1);
        matchScores.set(blackTeam, (matchScores.get(blackTeam) ?? 0) + 1);
      }

      teamGames.push({
        id: `tm-${roundNum}-${matchBoard}`,
        roundNumber: roundNum,
        board: matchBoard++,
        whiteId: whiteTeam,
        blackId: blackTeam,
        result,
      });
    }
  }

  return { teamGames, matchScores, gameScores, encounters };
}

export class TeamSwissEngine implements FormatEngine {
  id = 'team_swiss' as const;

  validateSettings(settings: TournamentSettings, teamCount: number, totalRounds: number): ValidationResult {
    if (teamCount < 2) {
      return { valid: false, error: 'Team Swiss requires at least 2 active teams.' };
    }
    const maxRounds = teamCount % 2 === 0 ? teamCount - 1 : teamCount;
    if (totalRounds > maxRounds) {
      return {
        valid: false,
        error: `Rounds cannot exceed ${maxRounds} for ${teamCount} teams under the no-repeat pairing rule.`,
      };
    }
    return { valid: true };
  }

  suggestedRounds(teamCount: number): number {
    if (teamCount <= 2) return 1;
    return Math.ceil(Math.log2(teamCount));
  }

  generateRound(ctx: PairingContext): PairingResult {
    const { roundNumber, players, pastGames, settings, teams } = ctx;
    const warnings: string[] = [];

    const resolvedTeams = resolveTeams(players, teams, roundNumber);
    if (resolvedTeams.length < 2) {
      return {
        boards: [],
        warnings: ['At least 2 active teams with players are required to generate team pairings.'],
      };
    }

    const { teamGames, matchScores, gameScores } = buildTeamPastGames(players, pastGames, settings);

    // Virtual PlayerInfo per team so we can reuse Swiss matching & bye selection
    const teamAsPlayers: PlayerInfo[] = resolvedTeams.map((rt, idx) => ({
      id: rt.team.id,
      name: rt.team.name,
      seed: rt.team.seed ?? idx + 1,
      status: 'active',
    }));

    const lineupsByTeam = new Map(resolvedTeams.map((rt) => [rt.team.id, rt.lineup]));

    // The organizer's "first round: random" setting (the default) also makes redraws reshuffle.
    const randomDraw = (settings.firstRound ?? 'random') === 'random';
    const teamByPlayer = new Map(players.map((p) => [p.id, p.teamId ?? undefined]));
    const avoid = replacedPairs(ctx.replacedBoards, (id) => teamByPlayer.get(id));
    if (randomDraw) teamAsPlayers.splice(0, teamAsPlayers.length, ...shuffled(teamAsPlayers));

    // Sort teams by Match Points DESC, Game Points DESC, Seed ASC (random draws: match points only)
    teamAsPlayers.sort((a, b) => {
      const mDiff = (matchScores.get(b.id) ?? 0) - (matchScores.get(a.id) ?? 0);
      if (mDiff !== 0 || randomDraw) return mDiff;
      const gDiff = (gameScores.get(b.id) ?? 0) - (gameScores.get(a.id) ?? 0);
      if (gDiff !== 0) return gDiff;
      return (a.seed ?? 9999) - (b.seed ?? 9999);
    });

    let pool = [...teamAsPlayers];
    let byeTeam: PlayerInfo | null = null;
    if (pool.length % 2 !== 0) {
      byeTeam = selectByePlayer(pool, teamGames);
      if (byeTeam) {
        pool = pool.filter((t) => t.id !== byeTeam!.id);
      }
    }

    let teamPairs: [PlayerInfo, PlayerInfo][] = [];

    if (roundNumber === 1 && randomDraw) {
      const order = shuffleForPairs(pool, avoid);
      for (let i = 0; i + 1 < order.length; i += 2) {
        teamPairs.push([order[i], order[i + 1]]);
      }
    } else if (roundNumber === 1) {
      const half = pool.length / 2;
      for (let i = 0; i < half; i++) {
        teamPairs.push([pool[i], pool[half + i]]);
      }
    } else {
      const nodes: PlayerNode[] = pool.map((t, idx) => ({
        index: idx,
        player: t,
        score: matchScores.get(t.id) ?? 0,
        profile: computeColorProfile(t.id, teamGames),
        floatedDownLastRound: false,
      }));

      let solution = solveSwissMatching(nodes, teamGames, 0, randomDraw ? avoid : undefined);
      if (!solution) {
        warnings.push('Relaxed team color restrictions to find a valid pairing.');
        solution = solveSwissMatching(nodes, teamGames, 1, randomDraw ? avoid : undefined);
      }

      if (!solution) {
        warnings.push('Repeat team pairing was required because no non-repeating pairing was available.');
        for (let i = 0; i + 1 < pool.length; i += 2) {
          teamPairs.push([pool[i], pool[i + 1]]);
        }
      } else {
        teamPairs = solution.pairs.map(([a, b]) => [a.player, b.player]);
      }
    }

    // Expand each team match into board-by-board chess pairings (alternating colors on boards 1..4)
    const boards: PairingBoard[] = [];
    let boardNum = 1;

    teamPairs.forEach(([tA, tB], matchIdx) => {
      let whiteTeam = tA;
      let blackTeam = tB;

      if (roundNumber === 1) {
        if (matchIdx % 2 !== 0) {
          whiteTeam = tB;
          blackTeam = tA;
        }
      } else {
        const profA = computeColorProfile(tA.id, teamGames);
        const profB = computeColorProfile(tB.id, teamGames);
        const colorRes = assignColors(profA, profB);
        if (colorRes.whiteId === tB.id) {
          whiteTeam = tB;
          blackTeam = tA;
        }
      }

      const lineupW = lineupsByTeam.get(whiteTeam.id) ?? [];
      const lineupB = lineupsByTeam.get(blackTeam.id) ?? [];
      const maxBoards = Math.max(lineupW.length, lineupB.length);

      for (let b = 0; b < maxBoards; b++) {
        const pW = lineupW[b] ?? null;
        const pB = lineupB[b] ?? null;
        if (!pW && !pB) continue;

        if (!pW || !pB) {
          const present = (pW ?? pB)!;
          boards.push({
            board: boardNum++,
            whiteId: present.id,
            blackId: null,
            isBye: true,
          });
          continue;
        }

        // Standard alternating colors across boards: Board 1 & 3 -> whiteTeam has White; Board 2 & 4 -> blackTeam has White
        const isEvenBoardIndex = b % 2 === 0;
        boards.push({
          board: boardNum++,
          whiteId: isEvenBoardIndex ? pW.id : pB.id,
          blackId: isEvenBoardIndex ? pB.id : pW.id,
        });
      }
    });

    if (byeTeam) {
      const byeLineup = lineupsByTeam.get(byeTeam.id) ?? [];
      for (const p of byeLineup) {
        boards.push({
          board: boardNum++,
          whiteId: p.id,
          blackId: null,
          isBye: true,
        });
      }
    }

    return {
      boards,
      warnings: warnings.length > 0 ? warnings : undefined,
      byePlayerId: byeTeam?.id,
    };
  }

  computeStandings(ctx: StandingsContext): StandingRow[] {
    return computeStandingsEngine(ctx);
  }
}

export function computeTeamStandings(ctx: StandingsContext): TeamStandingRow[] {
  const { players, games, settings, teams } = ctx;
  const resolved = resolveTeams(players, teams, 1);
  const { teamGames, matchScores, gameScores, encounters } = buildTeamPastGames(players, games, settings);

  // Each team as one "player", rated at its line-up's average, so the player tie-breaks apply.
  const asPlayers: PlayerInfo[] = resolved.map(({ team, lineup }) => {
    const rated = lineup.filter((p) => p.rating);
    return {
      id: team.id,
      name: team.name,
      seed: team.seed,
      status: 'active',
      rating: rated.length ? Math.round(rated.reduce((sum, p) => sum + p.rating!, 0) / rated.length) : null,
    };
  });

  const rows: TeamStandingRow[] = resolved.map(({ team }) => {
    let matchesPlayed = 0;
    let matchWins = 0;
    let matchDraws = 0;
    let matchLosses = 0;
    let teamBuchholz = 0;

    for (const g of teamGames) {
      if (g.whiteId !== team.id && g.blackId !== team.id) continue;
      if (g.result === 'bye' || g.blackId === null) {
        teamBuchholz += matchScores.get(team.id) ?? 0;
        continue;
      }

      matchesPlayed++;
      const isWhite = g.whiteId === team.id;
      const oppId = isWhite ? g.blackId : g.whiteId!;
      teamBuchholz += matchScores.get(oppId) ?? 0;

      if ((isWhite && g.result === 'white_win') || (!isWhite && g.result === 'black_win')) {
        matchWins++;
      } else if (g.result === 'draw') {
        matchDraws++;
      } else {
        matchLosses++;
      }
    }

    return {
      rank: 0,
      teamId: team.id,
      teamName: team.name,
      matchPoints: matchScores.get(team.id) ?? 0,
      gamePoints: gameScores.get(team.id) ?? 0,
      matchesPlayed,
      matchWins,
      matchDraws,
      matchLosses,
      teamBuchholz,
      tiebreaks: Object.fromEntries(
        selectedTieBreaks(settings.tieBreaks).map((key) => [
          key,
          // Buchholz and wins are the figures this table already ranks and lists by.
          key === 'buchholz'
            ? teamBuchholz
            : key === 'wins'
              ? matchWins
              : key === 'direct_encounter'
                ? 0 // worked out per level group while ranking, below
                : (TIEBREAKS[key]?.({ playerId: team.id, players: asPlayers, games: teamGames, scores: matchScores, settings }) ?? 0),
        ])
      ),
      tieGroup: 0,
    };
  });

  // Rank: match points, then the selected tie-breaks in their order, then game points.
  // Each tie-break only splits teams still level on everything before it; Direct
  // Encounter is worked out inside that level group, as FIDE C.07 asks.
  const seedOf = new Map(resolved.map(({ team }) => [team.id, team.seed ?? 9999]));
  const keys = selectedTieBreaks(settings.tieBreaks);
  const deShown = new Map<string, number>();

  const splitBy = (group: TeamStandingRow[], value: (r: TeamStandingRow) => number): TeamStandingRow[][] => {
    const byValue = new Map<number, TeamStandingRow[]>();
    for (const r of group) {
      const v = value(r);
      byValue.set(v, [...(byValue.get(v) ?? []), r]);
    }
    return Array.from(byValue.entries())
      .sort((a, b) => b[0] - a[0])
      .map(([, g]) => g);
  };

  const steps: ((group: TeamStandingRow[]) => TeamStandingRow[][])[] = [
    ...keys.map((key) => (group: TeamStandingRow[]) => {
      if (key !== 'direct_encounter') return splitBy(group, (r) => r.tiebreaks[key] ?? 0);
      const ids = group.map((r) => r.teamId);
      if (ids.length > 1) {
        for (const id of ids) if (!deShown.has(id)) deShown.set(id, teamDirectEncounterPoints(id, ids, encounters));
      }
      const classes = teamDirectEncounterClasses(ids, encounters);
      return splitBy(group, (r) => -(classes.get(r.teamId) ?? 0));
    }),
    (group) => splitBy(group, (r) => r.gamePoints),
    (group) => splitBy(group, (r) => r.teamBuchholz),
  ];

  const ordered: TeamStandingRow[][] = [];
  const rankGroup = (group: TeamStandingRow[], step: number) => {
    if (group.length <= 1 || step >= steps.length) {
      ordered.push(group);
      return;
    }
    for (const sub of steps[step](group)) rankGroup(sub, step + 1);
  };
  for (const group of splitBy(rows, (r) => r.matchPoints)) rankGroup(group, 0);

  let place = 0;
  ordered.forEach((group, idx) => {
    // Teams still level keep seed order, and share a place in the tables.
    group.sort((a, b) => (seedOf.get(a.teamId) ?? 9999) - (seedOf.get(b.teamId) ?? 9999));
    for (const r of group) {
      r.rank = ++place;
      r.tieGroup = idx;
    }
  });
  const result = ordered.flat();
  if (keys.includes('direct_encounter')) {
    for (const r of result) r.tiebreaks.direct_encounter = deShown.get(r.teamId) ?? 0;
  }
  return result;
}
