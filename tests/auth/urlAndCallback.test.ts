import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { getAuthCallbackUrl, getCanonicalSiteUrl, normalizeSiteUrl } from '@/lib/utils/url';

const mockExchangeCodeForSession = vi.fn();
const mockVerifyOtp = vi.fn();

vi.mock('@supabase/ssr', () => ({
  createServerClient: vi.fn((_url, _key, options) => ({
    auth: {
      exchangeCodeForSession: async (code: string) => {
        const res = await mockExchangeCodeForSession(code);
        if (!res.error) {
          options.cookies.setAll([{ name: 'sb-auth-token', value: 'test-token', options: { path: '/' } }]);
        }
        return res;
      },
      verifyOtp: async (params: { type: string; token_hash: string }) => {
        const res = await mockVerifyOtp(params);
        if (!res.error) {
          options.cookies.setAll([{ name: 'sb-auth-token', value: 'otp-token', options: { path: '/' } }]);
        }
        return res;
      },
    },
  })),
}));

describe('URL helpers', () => {
  const originalSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;

  afterEach(() => {
    if (originalSiteUrl === undefined) {
      delete process.env.NEXT_PUBLIC_SITE_URL;
    } else {
      process.env.NEXT_PUBLIC_SITE_URL = originalSiteUrl;
    }
  });

  it('normalizes bare domains and trailing slashes', () => {
    expect(normalizeSiteUrl('chess.shebafi.xyz/')).toBe('https://chess.shebafi.xyz');
    expect(normalizeSiteUrl('https://chess.shebafi.xyz///')).toBe('https://chess.shebafi.xyz');
    expect(normalizeSiteUrl('localhost:3000/')).toBe('http://localhost:3000');
    expect(normalizeSiteUrl('')).toBeNull();
  });

  it('uses normalized NEXT_PUBLIC_SITE_URL for canonical production URL', () => {
    process.env.NEXT_PUBLIC_SITE_URL = 'chess.shebafi.xyz';
    expect(getCanonicalSiteUrl()).toBe('https://chess.shebafi.xyz');
  });

  it('sanitizes open redirect paths in getAuthCallbackUrl', () => {
    process.env.NEXT_PUBLIC_SITE_URL = 'https://chess.shebafi.xyz';
    expect(getAuthCallbackUrl('/t/new')).toBe(
      'https://chess.shebafi.xyz/auth/callback?next=%2Ft%2Fnew'
    );
    expect(getAuthCallbackUrl('//evil.com')).toBe(
      'https://chess.shebafi.xyz/auth/callback?next=%2Fdashboard'
    );
  });
});

describe('GET /auth/callback', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('exchanges OAuth/PKCE code, sets session cookie, and sanitizes next', async () => {
    const { GET } = await import('@/app/auth/callback/route');
    mockExchangeCodeForSession.mockResolvedValueOnce({ error: null });

    const req = new NextRequest('http://localhost:3000/auth/callback?code=abc123&next=//evil.com');
    const res = await GET(req);

    expect(mockExchangeCodeForSession).toHaveBeenCalledWith('abc123');
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('http://localhost:3000/dashboard');
    expect(res.cookies.get('sb-auth-token')?.value).toBe('test-token');
  });

  it('verifies magic link token_hash and sets session cookie', async () => {
    const { GET } = await import('@/app/auth/callback/route');
    mockVerifyOtp.mockResolvedValueOnce({ error: null });

    const req = new NextRequest(
      'http://localhost:3000/auth/callback?token_hash=hash_xyz&type=email&next=%2Ft%2Fnew'
    );
    const res = await GET(req);

    expect(mockVerifyOtp).toHaveBeenCalledWith({ type: 'email', token_hash: 'hash_xyz' });
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('http://localhost:3000/t/new');
    expect(res.cookies.get('sb-auth-token')?.value).toBe('otp-token');
  });

  it('redirects to the active Cloudflare or custom domain even if NEXT_PUBLIC_SITE_URL is stale', async () => {
    const originalEnv = process.env.NODE_ENV;
    const originalSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;
    vi.stubEnv('NODE_ENV', 'production');
    process.env.NEXT_PUBLIC_SITE_URL = 'https://old-hardcoded.example.com';

    try {
      const { GET } = await import('@/app/auth/callback/route');
      mockExchangeCodeForSession.mockResolvedValueOnce({ error: null });

      const req = new NextRequest(
        'https://chessflow.my-account.workers.dev/auth/callback?code=cf123&next=/dashboard'
      );
      const res = await GET(req);

      expect(res.status).toBe(307);
      expect(res.headers.get('location')).toBe(
        'https://chessflow.my-account.workers.dev/dashboard'
      );
    } finally {
      vi.unstubAllEnvs();
      if (originalEnv !== undefined) (process.env as Record<string, string | undefined>).NODE_ENV = originalEnv;
      if (originalSiteUrl === undefined) {
        delete process.env.NEXT_PUBLIC_SITE_URL;
      } else {
        process.env.NEXT_PUBLIC_SITE_URL = originalSiteUrl;
      }
    }
  });

  it('forwards provider error details to /login', async () => {
    const { GET } = await import('@/app/auth/callback/route');

    const req = new NextRequest(
      'http://localhost:3000/auth/callback?error=access_denied&error_description=User+cancelled'
    );
    const res = await GET(req);

    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe(
      'http://localhost:3000/login?error=access_denied&error_description=User+cancelled'
    );
  });
});

describe('dev auth bypass', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('is enabled only in development when DEV_BYPASS_AUTH is true', async () => {
    const { isDevAuthBypassEnabled, getDevBypassUser } = await import('@/lib/supabase/dev-bypass');

    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('DEV_BYPASS_AUTH', 'true');
    expect(isDevAuthBypassEnabled()).toBe(true);
    expect(getDevBypassUser().email).toBe('kferdoush617@gmail.com');

    vi.stubEnv('NODE_ENV', 'production');
    expect(isDevAuthBypassEnabled()).toBe(false);
  });
});
