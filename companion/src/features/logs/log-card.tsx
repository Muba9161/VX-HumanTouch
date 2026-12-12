import { Badge, REPORT_TONE } from '@/components/ui/badge';
import type { LogCard } from '@/server/logs/board';

/** One project's report card (canvas: Daily logs in the hub). */
export function LogCardView({ card }: { card: LogCard }) {
  return (
    <article className="vx-card flex flex-col gap-2 p-4" aria-labelledby={`log-${card.project}`}>
      <div className="flex items-center gap-2">
        <h2
          id={`log-${card.project}`}
          className="m-0 min-w-0 flex-1 break-words font-sans text-base font-bold"
        >
          {card.project}
        </h2>
        <Badge tone={REPORT_TONE[card.state] ?? 'neutral'}>{card.state}</Badge>
      </div>
      <span className="text-[13px] text-muted">{card.meta}</span>
      <p className="m-0 text-sm leading-normal">{card.done}</p>
      {card.blocked ? (
        <p className="m-0 rounded-lg bg-warn-soft px-2.5 py-1.5 text-sm leading-normal text-warn">
          {card.blocked}
        </p>
      ) : null}
      {card.url ? (
        <a href={card.url} className="vx-link mt-auto text-sm">
          Open full report
        </a>
      ) : null}
    </article>
  );
}
