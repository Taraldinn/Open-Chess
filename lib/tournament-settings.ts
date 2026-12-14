import type {
  CoArbiterInfo,
  PublicHomepageConfig,
  TournamentFormat,
  TournamentSettings,
  TournamentVisibility,
} from '@/types/database';
import type { UpdateTournamentInput } from '@/lib/validations/tournament';

export type ExistingTournamentSettings = Omit<TournamentSettings, 'coArbiters'> & {
  coArbiters?: Array<CoArbiterInfo | Record<string, unknown>>;
};

export interface ExistingTournamentState {
  format: TournamentFormat;
  total_rounds: number;
  current_round: number;
  visibility: TournamentVisibility;
  settings: ExistingTournamentSettings;
}

export interface TournamentUpdatePayload {
  name: string;
  description: string | null;
  format: TournamentFormat;
  visibility: TournamentVisibility;
  total_rounds: number;
  time_control: string | null;
  venue: string | null;
  start_date: string | null;
  settings: ExistingTournamentSettings;
}

function normalizeOptionalText(value?: string | null): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function normalizePublicHomepage(
  config: NonNullable<UpdateTournamentInput['settings']['publicHomepage']>
): PublicHomepageConfig {
  return {
    enabled: config.enabled ?? true,
    headline: normalizeOptionalText(config.headline) ?? undefined,
    announcement: normalizeOptionalText(config.announcement) ?? undefined,
    schedule: normalizeOptionalText(config.schedule) ?? undefined,
    prizes: normalizeOptionalText(config.prizes) ?? undefined,
    contact: normalizeOptionalText(config.contact) ?? undefined,
    staff: normalizeOptionalText(config.staff) ?? undefined,
  };
}

function assertEditableFieldsValid(
  existing: ExistingTournamentState,
  input: UpdateTournamentInput
): void {
  if (input.totalRounds < existing.current_round) {
    throw new Error(
      `Total rounds cannot be less than the current round (${existing.current_round}).`
    );
  }

  if (existing.current_round <= 0) {
    return;
  }

  if (input.format !== existing.format) {
    throw new Error('Cannot change tournament format after the first round has started.');
  }

  const existingFirstRound = existing.settings.firstRound ?? 'random';
  if (input.settings.firstRound !== existingFirstRound) {
    throw new Error(
      'Cannot change first round pairing method after the first round has started.'
    );
  }

  const existingWinPoints = existing.settings.winPoints ?? 1;
  const existingDrawPoints = existing.settings.drawPoints ?? 0.5;
  const existingByePoints = existing.settings.byePoints ?? 1;
  if (
    input.settings.winPoints !== existingWinPoints ||
    input.settings.drawPoints !== existingDrawPoints ||
    input.settings.byePoints !== existingByePoints
  ) {
    throw new Error('Cannot change scoring rules after the first round has started.');
  }

  const nextAccelerated = input.settings.accelerated ?? existing.settings.accelerated;
  if (Boolean(nextAccelerated) !== Boolean(existing.settings.accelerated)) {
    throw new Error(
      'Cannot change accelerated pairings after the first round has started.'
    );
  }
}

/**
 * Validates mid-tournament locks and builds a Supabase update payload that
 * preserves internal tournament settings keys.
 */
export function buildTournamentUpdatePayload(
  existing: ExistingTournamentState,
  input: UpdateTournamentInput
): TournamentUpdatePayload {
  assertEditableFieldsValid(existing, input);

  const mergedSettings: ExistingTournamentSettings = {
    ...existing.settings,
    winPoints: input.settings.winPoints,
    drawPoints: input.settings.drawPoints,
    byePoints: input.settings.byePoints,
    firstRound: input.settings.firstRound,
    tieBreaks: input.settings.tieBreaks,
    allowLateEntry: input.settings.allowLateEntry,
    accelerated: input.settings.accelerated ?? existing.settings.accelerated,
    registrationOpen:
      input.settings.registrationOpen ?? existing.settings.registrationOpen,
    requireCheckIn: input.settings.requireCheckIn ?? existing.settings.requireCheckIn,
    allowSelfCheckIn:
      input.settings.allowSelfCheckIn ?? existing.settings.allowSelfCheckIn,
    publicHomepage: input.settings.publicHomepage
      ? normalizePublicHomepage(input.settings.publicHomepage)
      : existing.settings.publicHomepage,
  };

  return {
    name: input.name.trim(),
    description: normalizeOptionalText(input.description),
    format: input.format,
    visibility: input.visibility,
    total_rounds: input.totalRounds,
    time_control: normalizeOptionalText(input.timeControl),
    venue: normalizeOptionalText(input.venue),
    start_date: normalizeOptionalText(input.startDate),
    settings: mergedSettings,
  };
}

/**
 * Returns whether the public tournament homepage is accessible.
 * Private tournaments never expose a public homepage; public and unlisted
 * tournaments expose it unless explicitly disabled in settings.
 */
export function isPublicHomepageEnabled(tournament: {
  visibility?: string;
  settings?:
    | TournamentSettings
    | ExistingTournamentSettings
    | { publicHomepage?: { enabled?: boolean } | null }
    | null;
}): boolean {
  if (tournament.visibility === 'private') {
    return false;
  }
  return tournament.settings?.publicHomepage?.enabled ?? true;
}
