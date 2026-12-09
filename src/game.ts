/* Game flow: removing cards, bulk / auto-read / template reply, failure + checkpoints, and the day / night cycle. */
import { APPROVAL_SEC, AWKWARD_FREEZE_SEC, END_DAY, FEATURE_DAY, FX, bulkMode, dayCount, type Unlock } from './balance';
import { TEMPLATE_TEXT } from './content';
import { $, SP_MOVE, SP_POP, SP_SOFT, anim, env, esc, fmt, inner } from './dom';
import {
  arrangeDay, autoReplyOn, awkwardLine, burstPlan, checkpointFor, countItems, dateLabel, gen, members, morningUnlocks,
  pageSize, planAutoRead, planAutoReply, planTemplate, restoreAtCheckpoint, retryLabel, stampDate, templateOn, tutorialDay,
  unlocksCrossed, weight, type Notif,
} from './logic';
import { S, rec, recBump, recSave } from './state';
import { softFail, stopNudge, tutAfterClear, tutOnOpen } from './tutorial';
import {
  B, banner, cards, clearCards, curAuto, els, flyOut, hooks, hud, list, markCooldownStarted, measure, phone,
  resetCounterPop, sync, type FlyOpts,
} from './view';

/* ---------- freeze (awkward reply, approval stamp): every action waits ---------- */
const frozen = (): boolean => performance.now() < S.freezeUntil;
const blocked = (): boolean => !!S.failed || S.ending || frozen();
let unfreezeT = 0;
function freeze(sec: number): void {
  S.freezeUntil = Math.max(S.freezeUntil, performance.now() + sec * 1000);
  B.classList.add('is-frozen');
  clearTimeout(unfreezeT);
  unfreezeT = window.setTimeout(() => B.classList.remove('is-frozen'), S.freezeUntil - performance.now() + 10);
}

/* ---------- core actions ---------- */
export function complete(id: string, how: string, o: FlyOpts = {}): void {
  if (blocked()) return;
  const i = S.queue.findIndex(n => n.id === id);
  if (i < 0) return;
  const n = S.queue[i], el = els.get(id);
  if (!el) return;
  if (S.tut && n.kind === 'reply' && how !== 'reply') { softFail(el, how, o); return; }
  const before = measure();
  S.queue.splice(i, 1); S.sel.delete(id);
  if (how === 'reply') {
    el.classList.add('replied');
    setTimeout(() => { const b = measure(); flyOut(el, 'reply'); sync(b); }, env.rm ? 0 : 220);
  } else { flyOut(el, how, o); sync(before); }
  if (how !== 'reply' && n.kind === 'reply') { fail(n, false); return; }
  countOne(n, how === 'reply');
}
/** Count cards as processed (a summary card = its members). `true` = the card got a reply. */
export function countCards(entries: readonly (readonly [Notif, boolean])[]): void {
  if (!entries.length) return;
  const prevPS = pageSize(S.cleared), a = S.cleared;
  let k = 0;
  for (const [n, replied] of entries) {
    members(n).forEach((m, i) => S.log.done.push({ id: m.id, replied: replied && i === 0 }));
    k += weight(n);
    if (replied) S.replied++;
  }
  S.cleared += k; recBump();
  hud(); streakTick(k); unlockCheck(a, S.cleared);
  if (pageSize(S.cleared) !== prevPS) sync(measure(), true);
  if (S.tut) { tutAfterClear(); return; }
  if (!S.ending && !S.queue.length && !S.hold.length && !S.pend) dayClear();
}
export function countOne(n: Notif, replied = false): void { countCards([[n, replied]]); }
let streakT = 0;
function streakTick(k = 1): void {
  const now = performance.now(); S.streak = now - S.last < 1400 ? S.streak + k : k; S.last = now;
  const st = $('#streak');
  if (S.streak >= 3) {
    st.innerHTML = `<b>${fmt(S.streak)}</b> 連続`; st.style.opacity = '1';
    if (!env.rm) { const s = SP_POP(); st.animate([{ transform: 'translateX(-50%) scale(1.35)' }, { transform: 'translateX(-50%) scale(1)' }], { duration: s.d, easing: s.e }); }
    clearTimeout(streakT); streakT = window.setTimeout(() => { st.style.opacity = '0'; }, 1400);
  }
}
export function unlockCheck(a: number, b: number): void {
  for (const u of unlocksCrossed(a, b, S.day)) showUnlock(u);
}
const showUnlock = (u: Unlock): void => banner({ tag: u.tag, t: u.title, b: u.body });

/* ---------- pointer: target is fixed at pointerdown, on the stable outer box ---------- */
interface Press { el: HTMLElement; id: string; act: string; pid: number }
let press: Press | null = null;
function actAt(el: HTMLElement, e: PointerEvent): string | null {
  const b = (e.target as Element).closest<HTMLElement>('button[data-a]');
  if (b) return b.dataset.a!;
  const r = el.getBoundingClientRect();
  if (e.clientX >= r.right - 48 && e.clientY <= r.top + 48) return 'x';
  return null;
}
function clearPress(): void { if (press) { press.el.classList.remove('press', 'press-r'); press = null; } }
function pointer(el: HTMLElement): void {
  let sx = 0, sy = 0, dx = 0, pid: number | null = null, drag = false, hist: [number, number][] = [];
  el.addEventListener('pointerdown', e => {
    if (S.failed || S.ending || S.select || frozen() || e.button > 0 || el.classList.contains('out')) return;
    stopNudge();
    const act = actAt(el, e);
    clearPress();
    if (act) { press = { el, id: el.dataset.id!, act, pid: e.pointerId }; el.classList.add(act === 'x' ? 'press' : 'press-r'); }
    pid = e.pointerId; sx = e.clientX; sy = e.clientY; dx = 0; drag = false; hist = [[e.timeStamp, 0]];
    try { el.setPointerCapture(pid); } catch { /* ignore */ }
  });
  el.addEventListener('pointermove', e => {
    if (e.pointerId !== pid) return;
    const mx = e.clientX - sx, my = e.clientY - sy;
    if (!drag) {
      if (Math.abs(mx) > 8 && Math.abs(mx) > Math.abs(my) * 1.2) { drag = true; clearPress(); el.classList.add('drag'); inner(el).getAnimations().forEach(a => a.cancel()); }
      else if (Math.abs(my) > 10) { pid = null; clearPress(); return; }
      else return;
    }
    dx = mx; el.style.transform = `translateX(${dx}px) rotate(${dx / 28}deg) scale(1.01)`;
    hist.push([e.timeStamp, dx]); if (hist.length > 6) hist.shift();
  });
  const up = (e: PointerEvent) => {
    if (e.pointerId !== pid) return;
    pid = null;
    if (!drag) {
      if (press && press.pid === e.pointerId && e.type === 'pointerup') { const p = press; clearPress(); complete(p.id, p.act === 'reply' ? 'reply' : 'x'); }
      else clearPress();
      return;
    }
    drag = false; el.classList.remove('drag');
    const f = hist[0], l = hist[hist.length - 1], v = (l[1] - f[1]) / Math.max(16, l[0] - f[0]);
    const fling = Math.abs(v) > 0.45 && Math.sign(v) === Math.sign(dx) && Math.abs(dx) > 24;
    el.style.transform = '';
    if (Math.abs(dx) > 110 || fling) complete(el.dataset.id!, 'swipe', { dir: Math.sign(dx) || 1, x: dx, v });
    else { const s = SP_MOVE(); anim(el, [{ transform: `translateX(${dx}px) rotate(${dx / 28}deg)` }, { transform: 'none' }], { duration: s.d, easing: s.e }); }
  };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
}

/* ---------- open / close / select ---------- */
export function setOpen(v: boolean): void {
  S.open = v; B.classList.toggle('is-open', v);
  $('#bell').setAttribute('aria-label', v ? '通知を閉じる' : '通知を開く');
  if (v) { clearCards(); sync(null, true); list.scrollTop = 0; }
  else setSelect(false);
  if (S.tut) tutOnOpen();
}
export function setSelect(v: boolean): void {
  S.select = v; S.sel.clear(); B.classList.toggle('is-select', v);
  cards.querySelectorAll('.sel').forEach(c => c.classList.remove('sel'));
  hud();
}

/* ---------- bursts (bulk, auto-read, template reply, auto-reply) ---------- */
// Only the cards on screen fly; everything is counted within FX.burstMaxMs (see burstPlan).
type How = 'bulk' | 'auto' | 'reply';
interface Shot { n: Notif; how: How }
/** `t0`: when the press happened (performance.now()); the plan's times count from there. */
function burst(shots: Shot[], { lead = 0, bad = -1, t0 = performance.now() }: { lead?: number; bad?: number; t0?: number } = {}): void {
  if (!shots.length) return;
  const before = measure(), log = S.log;
  let V = 0;
  while (V < shots.length && els.has(shots[V].n.id)) V++;
  const plan = burstPlan(shots.length, V, env.rm ? { lead: 0, gap: 0, countDelay: 0 } : { lead, maxMs: FX.burstMaxMs - FX.burstSlackMs });
  // read every card's geometry first, then write: no layout thrash with 100 cards
  const geo = shots.slice(0, V).map(s => {
    const el = els.get(s.n.id)!;
    return [el, el.offsetTop + inner(el).getBoundingClientRect().top - el.getBoundingClientRect().top, el.offsetWidth] as const;
  });
  geo.forEach(([el, top, w], i) => {
    const how = shots[i].how;
    if (how === 'bulk') el.classList.add('bk');
    if (how === 'reply') { el.querySelector('.sent')!.textContent = TEMPLATE_TEXT; el.classList.add('replied'); }
    flyOut(el, how, { dir: 1, top, w, dur: how === 'reply' ? 480 : how === 'auto' ? 340 : 380, delay: plan.fly[i] + (how === 'reply' && !env.rm ? 160 : 0) });
  });
  const ids = new Set(shots.map(s => s.n.id));
  S.queue = S.queue.filter(n => !ids.has(n.id));
  S.pend += countItems(shots.map(s => s.n)); S.sel.clear();
  sync(before);
  for (const st of plan.steps) setTimeout(() => {
    if (S.failed || S.log !== log) return;
    const part = shots.slice(st.from, st.to), stop = bad >= st.from && bad < st.to ? bad - st.from : -1;
    const ok = stop >= 0 ? part.slice(0, stop) : part;
    S.pend -= countItems(part.slice(0, stop >= 0 ? stop + 1 : part.length).map(s => s.n));
    countCards(ok.map(s => [s.n, s.how === 'reply'] as const));
    if (stop >= 0) { fail(part[stop].n, true); hud(); }
  }, Math.max(0, st.at - (performance.now() - t0)));
}

/* ---------- auto-read (+ auto-reply from Day 9) ---------- */
function autoFire(): void {
  const t0 = performance.now();
  if (blocked()) return;
  const a = curAuto();
  if (!a) return;
  const b = $('#autoB');
  if (S.cdUntil > performance.now()) { if (!env.rm) b.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'translateX(0)' }], { duration: 220 }); return; }
  const read = planAutoRead(S.queue, a.count, S.sel); // whole pile, top first
  const reps = autoReplyOn(S.day) && a.templateCap ? planAutoReply(S.queue, a.templateCap) : [];
  if (!read.length && !reps.length) { if (!env.rm) b.animate([{ transform: 'rotate(-8deg)' }, { transform: 'rotate(8deg)' }, { transform: 'none' }], { duration: 260 }); return; }
  const pick = new Map<string, How>();
  read.forEach(n => pick.set(n.id, 'auto')); reps.forEach(n => pick.set(n.id, 'reply'));
  const shots = S.queue.filter(n => pick.has(n.id)).map(n => ({ n, how: pick.get(n.id)! }));
  // mark with ○ first, then fire them off like a burst
  const marked = shots.filter(s => s.how === 'auto' && els.has(s.n.id)), step = Math.min(25, 160 / Math.max(1, marked.length));
  marked.forEach((s, i) => {
    const el = els.get(s.n.id)!;
    el.classList.add('auto');
    if (!env.rm) el.querySelector('.mk')!.animate([{ transform: 'scale(1.6)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: 160, delay: i * step, easing: 'cubic-bezier(.2,1.4,.4,1)', fill: 'backwards' });
  });
  burst(shots, { lead: 200, t0 });
  S.cdTotal = a.cooldownSec * 1000; S.cdUntil = performance.now() + S.cdTotal; markCooldownStarted();
  hud();
}

/* ---------- template reply (Day 3-) ---------- */
function templateFire(): void {
  const t0 = performance.now();
  if (blocked()) return;
  const a = curAuto();
  if (!a || !templateOn(S.day) || !a.templateCap) return;
  const { sent, awkward } = planTemplate(S.queue, a.templateCap);
  burst(sent.map(n => ({ n, how: 'reply' as const })), { t0 });
  if (awkward) awkwardReply(awkward);
}
/** 「承知しました」 to something that needs no reply (or 母): it stops there, 2 s of silence, then the card goes. */
function awkwardReply(n: Notif): void {
  freeze(AWKWARD_FREEZE_SEC);
  const log = S.log, el = els.get(n.id);
  if (el) {
    el.querySelector('.sent')!.textContent = TEMPLATE_TEXT;
    el.querySelector('.re')!.textContent = awkwardLine(n);
    el.classList.add('awk');
    if (!env.rm) {
      const s = SP_POP();
      el.querySelector('.sent')!.animate([{ transform: 'scale(.6)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: s.d, easing: s.e });
      el.querySelector('.re')!.animate([{ transform: 'scale(.6)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: s.d, easing: s.e, delay: 650, fill: 'backwards' });
    }
  }
  setTimeout(() => {
    if (S.failed || S.log !== log) return;
    const i = S.queue.indexOf(n);
    if (i < 0) return;
    const before = measure();
    S.queue.splice(i, 1);
    const e = els.get(n.id);
    if (e) flyOut(e, 'reply');
    sync(before);
    countOne(n, true);
  }, env.rm ? 600 : AWKWARD_FREEZE_SEC * 1000);
}

/* ---------- bulk (Day 4-: the 部長 stamps it first) ---------- */
function stamp(): void {
  const h = $('#hanko');
  $('#hankoDate').textContent = stampDate(S.day);
  h.classList.add('show');
  const ms = APPROVAL_SEC * 1000, base = 'translate(-50%,-50%) rotate(-12deg)';
  const a = env.rm
    ? h.animate([{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], { duration: ms + 300 })
    : h.animate([
      { transform: `${base} scale(2.1)`, opacity: 0, easing: 'cubic-bezier(.5,0,.9,.5)' },
      { transform: `${base} scale(.92)`, opacity: 1, offset: 0.22, easing: 'cubic-bezier(.2,.8,.2,1)' },
      { transform: `${base} scale(1)`, opacity: 1, offset: 0.34 },
      { transform: `${base} scale(1)`, opacity: 1, offset: 0.75 },
      { transform: `${base} scale(1.04)`, opacity: 0 },
    ], { duration: ms + 300 });
  a.onfinish = () => h.classList.remove('show');
  if (!env.rm) phone.animate([{ transform: 'none' }, { transform: 'translateY(3px)', offset: 0.3 }, { transform: 'none' }], { duration: 160, delay: ms * 0.22 });
}
function bulkGo(): void {
  if (blocked()) return;
  const ids = new Set(S.sel);
  if (!S.queue.some(n => ids.has(n.id))) return;
  const go = () => {
    if (S.failed || S.ending) return;
    const sel = S.queue.filter(n => ids.has(n.id));
    const bad = sel.findIndex(n => n.kind === 'reply');
    const take = bad >= 0 ? sel.slice(0, bad + 1) : sel;
    burst(take.map(n => ({ n, how: 'bulk' as const })), { bad });
    hud(); // select mode stays on: next round is 全選択 → まとめて消す
  };
  if (bulkMode(S.day) === 'approval') { freeze(APPROVAL_SEC); stamp(); setTimeout(go, APPROVAL_SEC * 1000); }
  else go();
}

/* ---------- fail ---------- */
let bestAtStart = 0;
export function fail(n: Notif, bulk: boolean): void {
  S.failed = n;
  setTimeout(() => {
    $('#fH').textContent = bulk ? 'まとめて既読にしたのがバレました' : n.head || '';
    $('#fWhy').textContent = bulk ? `選んだ中に「${n.t}」からの連絡が混ざっていました。` : `「${n.t}」の通知を、返信せずに消しました。`;
    $('#fCard').innerHTML = `<div class="ic" style="--h:${n.h}">${esc(n.g)}</div><div class="bd"><div class="meta"><span class="app">${esc(n.app)}</span><span class="tm">${n.time}</span></div><div class="ttl">${esc(n.t)}</div><div class="txt">${esc(n.b)}</div></div>`;
    $('#fBubble').textContent = n.follow || '';
    $('#fDay').textContent = String(S.day); $('#fCount').textContent = fmt(S.cleared - S.dayStart); $('#fCum').textContent = fmt(S.cleared);
    $('#fBest').classList.toggle('show', S.cleared > bestAtStart && S.cleared >= rec.bestCleared);
    $('#retry').textContent = retryLabel(S.log.done.length);
    $('#fail').classList.add('show');
    if (!env.rm) {
      phone.classList.remove('shake'); void phone.offsetWidth; phone.classList.add('shake');
      const s = SP_SOFT();
      $('#fail .fcard').animate([{ transform: 'translateY(-30px) scale(.9)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: s.d, easing: s.e });
      $('#fBubble').animate([{ transform: 'scale(.6)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 300, delay: 450, easing: 'cubic-bezier(.2,1.4,.4,1)', fill: 'backwards' });
    }
  }, env.rm ? 0 : 420);
}
/** Back to the last checkpoint of the day (every CHECKPOINT within the day), or the day's start. */
export function retry(): void {
  if (checkpointFor(S.log.done.length) === 0) {
    S.replied = S.log.startReplied;
    startDay(S.day, S.dayStart, true, { initial: S.log.initial });
    return;
  }
  const r = restoreAtCheckpoint(S.log);
  resetDay();
  S.cleared = r.cleared; S.replied = r.replied; S.queue = arrangeDay(r.queue, S.day); S.hold = []; S.log = r.log;
  clearCards(); setOpen(true); hud();
}

/* ---------- day flow ---------- */
function resetDay(): void {
  S.pend = 0; S.failed = null; S.ending = false; S.select = false; S.sel.clear(); S.cdUntil = 0;
  S.tut = 0; S.tutReady = false; S.warnUntil = 0; stopNudge();
  S.freezeUntil = 0; B.classList.remove('is-frozen');
  resetCounterPop();
  ['#fail', '#night', '#notice', '#end', '#share'].forEach(s => $(s).classList.remove('show'));
  $('#bigcap').classList.remove('show');
  B.classList.remove('is-select', 'is-ending');
}
export interface StartOpts { tut?: boolean; noTut?: boolean; initial?: Notif[] }
export function startDay(day: number, cleared: number, open: boolean, opt: StartOpts = {}): void {
  S.day = day; S.cleared = cleared; S.dayStart = cleared;
  resetDay();
  bestAtStart = rec.bestCleared;
  let initial: Notif[];
  if (day === 1 && (opt.tut || (!rec.tut && !opt.noTut))) {
    const t = tutorialDay(S.long);
    S.tut = 1; S.queue = t.first; S.tutThree = t.three; S.tutRest = t.rest; S.hold = [...t.three, ...t.rest];
    initial = [...t.first, ...t.three, ...t.rest];
  } else { initial = (opt.initial ?? gen(day, S.long)).slice(); S.queue = arrangeDay(initial, day); S.hold = []; }
  S.log = { day, startCleared: cleared, startReplied: S.replied, initial, done: [] };
  clearCards();
  setOpen(!!open); recBump(day); hud();
}
function dayClear(): void {
  S.ending = true; B.classList.add('is-ending'); hud();
  setTimeout(night, env.rm ? 300 : 1400);
}
const isLastDay = (day: number): boolean => day === END_DAY;
export function night(): void {
  const nt = $('#night'); nt.classList.remove('alarm'); nt.classList.add('show');
  $('#ntime').textContent = '23:58';
  $('#nsub').innerHTML = `おつかれさまでした<br>Day ${S.day} ・ ${fmt(dayCount(S.day))} 件を消化`;
  if (!env.rm) nt.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 700 });
  setTimeout(() => { if (S.open) setOpen(false); }, env.rm ? 0 : 720); // swap the screen underneath while it's black
  if (isLastDay(S.day)) { rec.allClear = 1; recSave(); setTimeout(showEnd, 1600); return; }
  setTimeout(() => {
    let m = 0;
    const tick = () => { m++; $('#ntime').textContent = ['00:00', '02:00', '04:00', '06:00', '07:00'][Math.min(m, 4)]; if (m < 4) setTimeout(tick, env.rm ? 0 : 160); else alarm(); };
    tick();
  }, 1000);
}
export function alarm(): void {
  const nt = $('#night'); nt.classList.add('alarm'); $('#ntime').textContent = '07:00'; $('#nsub').textContent = dateLabel(S.day + 1);
  $('#alarmShareT').textContent = `Day ${S.day} の記録をシェア`;
  recBump(S.day + 1); recSave();
  nt.classList.add('show');
}
function ratioText(nd: number): string {
  const r = dayCount(nd) / dayCount(nd - 1);
  return `昨日の ${Number.isInteger(r) ? r : r.toFixed(1)} 倍です。`;
}
// unlocks reached at the end of yesterday: shown this morning, after the greeting (and the 総務部 notice)
let morningQ: Unlock[] = [];
function flushMorning(): void { const q = morningQ; morningQ = []; q.forEach(showUnlock); }
function stopAlarm(): void {
  const nd = S.day + 1;
  const a = $('#night').animate([{ opacity: 1 }, { opacity: 0 }], { duration: env.rm ? 60 : 450 });
  startDay(nd, S.cleared, false); $('#night').classList.add('show');
  a.onfinish = () => $('#night').classList.remove('show', 'alarm');
  const N = dayCount(nd), bd = $('#badge'), t0 = performance.now();
  const step = (t: number) => {
    const k = Math.min(1, (t - t0) / 900), e = 1 - Math.pow(1 - k, 3);
    bd.textContent = String(Math.round(N * e)); $('#left').textContent = String(Math.round(N * e));
    if (k < 1 && !env.rm) requestAnimationFrame(step); else hud();
  };
  requestAnimationFrame(step);
  if (!env.rm) { const s = SP_POP(); $('#bell').animate([{ transform: 'rotate(-18deg) scale(1.15)' }, { transform: 'none' }], { duration: s.d * 1.4, easing: s.e, delay: 500 }); }
  morningQ = morningUnlocks(nd, S.cleared);
  const notice = nd === FEATURE_DAY.bulkBan;
  setTimeout(() => {
    banner({ tag: 'おはようございます', t: `通知が ${fmt(N)} 件届いています`, b: ratioText(nd) + (nd === 2 ? '' : '今日も 1 件ずつ。') });
    if (!notice) flushMorning();
  }, 700);
  if (notice) setTimeout(() => showNotice(), env.rm ? 200 : 1600);
}
export function showNotice(): void {
  $('#noticeP').textContent = `本日より、通知は 1 件ずつ目を通してから消してください。なお本日の通知は ${fmt(dayCount(FEATURE_DAY.bulkBan))} 件です。`;
  $('#notice').classList.add('show');
}
export function showEnd(): void {
  $('#night').classList.remove('show', 'alarm');
  $('#endP').innerHTML = `${END_DAY} 日間で ${fmt(S.cleared)} 件を消化、<br>そのうち ${fmt(S.replied)} 件に返信しました。<br>あなたがいなくても、受信トレイはゼロになります。`;
  $('#endP2').textContent = `でも通知は明日も来ます。明日は ${fmt(dayCount(END_DAY + 1))} 件です。`;
  $('#extra').textContent = `延長戦へ（Day ${END_DAY + 1}）`;
  const end = $('#end');
  end.classList.remove('s2'); end.classList.add('show');
  setTimeout(() => end.classList.add('s2'), env.rm ? 0 : 1800);
}
/** From the ending: the alarm rings for Day 11, and the days go on. */
function goExtra(): void {
  $('#end').classList.remove('show', 's2');
  $('#night').classList.add('show');
  alarm();
}

export function initGame(): void {
  hooks.onCard = pointer;
  cards.addEventListener('click', e => {
    const card = (e.target as Element).closest<HTMLElement>('.card');
    if (!card || card.classList.contains('out') || frozen()) return;
    if (S.select) { const id = card.dataset.id!; if (S.sel.has(id)) S.sel.delete(id); else S.sel.add(id); card.classList.toggle('sel'); hud(); return; }
    // pointer taps are handled on pointerup; only keyboard activation (detail 0) comes through here
    const b = (e.target as Element).closest<HTMLElement>('button[data-a]');
    if (!b || e.detail !== 0) return;
    complete(card.dataset.id!, b.dataset.a === 'reply' ? 'reply' : 'x');
  });
  $('#bell').onclick = () => setOpen(!S.open);
  $('#preview').onclick = () => setOpen(true);
  $('#selBtn').onclick = () => { if (!frozen()) setSelect(!S.select); };
  $('#bCancel').onclick = () => { if (!frozen()) setSelect(false); };
  $('#bAll').onclick = () => {
    if (frozen()) return;
    const vis = S.queue.slice(0, pageSize(S.cleared)), all = vis.every(n => S.sel.has(n.id));
    vis.forEach(n => (all ? S.sel.delete(n.id) : S.sel.add(n.id)));
    sync();
  };
  $('#bGo').onclick = bulkGo;
  $('#autoB').onclick = autoFire;
  $('#tplB').onclick = templateFire;
  $('#retry').onclick = retry;
  $('#stopAlarm').onclick = stopAlarm;
  $('#noticeOk').onclick = () => { $('#notice').classList.remove('show'); flushMorning(); };
  $('#again').onclick = () => { S.replied = 0; startDay(1, 0, false); };
  $('#extra').onclick = goExtra;
}
