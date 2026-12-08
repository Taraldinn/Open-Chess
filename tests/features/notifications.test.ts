import { describe, expect, it } from 'vitest';
import {
  pushSubscriptionSchema,
  sendNoticeSchema,
} from '@/lib/validations/notifications';

describe('Notification validation schemas', () => {
  describe('sendNoticeSchema', () => {
    it('accepts a valid notice and trims surrounding whitespace', () => {
      const result = sendNoticeSchema.safeParse({
        title: '  Round 3 Starting Soon  ',
        body: '  Please take your seats at boards 1–12 within 5 minutes.  ',
      });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data).toEqual({
          title: 'Round 3 Starting Soon',
          body: 'Please take your seats at boards 1–12 within 5 minutes.',
        });
      }
    });

    it('rejects empty or too-short title', () => {
      expect(
        sendNoticeSchema.safeParse({ title: '', body: 'Valid body text' }).success
      ).toBe(false);
      expect(
        sendNoticeSchema.safeParse({ title: '   ', body: 'Valid body text' }).success
      ).toBe(false);
      expect(
        sendNoticeSchema.safeParse({ title: 'A', body: 'Valid body text' }).success
      ).toBe(false);
    });

    it('rejects title exceeding 120 characters', () => {
      const result = sendNoticeSchema.safeParse({
        title: 'x'.repeat(121),
        body: 'Valid body text',
      });
      expect(result.success).toBe(false);
    });

    it('rejects empty or too-short body', () => {
      expect(
        sendNoticeSchema.safeParse({ title: 'Valid title', body: '' }).success
      ).toBe(false);
      expect(
        sendNoticeSchema.safeParse({ title: 'Valid title', body: '   ' }).success
      ).toBe(false);
      expect(
        sendNoticeSchema.safeParse({ title: 'Valid title', body: 'x' }).success
      ).toBe(false);
    });

    it('rejects body exceeding 2000 characters', () => {
      const result = sendNoticeSchema.safeParse({
        title: 'Valid title',
        body: 'x'.repeat(2001),
      });
      expect(result.success).toBe(false);
    });
  });

  describe('pushSubscriptionSchema', () => {
    it('accepts a valid https Web Push subscription payload and trims fields', () => {
      const result = pushSubscriptionSchema.safeParse({
        token: '  portal_token_abc123  ',
        endpoint: '  https://fcm.googleapis.com/fcm/send/sample-endpoint-id  ',
        keys: {
          p256dh:
            '  BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM  ',
          auth: '  tBHItJI5svbpez7KI4CCXg  ',
        },
      });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data).toEqual({
          token: 'portal_token_abc123',
          endpoint: 'https://fcm.googleapis.com/fcm/send/sample-endpoint-id',
          keys: {
            p256dh:
              'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
            auth: 'tBHItJI5svbpez7KI4CCXg',
          },
        });
      }
    });

    it('accepts http://localhost and http://127.0.0.1 endpoints for local development', () => {
      expect(
        pushSubscriptionSchema.safeParse({
          token: 'portal_token_abc123',
          endpoint: 'http://localhost:3000/push/sub',
          keys: { p256dh: 'valid-p256dh-key', auth: 'valid-auth-key' },
        }).success
      ).toBe(true);

      expect(
        pushSubscriptionSchema.safeParse({
          token: 'portal_token_abc123',
          endpoint: 'http://127.0.0.1:8787/push/sub',
          keys: { p256dh: 'valid-p256dh-key', auth: 'valid-auth-key' },
        }).success
      ).toBe(true);
    });

    it('rejects empty or oversized portal token', () => {
      expect(
        pushSubscriptionSchema.safeParse({
          token: '   ',
          endpoint: 'https://fcm.googleapis.com/fcm/send/sample-endpoint-id',
          keys: {
            p256dh: 'valid-p256dh-key',
            auth: 'valid-auth-key',
          },
        }).success
      ).toBe(false);

      expect(
        pushSubscriptionSchema.safeParse({
          token: 't'.repeat(257),
          endpoint: 'https://fcm.googleapis.com/fcm/send/sample-endpoint-id',
          keys: {
            p256dh: 'valid-p256dh-key',
            auth: 'valid-auth-key',
          },
        }).success
      ).toBe(false);
    });

    it('rejects invalid, non-https, or oversized endpoint URLs', () => {
      for (const endpoint of [
        'not-a-valid-url',
        'ftp://push.example.com/sub/123',
        'http://example.com/push/sub',
        'http://localhost.evil.com/push/sub',
        `https://fcm.googleapis.com/${'a'.repeat(2040)}`,
      ]) {
        const result = pushSubscriptionSchema.safeParse({
          token: 'portal_token_abc123',
          endpoint,
          keys: {
            p256dh: 'valid-p256dh-key',
            auth: 'valid-auth-key',
          },
        });
        expect(result.success).toBe(false);
      }
    });

    it('rejects empty, whitespace-only, or oversized push keys', () => {
      for (const keys of [
        { p256dh: '', auth: 'valid-auth-key' },
        { p256dh: '   ', auth: 'valid-auth-key' },
        { p256dh: 'k'.repeat(513), auth: 'valid-auth-key' },
        { p256dh: 'valid-p256dh-key', auth: '' },
        { p256dh: 'valid-p256dh-key', auth: '   ' },
        { p256dh: 'valid-p256dh-key', auth: 'a'.repeat(513) },
      ]) {
        const result = pushSubscriptionSchema.safeParse({
          token: 'portal_token_abc123',
          endpoint: 'https://web.push.apple.com/QBSomeEndpoint',
          keys,
        });
        expect(result.success).toBe(false);
      }
    });
  });
});
