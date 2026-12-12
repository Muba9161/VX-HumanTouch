import Link from 'next/link';
import type { Caller } from '@/server/auth/identity';

export type NavKey = 'pulls' | 'projects' | 'logs' | 'explore' | 'connect' | 'versions' | 'admin';

const NAV: { key: NavKey; label: string; href: string }[] = [
  { key: 'pulls', label: 'Pull requests', href: '/pulls' },
  { key: 'projects', label: 'Projects', href: '/vorldx/projects' },
  { key: 'logs', label: 'Daily logs', href: '/vorldx/logs' },
  { key: 'explore', label: 'Explore', href: '/explore/repos' },
];

/** The portal's dark navigation bar, as on Forgejo's own pages. */
export function SiteHeader({
  caller,
  current,
  title,
}: {
  caller: Caller | null;
  current?: NavKey;
  title?: string;
}) {
  const initial = (caller?.fullName || caller?.login || '?').charAt(0).toUpperCase();
  return (
    <header className="bg-nav text-nav-text">
      <div className="mx-auto flex min-h-14 max-w-6xl items-center gap-2 px-3 sm:px-4">
        <Link
          href="/"
          className="flex shrink-0 items-center rounded-md py-2 pr-2"
          aria-label="VorldX Human Touch home"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- a fixed-size brand SVG */}
          <img
            src="/vorldx/brand/logo-horizontal-on-dark.svg"
            alt="VorldX Human Touch"
            width={148}
            height={32}
            className="h-8 w-auto"
          />
        </Link>
        {title ? <span className="hidden text-[15px] font-semibold sm:inline">{title}</span> : null}
        <nav aria-label="Main" className="-mx-1 flex min-w-0 flex-1 overflow-x-auto">
          {title
            ? null
            : NAV.map((item) => (
                <Link
                  key={item.key}
                  href={item.href}
                  aria-current={current === item.key ? 'page' : undefined}
                  className={`flex min-h-11 shrink-0 items-center rounded-md px-3 text-[15px] hover:bg-nav-hover ${current === item.key ? 'font-semibold underline decoration-2 underline-offset-8' : ''}`}
                >
                  {item.label}
                </Link>
              ))}
        </nav>
        {caller ? (
          <details className="relative shrink-0">
            <summary
              className="flex size-11 cursor-pointer list-none items-center justify-center rounded-full bg-primary text-[15px] font-semibold text-on-primary [&::-webkit-details-marker]:hidden"
              aria-label={`Account menu for ${caller.fullName}`}
            >
              {initial}
            </summary>
            <div className="vx-card absolute right-0 z-20 mt-2 w-60 p-2 text-text shadow-lg">
              <p className="px-3 py-2 text-sm">
                Signed in as <strong>{caller.login}</strong>
              </p>
              <Link href="/connect" className="block rounded-md px-3 py-2 hover:bg-hover">
                Connect a project
              </Link>
              <a
                href="/user/settings/appearance"
                className="block rounded-md px-3 py-2 hover:bg-hover"
              >
                Light or dark theme
              </a>
              {caller.isExec ? (
                <Link href="/admin/vorldx" className="block rounded-md px-3 py-2 hover:bg-hover">
                  Admin console
                </Link>
              ) : null}
              <form action="/vorldx/auth/logout" method="post">
                <button
                  type="submit"
                  className="block w-full rounded-md px-3 py-2 text-left hover:bg-hover"
                >
                  Sign out of these pages
                </button>
              </form>
            </div>
          </details>
        ) : (
          <Link href="/vorldx/auth/login" className="vx-btn vx-btn-sm vx-btn-primary shrink-0">
            Sign in
          </Link>
        )}
      </div>
    </header>
  );
}
