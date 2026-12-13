import { describe, expect, it } from 'vitest';
import { createFakeSupabase } from '../helpers/fakeSupabase';
import { ensureClub, loadClubs } from '@/lib/teams/clubs';

describe('ensureClub', () => {
  it('creates an institute once and lets it hold several clubs', async () => {
    const { client, tables } = createFakeSupabase();
    const a = await ensureClub(client, 'T', 'Premier University', 'CSE Club');
    const b = await ensureClub(client, 'T', ' premier university ', 'EEE Club');
    const again = await ensureClub(client, 'T', 'Premier University', 'cse club');
    expect(again).toBe(a);
    expect(b).not.toBe(a);
    expect(tables.institutes).toHaveLength(1);
    expect(tables.clubs).toHaveLength(2);
    expect((await loadClubs(client, 'T')).get(a!)).toEqual({ institute: 'Premier University', club: 'CSE Club' });
  });

  it('keeps same-named clubs of different institutes apart, and allows no institute', async () => {
    const { client, tables } = createFakeSupabase();
    const a = await ensureClub(client, 'T', 'North', 'Chess Club');
    const b = await ensureClub(client, 'T', 'South', 'Chess Club');
    const c = await ensureClub(client, 'T', null, 'Chess Club');
    expect(new Set([a, b, c]).size).toBe(3);
    expect(tables.clubs).toHaveLength(3);
    expect(await ensureClub(client, 'T', null, null)).toBeNull();
  });
});
