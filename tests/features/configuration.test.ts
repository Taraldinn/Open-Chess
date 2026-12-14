import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase } from '../helpers/fakeSupabase';

const { mockCreateClient } = vi.hoisted(() => ({ mockCreateClient: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createClient: mockCreateClient }));
vi.mock('@/lib/actions/authGuards', () => ({ assertTournamentAdmin: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

import { updateFeatureFlagsAction, updateScheduleAction } from '@/lib/actions/configuration';
import { publicFeatures } from '@/lib/publicFeatures';

let fake: ReturnType<typeof createFakeSupabase>;

beforeEach(() => {
  fake = createFakeSupabase({
    tables: { tournaments: [{ id: 'T', slug: 'cup', settings: { winPoints: 1 } }] },
  });
  mockCreateClient.mockResolvedValue(fake.client);
});

describe('configuration', () => {
  it('shows everything publicly unless switched off', () => {
    expect(publicFeatures({})).toEqual({ draws: true, results: true, standings: true, participants: true, playerStandings: true });
    expect(publicFeatures({ publicPlayerStandings: false }).playerStandings).toBe(false);
    expect(publicFeatures({ publicDraws: false }).draws).toBe(false);
  });

  it('saves a switch without touching other settings', async () => {
    await updateFeatureFlagsAction('T', { publicStandings: false });
    expect(fake.tables.tournaments[0].settings).toEqual({ winPoints: 1, publicStandings: false });
  });

  it('refuses settings that are not switches', async () => {
    await expect(updateFeatureFlagsAction('T', { winPoints: 5 } as any)).rejects.toThrow();
  });

  it('stores the schedule in start order', async () => {
    await updateScheduleAction('T', [
      { id: 'b', date: '2026-12-20', time: '14:00', title: 'Round 2' },
      { id: 'a', date: '2026-12-20', time: '09:30', title: 'Round 1' },
    ]);
    expect(fake.tables.tournaments[0].settings.events.map((e: any) => e.title)).toEqual(['Round 1', 'Round 2']);
  });
});

describe('landing page', () => {
  it('saves the organizer content and rejects script links', async () => {
    const { updateLandingAction } = await import('@/lib/actions/configuration');
    const page = { enabled: true, onlyContent: false, bannerUrl: null, content: '# Hi', buttons: [] };
    await updateLandingAction('T', { ...page, buttons: [{ label: 'Register', url: '/t/cup/register' }] });
    expect(fake.tables.tournaments[0].settings.landing.buttons).toHaveLength(1);
    for (const url of ['javascript:alert(1)', '//evil.example', 'data:text/html,x']) {
      await expect(updateLandingAction('T', { ...page, buttons: [{ label: 'x', url }] })).rejects.toThrow();
    }
  });
});
