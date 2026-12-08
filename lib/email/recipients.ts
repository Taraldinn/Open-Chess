/** A single, plain address: no whitespace, commas, semicolons or angle brackets. */
export function isDeliverableEmail(email: string): boolean {
  return (
    email.length <= 254 && /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)
  );
}

export type EmailRule = 'off' | 'fallback' | 'all';

export interface EmailRecipient {
  email: string;
  /** null for custom addresses that are not tied to a participant. */
  playerId: string | null;
}

export interface ResolveEmailRecipientsInput {
  rule: EmailRule;
  /** null = every player; otherwise only these player ids. */
  audiencePlayerIds: string[] | null;
  players: { id: string; name: string }[];
  emailByPlayerId: Record<string, string>;
  /** Players with at least one push subscription. */
  subscribedPlayerIds: Set<string>;
  extraEmails: string[];
}

export interface ResolveEmailRecipientsResult {
  recipients: EmailRecipient[];
  /** Audience players who would be emailed under the rule but have no address. */
  skippedNoEmail: number;
}

/**
 * Pure recipient resolution for a notice. The rule governs participants only;
 * custom addresses are always included (deduplicated, participants win ties).
 */
export function resolveEmailRecipients(
  input: ResolveEmailRecipientsInput
): ResolveEmailRecipientsResult {
  const { rule, audiencePlayerIds, players, emailByPlayerId, subscribedPlayerIds } = input;
  const recipients: EmailRecipient[] = [];
  let skippedNoEmail = 0;

  if (rule !== 'off') {
    const audience = audiencePlayerIds
      ? players.filter((p) => audiencePlayerIds.includes(p.id))
      : players;
    for (const player of audience) {
      if (rule === 'fallback' && subscribedPlayerIds.has(player.id)) continue;
      const email = emailByPlayerId[player.id]?.trim();
      if (!email || !isDeliverableEmail(email)) {
        skippedNoEmail++;
        continue;
      }
      recipients.push({ email, playerId: player.id });
    }
  }

  const seen = new Set(recipients.map((r) => r.email.toLowerCase()));
  for (const raw of input.extraEmails) {
    const email = raw.trim();
    const key = email.toLowerCase();
    if (!email || seen.has(key)) continue;
    seen.add(key);
    recipients.push({ email, playerId: null });
  }

  return { recipients, skippedNoEmail };
}
