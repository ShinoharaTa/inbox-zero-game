/* Pure game logic: no DOM, no timers, no storage. Everything here is unit-tested. */
import {
  AUTO, BULK_BAN_DAY, CHECKPOINT_EVERY, MSG_RATE, PAGE_STEPS, REPLY_RATE, REPLY_SAFE_HEAD, UNLOCKS,
  daysCount, type Unlock,
} from './balance';
import { LONG_B, LONG_T, MSG, PLAIN, REPLY, type PlainRow, type ReplyRow } from './content';

export type Kind = 'plain' | 'msg' | 'reply';
export interface Notif {
  kind: Kind;
  app: string;
  h: number;
  g: string;
  t: string;
  b: string;
  id: string;
  time: string;
  /** reply only: fail headline / follow-up / the reply text */
  head?: string;
  follow?: string;
  rep?: string;
}

type Base = Omit<Notif, 'id' | 'time'>;
export function mk(kind: 'plain' | 'msg', x: PlainRow): Base;
export function mk(kind: 'reply', x: ReplyRow): Base;
export function mk(kind: Kind, x: PlainRow | ReplyRow): Base {
  if (kind === 'reply') {
    const r = x as ReplyRow;
    return { kind, app: r[0], h: r[1], g: r[2], t: r[3], b: r[4], head: r[5], follow: r[6], rep: r[7] };
  }
  return { kind, app: x[0], h: x[1], g: x[2], t: x[3], b: x[4] };
}

/** mulberry32 */
export function rng(seed: number): () => number {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function timeLabel(i: number): string {
  const m = i * 3;
  return i === 0 ? '今' : m < 60 ? m + '分前' : Math.floor(m / 60) + '時間前';
}

/** A day's notifications, top first. Same day + same `long` = same list. */
export function gen(day: number, long = false): Notif[] {
  const N = daysCount(day), r = rng(day * 7919 + (long ? 3 : 0)), out: Notif[] = [];
  const nReply = Math.min(Math.round(N * REPLY_RATE), Math.max(0, N - REPLY_SAFE_HEAD)), pos = new Set<number>();
  while (pos.size < nReply) pos.add(REPLY_SAFE_HEAD + Math.floor(r() * (N - REPLY_SAFE_HEAD)));
  for (let i = 0; i < N; i++) {
    let n: Base;
    if (pos.has(i)) n = mk('reply', REPLY[Math.floor(r() * REPLY.length)]);
    else if (r() < MSG_RATE) n = mk('msg', MSG[Math.floor(r() * MSG.length)]);
    else n = mk('plain', PLAIN[Math.floor(r() * PLAIN.length)]);
    if (out.slice(-4).some(o => o.t === n.t && o.b === n.b)) { i--; continue; }
    if (long && i % 3 === 0) { n.t = LONG_T[(i / 3) % 2]; n.b = LONG_B; n.app = n.app + '（業務用アカウント・共有受信トレイ）'; }
    out.push({ ...n, id: 'd' + day + '-' + i, time: timeLabel(i) });
  }
  return out;
}

export interface TutorialDay { first: Notif[]; three: Notif[]; rest: Notif[] }
/** Day 1 with the tutorial: 1 + 3 (one needs a reply) + the rest = daysCount(1). */
export function tutorialDay(long = false): TutorialDay {
  const first = [{ ...mk('plain', PLAIN[3]), id: 't-1', time: '今' }];
  const three = [
    { ...mk('plain', PLAIN[7]), id: 't-a', time: '今' },
    { ...mk('reply', REPLY[2]), id: 't-b', time: '今' },
    { ...mk('plain', PLAIN[0]), id: 't-c', time: '今' },
  ];
  const g = gen(1, long);
  let drop = first.length + three.length;
  const rest: Notif[] = [];
  for (let i = g.length - 1; i >= 0; i--) {
    if (drop && g[i].kind !== 'reply' && i > 0) { drop--; continue; }
    rest.unshift(g[i]);
  }
  return { first, three, rest };
}

/* ---------- progression ---------- */
export function pageSize(cleared: number): number {
  for (const [at, n] of PAGE_STEPS) if (cleared >= at) return n;
  return PAGE_STEPS[PAGE_STEPS.length - 1][1];
}
export function autoLvFor(cleared: number): number {
  let l = 0;
  for (let i = 1; i < AUTO.length; i++) { const a = AUTO[i]; if (a && cleared >= a[0]) l = i; }
  return l;
}
const BULK_AT = UNLOCKS.find(u => u.bulk)?.at ?? Infinity;
export function bulkAllowed(cleared: number, day: number, inTutorial: boolean): boolean {
  return cleared >= BULK_AT && day < BULK_BAN_DAY && !inTutorial;
}
export function bulkBanned(day: number): boolean { return day >= BULK_BAN_DAY; }
export function unlockActive(u: Unlock, day: number): boolean { return !(u.bulk && day >= BULK_BAN_DAY); }
/** Unlocks crossed when total cleared goes from a to b. */
export function unlocksCrossed(a: number, b: number, day: number): Unlock[] {
  return UNLOCKS.filter(u => a < u.at && b >= u.at && unlockActive(u, day));
}
export function nextUnlock(cleared: number, day: number): Unlock | undefined {
  return UNLOCKS.find(u => u.at > cleared && unlockActive(u, day));
}

/* ---------- checkpoints (resume after a failure) ---------- */
export interface DoneEntry { id: string; replied: boolean }
/** What a day needs to be rebuilt at any checkpoint. */
export interface DayLog {
  day: number;
  startCleared: number;
  startReplied: number;
  /** the day's notifications in their starting order */
  initial: Notif[];
  /** processed notifications, in the order they were counted */
  done: DoneEntry[];
}
export function checkpointFor(dayDone: number, every = CHECKPOINT_EVERY): number {
  return every > 0 ? Math.floor(dayDone / every) * every : 0;
}
export interface Restored { done: number; cleared: number; replied: number; queue: Notif[]; log: DayLog }
/** Rebuild the state right after the last checkpoint of the day (or the day's start). */
export function restoreAtCheckpoint(log: DayLog, every = CHECKPOINT_EVERY): Restored {
  const k = checkpointFor(log.done.length, every);
  const done = log.done.slice(0, k), ids = new Set(done.map(d => d.id));
  return {
    done: k,
    cleared: log.startCleared + k,
    replied: log.startReplied + done.filter(d => d.replied).length,
    queue: log.initial.filter(n => !ids.has(n.id)),
    log: { ...log, done },
  };
}
export function retryLabel(dayDone: number, every = CHECKPOINT_EVERY): string {
  const k = checkpointFor(dayDone, every);
  return k > 0 ? `${k.toLocaleString('ja-JP')} 件目からやり直す` : 'この日をやり直す';
}

/* ---------- tutorial skip ---------- */
/**
 * Everything still held back arrives at once, on top of what is already in the stack
 * (same order as the tutorial finale). The tutorial reply card stays as a normal card.
 */
export function skipTutorialQueue(queue: Notif[], hold: Notif[]): Notif[] {
  const inQueue = new Set(queue.map(n => n.id));
  return hold.filter(n => !inQueue.has(n.id)).concat(queue);
}

/* ---------- calendar ---------- */
const DAY1 = Date.UTC(2025, 11, 9); // 12月9日 火曜日
const WD = ['日', '月', '火', '水', '木', '金', '土'];
export function dateLabel(day: number): string {
  const d = new Date(DAY1 + (day - 1) * 86400000);
  return `${d.getUTCMonth() + 1}月${d.getUTCDate()}日 ${WD[d.getUTCDay()]}曜日`;
}
