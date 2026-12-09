/* Rendering: cards (with FLIP), the HUD, fly-out animations and the heads-up banner. */
import { END_DAY, autoLevelByLv, autoLevelFor, dayCount, type AutoLevel } from './balance';
import { TEMPLATE_TEXT } from './content';
import { $, SP_MOVE, SP_POP, SP_SOFT, anim, env, esc, fmt, inner } from './dom';
import {
  aiSortOn, bulkAllowed, bulkBanned, countItems, dateLabel, isExtra, nextUnlock, pageSize, templateOn, type Notif,
} from './logic';
import { S, rec } from './state';

export const els = new Map<string, HTMLElement>();
export const B = document.body;
export const list = $('#list'), cards = $('#cards'), phone = $('#phone');

/** Set by game.ts: wires pointer handling onto every new card. */
export const hooks = { onCard: (_el: HTMLElement): void => {} };

/* ---------- card dom ---------- */
const XSVG = '<svg viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M1.5 1.5l7 7M8.5 1.5l-7 7"/></svg>';
function cardEl(n: Notif): HTMLElement {
  const el = document.createElement('article');
  const k = n.group ? n.group.length : 0, need = n.kind === 'reply' && aiSortOn(S.day);
  el.className = 'card' + (k ? ' grp' : ''); el.dataset.id = n.id;
  const tm = k ? `<span class="cnt">×${k}</span>` : `<span class="tm">${n.time}</span>`;
  const body = k ? `ほか ${k - 1} 件` : n.b;
  el.innerHTML = `<div class="cv"><div class="chk"></div><div class="ic" style="--h:${n.h}">${esc(n.g)}</div><div class="mk"></div><div class="bd"><div class="meta">${need ? '<span class="need">要返信</span>' : ''}<span class="app">${esc(n.app)}</span>${tm}</div><div class="ttl">${esc(n.t)}</div>${body ? `<div class="txt">${esc(body)}</div>` : ''}${n.kind !== 'plain' ? '<div class="act"><button class="b-reply" data-a="reply">返信</button></div>' : ''}<div class="sent">${esc(n.rep || '了解です！')}</div><div class="re"></div></div><button class="x" data-a="x" aria-label="${k ? `この ${k} 件を消す` : 'この通知を消す'}"><i>${XSVG}</i></button></div>`;
  hooks.onCard(el);
  return el;
}
export type Tops = Map<string, number>;
export function measure(): Tops {
  const m: Tops = new Map();
  cards.querySelectorAll<HTMLElement>('.card:not(.out)').forEach(el => m.set(el.dataset.id!, inner(el).getBoundingClientRect().top));
  return m;
}
export function clearCards(): void { cards.innerHTML = ''; els.clear(); }
export function sync(before?: Tops | null, enterAll = false): void {
  const want = S.queue.slice(0, pageSize(S.cleared)), ids = new Set(want.map(n => n.id));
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
    el.classList.toggle('sel', S.sel.has(n.id));
  }
  // FLIP the survivors. Only the inner .cv moves; the outer box (hit area) is already in place.
  if (before && !env.rm) {
    for (const n of want) {
      const el = els.get(n.id)!, b = before.get(n.id);
      if (b == null) continue;
      const cv = inner(el);
      cv.getAnimations().forEach(a => a.cancel());
      const dy = b - el.getBoundingClientRect().top;
      if (Math.abs(dy) > 0.5) { const s = SP_MOVE(); cv.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: s.d, easing: s.e }); }
    }
  }
  fresh.forEach((el, i) => {
    const cv = inner(el);
    if (env.rm) { anim(cv, [{ opacity: 0 }, { opacity: 1 }], { duration: 120 }); return; }
    const s = SP_SOFT(), delay = enterAll ? Math.min(i, 12) * 45 : 60;
    cv.animate([{ transform: 'translateY(46px) scale(.92)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: s.d, easing: s.e, delay, fill: 'backwards' });
  });
  hud();
}

/* ---------- HUD ---------- */
function clockFor(p: number): string {
  const m = 8 * 60 + 30 + Math.round(p * (15 * 60 + 28));
  return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
}
let lastLeft: number | null = null;
/** Next hud() sets the counter without the pop animation. */
export function resetCounterPop(): void { lastLeft = null; }
export const curAuto = (): AutoLevel | null => (S.autoForced != null ? autoLevelByLv(S.autoForced) : autoLevelFor(S.cleared, S.day));
export const curAutoLv = (): number => curAuto()?.lv ?? 0;
const isLastDay = (day: number): boolean => day === END_DAY;
/** Notifications not yet counted (summary cards count as their members). */
export const itemsLeft = (): number => countItems(S.queue) + (S.pend || 0) + countItems(S.hold);

export function hud(): void {
  const qItems = countItems(S.queue), N = dayCount(S.day), left = qItems + (S.pend || 0) + countItems(S.hold), arrived = qItems + (S.pend || 0), p = 1 - left / N, ps = pageSize(S.cleared);
  const inTut = !!S.tut && S.tut < 4;
  const shown = inTut ? arrived : left;
  $('#left').textContent = fmt(shown); $('#total').textContent = fmt(N); $('#totWrap').hidden = inTut;
  if (lastLeft !== null && shown < lastLeft && !env.rm) {
    const s = SP_POP();
    $('#left').animate([{ transform: 'translateY(-22%) scale(1.32)' }, { transform: 'none' }], { duration: s.d, easing: s.e });
    $('#pill').animate([{ transform: 'scale(1.05)' }, { transform: 'none' }], { duration: s.d, easing: s.e });
  }
  lastLeft = shown;
  const bd = $('#badge'); bd.textContent = shown > 999 ? '999+' : String(shown); bd.toggleAttribute('data-zero', shown === 0);
  const t = S.ending ? '23:58' : clockFor(p); $('#clock').textContent = t; $('#mini').textContent = t;
  $('#date').innerHTML = esc(dateLabel(S.day)) + (isExtra(S.day) ? ' <span class="ext">延長戦</span>' : '');
  $('#dayline').textContent = left ? `Day ${S.day} ・ 通知 ${fmt(left)} 件` : `Day ${S.day} ・ すべて消化しました`;
  const cl = (x: number) => String(Math.max(0, Math.min(1, x)));
  $('#wpM').style.opacity = cl(1 - 2 * p); $('#wpE').style.opacity = cl(1 - Math.abs(2 * p - 1));
  const top = S.queue[0];
  $('#preview').hidden = !top; $('#lockEmpty').hidden = !!top; $('#hint').hidden = !top || !!S.tut;
  if (top) {
    const ic = $('#pvIc'); ic.textContent = top.g; ic.style.setProperty('--h', String(top.h));
    $('#pvApp').textContent = top.app; $('#pvTtl').textContent = top.t + (top.b ? '：' + top.b : '');
    $('#pvMore').textContent = arrived > 1 ? `ほか ${fmt(arrived - 1)} 件` : 'これで最後';
    const L = arrived > 1 ? Math.min(7, Math.floor(Math.log2(arrived))) : 0;
    let eh = '';
    for (let i = 0; i < L; i++) eh += `<div class="edge" style="width:${94 - i * 5}%;opacity:${1 - i * 0.11}"></div>`;
    $('#pvEdges').innerHTML = eh;
  }
  const bl = $('#bestLine'); bl.hidden = !rec.bestCleared || !!S.tut;
  if (rec.bestCleared) bl.textContent = `最高記録 Day ${rec.bestDay} ・ 累計 ${fmt(rec.bestCleared)} 件`;
  $('#tLab').innerHTML = `Day ${S.day} <span>・ 一度に ${ps} 枚</span>`;
  const selBtn = $('#selBtn');
  selBtn.hidden = !bulkAllowed(S.cleared, S.day, !!S.tut) || !left; selBtn.classList.toggle('on', S.select); selBtn.textContent = S.select ? '選択中' : '選択';
  $('#banChip').hidden = !bulkBanned(S.day);
  $('#thickBar').style.transform = `scaleX(${left / N})`;
  const nx = nextUnlock(S.cleared, S.day);
  $('#nextLab').textContent = `累計 ${fmt(S.cleared)} 件` + (nx ? ` ・ 次の解禁まで ${fmt(nx.at - S.cleared)}` : '');
  const rest = Math.max(0, arrived - countItems(S.queue.slice(0, ps))), pile = $('#pile');
  const layers = rest ? Math.min(8, 1 + Math.floor(Math.log2(rest + 1))) : 0;
  let h = '';
  for (let i = 0; i < layers; i++) h += `<div class="ly" style="width:${96 - i * 5}%;opacity:${1 - i * 0.09}"></div>`;
  pile.innerHTML = rest ? h + `<div class="lbl">束の残り ${fmt(rest)} 件</div>` : '';
  $('#empty').classList.toggle('show', left === 0);
  $('#emptySub').textContent = isLastDay(S.day) ? `${END_DAY} 日分、すべて消化しました` : '今日の通知をすべて消化しました。そろそろ寝ましょう';
  const ns = S.sel.size, go = $<HTMLButtonElement>('#bGo');
  go.disabled = !ns; go.textContent = ns ? `まとめて消す（${ns}）` : 'まとめて消す';
  const vis = S.queue.slice(0, ps); $('#bAll').textContent = vis.length && vis.every(n => S.sel.has(n.id)) ? '全解除' : '全選択';
  autoHud();
  tplHud(left);
}

export function tplHud(left = itemsLeft()): void {
  const a = curAuto(), on = templateOn(S.day) && !S.tut && !!a && a.templateCap > 0 && left > 0;
  B.classList.toggle('has-tpl', on);
  if (!on || !a) return;
  $('#tplN').textContent = '×' + fmt(a.templateCap);
  $('#tplB').setAttribute('aria-label', `定型返信「${TEMPLATE_TEXT}」を上から ${a.templateCap} 件に送る`);
}

let lastReady = true, cdRAF = 0;
export function markCooldownStarted(): void { lastReady = false; }
export function autoHud(): void {
  const a = curAuto(), lv = a?.lv ?? 0, b = $('#autoB');
  const left = itemsLeft();
  B.classList.toggle('has-auto', !!lv && !S.tut && (left > 0 || S.pend > 0));
  const dl = document.getElementById('dbgLv'); if (dl) dl.textContent = String(lv);
  if (!a) return;
  const cnt = fmt(a.count), cd = a.cooldownSec;
  const now = performance.now(), rem = Math.max(0, S.cdUntil - now), ready = rem <= 0;
  b.classList.toggle('cd', !ready);
  $('#autoFill').style.setProperty('--p', String(ready ? 1 : 1 - rem / S.cdTotal));
  $('#autoS').textContent = ready ? '自動既読' : '冷却中';
  $('#autoLv').textContent = ready ? `Lv.${lv} ・ 消してよい通知だけ連射` : `Lv.${lv} ・ ${cnt} 件 / ${cd} 秒`;
  $('#autoN').textContent = ready ? '×' + cnt : (rem / 1000).toFixed(1) + 's';
  b.setAttribute('aria-label', ready ? `自動既読（${cnt} 件）` : `自動既読 冷却中 あと ${Math.ceil(rem / 1000)} 秒`);
  if (ready && !lastReady && !env.rm) { const s = SP_POP(); b.animate([{ transform: 'scale(1.07)' }, { transform: 'none' }], { duration: s.d, easing: s.e }); }
  lastReady = ready;
  if (!ready && !cdRAF) cdRAF = requestAnimationFrame(() => { cdRAF = 0; autoHud(); });
}

/* ---------- fly out ---------- */
export interface FlyOpts { dir?: number; x?: number; v?: number; top?: number; w?: number; dur?: number; delay?: number }
export function flyOut(el: HTMLElement, how: string, o: FlyOpts = {}): void {
  const cv = inner(el);
  // where the inner visibly is (mid-spring). Bursts pass `top` measured beforehand, so many cards don't thrash layout.
  const top = o.top ?? el.offsetTop + cv.getBoundingClientRect().top - el.getBoundingClientRect().top, w = o.w ?? el.offsetWidth;
  el.classList.add('out'); el.style.top = top + 'px'; el.style.width = w + 'px';
  cv.getAnimations().forEach(a => a.cancel()); el.getAnimations().forEach(a => a.cancel());
  let a: Animation;
  if (env.rm) a = el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: 'forwards' });
  else if (how === 'swipe') {
    const dir = o.dir ?? 1, x0 = o.x ?? 0, dist = dir * (w + 80) - x0, v = Math.max(Math.abs(o.v || 0), 1.1);
    const dur = Math.max(140, Math.min(320, Math.abs(dist) / v));
    a = el.animate([{ transform: `translateX(${x0}px) rotate(${x0 / 28}deg)` }, { transform: `translateX(${dir * (w + 80)}px) rotate(${(dir * (w + 80)) / 28}deg)`, opacity: 0.9 }], { duration: dur, easing: 'cubic-bezier(.25,.7,.4,1)', fill: 'forwards' });
  } else if (how === 'reply') {
    a = el.animate([{ transform: 'none', offset: 0 }, { transform: 'translateY(-2px) scale(1.02)', offset: 0.45, easing: 'cubic-bezier(.5,0,.9,.4)' }, { transform: 'translateY(-70px) scale(.86)', opacity: 0 }], { duration: o.dur || 560, delay: o.delay || 0, fill: 'forwards' });
  } else { // 'x' / 'bulk' / 'auto': press in, then flung sideways
    const dir = o.dir || 1;
    a = el.animate([
      { transform: 'none', easing: 'cubic-bezier(.2,.8,.2,1)' },
      { transform: `translateX(${-dir * 8}px) scale(.93)`, offset: 0.24, easing: 'cubic-bezier(.55,0,.75,.15)' },
      { transform: `translateX(${dir * (w * 0.6)}px) rotate(${dir * 6}deg) scale(.91)`, opacity: 1, offset: 0.75 },
      { transform: `translateX(${dir * (w + 60)}px) rotate(${dir * 10}deg) scale(.9)`, opacity: 0 },
    ], { duration: o.dur || 430, delay: o.delay || 0, fill: 'forwards' });
  }
  a.onfinish = () => { el.remove(); };
  els.delete(el.dataset.id!);
}

/* ---------- heads-up banner ---------- */
// unlocks and tutorial arrivals share the queue, so they line up in order
export interface BannerItem { tag: string; t: string; b: string; g?: string; h?: number; hold?: number; onShow?: () => void; tut?: boolean }
const bq: BannerItem[] = [];
let bBusy = false;
export function banner(x: BannerItem): void { bq.push(x); if (!bBusy) nextBanner(); }
/** Drop queued tutorial arrivals (used when the tutorial is skipped). */
export function dropTutorialBanners(): void { for (let i = bq.length - 1; i >= 0; i--) if (bq[i].tut) bq.splice(i, 1); }
function nextBanner(): void {
  const x = bq.shift();
  if (!x) { bBusy = false; return; }
  bBusy = true;
  const el = $('#banner'), ic = $('#bnIc');
  el.classList.toggle('msg', !!x.g); ic.classList.toggle('un', !x.g); ic.textContent = x.g || '!'; ic.style.setProperty('--h', String(x.h || 0));
  $('#bnTag').textContent = x.tag; $('#bnTtl').textContent = x.t; $('#bnTxt').textContent = x.b;
  const s = SP_SOFT();
  anim(el, [{ transform: 'translateY(-140%)' }, { transform: 'none' }], { duration: s.d, easing: s.e, fill: 'forwards' });
  if (x.onShow) x.onShow();
  setTimeout(() => {
    const a = anim(el, [{ transform: 'none' }, { transform: 'translateY(-140%)' }], { duration: 240, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' });
    a.onfinish = () => setTimeout(nextBanner, 80);
  }, x.hold || 2800);
}
