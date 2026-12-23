/**
 * The magnet: what's being moved lines up with what's near it, a small gap apart,
 * and when it's let go on top of something it slides off to lie beside it.
 */
import { GAP, overlap, type Rect } from './model';

export interface Guide { x1: number; y1: number; x2: number; y2: number }

/** How far to move `box` so an edge lines up with something near; and the lines that show it. */
export function snapMove(box: Rect, others: Rect[], reach: number) {
  let bx = { d: Infinity, at: 0, o: null as Rect | null }, by = { d: Infinity, at: 0, o: null as Rect | null };
  const near = 260; // only things this close the other way pull
  for (const o of others) {
    if (box.y < o.y + o.h + near && o.y < box.y + box.h + near) {
      for (const [from, to] of [
        [box.x, o.x], [box.x, o.x + o.w + GAP], [box.x + box.w, o.x + o.w], [box.x + box.w, o.x - GAP], [box.x + box.w / 2, o.x + o.w / 2],
      ]) { const d = to - from; if (Math.abs(d) < reach && Math.abs(d) < Math.abs(bx.d)) bx = { d, at: to, o }; }
    }
    if (box.x < o.x + o.w + near && o.x < box.x + box.w + near) {
      for (const [from, to] of [
        [box.y, o.y], [box.y, o.y + o.h + GAP], [box.y + box.h, o.y + o.h], [box.y + box.h, o.y - GAP], [box.y + box.h / 2, o.y + o.h / 2],
      ]) { const d = to - from; if (Math.abs(d) < reach && Math.abs(d) < Math.abs(by.d)) by = { d, at: to, o }; }
    }
  }
  const dx = bx.o ? bx.d : 0, dy = by.o ? by.d : 0;
  const guides: Guide[] = [];
  const b = { ...box, x: box.x + dx, y: box.y + dy };
  if (bx.o) {
    const x = bx.at === bx.o.x - GAP || bx.at === bx.o.x + bx.o.w + GAP ? (bx.at < b.x + 1 ? bx.at - GAP / 2 : bx.at + GAP / 2) : bx.at;
    guides.push({ x1: x, y1: Math.min(b.y, bx.o.y), x2: x, y2: Math.max(b.y + b.h, bx.o.y + bx.o.h) });
  }
  if (by.o) {
    const y = by.at === by.o.y - GAP || by.at === by.o.y + by.o.h + GAP ? (by.at < b.y + 1 ? by.at - GAP / 2 : by.at + GAP / 2) : by.at;
    guides.push({ x1: Math.min(b.x, by.o.x), y1: y, x2: Math.max(b.x + b.w, by.o.x + by.o.w), y2: y });
  }
  return { dx, dy, guides };
}

/** Let go on top of something: the shortest way off it, to lie beside it, without landing on anything else. */
export function settle(box: Rect, others: Rect[]): { dx: number; dy: number } {
  let b = { ...box };
  for (let round = 0; round < 6; round++) {
    const hit = others.find((o) => overlap(b, o));
    if (!hit) break;
    const tries = [
      { x: hit.x + hit.w + GAP, y: b.y }, { x: hit.x - GAP - b.w, y: b.y },
      { x: b.x, y: hit.y + hit.h + GAP }, { x: b.x, y: hit.y - GAP - b.h },
    ].map((p) => ({ ...b, ...p })).sort((p, q) => Math.hypot(p.x - b.x, p.y - b.y) - Math.hypot(q.x - b.x, q.y - b.y));
    b = tries.find((t) => !others.some((o) => overlap(t, o))) ?? tries[0];
  }
  return { dx: b.x - box.x, dy: b.y - box.y };
}

/**
 * A free place for something new, as near as can be to where it was put: beside or under what's already there, so that
 * things added one after another gather round each other and never pile up.
 */
export function nearestFree(box: Rect, others: Rect[]): { x: number; y: number } {
  if (!others.some((o) => overlap(box, o))) return { x: box.x, y: box.y };
  const near = others.filter((o) => Math.abs(o.x + o.w / 2 - box.x - box.w / 2) < 4000 && Math.abs(o.y + o.h / 2 - box.y - box.h / 2) < 4000);
  let best: { x: number; y: number } | null = null, least = Infinity;
  const tryAt = (x: number, y: number) => {
    const d = Math.hypot(x - box.x, y - box.y);
    if (d >= least || near.some((o) => overlap({ ...box, x, y }, o))) return;
    best = { x, y }; least = d;
  };
  for (const o of near) {
    // against one of its sides, lined up with an edge of it or where it was put
    const xs = [o.x + o.w + GAP, o.x - GAP - box.w], ys = [o.y + o.h + GAP, o.y - GAP - box.h];
    for (const x of xs) for (const y of [box.y, o.y, o.y + o.h - box.h]) tryAt(x, y);
    for (const y of ys) for (const x of [box.x, o.x, o.x + o.w - box.w]) tryAt(x, y);
  }
  return best ?? { x: box.x, y: box.y };
}
