import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockRpc = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    rpc: mockRpc,
  })),
}));

import { DELETE, POST } from '@/app/api/push/subscribe/route';

function makeRequest(method: 'POST' | 'DELETE', body: unknown, headers?: HeadersInit) {
  return new NextRequest('https://openchess.app/api/push/subscribe', {
    method,
    headers: {
      'content-type': 'application/json',
      ...headers,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

const VALID_P256DH =
  'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM';
const VALID_AUTH = 'tBHItJI5svbpez7KI4CCXg';

describe('POST /api/push/subscribe', () => {
  beforeEach(() => {
    mockRpc.mockReset();
  });

  it('upserts push subscription via SECURITY DEFINER RPC and returns 200', async () => {
    mockRpc.mockResolvedValue({ error: null });

    const response = await POST(
      makeRequest(
        'POST',
        {
          token: '  tok_player_123  ',
          endpoint: 'https://fcm.googleapis.com/fcm/send/sub-1',
          keys: {
            p256dh: VALID_P256DH,
            auth: VALID_AUTH,
          },
        },
        { 'user-agent': 'Mozilla/5.0 TestBrowser' }
      )
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true });
    expect(mockRpc).toHaveBeenCalledWith('upsert_push_subscription', {
      p_portal_token: 'tok_player_123',
      p_endpoint: 'https://fcm.googleapis.com/fcm/send/sub-1',
      p_p256dh: VALID_P256DH,
      p_auth: VALID_AUTH,
      p_user_agent: 'Mozilla/5.0 TestBrowser',
    });
  });

  it('returns 400 on malformed JSON', async () => {
    const response = await POST(makeRequest('POST', '{not-json'));
    expect(response.status).toBe(400);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('returns 400 on invalid subscription payload', async () => {
    const response = await POST(
      makeRequest('POST', {
        token: 'tok_player_123',
        endpoint: 'http://evil.example.com/push',
        keys: { p256dh: 'k', auth: 'a' },
      })
    );
    expect(response.status).toBe(400);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('returns 404 when RPC reports unknown or invalid portal token', async () => {
    mockRpc.mockResolvedValue({ error: { message: 'Portal token not found' } });

    const response = await POST(
      makeRequest('POST', {
        token: 'unknown_token',
        endpoint: 'https://fcm.googleapis.com/fcm/send/sub-1',
        keys: { p256dh: VALID_P256DH, auth: VALID_AUTH },
      })
    );

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'Invalid portal token' });
  });

  it('returns 500 on unexpected RPC failure', async () => {
    mockRpc.mockResolvedValue({ error: { message: 'connection refused' } });

    const response = await POST(
      makeRequest('POST', {
        token: 'tok_player_123',
        endpoint: 'https://fcm.googleapis.com/fcm/send/sub-1',
        keys: { p256dh: VALID_P256DH, auth: VALID_AUTH },
      })
    );

    expect(response.status).toBe(500);
  });
});

describe('DELETE /api/push/subscribe', () => {
  beforeEach(() => {
    mockRpc.mockReset();
  });

  it('deletes push subscription via SECURITY DEFINER RPC and returns 200', async () => {
    mockRpc.mockResolvedValue({ error: null });

    const response = await DELETE(
      makeRequest('DELETE', {
        token: 'tok_player_123',
        endpoint: 'https://fcm.googleapis.com/fcm/send/sub-1',
      })
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true });
    expect(mockRpc).toHaveBeenCalledWith('delete_push_subscription', {
      p_portal_token: 'tok_player_123',
      p_endpoint: 'https://fcm.googleapis.com/fcm/send/sub-1',
    });
  });

  it('returns 400 when endpoint or token is invalid', async () => {
    const response = await DELETE(
      makeRequest('DELETE', {
        token: '',
        endpoint: 'https://fcm.googleapis.com/fcm/send/sub-1',
      })
    );
    expect(response.status).toBe(400);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('returns 404 when RPC reports missing portal token', async () => {
    mockRpc.mockResolvedValue({ error: { message: 'Invalid portal token' } });

    const response = await DELETE(
      makeRequest('DELETE', {
        token: 'missing_tok',
        endpoint: 'https://fcm.googleapis.com/fcm/send/sub-1',
      })
    );
    expect(response.status).toBe(404);
  });
});

describe('PWA manifest and service worker', () => {
  it('provides a valid public/manifest.webmanifest with required metadata', () => {
    const manifestPath = path.join(process.cwd(), 'public', 'manifest.webmanifest');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

    expect(manifest.name).toBe('Bengal Swiss');
    expect(manifest.short_name).toBe('Bengal Swiss');
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('/');
    expect(manifest.background_color).toBe('#09090b');
    expect(manifest.theme_color).toBe('#09090b');
  });

  it('handles push events and restricts notificationclick URLs to same-origin paths', async () => {
    const swPath = path.join(process.cwd(), 'public', 'sw.js');
    const swCode = fs.readFileSync(swPath, 'utf8');

    const listeners = new Map<string, (event: any) => void>();
    const showNotification = vi.fn(async () => undefined);
    const openWindow = vi.fn(async () => null);
    const matchAll = vi.fn(async () => []);

    const sandbox: Record<string, unknown> = {
      URL,
      self: {
        location: { origin: 'https://openchess.app' },
        skipWaiting: vi.fn(),
        clients: {
          claim: vi.fn(async () => undefined),
          matchAll,
          openWindow,
        },
        registration: {
          showNotification,
        },
        addEventListener: (type: string, handler: (event: any) => void) => {
          listeners.set(type, handler);
        },
      },
    };

    vm.runInNewContext(swCode, sandbox);

    const pushHandler = listeners.get('push');
    const clickHandler = listeners.get('notificationclick');
    expect(pushHandler).toBeTypeOf('function');
    expect(clickHandler).toBeTypeOf('function');

    const pushPromises: Promise<unknown>[] = [];
    pushHandler!({
      data: {
        json: () => ({
          title: 'Round 2 Pairing',
          body: 'Board 1 · White vs Alice',
          url: '/t/open/my/tok_1',
          tag: 'round-2',
        }),
      },
      waitUntil: (p: Promise<unknown>) => pushPromises.push(p),
    });
    await Promise.all(pushPromises);

    expect(showNotification).toHaveBeenCalledWith('Round 2 Pairing', {
      body: 'Board 1 · White vs Alice',
      tag: 'round-2',
      data: { url: '/t/open/my/tok_1' },
    });

    // External URL should be sanitized to '/'
    const externalPromises: Promise<unknown>[] = [];
    clickHandler!({
      notification: {
        data: { url: 'https://evil.example.com/phish' },
        close: vi.fn(),
      },
      waitUntil: (p: Promise<unknown>) => externalPromises.push(p),
    });
    await Promise.all(externalPromises);
    expect(openWindow).toHaveBeenLastCalledWith('https://openchess.app/');

    // Protocol-relative URL should also be sanitized to '/'
    const protoRelPromises: Promise<unknown>[] = [];
    clickHandler!({
      notification: {
        data: { url: '//evil.example.com/phish' },
        close: vi.fn(),
      },
      waitUntil: (p: Promise<unknown>) => protoRelPromises.push(p),
    });
    await Promise.all(protoRelPromises);
    expect(openWindow).toHaveBeenLastCalledWith('https://openchess.app/');

    // Valid relative path opens same-origin target
    const validPromises: Promise<unknown>[] = [];
    clickHandler!({
      notification: {
        data: { url: '/t/open/my/tok_1' },
        close: vi.fn(),
      },
      waitUntil: (p: Promise<unknown>) => validPromises.push(p),
    });
    await Promise.all(validPromises);
    expect(openWindow).toHaveBeenLastCalledWith(
      'https://openchess.app/t/open/my/tok_1'
    );
  });
});
