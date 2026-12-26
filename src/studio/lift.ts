/** Picking things up: mostly their shadow says so. They hardly grow and several close up only a little, so what's seen is where they'll be; let go, they settle back down. */
import { feel } from '../motion';
import type { Rect } from './model';

export interface Lift {
  /** how much bigger */ s: number;
  /** what it grows from: the middle of it all, so every edge stays as near as it can to where it is */ at: { x: number; y: number };
  /** how far each is drawn from where it is, while they're gathered */ by: Record<string, { x: number; y: number }>;
}
export const PICK_UP = ['translate', 'scale', 'box-shadow'].map((p) => `${p} 190ms cubic-bezier(0.2, 0.8, 0.2, 1)`).join(', ');
/** Down to where they belong and only just past it: about a px, felt more than seen. */
export const PUT_DOWN = 'translate 330ms cubic-bezier(0.3, 1.45, 0.5, 1), scale 330ms cubic-bezier(0.3, 1.95, 0.5, 1), box-shadow 280ms ease-out';
export const LANDING = 350;

const GAP = 4, MOST = 60; // px on screen: what would be left between them, and the most one gap gives up
const GROW = 6, NEAR = 10; // px on screen: how much bigger in all (half of it at each side), and the furthest any of them is drawn from where it is

/** Along one way: everything moves back over the empty space before it, as far as what's in front of it lets it. */
function closeUp(rs: Rect[], x: boolean, gap: number, most: number, alone: boolean): number[] {
  const a = (r: Rect) => (x ? r.x : r.y), len = (r: Rect) => (x ? r.w : r.h), b = (r: Rect) => (x ? r.y : r.x), wide = (r: Rect) => (x ? r.h : r.w);
  const less = (g: number) => Math.min(most, Math.max(0, g - gap)), order = rs.map((_, i) => i).sort((i, j) => a(rs[i]) - a(rs[j])), out = rs.map(() => 0);
  let end = -Infinity, strips = 0;
  order.forEach((i, n) => {
    const r = rs[i];
    if (end > -Infinity) strips += less(a(r) - end);
    end = Math.max(end, a(r) + len(r));
    out[i] = strips;
    if (alone) return;
    // in its own column or row, where the gaps needn't be in line with the others'
    const before = order.slice(0, n).filter((j) => b(rs[j]) < b(r) + wide(r) && b(rs[j]) + wide(rs[j]) > b(r));
    if (before.length) out[i] = Math.min(...before.map((j) => out[j] + less(a(r) - a(rs[j]) - len(rs[j]))));
  });
  return out;
}
const meet = (p: Rect, q: Rect) => p.x < q.x + q.w - 0.5 && q.x < p.x + p.w - 0.5 && p.y < q.y + q.h - 0.5 && q.y < p.y + p.h - 0.5;

/** `held` is the one under the mouse: it stays there and the rest come to it. `k` is the zoom. */
export function liftOf(things: Record<string, Rect>, held: string | null, box: Rect, k: number): Lift | null {
  if (feel.calm) return null;
  const ids = Object.keys(things), rs = ids.map((id) => things[id]), by: Lift['by'] = {};
  if (ids.length > 1 && ids.length <= 300) {
    const go = (alone: boolean) => { const x = closeUp(rs, true, GAP / k, MOST / k, alone), y = closeUp(rs, false, GAP / k, MOST / k, alone); return rs.map((r, i) => ({ ...r, x: r.x - x[i], y: r.y - y[i] })); };
    let to = go(false);
    // never one onto another that wasn't already
    if (to.some((p, i) => to.some((q, j) => j > i && meet(p, q) && !meet(rs[i], rs[j])))) to = go(true);
    const h = Math.max(0, held ? ids.indexOf(held) : 0), sx = to[h].x - rs[h].x, sy = to[h].y - rs[h].y;
    const way = to.map((p, i) => ({ x: p.x - rs[i].x - sx, y: p.y - rs[i].y - sy })), far = Math.max(...way.map((v) => Math.hypot(v.x, v.y))) * k, f = Math.min(1, NEAR / Math.max(far, 0.01));
    ids.forEach((id, i) => { by[id] = { x: way[i].x * f, y: way[i].y * f }; });
  }
  return { s: 1 + Math.min(0.02, GROW / Math.max(1, Math.max(box.w, box.h) * k)), at: { x: box.x + box.w / 2, y: box.y + box.h / 2 }, by };
}
