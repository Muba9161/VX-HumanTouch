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

`npm run dev` and `npm start` read `PORT` (default 3100) and `HOST` (default: all addresses; set
`HOST=127.0.0.1` to keep it to this computer).

`npm run dev` runs the companion alone. To use the whole portal on this computer (sign in, Forgejo's
pages, the admin console), run it with a local Forgejo instead.

### The whole portal locally: `npm run dev:local`

Needs Docker Desktop running and `DATABASE_URL` set in `companion/.env.local` (above).

```bash
npm run dev:local
```

It starts **Forgejo 15.0.13 in Docker** (the server's release, branded with `forgejo/custom/`), and
on the first run sets it up the way `deploy/bootstrap.sh` sets up the server: the super admin `doc`,
the sync bot, the `VorldX` organisation and its teams, the Knowledge Hub, Executive Vault and
starter template with their real starting content from `seeds/`, protection, labels, the
companion's sign-in app and the label webhook. No sample data. It then fills in
`companion/.env.local`, applies database migrations, and runs the companion on
<http://localhost:3100> with a local stand-in for the server's root helper (so the admin console's
buttons and connect codes work against the local Forgejo; backups exist on the server only).

Open <http://localhost:3100>, choose **Employee Sign In**, and sign in as `doc` with the password
it prints (saved in `companion/local/.state.json`, git-ignored). The first time, Forgejo asks once
to authorise the companion. Forgejo keeps its data in a Docker volume between runs:

```bash
docker compose -f companion/local/compose.yaml --profile local down       # stop Forgejo (keeps its data)
docker compose -f companion/local/compose.yaml --profile local down -v    # stop it and delete its data
```

### Through a VS Code dev tunnel

Forward port 3100 in VS Code (Ports → Forward a Port), then pass the tunnel's address so sign-in
returns there instead of `localhost`:

```bash
npm run dev:local -- --url https://<id>-3100.<region>.devtunnels.ms
```

Dev tunnel addresses (`*.devtunnels.ms`) and `VX_PUBLIC_URL` may load the dev server's scripts;
other sites may not.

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

They start the companion on port 3101 with a stand-in Forgejo (`companion/sandbox/`)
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
