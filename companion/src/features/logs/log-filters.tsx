import Link from 'next/link';

/** Today · This week · Pick a date. A plain GET form: works without JavaScript. */
export function LogFilters({
  view,
  day,
  today,
}: {
  view: 'day' | 'week';
  day: string;
  today: string;
}) {
  const pill = (active: boolean) =>
    `flex min-h-10 items-center rounded-full px-4 text-sm font-semibold ${active ? 'bg-nav text-nav-text' : 'border border-line bg-raised text-text hover:bg-hover'}`;
  return (
    <div className="mb-6 flex flex-wrap items-center gap-2">
      <Link
        href="/vorldx/logs"
        className={pill(view === 'day' && day === today)}
        aria-current={view === 'day' && day === today ? 'page' : undefined}
      >
        Today
      </Link>
      <Link
        href="/vorldx/logs?view=week"
        className={pill(view === 'week')}
        aria-current={view === 'week' ? 'page' : undefined}
      >
        This week
      </Link>
      <form method="get" action="/vorldx/logs" className="flex items-center gap-2">
        <label htmlFor="log-date" className="sr-only">
          Pick a date
        </label>
        <input
          id="log-date"
          type="date"
          name="date"
          defaultValue={view === 'day' ? day : ''}
          max={today}
          className="vx-input min-h-10 w-auto py-1 text-sm"
        />
        <button type="submit" className={pill(view === 'day' && day !== today)}>
          Pick a date
        </button>
      </form>
    </div>
  );
}
