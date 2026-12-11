'use client';

import { useId, useState, type FormEvent } from 'react';
import { Notice } from '@/components/ui/notice';
import { ApiError, postJson } from '@/lib/api-client';

/**
 * Asks why, then opens the pull request (restore a file, or undo a merged PR).
 * The request body is fixed by the page; only the reason is typed here.
 */
export function ReasonForm({
  endpoint,
  payload,
  submitLabel,
  question,
  done,
}: {
  endpoint: '/vorldx/api/versions/restore' | '/vorldx/api/versions/undo';
  payload: Record<string, string | number>;
  submitLabel: string;
  question: string;
  done: string;
}) {
  const id = useId();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ pr_number: number; pr_url: string } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!reason.trim()) {
      setError('Say why in a few words; the reviewer sees this.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setResult(
        await postJson<{ pr_number: number; pr_url: string }>(endpoint, {
          ...payload,
          reason: reason.trim(),
        }),
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'That did not work. Try again.');
    } finally {
      setBusy(false);
    }
  }

  if (result) {
    return (
      <Notice tone="ok" title={`Pull request #${result.pr_number} opened`}>
        {done}{' '}
        <a className="vx-link font-semibold" href={result.pr_url}>
          Open pull request #{result.pr_number}
        </a>
      </Notice>
    );
  }
  return (
    <form onSubmit={submit} noValidate className="grid gap-3">
      <div>
        <label htmlFor={id} className="vx-label">
          {question}
        </label>
        <textarea
          id={id}
          className="vx-input min-h-24"
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          aria-invalid={Boolean(error)}
          required
        />
      </div>
      {error ? <Notice tone="bad">{error}</Notice> : null}
      <div>
        <button type="submit" className="vx-btn vx-btn-primary" disabled={busy}>
          {busy ? 'Opening the pull request…' : submitLabel}
        </button>
      </div>
    </form>
  );
}
