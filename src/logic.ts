/* Pure game logic: no DOM, no timers, no storage. Everything here is unit-tested. */
import {
  AI_REPLY_EVERY, ANGER, BULK_AT, BULK_EARLY_COOLDOWN, DEBT_CAP, END_DAY, FX, LAST_DAY, MANUAL_LAST_DAY, MOM, MOM_FROM_DAY,
  MOM_NUDGE_MAX, MOM_NUDGE_SEC, MOM_PER_DAY, MSG_RATE, NIGHT_COOL, REPLY_SAFE_HEAD, TL, UNLOCK_NOTE, UNLOCK_SPLIT, WALLPAPER_DAYS,
  dayParams, dayTotal, replyCount, swipeOf, templateCap, unitOf, unlockNum, unlockTitle, type DayParams, type UnlockNum,
} from './balance';
import { FOLLOW, LONG_B, LONG_T, MSG, PLAIN, REPLY, type PlainRow, type ReplyRow } from './content';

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
  /** a reply from 母 */
  mom?: boolean;
  /** Day 6-: notifications this card stands for (one auto swipe). Missing = 1. */
  count?: number;
  /** Day 6-: a reply the AI already answered (decoration; needs nothing from you) */
  ai?: boolean;
  /** a follow-up after an ignored reply: 1, 2, 3, ... */
  ask?: number;
  /** 母's 「おーい！」 after 6 seconds on screen without a reply (no anger, no debt) */
  nudge?: boolean;
}

const MOM_ROW = REPLY.find(r => r[3] === MOM)!;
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

/* ---------- Day 1-5: the whole day as notifications ---------- */
/** Day 1-5, top first. Same day + same `long` = same list. From Day 3, 2 of the replies are 母. */
export function gen(day: number, long = false, replies = replyCount(Math.min(day, MANUAL_LAST_DAY))): Notif[] {
  day = Math.max(1, Math.min(MANUAL_LAST_DAY, Math.floor(day)));
  const N = dayTotal(day), r = rng(day * 7919 + (long ? 3 : 0)), out: Notif[] = [];
  const nReply = Math.min(replies, Math.max(0, N - REPLY_SAFE_HEAD)), pos = new Set<number>();
  while (pos.size < nReply) pos.add(REPLY_SAFE_HEAD + Math.floor(r() * (N - REPLY_SAFE_HEAD)));
  const posList = [...pos], nMom = Math.min(day >= MOM_FROM_DAY ? MOM_PER_DAY : 0, nReply), moms = new Set<number>();
  while (moms.size < nMom) moms.add(posList[Math.floor(r() * posList.length)]);
  const pool = nMom ? REPLY_OTHERS : REPLY;
  for (let i = 0; i < N; i++) {
    let n: Base;
    if (moms.has(i)) n = mk('reply', MOM_ROW);
    else if (pos.has(i)) n = mk('reply', pool[Math.floor(r() * pool.length)]);
    else if (r() < MSG_RATE) n = mk('msg', MSG[Math.floor(r() * MSG.length)]);
    else n = mk('plain', PLAIN[Math.floor(r() * PLAIN.length)]);
    if (!moms.has(i) && out.slice(-4).some(o => o.t === n.t && o.b === n.b)) { i--; continue; }
    if (long && i % 3 === 0) longify(n, i);
    out.push({ ...n, id: 'd' + day + '-' + i, time: timeLabel(i) });
  }
  return out;
}
function longify(n: Base, i: number): void {
  if (n.kind !== 'reply') n.t = LONG_T[(i / 3) % 2 | 0];
  n.b = LONG_B; n.app = n.app + '（業務用アカウント・共有受信トレイ）';
}

export interface TutorialDay { first: Notif[]; three: Notif[]; rest: Notif[] }
/** Day 1 with the tutorial: 1 + 3 (one needs a reply: 母) + the rest = dayTotal(1); 3 replies in all. */
export function tutorialDay(long = false): TutorialDay {
  const first = [{ ...mk('plain', PLAIN[3]), id: 't-1', time: '今' }];
  const three = [
    { ...mk('plain', PLAIN[7]), id: 't-a', time: '今' },
    { ...mk('reply', REPLY[2]), id: 't-b', time: '今' },
    { ...mk('plain', PLAIN[0]), id: 't-c', time: '今' },
  ];
  const g = gen(1, long, replyCount(1) - 1);
  let drop = first.length + three.length;
  const rest: Notif[] = [];
  for (let i = g.length - 1; i >= 0; i--) {
    if (drop && g[i].kind !== 'reply' && i > 0) { drop--; continue; }
    rest.unshift(g[i]);
  }
  return { first, three, rest };
}

/* ---------- Day 6-: cards made on the fly from the pool ---------- */
const ROWS: readonly PlainRow[] = [...PLAIN, ...MSG];
/**
 * The next card of a Day 6- stack: one auto swipe's worth, per x (0.85 + r x 0.3), at least 1, at most `pool`.
 * One in AI_REPLY_EVERY is a reply the AI answered. `r` in [0, 1).
 */
export function makeCard(day: number, pool: number, r: number, seq: number, long = false): Notif | null {
  if (pool <= 0) return null;
  const { per } = swipeOf(dayParams(day).rate);
  const count = Math.min(pool, Math.max(1, Math.round(per * (0.85 + r * 0.3))));
  const ai = seq % AI_REPLY_EVERY === AI_REPLY_EVERY - 1;
  const n: Base = ai ? { ...mk('reply', REPLY[Math.floor(seq / AI_REPLY_EVERY) % REPLY.length]), ai: true }
    : mk('plain', ROWS[(seq * 7) % ROWS.length]);
  if (long && seq % 3 === 0) longify(n, seq);
  return { ...n, id: 'd' + day + '-' + seq, time: timeLabel(1 + (seq % 19)), count };
}

/* ---------- counting ---------- */
/** How many notifications a card stands for. */
export const weight = (n: Notif): number => n.count ?? 1;
export function countItems(list: readonly Notif[]): number {
  let k = 0;
  for (const n of list) k += n.count ?? 1;
  return k;
}
/** Needs a reply from you (Day 1-5). AI-answered cards never do. */
export const needsReply = (n: Notif): boolean => n.kind === 'reply' && !n.ai;

/* ---------- what's on, by day ---------- */
export const manual = (day: number): boolean => day <= MANUAL_LAST_DAY;
export const templateOn = (day: number): boolean => templateCap(day) > 0;
export const bulkBanned = (day: number): boolean => manual(day) && BULK_EARLY_COOLDOWN[day - 1] == null;
export function bulkAllowed(cleared: number, day: number, inTutorial: boolean): boolean {
  if (inTutorial || bulkBanned(day)) return false;
  return day > 1 || cleared >= BULK_AT;
}
export const isExtra = (day: number): boolean => day > END_DAY;
export function wallpaper(day: number): 'm' | 'e' | 'n' {
  return day <= WALLPAPER_DAYS[0] ? 'm' : day <= WALLPAPER_DAYS[1] ? 'e' : 'n';
}

/* ---------- unlocks (the black screen at night, docs/balance.md 8) ---------- */
export interface UnlockCard { head: string; title: string; body: string; num?: UnlockNum }
/** The cards shown before the morning of `day`. Day 3 and Day 6 have two. Day 2 announces its count. */
export function unlocksCrossed(day: number): UnlockCard[] {
  day = Math.max(1, Math.min(LAST_DAY, Math.floor(day)));
  const head = `Day ${day} から`, notes = UNLOCK_NOTE[day] ?? [];
  if (day === 2) return [{ head, title: `Day 2: ${dayTotal(2)} 件`, body: '' }];
  if (!UNLOCK_SPLIT.includes(day)) {
    const num = unlockNum(day), card: UnlockCard = { head, title: unlockTitle(day), body: notes[0] ?? '' };
    return [num ? { ...card, num } : card];
  }
  return unlockTitle(day).split('・').map((title, i) => ({ head, title, body: notes[i] ?? '' }));
}

/* ---------- anger and debt (Day 1-5, docs/balance.md 6) ---------- */
export type IgnoreHow = 'x' | 'swipe' | 'bulk';
export interface AngerStep { anger: number; debt: number; insert: boolean }
/**
 * A reply cleared without answering. `again` = it was already a follow-up.
 * First time: debt +1, anger + ignore. Again: anger + again, no debt. Both send the next follow-up.
 * With debt at DEBT_CAP: nothing is sent and the anger doubles.
 */
export function angerOnIgnore(person: string, how: IgnoreHow, debt: number, again = false): AngerStep {
  const a = ANGER[person];
  if (!a) return { anger: 0, debt: 0, insert: false };
  const v = how === 'bulk' && a.bulk != null ? a.bulk : again ? a.again : a.ignore;
  if (debt >= DEBT_CAP) return { anger: v * 2, debt: 0, insert: false };
  return { anger: v, debt: again ? 0 : 1, insert: true };
}
/** A reply sent. Answering a follow-up pays one debt back. */
export function angerOnReply(person: string, how: 'hand' | 'template', followUp = false): { anger: number; debt: number } {
  const a = ANGER[person];
  return { anger: a ? (how === 'hand' ? a.reply : a.template) : 0, debt: followUp ? -1 : 0 };
}
/** Where the follow-up goes in a stack of `len` cards (10 down; 課長 5; the end if shorter). */
export function followUpAt(person: string, len: number): number {
  return Math.max(0, Math.min(len, ANGER[person]?.at ?? 10));
}
/** The follow-up card: same sender, the n-th line (3rd and after repeat the 3rd). */
export function followUp(src: Notif, ask: number, id: string): Notif {
  const lines = FOLLOW[src.t];
  const b = lines ? lines[Math.min(ask, lines.length) - 1] : src.follow ?? src.b;
  const n: Notif = { kind: 'reply', app: src.app, h: src.h, g: src.g, t: src.t, b, id, time: '今', head: src.head, follow: src.follow, rep: src.rep, ask };
  if (src.mom) n.mom = true;
  return n;
}
export const angerAdd = (v: number, d: number): number => Math.max(0, v + d);
export const angerFull = (person: string, v: number): boolean => !!ANGER[person] && v >= ANGER[person].cap;
/** One step before the cap: the gauge turns red. */
export const angerHot = (person: string, v: number): boolean => !!ANGER[person] && v >= ANGER[person].cap - 1;
/** Every night: everyone - NIGHT_COOL, not below 0. */
export function nightCool(anger: Readonly<Record<string, number>>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const k of Object.keys(anger)) out[k] = Math.max(0, anger[k] - NIGHT_COOL);
  return out;
}
/** 母's card has been on screen since `seenAt` (0 = not on screen): time for a 「おーい！」? */
export function momNudgeDue(seenAt: number, now: number, nudges: number): boolean {
  return seenAt > 0 && nudges < MOM_NUDGE_MAX && now - seenAt >= MOM_NUDGE_SEC * 1000;
}

/* ---------- auto-read pacing ---------- */
/** The next swipe time after one at `next`. A tab that slept more than FX.autoLagMs restarts from now (no backlog burst). */
export function nextSwipe(now: number, next: number, iv: number): number {
  const n = next + iv;
  return n < now - FX.autoLagMs ? now : n;
}

/* ---------- the bulk (Day 6-): which cards blow away, and how much comes from the pool ---------- */
export interface BulkTake { cards: number; onCards: number; fromPool: number; amount: number }
/**
 * `counts`: the visible cards' items, top first. Cards go from the top while the sum stays within `amount`
 * (the first always goes; if it alone is bigger, the amount becomes its count). The rest comes from the pool.
 */
export function bulkTake(counts: readonly number[], amount: number, pool: number): BulkTake {
  let on = 0, k = 0;
  for (const c of counts) { if (on + c > amount && k) break; on += c; k++; }
  const fromPool = Math.min(Math.max(0, pool), Math.max(0, amount - on));
  return { cards: k, onCards: on, fromPool, amount: on + fromPool };
}

/* ---------- the time a day takes (docs/balance.md 3; the table and the tests use it, the game doesn't) ---------- */
/** Bulk at 0 s, then 1 s after each cooldown; auto-read stops for bulkGapMs after each bulk. Seconds. */
export function estimate(p: DayParams, autoOn = true): number {
  const gap = FX.bulkGapMs / 1000, show = FX.bulkShowMs / 1000, react = 1.0, dt = 0.005;
  let t = 0, R = p.total, bulkAt = 0, pauseTo = 0;
  while (R > 0 && t < 3600) {
    if (p.blk > 0 && t >= bulkAt) { R -= p.blk; bulkAt = t + show + p.bcd + react; pauseTo = t + gap; }
    if (autoOn && t >= pauseTo) R -= p.rate * dt;
    t += dt;
  }
  return t;
}

/* ---------- bursts: fly the visible cards, count everything within FX.burstMaxMs ---------- */
export interface BurstStep { at: number; from: number; to: number }
export interface BurstPlan { gap: number; fly: number[]; steps: BurstStep[]; end: number }
export interface BurstOpts { lead?: number; gap?: number; countDelay?: number; maxMs?: number; maxSteps?: number }
/**
 * `n` cards, the first `shown` of them on screen. Shown cards fly one after another and are counted
 * as they pass, at most `maxSteps` times; the rest (not on screen) are counted with the first one, so the
 * counter moves right after the press. However large `n` is, the last count lands within maxMs.
 * Steps are in time order; together their [from, to) ranges cover 0..n once.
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
  if (n > V) steps.unshift({ at: steps.length ? steps[0].at : lead + countDelay, from: V, to: n });
  return { gap, fly, steps, end: steps.length ? steps[steps.length - 1].at : 0 };
}

/* ---------- the day change (docs/balance.md 8) ---------- */
export type StepKind = 'night' | 'blackout' | 'unlock' | 'morning' | 'blink' | 'seven' | 'alarm' | 'fill' | 'start' | 'ending' | 'trueend';
export interface Step { k: StepKind; ms: number; tap?: boolean; clock?: string; day: number; u?: UnlockCard }
/** From the alarm's morning (5-10) of `day`. Taps wait; `ms` is the time before input (or the step's length). */
export function morningSteps(day: number, rm = false): Step[] {
  return [
    { k: 'morning', ms: TL.fadeIn, clock: '6:59', day },
    { k: 'blink', ms: rm ? TL.blinkRm : TL.blink, clock: '6:59', day },
    { k: 'seven', ms: TL.hold700, clock: '7:00', day },
    { k: 'alarm', ms: 0, tap: true, clock: '7:00', day },
    { k: 'fill', ms: rm ? TL.fillRm : TL.fill, day },
    { k: 'start', ms: rm ? TL.startRm : TL.start, day },
  ];
}
/** The black screen's unlock cards for `day` (step 4). Each waits for a tap after unlockMinMs. */
export function unlockSteps(day: number): Step[] {
  return unlocksCrossed(day).map(u => ({ k: 'unlock' as const, ms: TL.unlockMinMs, tap: true, day, u }));
}
/**
 * The full day change (all of docs/balance.md 8) after clearing `day`: into Day 6, the ending (Day 14), the true end
 * (Day 60), and into a day whose count first needs a new unit (13.0K, 1.38M, 1.37B). Day 15 comes from the ending,
 * which is always full. Other days take the short change.
 */
export function fullChange(day: number): boolean {
  const next = day + 1;
  return next === MANUAL_LAST_DAY + 1 || day === END_DAY || next === END_DAY + 1 || day >= LAST_DAY
    || unitOf(dayTotal(next)) !== unitOf(dayTotal(day));
}
/** How long "Day N cleared" shows before the change. */
export const clearCapMs = (day: number): number => (fullChange(day) ? TL.clearMs : TL.clearShortMs);
/**
 * After clearing `day`: night (1-3), then the ending / the true end, or the next day's unlocks and morning.
 * Plain days (not fullChange) go short: black at once -> unlocks -> the alarm (7:00) -> a shorter fill -> START.
 */
export function dayChange(day: number, rm = false): Step[] {
  if (!fullChange(day)) {
    const next = day + 1;
    return [
      { k: 'blackout', ms: rm ? TL.blackoutRm : TL.blackoutShort, clock: '0:00', day },
      ...unlockSteps(next),
      { k: 'morning', ms: TL.fadeIn, clock: '7:00', day: next },
      { k: 'alarm', ms: 0, tap: true, clock: '7:00', day: next },
      { k: 'fill', ms: rm ? TL.fillRm : TL.fillShort, day: next },
      { k: 'start', ms: rm ? TL.startRm : TL.start, day: next },
    ];
  }
  const night: Step[] = [
    { k: 'night', ms: rm ? TL.blinkRm : TL.blink, clock: '23:59', day },
    { k: 'blackout', ms: rm ? TL.blackoutRm : TL.blackout, clock: '0:00', day },
  ];
  if (day >= LAST_DAY) return [...night, { k: 'trueend', ms: 0, day }];
  if (day === END_DAY) return [...night, { k: 'ending', ms: 0, day }];
  return [...night, ...unlockSteps(day + 1), ...morningSteps(day + 1, rm)];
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
