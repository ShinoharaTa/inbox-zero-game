/* Game state and the saved record (localStorage may be blocked, e.g. in a sandboxed iframe). */
import type { Notif } from './logic';

export type Phase = 'play' | 'clear' | 'timeline' | 'fail' | 'end';
export interface DayLog {
  day: number;
  startCleared: number;
  startReplied: number;
  /** Day 1-5: the day's notifications as they started (a retry starts the day over from these) */
  initial: Notif[];
}

export const S = {
  day: 1, cleared: 0, dayStart: 0, replied: 0,
  /** cards made so far, top first (Day 1-5: the whole day) */
  queue: [] as Notif[],
  /** Day 6-: notifications not yet made into cards */
  pool: 0,
  /** tutorial: not yet arrived */
  hold: [] as Notif[],
  /** flying (bulk / template) and not yet counted */
  pend: 0,
  phase: 'timeline' as Phase,
  failed: null as Notif | null, streak: 0, last: 0, long: false,
  tut: 0, tutThree: [] as Notif[], tutRest: [] as Notif[], tutLeft3: 0, tutReady: false, warnUntil: 0,
  /** auto-read switch (saved) */
  autoOn: true,
  /** auto-read: the next swipe (performance.now()); the day's auto total */
  autoNext: 0, autoGain: 0,
  /** bulk: cooldown ends / the show ends (performance.now()) */
  bulkCdUntil: 0, busyUntil: 0,
  /** Day 1-5 */
  debt: 0, anger: {} as Record<string, number>, angerStart: {} as Record<string, number>,
  asks: {} as Record<string, number>, tplLeft: 0, momSeen: 0,
  /** the day's timer starts at START (performance.now()) */
  t0: 0,
  seq: 0,
  log: { day: 1, startCleared: 0, startReplied: 0, initial: [] } as DayLog,
};

export interface Rec {
  /** the day to resume */
  day: number;
  /** best seconds per day */
  best: Record<number, number>;
  auto: boolean;
  anger: Record<string, number>;
  ended: number; trueEnd: number; tut: number;
  /** replies so far (for the ending). The total cleared is cumulativeBefore(day). */
  replied: number;
}
const RK = 'hush-notif-v2';
export const EMPTY_REC: Rec = { day: 1, best: {}, auto: true, anger: {}, ended: 0, trueEnd: 0, tut: 0, replied: 0 };
export let rec: Rec = { ...EMPTY_REC, best: {}, anger: {} };
try { const raw = localStorage.getItem(RK); if (raw) rec = { ...rec, ...JSON.parse(raw) }; } catch { /* blocked */ }
export function recSave(): void { try { localStorage.setItem(RK, JSON.stringify(rec)); } catch { /* blocked */ } }
export function recReset(): void { Object.assign(rec, { ...EMPTY_REC, best: {}, anger: {} }); recSave(); }
