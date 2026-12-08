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
    it('accepts a valid Web Push subscription payload', () => {
      const result = pushSubscriptionSchema.safeParse({
        token: 'portal_token_abc123',
        endpoint: 'https://fcm.googleapis.com/fcm/send/sample-endpoint-id',
        keys: {
          p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
          auth: 'tBHItJI5svbpez7KI4CCXg',
        },
      });

      expect(result.success).toBe(true);
    });

    it('rejects an empty portal token', () => {
      const result = pushSubscriptionSchema.safeParse({
        token: '   ',
        endpoint: 'https://fcm.googleapis.com/fcm/send/sample-endpoint-id',
        keys: {
          p256dh: 'valid-p256dh-key',
          auth: 'valid-auth-key',
        },
      });
      expect(result.success).toBe(false);
    });

    it('rejects invalid endpoint URLs', () => {
      const notAUrl = pushSubscriptionSchema.safeParse({
        token: 'portal_token_abc123',
        endpoint: 'not-a-valid-url',
        keys: {
          p256dh: 'valid-p256dh-key',
          auth: 'valid-auth-key',
        },
      });
      expect(notAUrl.success).toBe(false);

      const nonHttpUrl = pushSubscriptionSchema.safeParse({
        token: 'portal_token_abc123',
        endpoint: 'ftp://push.example.com/sub/123',
        keys: {
          p256dh: 'valid-p256dh-key',
          auth: 'valid-auth-key',
        },
      });
      expect(nonHttpUrl.success).toBe(false);
    });

    it('rejects missing or empty push keys', () => {
      const missingP256dh = pushSubscriptionSchema.safeParse({
        token: 'portal_token_abc123',
        endpoint: 'https://web.push.apple.com/QBSomeEndpoint',
        keys: {
          p256dh: '',
          auth: 'valid-auth-key',
        },
      });
      expect(missingP256dh.success).toBe(false);

      const missingAuth = pushSubscriptionSchema.safeParse({
        token: 'portal_token_abc123',
        endpoint: 'https://web.push.apple.com/QBSomeEndpoint',
        keys: {
          p256dh: 'valid-p256dh-key',
          auth: '',
        },
      });
      expect(missingAuth.success).toBe(false);
    });
  });
});
