import { describe, expect, it } from 'vitest';
import { AI_REPLY_EVERY, ANGER, DEBT_CAP, END_DAY, FX, LAST_DAY, MOM_NUDGE_MAX, MOM_NUDGE_SEC, TL, dayParams, dayTotal, replyCount, swipeOf } from '../src/balance';
import { FOLLOW } from '../src/content';
import {
  angerAdd, angerFull, angerHot, angerOnIgnore, angerOnReply, bulkAllowed, bulkBanned, bulkTake, clearCapMs, countItems, dateLabel, dayChange,
  fullChange, followUp, followUpAt, gen, makeCard, manual, momNudgeDue, morningSteps, needsReply, nextSwipe, nightCool, rng,
  skipTutorialQueue, templateOn, tutorialDay, unlocksCrossed, wallpaper, type Notif,
} from '../src/logic';

describe('gen (Day 1-5)', () => {
  for (const day of [1, 2, 3, 4, 5]) {
    it(`Day ${day}: count, replies, unique ids`, () => {
      const g = gen(day);
      expect(g).toHaveLength(dayTotal(day));
      expect(g.filter(n => n.kind === 'reply')).toHaveLength(replyCount(day));
      expect(new Set(g.map(n => n.id)).size).toBe(g.length);
      expect(g.slice(0, 2).some(n => n.kind === 'reply')).toBe(false);
    });
  }
  it('Day 3-5: exactly 2 of the replies are 母; Day 1-2 none forced', () => {
    for (const day of [3, 4, 5]) expect(gen(day).filter(n => n.mom)).toHaveLength(2);
  });
  it('the tutorial: 1 + 3 + rest = 20, with 3 replies including 母', () => {
    const t = tutorialDay();
    const all = [...t.first, ...t.three, ...t.rest];
    expect(all).toHaveLength(dayTotal(1));
    expect(all.filter(n => n.kind === 'reply')).toHaveLength(replyCount(1));
    expect(t.three.find(n => n.id === 't-b')?.mom).toBe(true);
  });
  it('same seed gives the same order', () => {
    expect(gen(3)).toEqual(gen(3));
    expect(gen(2).map(n => n.t)).not.toEqual(gen(2, true).map(n => n.t));
  });
});

describe('makeCard (Day 6-)', () => {
  it('one card = one swipe: within per x 0.85-1.15, at least 1', () => {
    for (const d of [6, 14, 30, 45, 60]) {
      const { lo, hi } = swipeOf(dayParams(d).rate), r = rng(d);
      for (let i = 0; i < 200; i++) {
        const c = makeCard(d, Number.MAX_SAFE_INTEGER, r(), i)!.count!;
        expect(c).toBeGreaterThanOrEqual(lo);
        expect(c).toBeLessThanOrEqual(hi);
        expect(Number.isInteger(c)).toBe(true);
      }
    }
  });
  it('never more than the pool; nothing when the pool is empty', () => {
    expect(makeCard(60, 5, 0.9, 0)!.count).toBe(5);
    expect(makeCard(60, 0, 0.5, 0)).toBeNull();
  });
  it('one in AI_REPLY_EVERY is a reply the AI answered (never needs one from you)', () => {
    const cards = Array.from({ length: 40 }, (_, i) => makeCard(6, 1000, 0.5, i)!);
    expect(cards.filter(n => n.ai)).toHaveLength(40 / AI_REPLY_EVERY);
    expect(cards.some(needsReply)).toBe(false);
    expect(cards.filter(n => n.ai).every(n => n.kind === 'reply' && n.rep)).toBe(true);
  });
  it('emptying Day 60 card by card adds up to exactly 51.7B', () => {
    // simulate in big steps: the pool is whole and every count is an integer
    let pool = dayTotal(60), seq = 0, sum = 0;
    const r = rng(1);
    for (let i = 0; i < 1000; i++) { const c = makeCard(60, pool, r(), seq++)!; pool -= c.count!; sum += c.count!; }
    expect(Number.isSafeInteger(pool)).toBe(true);
    expect(sum + pool).toBe(dayTotal(60));
  });
  it('countItems sums the cards', () => {
    expect(countItems([makeCard(30, 1e9, 0, 0)!, makeCard(30, 1e9, 0, 1)!, gen(1)[0]])).toBe(468 * 2 + 1);
  });
});

describe('what is on, by day', () => {
  it('manual days and the template', () => {
    expect([1, 2, 3, 4, 5, 6].map(manual)).toEqual([true, true, true, true, true, false]);
    expect([1, 2, 3, 4, 5, 6].map(templateOn)).toEqual([false, false, true, true, true, false]);
  });
  it('bulk: Day 1 from 15 and not in the tutorial, banned on Day 3, back on Day 4', () => {
    expect(bulkAllowed(14, 1, false)).toBe(false);
    expect(bulkAllowed(15, 1, false)).toBe(true);
    expect(bulkAllowed(15, 1, true)).toBe(false);
    expect(bulkAllowed(20, 2, false)).toBe(true);
    expect(bulkAllowed(50, 3, false)).toBe(false);
    expect(bulkBanned(3)).toBe(true);
    expect([4, 5, 6, 60].every(d => bulkAllowed(0, d, false))).toBe(true);
  });
  it('wallpaper: morning to Day 10, evening to 20, night after', () => {
    expect([1, 10, 11, 20, 21, 60].map(wallpaper)).toEqual(['m', 'm', 'e', 'e', 'n', 'n']);
  });
});

describe('unlocks', () => {
  it('Day 3 and Day 6 have two cards, Day 2 announces its count', () => {
    expect(unlocksCrossed(3).map(u => u.title)).toEqual(['定型返信（3 件）', '一括禁止']);
    expect(unlocksCrossed(3)[1].body).toBe('同期会への誤爆につき');
    expect(unlocksCrossed(6).map(u => u.title)).toEqual(['自動既読（5 件/秒）', 'AI 自動返信']);
    expect(unlocksCrossed(2)).toEqual([{ head: 'Day 2 から', title: 'Day 2: 30 件', body: '' }]);
    expect(unlocksCrossed(9)).toEqual([{ head: 'Day 9 から', title: '一括の休み 10 → 4 秒', body: '必殺技が早く戻る', num: { pre: '一括の休み ', from: 10, to: 4, post: ' 秒' } }]);
    expect(unlocksCrossed(17)[0].body).toBe('');
    expect(unlocksCrossed(60)[0].title).toBe('一括 1 回 2.48B → 3.57B 件');
  });
  it('a card that changes a number carries old -> new for the count-up; split and plain cards do not', () => {
    expect(unlocksCrossed(31)[0].num).toEqual({ pre: '自動既読 ', from: 5500, to: 11400, post: ' 件/秒' });
    expect(unlocksCrossed(7)[0].num).toMatchObject({ from: 5, to: 6 });
    expect(unlocksCrossed(17)[0].num).toEqual({ pre: '一括の威力 ', from: 5.6, to: 5.9, post: '%', dec: 1 });
    expect(unlocksCrossed(6).some(u => u.num)).toBe(false);
    expect(unlocksCrossed(2)[0].num).toBeUndefined();
  });
});

describe('anger and debt (Day 1-5)', () => {
  it('first ignore: debt +1, anger + ignore, a follow-up goes in', () => {
    expect(angerOnIgnore('部長', 'x', 0)).toEqual({ anger: 2, debt: 1, insert: true });
    expect(angerOnIgnore('課長', 'swipe', 3)).toEqual({ anger: 1, debt: 1, insert: true });
  });
  it('ignoring a follow-up again: no debt, anger + again', () => {
    expect(angerOnIgnore('課長', 'x', 3, true)).toEqual({ anger: 2, debt: 0, insert: true });
    expect(angerOnIgnore('大家さん', 'x', 3, true)).toEqual({ anger: 1, debt: 0, insert: true });
  });
  it('部長 by bulk: +1', () => {
    expect(angerOnIgnore('部長', 'bulk', 0).anger).toBe(1);
    expect(angerOnIgnore('課長', 'bulk', 0).anger).toBe(1);
  });
  it('debt at the cap: no debt, no follow-up, double anger', () => {
    expect(angerOnIgnore('部長', 'x', DEBT_CAP)).toEqual({ anger: 4, debt: 0, insert: false });
    expect(angerOnIgnore('部長', 'bulk', DEBT_CAP).anger).toBe(2);
  });
  it('replies: by hand calms down; template on 母 / けんた is awkward; a follow-up pays a debt back', () => {
    expect(angerOnReply('母', 'hand')).toEqual({ anger: -3, debt: 0 });
    expect(angerOnReply('母', 'template')).toEqual({ anger: 2, debt: 0 });
    expect(angerOnReply('友人 けんた', 'template', true)).toEqual({ anger: 1, debt: -1 });
    expect(angerOnReply('経理 鈴木', 'hand', true)).toEqual({ anger: 0, debt: -1 });
  });
  it('anger never goes below 0; full at the cap; red one before', () => {
    expect(angerAdd(1, -3)).toBe(0);
    expect(angerFull('経理 鈴木', 3)).toBe(true);
    expect(angerFull('経理 鈴木', 2)).toBe(false);
    expect(angerHot('経理 鈴木', 2)).toBe(true);
    expect(angerFull('ショップ', 99)).toBe(false);
  });
  it('follow-up goes 10 down (課長 5), or at the end of a short stack', () => {
    expect(followUpAt('部長', 40)).toBe(10);
    expect(followUpAt('課長', 40)).toBe(5);
    expect(followUpAt('部長', 4)).toBe(4);
  });
  it('follow-up lines: 1st, 2nd, then the 3rd repeats', () => {
    const src = gen(3).find(n => n.kind === 'reply')!;
    expect([1, 2, 3, 4].map(k => followUp(src, k, 'f').b)).toEqual([...FOLLOW[src.t], FOLLOW[src.t][2]]);
    expect(followUp(src, 1, 'f').ask).toBe(1);
  });
  it('night: everyone -2, not below 0', () => {
    expect(nightCool({ '母': 5, '部長': 1, '課長': 0 })).toEqual({ '母': 3, '部長': 0, '課長': 0 });
  });
  it('the table covers every reply sender', () => {
    for (const n of gen(5).filter(n => n.kind === 'reply')) expect(ANGER[n.t]).toBeTruthy();
  });
  it('母: a nudge after 6 s on screen, at most 3', () => {
    const ms = MOM_NUDGE_SEC * 1000;
    expect(momNudgeDue(0, ms * 5, 0)).toBe(false);
    expect(momNudgeDue(1000, 1000 + ms - 1, 0)).toBe(false);
    expect(momNudgeDue(1000, 1000 + ms, 0)).toBe(true);
    expect(momNudgeDue(1000, 1000 + ms, MOM_NUDGE_MAX)).toBe(false);
  });
});

describe('Day 6-: no read-and-ignore path is left', () => {
  it('every card made from Day 6 is fine to clear', () => {
    for (const d of [6, 14, 60]) for (let i = 0; i < 50; i++) expect(needsReply(makeCard(d, 1e12, 0.5, i)!)).toBe(false);
  });
});

describe('auto-read pacing', () => {
  it('a swipe every iv; a sleeping tab restarts from now', () => {
    expect(nextSwipe(1000, 1000, 100)).toBe(1100);
    expect(nextSwipe(1000 + FX.autoLagMs + 500, 1000, 100)).toBe(1000 + FX.autoLagMs + 500);
  });
});

describe('bulkTake (Day 6-)', () => {
  it('cards from the top within the amount, the rest from the pool', () => {
    expect(bulkTake([3, 3, 3, 3], 7, 100)).toEqual({ cards: 2, onCards: 6, fromPool: 1, amount: 7 });
  });
  it('the first card always goes; if it is bigger, the amount is its count', () => {
    expect(bulkTake([10, 3], 7, 100)).toEqual({ cards: 1, onCards: 10, fromPool: 0, amount: 10 });
  });
  it('never more than the pool, never over the amount otherwise', () => {
    expect(bulkTake([1, 1], 100, 5)).toEqual({ cards: 2, onCards: 2, fromPool: 5, amount: 7 });
    for (const d of [6, 14, 30, 60]) {
      const p = dayParams(d), counts = Array.from({ length: 6 }, (_, i) => makeCard(d, 1e12, (i * 0.17) % 1, i)!.count!);
      const t = bulkTake(counts, p.blk, p.total);
      expect(t.amount).toBeLessThanOrEqual(Math.max(p.blk, counts[0]));
      expect(Number.isSafeInteger(t.amount)).toBe(true);
    }
  });
});

describe('the day change (docs/balance.md 8)', () => {
  const kinds = (s: { k: string }[]) => s.map(x => x.k);
  it('night -> blackout -> unlocks -> morning -> 6:59 -> 7:00 -> alarm -> fill -> START', () => {
    const s = dayChange(5);
    expect(kinds(s)).toEqual(['night', 'blackout', 'unlock', 'unlock', 'morning', 'blink', 'seven', 'alarm', 'fill', 'start']);
    expect(s.map(x => x.ms)).toEqual([TL.blink, TL.blackout, TL.unlockMinMs, TL.unlockMinMs, TL.fadeIn, TL.blink, TL.hold700, 0, TL.fill, TL.start]);
    expect(s.filter(x => x.tap).map(x => x.k)).toEqual(['unlock', 'unlock', 'alarm']);
    expect(s.map(x => x.clock ?? '')).toEqual(['23:59', '0:00', '', '', '6:59', '6:59', '7:00', '7:00', '', '']);
    expect(s[2].day).toBe(6);
  });
  it('Day 14: the ending after the blackout; Day 60: the true end', () => {
    expect(kinds(dayChange(END_DAY))).toEqual(['night', 'blackout', 'ending']);
    expect(kinds(dayChange(LAST_DAY))).toEqual(['night', 'blackout', 'trueend']);
  });
  it('a plain day has one unlock card', () => {
    expect(kinds(dayChange(10)).filter(k => k === 'unlock')).toHaveLength(1);
  });
  it('boot / resume starts at the morning (step 5)', () => {
    expect(kinds(morningSteps(1))).toEqual(['morning', 'blink', 'seven', 'alarm', 'fill', 'start']);
  });
  it('full only on the milestones: into Day 6, Day 14, Day 15, a new unit (K / M / B) and Day 60', () => {
    const full = Array.from({ length: LAST_DAY }, (_, i) => i + 1).filter(fullChange);
    // clearing these: 5 -> Day 6, 14 -> the ending, 17 -> 13.0K, 30 -> 1.38M, 49 -> 1.37B, 60 -> the true end
    expect(full).toEqual([5, END_DAY, 17, 30, 49, LAST_DAY]);
    expect(clearCapMs(5)).toBe(TL.clearMs);
    expect(clearCapMs(10)).toBe(TL.clearShortMs);
  });
  it('a plain day goes short: black -> unlocks -> the alarm at 7:00 -> a shorter fill -> START', () => {
    const s = dayChange(10);
    expect(kinds(s)).toEqual(['blackout', 'unlock', 'morning', 'alarm', 'fill', 'start']);
    expect(s.map(x => x.ms)).toEqual([TL.blackoutShort, TL.unlockMinMs, TL.fadeIn, 0, TL.fillShort, TL.start]);
    expect(s.filter(x => x.tap).map(x => x.k)).toEqual(['unlock', 'alarm']);
    expect(s.slice(1).every(x => x.day === 11)).toBe(true);
    expect(s[2].clock).toBe('7:00');
    // about 4 s without the taps (the clear caption included)
    const t = TL.clearShortMs + s.reduce((a, x) => a + x.ms, 0);
    expect(t).toBeGreaterThanOrEqual(3500);
    expect(t).toBeLessThanOrEqual(4500);
  });
  it('reduced motion: shorter blinks, blackout, fill and START; taps stay', () => {
    const s = dayChange(5, true);
    expect(s.map(x => x.ms)).toEqual([TL.blinkRm, TL.blackoutRm, TL.unlockMinMs, TL.unlockMinMs, TL.fadeIn, TL.blinkRm, TL.hold700, 0, TL.fillRm, TL.startRm]);
  });
});

describe('tutorial skip', () => {
  const t = tutorialDay();
  it('skip at the start: all 20 arrive at once', () => {
    const q = skipTutorialQueue(t.first.slice(), [...t.three, ...t.rest]);
    expect(q).toHaveLength(dayTotal(1));
  });
  it('skip after two of three arrived and one cleared: no duplicates, 母 still there', () => {
    const queue: Notif[] = [t.three[1], t.three[0]];
    const q = skipTutorialQueue(queue, [t.three[2], ...t.rest]);
    expect(new Set(q.map(n => n.id)).size).toBe(q.length);
    expect(q.some(n => n.mom)).toBe(true);
  });
});

describe('dateLabel', () => {
  it('Day 1 is 12月9日 火曜日, and it never runs out', () => {
    expect(dateLabel(1)).toBe('12月9日 火曜日');
    expect(dateLabel(60)).toMatch(/^2月6日/);
  });
});
