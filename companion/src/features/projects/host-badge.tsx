import { Badge, type Tone } from '@/components/ui/badge';

const HOST: Record<string, { label: string; tone: Tone }> = {
  github: { label: 'GitHub', tone: 'neutral' },
  forgejo: { label: 'Forgejo', tone: 'secondary' },
  folder: { label: 'Not in Git', tone: 'primary' },
};

export function HostBadge({ host }: { host: string }) {
  const h = HOST[host] ?? HOST.folder;
  return <Badge tone={h.tone}>{h.label}</Badge>;
}

/** "github.com/vorldx/crm-app", or for a folder "priya’s computer · vorldx sync". */
export function whereItLives(host: string, repoUrl: string, connectedBy: string): string {
  if (host === 'folder' || !repoUrl) return `${connectedBy}’s computer · vorldx sync`;
  return repoUrl.replace(/^https?:\/\//, '');
}
