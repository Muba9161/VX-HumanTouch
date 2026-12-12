'use client';

import { useRouter } from 'next/navigation';
import { useId, useState, type FormEvent } from 'react';
import { Notice } from '@/components/ui/notice';
import { ApiError, postJson } from '@/lib/api-client';

/** New division (vorldx-hub add-division): team, folder from the template, review rule. */
export function NewDivision() {
  const router = useRouter();
  const ids = { name: useId(), slug: useId() };
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const suggested = name
    .toLowerCase()
    .replace(/&/g, ' ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    try {
      const res = await postJson<{ message: string }>('/vorldx/api/admin/divisions', {
        name,
        slug: slug || suggested,
      });
      setResult({ ok: true, text: res.message });
      setName('');
      setSlug('');
      router.refresh();
    } catch (err) {
      setResult({
        ok: false,
        text: err instanceof ApiError ? err.message : 'That did not work. Try again.',
      });
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        className="vx-btn sm:min-h-[42px] text-sm"
        onClick={() => setOpen(true)}
        aria-expanded={false}
      >
        New division
      </button>
    );
  }
  return (
    <form
      onSubmit={submit}
      className="vx-card grid w-full gap-3 p-4 sm:max-w-md"
      aria-label="New division"
    >
      <div>
        <label htmlFor={ids.name} className="vx-label">
          Division name
        </label>
        <input
          id={ids.name}
          className="vx-input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Legal & Compliance"
          required
          maxLength={80}
        />
      </div>
      <div>
        <label htmlFor={ids.slug} className="vx-label">
          Folder name
        </label>
        <input
          id={ids.slug}
          className="vx-input font-mono"
          value={slug}
          onChange={(e) => setSlug(e.target.value.toLowerCase())}
          placeholder={suggested || 'legal'}
          pattern="[a-z0-9-]+"
        />
        <p className="vx-hint">
          Becomes divisions/{slug || suggested || 'legal'}/ and team div-
          {slug || suggested || 'legal'}.
        </p>
      </div>
      {result ? <Notice tone={result.ok ? 'ok' : 'bad'}>{result.text}</Notice> : null}
      <div className="flex gap-2">
        <button type="submit" className="vx-btn vx-btn-primary" disabled={busy || !name.trim()}>
          {busy ? 'Creating…' : 'Create division'}
        </button>
        <button type="button" className="vx-btn" onClick={() => setOpen(false)}>
          Close
        </button>
      </div>
    </form>
  );
}
