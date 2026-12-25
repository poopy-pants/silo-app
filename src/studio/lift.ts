/** Picking things up: they come off the canvas a little, several of them close up round the one that's held, and let go they drop and settle. Only how it looks: where they are doesn't change. */
import { feel } from '../motion';
import type { Rect } from './model';

export interface Lift {
  /** how much bigger */ s: number;
  /** what it grows from: where it was taken hold of */ at: { x: number; y: number };
  /** how far each is drawn from where it is, while they're gathered */ by: Record<string, { x: number; y: number }>;
}
export const PICK_UP = ['translate', 'scale', 'box-shadow'].map((p) => `${p} 190ms cubic-bezier(0.2, 0.8, 0.2, 1)`).join(', ');
/** Past where it belongs and back: that's the drop. */
export const PUT_DOWN = `translate 380ms cubic-bezier(0.34, 1.7, 0.5, 1), scale 380ms cubic-bezier(0.34, 2.3, 0.55, 1), box-shadow 260ms ease-out`;
export const LANDING = 400;

const GAP = 4, MOST = 60; // px on screen: what's left between them, and the most one gap gives up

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
export function liftOf(things: Record<string, Rect>, held: string | null, at: { x: number; y: number }, box: Rect, k: number): Lift | null {
  if (feel.calm) return null;
  const ids = Object.keys(things), rs = ids.map((id) => things[id]), by: Lift['by'] = {};
  if (ids.length > 1 && ids.length <= 300) {
    const go = (alone: boolean) => { const x = closeUp(rs, true, GAP / k, MOST / k, alone), y = closeUp(rs, false, GAP / k, MOST / k, alone); return rs.map((r, i) => ({ ...r, x: r.x - x[i], y: r.y - y[i] })); };
    let to = go(false);
    // never one onto another that wasn't already
    if (to.some((p, i) => to.some((q, j) => j > i && meet(p, q) && !meet(rs[i], rs[j])))) to = go(true);
    const h = Math.max(0, held ? ids.indexOf(held) : 0), sx = to[h].x - rs[h].x, sy = to[h].y - rs[h].y;
    ids.forEach((id, i) => { by[id] = { x: to[i].x - rs[i].x - sx, y: to[i].y - rs[i].y - sy }; });
  }
  return { s: 1 + Math.min(0.045, 16 / Math.max(1, Math.max(box.w, box.h) * k)), at, by };
}
