import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { getDevBypassUser, isDevAuthBypassEnabled } from '@/lib/supabase/dev-bypass';
import type { Database } from '@/types/database';

export async function createClient() {
  const cookieStore = await cookies();
  const bypassAuth = isDevAuthBypassEnabled();
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder-project.supabase.co';
  const supabaseKey =
    (bypassAuth && process.env.SUPABASE_SECRET_KEY) ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    'placeholder-anon-key';

  const client = createServerClient<Database>(
    supabaseUrl,
    supabaseKey,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // The `setAll` method was called from a Server Component.
          }
        },
      },
    }
  );

  if (bypassAuth) {
    const originalGetUser = client.auth.getUser.bind(client.auth);
    client.auth.getUser = async (jwt?: string) => {
      const result = await originalGetUser(jwt);
      if (!result.data.user) {
        return { data: { user: getDevBypassUser() }, error: null } as Awaited<
          ReturnType<typeof originalGetUser>
        >;
      }
      return result;
    };
  }

  return client;
}
