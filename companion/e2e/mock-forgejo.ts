import http from 'node:http';
import { HUB, NEW_SHA, OLD_SHA, SOP_PATH, SOP_VERSIONS, USERS } from './fixtures';
import { E2E } from './settings';

/**
 * A stand-in for the parts of Forgejo's API the companion pages call. Tokens
 * map to the two test users; anything else is a 404, like Forgejo.
 */

const BOT = {
  id: 3,
  login: 'vorldx-sync-bot',
  full_name: 'VorldX Sync Bot',
  email: 'bot@vorldx.com',
  is_admin: false,
} as const;
type User = (typeof USERS)[keyof typeof USERS] | typeof BOT;

function caller(req: http.IncomingMessage): User | null {
  const token = (req.headers.authorization ?? '').replace(/^(token|bearer)\s+/i, '');
  if (token === E2E.tokens.exec) return USERS.doc;
  if (token === E2E.tokens.employee) return USERS.meera;
  if (token === E2E.botToken) return BOT;
  return null;
}

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();

function commit(sha: string, login: string, date: string, message: string) {
  return {
    sha,
    html_url: `${E2E.baseUrl}/${HUB}/commit/${sha}`,
    created: date,
    commit: {
      message,
      author: { name: login, email: `${login}@vorldx.com`, date },
      committer: { name: login, email: `${login}@vorldx.com`, date },
    },
    author: { login },
    committer: { login },
    parents: [],
  };
}

function pull(number: number, title: string, extra: Record<string, unknown> = {}) {
  return {
    id: number,
    number,
    title,
    body: '',
    state: 'open',
    html_url: `${E2E.baseUrl}/${HUB}/pulls/${number}`,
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
  };
}

export function startMockForgejo(): Promise<http.Server> {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', `http://127.0.0.1:${E2E.forgejoPort}`);
    const send = (status: number, body: unknown, type = 'application/json') => {
      res.writeHead(status, { 'content-type': type });
      res.end(typeof body === 'string' ? body : JSON.stringify(body));
    };
    const user = caller(req);
    const p = url.pathname.replace(/^\/api\/v1/, '');
    const hub = `/repos/${HUB}`;

    if (p === '/user') return user ? send(200, user) : send(401, { message: 'token is required' });
    if (!user) return send(401, { message: 'token is required' });
    if (p === '/user/teams') {
      const teams =
        user.login === 'doc'
          ? [
              {
                id: 1,
                name: 'Executive-Admins',
                permission: 'admin',
                organization: { username: 'VorldX' },
              },
            ]
          : [
              {
                id: 9,
                name: 'div-sales',
                permission: 'write',
                organization: { username: 'VorldX' },
              },
            ];
      return send(200, teams);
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
    server.listen(E2E.forgejoPort, '127.0.0.1', () => resolve(server)),
  );
}
