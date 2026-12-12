import type { Metadata } from 'next';
import { Page, PageTitle } from '@/components/layout/page';
import { ConnectWizard } from '@/features/connect/connect-wizard';
import { requirePageCaller } from '@/server/auth/guards';
import { listDivisions } from '@/server/forgejo/hub';

export const metadata: Metadata = { title: 'Connect a project' };
export const dynamic = 'force-dynamic';

export default async function ConnectPage({
  searchParams,
}: {
  searchParams: Promise<{ project?: string }>;
}) {
  const caller = await requirePageCaller('/connect');
  const { project = '' } = await searchParams;
  const divisions = await listDivisions(caller.auth).catch(() => []);
  return (
    <Page caller={caller} current="connect">
      <PageTitle title="Connect a project you already work on">
        <span className="text-base">
          Two steps. No token to paste, no questions in the terminal.
        </span>
      </PageTitle>
      <ConnectWizard divisions={divisions} initialProject={project} />
      <p className="vx-note-text m-0">
        Want to read what the command does first? It is published at{' '}
        <a className="vx-link" href="/connect.sh">
          /connect.sh
        </a>
        .
      </p>
    </Page>
  );
}
