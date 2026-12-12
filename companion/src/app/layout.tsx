import type { Metadata, Viewport } from 'next';
import { Inter, JetBrains_Mono, Space_Grotesk } from 'next/font/google';
import type { ReactNode } from 'react';
import { pageCaller } from '@/server/auth/guards';
import type { ThemePreference } from '@/server/auth/identity';
import './globals.css';

// The artifact's typefaces, self-hosted by Next.js (no request to Google from people's browsers).
const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-inter',
  display: 'swap',
});
const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  weight: ['500', '600'],
  variable: '--font-space-grotesk',
  display: 'swap',
});
const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '600'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: { default: 'VorldX Human Touch', template: '%s · VorldX Human Touch' },
  description: 'The internal knowledge and project portal of VorldX Industries.',
  applicationName: 'VorldX Human Touch',
  // An internal, signed-in portal: never indexed (nginx also serves a Disallow-all robots.txt).
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: { index: false, follow: false },
  },
  icons: { icon: '/vorldx/brand/favicon.svg' },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#0D273B' },
    { media: '(prefers-color-scheme: dark)', color: '#06131D' },
  ],
};

/** Light by default; signed-in people get the theme they chose in Forgejo. */
async function themeAttribute(): Promise<'light' | 'dark' | undefined> {
  let theme: ThemePreference = 'light';
  try {
    theme = (await pageCaller())?.theme ?? 'light';
  } catch {
    // Signed out, or Forgejo or the database unreachable: stay light.
  }
  return theme === 'system' ? undefined : theme;
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en-IN"
      data-theme={await themeAttribute()}
      className={`${inter.variable} ${spaceGrotesk.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-dvh bg-surface antialiased">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-raised focus:px-4 focus:py-2"
        >
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
