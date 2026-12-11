import Link from 'next/link';
import { Page } from '@/components/layout/page';

export default function NotFound() {
  return (
    <Page caller={null} width="max-w-xl">
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p className="mt-2 text-muted">The link may be old, or the page has moved.</p>
      <Link href="/" className="vx-btn vx-btn-primary mt-4">
        Go to the portal
      </Link>
    </Page>
  );
}
