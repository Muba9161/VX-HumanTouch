import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { getServerEnv } from '@/server/config/env';

/**
 * The Command line page lists every vorldx-hub command. The list is read from
 * scripts/lib/hub/help.sh (HUB_COMMANDS), the same table `vorldx-hub help`
 * prints, so the page and the tool never disagree.
 */

export interface HubCommand {
  group: string;
  name: string;
  usage: string;
  what: string;
  example: string;
}

export function parseHubCommands(source: string): HubCommand[] {
  const block = /HUB_COMMANDS=\(\r?\n([\s\S]*?)\r?\n\)/.exec(source)?.[1] ?? '';
  const out: HubCommand[] = [];
  for (const line of block.split('\n')) {
    const m = /^\s*"(.*)"\s*$/.exec(line);
    if (!m) continue;
    const [group, name, usage, what, example] = m[1].replace(/\\"/g, '"').split('^');
    if (group && name && usage)
      out.push({ group, name, usage, what: what ?? '', example: example ?? '' });
  }
  return out;
}

export function groupCommands(commands: HubCommand[]): { group: string; commands: HubCommand[] }[] {
  const groups: { group: string; commands: HubCommand[] }[] = [];
  for (const c of commands) {
    const last = groups.at(-1);
    if (last?.group === c.group) last.commands.push(c);
    else groups.push({ group: c.group, commands: [c] });
  }
  return groups;
}

export async function hubCommands(): Promise<HubCommand[]> {
  const file = path.join(getServerEnv().VX_REPO_DIR, 'scripts/lib/hub/help.sh');
  return parseHubCommands(await readFile(file, 'utf8'));
}
