import { sql } from 'drizzle-orm';
import { getDb } from '@/db';
import { json } from '@/server/lib/http';

export const dynamic = 'force-dynamic';

/** For deploy scripts and monitoring: the service is up and can reach its database. */
export async function GET() {
  try {
    await getDb().execute(sql`select 1`);
    return json({ ok: true, service: 'vorldx-companion', time: new Date().toISOString() });
  } catch (err) {
    console.error('[health] database check failed:', err instanceof Error ? err.message : err);
    return json({ ok: false, service: 'vorldx-companion', error: 'database unavailable' }, 503);
  }
}
