/* Game state and the saved record (localStorage may be blocked, e.g. in a sandboxed iframe). */
import type { DayLog, Notif } from './logic';

export const S = {
  day: 1, cleared: 0, dayStart: 0, replied: 0,
  queue: [] as Notif[], hold: [] as Notif[], pend: 0,
  open: false, select: false, sel: new Set<string>(),
  failed: null as Notif | null, streak: 0, last: 0, long: false, ending: false,
  tut: 0, tutThree: [] as Notif[], tutRest: [] as Notif[], tutLeft3: 0, tutReady: false, warnUntil: 0,
  autoForced: null as number | null, cdUntil: 0, cdTotal: 1,
  /** awkward reply / approval stamp: every action waits until this (performance.now()) */
  freezeUntil: 0,
  log: { day: 1, startCleared: 0, startReplied: 0, initial: [], done: [] } as DayLog,
};

export interface Rec { tut: number; bestDay: number; bestCleared: number; allClear: number }
const RK = 'hush-notif-c2';
export const EMPTY_REC: Rec = { tut: 0, bestDay: 0, bestCleared: 0, allClear: 0 };
export let rec: Rec = { ...EMPTY_REC };
try { const raw = localStorage.getItem(RK); if (raw) rec = { ...rec, ...JSON.parse(raw) }; } catch { /* blocked */ }
export function recSave(): void { try { localStorage.setItem(RK, JSON.stringify(rec)); } catch { /* blocked */ } }
export function recReset(): void { Object.assign(rec, EMPTY_REC); recSave(); }
let recDirty = false;
export function recBump(day?: number): void {
  const d = Math.max(rec.bestDay, day || S.day), c = Math.max(rec.bestCleared, S.cleared);
  if (d !== rec.bestDay || c !== rec.bestCleared) {
    rec.bestDay = d; rec.bestCleared = c;
    if (!recDirty) { recDirty = true; setTimeout(() => { recDirty = false; recSave(); }, 400); }
  }
}
