import { describe, expect, it } from 'vitest';
import { AUTO, BULK_BAN_DAY, CHECKPOINT_EVERY, PAGE_STEPS, REPLY_RATE, UNLOCKS, daysCount } from '../src/balance';
import {
  autoLvFor, bulkAllowed, checkpointFor, dateLabel, gen, nextUnlock, pageSize, restoreAtCheckpoint, retryLabel,
  skipTutorialQueue, tutorialDay, unlocksCrossed, type DayLog, type Notif,
} from '../src/logic';

describe('daysCount', () => {
  it('follows the table and keeps going past it', () => {
    expect([1, 2, 3].map(daysCount)).toEqual([20, 100, 500]);
    expect(daysCount(4)).toBeGreaterThan(daysCount(3));
    expect(Number.isFinite(daysCount(30))).toBe(true);
  });
});

describe('gen', () => {
  for (const day of [1, 2, 3, 4]) {
    it(`Day ${day}: count, reply share, unique ids`, () => {
      const g = gen(day);
      expect(g).toHaveLength(daysCount(day));
      expect(g.filter(n => n.kind === 'reply')).toHaveLength(Math.round(daysCount(day) * REPLY_RATE));
      expect(new Set(g.map(n => n.id)).size).toBe(g.length);
      expect(g.slice(0, 2).some(n => n.kind === 'reply')).toBe(false);
    });
  }
  it('same seed gives the same order', () => {
    expect(gen(3)).toEqual(gen(3));
    expect(gen(2, true)).toEqual(gen(2, true));
    expect(gen(2).map(n => n.t)).not.toEqual(gen(2, true).map(n => n.t));
  });
  it('reply cards carry their fail copy', () => {
    for (const n of gen(2).filter(n => n.kind === 'reply')) expect(n.head && n.follow && n.rep).toBeTruthy();
  });
});

describe('progression', () => {
  it('pageSize steps', () => {
    expect([0, 29, 30, 79, 80, 199, 200, 5000].map(pageSize)).toEqual([5, 5, 10, 10, 20, 20, 100, 100]);
    for (const [at, n] of PAGE_STEPS) expect(pageSize(at)).toBe(n);
  });
  it('auto-read levels', () => {
    expect(autoLvFor(0)).toBe(0);
    expect(autoLvFor(39)).toBe(0);
    for (let i = 1; i < AUTO.length; i++) {
      const at = AUTO[i]![0];
      expect(autoLvFor(at)).toBe(i);
      expect(autoLvFor(at - 1)).toBe(i - 1);
    }
  });
  it('bulk select: from its unlock, not in the tutorial, banned from BULK_BAN_DAY', () => {
    expect(bulkAllowed(14, 1, false)).toBe(false);
    expect(bulkAllowed(15, 1, false)).toBe(true);
    expect(bulkAllowed(15, 1, true)).toBe(false);
    expect(bulkAllowed(500, BULK_BAN_DAY, false)).toBe(false);
  });
  it('unlocks crossed and next unlock', () => {
    expect(unlocksCrossed(14, 15, 1).map(u => u.t)).toEqual([UNLOCKS[0].t]);
    expect(unlocksCrossed(199, 200, 2)).toHaveLength(2);
    expect(unlocksCrossed(0, 20, BULK_BAN_DAY).some(u => u.bulk)).toBe(false);
    expect(nextUnlock(0, 1)?.at).toBe(15);
    expect(nextUnlock(0, BULK_BAN_DAY)?.at).toBe(30);
    expect(nextUnlock(500, 3)).toBeUndefined();
  });
});

describe('checkpoints', () => {
  const START = 120, START_REPLIED = 7;
  function played(k: number): DayLog {
    const initial = gen(3);
    // process safe cards top first; every 10th processed one was a reply-button answer
    const done = initial.filter(n => n.kind !== 'reply').slice(0, k).map((n, i) => ({ id: n.id, replied: i % 10 === 0 }));
    return { day: 3, startCleared: START, startReplied: START_REPLIED, initial, done };
  }
  it('interval comes from balance', () => {
    expect(CHECKPOINT_EVERY).toBe(100);
    expect([0, 99, 100, 101, 237].map(n => checkpointFor(n))).toEqual([0, 0, 100, 100, 200]);
  });
  it('before the first checkpoint: back to the day start', () => {
    const r = restoreAtCheckpoint(played(99));
    expect(r.done).toBe(0);
    expect(r.cleared).toBe(START);
    expect(r.replied).toBe(START_REPLIED);
    expect(r.queue).toEqual(played(99).initial);
    expect(r.log.done).toHaveLength(0);
  });
  it('exactly on a checkpoint: stays there', () => {
    const log = played(200), r = restoreAtCheckpoint(log);
    expect(r.done).toBe(200);
    expect(r.cleared).toBe(START + 200);
    expect(r.replied).toBe(START_REPLIED + 20);
    expect(r.queue).toHaveLength(500 - 200);
  });
  it('after a checkpoint: back to it (237 -> 200), order kept', () => {
    const log = played(237), r = restoreAtCheckpoint(log);
    expect(r.cleared).toBe(START + 200);
    expect(r.replied).toBe(START_REPLIED + 20);
    expect(r.log.done).toEqual(log.done.slice(0, 200));
    const kept = new Set(log.done.slice(0, 200).map(d => d.id));
    expect(r.queue).toEqual(log.initial.filter(n => !kept.has(n.id)));
    // cards processed after the checkpoint (201..237) are back in the stack
    for (const d of log.done.slice(200)) expect(r.queue.some(n => n.id === d.id)).toBe(true);
  });
  it('retry button copy', () => {
    expect(retryLabel(99)).toBe('この日をやり直す');
    expect(retryLabel(237)).toBe('200 件目からやり直す');
    expect(retryLabel(1234)).toBe('1,200 件目からやり直す');
  });
});

describe('tutorial', () => {
  const total = (q: Notif[], hold: Notif[], cleared: number) => q.length + hold.length + cleared;
  it('1 + 3 + rest = Day 1 count', () => {
    const t = tutorialDay();
    expect(t.first.length + t.three.length + t.rest.length).toBe(daysCount(1));
  });
  it('skip on the lock screen: all 20 arrive at once', () => {
    const t = tutorialDay();
    const q = skipTutorialQueue(t.first, [...t.three, ...t.rest]);
    expect(q).toHaveLength(daysCount(1));
    expect(new Set(q.map(n => n.id)).size).toBe(daysCount(1));
    expect(q.some(n => n.id === 't-b' && n.kind === 'reply')).toBe(true);
  });
  it('skip after clearing the first card: total stays 20', () => {
    const t = tutorialDay();
    const q = skipTutorialQueue([], [...t.three, ...t.rest]);
    expect(total(q, [], 1)).toBe(daysCount(1));
  });
  it('skip after two of three arrived and one cleared: no duplicates, mother still there', () => {
    const t = tutorialDay();
    const [a, b, c] = t.three;
    const queue = [b, a].filter(n => n !== a); // a cleared, b (mother) in the stack, c not yet arrived
    const hold = [c, ...t.rest];
    const q = skipTutorialQueue(queue, hold);
    expect(total(q, [], 2)).toBe(daysCount(1));
    expect(new Set(q.map(n => n.id)).size).toBe(q.length);
    expect(q.filter(n => n.kind === 'reply' && n.id === 't-b')).toHaveLength(1);
  });
});

describe('dateLabel', () => {
  it('matches the mock and never runs out', () => {
    expect(dateLabel(1)).toBe('12月9日 火曜日');
    expect(dateLabel(4)).toBe('12月12日 金曜日');
    expect(dateLabel(30)).toBe('1月7日 水曜日');
  });
});
