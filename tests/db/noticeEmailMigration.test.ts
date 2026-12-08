import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The migration cannot be executed in CI here (no Postgres), so these guard the
// security-relevant shape of the SQL against regressions found in review.
const sql = readFileSync(
  new URL('../../supabase/migrations/20261210000000_notice_email.sql', import.meta.url),
  'utf8'
);

describe('20261210000000_notice_email.sql', () => {
  it('does not allow unrestricted anonymous inserts into participant_contacts', () => {
    const policy = sql.match(
      /create policy "Anyone can submit participant contact"[\s\S]*?;/
    )?.[0];
    expect(policy).toBeDefined();
    expect(policy).not.toMatch(/with check\s*\(\s*true\s*\)/i);
    expect(policy).toMatch(/player_id is null/i);
    expect(policy).toMatch(/tournament_registrations/i);
    expect(policy).toMatch(/pending/i);
  });

  it('allows only one contact per registration and constrains the email format', () => {
    expect(sql).toMatch(/unique[^;]*registration_id|participant_contacts_registration_id_key|unique index[^;]*registration_id/i);
    expect(sql).toMatch(/check\s*\([^;]*email[^;]*!~/i);
  });

  it('backfills without being able to link two contacts to one player', () => {
    // Insert with player_id null first, then link exactly one row per player.
    expect(sql).toMatch(/row_number\(\)|distinct on/i);
  });

  it('strips emails from tournaments.settings.pendingRegistrations', () => {
    expect(sql).toMatch(/pendingRegistrations/);
    expect(sql).toMatch(/- 'email'/);
  });
});
