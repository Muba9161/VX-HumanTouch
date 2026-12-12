import Link from 'next/link';
import { Page } from '@/components/layout/page';

export default function NotFound() {
  return (
    <Page caller={null} narrow>
      <h1 className="vx-h1">Page not found</h1>
      <p className="mt-2 text-muted">The link may be old, or the page has moved.</p>
      <Link href="/" className="vx-btn vx-btn-primary mt-2 self-start">
        Go to the portal
      </Link>
    </Page>
  );
}
