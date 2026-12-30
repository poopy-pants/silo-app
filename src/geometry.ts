import type { Doc, GridLayout, Item, Rect, TextNode } from './types';
import { RULES } from './rules';

export const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export const inside = (r: Rect, x: number, y: number) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
export const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
export const grow = (r: Rect, n: number): Rect => ({ x: r.x - n, y: r.y - n, w: r.w + 2 * n, h: r.h + 2 * n });

/** Shortest distance between the edges of two boxes; 0 when they touch. */
export function gapBetween(a: Rect, b: Rect) {
  const dx = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w), 0);
  const dy = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h), 0);
  return Math.hypot(dx, dy);
}

export function union(rects: Rect[]): Rect | null {
  if (!rects.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rects) {
    x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y);
    x1 = Math.max(x1, r.x + r.w); y1 = Math.max(y1, r.y + r.h);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", "Inter", system-ui, sans-serif';
let pen: CanvasRenderingContext2D | null = null;
const measured = new Map<string, { w: number; h: number }>();

export function textSize(t: Pick<TextNode, 'text' | 'size' | 'bold' | 'italic'>) {
  const key = `${t.size}|${t.bold}|${t.italic}|${t.text}`;
  const hit = measured.get(key);
  if (hit) return hit;
  pen ??= document.createElement('canvas').getContext('2d')!;
  pen.font = `${t.italic ? 'italic ' : ''}${t.bold ? 'bold ' : ''}${t.size}px ${FONT}`;
  const lines = (t.text || ' ').split('\n');
  const w = Math.max(24, ...lines.map((l) => pen!.measureText(l || ' ').width));
  const out = { w: Math.ceil(w) + 2, h: Math.ceil(lines.length * t.size * 1.25) };
  if (measured.size > 2000) measured.clear();
  measured.set(key, out);
  return out;
}
export const textRect = (t: TextNode): Rect => ({ x: t.x, y: t.y, ...textSize(t) });

export function docBounds(doc: Doc, shown?: Set<string>): Rect | null {
  return union([
    ...Object.values(doc.items).filter((p) => !shown || shown.has(p.itemId)),
    ...Object.values(doc.texts).map(textRect),
  ]);
}

export function boardSize(i: Item) {
  const a = i.w / Math.max(1, i.h);
  const w = Math.min(RULES.itemHeight * a, RULES.itemMaxWidth);
  return { w, h: w / a };
}

/** Centred rows of pictures around (cx, cy), the way the canvas first lays them out. `wide`: how wide a row may get; as it sees fit without one. */
export function centredRows(items: { id: string; w: number; h: number }[], cx = 0, cy = 0, wide = 0): Record<string, Rect> {
  const g = RULES.itemGap;
  const area = items.reduce((s, i) => s + (i.w + g) * (i.h + g), 0);
  const limit = wide || Math.max(RULES.pileWidth, Math.sqrt(area) * 1.1);
  const rows: (typeof items)[] = [];
  let row: typeof items = [], rw = 0;
  for (const i of items) {
    if (row.length && rw + i.w > limit) { rows.push(row); row = []; rw = 0; }
    row.push(i);
    rw += i.w + g;
  }
  if (row.length) rows.push(row);
  const out: Record<string, Rect> = {};
  const above: Rect[] = [];
  for (const r of rows) {
    let x = cx - (r.reduce((a, i) => a + i.w, 0) + g * (r.length - 1)) / 2;
    const placed = r.map((i) => {
      const p = { x, y: -i.h / 2, w: i.w, h: i.h };
      x += i.w + g;
      return (out[i.id] = p);
    });
    // each row moves up until it meets what's above it, so a pile of mixed sizes never comes apart
    let down = -Infinity;
    for (const p of placed) for (const q of above) if (p.x < q.x + q.w + g && q.x < p.x + p.w + g) down = Math.max(down, q.y + q.h + g - p.y);
    if (above.length) for (const p of placed) p.y += down;
    above.push(...placed);
    // only the last few rows can be met
    if (above.length > 200) above.splice(0, above.length - 200);
  }
  const box = union(above.length === items.length ? above : Object.values(out));
  if (box) for (const id in out) out[id].y += cy - box.y - box.h / 2;
  return out;
}

/** Grid view positions. `size` is the row height (rows) or column width (masonry, square). */
export function gridRects(items: Item[], width: number, size: number, layout: GridLayout): { rects: Rect[]; height: number } {
  const gap = RULES.gridGap;
  const rects: Rect[] = [];
  if (layout === 'rows') {
    let y = 0, start = 0, sum = 0;
    const flush = (end: number, last: boolean) => {
      const room = width - gap * (end - start - 1);
      // the last row keeps the normal height instead of stretching across
      const h = last ? Math.min(size, size * (room / sum)) : size * (room / sum);
      let x = 0;
      for (let n = start; n < end; n++) {
        const w = (items[n].w / items[n].h) * h;
        rects.push({ x, y, w, h });
        x += w + gap;
      }
      y += h + gap;
      start = end;
      sum = 0;
    };
    items.forEach((i, n) => {
      const w = (i.w / i.h) * size;
      // close the row when stretching what's there is nearer the target than squeezing one more in
      if (n > start) {
        const without = (width - gap * (n - start - 1)) / sum;
        const withIt = (width - gap * (n - start)) / (sum + w);
        if (withIt < 1 && without - 1 <= 1 / withIt - 1) flush(n, false);
      }
      sum += w;
    });
    if (start < items.length) flush(items.length, sum < width * 1.4);
    return { rects, height: y };
  }
  const target = size * 1.5;
  const cols = Math.max(1, Math.floor((width + gap) / (target + gap)));
  const w = (width - gap * (cols - 1)) / cols;
  const ys = new Array<number>(cols).fill(0);
  items.forEach((i, n) => {
    const c = layout === 'square' ? n % cols : ys.indexOf(Math.min(...ys));
    const h = layout === 'square' ? w : Math.min((w * i.h) / i.w, w * 3);
    rects.push({ x: c * (w + gap), y: ys[c], w, h });
    ys[c] += h + gap;
  });
  return { rects, height: Math.max(0, ...ys) };
}
