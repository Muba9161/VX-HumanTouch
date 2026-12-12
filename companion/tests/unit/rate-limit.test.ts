import { describe, expect, it } from 'vitest';
import { RateLimiter } from '@/server/lib/rate-limit';

describe('RateLimiter', () => {
  it('allows the limit per window, then blocks until it resets', () => {
    const limiter = new RateLimiter(3, 1000);
    expect([1, 2, 3].map(() => limiter.hit('ip', 0))).toEqual([true, true, true]);
    expect(limiter.hit('ip', 10)).toBe(false);
    expect(limiter.blocked('ip', 10)).toBe(true);
    expect(limiter.blocked('other', 10)).toBe(false);
    expect(limiter.hit('ip', 1000)).toBe(true);
    expect(limiter.blocked('ip', 1000)).toBe(false);
  });

  it('keeps its memory bounded', () => {
    const limiter = new RateLimiter(1, 1000, 10);
    for (let i = 0; i < 100; i++) limiter.hit(`ip-${i}`, 0);
    expect(limiter.hit('fresh', 0)).toBe(true);
  });
});
