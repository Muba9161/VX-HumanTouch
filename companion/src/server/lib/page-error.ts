import { AppError } from './http';
import { asAppError } from '@/server/forgejo/client';

/** For pages: the message to show for an expected failure (bad link, no access); anything else is rethrown. */
export function pageErrorMessage(err: unknown): string {
  const mapped = asAppError(err);
  if (mapped instanceof AppError) return mapped.message;
  throw err;
}
