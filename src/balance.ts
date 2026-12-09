/* All tunable numbers live here. Other files must not hard-code these values. The spec is docs/balance.md. */

export type BulkMode = 'on' | 'banned' | 'approval'; // Day1-2 on / Day3 banned / Day4- approval
export interface AutoLevel { lv: number; at: number; count: number; cooldownSec: number; templateCap: number }
export interface Unlock { id: string; at: number; tag: string; title: string; body: string }

/** Share of a day's notifications that need a reply. */
export const REPLY_RATE = 0.1;
/** From Day 3, this many of the replies are from 母 (inside REPLY_RATE). */
export const MOM_PER_DAY = 2;
/** Template reply hit something that needs no reply (or 母): everything stops for this long. */
export const AWKWARD_FREEZE_SEC = 2.0;
/** The 部長's stamp before each bulk clear, from Day 4. */
export const APPROVAL_SEC = 0.5;
/** On failure, resume from the last multiple of this (counted within the day). */
export const CHECKPOINT = 100;
/** The ending screen shows after this day; then 延長戦 goes on forever. */
export const END_DAY = 10;
/** Cards visible at once, at most. */
export const PAGE_MAX = 100;
/** Summary (Day 6-): this many plain notifications per card. */
export const SUMMARY_GROUP = 10;
/** Chance that a non-reply notification is a message (has 返信 but needs no reply). The rest are plain. */
export const MSG_RATE = 0.34;
/** The first N notifications of a day never need a reply. */
export const REPLY_SAFE_HEAD = 2;

/** Cards visible at once, by total cleared: [at, size], lowest first. */
export const PAGE_STEPS: [at: number, size: number][] = [[0, 5], [30, 10], [80, 20], [200, PAGE_MAX]];
/** Feature days. Day d starts at cumulativeBefore(d), which is the unlock's `at`. */
export const FEATURE_DAY = { templateReply: 3, bulkBan: 3, bulkApproval: 4, summary: 6, aiSort: 7, autoReply: 9 };
/** Bulk select unlocks at this total (Day 1). */
export const BULK_AT = 15;

/** Time model (docs/balance.md 2.) and its tests. The game itself does not use these. */
export const TIMING = {
  xSec: 0.35, replySec: 1.0, replySecAi: 0.6, bulkSec: 1.5, deselectSec: 0.2,
  autoPressSec: 0.3, templateSec: 0.6,
};
/** A burst (auto-read, bulk, template reply) is fully counted within this. */
/** burstSlackMs: the game plans its bursts this much earlier, for main-thread jitter (the 100 cards starting to fly). */
export const FX = { burstMaxMs: 600, burstSlackMs: 100 };

/* ---------- counts ---------- */
/** N(d): notifications that arrive on day d. */
export function dayCount(d: number): number {
  d = Math.max(1, Math.floor(d));
  if (d === 1) return 20;
  if (d === 2) return 100;
  return 250 * (d - 2) * (d - 1);
}
/** C(d): total cleared when day d starts. */
export function cumulativeBefore(d: number): number {
  d = Math.max(1, Math.floor(d));
  if (d === 1) return 0;
  if (d === 2) return 20;
  return 120 + (250 * (d - 3) * (d - 2) * (d - 1)) / 3;
}
/** R(d): notifications that need a reply (Day 1 = 3, tutorial included). */
export function replyCount(d: number): number {
  return Math.floor(d) <= 1 ? 3 : Math.round(REPLY_RATE * dayCount(d));
}
/** 母 among the replies. Day 1-2: whatever the generator picks (null). */
export function momCount(d: number): number | null {
  return d >= FEATURE_DAY.templateReply ? MOM_PER_DAY : null;
}

/* ---------- auto-read ---------- */
// [count, cooldown sec, template cap] per level; Lv1-2 by total cleared, Lv3- at the start of Day lv
const AUTO_TABLE: [number, number, number][] = [
  [5, 8, 0], [7, 7, 0],
  [85, 3, 10], [200, 3, 30], [425, 3, 60], [725, 3, 100], [1000, 3, 150], [1300, 2.5, 200], [1600, 2.5, 250], [1900, 2, 300],
];
const AUTO_AT_EARLY = [40, 100];
export const AUTO_LEVELS: AutoLevel[] = AUTO_TABLE.map(([count, cooldownSec, templateCap], i) => {
  const lv = i + 1;
  return { lv, at: lv <= 2 ? AUTO_AT_EARLY[i] : cumulativeBefore(lv), count, cooldownSec, templateCap };
});
/** 延長戦 (Day 11-): A = ceil100((N - R - bulks*p) / presses), c = ceil100((R - mom) / templatePresses). */
export const EXTRA = { bulks: 4, presses: 8, cooldownSec: 2, templatePresses: 6, round: 100 };
/** Notifications cleared by one bulk once summary + AI sort are on (246.3). */
export const BULK_ITEMS_SORTED = PAGE_MAX / ((1 - MSG_RATE) / SUMMARY_GROUP + MSG_RATE);
const ceilTo = (x: number, k: number): number => Math.ceil(x / k) * k;
function extraLevel(d: number): AutoLevel {
  const N = dayCount(d), R = replyCount(d);
  return {
    lv: d, at: cumulativeBefore(d), cooldownSec: EXTRA.cooldownSec,
    count: ceilTo((N - R - EXTRA.bulks * BULK_ITEMS_SORTED) / EXTRA.presses, EXTRA.round),
    templateCap: ceilTo((R - MOM_PER_DAY) / EXTRA.templatePresses, EXTRA.round),
  };
}
/** The auto-read level for a total cleared on a day (null = locked). Lv never runs ahead of the day. */
export function autoLevelFor(cum: number, day: number): AutoLevel | null {
  if (day > END_DAY) return extraLevel(day);
  const maxLv = Math.max(2, day);
  let best: AutoLevel | null = null;
  for (const l of AUTO_LEVELS) if (l.lv <= maxLv && cum >= l.at) best = l;
  return best;
}
/** Level by number (DBG forcing). Lv above the table uses the 延長戦 formula. */
export function autoLevelByLv(lv: number): AutoLevel | null {
  if (lv <= 0) return null;
  return AUTO_LEVELS[lv - 1] ?? extraLevel(lv);
}

export function bulkMode(day: number): BulkMode {
  return day < FEATURE_DAY.bulkBan ? 'on' : day < FEATURE_DAY.bulkApproval ? 'banned' : 'approval';
}

/* ---------- unlocks (banners). Day 3- ones show on the morning of the day. ---------- */
const n = (x: number): string => x.toLocaleString('ja-JP');
const lvTitle = (l: AutoLevel): string => `Lv.${l.lv}: ${n(l.count)} 件 / ${l.cooldownSec} 秒`;
const L = (lv: number): AutoLevel => AUTO_LEVELS[lv - 1];
const UP = '自動既読がアップグレード', NEW = '新機能が解禁';
export const UNLOCKS: Unlock[] = [
  { id: 'bulk', at: BULK_AT, tag: NEW, title: '一括選択が使えます', body: '「選択」→「全選択」→「まとめて消す」。返信が要る通知が混ざっていないか、よく見て。' },
  { id: 'page10', at: PAGE_STEPS[1][0], tag: '束が厚くなった', title: `一度に ${PAGE_STEPS[1][1]} 枚見えるようになりました`, body: `累計 ${PAGE_STEPS[1][0]} 件消化。束の上から ${PAGE_STEPS[1][1]} 枚を同時に扱えます。` },
  { id: 'auto1', at: L(1).at, tag: NEW, title: `自動既読 Lv.1: ${L(1).count} 件 / ${L(1).cooldownSec} 秒`, body: '画面下のボタンで、束の上から消してよい通知だけを自動で選んで連射します。' },
  { id: 'page20', at: PAGE_STEPS[2][0], tag: '束が厚くなった', title: `一度に ${PAGE_STEPS[2][1]} 枚見えるようになりました`, body: `累計 ${PAGE_STEPS[2][0]} 件消化。スクロールしながら消せます。` },
  { id: 'auto2', at: L(2).at, tag: UP, title: `自動既読 Lv.2: ${L(2).count} 件 / ${L(2).cooldownSec} 秒`, body: `累計 ${L(2).at} 件消化。` },
  { id: 'bulkBan', at: L(3).at, tag: 'グルチャ「同期会」', title: 'ゆうた: 一括禁止くらったってマジ？ｗ', body: 'みお: 定型返信と自動既読があるじゃん。がんばれ〜' },
  { id: 'template', at: L(3).at, tag: NEW, title: '定型返信', body: `束の上から ${L(3).templateCap} 件に「承知しました」を送ります。返信の要らない通知に送ると気まずいです。母には効きません。` },
  { id: 'auto3', at: L(3).at, tag: UP, title: lvTitle(L(3)), body: '同期会いわく「自動なら人の判断じゃないからセーフ」。' },
  { id: 'page100', at: PAGE_STEPS[3][0], tag: '束が厚くなった', title: `一度に ${PAGE_STEPS[3][1]} 枚見えるようになりました`, body: `累計 ${PAGE_STEPS[3][0]} 件消化。もはや束ではなく壁です。` },
  { id: 'bulkApproval', at: L(4).at, tag: '一括選択、条件付きで再解禁', title: '部長の承認があれば一括で消せます', body: 'まとめて消すたびに部長が判子を押します。返信が要る通知を消しても、部長の責任ではありません。' },
  { id: 'auto4', at: L(4).at, tag: UP, title: lvTitle(L(4)), body: `部長の判子があるので、控えめにしておきました。定型返信は ${L(4).templateCap} 件まで送れます。` },
  { id: 'auto5', at: L(5).at, tag: UP, title: lvTitle(L(5)), body: `定型返信は ${L(5).templateCap} 件まで送れます。` },
  { id: 'summary', at: L(6).at, tag: NEW, title: '通知の要約', body: `似た通知を ${SUMMARY_GROUP} 件ずつ 1 枚にまとめます。件数は減っていません。` },
  { id: 'aiSort', at: L(7).at, tag: NEW, title: 'AI 仕分け', body: '返信が要る通知を AI が上に集めます。母からの連絡を最優先にします。' },
  { id: 'auto8', at: L(8).at, tag: UP, title: lvTitle(L(8)), body: 'クールダウンが短くなりました。' },
  { id: 'autoReply', at: L(9).at, tag: NEW, title: '自動返信', body: 'AI が全員に「承知しました」と返します。母への返信だけは、AI が断りました。' },
  { id: 'auto10', at: L(10).at, tag: UP, title: lvTitle(L(10)), body: '最終日です。たぶん。' },
];
/** 延長戦 Day d (d > END_DAY): one banner per day. */
export function extraUnlock(d: number): Unlock {
  const l = extraLevel(d);
  return { id: 'extra' + d, at: l.at, tag: `延長戦 Day ${d}`, title: lvTitle(l), body: `定型返信は ${n(l.templateCap)} 件まで送れます。` };
}
