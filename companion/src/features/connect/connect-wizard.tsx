'use client';

import Link from 'next/link';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { CopyButton } from '@/components/ui/copy-button';
import { Notice } from '@/components/ui/notice';
import { ApiError, getJson, postJson } from '@/lib/api-client';

type Host = 'github' | 'forgejo' | 'folder';

interface NewCode {
  code: string;
  command: string;
  ai_prompt: string;
  expires_at: string;
  project: string;
}

interface CodeStatus {
  status: 'pending' | 'redeemed' | 'connected' | 'expired';
  project: string;
  host: Host;
  pr_url: string | null;
  scheduler: string | null;
}

const HOSTS: { value: Host; label: string }[] = [
  { value: 'github', label: 'GitHub' },
  { value: 'forgejo', label: 'Forgejo (this hub)' },
  { value: 'folder', label: 'Just a folder on my computer' },
];
const HOST_NAME: Record<Host, string> = {
  github: 'GitHub',
  forgejo: 'Forgejo',
  folder: 'a folder (vorldx sync)',
};
const POLL_MS = 3000;

function toSlug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-{2,}/g, '-')
    .slice(0, 50);
}

function Step({
  n,
  done,
  title,
  children,
}: {
  n: number;
  done?: boolean;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="vx-card p-4 sm:p-6" aria-labelledby={`step-${n}`}>
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className={`flex size-8 shrink-0 items-center justify-center rounded-full text-[15px] font-semibold ${done ? 'bg-ok text-white' : 'bg-primary text-on-primary'}`}
        >
          {done ? '✓' : n}
        </span>
        <div className="min-w-0 flex-1">
          <h2 id={`step-${n}`} className="text-lg font-semibold">
            {title}
          </h2>
          <div className="mt-3">{children}</div>
        </div>
      </div>
    </section>
  );
}

export function ConnectWizard({
  divisions,
  initialProject,
}: {
  divisions: string[];
  initialProject: string;
}) {
  const ids = { project: useId(), division: useId() };
  const [project, setProject] = useState(toSlug(initialProject));
  const [division, setDivision] = useState(divisions[0] ?? '');
  const [host, setHost] = useState<Host>('github');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [code, setCode] = useState<NewCode | null>(null);
  const [status, setStatus] = useState<CodeStatus | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFieldErrors({});
    if (!project) {
      setFieldErrors({ project: 'Give the project a name, e.g. crm-app.' });
      return;
    }
    setBusy(true);
    try {
      setCode(await postJson<NewCode>('/vorldx/api/connect/codes', { project, division, host }));
      setStatus(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not make a code. Try again.');
      if (err instanceof ApiError) setFieldErrors(err.fieldErrors);
    } finally {
      setBusy(false);
    }
  }

  // Watch the code until the project registers (or the code expires).
  useEffect(() => {
    if (!code || status?.status === 'connected' || status?.status === 'expired') return;
    let stopped = false;
    const timer = setInterval(async () => {
      try {
        const next = await getJson<CodeStatus>(`/vorldx/api/connect/codes/${code.code}`);
        if (!stopped) setStatus(next);
      } catch {
        // Keep polling; a passing network error is not worth showing.
      }
    }, POLL_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [code, status?.status]);

  const connected = status?.status === 'connected';
  const expired = status?.status === 'expired';

  return (
    <div className="grid gap-4">
      <Step n={1} done={Boolean(code)} title="Name it">
        <form onSubmit={submit} noValidate className="grid gap-4 sm:max-w-lg">
          <div>
            <label htmlFor={ids.project} className="vx-label">
              Project name
            </label>
            <input
              id={ids.project}
              className="vx-input font-mono"
              value={project}
              onChange={(e) => {
                setProject(toSlug(e.target.value));
                setFieldErrors(({ project: _cleared, ...rest }) => rest);
              }}
              placeholder="crm-app"
              autoComplete="off"
              aria-invalid={Boolean(fieldErrors.project)}
              aria-describedby={`${ids.project}-hint`}
              required
            />
            <p
              id={`${ids.project}-hint`}
              className={`vx-hint ${fieldErrors.project ? 'text-bad' : ''}`}
            >
              {fieldErrors.project ?? `Becomes projects/${project || 'crm-app'}/ in the hub`}
            </p>
          </div>
          <div>
            <label htmlFor={ids.division} className="vx-label">
              Division
            </label>
            <select
              id={ids.division}
              className="vx-input"
              value={division}
              onChange={(e) => setDivision(e.target.value)}
            >
              {divisions.length === 0 ? <option value="">(none yet)</option> : null}
              {divisions.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            {fieldErrors.division ? (
              <p className="vx-hint text-bad">{fieldErrors.division}</p>
            ) : null}
          </div>
          <fieldset>
            <legend className="vx-label">Where does it live?</legend>
            <div className="grid gap-2">
              {HOSTS.map((h) => (
                <label
                  key={h.value}
                  className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3 ${host === h.value ? 'border-primary bg-primary-soft' : 'border-line bg-raised'}`}
                >
                  <input
                    type="radio"
                    name="host"
                    value={h.value}
                    checked={host === h.value}
                    onChange={() => setHost(h.value)}
                    className="size-4 accent-[var(--vx-primary)]"
                  />
                  {h.label}
                </label>
              ))}
            </div>
          </fieldset>
          {error ? <Notice tone="bad">{error}</Notice> : null}
          <div>
            <button type="submit" className="vx-btn vx-btn-primary" disabled={busy}>
              {busy ? 'Making your command…' : code ? 'Make a new command' : 'Get my command'}
            </button>
          </div>
        </form>
      </Step>

      {code ? (
        <Step
          n={2}
          done={status?.status === 'redeemed' || connected}
          title="Copy your personal command"
        >
          <pre className="vx-code" aria-label="Your connect command">
            {code.command}
          </pre>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <CopyButton text={code.command} label="Copy command" />
          </div>
          <p className="mt-3 text-[15px]">
            The code <strong className="font-mono">{code.code}</strong> carries your login and
            project settings. It works once and expires in 15 minutes.
          </p>
          <p className="mt-2 text-[15px] text-muted">
            Prefer AI? Tell Claude Code or Codex in your project: “{code.ai_prompt}”.
          </p>
        </Step>
      ) : null}

      {code ? (
        <Step n={3} done={connected} title="Paste it in your project">
          {!connected ? (
            <>
              <p>
                In VS Code: Terminal › New Terminal, paste, press Enter. This page updates by
                itself.
              </p>
              <p className="mt-2 text-sm text-muted" aria-live="polite">
                {expired
                  ? 'This code expired before it was used.'
                  : status?.status === 'redeemed'
                    ? 'The command is running in your project…'
                    : 'Waiting for the command to run…'}
              </p>
              {expired ? (
                <button type="button" className="vx-btn mt-3" onClick={() => setCode(null)}>
                  Get a new command
                </button>
              ) : null}
            </>
          ) : (
            <div role="status">
              <p className="text-lg font-semibold text-ok">{code.project} is connected</p>
              <ul className="mt-2 grid gap-1">
                <li>✓ shared-knowledge-hub/ folder added</li>
                <li>✓ project-development-log/ added, daily at 19:00</li>
                <li>✓ sync set up for {HOST_NAME[status.host]}</li>
                <li>
                  ✓ projects/{code.project}/ ready in the hub
                  {status.pr_url ? (
                    <>
                      {' '}
                      (
                      <a className="vx-link" href={status.pr_url}>
                        pull request
                      </a>
                      )
                    </>
                  ) : null}
                </li>
              </ul>
              <p className="mt-3 text-muted">
                Files in shared-knowledge-hub/ arrive as pull requests; the daily log arrives every
                evening.
              </p>
              <Link href="/vorldx/projects" className="vx-btn vx-btn-primary mt-4">
                See connected projects
              </Link>
            </div>
          )}
        </Step>
      ) : null}
    </div>
  );
}
