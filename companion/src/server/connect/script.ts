import { getServerEnv, hubRepoFullName } from '@/server/config/env';
import { readKitScript } from '@/server/kit/files';

/**
 * The personal script /c/<CODE> returns: the settings from the code (and two
 * fresh tokens) in front of scripts/kit/connect.sh, which is published as is
 * at /connect.sh so anyone can read what it does.
 */

/** Quote a value for bash: 'it'\''s'. Rejects line breaks and NUL. */
export function shellQuote(value: string): string {
  if (/[\r\n\0]/.test(value)) throw new Error('A script value contains a line break.');
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

export interface ScriptSettings {
  user: string;
  project: string;
  division: string;
  host: string;
  userToken: string;
  projectToken: string;
}

export async function personalScript(settings: ScriptSettings): Promise<string> {
  const env = getServerEnv();
  const body = await readKitScript('connect.sh');
  const vars: [string, string][] = [
    ['VX_HUB_URL', env.VX_PUBLIC_URL.replace(/\/$/, '')],
    ['VX_HUB_REPO', hubRepoFullName(env)],
    ['VX_USER', settings.user],
    ['VX_PROJECT', settings.project],
    ['VX_DIVISION', settings.division],
    ['VX_HOST', settings.host],
    ['VX_USER_TOKEN', settings.userToken],
    ['VX_PROJECT_TOKEN', settings.projectToken],
  ];
  const header = [
    '#!/usr/bin/env bash',
    '# Your personal VorldX connect command: it works once. What it runs is below,',
    `# and is published at ${env.VX_PUBLIC_URL.replace(/\/$/, '')}/connect.sh`,
    ...vars.map(([k, v]) => `export ${k}=${shellQuote(v)}`),
    '',
  ].join('\n');
  return `${header}${body.replace(/^#!.*\n/, '')}`;
}

/** What /c/<CODE> answers when the code cannot be used: a script that explains, then stops. */
export function errorScript(reason: string): string {
  const url = getServerEnv().VX_PUBLIC_URL.replace(/\/$/, '');
  return [
    '#!/usr/bin/env bash',
    `printf '\\033[31m✗\\033[0m %s\\n' ${shellQuote(reason)} >&2`,
    `printf '  Get a new command at %s\\n' ${shellQuote(`${url}/connect`)} >&2`,
    'exit 1',
    '',
  ].join('\n');
}
