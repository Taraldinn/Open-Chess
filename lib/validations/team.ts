import { z } from 'zod';

export const teamNameSchema = z
  .string()
  .trim()
  .min(2, 'Team name must be at least 2 characters')
  .max(60, 'Team name must be at most 60 characters');

export const teamFlagSchema = z
  .string()
  .trim()
  .max(16, 'Flag emoji must be 16 characters or fewer')
  .optional()
  .nullable();

export const createTeamSchema = z.object({
  tournamentId: z.string().uuid(),
  name: teamNameSchema,
  seed: z.number().int().min(1).optional().nullable(),
  flag: teamFlagSchema,
});

export const addTeamPlayerSchema = z.object({
  teamId: z.string().uuid(),
  name: z.string().trim().min(1, 'Player name is required').max(80),
  rating: z.number().int().min(0).max(3500).optional().nullable(),
  role: z.enum(['regular', 'substitute']).optional(),
});

export type CreateTeamInput = z.infer<typeof createTeamSchema>;
export type AddTeamPlayerInput = z.infer<typeof addTeamPlayerSchema>;
