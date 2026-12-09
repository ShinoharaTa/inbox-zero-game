import { describe, expect, it } from 'vitest';
import {
  APPROVAL_SEC, AUTO_LEVELS, END_DAY, FEATURE_DAY, FX, MOM_PER_DAY, MSG_RATE, PAGE_MAX, PAGE_STEPS, REPLY_RATE, SUMMARY_GROUP,
  TIMING, UNLOCKS, autoLevelFor, bulkMode, cumulativeBefore, dayCount, extraUnlock, momCount, replyCount,
} from '../src/balance';
import {
  aiSort, arrangeDay, awkwardLine, burstPlan, countItems, mk, pageSize, planAutoRead, planAutoReply, planTemplate,
  summarize, type Notif,
} from '../src/logic';
import { MSG, PLAIN, REPLY } from '../src/content';

/* docs/balance.md 1. */
// [day, N, cum, R, A, cd, c, minT, autoOnly]
const TABLE: [number, number, number, number, number | null, number | null, number | null, number | null, number | null][] = [
  [1, 20, 0, 3, null, null, null, null, null],
  [2, 100, 20, 10, null, null, null, null, null],
  [3, 500, 120, 50, 85, 3, 10, 15.2, 15.2],
  [4, 1500, 620, 150, 200, 3, 30, 15.9, 18.9],
  [5, 3000, 2120, 300, 425, 3, 60, 15.9, 18.9],
  [6, 5000, 5120, 500, 725, 3, 100, 15.9, 18.9],
  [7, 7500, 10120, 750, 1000, 3, 150, 15.3, 18.3],
  [8, 10500, 17620, 1050, 1300, 2.5, 200, 15.3, 17.8],
  [9, 14000, 28120, 1400, 1600, 2.5, 250, 15.3, 17.8],
  [10, 18000, 42120, 1800, 1900, 2, 300, 14.3, 16.3],
  [11, 22500, 60120, 2250, 2500, 2, 400, 14.3, 16.3],
  [12, 27500, 82620, 2750, 3000, 2, 500, 14.3, 16.3],
  [13, 33000, 110120, 3300, 3600, 2, 600, 14.3, 16.3],
  [14, 39000, 143120, 3900, 4300, 2, 700, 14.3, 16.3],
  [15, 45500, 182120, 4550, 5000, 2, 800, 14.3, 16.3],
];

/* docs/balance.md 2. The time model, written from the formulas. */
function minT(d: number, useBulk = true): number {
  const T = TIMING, N = dayCount(d), R = replyCount(d), nr = N - R, mom = MOM_PER_DAY;
  const lvl = autoLevelFor(cumulativeBefore(d), d)!, A = lvl.count, cd = lvl.cooldownSec, c = lvl.templateCap;
  const ai = d >= FEATURE_DAY.aiSort, summ = d >= FEATURE_DAY.summary, plainShare = 1 - MSG_RATE;
  const cAutoReply = d >= FEATURE_DAY.autoReply ? c : 0;
  const tReply = ai ? T.replySecAi : T.replySec;
  const tStampBulk = T.bulkSec + (bulkMode(d) === 'approval' ? APPROVAL_SEC : 0);
  const bulk = useBulk && bulkMode(d) !== 'banned';
  let p: number, tBulk: number;
  if (ai) { p = summ ? PAGE_MAX / (plainShare / SUMMARY_GROUP + (1 - plainShare)) : PAGE_MAX; tBulk = tStampBulk; }
  else {
    let reps: number;
    if (summ) {
      const cr = REPLY_RATE, cm = (1 - REPLY_RATE) * (1 - plainShare), cp = ((1 - REPLY_RATE) * plainShare) / SUMMARY_GROUP, tot = cr + cm + cp;
      reps = (PAGE_MAX * cr) / tot; p = (PAGE_MAX * (cm + cp * SUMMARY_GROUP)) / tot;
    } else { reps = PAGE_MAX * REPLY_RATE; p = PAGE_MAX * (1 - REPLY_RATE); }
    tBulk = tStampBulk + T.deselectSec * reps;
  }
  const e = summ ? 1 / (plainShare / SUMMARY_GROUP + (1 - plainShare)) : 1;
  let best = Infinity;
  for (let k = 0; k < 40; k++) {
    const tl = k ? T.autoPressSec + (k - 1) * cd : 0;
    const autoR = d >= FEATURE_DAY.autoReply ? Math.min(R - mom, k * cAutoReply) : 0;
    const restR = R - mom - autoR, n = restR > 0 ? Math.ceil(restR / c) : 0;
    const tail = n && !ai ? T.templateSec : 0;
    for (let b = 0; b < (bulk ? 60 : 1); b++) {
      const restNr = nr - k * A - b * p, x = restNr > 0 ? Math.ceil(restNr / e) : 0;
      if (x > 400) continue;
      const H = mom * tReply + T.autoPressSec * k + n * T.templateSec + b * tBulk + x * T.xSec;
      best = Math.min(best, Math.max(H, tl + tail));
    }
  }
  return best;
}

describe('balance: the table in docs/balance.md', () => {
  for (const [d, N, cum, R, A, cd, c, t, tAuto] of TABLE) {
    it(`Day ${d}`, () => {
      expect(dayCount(d)).toBe(N);
      expect(cumulativeBefore(d)).toBe(cum);
      expect(replyCount(d)).toBe(R);
      if (A == null) return;
      const l = autoLevelFor(cum, d)!;
      expect(l.lv).toBe(d);
      expect([l.count, l.cooldownSec, l.templateCap]).toEqual([A, cd, c]);
      expect(Math.abs(minT(d) - t!)).toBeLessThanOrEqual(0.1);
      expect(Math.abs(minT(d, false) - tAuto!)).toBeLessThanOrEqual(0.1);
    });
  }
  it('cumulative = sum of the days before; Day 10 ends at 60,120', () => {
    let s = 0;
    for (let d = 1; d <= 20; d++) { expect(cumulativeBefore(d)).toBe(s); s += dayCount(d); }
    expect(cumulativeBefore(END_DAY + 1)).toBe(60120);
  });
  it('母: 2 a day from Day 3', () => {
    expect([momCount(1), momCount(2), momCount(3), momCount(15)]).toEqual([null, null, 2, 2]);
  });
  it('auto-read Lv1-2 during Day 2, then Lv = Day', () => {
    expect(autoLevelFor(39, 2)).toBeNull();
    expect(autoLevelFor(40, 2)?.count).toBe(5);
    expect(autoLevelFor(100, 2)?.count).toBe(7);
    expect(autoLevelFor(119, 2)?.lv).toBe(2);
    expect(AUTO_LEVELS.map(l => l.at)).toEqual([40, 100, ...[3, 4, 5, 6, 7, 8, 9, 10].map(cumulativeBefore)]);
    // the total never runs the level ahead of the day
    expect(autoLevelFor(cumulativeBefore(5), 4)?.lv).toBe(4);
  });
  it('page steps: capped at 100', () => {
    expect([0, 29, 30, 79, 80, 199, 200, 5000].map(pageSize)).toEqual([5, 5, 10, 10, 20, 20, 100, 100]);
    expect(Math.max(...PAGE_STEPS.map(s => s[1]))).toBe(PAGE_MAX);
  });
  it('bulk mode switches by day', () => {
    expect([1, 2, 3, 4, 9, 10, 11].map(bulkMode)).toEqual(['on', 'on', 'banned', 'approval', 'approval', 'approval', 'approval']);
  });
  it('unlock copy follows the levels', () => {
    const u = Object.fromEntries(UNLOCKS.map(x => [x.id, x]));
    expect(u.auto3.title).toBe('Lv.3: 85 件 / 3 秒');
    expect(u.auto8.title).toBe('Lv.8: 1,300 件 / 2.5 秒');
    expect(u.auto10.title).toBe('Lv.10: 1,900 件 / 2 秒');
    expect(u.template.body).toContain('束の上から 10 件に');
    expect(u.auto4.body).toContain('定型返信は 30 件まで');
    expect(extraUnlock(11)).toMatchObject({ at: 60120, tag: '延長戦 Day 11', title: 'Lv.11: 2,500 件 / 2 秒', body: '定型返信は 400 件まで送れます。' });
    // same at = Day d start for every Day 3- unlock except the 100-card page
    for (const x of UNLOCKS.filter(x => x.at >= 120 && x.id !== 'page100')) expect([3, 4, 5, 6, 7, 8, 9, 10].map(cumulativeBefore)).toContain(x.at);
  });
});

/* ---------- features ---------- */
let seq = 0;
const P = (): Notif => ({ ...mk('plain', PLAIN[0]), id: 'p' + seq++, time: '今' });
const M = (): Notif => ({ ...mk('msg', MSG[0]), id: 'm' + seq++, time: '今' });
const R_ = (): Notif => ({ ...mk('reply', REPLY[0]), id: 'r' + seq++, time: '今' });
const MOM = (): Notif => ({ ...mk('reply', REPLY.find(r => r[3] === '母')!), id: 'mom' + seq++, time: '今' });

describe('template reply', () => {
  it('replies in a row: sends up to c', () => {
    const q = [R_(), R_(), R_(), R_(), P()];
    const t = planTemplate(q, 3);
    expect(t.sent).toEqual(q.slice(0, 3));
    expect(t.awkward).toBeNull();
  });
  it('all replies, fewer than c: sends them all, then hits what comes next', () => {
    const q = [R_(), R_(), P()];
    const t = planTemplate(q, 10);
    expect(t.sent).toEqual(q.slice(0, 2));
    expect(t.awkward).toBe(q[2]);
  });
  it('a plain card in the range: stops there (awkward), nothing below it', () => {
    const q = [R_(), P(), R_(), R_()];
    const t = planTemplate(q, 10);
    expect(t.sent).toEqual([q[0]]);
    expect(t.awkward).toBe(q[1]);
  });
  it('a message that needs no reply is awkward too', () => {
    const q = [M(), R_()];
    expect(planTemplate(q, 10)).toEqual({ sent: [], awkward: q[0] });
  });
  it('母 is awkward', () => {
    const q = [R_(), MOM(), R_()];
    const t = planTemplate(q, 10);
    expect(t.sent).toEqual([q[0]]);
    expect(t.awkward).toBe(q[1]);
    expect(awkwardLine(q[1])).toBe('母: なにが？');
    expect(awkwardLine({ ...q[0], kind: 'plain', app: 'ショップ' })).toMatch(/^ショップ: /);
  });
  it('the range ends before an awkward card: no awkward', () => {
    const q = [R_(), R_(), P()];
    expect(planTemplate(q, 2)).toEqual({ sent: q.slice(0, 2), awkward: null });
  });
});

describe('summary', () => {
  it('plain only, 10 per card, at the first member; messages and replies stay as they are', () => {
    const ps = Array.from({ length: 23 }, P), m = M(), r = R_();
    const raw = [ps[0], m, ...ps.slice(1, 12), r, ...ps.slice(12)];
    const s = summarize(raw);
    expect(s.map(n => (n.group ? 'G' + n.group.length : n.kind))).toEqual(['G10', 'msg', 'G10', 'reply', 'G3']);
    expect(s[0].group![0]).toBe(ps[0]);
    expect(countItems(s)).toBe(raw.length);
  });
  it('a group of one is the notification itself', () => {
    const ps = Array.from({ length: 11 }, P);
    const s = summarize(ps);
    expect(s).toHaveLength(2);
    expect(s[1]).toBe(ps[10]);
  });
  it('a whole day keeps its count, from Day 6 only', () => {
    expect(countItems(arrangeDay(Array.from({ length: 57 }, P), 6))).toBe(57);
    expect(arrangeDay(Array.from({ length: 57 }, P), 5)).toHaveLength(57);
    expect(arrangeDay(Array.from({ length: 57 }, P), 6)).toHaveLength(6);
  });
  it('auto-read counts a summary card as its members', () => {
    const q = summarize([...Array.from({ length: 30 }, P), M(), M()]);
    const take = planAutoRead(q, 25);
    expect(take).toHaveLength(3); // 10 + 10 + 10 reaches 25
    expect(countItems(take)).toBe(30);
  });
});

describe('AI sort', () => {
  it('replies on top, 母 first, order kept otherwise', () => {
    const a = P(), r1 = R_(), m1 = MOM(), b = M(), r2 = R_(), m2 = MOM();
    expect(aiSort([a, r1, m1, b, r2, m2])).toEqual([m1, m2, r1, r2, a, b]);
  });
  it('a real Day 7: 母 on top, then all replies', () => {
    const q = arrangeDay(Array.from({ length: 30 }, (_, i) => (i % 7 === 3 ? R_() : i === 20 ? MOM() : P())), 7);
    expect(q[0].mom).toBe(true);
    const firstNon = q.findIndex(n => n.kind !== 'reply');
    expect(q.slice(firstNon).some(n => n.kind === 'reply')).toBe(false);
  });
});

describe('auto-reply', () => {
  it('skips 母 and anything that needs no reply', () => {
    const m1 = MOM(), r1 = R_(), p = P(), m2 = MOM(), r2 = R_(), r3 = R_();
    expect(planAutoReply([m1, r1, p, m2, r2, r3], 2)).toEqual([r1, r2]);
    expect(planAutoReply([m1, m2], 5)).toEqual([]);
  });
});

describe('burst: counted within FX.burstMaxMs whatever the count', () => {
  for (const [n, shown, lead] of [[1, 1, 0], [5, 5, 200], [100, 100, 200], [1900, 100, 200], [45500, 100, 200], [300, 0, 0], [45500, 0, 200]]) {
    it(`${n} cards, ${shown} on screen`, () => {
      const p = burstPlan(n, shown, { lead });
      expect(p.end).toBeLessThanOrEqual(FX.burstMaxMs);
      expect(Math.max(...p.steps.map(s => s.at))).toBe(p.end);
      // every card counted once, in order
      let next = 0;
      for (const s of p.steps) { expect(s.from).toBe(next); next = s.to; }
      expect(next).toBe(n);
      expect(p.fly).toHaveLength(Math.min(n, shown));
    });
  }
  it('few cards keep the old 55 ms rhythm', () => {
    expect(burstPlan(5, 5).gap).toBe(55);
  });
});
