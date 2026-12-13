import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// No Postgres in CI: guard the security-relevant shape of the SQL.
const sql = readFileSync(
  new URL('../../supabase/migrations/20261213000000_arbiter_invite_security.sql', import.meta.url),
  'utf8'
);

describe('20261213000000_arbiter_invite_security.sql', () => {
  it('no longer lets users add themselves as tournament members', () => {
    const policy = sql.match(/create policy "Admins can manage tournament members"[\s\S]*?;/)![0];
    expect(policy).not.toMatch(/auth\.uid\(\)/);
  });

  it('removes world-readable invite tokens and revokes exposed ones', () => {
    expect(sql).toMatch(/drop policy if exists "Arbiter invites viewable by token or admin"/);
    expect(sql).not.toMatch(/using\s*\(\s*true\s*\)/i);
    expect(sql).toMatch(/set status = 'revoked'\s+where status = 'pending'/);
    expect(sql).toMatch(/- 'arbiterInviteToken'/);
  });

  it('requires sign-in to accept', () => {
    expect(sql).toMatch(/auth\.uid\(\) is null/);
    expect(sql).toMatch(/revoke all on function public\.accept_arbiter_invite\(text, text\) from public, anon/);
  });
});
