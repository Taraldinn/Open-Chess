import type { TournamentFormat } from '@/types/database';
import type { FormatEngine } from './types';
import { SwissEngine } from './swiss';
import { RoundRobinEngine } from './roundRobin';
import { KnockoutEngine } from './knockout';
import { TeamSwissEngine } from './teamSwiss';
import { DoubleEliminationEngine } from './doubleElimination';
import { ScheveningenEngine } from './scheveningen';
import { ArenaEngine } from './arena';

export function getFormatEngine(format: TournamentFormat | string): FormatEngine {
  switch (format) {
    case 'swiss':
    case 'swiss_dutch':
    case 'swiss_seeded':
    case 'swiss_random':
      return new SwissEngine();
    case 'team_swiss':
      return new TeamSwissEngine();
    case 'round_robin':
      return new RoundRobinEngine(false);
    case 'double_round_robin':
      return new RoundRobinEngine(true);
    case 'knockout':
      return new KnockoutEngine();
    case 'double_elimination':
      return new DoubleEliminationEngine();
    case 'scheveningen':
      return new ScheveningenEngine();
    case 'arena':
      return new ArenaEngine();
    default:
      return new SwissEngine();
  }
}

export * from './types';
export * from './swiss';
export * from './roundRobin';
export * from './knockout';
export * from './teamSwiss';
export * from './doubleElimination';
export * from './scheveningen';
export * from './arena';
