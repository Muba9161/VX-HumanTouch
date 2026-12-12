# Project development log

Every working day at 19:00 (IST) a report is written here as
`YYYY-MM-DD_Daily-Report.md` and delivered to the VorldX Knowledge Hub, where
leadership and maintainers read it under **Daily logs**. On Fridays a one-page
summary of the week is added under `weekly/` as `YYYY-Www_Weekly-Summary.md`.

Each report has four parts: **Done today**, **In progress**, **Blocked or
risky** and **Next**, with a header line of commits, pull requests and people.
It is built from the day's commits, pull requests, changes to
`shared-knowledge-hub/`, and the optional `notes.md` in this folder. If Claude
Code or Codex is installed it writes the summary; otherwise it lists them plainly.

- `vorldx log` writes or updates today's report now.
- `vorldx log --week` writes this week's summary.
- Put anything the commits don't show (blockers, decisions, waiting on someone)
  in `notes.md`; it is read when the report is written.

Reports skip review so they arrive on time. Nothing else in the hub does.
