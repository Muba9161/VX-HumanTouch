'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ApiError, postJson } from '@/lib/api-client';

/**
 * A console button that POSTs to the companion API, optionally after a
 * confirmation, then shows the answer and refreshes the page's data.
 */
export function ActionButton({
  url,
  body = {},
  label,
  busyLabel,
  confirm,
  variant = 'default',
}: {
  url: string;
  body?: Record<string, unknown>;
  label: string;
  busyLabel?: string;
  confirm?: string;
  variant?: 'default' | 'primary' | 'danger';
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const cls =
    variant === 'primary'
      ? 'vx-btn vx-btn-primary'
      : variant === 'danger'
        ? 'vx-btn vx-btn-danger'
        : 'vx-btn';

  async function run() {
    if (confirm && !window.confirm(confirm)) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await postJson<{ message?: string }>(url, body);
      setMessage({ ok: true, text: res.message ?? 'Done.' });
      router.refresh();
    } catch (err) {
      setMessage({
        ok: false,
        text: err instanceof ApiError ? err.message : 'That did not work. Try again.',
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="flex flex-col gap-1">
      <button
        type="button"
        className={`${cls} sm:min-h-[42px] text-sm`}
        onClick={run}
        disabled={busy}
      >
        {busy ? (busyLabel ?? 'Working…') : label}
      </button>
      {message ? (
        <span
          role={message.ok ? 'status' : 'alert'}
          className={`max-w-xs text-sm ${message.ok ? 'text-ok' : 'text-bad'}`}
        >
          {message.text}
        </span>
      ) : null}
    </span>
  );
}
