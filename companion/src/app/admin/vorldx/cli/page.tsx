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
    <div className="grid gap-4">
      <div>
        <h1 className="text-2xl font-semibold">Every admin command</h1>
        <p className="text-muted">
          Run on the server as vorldx-hub &lt;command&gt;. Each one also has a button in Site
          administration.
        </p>
      </div>
      {groups.length === 0 ? (
        <Notice tone="warn">The command list could not be read from the server.</Notice>
      ) : null}
      <div className="columns-1 gap-4 xl:columns-2">
        {groups.map((g) => (
          <section
            key={g.group}
            className="vx-card mb-4 break-inside-avoid p-4"
            aria-labelledby={`cli-${g.group}`}
          >
            <h2 id={`cli-${g.group}`} className="mb-2 text-lg font-semibold">
              {g.group}
            </h2>
            <dl className="grid gap-3">
              {g.commands.map((c) => (
                <div key={c.name}>
                  <dt className="break-words font-mono text-[14px] font-semibold">{c.usage}</dt>
                  <dd className="text-[15px] text-muted">{c.what}</dd>
                  {c.example ? (
                    <dd className="mt-0.5 break-words font-mono text-[13px] text-muted">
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
