import { describe, expect, it } from 'vitest';
import {
  ago,
  dateFromIst,
  humanSize,
  isoWeek,
  istDate,
  istTime,
  longDay,
  plural,
  workWeek,
} from '@/server/lib/format';

describe('India time', () => {
  it('rolls the date over at midnight IST, not UTC', () => {
    expect(istDate(new Date('2026-12-11T18:29:00Z'))).toBe('2026-12-11');
    expect(istDate(new Date('2026-12-11T18:30:00Z'))).toBe('2026-12-12');
    expect(istTime(new Date('2026-12-11T13:30:00Z'))).toBe('19:00');
  });

  it('labels days as the canvas does', () => {
    expect(longDay(dateFromIst('2026-12-11'))).toBe('Friday 11 December');
  });

  it('finds the work week and ISO week', () => {
    expect(workWeek('2026-12-11')).toEqual([
      '2026-12-07',
      '2026-12-08',
      '2026-12-09',
      '2026-12-10',
      '2026-12-11',
    ]);
    expect(workWeek('2026-12-13')).toEqual([
      '2026-12-07',
      '2026-12-08',
      '2026-12-09',
      '2026-12-10',
      '2026-12-11',
    ]);
    expect(isoWeek('2026-12-11')).toBe('2026-W50');
    expect(isoWeek('2027-01-01')).toBe('2026-W53');
    expect(isoWeek('2026-01-01')).toBe('2026-W01');
  });
});

describe('ago', () => {
  const now = new Date('2026-12-11T12:00:00Z');
  it.each([
    [0, 'just now'],
    [2 * 60_000, '2 min ago'],
    [60 * 60_000, '1 hour ago'],
    [3 * 3_600_000, '3 hours ago'],
    [26 * 3_600_000, 'yesterday'],
    [4 * 86_400_000, '4 days ago'],
  ])('%i ms -> %s', (ms, text) => expect(ago(new Date(now.getTime() - ms), now)).toBe(text));

  it('says never for no date and a day for old ones', () => {
    expect(ago(null)).toBe('never');
    expect(ago(new Date('2026-11-02T10:00:00Z'), now)).toBe('2 Nov');
  });
});

describe('sizes and counts', () => {
  it.each([
    [0, '0 bytes'],
    [3 * 1024, '3 KB'],
    [212 * 1024 * 1024, '212 MB'],
    [1.4 * 1024 ** 3, '1.4 GB'],
  ])('%i -> %s', (n, text) => expect(humanSize(n)).toBe(text));

  it('pluralises', () => {
    expect(plural(1, 'commit')).toBe('1 commit');
    expect(plural(6, 'commit')).toBe('6 commits');
    expect(plural(2, 'summary', 'summaries')).toBe('2 summaries');
  });
});
