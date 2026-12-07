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
import { computeColorProfile, assignColors } from '../swiss/colors';
import { selectByePlayer } from '../swiss/byes';

/**
 * Computes Lichess-style Arena scores with fire-streak bonuses:
 * Win = 2 pts (4 pts on a 2+ win streak), Draw = 1 pt (2 pts on streak, breaks streak), Loss = 0 pts.
 */
function computeArenaScores(players: PlayerInfo[], games: PastGame[]): Map<string, number> {
  const scores = new Map<string, number>();
  const streaks = new Map<string, number>();
  for (const p of players) {
    scores.set(p.id, 0);
    streaks.set(p.id, 0);
  }

  const sortedGames = [...games].sort((a, b) => a.roundNumber - b.roundNumber);
  for (const g of sortedGames) {
    if (g.result === 'unplayed') continue;
    if (g.result === 'bye' || g.blackId === null) {
      if (g.whiteId) scores.set(g.whiteId, (scores.get(g.whiteId) ?? 0) + 2);
      continue;
    }
    if (!g.whiteId || !g.blackId) continue;

    const wStreak = streaks.get(g.whiteId) ?? 0;
    const bStreak = streaks.get(g.blackId) ?? 0;

    if (g.result === 'white_win' || g.result === 'black_forfeit_win') {
      scores.set(g.whiteId, (scores.get(g.whiteId) ?? 0) + (wStreak >= 2 ? 4 : 2));
      streaks.set(g.whiteId, wStreak + 1);
      streaks.set(g.blackId, 0);
    } else if (g.result === 'black_win' || g.result === 'white_forfeit_win') {
      scores.set(g.blackId, (scores.get(g.blackId) ?? 0) + (bStreak >= 2 ? 4 : 2));
      streaks.set(g.blackId, bStreak + 1);
      streaks.set(g.whiteId, 0);
    } else if (g.result === 'draw') {
      scores.set(g.whiteId, (scores.get(g.whiteId) ?? 0) + (wStreak >= 2 ? 2 : 1));
      scores.set(g.blackId, (scores.get(g.blackId) ?? 0) + (bStreak >= 2 ? 2 : 1));
      streaks.set(g.whiteId, 0);
      streaks.set(g.blackId, 0);
    } else if (g.result === 'double_forfeit') {
      streaks.set(g.whiteId, 0);
      streaks.set(g.blackId, 0);
    }
  }

  return scores;
}

export class ArenaEngine implements FormatEngine {
  id: TournamentFormat = 'arena';

  validateSettings(settings: TournamentSettings, playerCount: number): ValidationResult {
    if (playerCount < 2) {
      return { valid: false, error: 'Arena requires at least 2 players.' };
    }
    return { valid: true };
  }

  suggestedRounds(playerCount: number): number {
    if (playerCount <= 4) return 4;
    return Math.min(15, Math.max(5, playerCount));
  }

  generateRound(ctx: PairingContext): PairingResult {
    const { roundNumber, players, pastGames } = ctx;
    const activePlayers = players.filter(
      (p) =>
        p.status === 'active' &&
        (p.withdrawnAfterRound === null || p.withdrawnAfterRound === undefined || p.withdrawnAfterRound >= roundNumber)
    );

    if (activePlayers.length < 2) {
      return { boards: [], warnings: ['At least 2 active players required for Arena pairing.'] };
    }

    const scores = computeArenaScores(activePlayers, pastGames);
    const pool = [...activePlayers].sort((a, b) => {
      const sDiff = (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0);
      if (sDiff !== 0) return sDiff;
      return (a.seed ?? 9999) - (b.seed ?? 9999);
    });

    let byePlayer: PlayerInfo | null = null;
    if (pool.length % 2 !== 0) {
      byePlayer = selectByePlayer(pool, pastGames);
      if (byePlayer) {
        const idx = pool.findIndex((p) => p.id === byePlayer!.id);
        if (idx >= 0) pool.splice(idx, 1);
      }
    }

    // Track last-round opponents to avoid immediate back-to-back rematches
    const lastRoundNum = pastGames.reduce((m, g) => Math.max(m, g.roundNumber), 0);
    const lastOpponent = new Map<string, string>();
    if (lastRoundNum > 0) {
      for (const g of pastGames) {
        if (g.roundNumber !== lastRoundNum || !g.whiteId || !g.blackId) continue;
        lastOpponent.set(g.whiteId, g.blackId);
        lastOpponent.set(g.blackId, g.whiteId);
      }
    }

    const paired = new Set<string>();
    const boards: PairingBoard[] = [];
    let boardNum = 1;

    for (let i = 0; i < pool.length; i++) {
      const p1 = pool[i];
      if (paired.has(p1.id)) continue;

      let partnerIdx = -1;
      for (let j = i + 1; j < pool.length; j++) {
        const p2 = pool[j];
        if (paired.has(p2.id)) continue;
        if (lastOpponent.get(p1.id) !== p2.id) {
          partnerIdx = j;
          break;
        }
      }
      // Fallback if only the previous opponent remains
      if (partnerIdx === -1) {
        for (let j = i + 1; j < pool.length; j++) {
          if (!paired.has(pool[j].id)) {
            partnerIdx = j;
            break;
          }
        }
      }

      if (partnerIdx === -1) continue;
      const p2 = pool[partnerIdx];
      paired.add(p1.id);
      paired.add(p2.id);

      const colors = assignColors(
        computeColorProfile(p1.id, pastGames),
        computeColorProfile(p2.id, pastGames)
      );
      boards.push({
        board: boardNum++,
        whiteId: colors.whiteId,
        blackId: colors.blackId,
      });
    }

    if (byePlayer) {
      boards.push({
        board: boardNum++,
        whiteId: byePlayer.id,
        blackId: null,
        isBye: true,
      });
    }

    return { boards, byePlayerId: byePlayer?.id };
  }

  computeStandings(ctx: StandingsContext): StandingRow[] {
    const { players, games } = ctx;
    const scores = computeArenaScores(players, games);

    const rows: StandingRow[] = players.map((p) => {
      let played = 0;
      let wins = 0;
      let draws = 0;
      let losses = 0;

      for (const g of games) {
        if (g.whiteId !== p.id && g.blackId !== p.id) continue;
        if (g.result === 'unplayed' || g.result === 'bye' || g.blackId === null) continue;
        played++;
        const isWhite = g.whiteId === p.id;
        if ((isWhite && (g.result === 'white_win' || g.result === 'black_forfeit_win')) ||
            (!isWhite && (g.result === 'black_win' || g.result === 'white_forfeit_win'))) {
          wins++;
        } else if (g.result === 'draw') {
          draws++;
        } else {
          losses++;
        }
      }

      return {
        playerId: p.id,
        playerName: p.name,
        rank: 0,
        score: scores.get(p.id) ?? 0,
        played,
        wins,
        draws,
        losses,
        tiebreaks: {},
        colorHistory: computeColorProfile(p.id, games).history,
        rating: p.rating,
        club: p.club,
      };
    });

    rows.sort((a, b) => b.score - a.score || b.wins - a.wins);
    rows.forEach((r, idx) => {
      r.rank = idx + 1;
    });
    return rows;
  }
}
