/* Rendering: cards (with FLIP), the HUD, fly-outs, the auto-read hand / thumb, floats, the bulk show and the heads-up banner. */
import { ANGER, DEBT_CAP, FX, STACK, dayParams, fmt, swipeOf, templateCap } from './balance';
import { AI_MARK } from './content';
import { $, SP_MOVE, SP_SOFT, anim, env, esc, inner } from './dom';
import {
  angerHot, bulkAllowed, bulkBanned, countItems, dateLabel, isExtra, manual, needsReply, templateOn, wallpaper, type Notif,
} from './logic';
import { S } from './state';

export const els = new Map<string, HTMLElement>();
export const B = document.body;
export const list = $('#list'), cards = $('#cards'), phone = $('#phone'), stage = $('#stage'), fx = $('#floats');

/** Set by game.ts: wires pointer handling onto every new card. */
export const hooks = { onCard: (_el: HTMLElement): void => {} };

/* ---------- card dom ---------- */
const XSVG = '<svg viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M1.5 1.5l7 7M8.5 1.5l-7 7"/></svg>';
function gaugeHTML(person: string): string {
  const a = ANGER[person];
  if (!a) return '';
  const v = Math.min(a.cap, S.anger[person] ?? 0);
  return `<span class="gauge${angerHot(person, v) ? ' hot' : ''}" data-p="${esc(person)}" aria-label="${esc(person)}の怒り ${v} / ${a.cap}">${'<i class="on"></i>'.repeat(v)}${'<i></i>'.repeat(a.cap - v)}</span>`;
}
function cardEl(n: Notif): HTMLElement {
  const el = document.createElement('article');
  const k = n.count ?? 1, need = needsReply(n) && manual(S.day);
  el.className = 'card' + (k > 1 ? ' grp' : '') + (n.ai ? ' ai' : ''); el.dataset.id = n.id;
  const tags = (k > 1 ? `<span class="cnt">${fmt(k)} 件</span>` : '') + (n.ai ? `<span class="aim">${AI_MARK}</span>` : '') + (need ? gaugeHTML(n.t) : '');
  const body = k > 1 ? `ほか <b>${fmt(k - 1)}</b> 件` : esc(n.b);
  const reply = n.kind !== 'plain' && !n.ai && manual(S.day);
  el.innerHTML = `<div class="cv"><div class="ic" style="--h:${n.h}">${esc(n.g)}</div><div class="bd"><div class="meta">${tags}<span class="app">${esc(n.app)}</span><span class="tm">${n.time}</span></div><div class="ttl">${esc(n.t)}</div>${body ? `<div class="txt">${body}</div>` : ''}${reply ? '<div class="act"><button class="b-reply" data-a="reply">返信</button></div>' : ''}<div class="sent">${esc(n.rep || '了解です！')}</div><div class="re"></div></div><button class="x" data-a="x" aria-label="${k > 1 ? `この ${fmt(k)} 件を消す` : 'この通知を消す'}"><i>${XSVG}</i></button></div>`;
  hooks.onCard(el);
  return el;
}
/** Redraw the anger gauges on the cards on screen (after anger changes). */
export function updateGauges(): void {
  cards.querySelectorAll<HTMLElement>('.gauge').forEach(g => { g.outerHTML = gaugeHTML(g.dataset.p!); });
}
export type Tops = Map<string, number>;
export function measure(): Tops {
  const m: Tops = new Map();
  cards.querySelectorAll<HTMLElement>('.card:not(.out)').forEach(el => m.set(el.dataset.id!, inner(el).getBoundingClientRect().top));
  return m;
}
export function clearCards(): void { cards.innerHTML = ''; els.clear(); }
/** The cards that should be on screen. Right after a bulk (until refillAt) only the ones already there stay. */
let refillAt = 0;
export function holdRefill(until: number): void { refillAt = until; }
export const refillHeld = (): boolean => performance.now() < refillAt;
export function visible(): Notif[] {
  const want = S.queue.slice(0, STACK);
  return refillHeld() ? want.filter(n => els.has(n.id)) : want;
}
export function sync(before?: Tops | null, enterAll = false): void {
  const want = visible(), ids = new Set(want.map(n => n.id));
  cards.querySelectorAll<HTMLElement>('.card:not(.out):not(.replied)').forEach(el => {
    if (!ids.has(el.dataset.id!)) { el.remove(); els.delete(el.dataset.id!); }
  });
  let prev: HTMLElement | null = null;
  const fresh: HTMLElement[] = [];
  for (const n of want) {
    let el = els.get(n.id);
    if (!el) { el = cardEl(n); els.set(n.id, el); fresh.push(el); }
    const at: Element | null = prev ? prev.nextElementSibling : cards.firstElementChild;
    if (at !== el) cards.insertBefore(el, at);
    prev = el;
  }
  // FLIP the survivors. Only the inner .cv moves; the outer box (hit area) is already in place.
  if (before && !env.rm) {
    for (const n of want) {
      const el = els.get(n.id)!, b = before.get(n.id);
      if (b == null || el.classList.contains('taken')) continue;
      const cv = inner(el);
      cv.getAnimations().forEach(a => a.cancel());
      const dy = b - el.getBoundingClientRect().top;
      if (Math.abs(dy) > 0.5) { const s = SP_MOVE(); cv.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: s.d, easing: s.e }); }
    }
  }
  fresh.forEach((el, i) => {
    const cv = inner(el);
    if (env.rm) { anim(cv, [{ opacity: 0 }, { opacity: 1 }], { duration: 120 }); return; }
    const s = SP_SOFT(), delay = enterAll ? Math.min(i, 12) * 45 : 0;
    cv.animate([{ transform: 'translateY(30px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: Math.min(s.d, 320), easing: 'cubic-bezier(.2,.9,.3,1)', delay, fill: 'backwards' });
  });
  hud();
}
/** The morning: cards fall from the top one by one; the last one lands at `ms`. */
export function dropIn(ms: number): void {
  clearCards(); sync();
  const all = [...cards.querySelectorAll<HTMLElement>('.card')], n = all.length, d = Math.min(360, ms / Math.max(1, n));
  all.forEach((el, i) => {
    const cv = inner(el);
    if (env.rm) { anim(cv, [{ opacity: 0 }, { opacity: 1 }], { duration: 120, delay: (i * ms) / n, fill: 'backwards' }); return; }
    cv.animate([{ transform: 'translateY(-260px)', opacity: 0 }, { transform: 'translateY(6px)', opacity: 1, offset: 0.8 }, { transform: 'none', opacity: 1 }],
      { duration: d, delay: ((i + 1) * ms) / n - d, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'backwards' });
  });
}

/* ---------- HUD ---------- */
/** Notifications not yet counted (cards + pool + flying + held back). */
export const itemsLeft = (): number => countItems(S.queue) + S.pool + S.pend + countItems(S.hold);
/** What the counter shows: in the tutorial, only what has arrived. */
export const counterTarget = (): number => (S.tut && S.tut < 4 ? countItems(S.queue) + S.pend : itemsLeft());

export function hud(): void {
  const left = itemsLeft(), day = S.day, inTut = !!S.tut;
  $('#tmrSub').textContent = `Day ${day}`;
  $('#tLab').innerHTML = esc(dateLabel(day)) + ` <span>・ Day ${day}</span>` + (isExtra(day) ? ' <span class="ext">延長戦</span>' : '');
  const wp = wallpaper(day);
  $('#wpM').style.opacity = wp === 'm' ? '1' : '0'; $('#wpE').style.opacity = wp === 'e' ? '1' : '0';
  const debt = $('#debt'); debt.hidden = !manual(day) || inTut;
  $('#debtN').textContent = String(S.debt); $('#debtCap').textContent = String(DEBT_CAP); debt.classList.toggle('hot', S.debt >= DEBT_CAP);
  const vis = S.queue.slice(0, STACK), rest = countItems(S.queue) - countItems(vis) + S.pool;
  $('#pile').textContent = rest > 0 ? `ほか ${fmt(rest)} 件` : '';
  $('#empty').classList.toggle('show', left === 0 && S.phase !== 'timeline' && S.phase !== 'clear');
  const auto = $('#autoToggle');
  auto.hidden = manual(day);
  auto.setAttribute('aria-checked', S.autoOn ? 'true' : 'false');
  $('#autoS').textContent = S.autoOn ? `${fmt(dayParams(day).rate)} 件/秒` : '止めています';
  const tpl = $('#tplB'); tpl.hidden = !templateOn(day) || inTut || S.tplLeft <= 0 || left <= 0;
  $('#tplN').textContent = '×' + S.tplLeft;
  tpl.setAttribute('aria-label', `定型返信「承知しました」を返信が要る通知に ${S.tplLeft} 件まで送る（今日 ${templateCap(day)} 件まで）`);
  $('#bulkBig').hidden = !(bulkAllowed(S.cleared, day, inTut) || (bulkBanned(day) && !inTut));
  B.classList.toggle('has-dock', !$('#bulkBig').hidden || !tpl.hidden);
  renderBulk(performance.now());
}

/** The bulk button: ready / the show / cooldown (seconds + ring). Called every frame. */
let bulkKey = '';
export function renderBulk(now: number): void {
  const b = $('#bulkBig');
  if (b.hidden) return;
  const day = S.day, p = dayParams(day);
  let cls = 'main-b', s: string, n: string, t = '一括既読', prog = 0;
  if (bulkBanned(day)) { cls += ' ban'; t = '一括禁止'; s = '同期会への誤爆につき'; n = '×'; }
  else if (now < S.busyUntil) { cls += ' cd'; s = '発動中'; n = ''; }
  else if (now < S.bulkCdUntil) {
    const rest = (S.bulkCdUntil - now) / 1000;
    cls += ' cd'; s = 'クールダウン中'; n = rest.toFixed(1) + 's'; prog = 1 - rest / Math.max(0.01, p.bcd);
  } else if (manual(day)) { cls += S.phase === 'play' ? ' ready' : ''; s = `見えている通知・休み ${p.bcd} 秒`; n = fmt(countItems(S.queue.slice(0, STACK))); }
  else { cls += S.phase === 'play' ? ' ready' : ''; s = `1 回 ${fmt(p.blk)} 件・休み ${p.bcd} 秒`; n = fmt(p.blk); }
  const key = cls + '|' + s + '|' + n + '|' + t;
  if (key !== bulkKey) {
    bulkKey = key; b.className = cls; $('#blkS').textContent = s; $('#blkN').textContent = n; $('#blkT').textContent = t;
    b.setAttribute('aria-label', cls.includes('cd') ? `一括既読 ${s}` : `${t}（${s}）`);
  }
  b.style.setProperty('--p', prog.toFixed(3));
}

/* ---------- fly out ---------- */
export interface FlyOpts { dir?: number; x?: number; v?: number; top?: number; w?: number; dur?: number; delay?: number; i?: number }
export function flyOut(el: HTMLElement, how: string, o: FlyOpts = {}): void {
  const cv = inner(el);
  // where the inner visibly is (mid-spring). Bursts pass `top` measured beforehand, so many cards don't thrash layout.
  const top = o.top ?? el.offsetTop + cv.getBoundingClientRect().top - el.getBoundingClientRect().top, w = o.w ?? el.offsetWidth;
  el.classList.add('out'); el.style.top = top + 'px'; el.style.width = w + 'px';
  cv.getAnimations().forEach(a => a.cancel()); el.getAnimations().forEach(a => a.cancel());
  let a: Animation;
  if (env.rm) a = el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, delay: how === 'reply' ? o.delay || 0 : 0, fill: 'forwards' });
  else if (how === 'swipe') {
    const dir = o.dir ?? 1, x0 = o.x ?? 0, dist = dir * (w + 80) - x0, v = Math.max(Math.abs(o.v || 0), 1.1);
    const dur = Math.max(140, Math.min(320, Math.abs(dist) / v));
    a = el.animate([{ transform: `translateX(${x0}px) rotate(${x0 / 28}deg)` }, { transform: `translateX(${dir * (w + 80)}px) rotate(${(dir * (w + 80)) / 28}deg)`, opacity: 0.9 }], { duration: dur, easing: 'cubic-bezier(.25,.7,.4,1)', fill: 'forwards' });
  } else if (how === 'quick') { // auto-read at 100 ms: no press, the card snaps sideways
    const end = w * 0.95;
    a = el.animate([{ transform: 'none', opacity: 1 }, { transform: `translateX(${end}px) rotate(${end / 28}deg) scale(.96)`, opacity: 0 }], { duration: o.dur || 200, easing: 'cubic-bezier(.3,.6,.5,1)', fill: 'forwards' });
  } else if (how === 'blast') { // the bulk: blown away in a chain
    const dir = (o.i ?? 0) % 2 ? -1 : 1, ty = -(60 + Math.random() * 160), rot = dir * (18 + Math.random() * 30);
    a = el.animate([{ transform: 'none' }, { transform: `translate(${dir * w * 0.15}px,${ty * 0.2}px) rotate(${rot * 0.2}deg) scale(1.04)`, offset: 0.25 }, { transform: `translate(${dir * (w + 120)}px,${ty}px) rotate(${rot}deg) scale(.9)`, opacity: 0.8 }],
      { duration: o.dur || FX.bulkCardMs, delay: o.delay || 0, easing: 'cubic-bezier(.5,0,.75,.4)', fill: 'forwards' });
  } else if (how === 'reply') {
    a = el.animate([{ transform: 'none', offset: 0 }, { transform: 'translateY(-2px) scale(1.02)', offset: 0.45, easing: 'cubic-bezier(.5,0,.9,.4)' }, { transform: 'translateY(-70px) scale(.86)', opacity: 0 }], { duration: o.dur || 560, delay: o.delay || 0, fill: 'forwards' });
  } else { // 'x': straight off sideways (the press itself shows on pointerdown: .card.press .cv)
    const dir = o.dir || 1;
    a = el.animate([
      { transform: 'none', opacity: 1 },
      { transform: `translateX(${dir * (w + 60)}px) rotate(${dir * 10}deg) scale(.95)`, opacity: 0 },
    ], { duration: o.dur || 260, delay: o.delay || 0, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'forwards' });
  }
  a.onfinish = () => { el.remove(); };
  els.delete(el.dataset.id!);
}

/* ---------- auto-read: the hand (slow) and the thumb (100 ms) ---------- */
/** iv >= FX.ghostIv: a visible hand presses the card, drags it, and lets go. `done(pull, v)` flings it. */
export function ghostSwipe(el: HTMLElement, iv: number, done: (pull: number, v: number) => void): void {
  el.classList.add('taken');
  if (env.rm) { done(0, 2); return; }
  const r = el.getBoundingClientRect(), pr = phone.getBoundingClientRect();
  const D = Math.max(70, Math.min(420, iv * 0.85)), press = D * 0.18, drag = D * 0.42, pull = Math.min(130, r.width * 0.36), tail = 180;
  const h = document.createElement('div');
  h.className = 'hand'; h.style.left = r.left - pr.left + r.width * 0.3 + 'px'; h.style.top = r.top - pr.top + r.height * 0.5 + 'px';
  fx.appendChild(h);
  const all = press + drag + tail;
  h.animate([{ transform: 'scale(1.5)', opacity: 0 }, { transform: 'scale(.9)', opacity: 1, offset: press / all }, { transform: `translateX(${pull}px) scale(.9)`, opacity: 1, offset: (press + drag) / all }, { transform: `translateX(${pull + 120}px) scale(1.05)`, opacity: 0 }], { duration: all, easing: 'linear' }).onfinish = () => h.remove();
  const a = inner(el).animate([{ transform: 'none' }, { transform: `translateX(${pull}px) rotate(${pull / 28}deg) scale(1.01)` }], { duration: drag, delay: press, easing: 'cubic-bezier(.4,0,.8,.6)', fill: 'forwards' });
  a.onfinish = () => { if (el.isConnected) done(pull, (pull / drag) * 1.6 + 0.6); };
}
const thumb = document.createElement('div');
thumb.className = 'thumb'; fx.appendChild(thumb);
/** The thumb's stroke loops over the top card while the swipe is fast. */
export function placeThumb(on: boolean, iv: number): void {
  const top = on && iv < FX.ghostIv ? cards.querySelector<HTMLElement>('.card:not(.out):not(.taken)') : null;
  if (!top || env.rm) { thumb.classList.remove('on'); return; }
  const r = top.getBoundingClientRect(), pr = phone.getBoundingClientRect();
  thumb.style.left = r.left - pr.left + r.width * 0.28 + 'px'; thumb.style.top = r.top - pr.top + Math.min(r.height, 110) * 0.5 + 'px';
  thumb.style.setProperty('--sd', Math.max(110, Math.min(260, iv * 6)) + 'ms');
  thumb.classList.add('on');
}
export const swipeIv = (): number => swipeOf(dayParams(S.day).rate).iv;

/* ---------- floats: +N, and the AI's reply ---------- */
let floats = 0;
export function floatText(t: string, x: number, y: number, cls = '', ms = 820): void {
  if (floats >= (env.rm ? FX.floatMaxRm : FX.floatMax)) return;
  const d = document.createElement('div'), pr = phone.getBoundingClientRect();
  d.className = 'flt' + (cls ? ' ' + cls : ''); d.textContent = t;
  d.style.left = x - pr.left + 'px'; d.style.top = y - pr.top + 'px';
  fx.appendChild(d); floats++;
  const a = d.animate([{ transform: 'translate(-50%,-50%) scale(.6)', opacity: 0 }, { transform: 'translate(-50%,-90%) scale(1.15)', opacity: 1, offset: 0.2 }, { transform: 'translate(-50%,-200%) scale(1)', opacity: 0 }], { duration: env.rm ? Math.min(ms, 400) : ms, easing: 'cubic-bezier(.2,.8,.3,1)' });
  a.onfinish = () => { d.remove(); floats--; };
}
export function clearFx(): void {
  fx.querySelectorAll('.flt,.big,.hand').forEach(e => e.remove()); floats = 0; thumb.classList.remove('on');
}

/* ---------- the bulk show: shake, flash, the big number ---------- */
export function bulkShow(amount: number): void {
  if (!env.rm) {
    stage.animate([{ transform: 'none' }, { transform: 'translate(-9px,4px)' }, { transform: 'translate(8px,-5px)' }, { transform: 'translate(-6px,-3px)' }, { transform: 'translate(5px,4px)' }, { transform: 'translate(-2px,1px)' }, { transform: 'none' }], { duration: 480, easing: 'ease-out' });
    $('#flash').animate([{ opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 0 }], { duration: 520 });
  }
  const big = document.createElement('div');
  big.className = 'big'; big.innerHTML = `<small>一括既読</small>+${fmt(amount)}`;
  fx.appendChild(big);
  big.animate([{ transform: 'translate(-50%,-50%) scale(.3)', opacity: 0 }, { transform: 'translate(-50%,-50%) scale(1.15)', opacity: 1, offset: 0.18 }, { transform: 'translate(-50%,-50%) scale(1)', opacity: 1, offset: 0.7 }, { transform: 'translate(-50%,-80%) scale(1.05)', opacity: 0 }],
    { duration: env.rm ? FX.bulkBigRmMs : FX.bulkBigMs, easing: 'cubic-bezier(.2,.8,.3,1)' }).onfinish = () => big.remove();
}

/* ---------- the small label under the counter: 一括 +N / 自動 +N / N 連続 ---------- */
let comboKind = '', comboT = 0;
export function showCombo(t: string, kind: 'blk' | 'auto' | 'streak', ms = 0): void {
  if (kind !== 'blk' && comboKind === 'blk') return;
  const c = $('#combo');
  if (c.textContent !== t) c.textContent = t;
  c.className = 'combo on' + (kind === 'blk' ? ' blk' : '');
  comboKind = kind;
  clearTimeout(comboT);
  if (ms) comboT = window.setTimeout(() => hideCombo(kind), ms);
}
export function hideCombo(kind?: string): void {
  if (kind && comboKind !== kind) return;
  $('#combo').classList.remove('on'); comboKind = '';
}
export const comboShowing = (): string => comboKind;

/* ---------- heads-up banner (under the HUD, so the counter and the timer stay in sight) ---------- */
// unlocks and tutorial arrivals share the queue, so they line up in order
export interface BannerItem { tag: string; t: string; b: string; g?: string; h?: number; hold?: number; onShow?: () => void; tut?: boolean }
const bq: BannerItem[] = [];
let bBusy = false, bT = 0, bShown = false;
const bEl = $('#banner');
const B_OFF: Keyframe = { transform: 'translateY(-18px) scale(.97)', opacity: 0 };
export function banner(x: BannerItem): void { bq.push(x); if (!bBusy) nextBanner(); }
/** Drop queued tutorial arrivals (used when the tutorial is skipped). */
export function dropTutorialBanners(): void { for (let i = bq.length - 1; i >= 0; i--) if (bq[i].tut) bq.splice(i, 1); }
function nextBanner(): void {
  const x = bq.shift();
  if (!x) { bBusy = false; return; }
  bBusy = true; bShown = true;
  const ic = $('#bnIc');
  bEl.classList.toggle('msg', !!x.g); bEl.classList.toggle('tut', !!x.tut); ic.classList.toggle('un', !x.g); ic.textContent = x.g || '!'; ic.style.setProperty('--h', String(x.h || 0));
  $('#bnTag').textContent = x.tag; $('#bnTtl').textContent = x.t; $('#bnTxt').textContent = x.b;
  bEl.classList.add('on');
  const s = SP_SOFT();
  anim(bEl, [B_OFF, { transform: 'none', opacity: 1 }], { duration: s.d, easing: s.e, fill: 'forwards' });
  if (x.onShow) x.onShow();
  bT = window.setTimeout(() => closeBanner(), x.hold || FX.bannerMs);
}
/** Close the banner now (its time is up, a tap, or an upward swipe). `dy`: how far it was dragged up. */
function closeBanner(dy = 0): void {
  if (!bShown) return;
  bShown = false; clearTimeout(bT);
  bEl.classList.remove('on');
  const from: Keyframe = dy ? { transform: `translateY(${dy}px)`, opacity: 1 } : { transform: 'none', opacity: 1 };
  const a = anim(bEl, [from, B_OFF], { duration: 200, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' });
  a.onfinish = () => setTimeout(nextBanner, 80);
}
{
  let sy = 0, pid: number | null = null, dy = 0;
  bEl.addEventListener('pointerdown', e => { if (!bShown) return; pid = e.pointerId; sy = e.clientY; dy = 0; try { bEl.setPointerCapture(pid); } catch { /* ignore */ } });
  bEl.addEventListener('pointermove', e => {
    if (e.pointerId !== pid) return;
    dy = Math.min(0, e.clientY - sy);
    bEl.getAnimations().forEach(a => a.cancel());
    bEl.style.transform = `translateY(${dy}px)`;
  });
  const up = (e: PointerEvent): void => {
    if (e.pointerId !== pid) return;
    pid = null; bEl.style.transform = '';
    closeBanner(dy); // a tap or any upward swipe closes it
  };
  bEl.addEventListener('pointerup', up); bEl.addEventListener('pointercancel', up);
}

/* ---------- the big clock (night / morning) ---------- */
export function setClock(t: string, blinkMs = 0): void {
  const [h, m] = t.split(':');
  $('#nH').textContent = h; $('#nM').textContent = m;
  const c = $('#ntime');
  c.getAnimations({ subtree: true }).forEach(a => a.cancel());
  // the colon: 0.5 s on / 0.5 s off
  if (blinkMs > 0) c.querySelector('.colon')!.animate([{ opacity: 1 }, { opacity: 1, offset: 0.5 }, { opacity: 0, offset: 0.5 }, { opacity: 0 }], { duration: 1000, iterations: Math.max(1, Math.round(blinkMs / 1000)) });
}
