'use server';

import { z } from 'zod';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { assertTournamentAdmin } from './authGuards';

const flagsSchema = z
  .object({
    publicDraws: z.boolean(),
    publicResults: z.boolean(),
    publicStandings: z.boolean(),
    publicParticipants: z.boolean(),
    publicPlayerStandings: z.boolean(),
    autoRoundEmails: z.boolean(),
  })
  .partial()
  .strict();

const eventSchema = z.object({
  id: z.string().min(1).max(64),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a date'),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Choose a time'),
  title: z.string().trim().min(1, 'Every event needs a title').max(120),
});

const webUrl = z
  .string()
  .trim()
  .max(2000)
  .regex(/^(https?:\/\/|mailto:|\/(?!\/))[^\s]*$/, 'Links must start with https://, mailto: or /');

const landingSchema = z.object({
  enabled: z.boolean(),
  onlyContent: z.boolean(),
  bannerUrl: webUrl.nullable(),
  content: z.string().max(20000),
  buttons: z.array(z.object({ label: z.string().trim().min(1, 'Every button needs a label').max(40), url: webUrl })).max(4),
});

async function mergeSettings(tournamentId: string, patch: Record<string, unknown>) {
  await assertTournamentAdmin(tournamentId);
  const supabase = (await createClient()) as any;
  const { data, error } = await supabase
    .from('tournaments')
    .select('slug, settings')
    .eq('id', tournamentId)
    .single();
  if (error || !data) throw new Error(error?.message || 'Tournament not found');
  const { error: upErr } = await supabase
    .from('tournaments')
    .update({ settings: { ...(data.settings || {}), ...patch } })
    .eq('id', tournamentId);
  if (upErr) throw new Error(upErr.message);
  revalidatePath(`/t/${data.slug}`);
  return { success: true };
}

export async function updateFeatureFlagsAction(tournamentId: string, flags: z.infer<typeof flagsSchema>) {
  return mergeSettings(tournamentId, flagsSchema.parse(flags));
}

export async function updateScheduleAction(tournamentId: string, events: z.infer<typeof eventSchema>[]) {
  const parsed = z.array(eventSchema).max(200).parse(events);
  parsed.sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  return mergeSettings(tournamentId, { events: parsed });
}

export async function updateLandingAction(tournamentId: string, landing: z.infer<typeof landingSchema>) {
  return mergeSettings(tournamentId, { landing: landingSchema.parse(landing) });
}
