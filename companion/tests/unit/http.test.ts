import { describe, expect, it, vi } from 'vitest';
import {
  ForbiddenError,
  handleApiError,
  readBody,
  respond,
  shellLines,
  ValidationError,
  wantsShell,
} from '@/server/lib/http';

const req = (url: string, init?: RequestInit) => new Request(`http://localhost${url}`, init);

describe('shell answers for the vorldx command', () => {
  it('is chosen by ?format or Accept', () => {
    expect(wantsShell(req('/x?format=shell'))).toBe(true);
    expect(wantsShell(req('/x?format=text'))).toBe(true);
    expect(wantsShell(req('/x', { headers: { accept: 'text/plain' } }))).toBe(true);
    expect(wantsShell(req('/x?format=json', { headers: { accept: 'text/plain' } }))).toBe(false);
    expect(wantsShell(req('/x'))).toBe(false);
  });

  it('writes one key=value per line, never a line break inside a value', () => {
    expect(shellLines({ a: '1', b: 'two\nlines', c: null, d: true })).toBe(
      'a=1\nb=two lines\nc=\nd=true\n',
    );
  });

  it('respond() follows the request', async () => {
    const shell = respond(req('/x?format=shell'), { pr_number: 12 });
    expect(shell.headers.get('content-type')).toContain('text/plain');
    expect(await shell.text()).toBe('pr_number=12\n');
    const json = respond(req('/x'), { pr_number: 12 }, 201);
    expect(json.status).toBe(201);
    expect(await json.json()).toEqual({ pr_number: 12 });
  });
});

describe('errors', () => {
  it('keeps the status and message, in either format', async () => {
    const shell = handleApiError(req('/x?format=shell'), new ForbiddenError('No.'));
    expect(shell.status).toBe(403);
    expect(await shell.text()).toBe('error=No.\ncode=FORBIDDEN\n');
    const json = handleApiError(req('/x'), new ValidationError('Bad.', { project: 'Required.' }));
    expect(await json.json()).toEqual({
      error: { code: 'VALIDATION_ERROR', message: 'Bad.', fieldErrors: { project: 'Required.' } },
    });
  });

  it('hides unexpected errors', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const res = handleApiError(req('/x'), new Error('database password is hunter2'));
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain('hunter2');
  });
});

describe('readBody', () => {
  it('reads JSON, forms and nothing', async () => {
    expect(
      await readBody(
        req('/x', {
          method: 'POST',
          body: '{"a":1}',
          headers: { 'content-type': 'application/json' },
        }),
      ),
    ).toEqual({ a: 1 });
    const form = new FormData();
    form.set('project', 'crm-app');
    form.set('file', new File(['# report'], 'r.md'));
    const body = await readBody(req('/x', { method: 'POST', body: form }));
    expect(body.project).toBe('crm-app');
    expect(body.file).toBeInstanceOf(File);
    expect(await readBody(req('/x', { method: 'POST', body: '' }))).toEqual({});
  });

  it('rejects other bodies', async () => {
    await expect(readBody(req('/x', { method: 'POST', body: '[1,2]' }))).rejects.toBeInstanceOf(
      ValidationError,
    );
    await expect(readBody(req('/x', { method: 'POST', body: 'not json' }))).rejects.toBeInstanceOf(
      ValidationError,
    );
  });
});
