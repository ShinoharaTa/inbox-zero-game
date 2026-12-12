/* Game flow: removing cards, auto-read, the bulk, template replies, anger and failure, and the day change (docs/balance.md 4-9). */
import {
  BULK_AT, END_DAY, FX, LAST_DAY, LEFT_DIGITS, MOM, STACK, cumulativeBefore, dayParams, dayTotal, fmt, swipeOf, templateCap, unitOf,
  unlockNumText,
} from './balance';
import { FAIL_COPY, TEMPLATE_AWK, TEMPLATE_TEXT } from './content';
import { $, SP_POP, env, esc, inner } from './dom';
import {
  angerAdd, angerFull, angerOnIgnore, angerOnReply, bulkAllowed, bulkBanned, bulkTake, burstPlan, clearCapMs, countItems, dateLabel, dayChange,
  followUp, followUpAt, gen, makeCard, manual, momNudgeDue, morningSteps, needsReply, nextSwipe, nightCool, rng, tutorialDay,
  unlockSteps, wallpaper, weight, type IgnoreHow, type Notif, type Step,
} from './logic';
import { S, rec, recSave } from './state';
import { softFail, stopNudge, tutAfterClear, tutBegin } from './tutorial';
import {
  banner, bulkShow, cards, clearCards, clearFx, comboShowing, counterTarget, dropIn, els, floatText, flyOut, ghostSwipe, hideCombo,
  holdRefill, hooks, hud, itemsLeft, measure, phone, placeThumb, refillHeld, renderBulk, setClock, showCombo, swipeIv, sync,
  updateGauges, type FlyOpts,
} from './view';

const playing = (): boolean => S.phase === 'play';

/* ---------- counting ---------- */
/** Count cards as processed (`true` = the card got a reply), plus `extra` notifications with no card (the bulk's pool share). */
export function countCards(entries: readonly (readonly [Notif, boolean])[], extra = 0): void {
  let k = extra;
  for (const [n, replied] of entries) { k += weight(n); if (replied) S.replied++; }
  if (!k) return;
  const a = S.cleared;
  S.cleared += k;
  if (S.day === 1 && a < BULK_AT && S.cleared >= BULK_AT && !S.tut) {
    banner({ tag: '新機能が解禁', t: '一括既読が使えます', b: '画面下のボタンで、見えている通知をまとめて既読に。返信が要る通知が混ざっていないか、よく見て。' });
  }
  hud();
  if (S.tut) { tutAfterClear(); return; }
  if (playing() && itemsLeft() === 0) dayClear();
}
export function countOne(n: Notif, replied = false): void { countCards([[n, replied]]); }

let streakT = 0;
function streakTick(k: number): void {
  const now = performance.now(); S.streak = now - S.last < 1400 ? S.streak + k : k; S.last = now;
  if (S.streak >= 3) {
    showCombo(`${fmt(S.streak)} 連続`, 'streak');
    clearTimeout(streakT); streakT = window.setTimeout(() => hideCombo('streak'), 1400);
  }
}

/* ---------- Day 6-: the pool becomes cards one swipe at a time ---------- */
let rand = rng(1);
function refill(): void {
  if (manual(S.day) || refillHeld()) return;
  while (S.queue.length < STACK && S.pool > 0) {
    const c = makeCard(S.day, S.pool, rand(), S.seq++, S.long);
    if (!c) break;
    S.pool -= weight(c);
    S.queue.push(c);
  }
}
/**
 * +N next to a card leaving (Day 6-), and the AI's reply on its decoration cards. `hand`: cleared by hand (yellow).
 * Auto swipes at FX.floatMergeIv or faster float one +N per FX.floatMerge swipes. x scatters +-90px.
 */
let mergeK = 0, mergeN = 0;
function leaveFloat(n: Notif, r: DOMRect | null, dir = 1, hand = false): void {
  if (manual(S.day) || !r) return;
  let k = weight(n);
  if (!hand && swipeIv() <= FX.floatMergeIv) {
    mergeK += k; mergeN++;
    if (mergeN < FX.floatMerge) return;
    k = mergeK; mergeK = 0; mergeN = 0;
  }
  const cx = r.left + r.width / 2 + (dir > 0 ? 40 : -40), pr = phone.getBoundingClientRect();
  const x = Math.max(pr.left + 60, Math.min(pr.right - 60, cx + (Math.random() * 2 - 1) * 90));
  floatText('+' + fmt(k), x, r.top + r.height * (0.3 + Math.random() * 0.5), hand ? 'y' : '');
  if (n.ai && n.rep && swipeIv() >= FX.ghostIv) floatText(`${n.t}へ「${n.rep}」`, r.left + r.width / 2, r.top - 8, 'ai', FX.aiFloatMs);
}

/* ---------- anger (Day 1-5) ---------- */
function addAnger(n: Notif, d: number, cause: 'ignore' | 'template'): void {
  const p = n.t;
  if (!manual(S.day) || S.tut) return;
  const v = angerAdd(S.anger[p] ?? 0, d);
  S.anger[p] = v;
  updateGauges();
  if (angerFull(p, v) && S.phase === 'play') fail(n, cause);
}
/** Cleared without a reply: debt, anger, and a follow-up further down the stack. 母's nudges do nothing. */
function ignored(n: Notif, how: IgnoreHow): void {
  if (!manual(S.day) || S.tut || !needsReply(n) || n.nudge) return;
  const st = angerOnIgnore(n.t, how, S.debt, !!n.ask);
  S.debt += st.debt;
  if (st.insert) {
    const ask = (S.asks[n.t] ?? 0) + 1;
    S.asks[n.t] = ask;
    S.queue.splice(followUpAt(n.t, S.queue.length), 0, followUp(n, ask, 'f' + S.seq++));
  }
  addAnger(n, st.anger, 'ignore');
}
function answered(n: Notif, how: 'hand' | 'template'): void {
  if (!manual(S.day) || S.tut || !needsReply(n)) return;
  const st = angerOnReply(n.t, how, !!n.ask && !n.nudge);
  S.debt = Math.max(0, S.debt + st.debt);
  addAnger(n, st.anger, 'template');
}
/** 母 answered by hand: her 「おーい！」 cards go with it. */
function takeNudges(): Notif[] {
  const out = S.queue.filter(n => n.nudge);
  if (!out.length) return out;
  S.queue = S.queue.filter(n => !n.nudge);
  for (const n of out) { const el = els.get(n.id); if (el) { el.classList.add('replied'); flyOut(el, 'reply', { delay: env.rm ? 0 : 160 }); } }
  return out;
}
function momTick(now: number): void {
  if (!manual(S.day) || S.tut || !playing()) { S.momSeen = 0; return; }
  const onScreen = S.queue.slice(0, STACK).some(n => n.mom && needsReply(n) && !n.nudge);
  if (!onScreen) { S.momSeen = 0; return; }
  if (!S.momSeen) { S.momSeen = now; return; }
  if (!momNudgeDue(S.momSeen, now, S.queue.filter(n => n.nudge).length)) return;
  S.momSeen = now;
  const src = S.queue.find(n => n.mom)!, ask = (S.asks[MOM] ?? 0) + 1;
  S.asks[MOM] = ask;
  const f: Notif = { ...followUp(src, ask, 'n' + S.seq++), nudge: true };
  delete f.ask;
  const before = measure();
  S.queue.unshift(f);
  sync(before);
}

/* ---------- by hand: ✗, swipe, reply ---------- */
export function complete(id: string, how: 'x' | 'swipe' | 'reply', o: FlyOpts = {}): void {
  if (!playing()) return;
  const i = S.queue.findIndex(n => n.id === id);
  if (i < 0) return;
  const n = S.queue[i], el = els.get(id);
  if (!el || el.classList.contains('taken')) return;
  if (S.tut && n.kind === 'reply' && how !== 'reply') { softFail(el, how, o); return; }
  if (how === 'reply' && !manual(S.day)) return; // Day 6-: the AI replies; a tap does nothing
  const r = manual(S.day) ? null : inner(el).getBoundingClientRect();
  const before = measure();
  S.queue.splice(i, 1);
  let gone: Notif[] = [n];
  if (how === 'reply') {
    el.classList.add('replied');
    if (n.mom) gone = gone.concat(takeNudges());
    answered(n, 'hand');
    setTimeout(() => { const b = measure(); flyOut(el, 'reply'); sync(b); }, env.rm ? 0 : 220);
    sync(before);
  } else {
    flyOut(el, how, o);
    ignored(n, how);
    refill();
    sync(before);
    leaveFloat(n, r, o.dir ?? 1, true);
  }
  streakTick(1);
  if (S.phase === 'fail') return;
  countCards(gone.map(g => [g, how === 'reply' || !!g.ai] as const));
}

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
    if (!playing() || e.button > 0 || el.classList.contains('out') || el.classList.contains('taken')) return;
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
      if (el.classList.contains('taken')) { pid = null; clearPress(); return; }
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
    else { el.animate([{ transform: `translateX(${dx}px) rotate(${dx / 28}deg)` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,1.3,.4,1)' }); }
  };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
}

/* ---------- bursts (bulk, template reply) ---------- */
// Only the cards on screen fly; everything is counted within FX.burstMaxMs (see burstPlan).
type How = 'bulk' | 'reply';
interface Shot { n: Notif; how: How }
/** `t0`: when the press happened (performance.now()); the plan's times count from there. `extra`: items with no card. */
function burst(shots: Shot[], { t0 = performance.now(), extra = 0, gap }: { t0?: number; extra?: number; gap?: number } = {}): void {
  if (!shots.length && !extra) return;
  const before = measure(), log = S.log;
  let V = 0;
  while (V < shots.length && els.has(shots[V].n.id)) V++;
  const plan = burstPlan(shots.length + (extra ? 1 : 0), V, env.rm ? { lead: 0, gap: 0, countDelay: 0 } : { gap, maxMs: FX.burstMaxMs - FX.burstSlackMs });
  // read every card's geometry first, then write
  const geo = shots.slice(0, V).map(s => {
    const el = els.get(s.n.id)!;
    return [el, el.offsetTop + inner(el).getBoundingClientRect().top - el.getBoundingClientRect().top, el.offsetWidth] as const;
  });
  geo.forEach(([el, top, w], i) => {
    const how = shots[i].how;
    if (how === 'reply') { el.querySelector('.sent')!.textContent = TEMPLATE_TEXT; el.classList.add('replied'); }
    el.classList.add('taken');
    flyOut(el, how === 'bulk' ? 'blast' : 'reply', { top, w, i, dur: how === 'reply' ? 480 : undefined, delay: plan.fly[i] + (how === 'reply' && !env.rm ? 160 : 0) });
  });
  const ids = new Set(shots.map(s => s.n.id));
  S.queue = S.queue.filter(n => !ids.has(n.id));
  S.pend += countItems(shots.map(s => s.n)) + extra;
  sync(before);
  const all = shots.length;
  for (const st of plan.steps) setTimeout(() => {
    if (S.log !== log || S.phase === 'fail') return;
    // the step that covers index `all` carries the items with no card (it comes first: see burstPlan)
    const part = shots.slice(st.from, Math.min(st.to, all)), k = extra && st.from <= all && st.to > all ? extra : 0;
    S.pend -= countItems(part.map(s => s.n)) + k;
    countCards(part.map(s => [s.n, s.how === 'reply' || !!s.n.ai] as const), k);
  }, Math.max(0, st.at - (performance.now() - t0)));
}

/* ---------- template reply (Day 3-5) ---------- */
function nope(el: HTMLElement): void {
  if (!env.rm) el.animate([{ transform: 'rotate(-6deg)' }, { transform: 'rotate(6deg)' }, { transform: 'none' }], { duration: 220 });
}
function templateFire(): void {
  const t0 = performance.now();
  if (!playing() || S.tut || S.tplLeft <= 0) return;
  const targets = S.queue.filter(n => needsReply(n) && !n.nudge).slice(0, S.tplLeft);
  if (!targets.length) { nope($('#tplB')); return; }
  S.tplLeft -= targets.length;
  for (const n of targets) {
    const el = els.get(n.id), awk = TEMPLATE_AWK[n.t];
    if (el && awk) { el.querySelector('.re')!.textContent = `${n.t}: ${awk}`; el.classList.add('awk'); }
  }
  burst(targets.map(n => ({ n, how: 'reply' as const })), { t0 });
  for (const n of targets) { answered(n, 'template'); if (S.phase === 'fail') break; }
  hud();
}

/* ---------- the bulk: the special move (docs/balance.md 5) ---------- */
let tauUntil = 0, bulkQueued = false, cdSeen = 0;
function bulkFire(): void {
  const now = performance.now(), b = $('#bulkBig');
  if (!playing()) return;
  const allowed = !bulkBanned(S.day) && bulkAllowed(S.cleared, S.day, !!S.tut);
  // pressed just before the cooldown ends: remembered, and fired the moment it ends (frame())
  if (allowed && now < S.bulkCdUntil && now >= S.bulkCdUntil - FX.bulkBufferMs && now >= S.busyUntil) { bulkQueued = true; return; }
  if (!allowed || now < S.bulkCdUntil || now < S.busyUntil) {
    if (!env.rm) b.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(-3px)' }, { transform: 'none' }], { duration: 260 });
    return;
  }
  const vis = S.queue.slice(0, STACK).filter(n => { const el = els.get(n.id); return el && !el.classList.contains('taken') && !el.classList.contains('drag'); });
  if (!vis.length && S.pool <= 0) return;
  let shots = vis, extra = 0;
  if (!manual(S.day)) {
    const p = dayParams(S.day), t = bulkTake(vis.map(weight), Math.min(p.blk, itemsLeft()), S.pool);
    shots = vis.slice(0, t.cards); extra = t.fromPool;
    S.pool -= extra;
  }
  const amount = countItems(shots) + extra;
  const showMs = env.rm ? FX.bulkShowRmMs : FX.bulkShowMs;
  S.busyUntil = now + showMs; S.bulkCdUntil = S.busyUntil + dayParams(S.day).bcd * 1000;
  tauUntil = now + FX.countBulkMs;
  holdRefill(now + (env.rm ? 50 : FX.bulkGapMs));
  setTimeout(() => { refill(); sync(measure()); }, (env.rm ? 50 : FX.bulkGapMs) + 5);
  bulkShow(amount);
  showCombo('一括 +' + fmt(amount), 'blk', FX.bulkBigMs);
  burst(shots.map(n => ({ n, how: 'bulk' as const })), { t0: now, extra, gap: FX.bulkCardGap });
  if (manual(S.day)) {
    const before = measure();
    for (const n of shots) { ignored(n, 'bulk'); if (S.phase === 'fail') break; }
    sync(before);
  }
  hud();
}

/* ---------- auto-read: an invisible thumb that never stops while ON (docs/balance.md 4) ---------- */
function topFree(): HTMLElement | null {
  for (const n of S.queue.slice(0, STACK)) {
    const el = els.get(n.id);
    if (el && !el.classList.contains('taken') && !el.classList.contains('drag') && !el.classList.contains('replied')) return el;
  }
  return null;
}
function autoTake(el: HTMLElement, how: 'quick' | 'swipe', o: FlyOpts): void {
  const id = el.dataset.id!, i = S.queue.findIndex(n => n.id === id);
  if (i < 0 || !playing()) return;
  const n = S.queue[i], r = inner(el).getBoundingClientRect(), before = measure();
  S.queue.splice(i, 1);
  flyOut(el, how, o);
  refill();
  sync(before);
  S.autoGain += weight(n);
  leaveFloat(n, r);
  countOne(n, !!n.ai);
}
function autoTick(now: number): boolean {
  if (!playing() || manual(S.day) || S.tut) return false;
  const { iv } = swipeOf(dayParams(S.day).rate);
  if (!S.autoOn) { S.autoNext = now; return false; }
  let guard = 0;
  while (now >= S.autoNext && guard++ < 12) {
    const top = topFree();
    if (!top) { S.autoNext = now + iv; break; }
    if (iv >= FX.ghostIv) ghostSwipe(top, iv, (pull, v) => autoTake(top, 'swipe', { dir: 1, x: pull, v }));
    else { top.classList.add('taken'); autoTake(top, 'quick', { dur: env.rm ? 1 : Math.max(90, Math.min(200, iv * 6)) }); }
    S.autoNext = nextSwipe(now, S.autoNext, iv);
  }
  return true;
}
function setAuto(v: boolean): void {
  S.autoOn = v; rec.auto = v; recSave();
  S.autoNext = performance.now();
  hud();
}

/* ---------- the frame: auto-read, the timer, the counter, the bulk button ---------- */
let last = performance.now(), disp = 0, shown = -1, lastBump = 0, shownUnit = '';
/** The day is cleared: once the counter shows 0 (or after FX.burstMaxMs), this runs. */
let atZero: (() => void) | null = null, zeroBy = 0;
/** The counter's unit changed (B -> M -> K -> plain): the pill pops and flashes yellow. */
function unitPop(): void {
  if (env.rm) return;
  const s = SP_POP(), pill = $('#pill');
  pill.animate([{ transform: 'scale(1.25)' }, { transform: 'none' }], { duration: 220, easing: s.e });
  pill.animate([{ backgroundColor: 'rgba(255,210,63,.95)' }, { backgroundColor: 'rgba(0,0,0,.24)' }], { duration: 150, easing: 'ease-out' });
}
function frame(now: number): void {
  const dt = Math.min(100, now - last);
  last = now;
  const running = autoTick(now);
  momTick(now);
  if (playing()) $('#timer').textContent = ((now - S.t0) / 1000).toFixed(1);
  if (S.phase !== 'timeline') {
    const target = counterTarget();
    if (disp !== target) {
      const tau = now < tauUntil ? FX.countTauBulkMs : FX.countTauMs;
      disp = target + (disp - target) * Math.exp(-dt / tau);
      if (Math.abs(disp - target) < 0.5) disp = target;
    }
    if (atZero && now >= zeroBy && disp !== 0) disp = 0;
    const v = Math.round(disp);
    if (v !== shown) {
      const unit = unitOf(v, LEFT_DIGITS);
      if (v < shown && unit !== shownUnit && v > 0) unitPop();
      else if (v < shown && now - lastBump > 160 && !env.rm) { lastBump = now; const s = SP_POP(); $('#left').animate([{ transform: 'scale(1.12)' }, { transform: 'none' }], { duration: Math.min(s.d, 260), easing: s.e }); }
      shown = v; shownUnit = unit; $('#left').textContent = fmt(v, LEFT_DIGITS);
    }
    if (atZero && shown === 0) { const f = atZero; atZero = null; f(); }
  }
  // the bulk's cooldown just ended: a small bounce, and a press remembered from just before fires now
  if (S.bulkCdUntil && now >= S.bulkCdUntil && cdSeen !== S.bulkCdUntil) {
    cdSeen = S.bulkCdUntil;
    if (playing() && !env.rm) { const b = $('#bulkBig'); if (!b.hidden) b.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.06)' }, { transform: 'scale(1)' }], { duration: 180, easing: 'ease-out' }); }
    if (bulkQueued) { bulkQueued = false; bulkFire(); }
  }
  const on = running && S.autoOn;
  $('#autoToggle').classList.toggle('run', on);
  if (on && comboShowing() !== 'blk') showCombo('自動 +' + fmt(S.autoGain), 'auto');
  else if (!on) hideCombo('auto');
  placeThumb(on, swipeIv());
  renderBulk(now);
  requestAnimationFrame(frame);
}
/** Set the counter at once (no spin). */
export function setCounter(v: number): void { disp = v; shown = Math.round(v); shownUnit = unitOf(shown, LEFT_DIGITS); $('#left').textContent = fmt(shown, LEFT_DIGITS); }

/* ---------- fail ---------- */
export function fail(n: Notif, cause: 'ignore' | 'template'): void {
  S.phase = 'fail'; S.failed = n;
  const [h, said] = FAIL_COPY[n.t] ?? [n.head ?? '', n.follow ?? ''];
  setTimeout(() => {
    $('#fH').textContent = h;
    $('#fWhy').textContent = cause === 'template' ? `「${n.t}」に定型文で返して、怒らせました。` : `「${n.t}」の怒りが限界に達しました。`;
    $('#fCard').innerHTML = `<div class="ic" style="--h:${n.h}">${esc(n.g)}</div><div class="bd"><div class="meta"><span class="app">${esc(n.app)}</span><span class="tm">${n.time}</span></div><div class="ttl">${esc(n.t)}</div><div class="txt">${esc(n.b)}</div></div>`;
    $('#fBubble').textContent = said;
    $('#fDay').textContent = String(S.day); $('#fCount').textContent = fmt(S.cleared - S.dayStart); $('#fCum').textContent = fmt(S.cleared);
    $('#fail').classList.add('show');
    if (!env.rm) {
      phone.classList.remove('shake'); void phone.offsetWidth; phone.classList.add('shake');
      $('#fail .fcard').animate([{ transform: 'translateY(-30px) scale(.9)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: 'cubic-bezier(.2,.9,.3,1)' });
      $('#fBubble').animate([{ transform: 'scale(.6)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 300, delay: 450, easing: 'cubic-bezier(.2,1.4,.4,1)', fill: 'backwards' });
    }
  }, env.rm ? 0 : 420);
}
/** From the day's start: the same notifications, anger as it was in the morning. */
export function retry(): void {
  S.anger = { ...S.angerStart }; S.replied = S.log.startReplied;
  startDay(S.day, S.log.startCleared, { initial: S.log.initial, noTut: true });
  runSteps(morningSteps(S.day, env.rm).filter(s => s.k === 'fill' || s.k === 'start'));
}

/* ---------- the day ---------- */
function resetDay(): void {
  S.pend = 0; S.failed = null; S.tut = 0; S.tutReady = false; S.warnUntil = 0; stopNudge();
  S.debt = 0; S.asks = {}; S.momSeen = 0; S.autoGain = 0; S.bulkCdUntil = 0; S.busyUntil = 0; S.streak = 0;
  bulkQueued = false; atZero = null; mergeK = 0; mergeN = 0; $('#leftOk').hidden = true;
  holdRefill(0); clearFx(); hideCombo();
  ['#fail', '#end', '#share'].forEach(s => $(s).classList.remove('show'));
  $('#bigcap').classList.remove('show');
}
export interface StartOpts { tut?: boolean; noTut?: boolean; initial?: Notif[] }
/** Set the day up (cards not shown yet: the morning's fill shows them). */
export function startDay(day: number, cleared: number, opt: StartOpts = {}): void {
  day = Math.max(1, Math.min(LAST_DAY, Math.floor(day)));
  S.day = day; S.cleared = cleared; S.dayStart = cleared;
  resetDay();
  S.phase = 'timeline';
  S.angerStart = { ...S.anger };
  S.tplLeft = templateCap(day);
  S.seq = 0; S.pool = 0; rand = rng(day * 104729 + 7);
  let initial: Notif[] = [];
  if (day === 1 && (opt.tut || (!rec.tut && !opt.noTut))) {
    const t = tutorialDay(S.long);
    S.tut = 2; S.queue = t.first; S.tutThree = t.three; S.tutRest = t.rest; S.hold = [...t.three, ...t.rest];
    initial = [...t.first, ...t.three, ...t.rest];
  } else if (manual(day)) {
    initial = (opt.initial ?? gen(day, S.long)).slice(); S.queue = initial.slice(); S.hold = [];
  } else {
    S.queue = []; S.hold = []; S.pool = dayTotal(day); refill();
  }
  S.log = { day, startCleared: cleared, startReplied: S.replied, initial };
  clearCards(); setCounter(0); $('#timer').textContent = '0.0';
  hud();
}
/** URL / DBG: leave only `k` notifications (Day 1-5: the last k cards; Day 6-: k in the pool). */
export function setLeft(k: number): void {
  k = Math.max(0, Math.floor(k));
  S.tut = 0; S.hold = []; stopNudge();
  if (manual(S.day)) S.queue = S.queue.slice(Math.max(0, S.queue.length - k));
  else { S.queue = []; S.pool = k; refill(); }
  clearCards();
  if (S.phase === 'play') { sync(null, true); if (itemsLeft() === 0) dayClear(); } else hud();
}
/** Straight into play (URL / DBG): cards on screen, timer running. */
export function playNow(): void {
  hideTimeline();
  sync(null, true); setCounter(counterTarget());
  begin();
}
function begin(): void {
  S.phase = 'play'; S.t0 = performance.now(); S.autoNext = S.t0 + FX.autoFirstMs; S.last = 0;
  hud();
  if (S.tut) tutBegin();
  if (S.day === 3) banner({ tag: 'グルチャ「同期会」', t: 'ゆうた: 一括禁止くらったってマジ？ｗ', b: 'みお: 定型返信があるじゃん。がんばれ〜' });
}
function dayClear(): void {
  S.phase = 'clear';
  $('#empty').classList.remove('show');
  stopNudge();
  const t = (performance.now() - S.t0) / 1000, prev = rec.best[S.day], best = prev == null || t < prev;
  if (best) rec.best[S.day] = t;
  if (S.day === END_DAY) rec.ended = 1;
  if (S.day >= LAST_DAY) rec.trueEnd = 1;
  rec.day = Math.min(LAST_DAY, S.day + 1); rec.replied = S.replied;
  // anger carries over (-2 each night); the AI takes over on Day 6
  S.anger = manual(S.day + 1) ? nightCool(S.anger) : {};
  rec.anger = S.anger; recSave();
  $('#timer').textContent = t.toFixed(1);
  $('#clearK').textContent = `Day ${S.day}`;
  $('#clearT').innerHTML = `${t.toFixed(1)}<small>秒</small>でクリア`;
  $('#clearBest').hidden = !best;
  // the counter lands on 0, rests, the 0 pops with a check; then the caption
  const day = S.day, log = S.log;
  zeroBy = performance.now() + FX.burstMaxMs;
  atZero = () => setTimeout(() => {
    if (S.log !== log || S.phase !== 'clear') return;
    $('#leftOk').hidden = false;
    if (!env.rm) {
      $('#left').animate([{ transform: 'scale(1.6)' }, { transform: 'none' }], { duration: FX.zeroPopMs, easing: SP_POP().e });
      $('#leftOk').animate([{ transform: 'scale(0)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: FX.zeroPopMs, easing: SP_POP().e });
    }
    setTimeout(() => { if (S.log === log && S.phase === 'clear') clearCaption(day); }, env.rm ? 0 : FX.zeroPopMs);
  }, env.rm ? 0 : FX.zeroHoldMs);
}
function clearCaption(day: number): void {
  const cap = $('#clearCap'), ms = clearCapMs(day);
  cap.classList.add('show');
  if (!env.rm) cap.animate([{ opacity: 0, transform: 'scale(.92)' }, { opacity: 1, transform: 'none', offset: 0.15 }, { opacity: 1, offset: 0.85 }, { opacity: 0 }], { duration: ms });
  setTimeout(() => { cap.classList.remove('show'); runSteps(dayChange(day, env.rm)); }, ms);
}

/* ---------- the day change: night -> unlocks -> morning -> alarm -> fill -> START (docs/balance.md 8) ---------- */
let tl = 0;
const wait = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms));
const tapOn = (el: HTMLElement): Promise<void> => new Promise(r => el.addEventListener('pointerup', () => r(), { once: true }));
function setNight(cls: string): void {
  const n = $('#night');
  n.classList.remove('wp-m', 'wp-e', 'wp-n', 'alarm', 'dark');
  n.classList.add('show', cls);
}
export function hideTimeline(): void {
  tl++;
  ['#night', '#blackout', '#end'].forEach(s => $(s).classList.remove('show'));
  $('#startCap').classList.remove('show'); $('#clearCap').classList.remove('show');
}
/** Cancel whatever runs and play `steps` from the top. */
export async function runSteps(steps: Step[]): Promise<void> {
  const my = ++tl;
  S.phase = 'timeline';
  for (const st of steps) {
    if (my !== tl) return;
    await step(st, my);
  }
}
async function step(st: Step, my: number): Promise<void> {
  const night = $('#night'), black = $('#blackout');
  switch (st.k) {
    case 'night': {
      setNight('dark');
      $('#nsub').innerHTML = `おつかれさまでした<br>Day ${st.day} ・ ${fmt(dayTotal(st.day))} 件を消化`;
      setClock(st.clock!, st.ms);
      if (!env.rm) night.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300 });
      await wait(st.ms);
      return;
    }
    case 'blackout': {
      setClock(st.clock!);
      $('#unl').classList.remove('show');
      black.classList.add('show');
      await black.animate([{ opacity: 0 }, { opacity: 1 }], { duration: st.ms, easing: 'ease-in', fill: 'forwards' }).finished.catch(() => undefined);
      return;
    }
    case 'unlock': {
      if (!black.classList.contains('show')) black.classList.add('show');
      const u = st.u!, card = $('#unl'), title = $('#unlT');
      $('#unlK').textContent = u.head; title.textContent = u.title; $('#unlB').textContent = u.body; $('#unlB').hidden = !u.body;
      card.classList.add('show'); card.classList.remove('tappable');
      if (!env.rm) card.animate([{ opacity: 0, transform: 'translateY(16px) scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2,.9,.3,1)' });
      // old -> new: the new value counts up from the old one
      const num = u.num;
      if (num && !env.rm) {
        const head = `${num.pre}${unlockNumText(num, num.from)} → `, t0 = performance.now();
        const tick = (t: number): void => {
          if (my !== tl) return;
          const k = Math.min(1, (t - t0) / FX.unlockCountMs), e = 1 - Math.pow(1 - k, 3);
          title.textContent = k < 1 ? head + unlockNumText(num, num.from + (num.to - num.from) * e) + num.post : u.title;
          if (k < 1) requestAnimationFrame(tick);
        };
        tick(t0);
      }
      // a tap in the first unlockMinMs is kept, and moves on once that time is up
      let tapped = false;
      const early = (): void => { tapped = true; };
      black.addEventListener('pointerup', early);
      await wait(st.ms);
      black.removeEventListener('pointerup', early);
      if (my !== tl) return;
      card.classList.add('tappable');
      if (!tapped) await tapOn(black);
      return;
    }
    case 'ending': case 'trueend': {
      showEnd(st.k === 'ending' ? 'end' : 'trueend');
      return;
    }
    case 'morning': {
      // under the black: the new day is set up and the stack is empty
      if (S.day !== st.day) startDay(st.day, st.day === S.day + 1 ? S.cleared : cumulativeBefore(st.day));
      $('#unl').classList.remove('show');
      setNight('wp-' + wallpaper(st.day));
      $('#nsub').textContent = dateLabel(st.day);
      setClock(st.clock!);
      if (black.classList.contains('show')) {
        await black.animate([{ opacity: 1 }, { opacity: 0 }], { duration: st.ms, fill: 'forwards' }).finished.catch(() => undefined);
        black.classList.remove('show'); black.getAnimations().forEach(a => a.cancel());
      } else {
        if (!env.rm) night.animate([{ opacity: 0 }, { opacity: 1 }], { duration: st.ms });
        await wait(st.ms);
      }
      return;
    }
    case 'blink': { setClock(st.clock!, st.ms); await wait(st.ms); return; }
    case 'seven': { setClock(st.clock!); await wait(st.ms); return; }
    case 'alarm': {
      if (!night.classList.contains('show')) { setNight('wp-' + wallpaper(st.day)); setClock(st.clock!); $('#nsub').textContent = dateLabel(st.day); }
      night.classList.add('alarm');
      $('#alarmShareT').textContent = `Day ${st.day - 1} の記録をシェア`;
      $('#alarmShare').hidden = st.day <= 1;
      await new Promise<void>(r => { $('#stopAlarm').onclick = () => r(); });
      return;
    }
    case 'fill': {
      const a = night.animate([{ opacity: 1 }, { opacity: 0 }], { duration: env.rm ? 60 : 300 });
      a.onfinish = () => night.classList.remove('show', 'alarm');
      hud();
      dropIn(st.ms);
      const N = counterTarget(), t0 = performance.now();
      await new Promise<void>(r => {
        const tick = (t: number) => {
          if (my !== tl) { r(); return; }
          const k = Math.min(1, (t - t0) / st.ms), e = 1 - Math.pow(1 - k, 3);
          setCounter(N * e);
          if (k < 1) requestAnimationFrame(tick); else r();
        };
        requestAnimationFrame(tick);
      });
      return;
    }
    case 'start': {
      const c = $('#startCap');
      c.classList.add('show');
      await c.animate([{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'scale(1)', offset: 0.3 }, { opacity: 0, transform: 'scale(1.6)' }], { duration: st.ms, easing: 'cubic-bezier(.2,.8,.3,1)' }).finished.catch(() => undefined);
      c.classList.remove('show');
      if (my !== tl) return;
      begin();
      return;
    }
  }
}

/* ---------- the ending (Day 14) and the true end (Day 60) ---------- */
export function showEnd(kind: 'end' | 'trueend'): void {
  S.phase = 'end';
  const end = $('#end');
  end.classList.toggle('true', kind === 'trueend');
  if (kind === 'end') {
    $('#endH').textContent = '通知ゼロを達成しました';
    $('#endP').innerHTML = `${END_DAY} 日間で ${fmt(S.cleared)} 件を消化、<br>そのうち ${fmt(S.replied)} 件に返信しました。<br>あなたがいなくても、受信トレイはゼロになります。`;
    $('#endP2').textContent = `でも通知は明日も来ます。明日は ${fmt(dayTotal(END_DAY + 1))} 件です。`;
    $('#extra').textContent = `延長戦へ（Day ${END_DAY + 1}）`;
  } else {
    $('#endH').textContent = `通知 ${fmt(S.cleared)} 件を消化しました`;
    $('#endP').innerHTML = `${LAST_DAY} 日間、おつかれさまでした。<br>受信トレイはゼロです。`;
    $('#endP2').textContent = '';
  }
  $('#extra').hidden = kind !== 'end'; $('#again').hidden = kind !== 'trueend';
  end.classList.remove('s2'); end.classList.add('show');
  setTimeout(() => end.classList.add('s2'), env.rm ? 0 : 1800);
}
/** From the ending: Day 15's unlock on the black screen, then on. */
function goExtra(): void {
  $('#end').classList.remove('show', 's2');
  runSteps([...unlockSteps(END_DAY + 1), ...morningSteps(END_DAY + 1, env.rm)]);
}
/** From the true end: back to Day 1 (best times stay). */
function again(): void {
  $('#end').classList.remove('show', 's2');
  rec.day = 1; rec.anger = {}; rec.replied = 0; recSave();
  S.anger = {}; S.replied = 0;
  startDay(1, 0, { noTut: true });
  $('#blackout').classList.add('show');
  runSteps(morningSteps(1, env.rm));
}

export function initGame(): void {
  hooks.onCard = pointer;
  cards.addEventListener('click', e => {
    const card = (e.target as Element).closest<HTMLElement>('.card');
    if (!card || card.classList.contains('out')) return;
    // pointer taps are handled on pointerup; only keyboard activation (detail 0) comes through here
    const b = (e.target as Element).closest<HTMLElement>('button[data-a]');
    if (!b || e.detail !== 0) return;
    complete(card.dataset.id!, b.dataset.a === 'reply' ? 'reply' : 'x');
  });
  S.autoOn = rec.auto;
  $('#autoToggle').onclick = () => setAuto(!S.autoOn);
  $('#bulkBig').onclick = bulkFire;
  $('#tplB').onclick = templateFire;
  $('#retry').onclick = retry;
  $('#extra').onclick = goExtra;
  $('#again').onclick = again;
  requestAnimationFrame(frame);
}
