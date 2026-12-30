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

/** How far along the curve (0 to 1) the point nearest to `p` is. */
export function alongAt(k: { s: Pt; c: Pt; e: Pt }, p: Pt): number {
  let best = 0.5, near = Infinity;
  for (let i = 0; i <= 40; i++) {
    const t = i / 40, u = 1 - t, x = u * u * k.s.x + 2 * u * t * k.c.x + t * t * k.e.x, y = u * u * k.s.y + 2 * u * t * k.c.y + t * t * k.e.y, d = Math.hypot(x - p.x, y - p.y);
    if (d < near) { near = d; best = t; }
  }
  return best;
}
/** The line of an arrow, this much shorter at either end: a filled head covers the rest, and a thick line would stick out past its tip. */
export function lineOf({ s, c, e }: { s: Pt; c: Pt; e: Pt }, off: number, offEnd: number): string {
  const len = (Math.hypot(e.x - s.x, e.y - s.y) + Math.hypot(c.x - s.x, c.y - s.y) + Math.hypot(e.x - c.x, e.y - c.y)) / 2 || 1;
  const a = Math.min(0.45, off / len), b = 1 - Math.min(0.45, offEnd / len);
  const mix = (p: Pt, q: Pt, t: number): Pt => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t }), on = (t: number) => mix(mix(s, c, t), mix(c, e, t), t);
  const from = on(a), to = on(b), pull = mix(mix(s, c, a), mix(c, e, a), b);
  return `M ${from.x} ${from.y} Q ${pull.x} ${pull.y} ${to.x} ${to.y}`;
}
/** How much of the line a head of this size covers. */
export const covers = (kind: Head, size: number) => (kind === 'triangle' ? size * 0.7 : kind === 'dot' ? size * 0.32 : 0);
/** How thick an arrow is when nobody's said, and the most it can be. */
export const ARROW = 2, THICKEST = 16;
/** A head for a line this thick: in keeping with it, and an open one a touch longer, as it looks smaller. */
export const headFor = (thick: number, kind: Head = 'arrow') => (kind === 'arrow' ? 7 : 4.5) + thick * 3;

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
