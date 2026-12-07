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
import { computeStandingsEngine } from '../../tiebreaks/engine';

function splitGroups(players: PlayerInfo[]): { groupA: PlayerInfo[]; groupB: PlayerInfo[] } {
  const sorted = [...players]
    .filter((p) => p.status === 'active')
    .sort((a, b) => (a.seed ?? 9999) - (b.seed ?? 9999));

  const distinctTeams = Array.from(new Set(sorted.map((p) => p.teamId).filter(Boolean))) as string[];
  if (distinctTeams.length >= 2) {
    const [teamA, teamB] = distinctTeams;
    return {
      groupA: sorted.filter((p) => p.teamId === teamA),
      groupB: sorted.filter((p) => p.teamId === teamB),
    };
  }

  // Fallback: split evenly into top half vs bottom half
  const half = Math.ceil(sorted.length / 2);
  return {
    groupA: sorted.slice(0, half),
    groupB: sorted.slice(half),
  };
}

export class ScheveningenEngine implements FormatEngine {
  id: TournamentFormat = 'scheveningen';

  validateSettings(settings: TournamentSettings, playerCount: number, totalRounds: number): ValidationResult {
    if (playerCount < 2) {
      return { valid: false, error: 'Scheveningen requires at least 2 players.' };
    }
    const maxPerGroup = Math.ceil(playerCount / 2);
    if (totalRounds > maxPerGroup) {
      return {
        valid: false,
        error: `Rounds cannot exceed ${maxPerGroup} for ${playerCount} players in Scheveningen.`,
      };
    }
    return { valid: true };
  }

  suggestedRounds(playerCount: number): number {
    if (playerCount < 2) return 1;
    return Math.ceil(playerCount / 2);
  }

  generateRound(ctx: PairingContext): PairingResult {
    const { roundNumber, players } = ctx;
    const { groupA, groupB } = splitGroups(players);

    if (groupA.length === 0 || groupB.length === 0) {
      return {
        boards: [],
        warnings: ['Scheveningen requires players in both groups.'],
      };
    }

    const size = Math.max(groupA.length, groupB.length);
    const boards: PairingBoard[] = [];
    let boardNum = 1;

    for (let i = 0; i < size; i++) {
      const pA = groupA[i] ?? null;
      const pB = groupB[(i + roundNumber - 1) % size] ?? null;

      if (!pA && !pB) continue;

      if (!pA || !pB) {
        const present = (pA ?? pB)!;
        boards.push({
          board: boardNum++,
          whiteId: present.id,
          blackId: null,
          isBye: true,
        });
        continue;
      }

      // Alternate colors by player index and round so every player gets balanced White/Black
      const aIsWhite = (i + roundNumber) % 2 === 0;
      boards.push({
        board: boardNum++,
        whiteId: aIsWhite ? pA.id : pB.id,
        blackId: aIsWhite ? pB.id : pA.id,
      });
    }

    return { boards };
  }

  computeStandings(ctx: StandingsContext): StandingRow[] {
    return computeStandingsEngine(ctx);
  }
}
