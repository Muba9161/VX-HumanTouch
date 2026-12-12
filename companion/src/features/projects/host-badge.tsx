/** Where a project lives, as the artifact's solid pills: GitHub, Forgejo, Not in Git. */
const HOST: Record<string, { label: string; className: string }> = {
  github: { label: 'GitHub', className: 'bg-neutral-strong text-white' },
  forgejo: { label: 'Forgejo', className: 'bg-secondary text-white' },
  folder: { label: 'Not in Git', className: 'bg-neutral text-white' },
};

export function HostBadge({ host }: { host: string }) {
  const h = HOST[host] ?? HOST.folder;
  return (
    <span
      className={`inline-flex self-start rounded-full px-2 py-0.5 text-xs font-semibold ${h.className}`}
    >
      {h.label}
    </span>
  );
}

/** "github.com/vorldx/crm-app", or for a folder "priya’s computer · vorldx sync". */
export function whereItLives(host: string, repoUrl: string, connectedBy: string): string {
  if (host === 'folder' || !repoUrl) return `${connectedBy}’s computer · vorldx sync`;
  return repoUrl.replace(/^https?:\/\//, '');
}
