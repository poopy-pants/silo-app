/** Arrows between things: where their ends sit, and the curve between them. */
import type { El, End, Head, Rect } from './model';

export interface Pt { x: number; y: number }

/** The middle of the side of `r` that faces `toward`. */
function sideFacing(r: Rect, toward: Pt): Pt {
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2, dx = toward.x - cx, dy = toward.y - cy;
  // compare against the box's own shape, so a wide thing prefers its long sides
  if (Math.abs(dx) * r.h > Math.abs(dy) * r.w) return { x: dx > 0 ? r.x + r.w : r.x, y: cy };
  return { x: cx, y: dy > 0 ? r.y + r.h : r.y };
}

const centre = (r: Rect): Pt => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

/** Where an arrow's two ends are now: stuck ends follow what they're stuck to. */
export function endsOf(a: El, rects: Record<string, Rect>): { s: Pt; e: Pt } {
  const from = a.from ?? { x: a.x, y: a.y }, to = a.to ?? { x: a.x, y: a.y };
  const fr = from.el ? rects[from.el] : undefined, tr = to.el ? rects[to.el] : undefined;
  const fp: Pt = fr ? centre(fr) : from, tp: Pt = tr ? centre(tr) : to;
  return { s: fr ? sideFacing(fr, tp) : fp, e: tr ? sideFacing(tr, fp) : tp };
}

/** The curve: through the point midway along, pulled `bend` to one side. */
export function curveOf(a: El, rects: Record<string, Rect>) {
  const { s, e } = endsOf(a, rects);
  const len = Math.hypot(e.x - s.x, e.y - s.y) || 1, nx = -(e.y - s.y) / len, ny = (e.x - s.x) / len, b = a.bend ?? 0;
  const mid = { x: (s.x + e.x) / 2 + nx * b, y: (s.y + e.y) / 2 + ny * b };
  const c = { x: 2 * mid.x - (s.x + e.x) / 2, y: 2 * mid.y - (s.y + e.y) / 2 };
  return { s, e, c, mid, d: `M ${s.x} ${s.y} Q ${c.x} ${c.y} ${e.x} ${e.y}`, nx, ny };
}

/** An arrowhead at `tip`, pointing away from `from`. */
export function head(tip: Pt, from: Pt, size: number) {
  const a = Math.atan2(tip.y - from.y, tip.x - from.x), w = 0.45;
  const p = (t: number) => `${tip.x - size * Math.cos(a + t)} ${tip.y - size * Math.sin(a + t)}`;
  return `M ${p(-w)} L ${tip.x} ${tip.y} L ${p(w)}`;
}

/** The box round an arrow, for the bar over it. */
export function arrowBox(a: El, rects: Record<string, Rect>): Rect {
  const { s, e, mid } = curveOf(a, rects);
  const x = Math.min(s.x, e.x, mid.x), y = Math.min(s.y, e.y, mid.y);
  return { x, y, w: Math.max(s.x, e.x, mid.x) - x, h: Math.max(s.y, e.y, mid.y) - y };
}

/** The thing a point is on, if any: the smallest, so what's in a grid wins over the grid. */
export function thingAt(p: Pt, rects: Record<string, Rect>, not: string[] = []): string | undefined {
  let best: string | undefined, area = Infinity;
  for (const [id, r] of Object.entries(rects)) {
    if (not.includes(id) || p.x < r.x || p.x > r.x + r.w || p.y < r.y || p.y > r.y + r.h) continue;
    if (r.w * r.h < area) { area = r.w * r.h; best = id; }
  }
  return best;
}

/** An end let go here: stuck to what's under it, or loose. */
export const endAt = (p: Pt, rects: Record<string, Rect>, not: string[] = []): End => {
  const el = thingAt(p, rects, not);
  return el ? { el, x: p.x, y: p.y } : { x: Math.round(p.x), y: Math.round(p.y) };
};

/** The shape at one end of an arrow, pointing away from `from`: an open arrow, a filled triangle, a dot or a bar. */
export function endShape(kind: Head, tip: Pt, from: Pt, size: number): { d: string; fill: boolean } | null {
  const a = Math.atan2(tip.y - from.y, tip.x - from.x), cos = Math.cos(a), sin = Math.sin(a);
  const at = (back: number, side: number) => `${tip.x - back * cos - side * sin} ${tip.y - back * sin + side * cos}`;
  switch (kind) {
    case 'arrow': return { d: head(tip, from, size), fill: false };
    case 'triangle': return { d: `M ${tip.x} ${tip.y} L ${at(size, size * 0.5)} L ${at(size, -size * 0.5)} Z`, fill: true };
    case 'dot': { const r = size * 0.32, c = { x: tip.x - r * cos, y: tip.y - r * sin }; return { d: `M ${c.x - r} ${c.y} a ${r} ${r} 0 1 0 ${2 * r} 0 a ${r} ${r} 0 1 0 ${-2 * r} 0`, fill: true }; }
    case 'bar': return { d: `M ${at(0, size * 0.5)} L ${at(0, -size * 0.5)}`, fill: false };
    default: return null;
  }
}
