import Link from 'next/link';
import type { Caller } from '@/server/auth/identity';

export type NavKey = 'pulls' | 'projects' | 'logs' | 'explore' | 'connect' | 'versions' | 'admin';

const NAV: { key: NavKey; label: string; href: string }[] = [
  { key: 'pulls', label: 'Pull requests', href: '/pulls' },
  { key: 'projects', label: 'Projects', href: '/vorldx/projects' },
  { key: 'logs', label: 'Daily logs', href: '/vorldx/logs' },
  { key: 'explore', label: 'Explore', href: '/explore/repos' },
];

/** The portal's navigation bar (artifact: 56 px, dark, logo then links, the person on the right). */
export function SiteHeader({
  caller,
  current,
  admin = false,
}: {
  caller: Caller | null;
  current?: NavKey;
  /** Site administration pages show their pill instead of the links. */
  admin?: boolean;
}) {
  const initial = (caller?.fullName || caller?.login || '?').charAt(0).toUpperCase();
  return (
    <header className="flex h-14 flex-none items-center gap-3 bg-nav px-4 text-nav-text sm:gap-[22px] sm:px-7">
      <Link href="/" className="flex shrink-0 items-center" aria-label="VorldX Human Touch home">
        {/* eslint-disable-next-line @next/next/no-img-element -- a fixed-size brand SVG */}
        <img
          src="/vorldx/brand/logo-horizontal-on-dark.svg"
          alt="VorldX Human Touch"
          width={132}
          height={32}
          className="h-8 w-[132px] object-contain object-left"
        />
      </Link>
      {admin ? (
        <span className="rounded-full bg-bad-soft px-2.5 py-0.5 text-[13px] font-semibold text-bad">
          Site administration
        </span>
      ) : (
        <nav aria-label="Main" className="flex min-w-0 flex-1 gap-1 overflow-x-auto sm:gap-[22px]">
          {NAV.map((item) => (
            <Link
              key={item.key}
              href={item.href}
              aria-current={current === item.key ? 'page' : undefined}
              className={`flex min-h-11 shrink-0 items-center px-1 text-[15px] text-nav-text no-underline hover:opacity-80 ${current === item.key ? 'font-semibold' : 'font-medium'}`}
            >
              {item.label}
            </Link>
          ))}
        </nav>
      )}
      {admin ? <div className="flex-1" /> : null}
      {caller ? (
        <details className="relative shrink-0">
          <summary
            className="flex size-11 cursor-pointer list-none items-center justify-center [&::-webkit-details-marker]:hidden"
            aria-label={`Account menu for ${caller.fullName}`}
          >
            <span className="flex size-[34px] items-center justify-center rounded-full bg-primary text-sm font-semibold text-on-primary">
              {initial}
            </span>
          </summary>
          <div className="vx-card absolute right-0 z-20 mt-1 w-64 p-2 text-text shadow-lg">
            <p className="px-3 py-2 text-sm text-muted">
              Signed in as <strong className="text-text">{caller.login}</strong>
            </p>
            <Link href="/connect" className="block rounded-lg px-3 py-2.5 hover:bg-hover">
              Connect a project
            </Link>
            {caller.isExec ? (
              <Link href="/admin/vorldx" className="block rounded-lg px-3 py-2.5 hover:bg-hover">
                Admin console
              </Link>
            ) : null}
            <a
              href="/user/settings/appearance"
              className="block rounded-lg px-3 py-2.5 hover:bg-hover"
            >
              Light or dark theme
            </a>
            <form action="/vorldx/auth/logout" method="post">
              <button
                type="submit"
                className="block w-full rounded-lg px-3 py-2.5 text-left hover:bg-hover"
              >
                Sign out of these pages
              </button>
            </form>
          </div>
        </details>
      ) : (
        <Link
          href="/vorldx/auth/login"
          className="flex min-h-11 shrink-0 items-center rounded-lg border border-white/25 px-[18px] text-[15px] font-medium text-nav-text no-underline hover:bg-nav-hover"
        >
          Sign in
        </Link>
      )}
    </header>
  );
}
