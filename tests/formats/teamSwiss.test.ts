import { describe, expect, it } from 'vitest';
import { getFormatEngine } from '@/lib/formats';
import { TeamSwissEngine, computeTeamStandings } from '@/lib/formats/teamSwiss';
import type { PastGame, PlayerInfo, TeamInfo, TournamentSettings } from '@/lib/formats/types';

const defaultSettings: TournamentSettings = {
  winPoints: 1,
  drawPoints: 0.5,
  byePoints: 1,
  firstRound: 'seeded',
  tieBreaks: ['buchholz', 'sonneborn_berger'],
  allowLateEntry: false,
};

function createTeamsAndPlayers(teamCount: number): { teams: TeamInfo[]; players: PlayerInfo[] } {
  const teams: TeamInfo[] = [];
  const players: PlayerInfo[] = [];
  for (let t = 1; t <= teamCount; t++) {
    const teamId = `team-${t}`;
    teams.push({ id: teamId, name: `Team ${t}`, seed: t, status: 'active' });
    for (let b = 1; b <= 4; b++) {
      players.push({
        id: `t${t}-p${b}`,
        name: `T${t} Board ${b}`,
        rating: 2200 - t * 50 - b * 20,
        seed: b,
        status: 'active',
        teamId,
        teamRole: 'regular',
      });
    }
  }
  return { teams, players };
}

describe('TeamSwissEngine', () => {
  const engine = new TeamSwissEngine();

  it('is registered in getFormatEngine for team_swiss', () => {
    expect(getFormatEngine('team_swiss')).toBeInstanceOf(TeamSwissEngine);
  });

  it('pairs 4 teams across 4 boards per match with alternating colors and zero repeat team matchups', () => {
    const { teams, players } = createTeamsAndPlayers(4);
    const pastGames: PastGame[] = [];
    const teamMatchups = new Set<string>();
    const playerTeam = new Map(players.map((p) => [p.id, p.teamId!]));

    for (let round = 1; round <= 3; round++) {
      const pairing = engine.generateRound({
        tournamentId: 'ts-4',
        roundNumber: round,
        players,
        pastGames,
        settings: defaultSettings,
        teams,
      });

      // 4 teams = 2 matches * 4 boards = 8 boards
      expect(pairing.boards.length).toBe(8);

      // Verify no teammate vs teammate and alternating board colors
      for (let m = 0; m < 2; m++) {
        const matchBoards = pairing.boards.slice(m * 4, m * 4 + 4);
        const t1 = playerTeam.get(matchBoards[0].whiteId!)!;
        const t2 = playerTeam.get(matchBoards[0].blackId!)!;
        expect(t1).not.toBe(t2);

        const matchKey = t1 < t2 ? `${t1}-${t2}` : `${t2}-${t1}`;
        expect(teamMatchups.has(matchKey)).toBe(false);
        teamMatchups.add(matchKey);

        // Board 1 & 3: t1 is White; Board 2 & 4: t2 is White
        expect(playerTeam.get(matchBoards[1].whiteId!)).toBe(t2);
        expect(playerTeam.get(matchBoards[2].whiteId!)).toBe(t1);
        expect(playerTeam.get(matchBoards[3].whiteId!)).toBe(t2);
      }

      for (const b of pairing.boards) {
        pastGames.push({
          id: `g-${round}-${b.board}`,
          roundNumber: round,
          board: b.board,
          whiteId: b.whiteId,
          blackId: b.blackId,
          result: b.board % 2 === 1 ? 'white_win' : 'draw',
        });
      }
    }

    const teamStandings = computeTeamStandings({
      players,
      games: pastGames,
      settings: defaultSettings,
      teams,
    });
    expect(teamStandings.length).toBe(4);
    expect(teamStandings[0].rank).toBe(1);
    expect(teamStandings[0].matchesPlayed).toBe(3);
  });

  it('assigns a full 4-board bye when there is an odd number of teams', () => {
    const { teams, players } = createTeamsAndPlayers(3);
    const pairing = engine.generateRound({
      tournamentId: 'ts-3',
      roundNumber: 1,
      players,
      pastGames: [],
      settings: defaultSettings,
      teams,
    });

    const regularBoards = pairing.boards.filter((b) => !b.isBye);
    const byeBoards = pairing.boards.filter((b) => b.isBye);
    expect(regularBoards.length).toBe(4);
    expect(byeBoards.length).toBe(4);
  });
});
