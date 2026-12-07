import { describe, expect, it } from 'vitest';
import { computeLiveRatingDelta } from '@/lib/ratings/elo';
import type { PastGame, PlayerInfo } from '@/lib/formats/types';

describe('Live Elo Rating Delta Estimator', () => {
  it('computes positive delta for beating an equal/higher-rated opponent and negative for losing', () => {
    const players: PlayerInfo[] = [
      { id: 'p1', name: 'Alice', rating: 2000, seed: 1, status: 'active' },
      { id: 'p2', name: 'Bob', rating: 2000, seed: 2, status: 'active' },
      { id: 'p3', name: 'Unrated', rating: null, seed: 3, status: 'active' },
    ];

    const games: PastGame[] = [
      { id: 'g1', roundNumber: 1, board: 1, whiteId: 'p1', blackId: 'p2', result: 'white_win' },
      // Game vs unrated player should be ignored
      { id: 'g2', roundNumber: 2, board: 1, whiteId: 'p1', blackId: 'p3', result: 'white_win' },
    ];

    const aliceDelta = computeLiveRatingDelta('p1', players, games, 20)!;
    const bobDelta = computeLiveRatingDelta('p2', players, games, 20)!;
    const unratedDelta = computeLiveRatingDelta('p3', players, games, 20);

    // Equal rating (2000 vs 2000): expected = 0.5, actual = 1.0 -> delta = +10.0
    expect(aliceDelta.delta).toBe(10);
    expect(aliceDelta.ratedGames).toBe(1);
    expect(bobDelta.delta).toBe(-10);
    expect(unratedDelta).toBeNull();
  });
});
