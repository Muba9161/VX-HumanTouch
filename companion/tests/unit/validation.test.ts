import { describe, expect, it } from 'vitest';
import { ValidationError } from '@/server/lib/http';
import {
  parseOrThrow,
  repoPathSchema,
  repoSchema,
  shaSchema,
  slugSchema,
  str,
} from '@/server/lib/validation';

describe('slugs', () => {
  it.each(['crm-app', 'a', 'billing-api-2', 'x1'])('accepts %s', (s) =>
    expect(slugSchema.safeParse(s).success).toBe(true),
  );
  it.each(['CRM', '-crm', 'crm-', 'crm_app', 'crm app', '', 'a'.repeat(51)])('rejects %j', (s) =>
    expect(slugSchema.safeParse(s).success).toBe(false),
  );
});

describe('repository paths', () => {
  it.each(['projects/crm-app/SOPs/Onboarding.md', 'divisions/legal/NDA v2.docx'])(
    'accepts %s',
    (p) => expect(repoPathSchema.safeParse(p).success).toBe(true),
  );
  it.each(['/etc/passwd', 'projects/../_system/x', '..', 'a/\u0000b', ''])('rejects %j', (p) =>
    expect(repoPathSchema.safeParse(p).success).toBe(false),
  );
});

describe('other patterns', () => {
  it('checks repos and versions', () => {
    expect(repoSchema.safeParse('VorldX/vorldx-knowledge-hub').success).toBe(true);
    expect(repoSchema.safeParse('VorldX').success).toBe(false);
    expect(shaSchema.safeParse('3f9c2ab').success).toBe(true);
    expect(shaSchema.safeParse('3F9C2AB').success).toBe(false);
    expect(shaSchema.safeParse('main').success).toBe(false);
  });

  it('parseOrThrow reports the first field', () => {
    try {
      parseOrThrow(slugSchema, 'Bad Slug');
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(ValidationError);
      expect((err as ValidationError).status).toBe(400);
    }
  });

  it('str() reads form and JSON values', () => {
    expect(str('a')).toBe('a');
    expect(str(5)).toBe('5');
    expect(str(undefined)).toBe('');
    expect(str({})).toBe('');
  });
});
