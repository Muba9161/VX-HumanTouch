import {
  cpSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
  copyFileSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  LOCAL,
  api,
  apiAll,
  apiOrNull,
  forgejoCli,
  mintToken,
  newPassword,
  run,
  saveState,
  teamByName,
  tokenWorks,
  type LocalState,
} from './forgejo';

/**
 * The local Forgejo's first setup, the same steps as deploy/bootstrap.sh:
 * super admin, sync bot, organisation, teams, the three repositories with
 * their real starting content from seeds/, protection, labels, the companion's
 * sign-in app and the label webhook. Every step checks before it creates.
 */

const UNITS = [
  'repo.code',
  'repo.issues',
  'repo.pulls',
  'repo.releases',
  'repo.wiki',
  'repo.projects',
  'repo.packages',
  'repo.actions',
];

const log = (msg: string) => console.log(`  ${msg}`);

async function userExists(name: string): Promise<boolean> {
  const out = await forgejoCli(['admin', 'user', 'list']);
  return out
    .split('\n')
    .slice(1)
    .some((line) => line.trim().split(/\s+/)[1] === name);
}

async function ensureTeam(
  token: string,
  name: string,
  permission: 'admin' | 'write',
  all: boolean,
  description: string,
) {
  const body = {
    name,
    description,
    permission,
    includes_all_repositories: all,
    can_create_org_repo: permission === 'admin',
    units_map: Object.fromEntries(UNITS.map((u) => [u, permission])),
  };
  const existing = await teamByName(token, name);
  return existing
    ? api<{ id: number }>(token, 'PATCH', `/teams/${existing.id}`, body)
    : api<{ id: number }>(token, 'POST', `/orgs/${LOCAL.org}/teams`, body);
}

async function ensureRepo(token: string, name: string, description: string) {
  const target = `/repos/${LOCAL.org}/${name}`;
  if (!(await apiOrNull(token, 'GET', target))) {
    await api(token, 'POST', `/orgs/${LOCAL.org}/repos`, {
      name,
      description,
      private: true,
      auto_init: false,
      default_branch: 'main',
    });
    log(`${name}: created`);
  }
  await api(token, 'PATCH', target, {
    description,
    private: true,
    default_branch: 'main',
    default_merge_style: 'squash',
    default_delete_branch_after_merge: true,
    allow_squash_merge: true,
    allow_merge_commits: true,
    allow_rebase: false,
    allow_rebase_explicit: false,
    has_pull_requests: true,
  });
}

/** Copy SRC into DEST and give every CLAUDE.md an identical AGENTS.md (scripts/lib/kit.sh seed_copy). */
function seedCopy(src: string, dest: string): void {
  cpSync(src, dest, { recursive: true });
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const full = path.join(dir, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (entry === 'CLAUDE.md') copyFileSync(full, path.join(dir, 'AGENTS.md'));
    }
  };
  walk(dest);
}

/** The project starter template (scripts/lib/kit.sh kit_assemble_template). */
function assembleTemplate(dest: string): void {
  const seeds = path.join(LOCAL.repoDir, 'seeds');
  const kit = path.join(seeds, 'project-kit');
  for (const dir of ['.vorldx', '.forgejo/workflows', '.github/workflows'])
    mkdirSync(path.join(dest, dir), { recursive: true });
  copyFileSync(
    path.join(seeds, 'project-starter-template/README.md'),
    path.join(dest, 'README.md'),
  );
  cpSync(path.join(kit, 'shared-knowledge-hub'), path.join(dest, 'shared-knowledge-hub'), {
    recursive: true,
  });
  cpSync(path.join(kit, 'project-development-log'), path.join(dest, 'project-development-log'), {
    recursive: true,
  });
  copyFileSync(
    path.join(kit, 'config.example.json'),
    path.join(dest, '.vorldx/config.example.json'),
  );
  for (const host of ['forgejo', 'github']) {
    for (const f of readdirSync(path.join(kit, 'workflows', host))) {
      copyFileSync(path.join(kit, 'workflows', host, f), path.join(dest, `.${host}/workflows`, f));
    }
  }
  copyFileSync(path.join(kit, 'gitattributes-lfs.txt'), path.join(dest, '.gitattributes'));
  const rules = `# Project rules for AI assistants\n\n${readFileSync(path.join(kit, 'ai-rules.md'), 'utf8')}`;
  writeFileSync(path.join(dest, 'CLAUDE.md'), rules);
  writeFileSync(path.join(dest, 'AGENTS.md'), rules);
}

/** First content of an empty repository, pushed as the super admin. */
async function seedIfEmpty(
  token: string,
  repo: string,
  build: (dir: string) => void,
  message: string,
): Promise<void> {
  if (await apiOrNull(token, 'GET', `/repos/${LOCAL.org}/${repo}/branches/main`)) return;
  const dir = mkdtempSync(path.join(os.tmpdir(), 'vx-seed-'));
  try {
    build(dir);
    // The token reaches git through its environment, never the command line.
    const env = {
      ...process.env,
      GIT_TERMINAL_PROMPT: '0',
      GIT_CONFIG_COUNT: '1',
      GIT_CONFIG_KEY_0: 'http.extraHeader',
      GIT_CONFIG_VALUE_0: `Authorization: token ${token}`,
    };
    const git = (...args: string[]) => run('git', ['-C', dir, ...args], env);
    await git('init', '--quiet', '--initial-branch=main');
    await git('-c', 'core.autocrlf=false', 'add', '-A');
    await git(
      '-c',
      `user.name=${LOCAL.admin.user}`,
      '-c',
      `user.email=${LOCAL.admin.email}`,
      'commit',
      '--quiet',
      '-m',
      message,
    );
    await git(
      'push',
      '--quiet',
      `${LOCAL.forgejoUrl}/${LOCAL.org}/${repo}.git`,
      'HEAD:refs/heads/main',
    );
    log(`${repo}: seeded`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function protect(token: string, repo: string, extra: Record<string, unknown>) {
  const body = {
    enable_push: true,
    enable_push_whitelist: true,
    push_whitelist_teams: ['Executive-Admins'],
    push_whitelist_deploy_keys: false,
    enable_merge_whitelist: true,
    merge_whitelist_teams: ['Knowledge-Maintainers', 'Executive-Admins'],
    required_approvals: 1,
    enable_approvals_whitelist: true,
    approvals_whitelist_teams: ['Knowledge-Maintainers', 'Executive-Admins'],
    block_on_rejected_reviews: true,
    block_on_outdated_branch: true,
    dismiss_stale_approvals: false,
    require_signed_commits: false,
    ...extra,
  };
  const target = `/repos/${LOCAL.org}/${repo}/branch_protections`;
  if (await apiOrNull(token, 'GET', `${target}/main`))
    await api(token, 'PATCH', `${target}/main`, body);
  else await api(token, 'POST', target, { ...body, rule_name: 'main' });
}

const LABELS: [string, string, string][] = [
  ['Needs review', '#1d4fd8', 'Waiting for a maintainer to look at it.'],
  [
    'Changes requested',
    '#8a5a00',
    'The reviewer asked for edits. The author updates the same pull request.',
  ],
  [
    'Conflict',
    '#a3123a',
    'Someone else changed the same lines first. It must be fixed before merging.',
  ],
  ['Approved', '#1a7f5a', 'Ready. A maintainer can merge it.'],
  ['Sync', '#5b3fc4', 'Opened automatically from a connected project.'],
  ['Merged', '#4a5874', 'Live on main. The branch is cleaned up.'],
];

export interface BootstrapResult {
  state: LocalState;
  /** Set on the first run only: the local super admin's password. */
  newAdminPassword?: string;
}

export async function bootstrap(
  state: LocalState,
  publicUrl: string,
  webhookSecret: string,
  companionPort: number,
): Promise<BootstrapResult> {
  let newAdminPassword: string | undefined;

  // 1. Super admin and its API token (local only; the companion never sees it).
  if (!(await userExists(LOCAL.admin.user))) {
    const password = newPassword();
    await forgejoCli([
      'admin',
      'user',
      'create',
      '--admin',
      '--username',
      LOCAL.admin.user,
      '--email',
      LOCAL.admin.email,
      '--password',
      password,
      '--must-change-password=false',
    ]);
    state.adminPassword = password;
    newAdminPassword = password;
    log(`super admin ${LOCAL.admin.user}: created`);
  }
  if (!(await tokenWorks(state.adminToken)))
    state.adminToken = await mintToken(LOCAL.admin.user, 'local-setup', 'all');
  const token = state.adminToken!;

  // 2. Sync bot (not an admin) and its token: the companion's KNOWLEDGE_HUB_TOKEN.
  if (!(await userExists(LOCAL.bot.user))) {
    await forgejoCli([
      'admin',
      'user',
      'create',
      '--username',
      LOCAL.bot.user,
      '--email',
      LOCAL.bot.email,
      '--random-password',
      '--must-change-password=false',
    ]);
    log(`sync bot ${LOCAL.bot.user}: created`);
  }
  await api(token, 'PATCH', `/admin/users/${LOCAL.bot.user}`, {
    login_name: LOCAL.bot.user,
    source_id: 0,
    full_name: 'VorldX Sync Bot',
    admin: false,
    visibility: 'limited',
    prohibit_login: false,
  });
  if (!(await tokenWorks(state.botToken)))
    state.botToken = await mintToken(LOCAL.bot.user, 'knowledge-hub', LOCAL.workScopes);
  saveState(state);

  // 3. Organisation, 4. teams.
  if (!(await apiOrNull(token, 'GET', `/orgs/${LOCAL.org}`))) {
    await api(token, 'POST', '/orgs', {
      username: LOCAL.org,
      full_name: 'VorldX Industries Private Limited',
      visibility: 'private',
      repo_admin_change_team_access: false,
    });
    log(`organisation ${LOCAL.org}: created`);
  }
  const exec = await ensureTeam(
    token,
    'Executive-Admins',
    'admin',
    true,
    'Full control of the organisation. Only team that can open the Executive Vault and push straight to main.',
  );
  const maintainers = await ensureTeam(
    token,
    'Knowledge-Maintainers',
    'write',
    false,
    'Review and merge pull requests into the Knowledge Hub.',
  );
  const contributors = await ensureTeam(
    token,
    'General-Contributors',
    'write',
    false,
    'Everyone. Can upload and propose changes, which need approval.',
  );
  await api(token, 'PUT', `/teams/${exec.id}/members/${LOCAL.admin.user}`);

  // 5. Repositories and access, 6. their starting content from seeds/.
  await ensureRepo(
    token,
    LOCAL.hubRepo,
    'VorldX Knowledge Hub: company knowledge, division workspaces and connected projects',
  );
  await ensureRepo(token, LOCAL.vaultRepo, 'Executive Vault: Executive-Admins only');
  await ensureRepo(
    token,
    LOCAL.templateRepo,
    'Start every new project here: AI rules, shared-knowledge-hub/, daily log and sync workflows',
  );
  await api(token, 'PATCH', `/repos/${LOCAL.org}/${LOCAL.templateRepo}`, { template: true });
  for (const team of [maintainers, contributors])
    await api(token, 'PUT', `/teams/${team.id}/repos/${LOCAL.org}/${LOCAL.hubRepo}`);
  await api(token, 'PUT', `/teams/${contributors.id}/repos/${LOCAL.org}/${LOCAL.templateRepo}`);
  await api(token, 'PUT', `/repos/${LOCAL.org}/${LOCAL.hubRepo}/collaborators/${LOCAL.bot.user}`, {
    permission: 'write',
  });
  const seeds = path.join(LOCAL.repoDir, 'seeds');
  await seedIfEmpty(
    token,
    LOCAL.hubRepo,
    (d) => seedCopy(path.join(seeds, 'knowledge-hub'), d),
    'chore: knowledge hub skeleton, AI rules and quickstart',
  );
  await seedIfEmpty(
    token,
    LOCAL.vaultRepo,
    (d) => seedCopy(path.join(seeds, 'executive-vault'), d),
    'chore: executive vault structure',
  );
  await seedIfEmpty(token, LOCAL.templateRepo, assembleTemplate, 'chore: project starter template');

  // 7. Protection on main, 8. pull request labels.
  await protect(token, LOCAL.hubRepo, {
    unprotected_file_patterns: 'projects/*/project-development-log/**',
  });
  await protect(token, LOCAL.vaultRepo, {
    merge_whitelist_teams: ['Executive-Admins'],
    approvals_whitelist_teams: ['Executive-Admins'],
  });
  const labels = await apiAll<{ id: number; name: string }>(
    token,
    `/repos/${LOCAL.org}/${LOCAL.hubRepo}/labels`,
  );
  for (const [name, color, description] of LABELS) {
    const found = labels.find((l) => l.name === name);
    if (found)
      await api(token, 'PATCH', `/repos/${LOCAL.org}/${LOCAL.hubRepo}/labels/${found.id}`, {
        name,
        color,
        description,
      });
    else
      await api(token, 'POST', `/repos/${LOCAL.org}/${LOCAL.hubRepo}/labels`, {
        name,
        color,
        description,
      });
  }

  // 10. The pull request label webhook, calling the companion on this computer.
  const hookUrl = `http://host.docker.internal:${companionPort}/vorldx/api/webhooks/forgejo`;
  const hook = {
    type: 'forgejo',
    active: true,
    branch_filter: '*',
    config: { url: hookUrl, content_type: 'json', secret: webhookSecret },
    events: [
      'push',
      'pull_request',
      'pull_request_sync',
      'pull_request_review_approved',
      'pull_request_review_rejected',
    ],
  };
  const hooks = await api<{ id: number; config: { url: string } }[]>(
    token,
    'GET',
    `/orgs/${LOCAL.org}/hooks`,
  );
  const existingHook = hooks.find((h) => h.config.url === hookUrl);
  if (existingHook) {
    const { type: _type, ...patch } = hook;
    await api(token, 'PATCH', `/orgs/${LOCAL.org}/hooks/${existingHook.id}`, patch);
  } else {
    await api(token, 'POST', `/orgs/${LOCAL.org}/hooks`, hook);
  }

  // 11. The companion's sign-in app, redirecting to the address people open.
  const redirect = `${publicUrl}/vorldx/auth/callback`;
  const app = {
    name: 'VorldX companion',
    redirect_uris: [redirect],
    confidential_client: true,
    skip_secondary_authorization: true,
  };
  const apps = await api<{ id: number; name: string; client_id: string }[]>(
    token,
    'GET',
    '/user/applications/oauth2',
  );
  const existingApp = apps.find((a) => a.name === app.name);
  if (existingApp && existingApp.client_id === state.oauthClientId) {
    // Forgejo issues a new secret whenever the app is updated: keep the new one.
    const updated = await api<{ client_secret: string }>(
      token,
      'PATCH',
      `/user/applications/oauth2/${existingApp.id}`,
      app,
    );
    if (updated.client_secret) state.oauthClientSecret = updated.client_secret;
  } else {
    // The secret is shown only when the app is made, so one without a saved secret is replaced.
    if (existingApp) await api(token, 'DELETE', `/user/applications/oauth2/${existingApp.id}`);
    const created = await api<{ client_id: string; client_secret: string }>(
      token,
      'POST',
      '/user/applications/oauth2',
      app,
    );
    state.oauthClientId = created.client_id;
    state.oauthClientSecret = created.client_secret;
    log('sign-in app "VorldX companion": created');
  }
  saveState(state);
  return { state, newAdminPassword };
}
