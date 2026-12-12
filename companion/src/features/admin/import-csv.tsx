'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { Notice } from '@/components/ui/notice';
import { ApiError, postForm } from '@/lib/api-client';

interface Row {
  line: number;
  username: string;
  result: 'created' | 'exists' | 'failed';
  password: string | null;
  message: string;
}

/** Import CSV: username,email,division[,full name] per line (as vorldx-hub bulk-users). */
export function ImportCsv() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function upload(file: File) {
    setBusy(true);
    setError(null);
    setRows(null);
    try {
      const form = new FormData();
      form.set('file', file);
      setRows((await postForm<{ rows: Row[] }>('/vorldx/api/admin/employees/import', form)).rows);
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The import did not work. Try again.');
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }

  const credentials = rows
    ?.filter((r) => r.password)
    .map((r) => `${r.username},${r.password}`)
    .join('\n');

  return (
    <div className="grid gap-2">
      <label className="vx-btn cursor-pointer">
        {busy ? 'Importing…' : 'Import CSV'}
        <input
          ref={input}
          type="file"
          accept=".csv,text/csv"
          className="sr-only"
          disabled={busy}
          onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
        />
      </label>
      {error ? <Notice tone="bad">{error}</Notice> : null}
      {rows ? (
        <Notice
          tone={rows.some((r) => r.result === 'failed') ? 'warn' : 'ok'}
          title={`${rows.filter((r) => r.result === 'created').length} of ${rows.length} accounts created`}
        >
          <ul className="mt-1 text-sm">
            {rows
              .filter((r) => r.result !== 'created')
              .map((r) => (
                <li key={r.line}>
                  Line {r.line} ({r.username || '?'}):{' '}
                  {r.result === 'exists' ? 'already had an account' : r.message}
                </li>
              ))}
          </ul>
          {credentials ? (
            <a
              className="vx-link mt-2 inline-block text-sm font-semibold"
              download="new-accounts-credentials.csv"
              href={`data:text/csv;charset=utf-8,${encodeURIComponent(`username,temporary password\n${credentials}\n`)}`}
            >
              Download the temporary passwords
            </a>
          ) : null}
        </Notice>
      ) : null}
    </div>
  );
}
