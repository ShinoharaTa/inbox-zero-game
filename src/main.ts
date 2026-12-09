import './style.css';
import { ANGER, LAST_DAY, cumulativeBefore } from './balance';
import { P, env } from './dom';
import { fail, initGame, playNow, runSteps, setLeft, showEnd, startDay } from './game';
import { dayChange, gen, manual, morningSteps, needsReply, unlockSteps } from './logic';
import { initShare, shareOpen, type ShareCtx } from './share';
import { S, rec } from './state';
import { initTutorial } from './tutorial';
import { hud, sync } from './view';

initGame();
initShare();
initTutorial();
(window as unknown as { HUSH: unknown }).HUSH = { S, get rec() { return rec; } };

/*
 * Boot. Without parameters: the saved day, from its morning (6:59 -> alarm -> fill -> START).
 * For checking screens (DBG covers the same ground):
 *   ?day=1-60  ?tut=0|1  ?auto=0|1  ?cd=<bulk cooldown s>  ?anger=部長:5,母:9  ?left=<items left>  ?long=1  ?rm=1
 *   ?state=open|empty|fail|night|unlock|alarm|fill|start|end|trueend  ?share=fail|day|end|trueend
 */
S.long = P.get('long') === '1';
if (P.get('tut') === '0') rec.tut = 1;
if (P.has('auto')) S.autoOn = P.get('auto') !== '0';
const day = Math.max(1, Math.min(LAST_DAY, Math.floor(+(P.get('day') ?? '') || rec.day || 1)));
if (P.has('day') && !P.has('anger')) S.anger = {};
else if (!P.has('day') && manual(day)) S.anger = { ...rec.anger };
if (!P.has('day')) S.replied = rec.replied;
for (const kv of (P.get('anger') ?? '').split(',').filter(Boolean)) {
  const [k, v] = kv.split(':');
  if (ANGER[k]) S.anger[k] = Math.max(0, +v || 0);
}
const st = P.get('state') || '';
startDay(day, P.has('cleared') ? +P.get('cleared')! : cumulativeBefore(day), { tut: P.get('tut') === '1' && day === 1 });
if (P.has('left')) setLeft(+P.get('left')!);
const play = ['open', 'empty', 'fail'].includes(st);
if (play) playNow();
if (P.has('cd')) { S.bulkCdUntil = performance.now() + +P.get('cd')! * 1000; hud(); }
if (st === 'empty') { S.queue = []; S.pool = 0; S.hold = []; S.phase = 'end'; sync(); }
if (st === 'fail') {
  const r = S.queue.find(needsReply) ?? gen(5).find(needsReply)!;
  fail(r, P.get('cause') === 'template' ? 'template' : 'ignore');
}
const steps = morningSteps(day, env.rm);
if (st === 'start') sync(null, true);
if (st === '') runSteps(steps);
if (st === 'night') runSteps(dayChange(day, env.rm));
if (st === 'unlock') { document.getElementById('blackout')!.classList.add('show'); runSteps([...unlockSteps(day), ...steps]); }
if (st === 'alarm' || st === 'fill' || st === 'start') runSteps(steps.slice(steps.findIndex(s => s.k === st)));
if (st === 'end') showEnd('end');
if (st === 'trueend') { S.cleared = cumulativeBefore(LAST_DAY + 1); showEnd('trueend'); }
const sh = P.get('share');
if (sh === 'fail' || sh === 'day' || sh === 'end' || sh === 'trueend') shareOpen(sh as ShareCtx);
hud();

/* DBG: always in dev; in a production build only with #debug in the URL */
if (!import.meta.env.PROD || location.hash === '#debug') import('./debug').then(m => m.initDebug());
