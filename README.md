# VorldX Human Touch

The internal knowledge and project portal of VorldX Industries, at
[vorldxhumantouch.com](https://vorldxhumantouch.com). Employees keep policies, division documents,
SOPs, decks and videos in one reviewed place, every change becomes a version that can be brought
back, and code projects share their documentation with the hub without ever sending source code.

It is a white-labelled [Forgejo](https://forgejo.org) (installed natively, no Docker for the
platform), plus:

| Part                     | What it does                                                                                       |
| ------------------------ | -------------------------------------------------------------------------------------------------- |
| **Companion service**    | Next.js app beside Forgejo: connect a project, connected projects, daily logs and the 19:05 digest, versions (compare, restore, undo), PR state labels and the admin console |
| **`vorldx-hub`**         | Admin command line on the server: people, divisions, projects, versions, backups and status        |
| **`vorldx`**             | Employee command line in a connected project: `status`, `sync`, `log`, `history`, `restore`        |
| **Two-way sync**         | `shared-knowledge-hub/` in a project ↔ `projects/<slug>/` in the hub, as pull requests, loop-safe with `[skip-sync]` |
| **Daily development log** | A report per project at 19:00 IST on working days, written with Claude Code or Codex when installed |

## Repository layout

| Path              | Contents                                                                      |
| ----------------- | ----------------------------------------------------------------------------- |
| `companion/`      | The companion service: Next.js 16, React 19, Drizzle, PostgreSQL, Tailwind 4  |
| `scripts/`        | `vorldx-hub`, the root helper, and `scripts/kit/` (connect script, `vorldx`, hub sync engine) |
| `forgejo/custom/` | Forgejo white-labelling: templates, CSS, JavaScript, icons, web app manifest  |
| `seeds/`          | First content of the Knowledge Hub, Executive Vault, starter template, and the project kit |
| `deploy/`         | Server provisioning, Forgejo install, nginx, TLS, systemd units, bootstrap, deploy |
| `tools/brand/`    | Traces the logo and generates every brand asset and colour token              |
| `brand-source/`   | The original logo (never edited) and the UI reference screens                 |
| `tests/shell/`    | Tests for the shell scripts                                                   |
| `docs/`           | [Contributing](docs/CONTRIBUTING.md), [deployment](docs/DEPLOYMENT.md), [changelog](docs/CHANGELOG.md) |

## Run it locally

You need Node.js 22, npm, Git, PostgreSQL 16 or newer, and Bash. On Windows use **Git Bash**
(in PowerShell `bash` starts WSL instead).

```bash
npm ci

# Settings: copy the example, then set DATABASE_URL and the two secrets.
cp .env.example companion/.env.local

# A database of its own (once):
psql -U postgres -h 127.0.0.1 -c "CREATE ROLE vorldx LOGIN PASSWORD 'choose-a-password'"
psql -U postgres -h 127.0.0.1 -c "CREATE DATABASE vorldx_companion OWNER vorldx"

# Tables (again whenever a new migration arrives):
DATABASE_URL="$(sed -n 's/^DATABASE_URL=//p' companion/.env.local)" npm run db:migrate

npm run dev        # http://localhost:3100
```

Check it at <http://localhost:3100/vorldx/api/health>, <http://localhost:3100/connect.sh> and
<http://localhost:3100/vorldx/kit/vorldx>. Pages that need sign-in go through Forgejo's OAuth, so
they work end to end on the server (or with the browser tests below), not against a plain local
database.

The command lines print their help without a server:

```bash
bash scripts/vorldx-hub.sh help
bash scripts/kit/vorldx help
```

## Checks

The same checks run on every pull request:

```bash
npm run lint
npm run typecheck
npm test           # companion unit + integration tests, brand tests, shell tests (needs jq)
npm run build
```

Browser tests, every page at 375 px, 412 px and desktop width (Playwright):

```bash
npx playwright install chromium     # once
TEST_DATABASE_URL=postgresql://postgres:<password>@127.0.0.1:5432/postgres npm run test:e2e
```

They start the companion on port 3101 with a stand-in Forgejo API (`companion/e2e/mock-forgejo.ts`)
and a fake root helper, and recreate a `vorldx_companion_e2e` database on the server in
`TEST_DATABASE_URL` with sample projects and reports. Each page must render, never scroll sideways,
log no errors and, on phones, have 44 px tap targets; the main flows (connect, daily logs, compare and
restore, the admin console) are exercised end to end. Failures leave screenshots and traces in
`companion/test-results/`.

## Brand

`npm run brand` traces `brand-source/vorldx-control-hub-logo.jpeg` and rewrites the logos, icons,
web app manifest and colour tokens for Forgejo and the companion. Never edit the generated files by
hand.

## Contributing and deploying

- How code moves from a branch to production: [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md)
- Setting up and updating the server: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)

© VorldX Industries Private Limited. Internal use only.
