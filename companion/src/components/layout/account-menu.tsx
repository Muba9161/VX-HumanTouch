import Link from 'next/link';
import type { ReactNode } from 'react';
import type { Caller } from '@/server/auth/identity';

/** A 24-unit outline icon, sized for the menu. */
function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

function Avatar({ initial, size }: { initial: string; size: number }) {
  return (
    <span className="vx-avatar" style={{ width: size, height: size }} aria-hidden="true">
      <span style={{ fontSize: Math.round(size * 0.4) }}>{initial}</span>
    </span>
  );
}

/** The person on the right of the bar: ringed avatar, then a menu card. */
export function AccountMenu({ caller }: { caller: Caller }) {
  const name = caller.fullName || caller.login;
  const initial = name.charAt(0).toUpperCase();
  return (
    <details className="vx-account relative shrink-0">
      <summary
        className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-full py-1 pr-1 pl-1 lg:pr-3 [&::-webkit-details-marker]:hidden"
        aria-label={`Account menu for ${caller.fullName}`}
      >
        <Avatar initial={initial} size={36} />
        <span className="hidden max-w-36 truncate text-sm font-medium lg:inline">{name}</span>
        <svg
          className="vx-chevron hidden text-on-dark-muted transition-transform lg:block"
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </summary>
      <div className="vx-menu">
        <div className="mb-1 flex items-center gap-3 border-b border-line px-3 pt-2 pb-3">
          <Avatar initial={initial} size={40} />
          <div className="min-w-0">
            <p className="truncate font-semibold">{name}</p>
            <p className="truncate text-sm text-muted">
              Signed in as <strong className="font-medium text-text">{caller.login}</strong>
            </p>
          </div>
        </div>
        <Link href="/connect" className="vx-menu-item">
          <Icon>
            <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" />
            <path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />
          </Icon>
          Connect a project
        </Link>
        {caller.isExec ? (
          <Link href="/admin/vorldx" className="vx-menu-item">
            <Icon>
              <path d="M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6l-8-3Z" />
              <path d="m9 12 2 2 4-4" />
            </Icon>
            Admin console
          </Link>
        ) : null}
        <a href="/user/settings/appearance" className="vx-menu-item">
          <Icon>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
          </Icon>
          Light or dark theme
        </a>
        <form action="/vorldx/auth/logout" method="post" className="mt-1 border-t border-line pt-1">
          <button type="submit" className="vx-menu-item cursor-pointer">
            <Icon>
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <path d="m16 17 5-5-5-5M21 12H9" />
            </Icon>
            Sign out of these pages
          </button>
        </form>
      </div>
    </details>
  );
}
