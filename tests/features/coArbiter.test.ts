import { describe, it, expect } from 'vitest';
import { z } from 'zod';
import type { CoArbiterInfo } from '@/types/database';

const addByEmailSchema = z.object({
  tournamentSlug: z.string().min(1),
  email: z.string().email('Please enter a valid email address'),
  role: z.enum(['arbiter', 'deputy_arbiter']).default('arbiter'),
});

describe('Co-Arbiter Feature: Input Validation', () => {
  it('validates co-arbiter invitation by email and role successfully', () => {
    const validData = {
      tournamentSlug: 'world-rapid-2026',
      email: 'chief_assistant@fide.org',
      role: 'arbiter' as const,
    };

    const parsed = addByEmailSchema.parse(validData);
    expect(parsed.email).toBe('chief_assistant@fide.org');
    expect(parsed.role).toBe('arbiter');
  });

  it('rejects invalid email formats', () => {
    expect(() =>
      addByEmailSchema.parse({
        tournamentSlug: 'world-rapid-2026',
        email: 'not-an-email',
      })
    ).toThrow();
  });
});

describe('Co-Arbiter Feature: Token Verification Logic', () => {
  function verifyInviteToken(
    providedToken: string,
    generalToken: string | undefined,
    coArbiters: CoArbiterInfo[]
  ): { valid: boolean; role: string; email?: string } {
    if (generalToken && providedToken === generalToken) {
      return { valid: true, role: 'arbiter' };
    }

    const matched = coArbiters.find(
      (ca) => ca.inviteToken === providedToken && ca.status !== 'revoked'
    );
    if (matched) {
      return { valid: true, role: matched.role, email: matched.email };
    }

    return { valid: false, role: 'none' };
  }

  it('validates general tournament arbiter invite token', () => {
    const generalToken = 'arb_global_secret_123';
    const coArbiters: CoArbiterInfo[] = [];

    const result = verifyInviteToken('arb_global_secret_123', generalToken, coArbiters);
    expect(result.valid).toBe(true);
    expect(result.role).toBe('arbiter');
  });

  it('validates individual per-arbiter invite token and returns role and email', () => {
    const coArbiters: CoArbiterInfo[] = [
      {
        id: 'ca_1',
        email: 'deputy@chess.org',
        role: 'deputy_arbiter',
        status: 'invited',
        inviteToken: 'arb_inv_deputy_789',
        createdAt: new Date().toISOString(),
      },
    ];

    const result = verifyInviteToken('arb_inv_deputy_789', 'arb_different', coArbiters);
    expect(result.valid).toBe(true);
    expect(result.role).toBe('deputy_arbiter');
    expect(result.email).toBe('deputy@chess.org');
  });

  it('rejects revoked or wrong tokens', () => {
    const coArbiters: CoArbiterInfo[] = [
      {
        id: 'ca_revoked',
        email: 'revoked@chess.org',
        role: 'arbiter',
        status: 'revoked',
        inviteToken: 'arb_inv_revoked_999',
        createdAt: new Date().toISOString(),
      },
    ];

    const res1 = verifyInviteToken('arb_inv_revoked_999', 'general_token', coArbiters);
    expect(res1.valid).toBe(false);

    const res2 = verifyInviteToken('completely_invalid_token', 'general_token', coArbiters);
    expect(res2.valid).toBe(false);
  });
});

describe('Co-Arbiter Feature: Authorization & Admin Guards', () => {
  interface TournamentContext {
    owner_id: string;
    members: { user_id: string; role: string }[];
    coArbiters: CoArbiterInfo[];
  }

  function checkAdminAuthorization(
    tournament: TournamentContext,
    user: { id: string; email?: string } | null
  ): boolean {
    if (!user) return false;
    if (tournament.owner_id === user.id) return true;

    // Check tournament_members
    const isMember = tournament.members.some((m) => m.user_id === user.id);
    if (isMember) return true;

    // Check settings.coArbiters
    const isCoArbiter = tournament.coArbiters.some(
      (ca) =>
        ca.status !== 'revoked' &&
        (ca.userId === user.id ||
          (user.email && ca.email && ca.email.trim().toLowerCase() === user.email.trim().toLowerCase()))
    );

    return isCoArbiter;
  }

  const tournament: TournamentContext = {
    owner_id: 'user_owner_100',
    members: [{ user_id: 'user_arbiter_200', role: 'arbiter' }],
    coArbiters: [
      {
        id: 'ca_invited',
        email: 'invited_email@chess.com',
        role: 'deputy_arbiter',
        status: 'invited',
        createdAt: new Date().toISOString(),
      },
    ],
  };

  it('authorizes tournament owner as chief arbiter', () => {
    expect(checkAdminAuthorization(tournament, { id: 'user_owner_100' })).toBe(true);
  });

  it('authorizes active co-arbiter from members table', () => {
    expect(checkAdminAuthorization(tournament, { id: 'user_arbiter_200' })).toBe(true);
  });

  it('authorizes invited co-arbiter matching by email', () => {
    expect(
      checkAdminAuthorization(tournament, {
        id: 'user_new_300',
        email: 'invited_email@chess.com',
      })
    ).toBe(true);
  });

  it('denies access to unauthorized users', () => {
    expect(
      checkAdminAuthorization(tournament, {
        id: 'user_random_999',
        email: 'stranger@nowhere.com',
      })
    ).toBe(false);
    expect(checkAdminAuthorization(tournament, null)).toBe(false);
  });

  it('prevents removing the Chief Arbiter / Owner', () => {
    function removeArbiter(ownerId: string, targetId: string) {
      if (targetId === ownerId) {
        throw new Error('The Chief Arbiter / Tournament Owner cannot be removed.');
      }
      return true;
    }

    expect(() => removeArbiter('user_owner_100', 'user_owner_100')).toThrow(
      'The Chief Arbiter / Tournament Owner cannot be removed.'
    );
    expect(removeArbiter('user_owner_100', 'user_arbiter_200')).toBe(true);
  });
});
