/* Game flow: removing cards, bulk / auto-read, failure + checkpoints, and the day / night cycle. */
import { AUTO, BULK_BAN_DAY, ENDLESS, FINAL_DAY, daysCount } from './balance';
import { $, SP_MOVE, SP_POP, SP_SOFT, anim, env, esc, fmt, inner } from './dom';
import { checkpointFor, dateLabel, gen, pageSize, restoreAtCheckpoint, retryLabel, tutorialDay, unlocksCrossed, type Notif } from './logic';
import { S, rec, recBump, recSave } from './state';
import { softFail, stopNudge, tutAfterClear, tutOnOpen } from './tutorial';
import {
  B, banner, cards, clearCards, curAutoLv, els, flyOut, hooks, hud, list, markCooldownStarted, measure, phone,
  resetCounterPop, sync, type FlyOpts,
} from './view';

/* ---------- core actions ---------- */
export function complete(id: string, how: string, o: FlyOpts = {}): void {
  if (S.failed || S.ending) return;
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
  if (how === 'reply') S.replied++;
  countOne(n, how === 'reply');
}
export function countOne(n: Notif, replied = false): void {
  const prevPS = pageSize(S.cleared);
  S.cleared++; S.log.done.push({ id: n.id, replied }); recBump();
  hud(); streakTick(); unlockCheck(S.cleared - 1, S.cleared);
  if (pageSize(S.cleared) !== prevPS) sync(measure(), true);
  if (S.tut) { tutAfterClear(); return; }
  if (!S.queue.length && !S.hold.length && !S.pend) dayClear();
}
let streakT = 0;
function streakTick(): void {
  const now = performance.now(); S.streak = now - S.last < 1400 ? S.streak + 1 : 1; S.last = now;
  const st = $('#streak');
  if (S.streak >= 3) {
    st.innerHTML = `<b>${S.streak}</b> 連続`; st.style.opacity = '1';
    if (!env.rm) { const s = SP_POP(); st.animate([{ transform: 'translateX(-50%) scale(1.35)' }, { transform: 'translateX(-50%) scale(1)' }], { duration: s.d, easing: s.e }); }
    clearTimeout(streakT); streakT = window.setTimeout(() => { st.style.opacity = '0'; }, 1400);
  }
}
export function unlockCheck(a: number, b: number): void {
  for (const u of unlocksCrossed(a, b, S.day)) banner({ tag: u.tag, t: u.t, b: u.b });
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
    if (S.failed || S.ending || S.select || e.button > 0 || el.classList.contains('out')) return;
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

/* fling a list of notifications one after another (bulk + auto-read share this) */
interface FlingOpts { dur?: number; gap?: number; lead?: number; how?: string }
function flingMany(take: Notif[], { dur = 380, gap = 55, lead = 0, how = 'bulk' }: FlingOpts = {}): number {
  const bad = take.findIndex(n => n.kind === 'reply');
  if (bad >= 0) take = take.slice(0, bad + 1);
  const before = measure();
  const geo = take.map(n => { const el = els.get(n.id); return el ? [el, el.offsetTop, el.offsetWidth] as const : null; }).filter(g => g !== null);
  if (how === 'bulk') geo.forEach(([el]) => el.classList.add('bk'));
  geo.forEach(([el, top, w], i) => flyOut(el, how, { dir: 1, dur, delay: env.rm ? 0 : lead + i * gap, top, w }));
  S.queue = S.queue.filter(n => !take.includes(n));
  S.pend += take.length; S.sel.clear();
  sync(before);
  take.forEach((n, i) => setTimeout(() => {
    if (S.failed) return;
    S.pend--;
    if (i === bad) { fail(n, true); hud(); return; }
    countOne(n);
  }, env.rm ? 0 : lead + i * gap + 120));
  return take.length;
}

/* ---------- auto-read ---------- */
function autoFire(): void {
  if (S.failed || S.ending) return;
  const lv = curAutoLv(), a = AUTO[lv];
  if (!lv || !a) return;
  const b = $('#autoB');
  if (S.cdUntil > performance.now()) { if (!env.rm) b.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'translateX(0)' }], { duration: 220 }); return; }
  const [, cnt, cd] = a;
  const vis = S.queue.filter(n => n.kind !== 'reply' && !S.sel.has(n.id)).slice(0, cnt); // whole pile, top first
  if (!vis.length) { if (!env.rm) b.animate([{ transform: 'rotate(-8deg)' }, { transform: 'rotate(8deg)' }, { transform: 'none' }], { duration: 260 }); return; }
  // mark with ○ first, then fire them off like a burst
  vis.forEach((n, i) => {
    const el = els.get(n.id);
    if (!el) return;
    el.classList.add('auto');
    if (!env.rm) el.querySelector('.mk')!.animate([{ transform: 'scale(1.6)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: 160, delay: i * 25, easing: 'cubic-bezier(.2,1.4,.4,1)', fill: 'backwards' });
  });
  flingMany(vis, { how: 'auto', dur: 340, gap: 55, lead: env.rm ? 0 : 200 });
  S.cdTotal = cd * 1000; S.cdUntil = performance.now() + S.cdTotal; markCooldownStarted();
  hud();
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
/** Back to the last checkpoint of the day (every CHECKPOINT_EVERY within the day), or the day's start. */
export function retry(): void {
  if (checkpointFor(S.log.done.length) === 0) {
    S.replied = S.log.startReplied;
    startDay(S.day, S.dayStart, true, { initial: S.log.initial });
    return;
  }
  const r = restoreAtCheckpoint(S.log);
  resetDay();
  S.cleared = r.cleared; S.replied = r.replied; S.queue = r.queue; S.hold = []; S.log = r.log;
  clearCards(); setOpen(true); hud();
}

/* ---------- day flow ---------- */
function resetDay(): void {
  S.pend = 0; S.failed = null; S.ending = false; S.select = false; S.sel.clear(); S.cdUntil = 0;
  S.tut = 0; S.tutReady = false; S.warnUntil = 0; stopNudge();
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
  } else { S.queue = (opt.initial ?? gen(day, S.long)).slice(); S.hold = []; initial = S.queue.slice(); }
  S.log = { day, startCleared: cleared, startReplied: S.replied, initial, done: [] };
  clearCards();
  setOpen(!!open); recBump(day); hud();
}
function dayClear(): void {
  S.ending = true; B.classList.add('is-ending'); hud();
  setTimeout(night, env.rm ? 300 : 1400);
}
const isLastDay = (day: number): boolean => !ENDLESS && day >= FINAL_DAY;
export function night(): void {
  const nt = $('#night'); nt.classList.remove('alarm'); nt.classList.add('show');
  $('#ntime').textContent = '23:58';
  $('#nsub').innerHTML = `おつかれさまでした<br>Day ${S.day} ・ ${fmt(daysCount(S.day))} 件を消化`;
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
  recBump(ENDLESS ? S.day + 1 : Math.min(FINAL_DAY, S.day + 1)); recSave();
  nt.classList.add('show');
}
function ratioText(nd: number): string {
  const r = daysCount(nd) / daysCount(nd - 1);
  return `昨日の ${Number.isInteger(r) ? r : r.toFixed(1)} 倍です。`;
}
function stopAlarm(): void {
  const nd = S.day + 1;
  const a = $('#night').animate([{ opacity: 1 }, { opacity: 0 }], { duration: env.rm ? 60 : 450 });
  startDay(nd, S.cleared, false); $('#night').classList.add('show');
  a.onfinish = () => $('#night').classList.remove('show', 'alarm');
  const N = daysCount(nd), bd = $('#badge'), t0 = performance.now();
  const step = (t: number) => {
    const k = Math.min(1, (t - t0) / 900), e = 1 - Math.pow(1 - k, 3);
    bd.textContent = String(Math.round(N * e)); $('#left').textContent = String(Math.round(N * e));
    if (k < 1 && !env.rm) requestAnimationFrame(step); else hud();
  };
  requestAnimationFrame(step);
  if (!env.rm) { const s = SP_POP(); $('#bell').animate([{ transform: 'rotate(-18deg) scale(1.15)' }, { transform: 'none' }], { duration: s.d * 1.4, easing: s.e, delay: 500 }); }
  setTimeout(() => banner({ tag: 'おはようございます', t: `通知が ${fmt(N)} 件届いています`, b: ratioText(nd) + (nd === 2 ? '' : '今日も 1 件ずつ。') }), 700);
  if (nd === BULK_BAN_DAY) setTimeout(() => showNotice(), env.rm ? 200 : 1600);
}
export function showNotice(): void {
  $('#noticeP').textContent = `本日より、通知は 1 件ずつ目を通してから消してください。なお本日の通知は ${fmt(daysCount(BULK_BAN_DAY))} 件です。`;
  $('#notice').classList.add('show');
}
export function showEnd(): void {
  $('#night').classList.remove('show', 'alarm');
  $('#endP').innerHTML = `${FINAL_DAY} 日間で ${fmt(S.cleared)} 件を消化、<br>そのうち ${fmt(S.replied)} 件に返信しました。<br>明日の通知は ${fmt(daysCount(FINAL_DAY + 1))} 件です。`;
  $('#end').classList.add('show');
}

export function initGame(): void {
  hooks.onCard = pointer;
  cards.addEventListener('click', e => {
    const card = (e.target as Element).closest<HTMLElement>('.card');
    if (!card || card.classList.contains('out')) return;
    if (S.select) { const id = card.dataset.id!; if (S.sel.has(id)) S.sel.delete(id); else S.sel.add(id); card.classList.toggle('sel'); hud(); return; }
    // pointer taps are handled on pointerup; only keyboard activation (detail 0) comes through here
    const b = (e.target as Element).closest<HTMLElement>('button[data-a]');
    if (!b || e.detail !== 0) return;
    complete(card.dataset.id!, b.dataset.a === 'reply' ? 'reply' : 'x');
  });
  $('#bell').onclick = () => setOpen(!S.open);
  $('#preview').onclick = () => setOpen(true);
  $('#selBtn').onclick = () => setSelect(!S.select);
  $('#bCancel').onclick = () => setSelect(false);
  $('#bAll').onclick = () => {
    const vis = S.queue.slice(0, pageSize(S.cleared)), all = vis.every(n => S.sel.has(n.id));
    vis.forEach(n => (all ? S.sel.delete(n.id) : S.sel.add(n.id)));
    sync();
  };
  $('#bGo').onclick = () => {
    if (S.failed || S.ending) return;
    const sel = S.queue.filter(n => S.sel.has(n.id));
    if (!sel.length) return;
    flingMany(sel);
    hud(); // select mode stays on: next round is 全選択 → まとめて消す
  };
  $('#autoB').onclick = autoFire;
  $('#retry').onclick = retry;
  $('#stopAlarm').onclick = stopAlarm;
  $('#noticeOk').onclick = () => {
    $('#notice').classList.remove('show');
    if (curAutoLv()) banner({ tag: '自動既読', t: '自動既読は引き続き使えます', b: '一括ではなく自動なのでセーフ、だそうです。', hold: 2400 });
  };
  $('#again').onclick = () => { S.replied = 0; startDay(1, 0, false); };
}
