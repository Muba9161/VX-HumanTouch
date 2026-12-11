import { describe, expect, it } from 'vitest';
import {
  deriveKey,
  hmacSha256Hex,
  newConnectCode,
  normalizeConnectCode,
  safeEqualHex,
  seal,
  sha256Hex,
  unseal,
} from '@/server/lib/crypto';

describe('seal / unseal', () => {
  const key = deriveKey('a-long-session-secret-for-tests-only-0123', 'session-tokens');

  it('round-trips a value', () => {
    const sealed = seal(key, 'forgejo-access-token');
    expect(sealed).not.toContain('forgejo-access-token');
    expect(unseal(key, sealed)).toBe('forgejo-access-token');
  });

  it('uses a fresh IV each time', () => {
    expect(seal(key, 'same')).not.toBe(seal(key, 'same'));
  });

  it('refuses tampered data and other keys', () => {
    const sealed = seal(key, 'secret');
    const raw = Buffer.from(sealed, 'base64url');
    raw[raw.length - 1] ^= 1;
    expect(unseal(key, raw.toString('base64url'))).toBeNull();
    expect(
      unseal(deriveKey('a-long-session-secret-for-tests-only-0123', 'oauth-state'), sealed),
    ).toBeNull();
    expect(unseal(key, 'short')).toBeNull();
  });
});

describe('connect codes', () => {
  it('makes XXXX-XXXX codes from unambiguous characters', () => {
    for (let i = 0; i < 200; i++) {
      const code = newConnectCode();
      expect(code).toMatch(/^[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/);
      expect(code).not.toMatch(/[01ILO]/);
    }
  });

  it('normalises what people type', () => {
    expect(normalizeConnectCode('k7q2m9xp')).toBe('K7Q2-M9XP');
    expect(normalizeConnectCode(' K7Q2-M9XP ')).toBe('K7Q2-M9XP');
    expect(normalizeConnectCode('k7q2 m9xp')).toBe('K7Q2-M9XP');
    expect(normalizeConnectCode('K7Q2-M9X')).toBeNull();
    expect(normalizeConnectCode('K7Q2-M9XP;rm')).toBeNull();
    expect(normalizeConnectCode('../../etc')).toBeNull();
  });
});

describe('hashes', () => {
  it('compares hex in constant time and rejects junk', () => {
    const mac = hmacSha256Hex('secret', 'body');
    expect(safeEqualHex(mac, hmacSha256Hex('secret', 'body'))).toBe(true);
    expect(safeEqualHex(mac, hmacSha256Hex('secret', 'other'))).toBe(false);
    expect(safeEqualHex(mac, mac.slice(0, 10))).toBe(false);
    expect(safeEqualHex('zz', 'zz')).toBe(false);
  });

  it('sha256 is stable', () => {
    expect(sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });
});
