# Changelog

All notable changes to VorldX Human Touch. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow
[Semantic Versioning](https://semver.org/). See [`CONTRIBUTING.md`](CONTRIBUTING.md#releases-lead)
for how a release is compiled.

## [Unreleased]

## [0.1.0] - 2026-12-12

First release: everything needed to run the portal, ready for the server.

### Added

- **Server (native, no Docker for the platform):** preflight audit with legacy archive,
  provisioning (PostgreSQL 16, Node.js 22, nginx, firewall, swap, root-only `.env`), the
  checksum-verified Forgejo 15.0.13 LTS binary under systemd, nginx with TLS and 2 GB uploads,
  systemd units and timers, the Actions runner, an idempotent bootstrap of accounts, teams,
  repositories, protection, labels, secrets, webhook and OAuth app, and `deploy.sh`.
- **Brand:** logo tracing into SVG, every icon size, light and dark colour tokens with contrast
  checks, shared by Forgejo and the companion.
- **Forgejo white-labelling:** brand stylesheet and phone layout, VorldX navigation, the employee
  sign-in portal, Undo this change and conflict panels on pull requests, Versions, Compare and
  Restore buttons on files.
- **Hub content:** the Knowledge Hub structure with AI rules, quickstart, PR template and the
  hub → project sync workflow; the Executive Vault; the project kit and starter template.
- **`vorldx-hub`:** people, divisions, projects and sync, versions, backups (nightly, keeps 7),
  restore, status and logs; the root helper the companion uses for admin work.
- **Employee side:** the connect script behind `curl … /c/<CODE> | bash`, the `vorldx` command
  (status, sync, log, history, restore, schedule, disconnect) and the loop-safe hub → project sync
  engine.
- **Companion service:** sign-in with Forgejo, one-time connect codes, the project registry and
  sync log, daily-log delivery and the 19:05 digest, version history, compare, restore and undo,
  PR state labels, and the admin console.
- **Checks:** CI (lint, typecheck, build, tests with PostgreSQL 16, shellcheck) and branch/title
  rules; unit, integration, shell and browser tests (375 px, 412 px, desktop).
- **Docs:** README, contribution guide, deployment guide.

### Fixed

- Project-kit files answered 404 when `VX_REPO_DIR` was relative (local development).
- Controls under 44 px on phones; sideways scrolling on the admin Connected projects page; the
  Pause/Resume confirmation disappearing; the Connect form keeping a stale error; admin tab titles
  without the site name.

[Unreleased]: https://github.com/Muba9161/VX-HumanTouch/compare/v0.1.0...develop
[0.1.0]: https://github.com/Muba9161/VX-HumanTouch/releases/tag/v0.1.0
