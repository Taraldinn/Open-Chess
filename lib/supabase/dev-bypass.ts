import type { User } from '@supabase/supabase-js';

export function isDevAuthBypassEnabled(): boolean {
  return (
    process.env.NODE_ENV === 'development' &&
    (process.env.DEV_BYPASS_AUTH === 'true' ||
      process.env.NEXT_PUBLIC_DEV_BYPASS_AUTH === 'true')
  );
}

export function getDevBypassUser(): User {
  const id =
    process.env.DEV_BYPASS_USER_ID || '796184bb-200b-49dc-b181-4fd06515699e';
  const email = process.env.DEV_BYPASS_USER_EMAIL || 'kferdoush617@gmail.com';
  const now = new Date().toISOString();

  return {
    id,
    aud: 'authenticated',
    role: 'authenticated',
    email,
    email_confirmed_at: now,
    phone: '',
    confirmed_at: now,
    last_sign_in_at: now,
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: { full_name: 'Dev Organizer' },
    identities: [],
    created_at: now,
    updated_at: now,
    is_anonymous: false,
  };
}
