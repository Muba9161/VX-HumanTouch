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

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Keep generated agent docs out of the project (generated .md lives in local-docs/).
  agentRules: false,
  experimental: { agentUpgrade: false },
  async headers() {
    return [{ source: '/(.*)', headers: securityHeaders }];
  },
};

export default nextConfig;
