/** Opening a picture: it flies out of its place to full screen, and every other picture on screen shoots away. */
import { RULES } from './rules';
import type { Rect } from './types';

export interface Near { key: string; id: string; box: Rect }
export interface Flight {
  /** the picture that was clicked, and the others, as they are on screen */
  key: string;
  near: Near[];
  /** where one of them belongs on screen now; null once it's gone */
  where: (key: string) => Rect | null;
  redraw: () => void;
}

/** What's in the air. The views leave these out, so nothing is seen twice. */
export const aloft = new Set<string>();
let current: Flight | null = null;

export function setAloft(f: Flight | null) {
  if (f === current) return;
  const old = current;
  current = f;
  aloft.clear();
  if (f) for (const k of [f.key, ...f.near.map((n) => n.key)]) aloft.add(k);
  old?.redraw();
  f?.redraw();
}
export function land(key: string) {
  if (aloft.delete(key)) current?.redraw();
}

/** Every other picture on screen, from the nearest to the furthest; with very many, the furthest only fade. */
export function around(key: string, box: Rect, all: Near[]): Near[] {
  const x = box.x + box.w / 2, y = box.y + box.h / 2;
  return all
    .filter((n) => n.key !== key && n.box.x < innerWidth && n.box.y < innerHeight && n.box.x + n.box.w > 0 && n.box.y + n.box.h > 0)
    .map((n) => ({ n, d: Math.hypot(n.box.x + n.box.w / 2 - x, n.box.y + n.box.h / 2 - y) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, RULES.flyMost)
    .map(({ n }) => n);
}
