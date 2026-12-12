import doc from '../docs/balance.md?raw';
import { describe, expect, it } from 'vitest';
import {
  BULK_EARLY_COOLDOWN, END_DAY, EXTRA_GROWTH, FX, LAST_DAY, STACK, TOTALS, cumulativeBefore, dayParams, dayTotal, fmt, replyCount,
  sig3, swipeOf, templateCap, unitOf, unlockTitle,
} from '../src/balance';
import { burstPlan, estimate } from '../src/logic';

/* docs/balance.md 2: every row of the table, read from the doc itself, so the doc and the code can't drift apart. */
const rows = doc.split('\n').filter(l => /^\| \d+ \|/.test(l)).map(l => l.split('|').slice(1, -1).map(c => c.trim())).filter(r => r.length === 10);
const swipeCell = (rate: number): string => {
  const s = swipeOf(rate);
  return `${Math.round(s.iv)}ms ・ ${s.lo === s.hi ? fmt(s.lo) : `${fmt(s.lo)}〜${fmt(s.hi)}`}`;
};

describe('balance: the table in docs/balance.md 2', () => {
  it('has Day 1-60', () => {
    expect(rows.map(r => +r[0])).toEqual(Array.from({ length: LAST_DAY }, (_, i) => i + 1));
  });
  for (const r of rows) {
    const d = +r[0];
    it(`Day ${d}`, () => {
      const p = dayParams(d);
      expect(fmt(dayTotal(d))).toBe(r[1]);
      expect(fmt(cumulativeBefore(d))).toBe(r[2]);
      expect(unlockTitle(d)).toBe(r[3]);
      if (d <= 5) {
        const cd = BULK_EARLY_COOLDOWN[d - 1];
        expect(r[8]).toBe(cd == null ? '–' : `${cd} 秒`);
        return;
      }
      expect(fmt(p.rate)).toBe(r[4]);
      expect(swipeCell(p.rate)).toBe(r[5]);
      expect(fmt(p.blk)).toBe(r[6]);
      expect(`${p.pct}%`).toBe(r[7]);
      expect(`${p.bcd} 秒`).toBe(r[8]);
      expect(String(Math.round(estimate(p)))).toBe(r[9]);
    });
  }
});

describe('balance: fixed points', () => {
  it('Day 1-5 counts, replies and template caps', () => {
    expect([1, 2, 3, 4, 5].map(dayTotal)).toEqual([20, 30, 40, 60, 80]);
    expect([1, 2, 3, 4, 5].map(replyCount)).toEqual([3, 3, 4, 6, 8]);
    expect([1, 2, 3, 4, 5, 6].map(templateCap)).toEqual([0, 0, 3, 4, 5, 0]);
  });
  it('Day 6-30 are the prototype totals; Day 31-60 grow by 1.438', () => {
    for (let d = 6; d <= 30; d++) expect(dayTotal(d)).toBe(TOTALS[d]);
    for (let d = 31; d <= LAST_DAY; d++) expect(dayTotal(d)).toBe(Math.round(957000 * EXTRA_GROWTH ** (d - 30)));
    expect(fmt(dayTotal(60))).toBe('51.7B');
  });
  it('rates and bulks on chosen days', () => {
    expect(dayParams(6)).toEqual({ total: 120, rate: 5, pct: 5.6, bcd: 10, blk: 7 });
    expect([6, 7, 8, 9, 10, 11, 12].map(d => dayParams(d).rate)).toEqual([5, 6, 7, 7, 8, 9, 10]);
    expect(dayParams(14)).toEqual({ total: 3000, rate: 17, pct: 5.6, bcd: 2, blk: 168 });
    expect(dayParams(30)).toEqual({ total: 957000, rate: 5500, pct: 6.9, bcd: 2, blk: 66000 });
    expect(dayParams(31).rate).toBe(11400);
    expect(dayParams(32).rate).toBe(11400);
    expect(dayParams(60)).toMatchObject({ rate: 300_000_000, blk: 3_570_000_000 });
  });
  it('totals stay whole numbers up to Day 60 (no float residue)', () => {
    for (let d = 1; d <= LAST_DAY + 1; d++) expect(Number.isSafeInteger(cumulativeBefore(d))).toBe(true);
    for (let d = 6; d <= LAST_DAY; d++) { const p = dayParams(d); expect(Number.isSafeInteger(p.blk) && Number.isSafeInteger(p.rate)).toBe(true); }
    expect(fmt(cumulativeBefore(END_DAY + 1))).toBe('8,530');
    expect(cumulativeBefore(31)).toBe(3_233_930);
    expect(fmt(cumulativeBefore(LAST_DAY + 1))).toBe('170B');
  });
  it('stack shows 6', () => { expect(STACK).toBe(6); });
});

describe('fmt: K / M / B / T with 3 significant digits', () => {
  it.each([
    [0, '0'], [7, '7'], [9999, '9,999'], [10000, '10.0K'], [12345, '12.3K'], [95000, '95.0K'], [957000, '957K'],
    [999_499, '999K'], [999_600, '1.00M'], [1_380_000, '1.38M'], [51_708_799_718, '51.7B'], [170_000_000_000, '170B'],
    [1_234_000_000_000, '1.23T'], [-12345, '-12.3K'],
  ])('%d -> %s', (n, s) => { expect(fmt(n)).toBe(s); });
  it.each([
    [9999, '9,999'], [10000, '10.00K'], [956_400, '956.4K'], [956_449, '956.4K'], [999_960, '1.000M'], [1_380_000, '1.380M'],
    [51_318_000_000, '51.32B'], [51_708_799_718, '51.71B'],
  ])('4 digits (the counter): %d -> %s', (n, s) => { expect(fmt(n, 4)).toBe(s); });
  it('unitOf', () => {
    expect([9999, 10000, 999_600, 1_000_000, 2e9, 2e12].map(n => unitOf(n))).toEqual(['', 'K', 'M', 'M', 'B', 'T']);
    expect(unitOf(999_960, 4)).toBe('M');
  });
});

describe('sig3 / swipeOf', () => {
  it('sig3', () => {
    expect(sig3(0.4)).toBe(1);
    expect(sig3(6.72)).toBe(7);
    expect(sig3(168)).toBe(168);
    expect(sig3(11373.1)).toBe(11400);
    expect(sig3(3_567_907_180)).toBe(3_570_000_000);
  });
  it('3 / 8 / 10 / 5500 per second', () => {
    expect(swipeOf(3)).toEqual({ iv: 1000 / 3, per: 1, lo: 1, hi: 1 });
    expect(swipeOf(8)).toEqual({ iv: 125, per: 1, lo: 1, hi: 1 });
    expect(swipeOf(10)).toEqual({ iv: 100, per: 1, lo: 1, hi: 1 });
    expect(swipeOf(5500)).toEqual({ iv: 100, per: 550, lo: 468, hi: 633 });
  });
  it('the hand shows only while the swipe is slow (Day 6-10)', () => {
    for (let d = 6; d <= 10; d++) expect(swipeOf(dayParams(d).rate).iv).toBeGreaterThanOrEqual(FX.ghostIv);
    expect(swipeOf(dayParams(11).rate).iv).toBeLessThan(FX.ghostIv);
    for (let d = 12; d <= LAST_DAY; d++) expect(swipeOf(dayParams(d).rate).iv).toBe(FX.swipeMinIv);
  });
});

describe('estimate: a day takes 20-60 s with the bulk used up and auto-read on', () => {
  for (let d = 6; d <= LAST_DAY; d++) it(`Day ${d}`, () => {
    const t = estimate(dayParams(d));
    expect(t).toBeGreaterThanOrEqual(20);
    expect(t).toBeLessThanOrEqual(60);
  });
});

describe('burst: counted within FX.burstMaxMs whatever the count', () => {
  for (const [n, shown, lead] of [[1, 1, 0], [5, 5, 200], [6, 6, 0], [80, 6, 0], [51_708_799_718, 6, 0], [300, 0, 0]]) {
    it(`${n} cards, ${shown} on screen`, () => {
      const p = burstPlan(n, shown, { lead });
      expect(p.end).toBeLessThanOrEqual(FX.burstMaxMs);
      // every index counted once, steps in time order
      const ranges = p.steps.map(s => [s.from, s.to]).sort((a, b) => a[0] - b[0]);
      let next = 0;
      for (const [from, to] of ranges) { expect(from).toBe(next); next = to; }
      expect(next).toBe(n);
      for (let i = 1; i < p.steps.length; i++) expect(p.steps[i].at).toBeGreaterThanOrEqual(p.steps[i - 1].at);
      expect(p.fly).toHaveLength(Math.min(n, shown));
    });
  }
  it('what is not on screen is counted in the first step (within 120 ms), so the counter moves at once', () => {
    const p = burstPlan(7, 6, { gap: FX.bulkCardGap });
    expect(p.steps[0]).toEqual({ at: 120, from: 6, to: 7 });
    expect(p.steps[1].at).toBe(120);
    expect(burstPlan(300, 0).steps).toEqual([{ at: 120, from: 0, to: 300 }]);
  });
  it('the bulk\'s chain of 6 cards fits', () => {
    expect(burstPlan(6, 6, { gap: FX.bulkCardGap }).end).toBeLessThanOrEqual(FX.burstMaxMs);
  });
});
