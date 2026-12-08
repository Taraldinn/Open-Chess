import { beforeEach, describe, expect, it, vi } from 'vitest';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { assertTournamentAdmin } from '@/lib/actions/authGuards';
import { updateTournamentAction } from '@/lib/actions/tournaments';
import { updateTournamentSchema } from '@/lib/validations/tournament';
import {
  buildTournamentUpdatePayload,
  isPublicHomepageEnabled,
  type ExistingTournamentSettings,
} from '@/lib/tournament-settings';

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
}));

vi.mock('@/lib/actions/authGuards', () => ({
  assertTournamentAdmin: vi.fn(),
}));

const baseExisting = {
  format: 'swiss' as const,
  total_rounds: 5,
  current_round: 0,
  visibility: 'public' as const,
  settings: {
    winPoints: 1,
    drawPoints: 0.5,
    byePoints: 1,
    firstRound: 'random' as const,
    tieBreaks: ['buchholz', 'sonneborn_berger'] as any,
    allowLateEntry: true,
    accelerated: false,
    registrationToken: 'reg_keep',
    arbiterInviteToken: 'arb_keep',
    coArbiters: [{ email: 'co@example.com', status: 'active' }],
    checkedInPlayerIds: ['p1'],
    roundPairingMethods: { '1': 'swiss' },
    pendingRegistrations: [{ id: 'pr1', name: 'Alice' }],
    pendingResultReports: {
      g1: { gameId: 'g1', result: 'white_win' as const, reportedAt: '2026-12-08T10:00:00Z' },
    },
  },
};

const baseInput = {
  name: 'Updated Open',
  description: 'Autumn open',
  format: 'swiss' as const,
  visibility: 'public' as const,
  totalRounds: 5,
  timeControl: '15+10',
  venue: 'Main Hall',
  startDate: '2026-12-10T10:00:00.000Z',
  settings: {
    winPoints: 1,
    drawPoints: 0.5,
    byePoints: 1,
    firstRound: 'random' as const,
    tieBreaks: ['buchholz', 'sonneborn_berger'] as any,
    allowLateEntry: true,
    accelerated: false,
    registrationOpen: true,
    requireCheckIn: false,
    allowSelfCheckIn: true,
    publicHomepage: {
      enabled: true,
      headline: 'Welcome Players',
      announcement: 'Round 1 starts at 10am',
      schedule: '10:00 Round 1',
      prizes: '1st: $500',
      contact: 'arbiter@example.com',
    },
  },
};

describe('updateTournamentSchema', () => {
  it('accepts valid update payload with publicHomepage', () => {
    const parsed = updateTournamentSchema.parse(baseInput);
    expect(parsed.name).toBe('Updated Open');
    expect(parsed.settings.publicHomepage?.enabled).toBe(true);
  });

  it('rejects empty name', () => {
    expect(() => updateTournamentSchema.parse({ ...baseInput, name: 'A' })).toThrow();
  });

  it('rejects whitespace-only name', () => {
    expect(() => updateTournamentSchema.parse({ ...baseInput, name: '   ' })).toThrow();
  });

  it('rejects negative scoring points', () => {
    expect(() =>
      updateTournamentSchema.parse({
        ...baseInput,
        settings: { ...baseInput.settings, winPoints: -1 },
      })
    ).toThrow();
    expect(() =>
      updateTournamentSchema.parse({
        ...baseInput,
        settings: { ...baseInput.settings, drawPoints: -0.5 },
      })
    ).toThrow();
    expect(() =>
      updateTournamentSchema.parse({
        ...baseInput,
        settings: { ...baseInput.settings, byePoints: -1 },
      })
    ).toThrow();
  });
});

describe('buildTournamentUpdatePayload', () => {
  it('preserves internal settings keys when merging', () => {
    const payload = buildTournamentUpdatePayload(baseExisting, baseInput);
    expect(payload.settings.registrationToken).toBe('reg_keep');
    expect(payload.settings.arbiterInviteToken).toBe('arb_keep');
    expect(payload.settings.coArbiters).toHaveLength(1);
    expect(payload.settings.checkedInPlayerIds).toEqual(['p1']);
    expect(payload.settings.roundPairingMethods).toEqual({ '1': 'swiss' });
    expect(payload.settings.pendingRegistrations).toEqual([{ id: 'pr1', name: 'Alice' }]);
    expect(payload.settings.pendingResultReports).toHaveProperty('g1');
    expect(payload.settings.publicHomepage?.headline).toBe('Welcome Players');
  });

  it('allows changing format and scoring before round 1', () => {
    const payload = buildTournamentUpdatePayload(baseExisting, {
      ...baseInput,
      format: 'round_robin',
      totalRounds: 7,
      settings: { ...baseInput.settings, winPoints: 3, drawPoints: 1 },
    });
    expect(payload.format).toBe('round_robin');
    expect(payload.total_rounds).toBe(7);
    expect(payload.settings.winPoints).toBe(3);
  });

  it('rejects changing format, firstRound, scoring, or accelerated when current_round > 0', () => {
    const started = { ...baseExisting, current_round: 2 };
    expect(() =>
      buildTournamentUpdatePayload(started, { ...baseInput, format: 'round_robin' })
    ).toThrow(/format/i);
    expect(() =>
      buildTournamentUpdatePayload(started, {
        ...baseInput,
        settings: { ...baseInput.settings, winPoints: 3 },
      })
    ).toThrow(/scoring/i);
    expect(() =>
      buildTournamentUpdatePayload(started, {
        ...baseInput,
        settings: { ...baseInput.settings, drawPoints: 0 },
      })
    ).toThrow(/scoring/i);
    expect(() =>
      buildTournamentUpdatePayload(started, {
        ...baseInput,
        settings: { ...baseInput.settings, byePoints: 0.5 },
      })
    ).toThrow(/scoring/i);
    expect(() =>
      buildTournamentUpdatePayload(started, {
        ...baseInput,
        settings: { ...baseInput.settings, firstRound: 'seeded' },
      })
    ).toThrow(/first round/i);
    expect(() =>
      buildTournamentUpdatePayload(started, {
        ...baseInput,
        settings: { ...baseInput.settings, accelerated: true },
      })
    ).toThrow(/accelerated/i);
  });

  it('rejects totalRounds below current_round', () => {
    const started = { ...baseExisting, current_round: 3 };
    expect(() =>
      buildTournamentUpdatePayload(started, { ...baseInput, totalRounds: 2 })
    ).toThrow(/current round/i);
  });

  it('preserves accelerated when omitted during an in-progress update', () => {
    const startedAccelerated = {
      ...baseExisting,
      current_round: 2,
      settings: { ...baseExisting.settings, accelerated: true },
    };
    const { accelerated: _omitted, ...settingsWithoutAccelerated } = baseInput.settings;
    const payload = buildTournamentUpdatePayload(startedAccelerated, {
      ...baseInput,
      settings: settingsWithoutAccelerated,
    });
    expect(payload.settings.accelerated).toBe(true);
  });

  it('allows totalRounds equal to current_round', () => {
    const started = { ...baseExisting, current_round: 3, total_rounds: 5 };
    const payload = buildTournamentUpdatePayload(started, { ...baseInput, totalRounds: 3 });
    expect(payload.total_rounds).toBe(3);
  });

  it('normalizes whitespace-only optional and publicHomepage strings', () => {
    const payload = buildTournamentUpdatePayload(baseExisting, {
      ...baseInput,
      name: '  Spring Open  ',
      description: '   ',
      timeControl: '   ',
      venue: '   ',
      startDate: '   ',
      settings: {
        ...baseInput.settings,
        publicHomepage: {
          enabled: true,
          headline: '   ',
          announcement: '   ',
          schedule: '   ',
          prizes: '   ',
          contact: '   ',
        },
      },
    });
    expect(payload.name).toBe('Spring Open');
    expect(payload.description).toBeNull();
    expect(payload.time_control).toBeNull();
    expect(payload.venue).toBeNull();
    expect(payload.start_date).toBeNull();
    expect(payload.settings.publicHomepage).toEqual({
      enabled: true,
      headline: undefined,
      announcement: undefined,
      schedule: undefined,
      prizes: undefined,
      contact: undefined,
    });
  });

  it('preserves existing publicHomepage when omitted in input', () => {
    const existingWithHomepage = {
      ...baseExisting,
      settings: {
        ...baseExisting.settings,
        publicHomepage: {
          enabled: false,
          headline: 'Existing Headline',
        },
      },
    };
    const { publicHomepage: _omitted, ...settingsWithoutHomepage } = baseInput.settings;
    const payload = buildTournamentUpdatePayload(existingWithHomepage, {
      ...baseInput,
      settings: settingsWithoutHomepage,
    });
    expect(payload.settings.publicHomepage).toEqual({
      enabled: false,
      headline: 'Existing Headline',
    });
  });

  it('defaults partial/legacy existing.settings fields during mid-tournament lock checks', () => {
    const partialStarted = {
      format: 'swiss' as const,
      total_rounds: 5,
      current_round: 1,
      visibility: 'public' as const,
      settings: {} as ExistingTournamentSettings,
    };
    const payload = buildTournamentUpdatePayload(partialStarted, baseInput);
    expect(payload.settings.winPoints).toBe(1);
    expect(payload.settings.drawPoints).toBe(0.5);
    expect(payload.settings.byePoints).toBe(1);
    expect(payload.settings.firstRound).toBe('random');
  });
});

describe('isPublicHomepageEnabled', () => {
  it('returns true by default for public/unlisted tournaments', () => {
    expect(isPublicHomepageEnabled({ visibility: 'public', settings: baseExisting.settings })).toBe(true);
    expect(isPublicHomepageEnabled({ visibility: 'unlisted', settings: baseExisting.settings })).toBe(true);
  });

  it('returns false for private visibility or explicitly disabled publicHomepage', () => {
    expect(isPublicHomepageEnabled({ visibility: 'private', settings: baseExisting.settings })).toBe(false);
    expect(
      isPublicHomepageEnabled({
        visibility: 'private',
        settings: { ...baseExisting.settings, publicHomepage: { enabled: true } },
      })
    ).toBe(false);
    expect(
      isPublicHomepageEnabled({
        visibility: 'public',
        settings: { ...baseExisting.settings, publicHomepage: { enabled: false } },
      })
    ).toBe(false);
  });
});

describe('updateTournamentAction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('enforces assertTournamentAdmin before schema validation or DB access', async () => {
    vi.mocked(assertTournamentAdmin).mockRejectedValue(
      new Error('Forbidden: You do not have permission to manage this tournament.')
    );

    await expect(
      updateTournamentAction('t-1', { ...baseInput, name: '' })
    ).rejects.toThrow(/Forbidden/);
    expect(assertTournamentAdmin).toHaveBeenCalledWith('t-1');
    expect(createClient).not.toHaveBeenCalled();
  });

  it('updates tournament in DB and revalidates paths', async () => {
    vi.mocked(assertTournamentAdmin).mockResolvedValue({
      authorized: true,
      user: { id: 'u-1' },
      tournament: {},
    } as any);

    const singleMock = vi.fn().mockResolvedValue({
      data: {
        format: 'swiss',
        total_rounds: 5,
        current_round: 0,
        visibility: 'public',
        settings: baseExisting.settings,
        slug: 'spring-open',
      },
      error: null,
    });
    const selectEqMock = vi.fn().mockReturnValue({ single: singleMock });
    const selectMock = vi.fn().mockReturnValue({ eq: selectEqMock });
    const updateEqMock = vi.fn().mockResolvedValue({ error: null });
    const updateMock = vi.fn().mockReturnValue({ eq: updateEqMock });
    const fromMock = vi.fn().mockReturnValue({
      select: selectMock,
      update: updateMock,
    });

    vi.mocked(createClient).mockResolvedValue({ from: fromMock } as any);

    const result = await updateTournamentAction('t-1', baseInput);

    expect(result).toEqual({ success: true, slug: 'spring-open' });
    expect(assertTournamentAdmin).toHaveBeenCalledWith('t-1');
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Updated Open',
        total_rounds: 5,
        visibility: 'public',
      })
    );
    expect(updateEqMock).toHaveBeenCalledWith('id', 't-1');
    expect(revalidatePath).toHaveBeenCalledWith('/t/spring-open');
    expect(revalidatePath).toHaveBeenCalledWith('/t/spring-open/manage/settings');
    expect(revalidatePath).toHaveBeenCalledWith('/dashboard');
  });
});
