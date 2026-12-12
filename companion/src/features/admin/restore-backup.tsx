'use client';

import { useId, useState, type FormEvent } from 'react';
import { Notice } from '@/components/ui/notice';
import { ApiError, postJson } from '@/lib/api-client';

/** Restore with a typed confirmation: the whole portal goes back to that night. */
export function RestoreBackup({ stamp, label }: { stamp: string; label: string }) {
  const id = useId();
  const date = stamp.slice(0, 10);
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    try {
      const res = await postJson<{ message: string }>('/vorldx/api/admin/backups/restore', {
        stamp,
        confirm,
      });
      setResult({ ok: true, text: res.message });
    } catch (err) {
      setResult({
        ok: false,
        text: err instanceof ApiError ? err.message : 'The restore did not start.',
      });
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        className="vx-btn vx-btn-sm border-transparent bg-transparent text-primary"
        onClick={() => setOpen(true)}
      >
        Restore
      </button>
    );
  }
  return (
    <form
      onSubmit={submit}
      className="grid w-full gap-2 rounded-lg border border-bad/40 bg-bad-soft p-3"
      aria-label={`Restore the backup from ${label}`}
    >
      <p className="text-[15px]">
        This rolls the <strong>whole portal</strong> back to {label}: every repository, account and
        setting. Work saved since then is lost (a safety backup of now is taken first). To bring
        back one file, use its version history instead.
      </p>
      <label htmlFor={id} className="vx-label">
        Type {date} to confirm
      </label>
      <input
        id={id}
        className="vx-input font-mono sm:max-w-xs"
        value={confirm}
        onChange={(e) => setConfirm(e.target.value)}
        autoComplete="off"
      />
      {result ? <Notice tone={result.ok ? 'ok' : 'bad'}>{result.text}</Notice> : null}
      <div className="flex gap-2">
        <button
          type="submit"
          className="vx-btn vx-btn-danger"
          disabled={busy || confirm !== date || result?.ok}
        >
          {busy ? 'Starting…' : 'Restore the whole portal'}
        </button>
        <button type="button" className="vx-btn" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}
