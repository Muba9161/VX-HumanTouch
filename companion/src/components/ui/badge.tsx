import type { ReactNode } from 'react';

export type Tone = 'primary' | 'ok' | 'warn' | 'bad' | 'accent' | 'neutral' | 'secondary';

const TONES: Record<Tone, string> = {
  primary: 'bg-primary-soft text-primary',
  ok: 'bg-ok-soft text-ok',
  warn: 'bg-warn-soft text-warn',
  bad: 'bg-bad-soft text-bad',
  accent: 'bg-accent-soft text-accent',
  neutral: 'bg-strong text-muted',
  secondary: 'bg-secondary-soft text-secondary',
};

export function Badge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONES[tone]}`}
    >
      {children}
    </span>
  );
}

/** Daily report states (canvas: Daily logs in the hub). */
export const REPORT_TONE: Record<string, Tone> = {
  'On track': 'ok',
  Blocked: 'bad',
  'Quiet day': 'primary',
  'No report': 'neutral',
};

const DOT: Record<'ok' | 'warn' | 'bad' | 'neutral', string> = {
  ok: 'bg-ok',
  warn: 'bg-warn',
  bad: 'bg-bad',
  neutral: 'bg-neutral',
};

export function Dot({ level, label }: { level: keyof typeof DOT; label?: string }) {
  return (
    <span
      className={`vx-dot ${DOT[level]}`}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    />
  );
}
