/* All tunable numbers live here. Other files must not hard-code these values. */

/** Days 1..FINAL_DAY. After FINAL_DAY the ending screen shows, unless ENDLESS. */
export const FINAL_DAY = 3;
/** true: keep going to Day 4, 5, ... instead of the ending screen. */
export const ENDLESS = false;

/** Notifications that arrive on a day. Works for any day >= 1. */
const DAYS = [0, 20, 100, 500];
const GROWTH = 5; // past the table, each day is x5 of the day before
export function daysCount(day: number): number {
  const d = Math.max(1, Math.floor(day));
  if (d < DAYS.length) return DAYS[d];
  return DAYS[DAYS.length - 1] * GROWTH ** (d - (DAYS.length - 1));
}

/** Share of a day's notifications that need a reply. */
export const REPLY_RATE = 0.1;
/** Chance that a non-reply notification is a message (has 返信 but needs no reply). */
export const MSG_RATE = 0.34;
/** The first N notifications of a day never need a reply. */
export const REPLY_SAFE_HEAD = 2;

/** Cards visible at once, by total cleared: [at, size], highest first. */
export const PAGE_STEPS: readonly (readonly [number, number])[] = [
  [200, 100],
  [80, 20],
  [30, 10],
  [0, 5],
];

/** Auto-read levels: [at (total cleared), count per shot, cooldown sec]. Index 0 = locked. */
export const AUTO: readonly (readonly [number, number, number] | null)[] = [
  null,
  [40, 5, 8],
  [100, 7, 7],
  [200, 10, 6],
  [350, 15, 5],
  [500, 20, 4],
];

/** Bulk select is banned from this day on (the 総務部 notice shows on the morning of this day). */
export const BULK_BAN_DAY = 3;

export interface Unlock {
  at: number;
  tag: string;
  t: string;
  b: string;
  /** This is the bulk-select unlock: bulk is usable from `at` until BULK_BAN_DAY. */
  bulk?: boolean;
}
export const UNLOCKS: readonly Unlock[] = [
  { at: 15, tag: '新機能が解禁', t: '一括選択が使えます', b: '「選択」→「全選択」→「まとめて消す」。返信が要る通知が混ざっていないか、よく見て。', bulk: true },
  { at: 30, tag: '束が厚くなった', t: '一度に 10 枚見えるようになりました', b: '累計 30 件消化。束の上から 10 枚を同時に扱えます。' },
  { at: 40, tag: '新機能が解禁', t: '自動既読 Lv.1: 5 件 / 8 秒', b: '画面下のボタンで、束の上から消してよい通知だけを自動で選んで連射します。' },
  { at: 80, tag: '束が厚くなった', t: '一度に 20 枚見えるようになりました', b: '累計 80 件消化。スクロールしながら消せます。' },
  { at: 100, tag: '自動既読がアップグレード', t: '自動既読 Lv.2: 7 件 / 7 秒', b: '累計 100 件消化。' },
  { at: 200, tag: '束が厚くなった', t: '一度に 100 枚見えるようになりました', b: '累計 200 件消化。もはや束ではなく壁です。' },
  { at: 200, tag: '自動既読がアップグレード', t: '自動既読 Lv.3: 10 件 / 6 秒', b: '累計 200 件消化。' },
  { at: 350, tag: '自動既読がアップグレード', t: '自動既読 Lv.4: 15 件 / 5 秒', b: '累計 350 件消化。' },
  { at: 500, tag: '自動既読がアップグレード', t: '自動既読 Lv.5: 20 件 / 4 秒', b: '累計 500 件消化。もう指はいりません。' },
];

/** On failure, resume from the last multiple of this (counted within the day). */
export const CHECKPOINT_EVERY = 100;

