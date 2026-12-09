/* Pure game logic: no DOM, no timers, no storage. Everything here is unit-tested. */
import {
  BULK_AT, CHECKPOINT, END_DAY, FEATURE_DAY, FX, MSG_RATE, PAGE_STEPS, REPLY_RATE, REPLY_SAFE_HEAD, SUMMARY_GROUP,
  UNLOCKS, bulkMode, cumulativeBefore, dayCount, extraUnlock, momCount, replyCount, type Unlock,
} from './balance';
import { AWKWARD, AWKWARD_MOM, LONG_B, LONG_T, MSG, PLAIN, REPLY, type PlainRow, type ReplyRow } from './content';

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
  /** a reply from 母 (a template reply on her is awkward; auto-reply skips her) */
  mom?: boolean;
  /** summary card: the plain notifications it stands for (first = the one shown) */
  group?: Notif[];
}

const MOM_ROW = REPLY.find(r => r[3] === '母')!;
const REPLY_OTHERS = REPLY.filter(r => r !== MOM_ROW);

type Base = Omit<Notif, 'id' | 'time'>;
export function mk(kind: 'plain' | 'msg', x: PlainRow): Base;
export function mk(kind: 'reply', x: ReplyRow): Base;
export function mk(kind: Kind, x: PlainRow | ReplyRow): Base {
  if (kind === 'reply') {
    const r = x as ReplyRow;
    const n: Base = { kind, app: r[0], h: r[1], g: r[2], t: r[3], b: r[4], head: r[5], follow: r[6], rep: r[7] };
    if (r === MOM_ROW) n.mom = true;
    return n;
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

/** A day's notifications, top first. Same day + same `long` = same list. From Day 3, 2 of the replies are 母. */
export function gen(day: number, long = false): Notif[] {
  const N = dayCount(day), r = rng(day * 7919 + (long ? 3 : 0)), out: Notif[] = [];
  // Day 1 without the tutorial keeps the old share (the tutorial's 母 makes it R(1))
  const want = day <= 1 ? Math.round(N * REPLY_RATE) : replyCount(day);
  const nReply = Math.min(want, Math.max(0, N - REPLY_SAFE_HEAD)), pos = new Set<number>();
  while (pos.size < nReply) pos.add(REPLY_SAFE_HEAD + Math.floor(r() * (N - REPLY_SAFE_HEAD)));
  const posList = [...pos], nMom = Math.min(momCount(day) ?? 0, nReply), moms = new Set<number>();
  while (moms.size < nMom) moms.add(posList[Math.floor(r() * posList.length)]);
  const pool = nMom ? REPLY_OTHERS : REPLY;
  for (let i = 0; i < N; i++) {
    let n: Base;
    if (moms.has(i)) n = mk('reply', MOM_ROW);
    else if (pos.has(i)) n = mk('reply', pool[Math.floor(r() * pool.length)]);
    else if (r() < MSG_RATE) n = mk('msg', MSG[Math.floor(r() * MSG.length)]);
    else n = mk('plain', PLAIN[Math.floor(r() * PLAIN.length)]);
    if (!moms.has(i) && out.slice(-4).some(o => o.t === n.t && o.b === n.b)) { i--; continue; }
    if (long && i % 3 === 0) { n.t = LONG_T[(i / 3) % 2]; n.b = LONG_B; n.app = n.app + '（業務用アカウント・共有受信トレイ）'; }
    out.push({ ...n, id: 'd' + day + '-' + i, time: timeLabel(i) });
  }
  return out;
}

export interface TutorialDay { first: Notif[]; three: Notif[]; rest: Notif[] }
/** Day 1 with the tutorial: 1 + 3 (one needs a reply) + the rest = dayCount(1). */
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
  let size = PAGE_STEPS[0][1];
  for (const [at, n] of PAGE_STEPS) if (cleared >= at) size = n;
  return size;
}
export function bulkAllowed(cleared: number, day: number, inTutorial: boolean): boolean {
  const m = bulkMode(day);
  return !inTutorial && (m === 'approval' || (m === 'on' && cleared >= BULK_AT));
}
export function bulkBanned(day: number): boolean { return bulkMode(day) === 'banned'; }
export const templateOn = (day: number): boolean => day >= FEATURE_DAY.templateReply;
export const summaryOn = (day: number): boolean => day >= FEATURE_DAY.summary;
export const aiSortOn = (day: number): boolean => day >= FEATURE_DAY.aiSort;
export const autoReplyOn = (day: number): boolean => day >= FEATURE_DAY.autoReply;
export const isExtra = (day: number): boolean => day > END_DAY;

/** Static unlocks plus the 延長戦 ones up to `day`. */
function unlocksThrough(day: number): Unlock[] {
  const out = UNLOCKS.slice();
  for (let d = END_DAY + 1; d <= day; d++) out.push(extraUnlock(d));
  return out;
}
function unlockActive(u: Unlock, day: number): boolean { return !(u.id === 'bulk' && bulkMode(day) !== 'on'); }
/**
 * Unlocks crossed mid-day when total cleared goes from a to b. The ones reached with the day's
 * last notification (at = the next day's start) wait for the next morning (morningUnlocks).
 */
export function unlocksCrossed(a: number, b: number, day: number): Unlock[] {
  const next = cumulativeBefore(day + 1);
  return UNLOCKS.filter(u => a < u.at && b >= u.at && u.at < next && unlockActive(u, day));
}
/** Shown on the morning of `day` (after the alarm): unlocks at the day's start, judged by total cleared. */
export function morningUnlocks(day: number, cleared: number): Unlock[] {
  const start = cumulativeBefore(day);
  return unlocksThrough(day).filter(u => u.at >= start && u.at <= cleared && unlockActive(u, day));
}
export function nextUnlock(cleared: number, day: number): Unlock | undefined {
  return unlocksThrough(day + 1).find(u => u.at > cleared && unlockActive(u, day));
}

/* ---------- cards: weight, summary, AI sort ---------- */
/** How many notifications a card stands for. */
export const weight = (n: Notif): number => (n.group ? n.group.length : 1);
export const members = (n: Notif): Notif[] => n.group ?? [n];
export function countItems(list: readonly Notif[]): number {
  let k = 0;
  for (const n of list) k += n.group ? n.group.length : 1;
  return k;
}
/** Plain notifications, top first, SUMMARY_GROUP per card. The card sits where its first member was. */
export function summarize(list: readonly Notif[], size = SUMMARY_GROUP): Notif[] {
  const out: Notif[] = [];
  let open: Notif[] | null = null;
  for (const n of list) {
    if (n.kind !== 'plain' || n.group) { out.push(n); continue; }
    if (!open || open.length >= size) { open = [n]; out.push({ ...n, id: 'g:' + n.id, group: open }); }
    else open.push(n);
  }
  return out.map(n => (n.group && n.group.length === 1 ? n.group[0] : n)); // a group of one is just the notification
}
/** Replies first (母 at the very top), then the rest. Order within each part is kept. */
export function aiSort(list: readonly Notif[]): Notif[] {
  const mom: Notif[] = [], rep: Notif[] = [], rest: Notif[] = [];
  for (const n of list) (n.kind !== 'reply' ? rest : n.mom ? mom : rep).push(n);
  return mom.concat(rep, rest);
}
/** The day's stack as the player sees it: raw notifications in, cards out. */
export function arrangeDay(list: readonly Notif[], day: number): Notif[] {
  let q = list.slice();
  if (aiSortOn(day)) q = aiSort(q);
  if (summaryOn(day)) q = summarize(q);
  return q;
}

/* ---------- template reply / auto-reply / auto-read ---------- */
export interface TemplatePlan { sent: Notif[]; awkward: Notif | null }
/** Template reply: from the top, up to `cap` in a row. Stops at the first card that needs no reply, or 母. */
export function planTemplate(queue: readonly Notif[], cap: number): TemplatePlan {
  const sent: Notif[] = [];
  for (const n of queue) {
    if (sent.length >= cap) break;
    if (n.kind !== 'reply' || n.mom) return { sent, awkward: n };
    sent.push(n);
  }
  return { sent, awkward: null };
}
/** Auto-reply: the first `cap` replies from the top, skipping 母. */
export function planAutoReply(queue: readonly Notif[], cap: number): Notif[] {
  const out: Notif[] = [];
  for (const n of queue) {
    if (out.length >= cap) break;
    if (n.kind === 'reply' && !n.mom) out.push(n);
  }
  return out;
}
/** Auto-read: cards that need no reply, top first, until `count` notifications. */
export function planAutoRead(queue: readonly Notif[], count: number, skip?: ReadonlySet<string>): Notif[] {
  const out: Notif[] = [];
  let k = 0;
  for (const n of queue) {
    if (k >= count) break;
    if (n.kind === 'reply' || (skip && skip.has(n.id))) continue;
    out.push(n); k += weight(n);
  }
  return out;
}
/** The other side's puzzled answer to an awkward reply: "ショップ: ……？" / "母: なにが？". */
export function awkwardLine(n: Notif): string {
  const who = n.kind === 'plain' ? n.app : n.t;
  if (who === '母') return `母: ${AWKWARD_MOM}`;
  let h = 0;
  for (const c of n.id) h = (h * 31 + c.charCodeAt(0)) | 0;
  return `${who}: ${AWKWARD[Math.abs(h) % AWKWARD.length]}`;
}

/* ---------- bursts: fly the visible cards, count everything within FX.burstMaxMs ---------- */
export interface BurstStep { at: number; from: number; to: number }
export interface BurstPlan { gap: number; fly: number[]; steps: BurstStep[]; end: number }
export interface BurstOpts { lead?: number; gap?: number; countDelay?: number; maxMs?: number; maxSteps?: number }
/**
 * `n` cards, the first `shown` of them on screen. Shown cards fly one after another and are counted
 * as they pass, at most `maxSteps` times; the rest are counted together with the last one. However
 * large `n` is, the last count lands within maxMs.
 */
export function burstPlan(n: number, shown: number, o: BurstOpts = {}): BurstPlan {
  const maxMs = o.maxMs ?? FX.burstMaxMs, countDelay = Math.min(o.countDelay ?? 120, maxMs);
  const lead = Math.max(0, Math.min(o.lead ?? 0, maxMs - countDelay));
  const V = Math.max(0, Math.min(shown, n)), per = Math.max(1, Math.ceil(V / (o.maxSteps ?? 10)));
  const gap = V > 1 ? Math.min(o.gap ?? 55, (maxMs - lead - countDelay) / (V - 1)) : 0;
  const fly: number[] = [], steps: BurstStep[] = [];
  for (let i = 0; i < V; i++) fly.push(lead + i * gap);
  for (let i = 0; i < V; i += per) {
    const to = Math.min(V, i + per);
    steps.push({ at: fly[to - 1] + countDelay, from: i, to });
  }
  if (n > V) {
    if (steps.length) steps[steps.length - 1].to = n;
    else steps.push({ at: lead + countDelay, from: 0, to: n });
  }
  return { gap, fly, steps, end: steps.length ? steps[steps.length - 1].at : 0 };
}

/* ---------- checkpoints (resume after a failure) ---------- */
export interface DoneEntry { id: string; replied: boolean }
/** What a day needs to be rebuilt at any checkpoint. */
export interface DayLog {
  day: number;
  startCleared: number;
  startReplied: number;
  /** the day's raw notifications in their starting order (before summary / AI sort) */
  initial: Notif[];
  /** processed notifications, in the order they were counted */
  done: DoneEntry[];
}
export function checkpointFor(dayDone: number, every = CHECKPOINT): number {
  return every > 0 ? Math.floor(dayDone / every) * every : 0;
}
export interface Restored { done: number; cleared: number; replied: number; queue: Notif[]; log: DayLog }
/** Rebuild the state right after the last checkpoint of the day (or the day's start). The queue is raw: arrangeDay() it. */
export function restoreAtCheckpoint(log: DayLog, every = CHECKPOINT): Restored {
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
export function retryLabel(dayDone: number, every = CHECKPOINT): string {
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
/** The date on the 部長's stamp: "25.12.12". */
export function stampDate(day: number): string {
  const d = new Date(DAY1 + (day - 1) * 86400000);
  return `${String(d.getUTCFullYear()).slice(2)}.${d.getUTCMonth() + 1}.${d.getUTCDate()}`;
}
