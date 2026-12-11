# VorldX Knowledge Hub — rules for AI assistants

These rules are for Claude Code, Codex and any other AI assistant working in
`VorldX/vorldx-knowledge-hub`. `CLAUDE.md` and `AGENTS.md` are identical.

This repository is the company's knowledge, not code: documents, SOPs, decks,
PDFs and videos. A Knowledge-Maintainer approves every change before it reaches
`main`, so work on a branch and open a pull request. Never push to `main`.

## 1. Start from the latest main

```bash
git checkout main
git pull origin main
```

## 2. Work on your own branch

Branch name: `<scope>/<username>-<YYYY-MM-DD>-<topic>`, lowercase, hyphens.

- `<scope>` is the division slug (`marketing`, `operations`), `corporate`,
  `projects` or `system`.
- Example: `marketing/priya-2026-12-11-q4-deck`

```bash
git checkout -b marketing/priya-2026-12-11-q4-deck
```

## 3. Name every file the VorldX way

`YYYY-MM-DD_HH-MM_<Descriptive-Title>.<ext>`: date and time it was made, then a
title with words joined by hyphens. No spaces.

- `2026-12-11_14-30_Q4-Sales-Review.pptx`
- `2026-08-14_15-30_Travel-Claims-SOP.md`

Search finds decks, PDFs and videos by name only, so the title must say what is
inside. Keep `README.md`, `CLAUDE.md` and `AGENTS.md` as they are.

## 4. Put files in the right place

| What                        | Where                                       |
| --------------------------- | ------------------------------------------- |
| A division's documents      | `divisions/<division>/Docs/`                |
| Step-by-step procedures     | `divisions/<division>/SOPs/`                |
| Decks, PDFs, videos, images | `divisions/<division>/Decks-and-Media/`     |
| Company-wide policy         | `corporate/`                                |
| A connected project         | `projects/<project>/` (arrives by sync)     |

Do not edit `projects/<project>/` by hand unless asked: those files come from the
project's `shared-knowledge-hub/` folder and changes here are sent back to it.
`projects/<project>/project-development-log/` is written by the daily log only.

## 5. Check Git LFS before committing media

Decks, PDFs, Office files, images, videos and archives are stored with Git LFS
(see `.gitattributes`). Before committing one:

```bash
git lfs install            # once per machine
git lfs track              # lists the tracked patterns
git add <file>
git lfs ls-files           # the new file must be listed here
```

If a media file is not in `git lfs ls-files`, stop and fix `.gitattributes`
instead of committing it as a normal file.

## 6. New division: follow the scaffolding protocol

Divisions are created by an admin with `vorldx-hub add-division <slug> "<Name>"`,
which copies `_system/DIVISION-TEMPLATE/`, creates the `div-<slug>` team and adds
the review rule to `CODEOWNERS`. Never create a division folder by hand. If a
user asks for one, tell them to ask an admin, or draft the README for the admin
to use.

## 7. Open the pull request

Commit with a clear message, push the branch, then open the pull request:

```bash
git add <files>
git commit -m "docs(marketing): add Q4 sales review deck"
git push -u origin <branch>
```

- Through the API if a token is available:
  `POST https://vorldxhumantouch.com/api/v1/repos/VorldX/vorldx-knowledge-hub/pulls`
  with `head` = your branch and `base` = `main`.
- Otherwise print this one-click link for the user:
  `https://vorldxhumantouch.com/VorldX/vorldx-knowledge-hub/compare/main...<branch>`

Fill in the pull request template: what changed, why, and where it lives.

## 8. On a conflict

Forgejo blocks the merge when someone else changed the same lines first.

1. `git fetch origin && git merge origin/main` on the pull request's branch.
2. Resolve **only** the conflicting lines, using the wording the user gives you.
   Ask the user if they have not said which wording to keep. Never rewrite
   anything else in the file.
3. Never blend binary files (decks, PDFs, videos, images). Keep one version, the
   one the user chooses, and tell the maintainer in a pull request comment.
4. Commit the merge and push the same branch. The pull request updates itself.

## 9. On review comments

Apply the reviewer's comments on the **same branch**, push, and the pull request
updates itself. Do not open a new pull request. Then ask the user to click
**Re-request review**.

## 10. Going back

Every merged change is a saved version. To bring an old version back, use the
file's history in the portal (Compare, then Restore this version) or ask an
admin to run `vorldx-hub restore-file <path> <version>`. Both open a pull
request: nothing is deleted and the newer version stays in history.
