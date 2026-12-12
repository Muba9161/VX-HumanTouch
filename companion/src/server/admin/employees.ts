import { z } from 'zod';
import { audit } from '@/server/audit';
import { requireExec, type Caller } from '@/server/auth/identity';
import { runHelper, runHelperJson } from '@/server/host/helper';
import { ValidationError } from '@/server/lib/http';
import { parseOrThrow, slugSchema, str, usernameSchema } from '@/server/lib/validation';

/** Employees page of the admin console: the same work as vorldx-hub's People commands. */

export interface Employee {
  username: string;
  name: string;
  email: string;
  divisions: string[];
  maintainer: boolean;
  admin: boolean;
  last_login: string | null;
  status: 'Admin' | 'Active' | 'Not signed in' | 'Disabled';
}

export interface Division {
  slug: string;
  name: string;
  files: number;
  members: number;
  archived: boolean;
}

export async function listEmployees(caller: Caller): Promise<Employee[]> {
  requireExec(caller);
  return runHelperJson<Employee[]>({ cmd: 'list-users', actor: caller.login });
}

export async function listDivisionsAdmin(caller: Caller): Promise<Division[]> {
  requireExec(caller);
  return runHelperJson<Division[]>({ cmd: 'list-divisions', actor: caller.login });
}

/** "Ritu Sharma" + "ritu@vorldx.com" -> "ritu" (canvas: "Username will be: ritu"). */
export function suggestUsername(fullName: string, email: string): string {
  const fromEmail = email.split('@')[0] ?? '';
  const base = fromEmail || fullName.split(/\s+/)[0] || '';
  return base
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '')
    .replace(/^[._-]+/, '')
    .slice(0, 39);
}

const addSchema = z.object({
  name: z.string().trim().min(1, 'Enter the full name.').max(80),
  email: z.email('Enter a work email.').max(120),
  username: usernameSchema,
  division: z.union([slugSchema, z.literal('')]),
  maintainer: z.boolean(),
});

export interface AddedEmployee {
  username: string;
  email: string;
  division: string;
  created: boolean;
  password: string | null;
}

export async function addEmployee(
  caller: Caller,
  body: Record<string, unknown>,
): Promise<AddedEmployee> {
  requireExec(caller);
  const name = str(body.name).trim();
  const email = str(body.email).trim().toLowerCase();
  const input = parseOrThrow(addSchema, {
    name,
    email,
    username: str(body.username).trim() || suggestUsername(name, email),
    division: str(body.division),
    maintainer:
      body.maintainer === true || str(body.maintainer) === 'on' || str(body.maintainer) === 'true',
  });
  const added = await runHelperJson<AddedEmployee>({
    cmd: 'add-user',
    args: input.division
      ? [input.username, input.email, input.division]
      : [input.username, input.email],
    opts: { name: input.name, maintainer: input.maintainer },
    actor: caller.login,
  });
  await audit(caller.login, 'add-user', input.username, {
    division: input.division,
    maintainer: input.maintainer,
    created: added.created,
  });
  return added;
}

export interface ImportRow {
  line: number;
  username: string;
  result: 'created' | 'exists' | 'failed';
  password: string | null;
  message: string;
}

const MAX_IMPORT_ROWS = 200;

/** CSV rows "username,email,division[,full name]" (header optional), one account each. */
export async function importEmployees(caller: Caller, csv: string): Promise<ImportRow[]> {
  requireExec(caller);
  const rows = csv
    .split(/\r?\n/)
    .map((line, i) => ({
      line: i + 1,
      cells: line.split(',').map((c) => c.trim().replace(/^"|"$/g, '')),
    }))
    .filter((r) => r.cells.some(Boolean) && !/^username$/i.test(r.cells[0] ?? ''));
  if (!rows.length)
    throw new ValidationError('The file has no rows. Use username,email,division per line.');
  if (rows.length > MAX_IMPORT_ROWS)
    throw new ValidationError(`Import at most ${MAX_IMPORT_ROWS} people at a time.`);
  const out: ImportRow[] = [];
  for (const { line, cells } of rows) {
    const [username = '', email = '', division = '', name = ''] = cells;
    try {
      const added = await addEmployee(caller, {
        username,
        email,
        division,
        name: name || username,
      });
      out.push({
        line,
        username: added.username,
        result: added.created ? 'created' : 'exists',
        password: added.password,
        message: '',
      });
    } catch (err) {
      out.push({
        line,
        username,
        result: 'failed',
        password: null,
        message: err instanceof Error ? err.message : 'Failed.',
      });
    }
  }
  return out;
}

const actionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('reset-password'), username: usernameSchema }),
  z.object({ action: z.literal('disable-user'), username: usernameSchema }),
  z.object({ action: z.literal('make-maintainer'), username: usernameSchema }),
  z.object({ action: z.literal('move-user'), username: usernameSchema, division: slugSchema }),
]);

/** One of the row buttons on the Employees page. */
export async function employeeAction(caller: Caller, body: Record<string, unknown>) {
  requireExec(caller);
  const input = parseOrThrow(actionSchema, {
    action: str(body.action),
    username: str(body.username),
    division: str(body.division),
  });
  if (
    input.username.toLowerCase() === caller.login.toLowerCase() &&
    input.action === 'disable-user'
  ) {
    throw new ValidationError('You cannot disable your own account here.');
  }
  if (input.action === 'reset-password') {
    const result = await runHelperJson<{ username: string; password: string }>({
      cmd: 'reset-password',
      args: [input.username],
      actor: caller.login,
    });
    await audit(caller.login, 'reset-password', input.username);
    return {
      username: result.username,
      password: result.password,
      message: `New temporary password for ${result.username}.`,
    };
  }
  const args = input.action === 'move-user' ? [input.username, input.division] : [input.username];
  await runHelper({ cmd: input.action, args, actor: caller.login });
  await audit(
    caller.login,
    input.action,
    input.username,
    input.action === 'move-user' ? { division: input.division } : {},
  );
  const done = {
    'disable-user': `${input.username} can no longer sign in. Everything they made is kept.`,
    'make-maintainer': `${input.username} is now a Knowledge-Maintainer.`,
    'move-user': `${input.username} moved to ${input.action === 'move-user' ? input.division : ''}.`,
  } as const;
  return { username: input.username, password: null, message: done[input.action] };
}

const divisionSchema = z.object({
  slug: slugSchema,
  name: z.string().trim().min(1, "Enter the division's name.").max(80),
});

export async function addDivision(caller: Caller, body: Record<string, unknown>) {
  requireExec(caller);
  const input = parseOrThrow(divisionSchema, {
    slug: str(body.slug).toLowerCase(),
    name: str(body.name),
  });
  await runHelper({ cmd: 'add-division', args: [input.slug, input.name], actor: caller.login });
  await audit(caller.login, 'add-division', input.slug, { name: input.name });
  return {
    slug: input.slug,
    message: `Division ${input.name} is ready: team div-${input.slug} and divisions/${input.slug}/.`,
  };
}
