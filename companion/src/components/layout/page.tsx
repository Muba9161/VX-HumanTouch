import type { ReactNode } from 'react';
import type { Caller } from '@/server/auth/identity';
import { SiteHeader, type NavKey } from './site-header';

/** A companion page: the portal header and a centred main column. */
export function Page({
  caller,
  current,
  width = 'max-w-6xl',
  children,
}: {
  caller: Caller | null;
  current?: NavKey;
  width?: string;
  children: ReactNode;
}) {
  return (
    <>
      <SiteHeader caller={caller} current={current} />
      <main id="main" className={`mx-auto w-full ${width} px-3 py-6 sm:px-4 sm:py-8`}>
        {children}
      </main>
    </>
  );
}

export function PageTitle({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-6">
      <h1 className="text-2xl font-semibold tracking-tight text-text sm:text-[28px]">{title}</h1>
      {children ? <div className="mt-1 text-muted">{children}</div> : null}
    </div>
  );
}
