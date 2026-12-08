import { z } from 'zod';

const isAllowedPushEndpoint = (value: string): boolean => {
  try {
    const parsed = new URL(value);
    if (parsed.protocol === 'https:') {
      return true;
    }
    return (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    );
  } catch {
    return false;
  }
};

export const sendNoticeSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, 'Title must be at least 2 characters')
    .max(120, 'Title must be at most 120 characters'),
  body: z
    .string()
    .trim()
    .min(2, 'Message must be at least 2 characters')
    .max(2000, 'Message must be at most 2000 characters'),
});

export const pushSubscriptionSchema = z.object({
  token: z
    .string()
    .trim()
    .min(1, 'Portal token is required')
    .max(256, 'Portal token must be at most 256 characters'),
  endpoint: z
    .string()
    .trim()
    .max(2048, 'Push endpoint URL must be at most 2048 characters')
    .url('Invalid push endpoint URL')
    .refine(
      isAllowedPushEndpoint,
      'Push endpoint must use https:// (or http://localhost / http://127.0.0.1)'
    ),
  keys: z.object({
    p256dh: z
      .string()
      .trim()
      .min(1, 'p256dh key is required')
      .max(512, 'p256dh key must be at most 512 characters'),
    auth: z
      .string()
      .trim()
      .min(1, 'auth key is required')
      .max(512, 'auth key must be at most 512 characters'),
  }),
});

export type SendNoticeInput = z.infer<typeof sendNoticeSchema>;
export type PushSubscriptionInput = z.infer<typeof pushSubscriptionSchema>;
