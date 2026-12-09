/* Share sheet: X / Bluesky / LINE / copy, with a manual-copy fallback. */
import { END_DAY } from './balance';
import { $, SP_SOFT, env, fmt } from './dom';
import { S, rec, recBump, recSave } from './state';

/** The page's own address, so links follow whichever host serves the game (workers.dev now, a custom domain later). */
const SHARE_URL = location.origin + location.pathname;
export type ShareCtx = 'fail' | 'day' | 'end';
let shareStr = '';

export function shareOpen(ctx: ShareCtx): void {
  recBump(); recSave();
  const d = rec.bestDay || S.day, c = rec.bestCleared;
  const head = { fail: '既読スルーで終了', day: `Day ${S.day} をクリア`, end: '通知ゼロを達成' }[ctx];
  const text = d > END_DAY && ctx !== 'end'
    ? `通知ゼロを達成したあと、延長戦 Day ${d} まで通知を ${fmt(c)} 件消化しました。${ctx === 'fail' ? '既読スルーで終了。' : ''}#通知ゼロ`
    : ctx === 'end' || (rec.allClear && ctx !== 'fail')
    ? `${END_DAY} 日間で通知を ${fmt(c)} 件消化して、通知ゼロを達成しました。#通知ゼロ`
    : ctx === 'fail' ? `通知を ${fmt(c)} 件消化して Day ${d} まで到達しました。既読スルーで終了。#通知ゼロ`
      : `通知を ${fmt(c)} 件消化して Day ${d} まで到達しました。#通知ゼロ`;
  shareStr = text;
  $('#rcT').textContent = head; $('#rcB').textContent = text; $('#rcD').textContent = 'Day ' + d; $('#rcC').textContent = fmt(c);
  $('#rcNow').textContent = S.cleared < c ? `今回: Day ${S.day} ・ 累計 ${fmt(S.cleared)} 件` : '今回が最高記録です';
  const e = encodeURIComponent;
  $<HTMLAnchorElement>('#shX').href = `https://x.com/intent/post?text=${e(text)}&url=${e(SHARE_URL)}`;
  $<HTMLAnchorElement>('#shBs').href = `https://bsky.app/intent/compose?text=${e(text + ' ' + SHARE_URL)}`;
  $<HTMLAnchorElement>('#shL').href = `https://social-plugins.line.me/lineit/share?url=${e(SHARE_URL)}`;
  $('#shFb').hidden = true; $('#shCopy').classList.remove('done'); $('#shCopyT').textContent = 'コピー';
  const ov = $('#share'); ov.classList.add('show');
  if (!env.rm) {
    const s = SP_SOFT();
    $('#shSheet').animate([{ transform: 'translateY(110%)' }, { transform: 'none' }], { duration: s.d, easing: s.e });
    ov.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 });
  }
}
export function copyFail(): void {
  const ta = $<HTMLTextAreaElement>('#shTa');
  ta.value = shareStr + ' ' + SHARE_URL; $('#shFb').hidden = false;
  try { ta.focus(); ta.select(); } catch { /* ignore */ }
}

export function initShare(): void {
  $('#shCopy').onclick = () => {
    const s = shareStr + ' ' + SHARE_URL;
    const ok = () => { $('#shCopy').classList.add('done'); $('#shCopyT').textContent = 'コピーしました'; };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(s).then(ok, copyFail);
      else copyFail();
    } catch { copyFail(); }
  };
  $('#shClose').onclick = () => $('#share').classList.remove('show');
  $('#share').onclick = e => { if ((e.target as Element).id === 'share') $('#share').classList.remove('show'); };
  $('#fShare').onclick = () => shareOpen('fail');
  $('#eShare').onclick = () => shareOpen('end');
  $('#alarmShare').onclick = () => shareOpen('day');
}
