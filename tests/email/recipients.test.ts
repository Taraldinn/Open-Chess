import { describe, expect, it } from 'vitest';
import { resolveEmailRecipients } from '@/lib/email/recipients';

const players = [
  { id: 'p1', name: 'Ada' },
  { id: 'p2', name: 'Bo' },
  { id: 'p3', name: 'Cy' },
];
const emailByPlayerId = { p1: 'ada@x.com', p2: 'bo@x.com' };

const base = {
  audiencePlayerIds: null as string[] | null,
  players,
  emailByPlayerId,
  subscribedPlayerIds: new Set(['p1']),
  extraEmails: [] as string[],
};

describe('resolveEmailRecipients', () => {
  it('fallback excludes players with a push subscription', () => {
    const r = resolveEmailRecipients({ ...base, rule: 'fallback' });
    expect(r.recipients.map((x) => x.playerId)).toEqual(['p2']);
  });

  it('all includes subscribed players', () => {
    const r = resolveEmailRecipients({ ...base, rule: 'all' });
    expect(r.recipients.map((x) => x.playerId).sort()).toEqual(['p1', 'p2']);
  });

  it('off returns only extra emails', () => {
    const r = resolveEmailRecipients({ ...base, rule: 'off', extraEmails: ['z@x.com'] });
    expect(r.recipients).toEqual([{ email: 'z@x.com', playerId: null }]);
    expect(r.skippedNoEmail).toBe(0);
  });

  it('selected audience limits recipients', () => {
    const r = resolveEmailRecipients({ ...base, rule: 'all', audiencePlayerIds: ['p2'] });
    expect(r.recipients.map((x) => x.playerId)).toEqual(['p2']);
  });

  it('players without email are counted in skippedNoEmail', () => {
    const r = resolveEmailRecipients({ ...base, rule: 'all' });
    expect(r.skippedNoEmail).toBe(1);
  });

  it('fallback does not count subscribed players without email as skipped', () => {
    const r = resolveEmailRecipients({
      ...base,
      rule: 'fallback',
      subscribedPlayerIds: new Set(['p3']),
    });
    // p3 is subscribed and has no email: reached by push, not "skipped".
    expect(r.skippedNoEmail).toBe(0);
  });

  it('two players sharing an email yield two recipients', () => {
    const r = resolveEmailRecipients({
      ...base,
      rule: 'all',
      subscribedPlayerIds: new Set(),
      emailByPlayerId: { p1: 'family@x.com', p2: 'family@x.com' },
    });
    expect(r.recipients.filter((x) => x.email === 'family@x.com')).toHaveLength(2);
  });

  it('extra email equal to a participant email (different case) is dropped, participant kept', () => {
    const r = resolveEmailRecipients({
      ...base,
      rule: 'all',
      extraEmails: ['BO@X.COM'],
    });
    const bo = r.recipients.filter((x) => x.email.toLowerCase() === 'bo@x.com');
    expect(bo).toEqual([{ email: 'bo@x.com', playerId: 'p2' }]);
  });

  it('extras are deduplicated case-insensitively', () => {
    const r = resolveEmailRecipients({
      ...base,
      rule: 'off',
      extraEmails: ['a@x.com', 'A@x.com', ' a@x.com '],
    });
    expect(r.recipients).toHaveLength(1);
  });

  it('ignores stored contact emails that are not a single valid address', () => {
    const r = resolveEmailRecipients({
      ...base,
      rule: 'all',
      subscribedPlayerIds: new Set(),
      emailByPlayerId: { p1: 'a@x.com, b@y.com', p2: 'bo@x.com', p3: 'has space@x.com' },
    });
    expect(r.recipients).toEqual([{ email: 'bo@x.com', playerId: 'p2' }]);
    expect(r.skippedNoEmail).toBe(2);
  });
});
