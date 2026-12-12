import Link from 'next/link';

/** Today · This week · Pick a date, as pills (canvas). A plain GET form: works without JavaScript. */
export function LogFilters({
  view,
  day,
  today,
}: {
  view: 'day' | 'week';
  day: string;
  today: string;
}) {
  const isToday = view === 'day' && day === today;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Link href="/vorldx/logs" className="vx-pill" aria-current={isToday ? 'page' : undefined}>
        Today
      </Link>
      <Link
        href="/vorldx/logs?view=week"
        className="vx-pill"
        aria-current={view === 'week' ? 'page' : undefined}
      >
        This week
      </Link>
      <form method="get" action="/vorldx/logs" className="flex items-center gap-1.5">
        <label htmlFor="log-date" className="sr-only">
          Pick a date
        </label>
        <input
          id="log-date"
          type="date"
          name="date"
          defaultValue={view === 'day' ? day : ''}
          max={today}
          className="vx-input w-auto rounded-full text-sm"
        />
        <button
          type="submit"
          className={`vx-pill ${view === 'day' && !isToday ? 'vx-pill-active' : ''}`}
        >
          Pick a date
        </button>
      </form>
    </div>
  );
}
