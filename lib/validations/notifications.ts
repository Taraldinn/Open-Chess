import { z } from 'zod';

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
  token: z.string().trim().min(1, 'Portal token is required'),
  endpoint: z
    .string()
    .url('Invalid push endpoint URL')
    .refine(
      (url) => url.startsWith('https://') || url.startsWith('http://'),
      'Push endpoint must use http or https'
    ),
  keys: z.object({
    p256dh: z.string().min(1, 'p256dh key is required'),
    auth: z.string().min(1, 'auth key is required'),
  }),
});

export type SendNoticeInput = z.infer<typeof sendNoticeSchema>;
export type PushSubscriptionInput = z.infer<typeof pushSubscriptionSchema>;
