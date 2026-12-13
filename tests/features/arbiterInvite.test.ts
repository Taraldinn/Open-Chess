import { beforeEach, describe, expect, it, vi } from 'vitest';

type Call = { table: string; op: string; payload?: any; filters: [string, unknown][] };
const calls: Call[] = [];
const rpc = vi.fn();
const send = vi.fn();
const tournament = { id: 't1', owner_id: 'owner', slug: 'open', name: 'Open <Cup>', settings: {} };

function from(table: string) {
  const call: Call = { table, op: 'select', filters: [] };
  calls.push(call);
  const q: any = {
    select: () => q,
    insert: (p: any) => ((call.op = 'insert'), (call.payload = p), q),
    update: (p: any) => ((call.op = 'update'), (call.payload = p), q),
    delete: () => ((call.op = 'delete'), q),
    eq: (k: string, v: unknown) => (call.filters.push([k, v]), q),
    ilike: () => q,
    is: () => q,
    limit: () => q,
    single: async () => ({ data: table === 'tournaments' ? tournament : null, error: null }),
    then: (resolve: any) => resolve({ data: [], error: null }),
  };
  return q;
}

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from,
    rpc,
    auth: { getUser: async () => ({ data: { user: { id: 'owner', email: 'o@x.com' } } }) },
  }),
}));
vi.mock('@/lib/actions/authGuards', () => ({ assertTournamentAdmin: async () => ({}) }));
vi.mock('@/lib/utils/origin', () => ({ getRequestOrigin: async () => 'https://swiss.test' }));
vi.mock('@/lib/email/smtp', () => ({ isSmtpConfigured: () => true, sendSmtpEmail: send }));

const { addCoArbiterByEmailAction, acceptArbiterInviteAction } = await import('@/lib/actions/arbiters');

beforeEach(() => {
  calls.length = 0;
  rpc.mockReset();
  send.mockReset().mockResolvedValue({ sent: false, error: 'relay down' });
});

describe('addCoArbiterByEmailAction', () => {
  const invite = () => addCoArbiterByEmailAction({ tournamentSlug: 'open', email: 'John@x.com', role: 'arbiter' });

  it('grants nobody access before they accept', async () => {
    const res = await invite();
    expect(calls.some((c) => c.table === 'tournament_members')).toBe(false);
    expect(calls.some((c) => c.table === 'profiles')).toBe(false);
    expect(res.coArbiter.status).toBe('invited');
  });

  it('keeps the token out of the publicly readable tournament settings', async () => {
    await invite();
    expect(calls.some((c) => c.table === 'tournaments' && c.op === 'update')).toBe(false);
  });

  it('returns a link and the real delivery error, with the name escaped in the mail', async () => {
    const res = await invite();
    expect(res.inviteUrl).toMatch(/^https:\/\/swiss\.test\/t\/open\/arbiter-invite\?token=arb_[0-9a-f]{32}$/);
    expect(res.emailSent).toBe(false);
    expect(res.emailError).toBe('relay down');
    expect(send.mock.calls[0][0].html).toContain('Open &lt;Cup&gt;');
  });
});

describe('acceptArbiterInviteAction', () => {
  it('accepts through the database function and surfaces its refusal', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'Invalid or expired arbiter invitation link.' } });
    await expect(acceptArbiterInviteAction({ tournamentSlug: 'open', token: 'bad' })).rejects.toThrow(/Invalid or expired/);
    expect(rpc).toHaveBeenCalledWith('accept_arbiter_invite', { p_slug: 'open', p_token: 'bad' });
    expect(calls.some((c) => c.op !== 'select')).toBe(false);
  });
});
