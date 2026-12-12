'use client';

import { useRouter } from 'next/navigation';
import { useId, useState, type FormEvent } from 'react';
import { Notice } from '@/components/ui/notice';
import { ApiError, postJson } from '@/lib/api-client';
import { ShareLogin } from './share-login';

interface Added {
  username: string;
  created: boolean;
  password: string | null;
}

function suggest(name: string, email: string): string {
  const base = email.split('@')[0] || name.trim().split(/\s+/)[0] || '';
  return base
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '')
    .replace(/^[._-]+/, '')
    .slice(0, 39);
}

/** Canvas: Add employee (the same as vorldx-hub add-user). */
export function AddEmployee({ divisions, portal }: { divisions: string[]; portal: string }) {
  const router = useRouter();
  const ids = { name: useId(), email: useId(), division: useId(), maint: useId() };
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [division, setDivision] = useState(divisions[0] ?? '');
  const [maintainer, setMaintainer] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<Added | null>(null);
  const username = suggest(name, email);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setAdded(null);
    try {
      const res = await postJson<Added>('/vorldx/api/admin/employees', {
        name,
        email,
        division,
        maintainer,
        username,
      });
      setAdded(res);
      setName('');
      setEmail('');
      setMaintainer(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'That did not work. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      id="add"
      className="flex flex-col gap-3.5 border-t border-line bg-raised p-[22px] xl:border-l xl:border-t-0"
      aria-labelledby="add-title"
    >
      <h2 id="add-title" className="m-0 font-sans text-[19px] font-bold">
        Add employee
      </h2>
      <form onSubmit={submit} className="flex flex-col gap-3.5">
        <div>
          <label htmlFor={ids.name} className="vx-label">
            Full name
          </label>
          <input
            id={ids.name}
            className="vx-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="off"
            required
            maxLength={80}
          />
        </div>
        <div>
          <label htmlFor={ids.email} className="vx-label">
            Work email
          </label>
          <input
            id={ids.email}
            type="email"
            className="vx-input"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="off"
            required
          />
          <p className="vx-hint">Username will be: {username || '…'}</p>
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
            {divisions.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
            <option value="">(no division)</option>
          </select>
        </div>
        <label htmlFor={ids.maint} className="flex min-h-11 items-center gap-2.5 text-sm">
          <input
            id={ids.maint}
            type="checkbox"
            className="m-0 size-[18px] accent-[var(--vx-primary)]"
            checked={maintainer}
            onChange={(e) => setMaintainer(e.target.checked)}
          />
          Also a Knowledge-Maintainer
        </label>
        {error ? <Notice tone="bad">{error}</Notice> : null}
        <button
          type="submit"
          className="vx-btn vx-btn-primary min-h-[46px] border-0"
          disabled={busy || !name.trim() || !email.trim()}
        >
          {busy ? 'Creating…' : 'Create account'}
        </button>
      </form>
      <div className="vx-box-accent flex flex-col gap-1.5">
        <b className="text-sm">Same as on the server</b>
        <code className="font-mono text-[13px] [overflow-wrap:anywhere]">
          vorldx-hub add-user {username || '<username>'} {email || '<email>'}
          {division ? ` ${division}` : ''}
          {maintainer ? ' --maintainer' : ''}
        </code>
      </div>
      {added ? (
        added.password ? (
          <ShareLogin portal={portal} username={added.username} password={added.password} />
        ) : (
          <Notice tone="info">
            {added.username} already had an account: added to the teams, password unchanged.
          </Notice>
        )
      ) : null}
    </section>
  );
}
