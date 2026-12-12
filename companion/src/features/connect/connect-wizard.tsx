'use client';

import Link from 'next/link';
import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react';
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

function StepHeading({
  badge,
  badgeClass,
  children,
  id,
}: {
  badge: ReactNode;
  badgeClass: string;
  children: ReactNode;
  id: string;
}) {
  return (
    <div className="flex items-center gap-2.5">
      <span aria-hidden className={`vx-step ${badgeClass}`}>
        {badge}
      </span>
      <h2 id={id} className="m-0 font-sans text-[17px] font-bold">
        {children}
      </h2>
    </div>
  );
}

/** Canvas: Connect a project — three steps side by side. */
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
  const slug = project || 'crm-app';

  return (
    <div className="grid grid-cols-1 items-stretch gap-[18px] lg:grid-cols-3">
      {/* 1 · Name it */}
      <section className="vx-card-lg flex flex-col gap-3.5 p-5" aria-labelledby="step-1">
        <StepHeading id="step-1" badge="1" badgeClass="bg-primary text-on-primary">
          Name it
        </StepHeading>
        <form onSubmit={submit} noValidate className="flex flex-1 flex-col gap-3.5">
          <div>
            <label htmlFor={ids.project} className="vx-label">
              Project name
            </label>
            <input
              id={ids.project}
              className="vx-input"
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
              {fieldErrors.project ?? `Becomes projects/${slug}/ in the hub`}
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
          <fieldset className="m-0 border-0 p-0">
            <legend className="vx-label p-0">Where does it live?</legend>
            <div className="flex flex-col">
              {HOSTS.map((h) => (
                <label
                  key={h.value}
                  className="flex min-h-11 cursor-pointer items-center gap-2.5 text-[15px]"
                >
                  <input
                    type="radio"
                    name="host"
                    value={h.value}
                    checked={host === h.value}
                    onChange={() => setHost(h.value)}
                    className="m-0 size-[18px] accent-[var(--vx-primary)]"
                  />
                  {h.label}
                </label>
              ))}
            </div>
          </fieldset>
          {error ? <Notice tone="bad">{error}</Notice> : null}
          <div className="mt-auto">
            <button type="submit" className="vx-btn vx-btn-primary w-full" disabled={busy}>
              {busy ? 'Making your command…' : code ? 'Make a new command' : 'Get my command'}
            </button>
          </div>
        </form>
      </section>

      {/* 2 · Copy your personal command (the dark card) */}
      <section
        className="vx-dark-card flex flex-col gap-3.5 rounded-2xl p-5"
        aria-labelledby="step-2"
      >
        <StepHeading id="step-2" badge="2" badgeClass="bg-[var(--vx-accent)] text-nav">
          Copy your personal command
        </StepHeading>
        {code ? (
          <>
            <code
              aria-label="Your connect command"
              className="block rounded-[10px] bg-on-dark-raised p-3.5 font-mono text-[15px] leading-normal text-[var(--vx-accent)] [overflow-wrap:anywhere]"
            >
              {code.command}
            </code>
            <CopyButton
              text={code.command}
              label="Copy command"
              className="vx-btn vx-btn-primary vx-btn-lg w-full border-0"
            />
            <p className="m-0 text-sm leading-normal text-on-dark-muted">
              The code <strong className="text-nav-text">{code.code}</strong> carries your login and
              project settings. It works once and expires in 15 minutes.
            </p>
            <p className="m-0 rounded-[10px] bg-on-dark-raised p-3 text-sm leading-normal text-on-dark-muted">
              Prefer AI? Tell Claude Code or Codex in your project: <i>“{code.ai_prompt}”</i>.
            </p>
          </>
        ) : (
          <p className="m-0 text-sm leading-normal text-on-dark-muted">
            Fill in step 1 and press <strong className="text-nav-text">Get my command</strong>. Your
            personal one-line command appears here: it carries your login and project settings,
            works once and expires in 15 minutes.
          </p>
        )}
      </section>

      {/* 3 · Paste it in your project */}
      <section className="vx-card-lg flex flex-col gap-3.5 p-5" aria-labelledby="step-3">
        <StepHeading
          id="step-3"
          badge={connected ? '✓' : '3'}
          badgeClass={connected ? 'bg-ok text-white' : 'bg-strong text-muted'}
        >
          Paste it in your project
        </StepHeading>
        <p className="m-0 text-sm leading-normal text-muted">
          In VS Code: Terminal › New Terminal, paste, press Enter. This page updates by itself.
        </p>
        {connected && status ? (
          <div role="status" className="vx-box-ok flex flex-col gap-2">
            <strong className="text-base">{code?.project} is connected</strong>
            <span className="text-sm">✓ shared-knowledge-hub/ folder added</span>
            <span className="text-sm">✓ project-development-log/ added, daily at 19:00</span>
            <span className="text-sm">✓ sync set up for {HOST_NAME[status.host]}</span>
            <span className="text-sm">
              ✓ projects/{code?.project}/ ready in the hub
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
            </span>
          </div>
        ) : code ? (
          <p className="m-0 text-sm text-muted" aria-live="polite">
            {expired
              ? 'This code expired before it was used. Make a new command in step 1.'
              : status?.status === 'redeemed'
                ? 'The command is running in your project…'
                : 'Waiting for the command to run…'}
          </p>
        ) : null}
        <p className="m-0 text-sm leading-normal text-muted">
          Files in <strong className="text-text">shared-knowledge-hub/</strong> arrive as pull
          requests; the daily log arrives every evening.
        </p>
        <Link href="/vorldx/projects" className="vx-btn mt-auto w-full">
          See connected projects
        </Link>
      </section>
    </div>
  );
}
