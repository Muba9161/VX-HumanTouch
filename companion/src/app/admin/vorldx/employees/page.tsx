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
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">
          Employees <span className="text-muted">{rows.length}</span>
        </h1>
        <ImportCsv />
      </div>
      {error ? <Notice tone="bad">{error}</Notice> : null}
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <EmployeeTable rows={rows} divisions={divisions} portal={portal} initialFilter={status} />
        <AddEmployee divisions={divisions} portal={portal} />
      </div>
    </div>
  );
}
