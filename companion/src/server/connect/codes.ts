import { and, count, eq, gt, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { connectCodes, projects } from '@/db/schema';
import { audit } from '@/server/audit';
import type { Caller } from '@/server/auth/identity';
import { getServerEnv } from '@/server/config/env';
import { listDivisions } from '@/server/forgejo/hub';
import { runHelper } from '@/server/host/helper';
import { newConnectCode, normalizeConnectCode, sha256Hex } from '@/server/lib/crypto';
import { ForbiddenError, NotFoundError, RateLimitError, ValidationError } from '@/server/lib/http';
import { hostSchema, parseOrThrow, slugSchema, str, usernameSchema } from '@/server/lib/validation';

/**
 * One-time connect codes (canvas: Connect a project, step 2). A code carries
 * who it is for, the project, its division and where it lives. It works once,
 * for 15 minutes; redeeming it mints the person's CLI token (and the project's
 * sync token) through the host helper and returns the personal script.
 */

export const CODE_TTL_MS = 15 * 60_000;
const CODES_PER_HOUR = 10;
/** A redeemed code lets its owner register the project for this long. */
export const REGISTER_WINDOW_MS = 24 * 60 * 60_000;

const createSchema = z.object({
  for_user: z.union([usernameSchema, z.literal('')]).optional(),
  project: slugSchema,
  division: z.union([slugSchema, z.literal('')]).optional(),
  host: z.union([hostSchema, z.literal('')]).optional(),
});

export interface NewCode {
  code: string;
  command: string;
  ai_prompt: string;
  expires_at: string;
  for_user: string;
  project: string;
}

export function connectCommand(code: string): string {
  return `curl -fsSL ${getServerEnv().VX_PUBLIC_URL.replace(/\/$/, '')}/c/${code} | bash`;
}

export async function createConnectCode(
  caller: Caller,
  body: Record<string, unknown>,
): Promise<NewCode> {
  const input = parseOrThrow(createSchema, {
    for_user: str(body.for_user),
    project: str(body.project).toLowerCase(),
    division: str(body.division),
    host: str(body.host),
  });
  const forUser = input.for_user || caller.login;
  if (forUser.toLowerCase() !== caller.login.toLowerCase() && !caller.isExec) {
    throw new ForbiddenError(
      'You can make a code for yourself. Executive-Admins can make one for someone else.',
    );
  }
  if (caller.isBot) throw new ForbiddenError('The sync bot cannot make connect codes.');

  const division = input.division ?? '';
  if (division) {
    const divisions = await listDivisions(caller.auth);
    if (!divisions.includes(division))
      throw new ValidationError(`There is no division '${division}' in the hub.`, {
        division: 'Unknown division.',
      });
  }

  const db = getDb();
  const [{ recent }] = await db
    .select({ recent: count() })
    .from(connectCodes)
    .where(
      and(
        eq(connectCodes.createdBy, caller.login),
        gt(connectCodes.createdAt, new Date(Date.now() - 60 * 60_000)),
      ),
    );
  if (recent >= CODES_PER_HOUR)
    throw new RateLimitError(
      'That is a lot of codes in one hour. Use the newest one, or wait a while.',
    );

  // A project another person connected stays theirs unless an admin reissues it.
  const [existing] = await db
    .select()
    .from(projects)
    .where(eq(projects.slug, input.project))
    .limit(1);
  if (
    existing &&
    existing.status !== 'disconnected' &&
    existing.connectedBy !== forUser &&
    !caller.isExec
  ) {
    throw new ForbiddenError(
      `${input.project} is already connected by ${existing.connectedBy}. Ask them, or an admin, to reconnect it.`,
    );
  }

  const code = newConnectCode();
  const expiresAt = new Date(Date.now() + CODE_TTL_MS);
  await db.insert(connectCodes).values({
    codeHash: sha256Hex(code),
    forUser,
    createdBy: caller.login,
    projectSlug: input.project,
    division,
    host: input.host || 'github',
    expiresAt,
  });
  // Older unused codes for the same person and project stop working.
  await db
    .update(connectCodes)
    .set({ status: 'expired' })
    .where(
      and(
        eq(connectCodes.forUser, forUser),
        eq(connectCodes.projectSlug, input.project),
        eq(connectCodes.status, 'pending'),
        sql`${connectCodes.codeHash} <> ${sha256Hex(code)}`,
      ),
    );
  if (forUser !== caller.login)
    await audit(caller.login, 'connect-code', input.project, { for_user: forUser });

  return {
    code,
    command: connectCommand(code),
    ai_prompt: `connect this project to VorldX with code ${code}`,
    expires_at: expiresAt.toISOString(),
    for_user: forUser,
    project: input.project,
  };
}

export type RedeemResult =
  | {
      ok: true;
      forUser: string;
      project: string;
      division: string;
      host: string;
      userToken: string;
      projectToken: string;
    }
  | { ok: false; reason: string };

/** Use a code (once). Mints the tokens the script needs. */
export async function redeemConnectCode(raw: string, ip: string | null): Promise<RedeemResult> {
  const code = normalizeConnectCode(raw);
  if (!code) return { ok: false, reason: 'That is not a code like K7Q2-M9XP.' };
  const db = getDb();
  const [row] = await db
    .update(connectCodes)
    .set({ status: 'redeemed', redeemedAt: new Date(), redeemedIp: ip })
    .where(
      and(
        eq(connectCodes.codeHash, sha256Hex(code)),
        eq(connectCodes.status, 'pending'),
        gt(connectCodes.expiresAt, new Date()),
      ),
    )
    .returning();
  if (!row) {
    return {
      ok: false,
      reason: 'This code was already used or has expired (codes work once, for 15 minutes).',
    };
  }

  try {
    const user = await runHelper({
      cmd: 'mint-token',
      args: ['user', row.forUser, row.projectSlug],
      actor: row.forUser,
    });
    // A folder has no repository secret, so no project token is made for it.
    const project =
      row.host === 'folder'
        ? null
        : await runHelper({
            cmd: 'mint-token',
            args: ['project', row.projectSlug],
            actor: row.forUser,
          });
    await audit(row.forUser, 'connect-code-redeemed', row.projectSlug, { ip, host: row.host });
    return {
      ok: true,
      forUser: row.forUser,
      project: row.projectSlug,
      division: row.division,
      host: row.host,
      userToken: user.stdout.trim(),
      projectToken: project?.stdout.trim() ?? '',
    };
  } catch (err) {
    // Nothing was handed out: the code may be used again while it is valid.
    await db
      .update(connectCodes)
      .set({ status: 'pending', redeemedAt: null, redeemedIp: null })
      .where(eq(connectCodes.id, row.id));
    console.error('[connect] could not mint tokens:', err instanceof Error ? err.message : err);
    return {
      ok: false,
      reason:
        'The hub could not prepare your sign-in just now. Run the same command again in a minute.',
    };
  }
}

/** True when the caller redeemed a code for this project recently (they may register it). */
export async function mayRegister(caller: Caller, project: string): Promise<boolean> {
  if (caller.isExec) return true;
  const [row] = await getDb()
    .select({ id: connectCodes.id })
    .from(connectCodes)
    .where(
      and(
        eq(connectCodes.forUser, caller.login),
        eq(connectCodes.projectSlug, project),
        inArray(connectCodes.status, ['redeemed', 'connected']),
        gt(connectCodes.redeemedAt, new Date(Date.now() - REGISTER_WINDOW_MS)),
      ),
    )
    .limit(1);
  return Boolean(row);
}

export async function markConnected(forUser: string, project: string): Promise<void> {
  await getDb()
    .update(connectCodes)
    .set({ status: 'connected', connectedAt: new Date() })
    .where(
      and(
        eq(connectCodes.forUser, forUser),
        eq(connectCodes.projectSlug, project),
        eq(connectCodes.status, 'redeemed'),
      ),
    );
}

export interface CodeStatus {
  status: 'pending' | 'redeemed' | 'connected' | 'expired';
  project: string;
  host: string;
  expires_at: string;
  connected_at: string | null;
  secret: string | null;
  scheduler: string | null;
  pr_number: number | null;
  pr_url: string | null;
}

/** What the Connect page polls: has the code been used, and has the project registered? */
export async function connectCodeStatus(caller: Caller, raw: string): Promise<CodeStatus> {
  const code = normalizeConnectCode(raw);
  if (!code) throw new NotFoundError('No such code.');
  const db = getDb();
  const [row] = await db
    .select()
    .from(connectCodes)
    .where(eq(connectCodes.codeHash, sha256Hex(code)))
    .limit(1);
  if (!row || (row.createdBy !== caller.login && row.forUser !== caller.login && !caller.isExec)) {
    throw new NotFoundError('No such code.');
  }
  let status = row.status;
  if (status === 'pending' && row.expiresAt.getTime() < Date.now()) status = 'expired';
  const [project] =
    status === 'connected'
      ? await db.select().from(projects).where(eq(projects.slug, row.projectSlug)).limit(1)
      : [];
  return {
    status,
    project: row.projectSlug,
    host: project?.host ?? row.host,
    expires_at: row.expiresAt.toISOString(),
    connected_at: row.connectedAt?.toISOString() ?? null,
    secret: project?.secretSetup ?? null,
    scheduler: project?.scheduler ?? null,
    pr_number: project?.registrationPrNumber ?? null,
    pr_url: project?.registrationPrUrl ?? null,
  };
}
