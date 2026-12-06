import { createServerClient, type CookieOptions } from '@supabase/ssr';
import type { EmailOtpType } from '@supabase/supabase-js';
import { NextResponse, type NextRequest } from 'next/server';
import { normalizeSiteUrl } from '@/lib/utils/url';
import type { Database } from '@/types/database';

function resolveBaseUrl(request: NextRequest, origin: string): string {
  if (process.env.NODE_ENV === 'development') {
    return origin;
  }

  const forwardedHost = request.headers.get('x-forwarded-host');
  if (forwardedHost && !forwardedHost.endsWith('.vercel.app')) {
    const proto = request.headers.get('x-forwarded-proto') || 'https';
    return `${proto}://${forwardedHost}`;
  }

  const originHost = new URL(origin).hostname;
  if (!originHost.endsWith('.vercel.app')) {
    return origin;
  }

  const configuredUrl = normalizeSiteUrl(process.env.NEXT_PUBLIC_SITE_URL);
  if (
    configuredUrl &&
    !configuredUrl.includes('localhost') &&
    !configuredUrl.includes('127.0.0.1')
  ) {
    return configuredUrl;
  }

  return origin;
}

function buildErrorRedirect(
  baseUrl: string,
  errorCode: string,
  errorDescription?: string | null
): NextResponse {
  const loginUrl = new URL('/login', baseUrl);
  loginUrl.searchParams.set('error', errorCode);
  if (errorDescription) {
    loginUrl.searchParams.set('error_description', errorDescription);
  }
  return NextResponse.redirect(loginUrl);
}

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const tokenHash = searchParams.get('token_hash');
  const type = searchParams.get('type') as EmailOtpType | null;
  const providerError = searchParams.get('error');
  const providerErrorCode = searchParams.get('error_code');
  const providerErrorDescription = searchParams.get('error_description');

  const rawNext = searchParams.get('next') ?? '/dashboard';
  const next = rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '/dashboard';
  const baseUrl = resolveBaseUrl(request, origin);

  if (providerError || providerErrorCode) {
    const codeKey = providerErrorCode || providerError || 'oauth_failed';
    return buildErrorRedirect(baseUrl, codeKey, providerErrorDescription);
  }

  const pendingCookies: { name: string; value: string; options: CookieOptions }[] = [];
  const supabaseUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder-project.supabase.co';
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    'placeholder-anon-key';

  const supabase = createServerClient<Database>(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
        pendingCookies.push(...cookiesToSet);
      },
    },
  });

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const response = NextResponse.redirect(`${baseUrl}${next}`);
      pendingCookies.forEach(({ name, value, options }) =>
        response.cookies.set(name, value, options)
      );
      return response;
    }
    console.error('Auth code exchange error:', error.message);
    return buildErrorRedirect(baseUrl, 'oauth_failed', error.message);
  }

  if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    });
    if (!error) {
      const response = NextResponse.redirect(`${baseUrl}${next}`);
      pendingCookies.forEach(({ name, value, options }) =>
        response.cookies.set(name, value, options)
      );
      return response;
    }
    console.error('Auth token_hash verification error:', error.message);
    return buildErrorRedirect(baseUrl, 'otp_expired', error.message);
  }

  return buildErrorRedirect(baseUrl, 'oauth_failed');
}
