import type { Metadata } from 'next';
import { Notice } from '@/components/ui/notice';
import { AddEmployee } from '@/features/admin/add-employee';
import { EmployeeTable, type EmployeeRow } from '@/features/admin/employee-table';
import { ImportCsv } from '@/features/admin/import-csv';
import { listDivisionsAdmin, listEmployees } from '@/server/admin/employees';
import { requirePageCaller } from '@/server/auth/guards';
import { getServerEnv } from '@/server/config/env';
import { ago } from '@/server/lib/format';
import { pageErrorMessage } from '@/server/lib/page-error';

export const metadata: Metadata = { title: 'Employees' };
export const dynamic = 'force-dynamic';

export default async function EmployeesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const caller = await requirePageCaller('/admin/vorldx/employees');
  if (!caller.isExec) return null;
  const { status = '' } = await searchParams;
  let rows: EmployeeRow[] = [];
  let divisions: string[] = [];
  let error: string | null = null;
  try {
    const [employees, divs] = await Promise.all([
      listEmployees(caller),
      listDivisionsAdmin(caller),
    ]);
    divisions = divs.filter((d) => !d.archived).map((d) => d.slug);
    rows = employees.map((e) => ({
      username: e.username,
      name: e.name,
      email: e.email,
      divisions: e.divisions,
      maintainer: e.maintainer,
      admin: e.admin,
      status: e.status,
      lastSeen: e.last_login ? ago(new Date(e.last_login)) : 'never',
    }));
  } catch (err) {
    error = pageErrorMessage(err);
  }
  const portal = getServerEnv().VX_PUBLIC_URL;
  return (
    <div className="grid min-h-full grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="flex min-w-0 flex-col gap-3.5 px-4 py-5 sm:p-6">
        <div className="flex items-center gap-2.5">
          <h1 className="vx-h1 flex-1 text-[26px]">
            Employees <span className="font-medium text-muted">{rows.length}</span>
          </h1>
          <ImportCsv />
        </div>
        {error ? <Notice tone="bad">{error}</Notice> : null}
        <EmployeeTable rows={rows} divisions={divisions} portal={portal} initialFilter={status} />
      </div>
      <AddEmployee divisions={divisions} portal={portal} />
    </div>
  );
}
