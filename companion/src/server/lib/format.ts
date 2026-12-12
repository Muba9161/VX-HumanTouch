/**
 * Dates, durations and sizes as people at VorldX read them: India time,
 * "2 min ago", "1.4 GB". Shared by the pages and the API's text answers.
 */

export const TIME_ZONE = 'Asia/Kolkata';

const part = (date: Date, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, ...options }).format(date);

/** "2026-12-11" in India time. */
export function istDate(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/** "19:05" in India time. */
export function istTime(date: Date): string {
  return part(date, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
}

/** "2026-12-11 19:05" in India time. */
export function istDateTime(date: Date): string {
  return `${istDate(date)} ${istTime(date)}`;
}

/** "Friday 11 December". */
export function longDay(date: Date): string {
  return part(date, { weekday: 'long', day: 'numeric', month: 'long' });
}

/** "11 Dec". */
export function shortDay(date: Date): string {
  return part(date, { day: 'numeric', month: 'short' });
}

/** "Thu 10 Dec, 03:00". */
export function dayAndTime(date: Date): string {
  return `${part(date, { weekday: 'short', day: 'numeric', month: 'short' })}, ${istTime(date)}`;
}

/** A YYYY-MM-DD date as a Date at noon IST (safe for weekday and label maths). */
export function dateFromIst(day: string): Date {
  return new Date(`${day}T12:00:00+05:30`);
}

/** Monday..Friday (YYYY-MM-DD) of the week containing `day`. */
export function workWeek(day: string): string[] {
  const d = dateFromIst(day);
  const weekday = (d.getUTCDay() + 6) % 7; // Monday = 0
  return Array.from({ length: 5 }, (_, i) =>
    istDate(new Date(d.getTime() + (i - weekday) * 86_400_000)),
  );
}

/** ISO week label "2026-W50" for a YYYY-MM-DD date. */
export function isoWeek(day: string): string {
  const d = dateFromIst(day);
  const thursday = new Date(d.getTime() + (3 - ((d.getUTCDay() + 6) % 7)) * 86_400_000);
  const yearStart = Date.UTC(thursday.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((thursday.getTime() - yearStart) / 86_400_000 + 1) / 7);
  return `${thursday.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** "just now", "2 min ago", "3 hours ago", "yesterday", "4 days ago", "11 Dec". */
export function ago(date: Date | null | undefined, now: Date = new Date()): string {
  if (!date) return 'never';
  const s = Math.max(0, Math.round((now.getTime() - date.getTime()) / 1000));
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return h === 1 ? '1 hour ago' : `${h} hours ago`;
  const days = Math.round(h / 24);
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days} days ago`;
  return shortDay(date);
}

/** "212 MB", "1.4 GB", "3 KB". */
export function humanSize(bytes: number | null | undefined): string {
  const b = Math.max(0, bytes ?? 0);
  const units = ['bytes', 'KB', 'MB', 'GB', 'TB'];
  let value = b;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i++;
  }
  if (i === 0) return `${b} bytes`;
  return `${value >= 10 ? Math.round(value) : Math.round(value * 10) / 10} ${units[i]}`;
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}
