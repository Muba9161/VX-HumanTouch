<!-- >>> VorldX Knowledge Hub >>> -->
## VorldX Knowledge Hub

This project is connected to the VorldX Knowledge Hub (see `.vorldx/config.json`).
Only `shared-knowledge-hub/` and `project-development-log/` are shared; source
code never leaves the project.

- **Keep `shared-knowledge-hub/` current.** When a change alters the
  architecture, a database schema, an API or business logic, update the matching
  document in `shared-knowledge-hub/Docs/` in the same change.
- **Name files** `YYYY-MM-DD_HH-MM_Descriptive-Title.ext` (hyphens, no spaces).
  Decks, PDFs, images and videos are stored with Git LFS.
- **On a `sync/knowledge-hub-*` pull request** (changes made in the hub): read the
  updated `shared-knowledge-hub/` folder first, then propose the matching code
  changes in a separate pull request. Never edit code on the sync branch.
- **On review comments for a hub pull request** (e.g. "apply Rahul's comment on
  PR #64"): edit the file in `shared-knowledge-hub/` and push; the hub pull
  request updates itself.
- **On a conflict in a hub pull request**: merge `main` into the branch, resolve
  only the conflicting lines with the wording the user gives, never blend binary
  files (keep one and tell the maintainer), then push.
- **Help write the daily log.** At the end of the day, or when asked, run
  `vorldx log`. Put blockers and decisions the commits don't show in
  `project-development-log/notes.md` first.
- Never commit `~/.config/vorldx/credentials` or any token.
<!-- <<< VorldX Knowledge Hub <<< -->
