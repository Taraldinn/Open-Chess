'use server';

import { createClient } from '@/lib/supabase/server';
import { assertTournamentAdmin } from './authGuards';

const MAX_BYTES = 5 * 1024 * 1024;
const EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

/** Uploads an image for use in a notice message and returns its public URL. */
export async function uploadNoticeImageAction(
  tournamentId: string,
  formData: FormData
): Promise<{ url: string }> {
  await assertTournamentAdmin(tournamentId);

  const file = formData.get('file');
  if (!(file instanceof File) || file.size === 0) {
    throw new Error('Choose an image to upload.');
  }
  const ext = EXTENSIONS[file.type];
  if (!ext) {
    throw new Error('Images must be png, jpeg, webp or gif.');
  }
  if (file.size > MAX_BYTES) {
    throw new Error('Images must be 5 MB or smaller.');
  }

  const supabase = (await createClient()) as any;
  const path = `${tournamentId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage
    .from('notice-images')
    .upload(path, file, { contentType: file.type, cacheControl: '31536000', upsert: false });
  if (error) {
    throw new Error(error.message || 'Image upload failed.');
  }

  const { data } = supabase.storage.from('notice-images').getPublicUrl(path);
  return { url: data.publicUrl };
}
