import { describe, expect, it } from 'vitest';
import nextConfig from '@/next.config';

describe('next.config', () => {
  it('allows server action bodies large enough for 5 MB notice images', () => {
    const limit = (nextConfig.experimental as any)?.serverActions?.bodySizeLimit;
    expect(limit).toBe('6mb');
  });
});
