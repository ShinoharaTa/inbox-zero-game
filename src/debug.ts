/* DBG panel. Loaded only in dev, or with #debug in the URL (see main.ts). */
import { ANGER, END_DAY, LAST_DAY, cumulativeBefore } from './balance';
import { $, env } from './dom';
import { fail, hideTimeline, playNow, retry, runSteps, setLeft, showEnd, startDay } from './game';
import { dayChange, gen, manual, needsReply } from './logic';
import { copyFail, shareOpen } from './share';
import { S, rec, recReset, recSave } from './state';
import { hud, updateGauges } from './view';

const HTML = `<button class="dbg-t" id="dbgT">DBG</button>
<div class="dbg" id="dbg">
  <div class="sep">Day（すぐ始まる）</div>
  <div class="days">${Array.from({ length: LAST_DAY }, (_, i) => `<button data-d="day${i + 1}">${i + 1}</button>`).join('')}</div>
  <button data-d="tut">チュートリアル再生</button><button data-d="morning">この Day を朝から</button>
  <div class="sep">状態</div>
  <button data-d="left10">残り10件</button><button data-d="left0">全消化（夜へ）</button><button data-d="cd0">一括の休みを0に</button>
  <button data-d="hot">怒りを上限の1手前に</button><button data-d="fail">失敗画面</button><button data-d="retry">やり直す</button>
  <button data-d="skip">タイムラインを飛ばす</button><button data-d="end">エンド</button><button data-d="trueend">真のエンド</button>
  <div class="sep">シェア / 記録</div>
  <button data-d="shF">シェア(失敗)</button><button data-d="shD">シェア(翌朝)</button><button data-d="shE">シェア(エンド)</button><button data-d="shFb">コピー失敗表示</button><button data-d="rec0">記録リセット</button>
  <div class="sep">表示</div>
  <button data-d="long">長い文言</button><button data-d="rm">動き減</button>
</div>`;

export function initDebug(): void {
  $('#phone').insertAdjacentHTML('beforeend', HTML);
  $('#dbgT').onclick = () => $('#dbg').classList.toggle('show');
  $('#dbg').onclick = e => {
    const bt = (e.target as Element).closest<HTMLElement>('button');
    const d = bt && bt.dataset.d;
    if (!bt || !d) return;
    const close = () => $('#dbg').classList.remove('show');
    if (d.startsWith('day')) { const n = +d.slice(3); hideTimeline(); if (!manual(n)) S.anger = {}; startDay(n, cumulativeBefore(n), { noTut: true }); playNow(); close(); }
    if (d === 'tut') { rec.tut = 0; recSave(); hideTimeline(); S.replied = 0; startDay(1, 0, { tut: true }); playNow(); close(); }
    if (d === 'morning') { hideTimeline(); startDay(S.day, cumulativeBefore(S.day), { noTut: true }); runSteps(dayChange(S.day - 1, env.rm).filter(s => s.k !== 'night' && s.k !== 'blackout')); close(); }
    if (d === 'left10') setLeft(10);
    if (d === 'left0') { setLeft(0); close(); }
    if (d === 'cd0') { S.bulkCdUntil = 0; S.busyUntil = 0; hud(); }
    if (d === 'hot') {
      const n = S.queue.find(needsReply), p = n ? n.t : '部長';
      if (ANGER[p]) { S.anger[p] = ANGER[p].cap - 1; updateGauges(); }
    }
    if (d === 'fail') fail(S.queue.find(needsReply) ?? gen(5).find(needsReply)!, 'ignore');
    if (d === 'retry') retry();
    if (d === 'skip') { if (S.phase === 'timeline') playNow(); close(); }
    if (d === 'end') { S.day = END_DAY; hideTimeline(); showEnd('end'); close(); }
    if (d === 'trueend') { S.day = LAST_DAY; S.cleared = cumulativeBefore(LAST_DAY + 1); hideTimeline(); showEnd('trueend'); close(); }
    if (d === 'shF') shareOpen('fail');
    if (d === 'shD') shareOpen('day');
    if (d === 'shE') shareOpen('end');
    if (d === 'shFb') { shareOpen('fail'); copyFail(); }
    if (d === 'rec0') { recReset(); hud(); }
    if (d === 'long') { S.long = !S.long; hideTimeline(); startDay(S.day, S.dayStart, { noTut: true }); playNow(); }
    if (d === 'rm') { env.rm = !env.rm; bt.textContent = env.rm ? '動き減 ON' : '動き減'; }
  };
  hud();
}
