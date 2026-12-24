import type { NextConfig } from 'next';

// The companion sits behind nginx on the portal's own domain (see
// deploy/nginx/routes.conf), so pages and the browser share Forgejo's origin.
const securityHeaders = [
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  // An internal portal: never in search results.
  { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
];

const isDev = process.env.NODE_ENV === 'development';

/** The host people open in development, e.g. a VS Code dev tunnel set as VX_PUBLIC_URL. */
function publicHost(): string[] {
  try {
    return process.env.VX_PUBLIC_URL ? [new URL(process.env.VX_PUBLIC_URL).hostname] : [];
  } catch {
    return [];
  }
}

/** Whether an address is this dev server itself: passing pages on to it would never end. */
function isSelf(address: string): boolean {
  const { hostname, port } = new URL(address);
  return ['127.0.0.1', 'localhost', '[::1]'].includes(hostname) && port === process.env.PORT;
}

const forgejo = (process.env.FORGEJO_INTERNAL_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');
/** Development only: pages the companion does not have, "/" included, come from Forgejo. */
const handsPagesToForgejo = isDev && !isSelf(forgejo);

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The sandbox (browser tests, npm run preview) builds into its own folder, beside npm run dev.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // Development only: the dev server's scripts may load from VS Code dev tunnels and VX_PUBLIC_URL.
  allowedDevOrigins: ['**.devtunnels.ms', ...publicHost()],
  poweredByHeader: false,
  // Keep generated agent docs out of the project (generated .md lives in local-docs/).
  agentRules: false,
  experimental: { agentUpgrade: false },
  async headers() {
    return [{ source: '/(.*)', headers: securityHeaders }];
  },
  // The companion on its own has no home page. On the server nginx sends "/" to Forgejo first.
  async redirects() {
    if (handsPagesToForgejo) return [];
    return [{ source: '/', destination: '/connect', permanent: false }];
  },
  // Development only, like nginx on the server: whatever is not a companion route (Forgejo's
  // sign-in, pull requests, settings) goes to Forgejo at FORGEJO_INTERNAL_URL.
  async rewrites() {
    if (!handsPagesToForgejo) return [];
    return {
      beforeFiles: [],
      afterFiles: [],
      fallback: [{ source: '/:path*', destination: `${forgejo}/:path*` }],
    };
  },
};

export default nextConfig;
