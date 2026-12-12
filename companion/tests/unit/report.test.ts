import { describe, expect, it } from 'vitest';
import { parseReport, summarise } from '@/server/logs/report';

/** The canvas's sample report, as `vorldx log` writes it. */
const SAMPLE = `---
project: crm-app
date: 2026-12-11
status: On track
commits: 6
pull_requests: 2
people: [meera, omar, priya]
---

# crm-app · Friday 11 Dec 2026

Written at 19:00 by vorldx log · 6 commits · 2 pull requests · 3 people

## Done today
- Loyalty points: 1 point per ₹100 (meera)
- Fixed checkout rounding bug (omar)
- Demo video added to the shared folder

## In progress
- Points expiry rules, about 60% (meera)
- Pricing deck v2 in review (priya)

## Blocked or risky
- Waiting on finance for the points-to-₹ rate

## Next
- Finish expiry rules · add tests for points
`;

describe('parseReport', () => {
  it('reads the front matter and the four sections', () => {
    const r = parseReport('2026-12-11_Daily-Report.md', SAMPLE, 'crm-app')!;
    expect(r).toMatchObject({
      kind: 'daily',
      period: '2026-12-11',
      status: 'On track',
      commits: 6,
      pullRequests: 2,
      people: ['meera', 'omar', 'priya'],
    });
    expect(r.done).toHaveLength(3);
    expect(r.inProgress).toHaveLength(2);
    expect(r.blocked).toEqual(['Waiting on finance for the points-to-₹ rate']);
    expect(r.next).toEqual(['Finish expiry rules · add tests for points']);
  });

  it('reads weekly summaries and their week', () => {
    const text = SAMPLE.replace('date: 2026-12-11', 'week: 2026-W50').replace(
      '## Done today',
      '## Done this week',
    );
    const r = parseReport('weekly/2026-W50_Weekly-Summary.md', text, 'crm-app')!;
    expect(r.kind).toBe('weekly');
    expect(r.period).toBe('2026-W50');
    expect(r.done).toHaveLength(3);
  });

  it('drops the placeholder bullets of a plain report', () => {
    const text = SAMPLE.replace(
      '- Waiting on finance for the points-to-₹ rate',
      '- Nothing reported.',
    );
    expect(parseReport('2026-12-11_Daily-Report.md', text, 'crm-app')!.blocked).toEqual([]);
  });

  it('refuses names that are not reports and survives odd content', () => {
    expect(parseReport('notes.md', SAMPLE, 'crm-app')).toBeNull();
    expect(parseReport('../2026-12-11_Daily-Report.md', SAMPLE, 'crm-app')).toBeNull();
    const r = parseReport(
      '2026-12-11_Daily-Report.md',
      'no front matter\n## Done today\n- one',
      'crm-app',
    )!;
    expect(r.status).toBe('On track');
    expect(r.commits).toBe(0);
    expect(r.done).toEqual(['one']);
  });

  it('ignores unknown statuses and bad names in people', () => {
    const text = SAMPLE.replace('status: On track', 'status: <script>').replace(
      '[meera, omar, priya]',
      '[meera, $(rm -rf), priya]',
    );
    const r = parseReport('2026-12-11_Daily-Report.md', text, 'crm-app')!;
    expect(r.status).toBe('On track');
    expect(r.people).toEqual(['meera', 'priya']);
  });
});

describe('summarise', () => {
  it('makes the card line from the first points, without credits', () => {
    expect(
      summarise([
        'Loyalty points shipped (meera)',
        'checkout rounding fixed (omar)',
        'demo video added',
        'extra',
      ]),
    ).toBe('Loyalty points shipped; checkout rounding fixed; demo video added.');
    expect(summarise([])).toBe('');
  });
});
