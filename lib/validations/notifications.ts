import { z } from 'zod';

const decodeBase64UrlBytes = (value: string): Uint8Array | null => {
  if (!/^[A-Za-z0-9_-]+={0,2}$/.test(value)) {
    return null;
  }
  try {
    const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
    const padding = (4 - (normalized.length % 4)) % 4;
    const binary = atob(normalized + '='.repeat(padding));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
};

const isValidP256dhKey = (value: string): boolean => {
  const bytes = decodeBase64UrlBytes(value);
  return bytes !== null && bytes.byteLength === 65 && bytes[0] === 0x04;
};

const isValidAuthSecret = (value: string): boolean => {
  const bytes = decodeBase64UrlBytes(value);
  return bytes !== null && bytes.byteLength === 16;
};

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

export const sendNoticeSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(2, 'Title must be at least 2 characters')
      .max(120, 'Title must be at most 120 characters'),
    body: z
      .string()
      .trim()
      .min(2, 'Message must be at least 2 characters')
      .max(10000, 'Message must be at most 10000 characters'),
    recipientMode: z.enum(['all', 'selected']).default('all'),
    playerIds: z.array(z.string().uuid('Invalid participant id')).max(1000).default([]),
    emailRule: z.enum(['off', 'fallback', 'all']).default('fallback'),
    extraEmails: z
      .array(z.string().trim().email('Invalid email address'))
      .max(50, 'At most 50 additional email addresses')
      .default([]),
  })
  .superRefine((val, ctx) => {
    if (val.recipientMode === 'selected' && val.playerIds.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['playerIds'],
        message: 'Select at least one participant',
      });
    }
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
      .max(512, 'p256dh key must be at most 512 characters')
      .refine(
        isValidP256dhKey,
        'p256dh key must be a 65-byte uncompressed P-256 public key'
      ),
    auth: z
      .string()
      .trim()
      .min(1, 'auth key is required')
      .max(512, 'auth key must be at most 512 characters')
      .refine(isValidAuthSecret, 'auth key must be a 16-byte secret'),
  }),
});

export type SendNoticeInput = z.input<typeof sendNoticeSchema>;
export type PushSubscriptionInput = z.infer<typeof pushSubscriptionSchema>;

export const participantEmailSchema = z.object({
  subject: z
    .string()
    .trim()
    .min(2, 'Subject must be at least 2 characters')
    .max(120, 'Subject must be at most 120 characters'),
  body: z
    .string()
    .trim()
    .min(2, 'Message must be at least 2 characters')
    .max(10000, 'Message must be at most 10000 characters'),
  playerIds: z.array(z.string().uuid('Invalid participant id')).max(1000).default([]),
  extraEmails: z
    .array(z.string().trim().email('Invalid email address'))
    .max(50, 'At most 50 additional email addresses')
    .default([]),
  replyTo: z
    .string()
    .trim()
    .email('Reply-to must be a valid email address')
    .optional()
    .or(z.literal('').transform(() => undefined)),
});

export type ParticipantEmailInput = z.input<typeof participantEmailSchema>;

export const testEmailSchema = z.string().trim().email('Enter a valid email address');
