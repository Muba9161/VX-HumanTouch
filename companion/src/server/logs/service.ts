import { createHash } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { getDb } from '@/db';
import { logReports } from '@/db/schema';
import type { Caller } from '@/server/auth/identity';
import { hubRepoFullName } from '@/server/config/env';
import { botAuth, encodePath, forgejoJson, viaForgejo } from '@/server/forgejo/client';
import { getContent, repoApi, webUrl } from '@/server/forgejo/hub';
import { sha256Hex } from '@/server/lib/crypto';
import { LockedError, ValidationError } from '@/server/lib/http';
import { parseOrThrow, slugSchema, str } from '@/server/lib/validation';
import { getProject } from '@/server/projects/service';
import { recordSyncEvent } from '@/server/sync/service';
import { parseReport } from './report';

/**
 * Daily reports arrive from `vorldx log` (the 19:00 job or CI) and are written
 * straight to main at projects/<slug>/project-development-log/ by the sync bot
 * (branch protection lets that folder through without review). The file in the
 * hub is the record; a row here feeds the Daily logs page and the digest.
 */

const MAX_REPORT_BYTES = 256 * 1024;

export type LogReportRow = typeof logReports.$inferSelect;

/** Git's blob id for these bytes: equal ids mean the hub already has this exact file. */
export function gitBlobSha(bytes: Buffer): string {
  return createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
}

export function reportHubPath(project: string, name: string): string {
  return `projects/${project}/project-development-log/${name}`;
}

export function reportWebUrl(hubPath: string): string {
  return webUrl(`${hubRepoFullName()}/src/branch/main/${encodePath(hubPath)}`);
}

export async function deliverLog(caller: Caller, body: Record<string, unknown>) {
  const project = parseOrThrow(slugSchema, str(body.project));
  const name = str(body.name).trim();
  const ifAbsent = str(body.if_absent) === '1';
  const file = body.file;
  if (!(file instanceof File)) throw new ValidationError('Attach the report as the file field.');
  if (file.size > MAX_REPORT_BYTES)
    throw new ValidationError('That report is too large for a daily log (256 KB at most).');

  const p = await getProject(project);
  if (p.status === 'disconnected')
    throw new LockedError(`${p.slug} was disconnected from the hub.`);
  const bytes = Buffer.from(await file.arrayBuffer());
  const text = bytes.toString('utf8');
  if (text.includes('\u0000')) throw new ValidationError('A report must be a text file.');
  const report = parseReport(name, text, p.slug);
  if (!report) {
    throw new ValidationError(
      'Reports are named YYYY-MM-DD_Daily-Report.md or weekly/YYYY-Www_Weekly-Summary.md.',
    );
  }

  const hubPath = reportHubPath(p.slug, name);
  const existing = await viaForgejo(() => getContent(botAuth(), hubPath));
  let delivered = false;
  if (!(existing && (ifAbsent || existing.sha === gitBlobSha(bytes)))) {
    const label =
      report.kind === 'daily' ? `daily report ${report.period}` : `weekly summary ${report.period}`;
    await viaForgejo(() =>
      forgejoJson(botAuth(), `${repoApi()}/contents/${encodePath(hubPath)}`, {
        method: existing ? 'PUT' : 'POST',
        body: {
          branch: 'main',
          content: bytes.toString('base64'),
          message: `docs(log): ${p.slug} ${label} [skip-sync]`,
          ...(existing ? { sha: existing.sha } : {}),
        },
      }),
    );
    delivered = true;
  }

  // The row follows the hub's copy; with if_absent the hub's copy wins.
  if (delivered || !existing || existing.sha === gitBlobSha(bytes)) {
    const values = {
      kind: report.kind,
      period: report.period,
      status: report.status,
      commits: report.commits,
      pullRequests: report.pullRequests,
      people: report.people,
      done: report.done.join('\n'),
      blocked: report.blocked.join('\n'),
      hubPath,
      contentSha256: sha256Hex(bytes),
      deliveredBy: caller.login,
      deliveredAt: new Date(),
    };
    await getDb()
      .insert(logReports)
      .values({ projectSlug: p.slug, name, ...values })
      .onConflictDoUpdate({ target: [logReports.projectSlug, logReports.name], set: values });
  }
  if (delivered) {
    await recordSyncEvent({
      project: p.slug,
      direction: 'log',
      status: 'ok',
      detail: `${report.kind === 'daily' ? 'daily report' : 'weekly summary'} ${report.period} · ${report.status}`,
      via: str(body.via) === 'ci' ? 'ci' : 'cli',
      actor: caller.login,
    });
  }
  return { delivered: delivered ? 1 : 0, hub_path: hubPath };
}

export async function reportsFor(
  kind: 'daily' | 'weekly',
  periods: string[],
): Promise<LogReportRow[]> {
  if (!periods.length) return [];
  return getDb()
    .select()
    .from(logReports)
    .where(and(eq(logReports.kind, kind), inArray(logReports.period, periods)));
}
