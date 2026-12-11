# Project starter template

Start every new software or client project from here. It already has the AI
rules, the shared-knowledge folder, the daily development log and the workflows
that send docs to the VorldX Knowledge Hub.

| File or folder                                   | What it is                                           |
| ------------------------------------------------ | ---------------------------------------------------- |
| `.forgejo/workflows/push-knowledge-to-hub.yml`   | Sends docs to the hub (Forgejo repos)                |
| `.github/workflows/push-knowledge-to-hub.yml`    | Same, for repos hosted on GitHub                     |
| `*/workflows/daily-development-log.yml`          | Writes the daily report if the laptop didn't         |
| `shared-knowledge-hub/README.md`                 | Anything put in this folder is shared with the hub   |
| `shared-knowledge-hub/Docs, Decks, Media, SOPs`  | Ready-made folders for documents, decks and videos   |
| `project-development-log/`                       | Daily reports (and `weekly/` summaries)              |
| `CLAUDE.md`                                      | Rules for Claude Code in this repo                   |
| `AGENTS.md`                                      | Same rules for Codex                                 |
| `.gitattributes`                                 | Big files stored with Git LFS                        |
| `.vorldx/config.example.json`                    | The hub settings `vorldx` reads (no secrets)         |

## After creating a repository from this template

1. Rename `.vorldx/config.example.json` to `.vorldx/config.json` and set
   `project`, `division`, `host` and `repo_url`.
2. Ask an admin to run `vorldx-hub link-project <project> <repo-url> forgejo`,
   or connect it yourself from **Projects → Connect a project** in the portal.
3. Delete the workflows folder for the host you don't use (`.github/` on
   Forgejo, `.forgejo/` on GitHub).
