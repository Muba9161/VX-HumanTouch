import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { SiteHeader } from '@/components/layout/site-header';
import { Forbidden } from '@/components/ui/forbidden';
import { AdminNav, type AdminNavItem } from '@/features/admin/admin-nav';
import { requirePageCaller } from '@/server/auth/guards';
import { getServerEnv, hubRepoFullName } from '@/server/config/env';

export const metadata: Metadata = {
  title: {
    default: 'Site administration · VorldX Human Touch',
    template: '%s · Site administration · VorldX Human Touch',
  },
};
export const dynamic = 'force-dynamic';

/** The admin console: Executive-Admins only (checked again by every API call). */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const caller = await requirePageCaller('/admin/vorldx');
  const env = getServerEnv();
  const hub = hubRepoFullName(env);
  const items: AdminNavItem[] = [
    { label: 'Overview', href: '/admin/vorldx' },
    { label: 'Employees', href: '/admin/vorldx/employees' },
    { label: 'Divisions & teams', href: `/org/${env.VX_ORG}/teams`, external: true },
    { label: 'Connected projects', href: '/admin/vorldx/projects' },
    { label: 'Pull requests', href: `/${hub}/pulls`, external: true },
    { label: 'Runners', href: `/${hub}/actions`, external: true },
    { label: 'Backups & system', href: '/admin/vorldx/system' },
    { label: 'Command line', href: '/admin/vorldx/cli' },
  ];
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader caller={caller} current="admin" admin />
      <div className="grid flex-1 grid-cols-1 lg:grid-cols-[230px_minmax(0,1fr)]">
        <aside className="border-b border-line bg-raised px-3 py-2 lg:border-b-0 lg:border-r lg:py-[18px]">
          {caller.isExec ? <AdminNav items={items} /> : null}
        </aside>
        <main id="main" className="min-w-0">
          {caller.isExec ? (
            children
          ) : (
            <div className="p-6">
              <Forbidden who="Executive-Admins" />
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
