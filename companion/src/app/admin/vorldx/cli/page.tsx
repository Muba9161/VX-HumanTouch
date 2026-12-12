import type { Metadata } from 'next';
import { Notice } from '@/components/ui/notice';
import { groupCommands, hubCommands, type HubCommand } from '@/server/admin/cli-reference';
import { requirePageCaller } from '@/server/auth/guards';

export const metadata: Metadata = { title: 'Command line' };
export const dynamic = 'force-dynamic';

/** Canvas: vorldx-hub command reference. */
export default async function CliPage() {
  const caller = await requirePageCaller('/admin/vorldx/cli');
  if (!caller.isExec) return null;
  let commands: HubCommand[] = [];
  try {
    commands = await hubCommands();
  } catch {
    // shown below
  }
  const groups = groupCommands(commands);
  return (
    <div className="flex flex-col">
      <header className="flex flex-col gap-2 bg-nav px-4 pb-6 pt-7 text-nav-text sm:px-10">
        <h1 className="vx-h1 text-[30px] sm:text-[34px]">Every admin command</h1>
        <p className="m-0 text-base text-on-dark-muted">
          Run on the server as{' '}
          <code className="font-mono text-[var(--vx-accent)]">vorldx-hub &lt;command&gt;</code>.
          Each one also has a button in Site administration.
        </p>
      </header>
      {groups.length === 0 ? (
        <div className="px-4 pt-6 sm:px-10">
          <Notice tone="warn">The command list could not be read from the server.</Notice>
        </div>
      ) : null}
      <div className="columns-1 gap-[22px] px-4 py-6 sm:px-10 xl:columns-2">
        {groups.map((g) => (
          <section
            key={g.group}
            className="vx-table mb-4 break-inside-avoid"
            aria-labelledby={`cli-${g.group}`}
          >
            <h2
              id={`cli-${g.group}`}
              className="m-0 bg-strong px-4 py-2.5 font-sans text-[15px] font-semibold"
            >
              {g.group}
            </h2>
            <dl className="m-0">
              {g.commands.map((c) => (
                <div key={c.name} className="border-t border-strong px-4 py-2.5">
                  <dt className="font-mono text-[13px] font-semibold [overflow-wrap:anywhere]">
                    {c.usage}
                  </dt>
                  <dd className="m-0 text-[13px] leading-snug text-muted">{c.what}</dd>
                  {c.example ? (
                    <dd className="m-0 mt-0.5 font-mono text-xs text-muted [overflow-wrap:anywhere]">
                      e.g. {c.example}
                    </dd>
                  ) : null}
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </div>
  );
}
