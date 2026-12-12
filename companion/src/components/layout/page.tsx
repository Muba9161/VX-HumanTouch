import type { ReactNode } from 'react';
import type { Caller } from '@/server/auth/identity';
import { SiteHeader, type NavKey } from './site-header';

/**
 * A companion page as in the artifact: the navigation bar, then the content
 * across the full width with 40 px sides on a desktop (16 px on a phone).
 */
export function Page({
  caller,
  current,
  narrow = false,
  children,
}: {
  caller: Caller | null;
  current?: NavKey;
  /** For short forms and messages: keep the column readable. */
  narrow?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader caller={caller} current={current} />
      <main
        id="main"
        className={`flex w-full flex-1 flex-col gap-4 px-4 py-5 sm:px-10 sm:py-6 ${narrow ? 'max-w-3xl' : ''}`}
      >
        {children}
      </main>
    </div>
  );
}

/** Heading block: the title (Space Grotesk) and a line under it, with actions on the right. */
export function PageTitle({
  title,
  eyebrow,
  children,
  actions,
}: {
  title: ReactNode;
  /** Small line above the title, e.g. a breadcrumb or a file name. */
  eyebrow?: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:gap-4">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {eyebrow ? <div className="text-sm text-muted">{eyebrow}</div> : null}
        <h1 className="vx-h1 break-words">{title}</h1>
        {children ? <div className="text-sm text-muted">{children}</div> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}
