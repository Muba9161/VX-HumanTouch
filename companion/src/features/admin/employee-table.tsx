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
              className="vx-input py-1 text-sm"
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

  const COLS = 'md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_112px_88px]';
  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <label className="flex min-h-11 flex-1 items-center gap-2 rounded-[10px] border border-line bg-raised px-3 text-sm text-muted">
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="M21 21l-4.3-4.3" />
          </svg>
          <span className="sr-only">Search employees</span>
          <input
            id="employee-search"
            type="search"
            className="min-h-11 flex-1 border-0 bg-transparent text-[15px] text-text outline-none"
            placeholder="Search by name, email or division"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="m-0 size-[18px] accent-[var(--vx-primary)]"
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
      <div className="vx-table">
        <div
          className={`vx-table-head hidden h-10 items-center gap-2.5 px-3.5 md:grid ${COLS}`}
          aria-hidden
        >
          <span>Employee</span>
          <span>Division</span>
          <span>Last sign-in</span>
          <span>Status</span>
          <span />
        </div>
        {shown.length === 0 ? (
          <p className="m-0 px-4 py-6 text-sm text-muted">
            {rows.length === 0 ? 'No employees to show.' : 'No one matches.'}
          </p>
        ) : null}
        <ul className="m-0 list-none p-0">
          {shown.map((r) => (
            <li
              key={r.username}
              className={`vx-row grid min-h-[54px] items-center gap-1 px-3.5 py-1.5 text-sm md:gap-2.5 ${COLS}`}
            >
              <span className="flex min-w-0 flex-col">
                <b className="font-semibold">{r.name || r.username}</b>
                <span className="truncate text-[13px] text-muted">{r.email}</span>
              </span>
              <span className="text-muted">
                {r.admin ? 'all' : r.divisions.join(', ') || '–'}
                {r.maintainer && !r.admin ? ' · maintainer' : ''}
              </span>
              <span className="text-muted">{r.lastSeen}</span>
              <span>
                <Badge tone={STATUS_TONE[r.status]}>{r.status}</Badge>
              </span>
              <span className="md:text-right">
                <RowActions row={r} divisions={divisions} onResult={setResult} />
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
