import { describe, expect, it } from 'vitest';
import { updateTournamentSchema } from '@/lib/validations/tournament';
import { buildTournamentUpdatePayload, isPublicHomepageEnabled } from '@/lib/tournament-settings';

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
        visibility: 'public',
        settings: { ...baseExisting.settings, publicHomepage: { enabled: false } },
      })
    ).toBe(false);
  });
});
