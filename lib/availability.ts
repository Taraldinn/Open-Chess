/** Per-round availability: players marked away are left out of that round's draw only. */

export type RoundUnavailable = Record<string, string[]>;

/** Away lists only apply to Swiss-style draws; fixed schedules (round robin, knockout) ignore them. */
export function supportsAvailability(method: string | null | undefined): boolean {
  return !!method && (method.startsWith('swiss') || method === 'team_swiss');
}

export function applyRoundAvailability<T extends { id: string; status?: string }>(
  players: T[],
  settings: { roundUnavailable?: RoundUnavailable } | null | undefined,
  roundNumber: number,
  method: string | null | undefined
): T[] {
  const away = new Set(settings?.roundUnavailable?.[String(roundNumber)] ?? []);
  if (away.size === 0 || !supportsAvailability(method)) return players;
  // Keep them in the list (past games still need their team), but not eligible to be paired.
  return players.map((p) => (away.has(p.id) ? { ...p, status: 'withdrawn' } : p));
}
