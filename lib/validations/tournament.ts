import { z } from 'zod';

const tournamentFormatSchema = z.enum([
  'swiss',
  'round_robin',
  'double_round_robin',
  'knockout',
  'double_elimination',
  'arena',
  'scheveningen',
  'team_swiss',
]);

const tournamentVisibilitySchema = z.enum(['public', 'unlisted', 'private']);

const firstRoundSchema = z.enum(['random', 'seeded']);

const tieBreakSchema = z.enum([
  'buchholz',
  'buchholz_cut1',
  'buchholz_cut2',
  'median_buchholz',
  'sonneborn_berger',
  'wins',
  'direct_encounter',
  'progressive',
  'koya',
  'games_with_black',
  'aroc',
  'aroc_cut1',
  'performance_rating',
]);

export const publicHomepageSchema = z.object({
  enabled: z.boolean().default(true),
  headline: z.string().optional(),
  announcement: z.string().optional(),
  schedule: z.string().optional(),
  prizes: z.string().optional(),
  contact: z.string().optional(),
  staff: z.string().max(2000).optional(),
});

export const createTournamentSchema = z.object({
  name: z.string().min(2, 'Tournament name must be at least 2 characters'),
  description: z.string().optional(),
  format: tournamentFormatSchema,
  visibility: tournamentVisibilitySchema.default('public'),
  totalRounds: z.number().int().min(1, 'At least 1 round is required'),
  timeControl: z.string().optional(),
  venue: z.string().optional(),
  startDate: z.string().optional(),
  settings: z.object({
    winPoints: z.number().default(1),
    drawPoints: z.number().default(0.5),
    byePoints: z.number().default(1),
    firstRound: firstRoundSchema.default('random'),
    tieBreaks: z
      .array(tieBreakSchema)
      .default(['buchholz', 'sonneborn_berger', 'wins']),
    allowLateEntry: z.boolean().default(true),
    accelerated: z.boolean().default(false).optional(),
    registrationToken: z.string().optional(),
    registrationOpen: z.boolean().default(true).optional(),
    requireCheckIn: z.boolean().default(false).optional(),
    allowSelfCheckIn: z.boolean().default(true).optional(),
    checkedInPlayerIds: z.array(z.string()).default([]).optional(),
    roundPairingMethods: z.record(z.string()).default({}).optional(),
    arbiterInviteToken: z.string().optional(),
    coArbiters: z.array(z.any()).default([]).optional(),
    publicHomepage: publicHomepageSchema.optional(),
  }),
});

export const updateTournamentSchema = z.object({
  name: z.string().trim().min(2, 'Tournament name must be at least 2 characters'),
  description: z.string().nullable().optional(),
  format: tournamentFormatSchema,
  visibility: tournamentVisibilitySchema.default('public'),
  totalRounds: z.number().int().min(1, 'At least 1 round is required'),
  timeControl: z.string().nullable().optional(),
  venue: z.string().nullable().optional(),
  startDate: z.string().nullable().optional(),
  settings: z.object({
    winPoints: z.number().min(0).default(1),
    drawPoints: z.number().min(0).default(0.5),
    byePoints: z.number().min(0).default(1),
    firstRound: firstRoundSchema.default('random'),
    tieBreaks: z
      .array(tieBreakSchema)
      .default(['buchholz', 'sonneborn_berger', 'wins']),
    allowLateEntry: z.boolean().default(true),
    accelerated: z.boolean().optional(),
    registrationOpen: z.boolean().optional(),
    requireCheckIn: z.boolean().optional(),
    allowSelfCheckIn: z.boolean().optional(),
    publicHomepage: publicHomepageSchema.optional(),
  }),
});

export type CreateTournamentInput = z.infer<typeof createTournamentSchema>;
export type UpdateTournamentInput = z.infer<typeof updateTournamentSchema>;
