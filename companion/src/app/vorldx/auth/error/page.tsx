import type { Metadata } from 'next';
import Link from 'next/link';
import { Page } from '@/components/layout/page';
import { Notice } from '@/components/ui/notice';

export const metadata: Metadata = { title: 'Sign-in did not finish' };

const REASONS: Record<string, string> = {
  denied: "The sign-in was cancelled on Forgejo's page.",
  expired: 'The sign-in took too long or was started in another tab.',
  disabled: 'This account is disabled. Ask your Knowledge Hub maintainer.',
};

export default async function AuthErrorPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  const { reason = 'expired' } = await searchParams;
  return (
    <Page caller={null} narrow>
      <Notice tone="warn" title="Sign-in did not finish">
        {REASONS[reason] ?? REASONS.expired}
      </Notice>
      <Link href="/vorldx/auth/login" className="vx-btn vx-btn-primary mt-2 self-start">
        Try again
      </Link>
    </Page>
  );
}
