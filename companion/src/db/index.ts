import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { getServerEnv } from '@/server/config/env';
import * as schema from './schema';

type GlobalWithDb = typeof globalThis & { __vxPgPool?: Pool };

function getPool(): Pool {
  const g = globalThis as GlobalWithDb;
  if (!g.__vxPgPool) {
    g.__vxPgPool = new Pool({
      connectionString: getServerEnv().DATABASE_URL,
      max: 8,
      idleTimeoutMillis: 30_000,
    });
  }
  return g.__vxPgPool;
}

export function getDb() {
  return drizzle(getPool(), { schema });
}

export type Database = ReturnType<typeof getDb>;

export async function closeDbPool(): Promise<void> {
  const g = globalThis as GlobalWithDb;
  if (g.__vxPgPool) {
    await g.__vxPgPool.end();
    g.__vxPgPool = undefined;
  }
}
