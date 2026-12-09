import { describe, expect, it } from 'vitest';
import { CHECKPOINT, FEATURE_DAY, PAGE_STEPS, REPLY_RATE, UNLOCKS, cumulativeBefore, dayCount, replyCount } from '../src/balance';
import {
  bulkAllowed, checkpointFor, dateLabel, gen, morningUnlocks, nextUnlock, pageSize, restoreAtCheckpoint, retryLabel,
  skipTutorialQueue, stampDate, tutorialDay, unlocksCrossed, type DayLog, type Notif,
} from '../src/logic';

const BULK_BAN_DAY = FEATURE_DAY.bulkBan;

describe('gen', () => {
  for (const day of [1, 2, 3, 4, 7]) {
    it(`Day ${day}: count, reply share, unique ids`, () => {
      const g = gen(day);
      expect(g).toHaveLength(dayCount(day));
      expect(g.filter(n => n.kind === 'reply')).toHaveLength(day === 1 ? Math.round(dayCount(1) * REPLY_RATE) : replyCount(day));
      expect(new Set(g.map(n => n.id)).size).toBe(g.length);
      expect(g.slice(0, 2).some(n => n.kind === 'reply')).toBe(false);
    });
  }
  it('Day 3-: exactly 2 of the replies are 母, and only replies are flagged', () => {
    for (const day of [3, 6, 10]) {
      const g = gen(day);
      expect(g.filter(n => n.mom)).toHaveLength(2);
      expect(g.filter(n => n.mom).every(n => n.kind === 'reply' && n.t === '母')).toBe(true);
      expect(g.filter(n => n.kind === 'reply' && !n.mom).some(n => n.t === '母')).toBe(false);
    }
  });
  it('the tutorial reply is 母', () => {
    expect(tutorialDay().three.find(n => n.id === 't-b')?.mom).toBe(true);
  });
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
  it('bulk select: from its unlock, not in the tutorial, banned on Day 3, back with approval', () => {
    expect(bulkAllowed(14, 1, false)).toBe(false);
    expect(bulkAllowed(15, 1, false)).toBe(true);
    expect(bulkAllowed(15, 1, true)).toBe(false);
    expect(bulkAllowed(500, BULK_BAN_DAY, false)).toBe(false);
    expect(bulkAllowed(cumulativeBefore(4), 4, false)).toBe(true);
  });
  it('unlocks crossed mid-day; the ones at the day end wait for the morning', () => {
    expect(unlocksCrossed(14, 15, 1).map(u => u.title)).toEqual([UNLOCKS[0].title]);
    expect(unlocksCrossed(29, 30, 2).map(u => u.id)).toEqual(['page10']);
    expect(unlocksCrossed(199, 200, 3).map(u => u.id)).toEqual(['page100']);
    // Day 2's last notification reaches 120: nothing now, all three on Day 3's morning
    expect(unlocksCrossed(119, 120, 2)).toEqual([]);
    expect(morningUnlocks(3, 120).map(u => u.id)).toEqual(['bulkBan', 'template', 'auto3']);
    expect(morningUnlocks(4, 620).map(u => u.id)).toEqual(['bulkApproval', 'auto4']);
    expect(morningUnlocks(2, 20)).toEqual([]);
    expect(morningUnlocks(11, cumulativeBefore(11)).map(u => u.tag)).toEqual(['延長戦 Day 11']);
    expect(morningUnlocks(12, cumulativeBefore(12)).map(u => u.title)).toEqual(['Lv.12: 3,000 件 / 2 秒']);
  });
  it('next unlock', () => {
    expect(nextUnlock(0, 1)?.at).toBe(15);
    expect(nextUnlock(20, BULK_BAN_DAY)?.at).toBe(30);
    expect(nextUnlock(500, 3)?.at).toBe(620);
    expect(nextUnlock(cumulativeBefore(10), 10)?.at).toBe(cumulativeBefore(11));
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
    expect(CHECKPOINT).toBe(100);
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
    expect(t.first.length + t.three.length + t.rest.length).toBe(dayCount(1));
  });
  it('skip on the lock screen: all 20 arrive at once', () => {
    const t = tutorialDay();
    const q = skipTutorialQueue(t.first, [...t.three, ...t.rest]);
    expect(q).toHaveLength(dayCount(1));
    expect(new Set(q.map(n => n.id)).size).toBe(dayCount(1));
    expect(q.some(n => n.id === 't-b' && n.kind === 'reply')).toBe(true);
  });
  it('skip after clearing the first card: total stays 20', () => {
    const t = tutorialDay();
    const q = skipTutorialQueue([], [...t.three, ...t.rest]);
    expect(total(q, [], 1)).toBe(dayCount(1));
  });
  it('skip after two of three arrived and one cleared: no duplicates, mother still there', () => {
    const t = tutorialDay();
    const [a, b, c] = t.three;
    const queue = [b, a].filter(n => n !== a); // a cleared, b (mother) in the stack, c not yet arrived
    const hold = [c, ...t.rest];
    const q = skipTutorialQueue(queue, hold);
    expect(total(q, [], 2)).toBe(dayCount(1));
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
  it('stamp date', () => {
    expect(stampDate(4)).toBe('25.12.12');
  });
});
