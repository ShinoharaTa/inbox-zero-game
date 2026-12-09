/* Day 1 tutorial: coach marks over the lock screen and the first cards, and its skip button. */
import { $, SP_BACK, SP_POP, env, inner } from './dom';
import { skipTutorialQueue } from './logic';
import { S, rec, recSave } from './state';
import { B, banner, cards, dropTutorialBanners, els, hud, measure, phone, resetCounterPop, sync, type FlyOpts } from './view';

// S.tut: 0 = off, 1 = lock screen, 2 = first card, 3 = three arrive (one needs a reply), 4 = finale
let nudgeT = 0;
export function stopNudge(): void { clearTimeout(nudgeT); nudgeT = 0; }
function nudge(): void {
  stopNudge();
  if (S.tut !== 2 || env.rm) return;
  nudgeT = window.setTimeout(() => {
    const el = cards.querySelector('.card:not(.out)');
    if (el && S.tut === 2) inner(el).animate([{ transform: 'none' }, { transform: 'translateX(-34px) rotate(-1.2deg)', offset: 0.35 }, { transform: 'translateX(8px)', offset: 0.7 }, { transform: 'none' }], { duration: 900, easing: 'ease-in-out' });
    if (S.tut === 2) nudge();
  }, nudgeT ? 3200 : 900);
}
export function tutOnOpen(): void { if (S.tut === 1 && S.open) { S.tut = 2; nudge(); } }
export function tutAfterClear(): void {
  if (S.tut === 2 && !S.queue.length) { S.tut = 3; stopNudge(); setTimeout(tutArrive3, env.rm ? 0 : 450); }
  else if (S.tut === 3) { S.tutLeft3--; if (S.tutLeft3 <= 0) { S.tut = 4; tutFinale(); } }
}
function tutArrive3(): void {
  if (S.tut !== 3) return; // skipped meanwhile
  const three = S.tutThree; S.tutLeft3 = three.length; S.tutReady = false;
  three.forEach((n, i) => banner({
    tag: n.app, g: n.g, h: n.h, t: n.t, b: n.b, hold: env.rm ? 300 : 820, tut: true, onShow: () => {
      if (S.tut !== 3 || !S.hold.includes(n)) return;
      S.hold = S.hold.filter(h => h !== n);
      S.queue.unshift(n);
      if (S.open) sync(measure()); else hud();
      if (i === three.length - 1) setTimeout(() => { S.tutReady = true; }, env.rm ? 0 : 500);
    },
  }));
}
function tutFinale(): void {
  rec.tut = 1; recSave();
  const cap = $('#bigcap'), n = S.tutRest.length;
  $('#bigSub').textContent = `残り ${n} 件、まとめて届きます`;
  setTimeout(() => {
    cap.classList.add('show');
    if (!env.rm) cap.animate([{ opacity: 0, transform: 'scale(.9)' }, { opacity: 1, transform: 'none', offset: 0.2 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], { duration: 1900, easing: 'ease-out' });
    setTimeout(() => {
      S.tut = 0; S.hold = []; S.queue = S.tutRest.concat(S.queue); resetCounterPop();
      if (S.open) sync(measure(), true); else hud();
      if (!env.rm) $('#bell').animate([{ transform: 'rotate(-18deg) scale(1.15)' }, { transform: 'none' }], { duration: 500, easing: SP_POP().e });
    }, env.rm ? 0 : 900);
    setTimeout(() => cap.classList.remove('show'), env.rm ? 600 : 1900);
  }, env.rm ? 0 : 350);
}
/** Skip: mark the tutorial done, and everything not yet arrived lands in the stack now. */
export function skipTutorial(): void {
  if (!S.tut || S.tut >= 4) return;
  rec.tut = 1; recSave();
  stopNudge(); dropTutorialBanners();
  S.queue = skipTutorialQueue(S.queue, S.hold);
  S.hold = []; S.tut = 0; S.tutReady = false; S.warnUntil = 0; resetCounterPop();
  if (S.open) sync(measure(), true); else hud();
  if (!env.rm) $('#bell').animate([{ transform: 'rotate(-18deg) scale(1.15)' }, { transform: 'none' }], { duration: 500, easing: SP_POP().e });
}
export function softFail(el: HTMLElement, how: string, o: FlyOpts): void {
  // gentle: the card comes back, the coach explains once more
  const s = SP_BACK(), x = o.x ?? 0;
  if (how === 'swipe' && !env.rm) { el.style.transform = ''; el.animate([{ transform: `translateX(${x}px) rotate(${x / 28}deg)` }, { transform: 'none' }], { duration: s.d, easing: s.e }); }
  else if (!env.rm) inner(el).animate([{ transform: 'none' }, { transform: 'translateX(46px) rotate(3deg) scale(.96)', offset: 0.3 }, { transform: 'translateX(-8px)', offset: 0.65 }, { transform: 'none' }], { duration: 620, easing: 'ease-out' });
  S.warnUntil = performance.now() + 3600;
  if (!env.rm) $('#cTip').animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(0)' }], { duration: 260 });
}

let tipText = '';
function coachTick(): void {
  requestAnimationFrame(coachTick);
  const c = $('#coach');
  let target: HTMLElement | null = null, text = '', st = '', warn = false, mode: 'lock' | 'x' | 'r' | null = null;
  if (S.tut && !S.failed && S.tut < 4) {
    if (!S.open) { target = $('#preview'); st = S.tut === 1 ? '1 / 3 ・ 通知を開く' : '続き'; text = S.tut === 1 ? '通知が届いています。<em>束</em>か、右上の<em>ベル</em>をタップして開こう' : '束をタップして戻ろう'; mode = 'lock'; }
    else if (S.tut === 2) { const el = cards.querySelector('.card:not(.out)'); if (el) { target = inner(el); mode = 'x'; st = '2 / 3 ・ 通知を消す'; text = '左右に<em>スワイプ</em>するか、右上の <em>✗</em> で消せます'; } }
    else if (S.tut === 3 && S.tutReady) {
      const m = S.queue.find(n => n.kind === 'reply'), el = m && els.get(m.id);
      if (el) {
        target = inner(el); mode = 'r'; st = '3 / 3 ・ 返信が要る通知'; warn = performance.now() < S.warnUntil;
        text = warn ? 'おっと、それは既読スルー。母には<em>「返信」</em>を押してあげて' : '返信が要る通知は<em>「返信」</em>で。✗ やスワイプで消すと<em>既読スルー</em>になります';
      } else { const e2 = cards.querySelector('.card:not(.out):not(.replied)'); if (e2) { target = inner(e2); mode = 'x'; st = '3 / 3'; text = '残りは<em>スワイプ</em>か <em>✗</em> で消そう'; } }
    }
  }
  B.classList.toggle('tut-lock', mode === 'lock');
  $('#preview').classList.toggle('pulse', mode === 'lock');
  cards.querySelectorAll('.coach-x,.coach-r').forEach(e => { if (!target || inner(e) !== target) e.classList.remove('coach-x', 'coach-r'); });
  if (target && mode !== 'lock') { const card = target.parentElement!; card.classList.toggle('coach-x', mode === 'x'); card.classList.toggle('coach-r', mode === 'r'); }
  if (!target) { c.classList.remove('show'); return; }
  c.classList.add('show');
  const pr = phone.getBoundingClientRect(), r = target.getBoundingClientRect();
  const pad = 6, top = r.top - pr.top - pad, left = r.left - pr.left - pad, w = r.width + pad * 2, h = r.height + pad * 2;
  $('#cSpot').style.cssText = `top:${top}px;left:${left}px;width:${w}px;height:${h}px`;
  const tip = $('#cTip');
  if (tipText !== text) { $('#cTx').innerHTML = text; $('#cSt').textContent = st; tipText = text; }
  tip.classList.toggle('warn', warn);
  const th = tip.offsetHeight, below = top + h + 14 + th < pr.height - 24;
  tip.classList.toggle('below', below); tip.classList.toggle('above', !below);
  tip.style.top = (below ? top + h + 14 : top - 14 - th) + 'px';
  let ax: number;
  if (mode === 'x') ax = r.right - pr.left - 23 - 16;
  else if (mode === 'r') { const rb = target.querySelector<HTMLElement>('.b-reply'); ax = rb ? rb.getBoundingClientRect().left - pr.left + rb.offsetWidth / 2 - 16 : w / 2; }
  else ax = r.left - pr.left + r.width / 2 - 16;
  tip.style.setProperty('--ax', Math.max(22, Math.min(pr.width - 32 - 22, ax)) + 'px');
}

export function initTutorial(): void {
  $('#cSkip').onclick = skipTutorial;
  requestAnimationFrame(coachTick);
}
