# Contributing to VorldX Human Touch

How code moves from your machine to production. GitHub enforces most of these rules and rejects
anything that breaks them. The lead pushes directly instead of opening pull requests; see
[Lead workflow](#lead-workflow). Everything else, commit messages included, applies to everyone.

## The short version

1. Branch from `develop` using the [naming rules](#branch-naming).
2. Write [Conventional Commit](#commit-messages) messages.
3. Run the [local checks](#local-checks) before pushing.
4. Open a pull request into `develop`. Its **title** must be a Conventional Commit.
5. @Muba9161 reviews it. Address every comment.
6. It is **squash-merged** and the branch is deleted automatically.

Never push directly to `main` or `develop`; GitHub rejects it. Only the lead can.

The project rules in [`CLAUDE.md`](../CLAUDE.md) and the skills in
[`.claude/skills/`](../.claude/skills/) apply to every change: code quality, module structure,
SEO and testing.

> This document is about the **source code of the portal** (this repository). How employees add
> knowledge to the hub itself is in
> [`seeds/knowledge-hub/EMPLOYEE-QUICKSTART.md`](../seeds/knowledge-hub/EMPLOYEE-QUICKSTART.md).

---

## Local setup

You need Node.js 22, npm, Git and Bash (Git Bash on Windows). PostgreSQL 16 or newer is needed
only for the companion's integration tests.

```bash
npm ci                    # install exactly what package-lock.json pins
cp .env.example companion/.env.local   # then fill in the companion values
npm run dev               # companion on http://localhost:3100
```

| Path                     | What it is                                                     |
| ------------------------ | -------------------------------------------------------------- |
| `companion/`             | VorldX companion service: Next.js, Drizzle, PostgreSQL         |
| `scripts/`               | `vorldx-hub` (admin) and `vorldx` (employee) command lines     |
| `forgejo/custom/`        | Forgejo white-labelling: templates, CSS, JavaScript, icons     |
| `seeds/`                 | First content of the hub, vault, template and the project kit  |
| `deploy/`                | Server provisioning, nginx, systemd and TLS                    |
| `tools/brand/`           | Traces the logo and writes every brand asset and colour token  |
| `brand-source/`          | The original logo (never edited) and the UI reference screens  |

---

## Branches

| Branch       | Purpose                                                          | Branches from |
| ------------ | ---------------------------------------------------------------- | ------------- |
| `main`       | Production. `deploy/deploy.sh --pull` deploys whatever is here. | none          |
| `develop`    | Integration: the next release, tested together                  | `main`        |
| `feature/*`  | New features                                                     | `develop`     |
| `fix/*`      | Bug fixes                                                        | `develop`     |
| `refactor/*` | Code restructuring with no behaviour change                      | `develop`     |
| `chore/*`    | Maintenance: dependencies, tooling, config                       | `develop`     |
| `docs/*`     | Documentation only                                               | `develop`     |
| `hotfix/*`   | Urgent production fixes (lead only)                              | `main`        |

Work branches are short-lived: one task, merged within a few days, deleted after merge.

### Branch naming

`<type>/<issue-number>-<short-description>`: lowercase, words joined by hyphens. Include the
issue number when there is one.

```
feature/123-connect-wizard
feature/124-daily-digest
fix/125-sync-pr-reuse
refactor/126-admin-console-layout
chore/127-update-dependencies
docs/128-quickstart-phone-upload
hotfix/129-broken-restore-button
```

Not accepted: `test`, `new`, `changes`, `final`, `abc`, your own name, or anything without a type
prefix.

---

## Commit messages

VorldX Human Touch uses [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>(<scope>): <subject>

<optional body: what changed and why, not how>

<optional footer: Closes #123, BREAKING CHANGE: ...>
```

| Type       | Purpose                                         |
| ---------- | ----------------------------------------------- |
| `feat`     | New feature                                     |
| `fix`      | Bug fix                                         |
| `refactor` | Code restructuring with no behaviour change     |
| `perf`     | Performance improvement                         |
| `docs`     | Documentation                                   |
| `test`     | Adding or fixing tests                          |
| `chore`    | Maintenance: dependencies, tooling, config      |
| `style`    | Formatting only: whitespace, semicolons, quotes |

**Scope** is optional and names the part of the repo you touched:

| Scope       | Area                                                               |
| ----------- | ------------------------------------------------------------------ |
| `companion` | `companion/` pages, API and services                               |
| `cli`       | `scripts/` — `vorldx-hub` and `vorldx`                             |
| `forgejo`   | `forgejo/custom/` templates, CSS and JavaScript                    |
| `brand`     | `tools/brand/` and the generated brand assets                      |
| `hub`       | `seeds/knowledge-hub/`, `seeds/executive-vault/`                   |
| `kit`       | `seeds/project-kit/` and `seeds/project-starter-template/`         |
| `deploy`    | `deploy/` provisioning, nginx, systemd, TLS                        |
| `db`        | Companion schema and migrations                                    |
| `deps`      | Dependency updates                                                 |
| `ci`        | GitHub workflows of this repository                                |
| `release`   | Release commits                                                    |

No other scope is accepted.

**Subject** rules:

- Imperative mood: "add", not "added" or "adds".
- Lowercase first letter, no full stop at the end, 72 characters at most.
- Says what changed. `fix(companion): reject expired connect codes`, not `Fixed bug.`

One logical change per commit. Messages such as `Changes made`, `update`, `wip` or `final` are not
accepted.

```
feat(companion): add daily digest page
fix(cli): reuse the open sync pull request
refactor(forgejo): move PR panels into one script
perf(companion): cache the hub tree for the logs page
docs: document the restore flow
test(companion): cover connect code expiry
chore(deps): update next
```

### Breaking changes

A change that breaks something already in use is a breaking change: a connected project's
workflow, the `vorldx` command line on employees' machines, or the sync API they call. Mark it
with `!` and explain it in the footer:

```
feat(companion)!: require a project slug on sync reports

BREAKING CHANGE: POST /vorldx/api/sync/hub-pr now rejects requests without "project".
Projects connected before v0.4.0 must run their connect command again.
```

### Pull request titles

Pull requests are squash-merged, so the **PR title becomes the one commit** that lands on
`develop`. It must follow the same format, for example `feat(companion): add daily digest page`.
Commits inside your branch should still be meaningful, because reviewers read them.

---

## Daily workflow

```bash
# 1. Start from the latest develop
git checkout develop
git pull origin develop

# 2. Create your branch
git checkout -b feature/123-connect-wizard

# 3. Make your changes, then run the local checks (below)

# 4. Commit
git add <files>
git commit -m "feat(companion): add connect wizard"

# 5. Push and open a pull request into develop
git push -u origin feature/123-connect-wizard
```

In VS Code the same steps are the branch picker (bottom-left), the Source Control panel for
commits, and the **GitHub Pull Requests** extension for opening the PR.

If `develop` moves on while you work, bring your branch up to date with `git pull origin develop`
or the **Update branch** button on the PR. Never force-push a branch someone else is using.

### Local checks

```bash
npm run lint
npm run typecheck
npm test
```

`npm test` runs the companion's unit tests, its integration tests against PostgreSQL (set
`TEST_DATABASE_URL`, see `.env.example`; they are skipped without it) and the shell-script tests
in `tests/shell/`.

Format every file you change with Prettier. The easiest way is the **Prettier** extension in
VS Code with **Format on Save** turned on; otherwise run `npx prettier --write <file>`.

Shell scripts must pass `bash -n` and [`shellcheck`](https://www.shellcheck.net/), and every
`vorldx-hub` command must stay idempotent: running it twice must not break anything.

### Automatic checks

Every pull request runs these on GitHub, and it cannot be merged until all of them pass:

| Check                   | What it verifies                                                      |
| ----------------------- | --------------------------------------------------------------------- |
| Branch & title rules    | Branch name, target branch and PR title follow this guide             |
| Lint, typecheck & build | ESLint, Prettier on the changed files, TypeScript, and a full build   |
| Tests                   | Every test, with the companion suite against a fresh PostgreSQL 16    |
| Shell scripts           | `shellcheck` on every script                                          |

A red check links to its log. Fix the problem and push again, and the checks re-run by themselves.
A rejected title only needs editing; no new commit is required.

---

## Pull requests

- **Target** `develop`. Only hotfixes target `main`.
- **Title:** a Conventional Commit (see above).
- **Description:** fill in the template and link the issue with `Closes #123`.
- **Size:** one feature or one fix. Large mixed PRs are sent back to be split.
- **Review:** @Muba9161 is requested automatically. One approval is required, and every
  conversation must be resolved. Pushing new commits after approval dismisses it, so request
  review again.
- **Merge:** squash and merge, done by the lead. The branch is deleted automatically.

---

## Versioning

Versions follow [Semantic Versioning](https://semver.org/), written `vMAJOR.MINOR.PATCH`:

| Part  | Bump when                                                                        | Example           |
| ----- | -------------------------------------------------------------------------------- | ----------------- |
| MAJOR | A breaking change: sync API, project workflows, `vorldx` CLI, data migration     | `v1.4.2 → v2.0.0` |
| MINOR | A new, backward-compatible feature                                               | `v1.4.2 → v1.5.0` |
| PATCH | A backward-compatible bug fix                                                    | `v1.4.2 → v1.4.3` |

Forgejo itself is pinned separately (`FORGEJO_VERSION` in `deploy/versions.env`); upgrading it is
its own `chore(deploy)` pull request.

## Lead workflow

The lead is the repository admin and bypasses the branch rules: no pull request, no approval.
Commit messages still follow [the format](#commit-messages), because interns learn from the
history.

Daily work happens on `develop`, so it always holds both the lead's work and the interns' merged
pull requests:

```bash
git checkout develop
git pull origin develop
# work, then
git add <files>
git commit -m "feat(companion): add backups page"
git push origin develop
```

The automatic checks still run after every push. A red run means `develop` is broken; fix it
before anything else.

## Releases (lead)

1. Check that the latest automatic-check run on `develop` is green.
2. On `develop`, compile [`CHANGELOG.md`](CHANGELOG.md) from the commits since the last tag
   (`git log --oneline vX.Y.Z..develop`: `feat` → Added, `fix` → Fixed, `refactor`/`perf` →
   Changed), bump `version` in the root `package.json`, then commit
   `chore(release): vX.Y.Z` and push.
3. Merge `develop` into `main`, tag it and push both:
   ```bash
   git checkout main
   git pull origin main
   git merge develop
   git tag -a vX.Y.Z -m "Release vX.Y.Z"
   git push origin main vX.Y.Z
   git checkout develop
   ```
   A plain merge, never a squash, keeps every commit, so `main` and `develop` share one history.
4. Create a GitHub Release from the tag, using the changelog section as release notes.
5. Deploy: `bash deploy/deploy.sh --pull` on the server (see
   [`DEPLOYMENT.md`](DEPLOYMENT.md)).

## Hotfixes (lead)

1. Fix on `main` (`git checkout main && git pull origin main`), commit as `fix(...)`, then tag,
   push and deploy a PATCH version.
2. Bring the fix into `develop` so the next release keeps it:
   ```bash
   git checkout develop && git pull origin develop
   git merge main
   git push origin develop
   ```

## Database migrations

Rolling back means redeploying an earlier tag, but migrations only move forward. The previous
release must still run against the newer schema:

- Add columns as nullable or with a default.
- Rename or remove in two releases: stop using it first, drop it in a later release.
- Never edit or delete a migration that has been merged; add a new one.

---

## Secrets

Everything pushed is visible to everyone with access, including branches that were never merged.
Deleting a commit later does not undo the leak.

- Never commit `.env`, Forgejo or GitHub tokens, OAuth client secrets, passwords or keys.
- New configuration goes into `.env.example` with a placeholder value, never a real one.
- If you commit a secret by accident, tell the lead **immediately**. The secret has to be
  rotated; removing the commit is not enough.

## Never

- Push directly to `main` or `develop` (only the lead can).
- Force-push a shared branch.
- Merge your own pull request.
- Commit `node_modules`, build output (`.next/`, `dist/`), logs, backups or `local-docs/`.
- Leave a merged branch alive.
