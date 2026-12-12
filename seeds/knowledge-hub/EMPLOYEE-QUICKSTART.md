# Welcome to VorldX Human Touch

This is where all company knowledge lives. There are two ways to add to it. Pick
the one that suits you. Either way, a maintainer checks your work before it goes
live, so you can't break anything.

Portal: **https://vorldxhumantouch.com** · sign in with the account the admin
gave you. The first time, you choose your own password.

---

## Workflow A: your own project in VS Code

No need to download the hub. Connect the project you already work in.

1. In the portal, open **Projects → Connect a project**. Type the project name,
   pick your division and where the project lives (GitHub, Forgejo, or just a
   folder on your computer).
2. Click **Copy command**. You get a personal one-line command like
   `curl -fsSL https://vorldxhumantouch.com/c/K7Q2-M9XP | bash`.
   It works once and expires in 15 minutes.
3. In VS Code: **Terminal › New Terminal**, paste, press Enter. Nothing to
   answer. The page in the portal turns green when it is done.
   (Prefer AI? Tell Claude Code or Codex: *"connect this project to VorldX with
   code K7Q2-M9XP"*.)

A `shared-knowledge-hub/` folder appears in your project:

| Folder  | What goes in it                         |
| ------- | --------------------------------------- |
| `Docs/` | Architecture, how-tos, decisions        |
| `Decks/`| Presentations and PDFs                  |
| `Media/`| Videos, screenshots, design files       |
| `SOPs/` | Step-by-step procedures                 |

Put docs, decks, PDFs or videos in it, or ask Claude Code or Codex to make them
there. Push as usual (or run `vorldx sync`). A pull request opens on the hub for
you. Only this folder and your daily log are ever sent: source code stays in
your project.

Everyday commands:

| Command             | What it does                                              |
| ------------------- | --------------------------------------------------------- |
| `git push`          | Syncs automatically if the project is on GitHub or Forgejo |
| `vorldx sync`       | Sends the folder now, even from a project that isn't in Git |
| `vorldx status`     | Shows the connection and the last sync                    |
| `vorldx log`        | Writes today's progress report now                        |
| `vorldx disconnect` | Stops syncing; keeps the folder                           |

## Workflow B: browser or phone

Nothing to install. Works on Android and iPhone.

1. Go to **vorldxhumantouch.com** and sign in.
2. Open **vorldx-knowledge-hub → divisions → your division**.
3. Tap **Upload file** (or **New file** to write a note).
4. Choose **"Create a new branch and start a pull request"**.
5. Tap **Propose file change**. Done.

Tip: on a phone, use your browser's **Share → Add to Home Screen** to open the
portal like an app.

## Name files like this

`YYYY-MM-DD_HH-MM_Descriptive-Title.ext`

Example: `2026-12-11_14-30_Q4-Sales-Review.pptx`. Hyphens, no spaces. Search
finds decks, PDFs and videos by their name, so make the title say what is inside.

---

## What each pull request label means

| Label                 | Meaning                                                                   |
| --------------------- | ------------------------------------------------------------------------- |
| **Needs review**      | Waiting for a maintainer to look at it.                                   |
| **Changes requested** | The reviewer asked for edits. The author updates the same pull request.   |
| **Conflict**          | Someone else changed the same lines first. It must be fixed before merging. |
| **Approved**          | Ready. A maintainer can merge it.                                         |
| **Sync**              | Opened automatically from a connected project.                            |
| **Merged**            | Live on main. The branch is cleaned up.                                   |

## When the reviewer asks for changes

1. Open the file **on your branch** and tap **Edit**, on desktop or phone.
2. Make the change and save it **to the same branch**.
3. The pull request updates itself. No new one is needed.
4. Click **Re-request review**.

Working in a connected project? Ask Claude: *"apply Rahul's comment on PR #64"*.
It edits the shared folder and pushes; the pull request updates.

## When there is a conflict

It means someone else changed the same lines and their change was merged first.
Nothing is lost. The pull request page shows three ways to fix it:

- **Easiest: ask the AI.** In VS Code, tell Claude Code: *"fix the conflict in
  PR #66. Kabir and I agreed on 10 working days."* It updates the branch and the
  pull request turns green.
- **Or: redo it on top of main.** Close the pull request, open the file as it is
  now on main, make your edit again and propose it. Best for a one-line change.
- **Decks, PDFs, videos** can't be blended. Because names carry the date and
  time, a new version is usually a new file, so they rarely conflict. If they
  do, the maintainer keeps one.

## Going back to an older version

Nothing is ever lost. Every merged change is a saved version, including decks,
PDFs and videos.

- **One file:** open it, click **History** (or **Versions**), pick the version,
  **Compare**, then **Restore this version** and say why.
- **A whole pull request:** open the merged pull request and click
  **Undo this change**.
- **Everything:** an admin restores a nightly backup.

Restoring is itself a pull request, so it is reviewed and can be undone too.

## The daily log

Every working day at **19:00** your connected project writes
`project-development-log/YYYY-MM-DD_Daily-Report.md`: what was done today, what
is in progress, what is blocked, and what is next. It is built from the day's
commits, pull requests and your optional `project-development-log/notes.md`,
summarised by Claude Code or Codex if you have them. It goes straight to the hub
(no review, so it arrives on time) and appears under **Daily logs**. Leadership
and maintainers get a digest at 19:05.

- `vorldx log` writes or updates today's report now.
- `vorldx log --week` writes the one-page summary of the week (also automatic on
  Fridays).

## Stuck?

Ask a Knowledge-Maintainer, or comment on your pull request. Forgot your
password? Ask your Knowledge Hub maintainer; the admin can reset it.
