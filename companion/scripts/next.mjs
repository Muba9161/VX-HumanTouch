/**
 * npm run dev | npm start: Next.js on the PORT and HOST settings.
 *
 * PORT defaults to 3100 (Forgejo has 3000 on this computer and on the server).
 * Without HOST, Next.js listens on all addresses. The server's systemd unit starts
 * Next.js itself, on localhost behind nginx, and does not use this file.
 */
process.env.PORT ||= '3100';
if (process.env.HOST) process.argv.push('--hostname', process.env.HOST);

await import('next/dist/bin/next');
