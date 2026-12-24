import Link from 'next/link';
import type { Caller } from '@/server/auth/identity';
import { AccountMenu } from './account-menu';

export type NavKey = 'pulls' | 'projects' | 'logs' | 'explore' | 'connect' | 'versions' | 'admin';

const NAV: { key: NavKey; label: string; href: string }[] = [
  { key: 'pulls', label: 'Pull requests', href: '/pulls' },
  { key: 'projects', label: 'Projects', href: '/vorldx/projects' },
  { key: 'logs', label: 'Daily logs', href: '/vorldx/logs' },
  { key: 'explore', label: 'Explore', href: '/explore/repos' },
];

/**
 * The portal's navigation bar (styles in styles/header.css): the logo, the
 * links as pills in a glass track and the person on the right. On a phone the
 * links take a second row of their own, so nothing is squeezed.
 */
export function SiteHeader({
  caller,
  current,
  admin = false,
}: {
  caller: Caller | null;
  current?: NavKey;
  /** Site administration pages show their chip instead of the links. */
  admin?: boolean;
}) {
  return (
    <header className="vx-header flex-none">
      <div
        className={`flex items-center gap-x-3 gap-y-2 px-4 py-2 sm:min-h-15 sm:flex-nowrap sm:gap-x-6 sm:px-7 ${admin ? 'flex-nowrap' : 'flex-wrap'}`}
      >
        <Link
          href="/"
          className="flex min-h-11 shrink-0 items-center"
          aria-label="VorldX Human Touch home"
        >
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
          <span className="vx-header-chip">
            <span className="sm:hidden">Admin</span>
            <span className="hidden sm:inline">Site administration</span>
          </span>
        ) : null}
        <div className="flex-1" />
        {!admin ? (
          <nav
            aria-label="Main"
            className="vx-nav-track order-last w-full sm:order-none sm:w-auto sm:min-w-0 sm:shrink"
          >
            {NAV.map((item) => (
              <Link
                key={item.key}
                href={item.href}
                aria-current={current === item.key ? 'page' : undefined}
                className="vx-nav-link"
              >
                {item.label}
              </Link>
            ))}
          </nav>
        ) : null}
        {!admin ? <div className="hidden flex-1 sm:block" /> : null}
        {caller && !admin && current !== 'connect' ? (
          <Link href="/connect" className="vx-header-cta hidden lg:inline-flex">
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
            Connect
          </Link>
        ) : null}
        {caller ? (
          <AccountMenu caller={caller} />
        ) : (
          <Link href="/vorldx/auth/login" className="vx-header-signin shrink-0">
            Sign in
          </Link>
        )}
      </div>
    </header>
  );
}
