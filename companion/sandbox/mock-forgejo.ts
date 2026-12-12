import http from 'node:http';
import { HUB, NEW_SHA, OLD_SHA, SOP_PATH, SOP_VERSIONS, USERS } from './fixtures';
import type { Sandbox } from './settings';

/**
 * A stand-in for the parts of Forgejo the companion talks to: its REST API,
 * and the OAuth2 sign-in (authorize page and token exchange), so signing in
 * works locally exactly as on the server. Pages that only Forgejo has (the
 * dashboard, pull requests, settings) answer with a short explanation.
 */

const BOT = {
  id: 3,
  login: 'vorldx-sync-bot',
  full_name: 'VorldX Sync Bot',
  email: 'bot@vorldx.com',
  is_admin: false,
} as const;
type User = (typeof USERS)[keyof typeof USERS] | typeof BOT;

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function page(title: string, body: string): string {
  return `<!doctype html><html lang="en-IN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)} · VorldX Human Touch (preview)</title>
<style>
  body{margin:0;font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;background:#F8FAFD;color:#0E1A24}
  header{background:#0D273B;color:#fff;padding:14px 20px;font-weight:600}
  main{max-width:440px;margin:40px auto;padding:0 16px}
  .card{background:#fff;border:1px solid #DDEAF5;border-radius:12px;padding:20px}
  a.btn{display:flex;align-items:center;min-height:44px;margin-top:10px;padding:0 16px;border-radius:8px;
    background:#2B7CAB;color:#fff;text-decoration:none;font-weight:600}
  a.btn.alt{background:#fff;color:#0E1A24;border:1px solid #DDEAF5}
  p.note{color:#515252;font-size:14px}
</style></head><body><header>VorldX Human Touch · local preview</header><main><div class="card">${body}</div></main></body></html>`;
}

export function startMockForgejo(sb: Sandbox): Promise<http.Server> {
  const tokenUser = (token: string): User | null => {
    if (token === sb.tokens.exec) return USERS.doc;
    if (token === sb.tokens.employee) return USERS.meera;
    if (token === sb.botToken) return BOT;
    return null;
  };
  const tokenFor = (login: string) =>
    login === 'doc' ? sb.tokens.exec : login === 'meera' ? sb.tokens.employee : null;

  const commit = (sha: string, login: string, date: string, message: string) => ({
    sha,
    html_url: `${sb.publicUrl}/${HUB}/commit/${sha}`,
    created: date,
    commit: {
      message,
      author: { name: login, email: `${login}@vorldx.com`, date },
      committer: { name: login, email: `${login}@vorldx.com`, date },
    },
    author: { login },
    committer: { login },
    parents: [],
  });

  const pull = (number: number, title: string, extra: Record<string, unknown> = {}) => ({
    id: number,
    number,
    title,
    body: '',
    state: 'open',
    html_url: `${sb.publicUrl}/${HUB}/pulls/${number}`,
    merged: false,
    merged_at: null,
    merge_commit_sha: null,
    mergeable: true,
    created_at: daysAgo(3),
    updated_at: daysAgo(1),
    user: { login: 'arjun' },
    labels: [],
    head: { ref: 'arjun-patch-1', sha: OLD_SHA },
    base: { ref: 'main', sha: NEW_SHA },
    ...extra,
  });

  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', `http://127.0.0.1:${sb.forgejoPort}`);
    const send = (status: number, body: unknown, type = 'application/json') => {
      res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
      res.end(typeof body === 'string' ? body : JSON.stringify(body));
    };

    // --- OAuth2: the sign-in page and the token exchange ---------------------
    if (url.pathname === '/login/oauth/authorize') {
      const redirect = url.searchParams.get('redirect_uri') ?? '';
      const state = url.searchParams.get('state') ?? '';
      // Only back to the companion's own callback, never anywhere else.
      if (!/^https?:\/\/[^/]+\/vorldx\/auth\/callback$/.test(redirect)) {
        return send(
          400,
          page('Sign-in error', '<h1>Unknown redirect</h1>'),
          'text/html; charset=utf-8',
        );
      }
      const link = (login: string) =>
        `${escapeHtml(redirect)}?code=${login}&amp;state=${encodeURIComponent(state)}`;
      return send(
        200,
        page(
          'Sign in',
          `<h1 style="margin-top:0">Sign in</h1>
<p>This is the local preview: pick who to be. On the server this is Forgejo's own sign-in.</p>
<a class="btn" href="${link('doc')}">Doc · Executive-Admin</a>
<a class="btn alt" href="${link('meera')}">Meera · employee (sales)</a>
<p class="note">No password: the preview has sample data only.</p>`,
        ),
        'text/html; charset=utf-8',
      );
    }
    if (url.pathname === '/login/oauth/access_token' && req.method === 'POST') {
      let raw = '';
      req.on('data', (chunk) => (raw += chunk));
      req.on('end', () => {
        const form = new URLSearchParams(raw);
        const login =
          form.get('grant_type') === 'refresh_token'
            ? (form.get('refresh_token') ?? '').replace(/^refresh-/, '')
            : (form.get('code') ?? '');
        const token = tokenFor(login);
        if (!token)
          return send(400, { error: 'invalid_grant', error_description: 'Unknown code.' });
        send(200, {
          access_token: token,
          token_type: 'bearer',
          expires_in: 3600,
          refresh_token: `refresh-${login}`,
        });
      });
      return;
    }

    // --- Forgejo's own pages: not part of the preview ------------------------
    if (!url.pathname.startsWith('/api/')) {
      return send(
        404,
        page(
          'Forgejo page',
          `<h1 style="margin-top:0">This page is part of Forgejo</h1>
<p><code>${escapeHtml(url.pathname)}</code> is served by Forgejo on the real portal. The local preview runs the companion only.</p>
<a class="btn" href="/connect">Connect a project</a>
<a class="btn alt" href="/vorldx/logs">Daily logs</a>
<a class="btn alt" href="/admin/vorldx">Admin console</a>`,
        ),
        'text/html; charset=utf-8',
      );
    }

    // --- The REST API ---------------------------------------------------------
    const user = tokenUser((req.headers.authorization ?? '').replace(/^(token|bearer)\s+/i, ''));
    const p = url.pathname.replace(/^\/api\/v1/, '');
    const hub = `/repos/${HUB}`;

    if (p === '/user') return user ? send(200, user) : send(401, { message: 'token is required' });
    if (!user) return send(401, { message: 'token is required' });
    if (p === '/user/settings') return send(200, { theme: 'forgejo-light' });
    if (p === '/user/teams') {
      const team =
        user.login === 'doc'
          ? { id: 1, name: 'Executive-Admins', permission: 'admin' }
          : { id: 9, name: 'div-sales', permission: 'write' };
      return send(200, [{ ...team, organization: { username: 'VorldX' } }]);
    }
    if (p === `${hub}/contents/divisions`) {
      return send(
        200,
        ['legal', 'marketing', 'operations', 'sales'].map((name) => ({
          type: 'dir',
          name,
          path: `divisions/${name}`,
          sha: OLD_SHA,
          size: 0,
        })),
      );
    }
    if (p === `${hub}/pulls` && req.method === 'GET') {
      if (url.searchParams.get('page') && url.searchParams.get('page') !== '1')
        return send(200, []);
      return send(200, [
        pull(66, 'Travel claims: 15 working days', {
          mergeable: false,
          labels: [{ id: 3, name: 'Conflict' }],
        }),
      ]);
    }
    if (p === `${hub}/pulls/65`) {
      return send(
        200,
        pull(65, 'Travel claims: 10-day deadline', {
          state: 'closed',
          merged: true,
          merged_at: daysAgo(1),
          merge_commit_sha: NEW_SHA,
          merged_by: { login: 'rahul' },
          user: { login: 'kabir' },
        }),
      );
    }
    if (p === `${hub}/commits` && url.searchParams.get('path') === SOP_PATH) {
      return send(200, [
        commit(NEW_SHA, 'kabir', daysAgo(1), 'Travel claims: 10-day deadline (#65)'),
        commit(OLD_SHA, 'arjun', daysAgo(9), 'Travel claims SOP (#52)'),
      ]);
    }
    if (p === `${hub}/raw/${SOP_PATH.split('/').map(encodeURIComponent).join('/')}`) {
      const ref = url.searchParams.get('ref') ?? '';
      const sha = Object.keys(SOP_VERSIONS).find((s) => s.startsWith(ref));
      return sha
        ? send(200, SOP_VERSIONS[sha], 'text/plain; charset=utf-8')
        : send(404, { message: 'not found' });
    }
    return send(404, { message: `mock: no ${req.method} ${p}` });
  });
  return new Promise((resolve) =>
    server.listen(sb.forgejoPort, '127.0.0.1', () => resolve(server)),
  );
}
