/* DBG panel. Loaded only in dev, or with #debug in the URL (see main.ts). */
import { AUTO_LEVELS, END_DAY, FEATURE_DAY, UNLOCKS, cumulativeBefore } from './balance';
import { $, env } from './dom';
import { fail, night, setOpen, setSelect, showEnd, showNotice, startDay, unlockCheck } from './game';
import { gen } from './logic';
import { copyFail, shareOpen } from './share';
import { S, recBump, recReset, recSave, rec } from './state';
import { banner, clearCards, curAutoLv, hud, measure, sync } from './view';

const HTML = `<button class="dbg-t" id="dbgT">DBG</button>
<div class="dbg" id="dbg">
  <div class="sep">Day</div>
  ${Array.from({ length: 15 }, (_, i) => `<button data-d="day${i + 1}">Day${i + 1}</button>`).join('')}<button data-d="tut">チュートリアル再生</button>
  <div class="sep">状態</div>
  <button data-d="c10">累計+10</button><button data-d="c50">累計+50</button><button data-d="c100">100件処理</button><button data-d="left1">残り1件</button><button data-d="left0">全消化</button><button data-d="sel">選択モード</button>
  <button data-d="fail">失敗画面</button><button data-d="alarm">翌朝</button><button data-d="notice">一括禁止</button><button data-d="end">エンド</button>
  <div class="sep">自動既読</div>
  <button data-d="lv">段階 <span id="dbgLv">0</span> → 次</button><button data-d="cd0">クールダウン終了</button>
  <div class="sep">シェア / 記録</div>
  <button data-d="shF">シェア(失敗)</button><button data-d="shD">シェア(翌朝)</button><button data-d="shE">シェア(エンド)</button><button data-d="shFb">コピー失敗表示</button><button data-d="rec0">記録リセット</button>
  <div class="sep">表示</div>
  <button data-d="long">長い文言</button><button data-d="rm">動き減</button><button data-d="banner">解禁バナー</button>
</div>`;

export function initDebug(): void {
  $('#phone').insertAdjacentHTML('beforeend', HTML);
  $('#dbgT').onclick = () => $('#dbg').classList.toggle('show');
  $('#dbg').onclick = e => {
    const bt = (e.target as Element).closest<HTMLElement>('button');
    const d = bt && bt.dataset.d;
    if (!bt || !d) return;
    if (d.startsWith('day')) { const n = +d.slice(3); startDay(n, cumulativeBefore(n), true, { noTut: true }); }
    if (d === 'tut') { rec.tut = 0; recSave(); S.replied = 0; startDay(1, 0, false, { tut: true }); $('#dbg').classList.remove('show'); }
    if (d === 'c10' || d === 'c50') { const a = S.cleared; S.cleared += d === 'c10' ? 10 : 50; recBump(); unlockCheck(a, S.cleared); if (S.open) sync(measure(), true); else hud(); }
    if (d === 'c100') { // really process up to 100 safe notifications, so checkpoints can be tested
      const a = S.cleared, take = S.queue.filter(n => n.kind !== 'reply').slice(0, 100), ids = new Set(take.map(n => n.id));
      S.queue = S.queue.filter(n => !ids.has(n.id));
      take.forEach(n => { S.cleared++; S.log.done.push({ id: n.id, replied: false }); });
      recBump(); unlockCheck(a, S.cleared); if (S.open) sync(measure(), true); else hud();
    }
    if (d === 'left1') { S.tut = 0; S.hold = []; S.queue = S.queue.filter(n => n.kind !== 'reply').slice(0, 1); if (S.open) { clearCards(); sync(null, true); } else hud(); }
    if (d === 'left0') { S.tut = 0; S.hold = []; S.queue = []; if (!S.open) setOpen(true); sync(); }
    if (d === 'sel') { if (!S.open) setOpen(true); if (S.cleared < 15) S.cleared = 15; setSelect(true); S.queue.slice(0, 3).forEach(n => S.sel.add(n.id)); sync(); }
    if (d === 'fail') fail(S.queue.find(n => n.kind === 'reply') || gen(2).find(n => n.kind === 'reply')!, false);
    if (d === 'alarm') { S.ending = true; night(); }
    if (d === 'notice') { startDay(FEATURE_DAY.bulkBan, cumulativeBefore(FEATURE_DAY.bulkBan), false); showNotice(); }
    if (d === 'end') { S.day = END_DAY; showEnd(); }
    if (d === 'lv') { const cur = curAutoLv(); S.autoForced = (cur + 1) % (AUTO_LEVELS.length + 1); S.cdUntil = 0; if (S.autoForced && !S.open) setOpen(true); hud(); }
    if (d === 'cd0') { S.cdUntil = 0; hud(); }
    if (d === 'shF') shareOpen('fail');
    if (d === 'shD') shareOpen('day');
    if (d === 'shE') shareOpen('end');
    if (d === 'shFb') { shareOpen('fail'); copyFail(); }
    if (d === 'rec0') { recReset(); hud(); }
    if (d === 'long') { S.long = !S.long; startDay(S.day, S.dayStart, S.open, { noTut: true }); }
    if (d === 'rm') { env.rm = !env.rm; bt.textContent = env.rm ? '動き減 ON' : '動き減'; }
    if (d === 'banner') banner({ tag: UNLOCKS[2].tag, t: UNLOCKS[2].title, b: UNLOCKS[2].body });
  };
  hud();
}
