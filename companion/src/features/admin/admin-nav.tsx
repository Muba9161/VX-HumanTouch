'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export interface AdminNavItem {
  label: string;
  href: string;
  /** Links into Forgejo's own pages open as normal links. */
  external?: boolean;
}

/** Canvas: the Site administration menu. */
export function AdminNav({ items }: { items: AdminNavItem[] }) {
  const pathname = usePathname();
  const isCurrent = (href: string) =>
    href === '/admin/vorldx' ? pathname === href : pathname.startsWith(href);
  return (
    <nav
      aria-label="Site administration"
      className="-mx-1 flex gap-1 overflow-x-auto lg:mx-0 lg:flex-col lg:overflow-visible"
    >
      {items.map((item) => {
        const current = !item.external && isCurrent(item.href);
        const cls = `flex min-h-11 shrink-0 items-center rounded-lg px-3 text-[15px] no-underline ${current ? 'bg-primary-soft font-semibold text-text' : 'text-muted hover:bg-hover hover:text-text'}`;
        return item.external ? (
          <a key={item.href} href={item.href} className={cls}>
            {item.label}
          </a>
        ) : (
          <Link
            key={item.href}
            href={item.href}
            className={cls}
            aria-current={current ? 'page' : undefined}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
