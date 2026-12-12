import { z } from 'zod';
import { ValidationError, type FieldErrors } from './http';

/** The same patterns the shell tools use (scripts/lib/api.sh). */
export const slugSchema = z
  .string()
  .trim()
  .regex(
    /^(?:[a-z0-9][a-z0-9-]{0,48}[a-z0-9]|[a-z0-9])$/,
    'Use lowercase letters, digits and hyphens, e.g. crm-app.',
  );
export const usernameSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,38}$/, 'Not a valid username.');
export const repoSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/, 'Give the repository as owner/name.');
export const shaSchema = z
  .string()
  .trim()
  .regex(/^[0-9a-f]{7,64}$/, 'Not a version id.');
export const hostSchema = z.enum(['github', 'forgejo', 'folder']);

/** A path inside a repository: no leading slash, no "..", no control characters. */
export const repoPathSchema = z
  .string()
  .trim()
  .min(1)
  .max(500)
  .refine(
    (p) => !p.startsWith('/') && !p.split('/').includes('..') && !/[\u0000-\u001f]/.test(p),
    'Not a valid file path.',
  );

export const reasonSchema = z.string().trim().max(500);

export function parseOrThrow<T extends z.ZodTypeAny>(schema: T, input: unknown): z.infer<T> {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  const fieldErrors: FieldErrors = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path.join('.') || '_';
    fieldErrors[key] ??= issue.message;
  }
  const first = Object.entries(fieldErrors)[0];
  throw new ValidationError(
    first ? `${first[0] === '_' ? '' : `${first[0]}: `}${first[1]}` : 'Invalid input.',
    fieldErrors,
  );
}

/** A string value from a form or JSON body ("" when absent). */
export function str(value: unknown): string {
  return typeof value === 'string' ? value : typeof value === 'number' ? String(value) : '';
}
