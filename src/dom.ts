/* DOM helpers and motion (spring easing, reduced motion). */

export const $ = <T extends HTMLElement = HTMLElement>(s: string): T => {
  const el = document.querySelector<T>(s);
  if (!el) throw new Error('missing element: ' + s);
  return el;
};
export const esc = (s: unknown): string =>
  String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
/** Numbers on screen: see balance.ts fmt (K / M / B / T). */
export { fmt } from './balance';
/** outer .card = the stable hit box (never animated by FLIP); inner .cv = what you see moving */
export const inner = (el: Element): HTMLElement => el.firstElementChild as HTMLElement;

let params: URLSearchParams;
try { params = new URLSearchParams(location.search); } catch { params = new URLSearchParams(); }
export const P = params;

/** Mutable on purpose: DBG can toggle reduced motion. */
export const env = {
  rm: matchMedia('(prefers-reduced-motion: reduce)').matches || P.get('rm') === '1',
};

/* ---------- spring easing ---------- */
const LIN = CSS.supports('animation-timing-function', 'linear(0, 1)');
interface Spring { e: string; d: number }
const springCache: Record<string, Spring> = {};
function spring(k = 420, c = 28): Spring {
  const key = k + '/' + c;
  if (springCache[key]) return springCache[key];
  let x = 0, v = 0, t = 0, i = 0;
  const dt = 1 / 240, pts = [0];
  while (t < 1.6) {
    const a = -k * (x - 1) - c * v; v += a * dt; x += v * dt; t += dt;
    if (++i % 6 === 0) pts.push(+x.toFixed(4));
    if (t > 0.2 && Math.abs(x - 1) < 0.0015 && Math.abs(v) < 0.02) break;
  }
  pts.push(1);
  return (springCache[key] = { e: LIN ? `linear(${pts.join(',')})` : 'cubic-bezier(.2,1.3,.4,1)', d: Math.round(t * 1000) });
}
// stiffer + better damped than C: shorter travel time, so the next card settles fast
export const SP_MOVE = () => spring(640, 42), SP_POP = () => spring(520, 22), SP_SOFT = () => spring(260, 24), SP_BACK = () => spring(320, 16);
export function anim(el: Element, kf: Keyframe[], o: KeyframeAnimationOptions): Animation {
  if (env.rm) o = { ...o, duration: Math.min(Number(o.duration) || 200, 120), easing: 'linear' };
  return el.animate(kf, o);
}
