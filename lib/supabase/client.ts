import { createBrowserClient } from '@supabase/ssr';
import type { Database } from '@/types/database';

export function createClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!supabaseUrl || supabaseUrl.includes('placeholder-project')) {
    throw new Error(
      'Missing NEXT_PUBLIC_SUPABASE_URL. Set it in .env.local and your Cloudflare Worker environment variables.'
    );
  }

  if (!supabaseKey || supabaseKey === 'placeholder-anon-key') {
    throw new Error(
      'Missing NEXT_PUBLIC_SUPABASE_ANON_KEY (or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY). Set it in .env.local and your Cloudflare Worker environment variables.'
    );
  }

  return createBrowserClient<Database>(supabaseUrl, supabaseKey);
}
