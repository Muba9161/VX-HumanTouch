import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { getServerEnv } from '@/server/config/env';
import { NotFoundError } from '@/server/lib/http';

/**
 * The files the hub hands out to projects: the connect script, the vorldx
 * command, the hub -> project sync engine, and the project kit (workflows,
 * READMEs, LFS rules, AI rules). They are read from the deployed repository,
 * so what people download is exactly what is in version control.
 */

export const KIT_SCRIPTS = {
  'connect.sh': 'scripts/kit/connect.sh',
  vorldx: 'scripts/kit/vorldx',
  'vorldx-hub-sync': 'scripts/kit/vorldx-hub-sync',
} as const;
export type KitScript = keyof typeof KIT_SCRIPTS;

const PROJECT_KIT_DIR = 'seeds/project-kit';
const MAX_KIT_FILE = 512 * 1024;

/** Absolute, so the containment check below also holds for a relative VX_REPO_DIR (local dev). */
function repoDir(): string {
  return path.resolve(getServerEnv().VX_REPO_DIR);
}

export function isKitScript(name: string): name is KitScript {
  return Object.hasOwn(KIT_SCRIPTS, name);
}

export async function readKitScript(name: KitScript): Promise<string> {
  return readFile(path.join(repoDir(), KIT_SCRIPTS[name]), 'utf8');
}

/** A file from seeds/project-kit/, refusing anything outside it. */
export async function readProjectKitFile(
  relative: string,
): Promise<{ body: Buffer; name: string }> {
  if (
    !/^[A-Za-z0-9._/-]{1,200}$/.test(relative) ||
    relative.split('/').some((s) => s === '..' || s === '' || s === '.')
  ) {
    throw new NotFoundError('No such kit file.');
  }
  const base = path.join(repoDir(), PROJECT_KIT_DIR);
  const full = path.resolve(base, relative);
  if (!full.startsWith(base + path.sep)) throw new NotFoundError('No such kit file.');
  try {
    const info = await stat(full);
    if (!info.isFile() || info.size > MAX_KIT_FILE) throw new NotFoundError('No such kit file.');
    return { body: await readFile(full), name: path.basename(full) };
  } catch (err) {
    if (err instanceof NotFoundError) throw err;
    throw new NotFoundError('No such kit file.');
  }
}

/** Content type for a kit file: shell scripts and YAML are served as text. */
export function kitContentType(name: string): string {
  if (name.endsWith('.json')) return 'application/json; charset=utf-8';
  if (name.endsWith('.md')) return 'text/markdown; charset=utf-8';
  return 'text/plain; charset=utf-8';
}
