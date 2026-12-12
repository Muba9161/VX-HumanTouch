import { describe, expect, it } from 'vitest';
import { themeFromForgejo } from '@/server/auth/identity';

describe('theme', () => {
  it('follows the Forgejo appearance setting and is light by default', () => {
    expect(themeFromForgejo('forgejo-dark')).toBe('dark');
    expect(themeFromForgejo('forgejo-auto')).toBe('system');
    expect(themeFromForgejo('forgejo-light')).toBe('light');
    expect(themeFromForgejo('')).toBe('light');
    expect(themeFromForgejo(undefined)).toBe('light');
    expect(themeFromForgejo('some-custom-theme')).toBe('light');
  });
});
