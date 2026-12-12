import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { groupCommands, hubCommands, parseHubCommands } from '@/server/admin/cli-reference';
import { errorScript, personalScript, shellQuote } from '@/server/connect/script';
import { isKitScript, readProjectKitFile } from '@/server/kit/files';
import { NotFoundError } from '@/server/lib/http';
import { useTestEnv } from './env';

beforeEach(() => useTestEnv());

describe('shellQuote', () => {
  it('quotes anything bash could interpret', () => {
    expect(shellQuote('plain')).toBe("'plain'");
    expect(shellQuote("it's")).toBe(`'it'\\''s'`);
    expect(shellQuote('$(rm -rf ~)`x`')).toBe("'$(rm -rf ~)`x`'");
    expect(() => shellQuote('two\nlines')).toThrow();
  });
});

describe('the personal connect script', () => {
  it('puts the settings in front of connect.sh, once', async () => {
    const script = await personalScript({
      user: 'meera',
      project: 'crm-app',
      division: 'sales',
      host: 'github',
      userToken: 'a'.repeat(40),
      projectToken: 'b'.repeat(40),
    });
    expect(script.startsWith('#!/usr/bin/env bash\n')).toBe(true);
    expect(script.match(/^#!/gm)).toHaveLength(1);
    expect(script).toContain("export VX_HUB_URL='https://vorldxhumantouch.com'");
    expect(script).toContain("export VX_HUB_REPO='VorldX/vorldx-knowledge-hub'");
    expect(script).toContain("export VX_PROJECT='crm-app'");
    expect(script).toContain(`export VX_USER_TOKEN='${'a'.repeat(40)}'`);
    expect(script).toContain('main "$@"');
  });

  it('explains a bad code and stops', () => {
    const script = errorScript('This code was already used.');
    expect(script).toContain("'This code was already used.'");
    expect(script).toContain("'https://vorldxhumantouch.com/connect'");
    expect(script.trimEnd().endsWith('exit 1')).toBe(true);
  });
});

describe('kit files', () => {
  it('serves only the named scripts', () => {
    expect(isKitScript('vorldx')).toBe(true);
    expect(isKitScript('connect.sh')).toBe(true);
    expect(isKitScript('../.env')).toBe(false);
    expect(isKitScript('toString')).toBe(false);
  });

  it('serves project-kit files when VX_REPO_DIR is relative (local development)', async () => {
    useTestEnv({
      VX_REPO_DIR:
        path.relative(process.cwd(), path.resolve(import.meta.dirname, '../../..')) || '.',
    });
    const file = await readProjectKitFile('ai-rules.md');
    expect(file.body.length).toBeGreaterThan(0);
    await expect(readProjectKitFile('../../.env')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('serves project-kit files and nothing outside it', async () => {
    const file = await readProjectKitFile('workflows/github/push-knowledge-to-hub.yml');
    expect(file.body.toString()).toContain('KNOWLEDGE_HUB_TOKEN');
    for (const bad of [
      '../../.env',
      '/etc/passwd',
      'workflows/../../../deploy/versions.env',
      'workflows',
      '',
    ]) {
      await expect(readProjectKitFile(bad)).rejects.toBeInstanceOf(NotFoundError);
    }
  });
});

describe('command reference', () => {
  it('reads every vorldx-hub command from help.sh, grouped as on the canvas', async () => {
    const commands = await hubCommands();
    expect(commands.length).toBeGreaterThanOrEqual(25);
    expect(groupCommands(commands).map((g) => g.group)).toEqual([
      'People',
      'Divisions',
      'Projects and sync',
      'Versions',
      'Backups and system',
    ]);
    const add = commands.find((c) => c.name === 'add-division')!;
    expect(add.usage).toBe('add-division <slug> "<Name>"');
  });

  it('parses Windows line endings too', () => {
    const src = 'HUB_COMMANDS=(\r\n  "People^x^x <a>^Does x^vorldx-hub x a"\r\n)\r\n';
    expect(parseHubCommands(src)).toEqual([
      { group: 'People', name: 'x', usage: 'x <a>', what: 'Does x', example: 'vorldx-hub x a' },
    ]);
  });
});
