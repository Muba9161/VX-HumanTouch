#!/usr/bin/env bash
# Help text for vorldx-hub: one entry per command, grouped as on the admin
# console's Command line page. Format of each entry:
#   group^command^usage^what it does^example  (^ because usages contain |)

HUB_COMMANDS=(
  "People^add-user^add-user <username> <email> [division] [--name \"Full Name\"] [--maintainer]^Create an account with a temporary password; they set their own on first sign-in^vorldx-hub add-user ritu ritu@vorldx.com marketing"
  "People^bulk-users^bulk-users <file.csv>^Create many accounts from username,email,division rows^vorldx-hub bulk-users new-joiners.csv"
  "People^list-users^list-users [--division <slug>] [--json]^Who has an account, their division and last sign-in^vorldx-hub list-users --division sales"
  "People^reset-password^reset-password <username>^Give someone a new temporary password^vorldx-hub reset-password anita"
  "People^move-user^move-user <username> <division>^Change division; their past work stays where it is^vorldx-hub move-user arjun operations"
  "People^make-maintainer^make-maintainer <username>^Add to Knowledge-Maintainers so they can approve and merge^vorldx-hub make-maintainer rahul"
  "People^disable-user^disable-user <username>^Block sign-in for a leaver; everything they made is kept^vorldx-hub disable-user karan"
  "Divisions^add-division^add-division <slug> \"<Name>\"^Team, folder from the template, review rule, pushed to main^vorldx-hub add-division legal \"Legal & Compliance\""
  "Divisions^list-divisions^list-divisions [--json]^Every division with member and file counts^vorldx-hub list-divisions"
  "Divisions^rename-division^rename-division <slug> \"<New name>\"^Changes the display name; the folder keeps its slug^vorldx-hub rename-division legal \"Legal\""
  "Divisions^archive-division^archive-division <slug>^Makes the folder read-only; nothing is deleted^vorldx-hub archive-division events"
  "Projects and sync^link-project^link-project <slug> <repo-url> <github|forgejo|folder> [--pr --by <username> --division <slug>]^Map a code repository to projects/<slug>/^vorldx-hub link-project field-app https://vorldxhumantouch.com/VorldX/field-app forgejo"
  "Projects and sync^connect-code^connect-code <username> <project> [--division <slug>] [--host github|forgejo|folder]^Make a one-time connect command for someone^vorldx-hub connect-code omar billing-api"
  "Projects and sync^list-projects^list-projects [--json]^Connected projects and whether each is syncing^vorldx-hub list-projects"
  "Projects and sync^resync^resync <project>^Run the sync again now, for example after a token fix^vorldx-hub resync billing-api"
  "Projects and sync^unlink-project^unlink-project <project>^Stop syncing; the folder stays in the hub^vorldx-hub unlink-project billing-api"
  "Projects and sync^daily-digest^daily-digest [--week] [--save]^Today's (or this week's) progress across all projects^vorldx-hub daily-digest --week"
  "Versions^history^history <path>^Every version of a file: who, when and the message^vorldx-hub history divisions/operations/SOPs/2026-08-14_15-30_Travel-Claims-SOP.md"
  "Versions^restore-file^restore-file <path> <version> [--reason \"...\"]^Opens a pull request that brings the old version back^vorldx-hub restore-file divisions/operations/SOPs/2026-08-14_15-30_Travel-Claims-SOP.md 3f9c2ab --reason \"Finance keeps 15 days until Q1\""
  "Versions^revert-pr^revert-pr <number> [--reason \"...\"]^Opens a pull request that undoes a merged one^vorldx-hub revert-pr 65"
  "Backups and system^backup^backup^Database and all files to a .tar.gz; keeps the last 7^vorldx-hub backup"
  "Backups and system^list-backups^list-backups [--json]^The saved backups with size and date^vorldx-hub list-backups"
  "Backups and system^restore-backup^restore-backup <date> [--yes]^Roll the whole portal back to that night; asks you to confirm^vorldx-hub restore-backup 2026-12-10"
  "Backups and system^status^status [--json] [--write]^Website, SSL, database, runner, disk and last backup in one view^vorldx-hub status"
  "Backups and system^logs^logs <forgejo|runner|sync|companion> [lines]^Recent log lines when something looks wrong^vorldx-hub logs runner 100"
  "Backups and system^help^help [command]^Usage and an example for any command^vorldx-hub help add-user"
)

hub_known() {
  local entry
  for entry in "${HUB_COMMANDS[@]}"; do
    IFS='^' read -r _ name _ _ _ <<<"$entry"
    [[ "$name" == "$1" ]] && return 0
  done
  return 1
}

hub_help() {
  local want="${1:-}" entry group name usage what example last=""
  if [[ -n "$want" ]]; then
    for entry in "${HUB_COMMANDS[@]}"; do
      IFS='^' read -r group name usage what example <<<"$entry"
      if [[ "$name" == "$want" ]]; then
        printf 'Usage:    vorldx-hub %s\n\n%s.\n\nExample:  %s\n' "$usage" "$what" "$example"
        return 0
      fi
    done
    echo "No such command: $want. Run 'vorldx-hub help' for the list." >&2
    return 64
  fi
  echo "vorldx-hub: VorldX Human Touch admin commands ($VX_DOMAIN)"
  for entry in "${HUB_COMMANDS[@]}"; do
    IFS='^' read -r group name usage what example <<<"$entry"
    if [[ "$group" != "$last" ]]; then
      printf '\n%s\n' "$group"
      last="$group"
    fi
    if ((${#usage} > 52)); then
      printf '  %s\n  %-52s %s\n' "$usage" "" "$what"
    else
      printf '  %-52s %s\n' "$usage" "$what"
    fi
  done
  printf '\nRun "vorldx-hub help <command>" for an example.\n'
}
