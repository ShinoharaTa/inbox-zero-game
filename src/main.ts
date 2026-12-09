import './style.css';
import { BULK_BAN_DAY, ENDLESS, FINAL_DAY, UNLOCKS, daysCount } from './balance';
import { P } from './dom';
import { alarm, fail, initGame, night, setOpen, setSelect, showEnd, showNotice, startDay } from './game';
import { initShare, shareOpen, type ShareCtx } from './share';
import { S, rec } from './state';
import { initTutorial } from './tutorial';
import { banner, hud, sync } from './view';

initGame();
initShare();
initTutorial();
(window as unknown as { HUSH: unknown }).HUSH = { S, get rec() { return rec; } };

/* ---------- optional boot from URL (for checking screens; DBG covers the same ground) ---------- */
S.long = P.get('long') === '1';
const day = Math.min(ENDLESS ? Infinity : FINAL_DAY, Math.max(1, +(P.get('day') ?? '') || 1));
let before = 0;
for (let d = 1; d < day; d++) before += daysCount(d);
const cl = P.has('cleared') ? +P.get('cleared')! : before;
const st = P.get('state') || 'lock';
if (P.get('tut') === '0') rec.tut = 1;
startDay(day, cl, false, { tut: P.get('tut') === '1' && day === 1 });
if (P.has('lv')) S.autoForced = +P.get('lv')!;
if (P.has('left')) { const k = +P.get('left')!; S.tut = 0; S.hold = []; S.queue = S.queue.slice(S.queue.length - k); }
if (['open', 'empty', 'fail'].includes(st)) setOpen(true);
if (st === 'empty') { S.queue = []; S.hold = []; sync(); }
if (P.get('select') === '1' && S.cleared >= 15 && day < BULK_BAN_DAY) { setSelect(true); S.queue.slice(0, 4).forEach(n => S.sel.add(n.id)); sync(); }
if (st === 'fail') { const r = S.queue.find(n => n.kind === 'reply'); if (r) fail(r, P.get('bulk') === '1'); }
if (st === 'night') { S.ending = true; night(); }
if (st === 'alarm') { S.ending = true; document.getElementById('night')!.classList.add('show'); alarm(); }
if (st === 'notice') showNotice();
if (st === 'end') showEnd();
const sh = P.get('share');
if (sh === 'fail' || sh === 'day' || sh === 'end') shareOpen(sh as ShareCtx);
if (P.get('banner')) setTimeout(() => banner({ tag: UNLOCKS[2].tag, t: UNLOCKS[2].t, b: UNLOCKS[2].b }), 300);
hud();

/* DBG: always in dev; in a production build only with #debug in the URL */
if (!import.meta.env.PROD || location.hash === '#debug') import('./debug').then(m => m.initDebug());
