import { Badge, REPORT_TONE } from '@/components/ui/badge';
import type { LogCard } from '@/server/logs/board';

/** One project's report card (canvas: Daily logs in the hub). */
export function LogCardView({ card }: { card: LogCard }) {
  return (
    <article className="vx-card flex flex-col gap-2 p-4" aria-labelledby={`log-${card.project}`}>
      <div className="flex items-start justify-between gap-3">
        <h2 id={`log-${card.project}`} className="min-w-0 break-words text-[17px] font-semibold">
          {card.project}
        </h2>
        <Badge tone={REPORT_TONE[card.state] ?? 'neutral'}>{card.state}</Badge>
      </div>
      <p className="text-sm text-muted">{card.meta}</p>
      <p className="text-[15px] leading-relaxed">{card.done}</p>
      {card.blocked ? (
        <p className="rounded-lg bg-warn-soft px-3 py-2 text-sm leading-relaxed text-warn">
          {card.blocked}
        </p>
      ) : null}
      {card.url ? (
        <a href={card.url} className="vx-link mt-auto pt-1 text-sm font-semibold">
          Open full report
        </a>
      ) : null}
    </article>
  );
}
