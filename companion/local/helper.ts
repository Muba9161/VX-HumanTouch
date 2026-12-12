import { readFileSync, rmSync, statfsSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { LOCAL, api, apiAll, apiOrNull, mintToken, newPassword, teamByName } from './forgejo';

/**
 * The root helper for local development. On the server the companion asks
 * scripts/host-helper.sh (as root) to run vorldx-hub; here this answers the
 * same requests, one JSON line in and one out, against the local Forgejo, so
 * the admin console and connect codes work on this computer. Backups and
 * restores exist only on the server.
 */

interface HelperRequest {
  cmd: string;
  args?: string[];
  opts?: Record<string, unknown>;
  actor?: string;
}
interface HelperResult {
  ok: boolean;
  exit: number;
  stdout: string;
  stderr: string;
}

const ok = (out: unknown): HelperResult => ({
  ok: true,
  exit: 0,
  stdout: typeof out === 'string' ? out : JSON.stringify(out),
  stderr: '',
});
const refuse = (message: string, exit = 64): HelperResult => ({
  ok: false,
  exit,
  stdout: '',
  stderr: message,
});

const USER = /^[A-Za-z0-9][A-Za-z0-9._-]{0,38}$/;
const SLUG = /^(?:[a-z0-9][a-z0-9-]{0,48}[a-z0-9]|[a-z0-9])$/;
const MAP_FILE = '_system/project-repo-map.json';

interface ForgejoUser {
  login: string;
  full_name: string;
  email: string;
  is_admin: boolean;
  prohibit_login: boolean;
  last_login: string;
}

function tempPassword(): string {
  const p = newPassword();
  return `Tmp-${p.slice(0, 4)}-${p.slice(4, 8)}-${p.slice(8, 12)}`;
}

export function startLocalHelper(adminToken: string): Promise<net.Server> {
  const t = adminToken;
  const hub = `/repos/${LOCAL.org}/${LOCAL.hubRepo}`;

  const user = (name: string) =>
    apiOrNull<ForgejoUser>(t, 'GET', `/users/${encodeURIComponent(name)}`);
  /** The super admin, the sync bot and site admins are never changed from the console. */
  const isProtected = async (name: string) => {
    if ([LOCAL.admin.user, LOCAL.bot.user].includes(name.toLowerCase())) return true;
    const found = await apiOrNull<ForgejoUser[]>(
      t,
      'GET',
      `/admin/users?login_name=${encodeURIComponent(name)}`,
    );
    return Boolean(found?.find((u) => u.login === name)?.is_admin);
  };
  const members = async (team: string) => {
    const found = await teamByName(t, team);
    return found
      ? (await apiAll<{ login: string }>(t, `/teams/${found.id}/members`)).map((m) => m.login)
      : [];
  };
  const joinTeam = async (team: string, name: string) => {
    const found = await teamByName(t, team);
    if (!found) throw new Error(`Team ${team} does not exist.`);
    await api(t, 'PUT', `/teams/${found.id}/members/${encodeURIComponent(name)}`);
  };
  const divisionTeams = async () =>
    (
      await apiAll<{ id: number; name: string; description: string }>(t, `/orgs/${LOCAL.org}/teams`)
    ).filter((x) => x.name.startsWith('div-'));
  const readFile = async (filePath: string, ref = 'main') => {
    const res = await fetch(
      `${LOCAL.forgejoUrl}/api/v1${hub}/raw/${filePath.split('/').map(encodeURIComponent).join('/')}?ref=${ref}`,
      {
        headers: { authorization: `token ${t}` },
      },
    );
    return res.ok ? res.text() : null;
  };
  const fileSha = async (filePath: string, ref = 'main') =>
    (
      await apiOrNull<{ sha: string }>(
        t,
        'GET',
        `${hub}/contents/${filePath.split('/').map(encodeURIComponent).join('/')}?ref=${ref}`,
      )
    )?.sha;

  async function listUsers() {
    const [users, maint, divs] = await Promise.all([
      apiAll<ForgejoUser>(t, '/admin/users'),
      members('Knowledge-Maintainers'),
      divisionTeams(),
    ]);
    const divOf = new Map<string, string[]>();
    for (const d of divs) {
      for (const m of await apiAll<{ login: string }>(t, `/teams/${d.id}/members`)) {
        divOf.set(m.login, [...(divOf.get(m.login) ?? []), d.name.slice(4)]);
      }
    }
    return users
      .filter((u) => u.login !== LOCAL.bot.user)
      .map((u) => {
        const never =
          !u.last_login || u.last_login.startsWith('0001') || u.last_login.startsWith('1970');
        return {
          username: u.login,
          name: u.full_name,
          email: u.email,
          divisions: divOf.get(u.login) ?? [],
          maintainer: maint.includes(u.login),
          admin: u.is_admin,
          last_login: never ? null : u.last_login,
          status: u.is_admin
            ? 'Admin'
            : u.prohibit_login
              ? 'Disabled'
              : never
                ? 'Not signed in'
                : 'Active',
        };
      })
      .sort((a, b) => a.username.localeCompare(b.username));
  }

  async function listDivisions() {
    const tree = await apiOrNull<{ tree: { path: string; type: string }[] }>(
      t,
      'GET',
      `${hub}/git/trees/main?recursive=true&per_page=10000`,
    );
    const files = (tree?.tree ?? []).filter((e) => e.type === 'blob');
    return Promise.all(
      (await divisionTeams()).map(async (d) => {
        const slug = d.name.slice(4);
        return {
          slug,
          name: d.description.replace(/ division\..*$/, '') || slug,
          files: files.filter(
            (f) => f.path.startsWith(`divisions/${slug}/`) && !f.path.endsWith('.gitkeep'),
          ).length,
          members: (await apiAll(t, `/teams/${d.id}/members`)).length,
          archived: false,
        };
      }),
    );
  }

  async function status() {
    const version = await api<{ version: string }>(t, 'GET', '/version');
    const disk = statfsSync(os.homedir());
    return {
      checked_at: new Date().toISOString(),
      local: true,
      site: { http_status: 200, ok: true, cert_days_left: null },
      forgejo: { version: version.version, state: 'active', since: '' },
      database: { forgejo: 'sqlite3', postgres_version: 'local', size: 0 },
      runner: { state: 'not installed locally' },
      companion: { state: 'active' },
      disk: { total: disk.blocks * disk.bsize, used: (disk.blocks - disk.bfree) * disk.bsize },
      memory: { total: os.totalmem(), used: os.totalmem() - os.freemem() },
      smtp: { enabled: false, host: '' },
      backups: { count: 0, last: null },
    };
  }

  /** Commit file changes to the hub: on main, or on a new branch opened as a pull request. */
  async function changeHub(
    message: string,
    files: {
      operation: 'create' | 'update' | 'delete';
      path: string;
      content?: string;
      sha?: string;
    }[],
    branch?: string,
  ) {
    const body = {
      message,
      files: files.map((f) => ({
        ...f,
        content: f.content === undefined ? undefined : Buffer.from(f.content).toString('base64'),
      })),
      ...(branch ? { branch: 'main', new_branch: branch } : { branch: 'main' }),
    };
    await api(t, 'POST', `${hub}/contents`, body);
  }

  async function addDivision(slug: string, name: string) {
    let team = await teamByName(t, `div-${slug}`);
    if (!team) {
      const units = [
        'repo.code',
        'repo.issues',
        'repo.pulls',
        'repo.releases',
        'repo.wiki',
        'repo.projects',
        'repo.packages',
        'repo.actions',
      ];
      team = await api(t, 'POST', `/orgs/${LOCAL.org}/teams`, {
        name: `div-${slug}`,
        description: `${name} division. Reviews for divisions/${slug}/.`,
        permission: 'write',
        includes_all_repositories: false,
        can_create_org_repo: false,
        units_map: Object.fromEntries(units.map((u) => [u, 'write'])),
      });
    }
    await api(t, 'PUT', `/teams/${team!.id}/repos/${LOCAL.org}/${LOCAL.hubRepo}`);
    const files: { operation: 'create' | 'update'; path: string; content: string; sha?: string }[] =
      [];
    if (!(await fileSha(`divisions/${slug}/README.md`))) {
      const tree = await api<{ tree: { path: string; type: string }[] }>(
        t,
        'GET',
        `${hub}/git/trees/main?recursive=true&per_page=10000`,
      );
      for (const f of tree.tree.filter(
        (e) => e.type === 'blob' && e.path.startsWith('_system/DIVISION-TEMPLATE/'),
      )) {
        const text = (await readFile(f.path)) ?? '';
        const rel = f.path.slice('_system/DIVISION-TEMPLATE/'.length);
        files.push({
          operation: 'create',
          path: `divisions/${slug}/${rel}`,
          content: text.replaceAll('{{DIVISION_NAME}}', name).replaceAll('{{DIVISION_SLUG}}', slug),
        });
      }
      const claude = files.find((f) => f.path === `divisions/${slug}/CLAUDE.md`);
      if (claude && !files.some((f) => f.path === `divisions/${slug}/AGENTS.md`))
        files.push({ ...claude, path: `divisions/${slug}/AGENTS.md` });
    }
    const owners = (await readFile('CODEOWNERS')) ?? '';
    if (!owners.split('\n').some((l) => l.startsWith(`divisions/${slug}/.*`))) {
      const line = `${`divisions/${slug}/.*`.padEnd(24)} @${LOCAL.org}/div-${slug} @${LOCAL.org}/Knowledge-Maintainers\n`;
      files.push({
        operation: 'update',
        path: 'CODEOWNERS',
        content: `${owners.replace(/\n?$/, '\n')}${line}`,
        sha: await fileSha('CODEOWNERS'),
      });
    }
    if (files.length) await changeHub(`feat: scaffold division workspace for ${slug}`, files);
    return `Division ${name} is ready: team div-${slug} and divisions/${slug}/.`;
  }

  async function linkProject(
    slug: string,
    url: string,
    host: string,
    by: string,
    division: string,
  ) {
    const raw = (await readFile(MAP_FILE)) ?? '{}';
    const map = JSON.parse(raw) as Record<string, unknown>;
    const entry = {
      host,
      url: host === 'folder' ? '' : url.replace(/\.git$/, ''),
      branch: 'main',
      connected_by: by,
      division,
    };
    const files: { operation: 'create' | 'update'; path: string; content: string; sha?: string }[] =
      [];
    if (JSON.stringify(map[slug]) !== JSON.stringify(entry)) {
      map[slug] = entry;
      files.push({
        operation: (await fileSha(MAP_FILE)) ? 'update' : 'create',
        path: MAP_FILE,
        content: `${JSON.stringify(map, null, 2)}\n`,
        sha: await fileSha(MAP_FILE),
      });
    }
    const readme = `projects/${slug}/project-development-log/README.md`;
    if (!(await fileSha(readme))) {
      files.push({
        operation: 'create',
        path: readme,
        content: readFileSync(
          path.join(LOCAL.repoDir, 'seeds/project-kit/project-development-log/README.md'),
          'utf8',
        ),
      });
    }
    if (!files.length) return { slug, changed: false, pr_number: null, pr_url: null };
    const branch = `projects/register-${slug}`;
    if (await apiOrNull(t, 'GET', `${hub}/branches/${encodeURIComponent(branch)}`))
      await api(t, 'DELETE', `${hub}/branches/${encodeURIComponent(branch)}`);
    const message = `chore: register ${slug} in project-repo-map [skip-sync]`;
    await changeHub(message, files, branch);
    const pr = await api<{ number: number; html_url: string }>(t, 'POST', `${hub}/pulls`, {
      head: branch,
      base: 'main',
      title: message,
      body: `Connects **${slug}** for @${by}${division ? ` (division ${division})` : ''}: adds it to \`${MAP_FILE}\` and creates \`projects/${slug}/\`.`,
    });
    return { slug, changed: true, pr_number: pr.number, pr_url: pr.html_url };
  }

  async function handle(req: HelperRequest): Promise<HelperResult> {
    const a = req.args ?? [];
    const opt = (k: string) => (req.opts?.[k] === undefined ? '' : String(req.opts[k]));
    switch (req.cmd) {
      case 'list-users':
        return ok(await listUsers());
      case 'list-divisions':
        return ok(await listDivisions());
      case 'status':
        return ok(await status());
      case 'list-backups':
        return ok([]);
      case 'backup':
      case 'restore-backup':
        return refuse(
          'Backups run on the server only (vorldx-hub backup); this computer has none.',
        );
      case 'add-user': {
        const [username, email, division = ''] = a;
        if (!USER.test(username ?? '') || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email ?? ''))
          return refuse('Invalid username or email.');
        if (division && !(await teamByName(t, `div-${division}`)))
          return refuse(`No division '${division}'. Create it first.`);
        let password: string | null = null;
        const existing = await user(username);
        if (!existing) {
          password = tempPassword();
          await api(t, 'POST', '/admin/users', {
            username,
            email,
            full_name: opt('name'),
            password,
            must_change_password: true,
            send_notify: false,
            visibility: 'limited',
          });
        }
        await joinTeam('General-Contributors', username);
        if (division) await joinTeam(`div-${division}`, username);
        if (opt('maintainer') === 'true') await joinTeam('Knowledge-Maintainers', username);
        return ok({ username, email, division, created: !existing, password });
      }
      case 'reset-password': {
        const [username] = a;
        if (!USER.test(username ?? '')) return refuse('Invalid username.');
        if (await isProtected(username))
          return refuse(`${username} is managed on the server only.`);
        const password = tempPassword();
        await api(t, 'PATCH', `/admin/users/${encodeURIComponent(username)}`, {
          login_name: username,
          source_id: 0,
          password,
          must_change_password: true,
        });
        return ok({ username, password });
      }
      case 'disable-user': {
        const [username] = a;
        if (await isProtected(username ?? ''))
          return refuse(`${username} is managed on the server only.`);
        await api(t, 'PATCH', `/admin/users/${encodeURIComponent(username)}`, {
          login_name: username,
          source_id: 0,
          prohibit_login: true,
        });
        return ok('');
      }
      case 'make-maintainer':
        await joinTeam('Knowledge-Maintainers', a[0] ?? '');
        return ok('');
      case 'move-user': {
        const [username, division] = a;
        if (!(await teamByName(t, `div-${division}`))) return refuse(`No division '${division}'.`);
        for (const d of await divisionTeams())
          await api(t, 'DELETE', `/teams/${d.id}/members/${encodeURIComponent(username)}`).catch(
            () => undefined,
          );
        await joinTeam(`div-${division}`, username);
        return ok('');
      }
      case 'add-division': {
        const [slug, name] = a;
        if (!SLUG.test(slug ?? '') || !name) return refuse('Invalid division.');
        return ok(await addDivision(slug, name));
      }
      case 'link-project': {
        const [slug, url, host] = a;
        if (!SLUG.test(slug ?? '') || !/^(github|forgejo|folder)$/.test(host ?? ''))
          return refuse('Invalid project.');
        return ok(await linkProject(slug, url ?? '', host, opt('by'), opt('division')));
      }
      case 'unlink-project': {
        const [slug] = a;
        const raw = await readFile(MAP_FILE);
        const map = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
        if (slug in map) {
          delete map[slug];
          await changeHub(`chore: unlink ${slug} from project-repo-map [skip-sync]`, [
            {
              operation: 'update',
              path: MAP_FILE,
              content: `${JSON.stringify(map, null, 2)}\n`,
              sha: await fileSha(MAP_FILE),
            },
          ]);
        }
        return ok(`${slug} no longer syncs; projects/${slug}/ stays in the hub`);
      }
      case 'mint-token': {
        const [kind, name, project] = a;
        if (kind === 'user') {
          if (!USER.test(name ?? '') || !SLUG.test(project ?? ''))
            return refuse('Invalid request.');
          if (await isProtected(name)) return refuse(`No CLI tokens for ${name}.`);
          if ((await user(name))?.prohibit_login) return refuse(`${name} is disabled.`);
          return ok(await mintToken(name, `vorldx-cli-${project}`, LOCAL.workScopes));
        }
        if (kind === 'project' && SLUG.test(name ?? ''))
          return ok(await mintToken(LOCAL.bot.user, `sync-${name}`, LOCAL.workScopes));
        return refuse("mint-token takes 'user' or 'project'.");
      }
      default:
        return refuse(`${req.cmd} runs on the server only.`);
    }
  }

  if (process.platform !== 'win32') rmSync(LOCAL.helperSocket, { force: true });
  const server = net.createServer((socket) => {
    let buffer = '';
    socket.on('data', async (chunk) => {
      buffer += chunk.toString('utf8');
      const end = buffer.indexOf('\n');
      if (end < 0) return;
      let reply: HelperResult;
      try {
        reply = await handle(JSON.parse(buffer.slice(0, end)) as HelperRequest);
      } catch (err) {
        reply = {
          ok: false,
          exit: 70,
          stdout: '',
          stderr: err instanceof Error ? err.message : 'The local helper failed.',
        };
      }
      socket.end(`${JSON.stringify(reply)}\n`);
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', (err: NodeJS.ErrnoException) =>
      reject(
        new Error(
          err.code === 'EADDRINUSE'
            ? 'The local helper is already running (another npm run dev:local is open). Close it first.'
            : `The local helper could not start: ${err.message}`,
        ),
      ),
    );
    server.listen(LOCAL.helperSocket, () => resolve(server));
  });
}
