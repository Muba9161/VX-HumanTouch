import { beforeEach, describe, expect, it } from 'vitest';
import { digestLine, digestText, type LogBoard } from '@/server/logs/board';
import { useTestEnv } from './env';

beforeEach(() => useTestEnv());

const board: LogBoard = {
  period: 'day',
  day: '2026-12-11',
  heading: 'Friday 11 December · 4 projects reported',
  reported: 3,
  counts: { onTrack: 2, blocked: 1, noReport: 1 },
  total: null,
  cards: [
    {
      project: 'brand-campaign-2027',
      state: 'Blocked',
      meta: '',
      done: '14 new social assets uploaded.',
      blocked: 'Agency hasn’t sent the final logo files.',
      url: null,
    },
    {
      project: 'crm-app',
      state: 'On track',
      meta: '',
      done: 'Loyalty points shipped.',
      blocked: 'Waiting on finance for the points-to-₹ rate.',
      url: null,
    },
    {
      project: 'field-app',
      state: 'Quiet day',
      meta: '',
      done: 'Nothing recorded.',
      blocked: '',
      url: null,
    },
    {
      project: 'billing-api',
      state: 'No report',
      meta: 'sync stopped since 9 Dec',
      done: 'No report received.',
      blocked: '',
      url: null,
    },
  ],
};

describe('digest', () => {
  it('writes one line per project', () => {
    expect(digestLine(board.cards[1])).toBe(
      'Loyalty points shipped. Blocked: waiting on finance for the points-to-₹ rate.',
    );
    expect(digestLine(board.cards[2])).toBe('Quiet day.');
    expect(digestLine(board.cards[3])).toBe('No report: sync stopped.');
  });

  it('is a phone-friendly text with the counts and a link', () => {
    const text = digestText(board);
    expect(text.split('\n')[0]).toBe('VorldX daily digest · 19:05');
    expect(text).toContain('Friday 11 December');
    expect(text).toContain('2 on track · 1 blocked · 1 no report');
    expect(text).toContain('● brand-campaign-2027:');
    expect(text).toContain('Open all reports: https://vorldxhumantouch.com/vorldx/logs');
  });
});
