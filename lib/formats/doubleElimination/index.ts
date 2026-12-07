import type {
  FormatEngine,
  PairingBoard,
  PairingContext,
  PairingResult,
  PastGame,
  PlayerInfo,
  StandingRow,
  StandingsContext,
  ValidationResult,
} from '../types';
import type { TournamentFormat, TournamentSettings } from '@/types/database';

function buildBracketOrder(bracketSize: number): number[] {
  let order = [0, 1];
  for (let size = 4; size <= bracketSize; size *= 2) {
    const next: number[] = [];
    for (const seedIdx of order) {
      next.push(seedIdx, size - 1 - seedIdx);
    }
    order = next;
  }
  return order;
}

function computeLossCounts(players: PlayerInfo[], pastGames: PastGame[]): Map<string, number> {
  const losses = new Map<string, number>();
  for (const p of players) losses.set(p.id, 0);

  const seedById = new Map(players.map((p) => [p.id, p.seed ?? 9999]));

  for (const g of pastGames) {
    if (g.result === 'unplayed' || g.result === 'bye' || !g.whiteId || !g.blackId) continue;

    if (g.result === 'white_win' || g.result === 'black_forfeit_win') {
      losses.set(g.blackId, (losses.get(g.blackId) ?? 0) + 1);
    } else if (g.result === 'black_win' || g.result === 'white_forfeit_win') {
      losses.set(g.whiteId, (losses.get(g.whiteId) ?? 0) + 1);
    } else if (g.result === 'double_forfeit') {
      losses.set(g.whiteId, (losses.get(g.whiteId) ?? 0) + 1);
      losses.set(g.blackId, (losses.get(g.blackId) ?? 0) + 1);
    } else if (g.result === 'draw') {
      const wSeed = seedById.get(g.whiteId) ?? 9999;
      const bSeed = seedById.get(g.blackId) ?? 9999;
      const loserId = wSeed <= bSeed ? g.blackId : g.whiteId;
      losses.set(loserId, (losses.get(loserId) ?? 0) + 1);
    }
  }

  return losses;
}

export class DoubleEliminationEngine implements FormatEngine {
  id: TournamentFormat = 'double_elimination';

  validateSettings(settings: TournamentSettings, playerCount: number, totalRounds: number): ValidationResult {
    if (playerCount < 2) {
      return { valid: false, error: 'Tournament must have at least 2 players' };
    }
    const minRounds = this.suggestedRounds(playerCount);
    if (totalRounds < minRounds) {
      return {
        valid: false,
        error: `Double Elimination for ${playerCount} players requires at least ${minRounds} rounds`,
      };
    }
    return { valid: true };
  }

  suggestedRounds(playerCount: number): number {
    if (playerCount < 2) return 1;
    const wbRounds = Math.ceil(Math.log2(playerCount));
    // Winners rounds + Losers rounds + Grand Final (with optional bracket reset)
    return Math.max(2, wbRounds * 2);
  }

  generateRound(ctx: PairingContext): PairingResult {
    const { roundNumber, players, pastGames } = ctx;
    const sortedPlayers = [...players]
      .filter((p) => p.status === 'active')
      .sort((a, b) => (a.seed ?? 9999) - (b.seed ?? 9999));

    const n = sortedPlayers.length;
    if (n < 2) {
      return { boards: [], warnings: ['At least 2 active players required.'] };
    }

    if (roundNumber === 1) {
      const bracketSize = Math.pow(2, Math.ceil(Math.log2(n)));
      const order = buildBracketOrder(bracketSize);
      const boards: PairingBoard[] = [];
      let boardNum = 1;

      for (let i = 0; i < order.length; i += 2) {
        const p1 = sortedPlayers[order[i]] ?? null;
        const p2 = sortedPlayers[order[i + 1]] ?? null;
        if (p1 && p2) {
          boards.push({ board: boardNum++, whiteId: p1.id, blackId: p2.id });
        } else if (p1 || p2) {
          boards.push({
            board: boardNum++,
            whiteId: (p1 ?? p2)!.id,
            blackId: null,
            isBye: true,
          });
        }
      }
      return { boards };
    }

    const losses = computeLossCounts(sortedPlayers, pastGames);
    const winnersBracket = sortedPlayers.filter((p) => (losses.get(p.id) ?? 0) === 0);
    const losersBracket = sortedPlayers.filter((p) => (losses.get(p.id) ?? 0) === 1);
    const remaining = winnersBracket.length + losersBracket.length;

    if (remaining <= 1) {
      return {
        boards: [],
        warnings: ['Double elimination bracket is complete; champion determined.'],
      };
    }

    const boards: PairingBoard[] = [];
    let boardNum = 1;

    // Grand Final: 1 undefeated player vs 1 one-loss player
    if (winnersBracket.length === 1 && losersBracket.length === 1) {
      boards.push({
        board: boardNum++,
        whiteId: winnersBracket[0].id,
        blackId: losersBracket[0].id,
      });
      return { boards };
    }

    // Pair Winners Bracket if >= 2 players remain undefeated
    if (winnersBracket.length >= 2) {
      for (let i = 0; i < winnersBracket.length; i += 2) {
        if (i + 1 < winnersBracket.length) {
          boards.push({
            board: boardNum++,
            whiteId: winnersBracket[i].id,
            blackId: winnersBracket[i + 1].id,
          });
        } else {
          boards.push({
            board: boardNum++,
            whiteId: winnersBracket[i].id,
            blackId: null,
            isBye: true,
          });
        }
      }
    }

    // Pair Losers Bracket if >= 2 players have 1 loss
    if (losersBracket.length >= 2) {
      for (let i = 0; i < losersBracket.length; i += 2) {
        if (i + 1 < losersBracket.length) {
          boards.push({
            board: boardNum++,
            whiteId: losersBracket[i].id,
            blackId: losersBracket[i + 1].id,
          });
        } else {
          boards.push({
            board: boardNum++,
            whiteId: losersBracket[i].id,
            blackId: null,
            isBye: true,
          });
        }
      }
    }

    return { boards };
  }

  computeStandings(ctx: StandingsContext): StandingRow[] {
    const { players, games } = ctx;
    const lossMap = computeLossCounts(players, games);
    const seedById = new Map(players.map((p) => [p.id, p.seed ?? 9999]));
    const maxRoundByPlayer = new Map<string, number>();

    const rows: StandingRow[] = players.map((p) => {
      let played = 0;
      let wins = 0;
      let losses = 0;
      let score = 0;
      let maxRound = 0;

      for (const g of games) {
        if (g.whiteId !== p.id && g.blackId !== p.id) continue;
        if (g.result === 'unplayed') continue;
        if (g.roundNumber > maxRound) maxRound = g.roundNumber;

        if (g.result === 'bye' || g.blackId === null) {
          if (g.whiteId === p.id) score += 1;
          continue;
        }

        played++;
        const isWhite = g.whiteId === p.id;
        const won =
          (isWhite && (g.result === 'white_win' || g.result === 'black_forfeit_win')) ||
          (!isWhite && (g.result === 'black_win' || g.result === 'white_forfeit_win'));

        if (won) {
          wins++;
          score += 1;
        } else if (g.result !== 'draw') {
          losses++;
        }
      }

      maxRoundByPlayer.set(p.id, maxRound);

      return {
        playerId: p.id,
        playerName: p.name,
        rank: 0,
        score,
        played,
        wins,
        draws: 0,
        losses,
        tiebreaks: {},
        colorHistory: [],
        rating: p.rating,
        club: p.club,
      };
    });

    rows.sort((a, b) => {
      const lA = lossMap.get(a.playerId) ?? 0;
      const lB = lossMap.get(b.playerId) ?? 0;
      if (lA !== lB) return lA - lB; // Fewest losses first (0 losses = undefeated champion)
      const rDiff = (maxRoundByPlayer.get(b.playerId) ?? 0) - (maxRoundByPlayer.get(a.playerId) ?? 0);
      if (rDiff !== 0) return rDiff;
      if (b.score !== a.score) return b.score - a.score;
      return (seedById.get(a.playerId) ?? 9999) - (seedById.get(b.playerId) ?? 9999);
    });

    rows.forEach((r, idx) => {
      r.rank = idx + 1;
    });

    return rows;
  }
}
