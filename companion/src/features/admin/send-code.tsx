'use client';

import { useState } from 'react';
import { CopyButton } from '@/components/ui/copy-button';
import { Notice } from '@/components/ui/notice';
import { ApiError, postJson } from '@/lib/api-client';

/** "Send Omar a new connect code": a one-time command for the person who connected the project. */
export function SendCode({
  forUser,
  project,
  division,
  host,
}: {
  forUser: string;
  project: string;
  division: string;
  host: string;
}) {
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState<{ command: string; expires_at: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function make() {
    setBusy(true);
    setError(null);
    try {
      setCode(
        await postJson('/vorldx/api/connect/codes', { for_user: forUser, project, division, host }),
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not make a code.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-w-0 grid-cols-1 gap-2">
      <div>
        <button
          type="button"
          className="vx-btn vx-btn-primary min-h-[46px] w-full border-0"
          onClick={make}
          disabled={busy}
        >
          {busy ? 'Making a code…' : `Send ${forUser} a new connect code`}
        </button>
      </div>
      {error ? <Notice tone="bad">{error}</Notice> : null}
      {code ? (
        <div className="grid min-w-0 grid-cols-1 gap-2">
          <pre className="vx-code">{code.command}</pre>
          <div className="flex flex-wrap items-center gap-3">
            <CopyButton text={code.command} label="Copy command" className="vx-btn vx-btn-sm" />
            <span className="text-sm text-muted">
              Give it to {forUser}: it works once, for 15 minutes, and only for them.
            </span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
