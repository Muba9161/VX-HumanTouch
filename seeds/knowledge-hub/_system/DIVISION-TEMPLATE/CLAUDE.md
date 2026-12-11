# {{DIVISION_NAME}}: rules for AI assistants

The hub-wide rules in the root `CLAUDE.md` apply here too. In addition:

- Branches for this division start with `{{DIVISION_SLUG}}/`, for example
  `{{DIVISION_SLUG}}/<username>-<YYYY-MM-DD>-<topic>`.
- Documents go in `divisions/{{DIVISION_SLUG}}/Docs/`, procedures in `SOPs/`,
  and decks, PDFs, videos and images in `Decks-and-Media/` (Git LFS).
- An SOP starts with its purpose and who it is for, then numbered steps, then
  who approves exceptions. Keep each step to one action.
- Never move or rename files outside `divisions/{{DIVISION_SLUG}}/`.
- Commit messages use the division as scope:
  `docs({{DIVISION_SLUG}}): <what changed>`.
