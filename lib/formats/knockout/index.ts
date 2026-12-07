import type {
  FormatEngine,
  PairingBoard,
  PairingContext,
  PairingResult,
  PlayerInfo,
  StandingRow,
  StandingsContext,
  ValidationResult,
} from '../types';
import type { TournamentFormat, TournamentSettings } from '@/types/database';

export class KnockoutEngine implements FormatEngine {
  id: TournamentFormat = 'knockout';

  validateSettings(settings: TournamentSettings, playerCount: number, totalRounds: number): ValidationResult {
    if (playerCount < 2) {
      return { valid: false, error: 'Tournament must have at least 2 players' };
    }
    const neededRounds = Math.ceil(Math.log2(playerCount));
    if (totalRounds !== neededRounds) {
      return {
        valid: false,
        error: `Single Elimination for ${playerCount} players requires exactly ${neededRounds} rounds`,
      };
    }
    return { valid: true };
  }

  suggestedRounds(playerCount: number): number {
    if (playerCount < 2) return 1;
    return Math.ceil(Math.log2(playerCount));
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

    // Bracket capacity (next power of 2)
    const bracketSize = Math.pow(2, Math.ceil(Math.log2(n)));
    const byeCount = bracketSize - n;

    if (roundNumber === 1) {
      // Standard seeded bracket order so top seeds (1 and 2) are on opposite halves
      const bracketOrder = buildBracketOrder(bracketSize);
      const boards: PairingBoard[] = [];
      let boardNum = 1;

      for (let i = 0; i < bracketOrder.length; i += 2) {
        const p1 = sortedPlayers[bracketOrder[i]] ?? null;
        const p2 = sortedPlayers[bracketOrder[i + 1]] ?? null;

        if (p1 && p2) {
          boards.push({
            board: boardNum++,
            whiteId: p1.id,
            blackId: p2.id,
          });
        } else if (p1 || p2) {
          const byePlayer = (p1 ?? p2)!;
          boards.push({
            board: boardNum++,
            whiteId: byePlayer.id,
            blackId: null,
            isBye: true,
          });
        }
      }

      return { boards };
    }

    // Round 2+: Preserve bracket order by sorting previous round games by board number
    const prevRoundGames = pastGames
      .filter((g) => g.roundNumber === roundNumber - 1)
      .sort((a, b) => a.board - b.board);
    const advancedPlayerIds: string[] = [];
    const warnings: string[] = [];
    const seedById = new Map(players.map((p) => [p.id, p.seed ?? 9999]));

    for (const g of prevRoundGames) {
      if (g.result === 'bye' || g.blackId === null) {
        if (g.whiteId) advancedPlayerIds.push(g.whiteId);
      } else if (g.result === 'white_win' || g.result === 'black_forfeit_win') {
        if (g.whiteId) advancedPlayerIds.push(g.whiteId);
      } else if (g.result === 'black_win' || g.result === 'white_forfeit_win') {
        if (g.blackId) advancedPlayerIds.push(g.blackId);
      } else if (g.result === 'draw') {
        // Draw in knockout requires sudden-death / armageddon; fallback: higher seed (lower seed number) advances
        if (g.whiteId && g.blackId) {
          const wSeed = seedById.get(g.whiteId) ?? 9999;
          const bSeed = seedById.get(g.blackId) ?? 9999;
          advancedPlayerIds.push(wSeed <= bSeed ? g.whiteId : g.blackId);
          warnings.push(`Board ${g.board} ended in a draw; higher seed advanced.`);
        } else if (g.whiteId) {
          advancedPlayerIds.push(g.whiteId);
        }
      }
    }

    const playerById = new Map(sortedPlayers.map((p) => [p.id, p]));
    const advancingPlayers = advancedPlayerIds
      .map((id) => playerById.get(id))
      .filter((p): p is PlayerInfo => Boolean(p));

    if (advancingPlayers.length < 2) {
      return {
        boards: [],
        warnings: ['Not enough advancing players for the next round.'],
      };
    }

    const boards: PairingBoard[] = [];
    let boardNum = 1;

    for (let i = 0; i < advancingPlayers.length; i += 2) {
      if (i + 1 < advancingPlayers.length) {
        boards.push({
          board: boardNum++,
          whiteId: advancingPlayers[i].id,
          blackId: advancingPlayers[i + 1].id,
        });
      } else {
        // Odd advancee (bye)
        boards.push({
          board: boardNum++,
          whiteId: advancingPlayers[i].id,
          blackId: null,
          isBye: true,
        });
      }
    }

    return {
      boards,
      warnings: warnings.length > 0 ? warnings : undefined,
    };
  }

  computeStandings(ctx: StandingsContext): StandingRow[] {
    const { players, games } = ctx;
    const maxRoundByPlayer = new Map<string, number>();
    const seedById = new Map(players.map((p) => [p.id, p.seed ?? 9999]));

    // For Knockout, ranks are determined by rounds advanced, max round reached, and results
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
      if (b.score !== a.score) return b.score - a.score;
      const roundDiff = (maxRoundByPlayer.get(b.playerId) ?? 0) - (maxRoundByPlayer.get(a.playerId) ?? 0);
      if (roundDiff !== 0) return roundDiff;
      if (b.wins !== a.wins) return b.wins - a.wins;
      return (seedById.get(a.playerId) ?? 9999) - (seedById.get(b.playerId) ?? 9999);
    });
    rows.forEach((r, idx) => {
      r.rank = idx + 1;
    });

    return rows;
  }
}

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
