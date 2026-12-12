'use client';

import { useEffect } from 'react';

/** Unexpected failures: a plain message and a retry (details stay in the server log). */
export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main id="main" className="mx-auto max-w-xl px-4 py-10">
      <h1 className="text-2xl font-semibold">Something went wrong</h1>
      <p className="mt-2 text-muted">
        Try again. If it keeps happening, tell your administrator
        {error.digest ? ` (reference ${error.digest})` : ''}.
      </p>
      <button type="button" className="vx-btn vx-btn-primary mt-4" onClick={reset}>
        Try again
      </button>
    </main>
  );
}
