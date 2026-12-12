/* All tunable numbers live here. Other files must not hard-code these values. The spec is docs/balance.md (v2). */

/** The true end: Day 60 cleared. */
export const LAST_DAY = 60;
/** The ending shows after this day; then 延長戦 runs to LAST_DAY. */
export const END_DAY = 14;
/** Cards visible at once (top of the stack). */
export const STACK = 6;
/** Day 1-5: notifications per day. */
export const EARLY_TOTALS = [20, 30, 40, 60, 80];
/** Day 1-5: notifications that need a reply (Day 1 includes the tutorial's; Day 3-5 include 母 2). */
export const REPLY_EARLY = [3, 3, 4, 6, 8];
/** From Day 3, this many of the replies are from 母. */
export const MOM_PER_DAY = 2;
export const MOM_FROM_DAY = 3;
/** Day 1-5: template replies a day (0 = no button). */
export const TEMPLATE_CAP = [0, 0, 3, 4, 5];
/** Day 1-5: bulk cooldown in seconds (null = banned). */
export const BULK_EARLY_COOLDOWN: (number | null)[] = [2, 2, null, 10, 10];
/** Day 1: the bulk button shows from this total. */
export const BULK_AT = 15;
/** Day 1-5: share of non-reply notifications that are messages (have 返信 but need none). The rest are plain. */
export const MSG_RATE = 0.34;
/** The first N notifications of a day never need a reply. */
export const REPLY_SAFE_HEAD = 2;
/** The last day with manual replies, anger and failure. From the next day the AI replies. */
export const MANUAL_LAST_DAY = 5;

/** Day 6-30: notifications per day (the prototype's TOTALS). */
export const TOTALS: Record<number, number> = {
  6: 120, 7: 130, 8: 210, 9: 330, 10: 510, 11: 800, 12: 1250, 13: 1950, 14: 3000, 15: 4300, 16: 6200, 17: 8900, 18: 13000,
  19: 18000, 20: 26000, 21: 38000, 22: 55000, 23: 79000, 24: 110000, 25: 160000, 26: 230000, 27: 340000, 28: 480000,
  29: 700000, 30: 957000,
};
/** Day 6: auto-read items/s, bulk % of the day, bulk cooldown s. */
export const BASE = { rate: 5, pct: 5.6, bcd: 10 };
export type Change = Partial<typeof BASE>;
/** Day 6-30: what changes on the day (the prototype's UNLOCKS, 3rd column). */
export const UNLOCK_CHANGES: [day: number, change: Change][] = [
  [6, {}], [7, { rate: 6 }], [8, { rate: 7 }], [9, { bcd: 4 }], [10, { rate: 8 }], [11, { rate: 9 }], [12, { rate: 10 }],
  [13, { bcd: 2 }], [14, { rate: 17 }], [15, { rate: 25 }], [16, { rate: 35 }], [17, { pct: 5.9 }], [18, { rate: 70 }],
  [19, { rate: 100 }], [20, { pct: 6.2 }], [21, { rate: 200 }], [22, { rate: 300 }], [23, { pct: 6.5 }], [24, { rate: 600 }],
  [25, { rate: 900 }], [26, { pct: 6.7 }], [27, { rate: 1900 }], [28, { rate: 2700 }], [29, { pct: 6.9 }], [30, { rate: 5500 }],
];
/** Day 31-60: items x this a day; odd days the auto-read rate x this squared. */
export const EXTRA_GROWTH = 1.438;
/** Day 6-: one card in this many carries a reply that the AI answered. */
export const AI_REPLY_EVERY = 10;
/** Wallpaper: morning up to [0], evening up to [1], night after. */
export const WALLPAPER_DAYS = [10, 20];

/* ---------- anger (Day 1-5) ---------- */
export interface Anger {
  /** fail at this */
  cap: number;
  /** read and ignored / ignored again */
  ignore: number;
  again: number;
  /** anger change on a reply by hand / by template (negative = calms down) */
  reply: number;
  template: number;
  /** the follow-up goes this many cards down the stack */
  at: number;
  /** a bulk ignore counts this instead (部長) */
  bulk?: number;
}
export const MOM = '母';
export const ANGER: Record<string, Anger> = {
  '母': { cap: 10, ignore: 1, again: 1, reply: -3, template: 2, at: 10 },
  '部長': { cap: 6, ignore: 2, again: 2, reply: -2, template: -2, at: 10, bulk: 1 },
  '課長': { cap: 5, ignore: 1, again: 2, reply: -2, template: -2, at: 5 },
  '取引先 山本': { cap: 4, ignore: 2, again: 2, reply: -1, template: -1, at: 10 },
  '経理 鈴木': { cap: 3, ignore: 1, again: 1, reply: 0, template: 0, at: 10 },
  '大家さん': { cap: 5, ignore: 2, again: 1, reply: -2, template: -1, at: 10 },
  '友人 けんた': { cap: 8, ignore: 1, again: 1, reply: -3, template: 1, at: 10 },
  '後輩 いとう': { cap: 7, ignore: 1, again: 1, reply: -2, template: -2, at: 10 },
};
/** Unanswered replies a day, at most. At the cap: no more follow-ups, and anger counts double. */
export const DEBT_CAP = 10;
/** 母's card on screen this long without a reply: 「おーい！」 lands on top. */
export const MOM_NUDGE_SEC = 6;
export const MOM_NUDGE_MAX = 3;
/** Every night, everyone's anger goes down by this. */
export const NIGHT_COOL = 2;

/* ---------- motion (docs/balance.md 4, 5) ---------- */
/**
 * swipeMinIv: the fastest auto swipe. ghostIv: at or above this the visible hand drags each card. autoLagMs: a late swipe
 * beyond this restarts the beat from now.
 * floatEveryIv: below this the +N floats are batched every floatBatchMs. bulkShowMs: the bulk show (cooldown starts after).
 * bulkGapMs: the stack refills this long after a bulk. countTau*: the counter's spin. burstMaxMs: a burst is counted within this.
 * floatMergeIv: at or below this the auto +N floats one per floatMerge swipes. bulkBufferMs: a bulk press this close to the
 * cooldown's end fires when it ends. bannerMs: a heads-up banner stays this long (a tap or an upward swipe closes it).
 * zeroHoldMs / zeroPopMs: the counter rests at 0, then the 0 pops. unlockCountMs: an unlock's old -> new value counts up.
 */
export const FX = {
  swipeMinIv: 100, ghostIv: 120, autoLagMs: 100, floatEveryIv: 80, floatBatchMs: 300, floatMax: 10, floatMaxRm: 2, autoFirstMs: 250,
  bulkShowMs: 900, bulkGapMs: 520, bulkCardMs: 440, bulkCardGap: 45, bulkBigMs: 1100, bulkShowRmMs: 100, bulkBigRmMs: 600,
  countTauMs: 110, countTauBulkMs: 260, countBulkMs: 1100, aiFloatMs: 600,
  burstMaxMs: 600, burstSlackMs: 100,
  floatMergeIv: 100, floatMerge: 2, bulkBufferMs: 300, bannerMs: 1600, zeroHoldMs: 120, zeroPopMs: 320, unlockCountMs: 500,
};
/** The counter on top (#left) shows this many significant digits from 10,000 (956.4K, 51.32B), so it moves every frame. */
export const LEFT_DIGITS = 4;
/** The day change (docs/balance.md 8), ms. *Rm: with reduced motion. *Short: the short change on plain days. */
export const TL = {
  blink: 2000, blackout: 1500, unlockMinMs: 600, fadeIn: 400, hold700: 1000, fill: 2000, start: 800, clearMs: 1200,
  blinkRm: 1000, blackoutRm: 300, fillRm: 300, startRm: 400,
  clearShortMs: 800, blackoutShort: 300, fillShort: 1000,
};

/* ---------- numbers ---------- */
const nf = new Intl.NumberFormat('ja-JP');
const UNITS: [number, string][] = [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']];
/**
 * Up to 9,999 as is; then K / M / B / T with `digits` significant digits (3: 12.3K, 957K, 1.38M, 51.7B; 4: 956.4K, 51.32B).
 * 999.6K is 1.00M.
 */
export function fmt(n: number, digits = 3): string {
  n = Math.round(n);
  const a = Math.abs(n), sign = n < 0 ? '-' : '';
  if (a < 1e4) return nf.format(n);
  for (let i = 0; i < UNITS.length; i++) {
    const [u, sfx] = UNITS[i];
    if (a < u) continue;
    const v = Number((a / u).toPrecision(digits));
    if (v >= 1000 && i > 0) return sign + (1).toFixed(digits - 1) + UNITS[i - 1][1];
    return sign + v.toFixed(Math.max(0, digits - (v >= 100 ? 3 : v >= 10 ? 2 : 1))) + sfx;
  }
  return nf.format(n);
}
/** The unit fmt puts on n: '' (up to 9,999), 'K', 'M', 'B' or 'T'. */
export function unitOf(n: number, digits = 3): string {
  const m = /[KMBT]$/.exec(fmt(n, digits));
  return m ? m[0] : '';
}
/** Round to 3 significant digits (integers; below 1 is 1). */
export function sig3(v: number): number {
  if (v < 1) return 1;
  const e = Math.pow(10, Math.max(0, Math.floor(Math.log10(v)) - 2));
  return Math.round(v / e) * e;
}
/** Auto-read at `rate` items/s: a swipe every `iv` ms taking about `per` items (lo-hi = +-15%). */
export function swipeOf(rate: number): { iv: number; per: number; lo: number; hi: number } {
  const iv = rate >= 1000 / FX.swipeMinIv ? FX.swipeMinIv : 1000 / rate, per = (rate * iv) / 1000;
  return { iv, per, lo: Math.max(1, Math.round(per * 0.85)), hi: Math.max(1, Math.round(per * 1.15)) };
}

/* ---------- the days ---------- */
export interface DayParams { total: number; rate: number; pct: number; bcd: number; blk: number }
/** An unlock that changes a number: `pre` old → new `post`. `dec`: decimals shown (the bulk's %); otherwise fmt. */
export interface UnlockNum { pre: string; from: number; to: number; post: string; dec?: number }
const DEF: DayParams[] = [];
const TITLE: string[] = [];
const NUM: UnlockNum[] = [];
/** How an unlock's number is written (the title, and each frame of the count-up). */
export const unlockNumText = (u: UnlockNum, v: number): string => (u.dec != null ? v.toFixed(u.dec) : fmt(v));
const numTitle = (u: UnlockNum): string => `${u.pre}${unlockNumText(u, u.from)} → ${unlockNumText(u, u.to)}${u.post}`;
{
  let cur = { ...BASE };
  for (const [d, c] of UNLOCK_CHANGES) {
    const prev = cur;
    cur = { ...cur, ...c };
    DEF[d] = { total: TOTALS[d], rate: cur.rate, pct: cur.pct, bcd: cur.bcd, blk: sig3((TOTALS[d] * cur.pct) / 100) };
    const u: UnlockNum | null = c.rate != null ? { pre: '自動既読 ', from: prev.rate, to: cur.rate, post: ' 件/秒' }
      : c.bcd != null ? { pre: '一括の休み ', from: prev.bcd, to: cur.bcd, post: ' 秒' }
      : c.pct != null ? { pre: '一括の威力 ', from: prev.pct, to: cur.pct, post: '%', dec: 1 } : null;
    if (u) { NUM[d] = u; TITLE[d] = numTitle(u); } else TITLE[d] = '';
  }
  TITLE[6] = `自動既読（${BASE.rate} 件/秒）・AI 自動返信`;
  for (let d = 31; d <= LAST_DAY; d++) {
    const prev = DEF[d - 1], total = Math.round(TOTALS[30] * Math.pow(EXTRA_GROWTH, d - 30));
    const rate = d % 2 ? sig3(prev.rate * EXTRA_GROWTH * EXTRA_GROWTH) : prev.rate, blk = sig3((total * cur.pct) / 100);
    DEF[d] = { total, rate, pct: cur.pct, bcd: cur.bcd, blk };
    NUM[d] = d % 2 ? { pre: '自動既読 ', from: prev.rate, to: rate, post: ' 件/秒' } : { pre: '一括 1 回 ', from: prev.blk, to: blk, post: ' 件' };
    TITLE[d] = numTitle(NUM[d]);
  }
  TITLE[1] = `チュートリアル。累計 ${BULK_AT} 件で一括既読`;
  TITLE[2] = '（新機能なし）';
  TITLE[3] = `定型返信（${TEMPLATE_CAP[2]} 件）・一括禁止`;
  TITLE[4] = `一括が戻る（休み ${BULK_EARLY_COOLDOWN[3]} 秒）・定型返信 ${TEMPLATE_CAP[3]} 件`;
  TITLE[5] = `定型返信 ${TEMPLATE_CAP[4]} 件`;
}
const clampDay = (d: number): number => Math.max(1, Math.min(LAST_DAY, Math.floor(d) || 1));
/** Notifications on day d. */
export function dayTotal(d: number): number {
  d = clampDay(d);
  return d <= MANUAL_LAST_DAY ? EARLY_TOTALS[d - 1] : DEF[d].total;
}
const CUM: number[] = [0, 0];
for (let d = 1; d <= LAST_DAY; d++) CUM[d + 1] = CUM[d] + dayTotal(d);
/** Total cleared when day d starts (Day 1 to d-1). d = LAST_DAY + 1 gives the grand total. */
export function cumulativeBefore(d: number): number {
  return CUM[Math.max(1, Math.min(LAST_DAY + 1, Math.floor(d) || 1))];
}
/** Day 1-5: replies that day. */
export const replyCount = (d: number): number => (d <= MANUAL_LAST_DAY ? REPLY_EARLY[clampDay(d) - 1] : 0);
/** Day 1-5: template replies that day. */
export const templateCap = (d: number): number => (d <= MANUAL_LAST_DAY ? TEMPLATE_CAP[clampDay(d) - 1] : 0);
/** The day's numbers. Day 1-5: no auto-read (rate 0), the bulk takes what's on screen (blk 0), bcd from BULK_EARLY_COOLDOWN (0 = banned). */
export function dayParams(d: number): DayParams {
  d = clampDay(d);
  if (d <= MANUAL_LAST_DAY) return { total: dayTotal(d), rate: 0, pct: 0, bcd: BULK_EARLY_COOLDOWN[d - 1] ?? 0, blk: 0 };
  return DEF[d];
}
/** The 解禁 column of the table in docs/balance.md 2. */
export function unlockTitle(d: number): string { return TITLE[clampDay(d)]; }
/** The number an unlock changes (old → new), or null when it changes none. */
export function unlockNum(d: number): UnlockNum | null { return NUM[clampDay(d)] ?? null; }
/** The small print under an unlock (docs/balance.md 8). */
export const UNLOCK_NOTE: Record<number, string[]> = {
  1: ['たまった通知を消す'],
  3: [`ボタン 1 回で返信を ${TEMPLATE_CAP[2]} 件まで`, '同期会への誤爆につき'],
  4: ['一括既読、条件付きで再解禁'],
  6: ['ON にすると見えない指が束の上からスワイプし続ける', 'もう判断しなくていい。返信は AI が書いておく'],
  9: ['必殺技が早く戻る'],
  12: [`スワイプが ${FX.swipeMinIv}ms ごとになる`],
  13: ['必殺技がすぐ戻る'],
};
/** Days whose unlock is two cards (split at the ・). */
export const UNLOCK_SPLIT = [3, 6];
