import type { ReactNode } from 'react';

const STYLES = {
  info: 'border-line bg-primary-soft text-text',
  ok: 'border-ok/30 bg-ok-soft text-text',
  warn: 'border-warn/30 bg-warn-soft text-text',
  bad: 'border-bad/30 bg-bad-soft text-text',
} as const;

/** A message box. Errors are announced to screen readers. */
export function Notice({
  tone = 'info',
  title,
  children,
}: {
  tone?: keyof typeof STYLES;
  title?: string;
  children?: ReactNode;
}) {
  return (
    <div
      role={tone === 'bad' ? 'alert' : 'status'}
      className={`rounded-xl border px-4 py-3 text-[15px] ${STYLES[tone]}`}
    >
      {title ? <p className="font-semibold">{title}</p> : null}
      {children ? <div className={title ? 'mt-1' : undefined}>{children}</div> : null}
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="vx-card px-6 py-10 text-center">
      <p className="text-lg font-semibold">{title}</p>
      {children ? <div className="mx-auto mt-2 max-w-md text-muted">{children}</div> : null}
    </div>
  );
}
