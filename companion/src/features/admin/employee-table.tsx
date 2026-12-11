'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { Badge, type Tone } from '@/components/ui/badge';
import { Notice } from '@/components/ui/notice';
import { ApiError, postJson } from '@/lib/api-client';
import { ShareLogin } from './share-login';

export interface EmployeeRow {
  username: string;
  name: string;
  email: string;
  divisions: string[];
  maintainer: boolean;
  admin: boolean;
  lastSeen: string;
  status: 'Admin' | 'Active' | 'Not signed in' | 'Disabled';
}

const STATUS_TONE: Record<EmployeeRow['status'], Tone> = {
  Active: 'ok',
  'Not signed in': 'warn',
  Admin: 'bad',
  Disabled: 'neutral',
};

type Result = { ok: boolean; text: string; password?: string | null; username?: string };

function RowActions({
  row,
  divisions,
  onResult,
}: {
  row: EmployeeRow;
  divisions: string[];
  onResult: (r: Result) => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [move, setMove] = useState(divisions.find((d) => !row.divisions.includes(d)) ?? '');

  async function act(action: string, extra: Record<string, string> = {}, confirm?: string) {
    if (confirm && !window.confirm(confirm)) return;
    setBusy(true);
    try {
      const res = await postJson<{ message: string; password: string | null; username: string }>(
        '/vorldx/api/admin/employees/action',
        {
          action,
          username: row.username,
          ...extra,
        },
      );
      onResult({ ok: true, text: res.message, password: res.password, username: res.username });
      router.refresh();
    } catch (err) {
      onResult({ ok: false, text: err instanceof ApiError ? err.message : 'That did not work.' });
    } finally {
      setBusy(false);
    }
  }

  if (row.admin) return <span className="text-sm text-muted">managed on the server</span>;
  return (
    <details className="relative">
      <summary
        className="vx-btn vx-btn-sm list-none [&::-webkit-details-marker]:hidden"
        aria-label={`Manage ${row.username}`}
      >
        Manage
      </summary>
      <div className="vx-card absolute right-0 z-10 mt-1 grid w-64 gap-1 p-2 shadow-lg">
        <button
          type="button"
          disabled={busy}
          className="rounded-md px-3 py-2 text-left hover:bg-hover"
          onClick={() => act('reset-password')}
        >
          Reset password
        </button>
        {!row.maintainer && row.status !== 'Disabled' ? (
          <button
            type="button"
            disabled={busy}
            className="rounded-md px-3 py-2 text-left hover:bg-hover"
            onClick={() => act('make-maintainer')}
          >
            Make maintainer
          </button>
        ) : null}
        {divisions.length > 0 ? (
          <div className="flex items-center gap-2 px-1 py-1">
            <label className="sr-only" htmlFor={`move-${row.username}`}>
              Move {row.username} to division
            </label>
            <select
              id={`move-${row.username}`}
              className="vx-input min-h-9 py-1 text-sm"
              value={move}
              onChange={(e) => setMove(e.target.value)}
            >
              {divisions.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={busy || !move}
              className="vx-btn vx-btn-sm"
              onClick={() => act('move-user', { division: move })}
            >
              Move
            </button>
          </div>
        ) : null}
        {row.status !== 'Disabled' ? (
          <button
            type="button"
            disabled={busy}
            className="rounded-md px-3 py-2 text-left text-bad hover:bg-bad-soft"
            onClick={() =>
              act(
                'disable-user',
                {},
                `Disable ${row.username}? They can no longer sign in; everything they made is kept.`,
              )
            }
          >
            Disable
          </button>
        ) : null}
      </div>
    </details>
  );
}

/** Canvas: Employees (search, table, row actions). */
export function EmployeeTable({
  rows,
  divisions,
  portal,
  initialFilter,
}: {
  rows: EmployeeRow[];
  divisions: string[];
  portal: string;
  initialFilter: string;
}) {
  const [query, setQuery] = useState('');
  const [onlyNew, setOnlyNew] = useState(initialFilter === 'not-signed-in');
  const [result, setResult] = useState<Result | null>(null);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (!onlyNew || r.status === 'Not signed in') &&
        (!q ||
          [r.username, r.name, r.email, ...r.divisions].some((v) => v.toLowerCase().includes(q))),
    );
  }, [rows, query, onlyNew]);

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="employee-search" className="sr-only">
          Search employees
        </label>
        <input
          id="employee-search"
          type="search"
          className="vx-input sm:max-w-xs"
          placeholder="Search name, email or division"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <label className="flex min-h-11 items-center gap-2 text-[15px]">
          <input
            type="checkbox"
            className="size-4"
            checked={onlyNew}
            onChange={(e) => setOnlyNew(e.target.checked)}
          />
          Only people who haven’t signed in
        </label>
      </div>
      {result ? (
        <div className="grid gap-2">
          <Notice tone={result.ok ? 'ok' : 'bad'}>{result.text}</Notice>
          {result.password && result.username ? (
            <ShareLogin portal={portal} username={result.username} password={result.password} />
          ) : null}
        </div>
      ) : null}
      <div className="vx-card">
        <div
          className="hidden grid-cols-[1.6fr_1fr_1fr_0.9fr_auto] gap-3 border-b border-line bg-strong px-4 py-2 text-sm font-semibold text-muted md:grid"
          aria-hidden
        >
          <span>Employee</span>
          <span>Division</span>
          <span>Last sign-in</span>
          <span>Status</span>
          <span className="w-20" />
        </div>
        {shown.length === 0 ? <p className="px-4 py-6 text-muted">No one matches.</p> : null}
        <ul>
          {shown.map((r) => (
            <li
              key={r.username}
              className="grid gap-1 border-b border-line px-4 py-3 last:border-b-0 md:grid-cols-[1.6fr_1fr_1fr_0.9fr_auto] md:items-center md:gap-3"
            >
              <span className="min-w-0">
                <span className="block font-semibold">{r.name || r.username}</span>
                <span className="block truncate text-sm text-muted">{r.email}</span>
              </span>
              <span className="text-[15px]">
                {r.admin ? 'all' : r.divisions.join(', ') || '–'}
                {r.maintainer ? <span className="text-muted"> · maintainer</span> : null}
              </span>
              <span className="text-[15px] text-muted">{r.lastSeen}</span>
              <span>
                <Badge tone={STATUS_TONE[r.status]}>{r.status}</Badge>
              </span>
              <span className="md:w-20 md:text-right">
                <RowActions row={r} divisions={divisions} onResult={setResult} />
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
