import { getDb } from '@/db';
import { auditEvents } from '@/db/schema';

/** Who did what through the companion. Failures to record never block the action. */
export async function audit(
  actor: string,
  action: string,
  target = '',
  detail: Record<string, unknown> = {},
): Promise<void> {
  try {
    await getDb().insert(auditEvents).values({ actor, action, target, detail });
  } catch (err) {
    console.error(
      '[audit] not recorded:',
      action,
      target,
      err instanceof Error ? err.message : err,
    );
  }
}
