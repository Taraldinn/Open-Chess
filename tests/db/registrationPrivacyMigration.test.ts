import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// No Postgres in CI: guard the security-relevant shape of the SQL.
const sql = readFileSync(
  new URL('../../supabase/migrations/20261213010000_registration_privacy.sql', import.meta.url),
  'utf8'
);

describe('20261213010000_registration_privacy.sql', () => {
  it('lets only admins read registrations', () => {
    expect(sql).toMatch(/drop policy if exists "Registrations viewable by everyone"/);
    expect(sql).not.toMatch(/using\s*\(\s*true\s*\)/i);
  });

  it('only accepts pending registrations while registration is open', () => {
    expect(sql).not.toMatch(/with check\s*\(\s*true\s*\)/i);
    expect(sql).toMatch(/status = 'pending' and public\.registration_open\(tournament_id\)/);
  });

  it('moves applicant data out of settings', () => {
    expect(sql).toMatch(/- 'pendingRegistrations' - 'pendingTeamRegistrations'/);
  });
});
