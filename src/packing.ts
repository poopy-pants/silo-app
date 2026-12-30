/**
 * How a cluster on the canvas packs together, whatever shapes are in it, with the same small gap everywhere.
 * About as high as each other: neat rows (piles.ts). About as wide as each other: columns, each filled from the top.
 * Anything else: a set width, and each thing goes in the highest place it fits.
 */
import { union } from './geometry';
import { RULES } from './rules';
import type { Placed, Rect } from './types';

type Rects = Record<string, Rect>;
const G = RULES.itemGap;
const midX = (r: Rect) => r.x + r.w / 2, midY = (r: Rect) => r.y + r.h / 2;
const most = (n: number[]) => Math.max(...n), least = (n: number[]) => Math.min(...n);
const median = (n: number[]) => [...n].sort((a, b) => a - b)[n.length >> 1] ?? 0;
/** How far a cluster of this width and height is from the shape it's best in, a little wider than high. 0 is just that. */
const off = (w: number, h: number) => Math.abs(Math.log(w / h / RULES.clusterShape));

export type How = 'rows' | 'columns' | 'packed';
export function howOf(list: Placed[]): How {
  if (most(list.map((p) => p.h)) / least(list.map((p) => p.h)) <= 1.12) return 'rows';
  return most(list.map((p) => p.w)) / least(list.map((p) => p.w)) <= 1.08 ? 'columns' : 'packed';
}

/** Put down so that most of those that were there already stay just where they were. */
function near(rects: Rects, still: Placed[], anchors: Set<string>): Rects {
  const a = still.filter((p) => anchors.has(p.itemId)).sort((p, q) => q.w * q.h - p.w * p.h)[0], by = a ? [a] : still;
  const x = median(by.map((p) => p.x - rects[p.itemId].x)), y = median(by.map((p) => p.y - rects[p.itemId].y));
  return Object.fromEntries(Object.entries(rects).map(([id, r]) => [id, { ...r, x: r.x + x, y: r.y + y }]));
}

// ---------------------------------------------------------------- columns

type Cols = Placed[][];
const tall = (c: Placed[]) => c.reduce((n, p) => n + p.h + G, 0);
function columnsOf(list: Placed[]): Cols {
  const box = union(list)!, step = most(list.map((p) => p.w)) + G, k = Math.max(1, Math.round((box.w + G) / step)), cols: Cols = Array.from({ length: k }, () => []);
  for (const p of [...list].sort((a, b) => midY(a) - midY(b) || a.x - b.x)) cols[Math.max(0, Math.min(k - 1, Math.round((midX(p) - box.x) / step - 0.5)))].push(p);
  return cols.filter((c) => c.length);
}
/** How many columns: the ones it has, unless it's become a tower, or a ribbon. */
function countFor(list: Placed[], now: number): number {
  const step = most(list.map((p) => p.w)) + G, h = tall(list), bad = (k: number) => off(k * step, h / k);
  let best = 1;
  for (let k = 2; k <= list.length; k++) if (bad(k) < bad(best)) best = k;
  return now && now <= list.length && bad(now) <= bad(best) + 0.9 ? now : best;
}
/** One after the other, each to the shortest column. */
function pour(list: Placed[], k: number): Cols {
  const cols: Cols = Array.from({ length: k }, () => []);
  for (const p of list) cols.reduce((a, b) => (tall(b) < tall(a) - 0.5 ? b : a)).push(p);
  return cols;
}
/** While a column's last one would stand higher up at the end of another, it goes there. */
function level(cols: Cols, stay: Set<string>): Cols {
  const out = cols.map((c) => [...c]);
  for (let n = 0; n < 200; n++) {
    const from = out.reduce((a, b) => (tall(b) > tall(a) ? b : a)), to = out.reduce((a, b) => (tall(b) < tall(a) ? b : a)), last = from[from.length - 1];
    if (from === to || from.length < 2 || stay.has(last.itemId) || tall(to) + last.h + G >= tall(from) - 1) break;
    from.pop(); to.push(last);
  }
  return out.filter((c) => c.length);
}
function drawn(cols: Cols): Rects {
  const out: Rects = {}, w = most(cols.flat().map((p) => p.w));
  cols.forEach((c, i) => { let y = 0; for (const p of c) { out[p.itemId] = { x: i * (w + G) + (w - p.w) / 2, y, w: p.w, h: p.h }; y += p.h + G; } });
  return out;
}
const reading = (list: Placed[]) => [...list].sort((a, b) => a.y - b.y || a.x - b.x);
/** A row or a column of three or more, that somebody made, stays one. */
const strip = (cols: Cols) => cols.flat().length > 2 && (cols.length > 1 ? cols.every((c) => c.length === 1) : true);

// ---------------------------------------------------------------- any shapes

/** Into this width: always the highest open place, for the first in line that fits it. */
function fill(order: Placed[], wide: number): Rects {
  const out: Rects = {}, line = [...order], W = Math.max(wide, ...order.map((p) => p.w)) + G;
  let sky = [{ x: 0, w: W, y: 0 }];
  while (line.length) {
    const i = sky.reduce((b, s, n) => (s.y < sky[b].y - 0.5 ? n : b), 0), s = sky[i], n = line.findIndex((p) => p.w + G <= s.w + 0.5);
    if (n < 0) {
      // nothing fits there: up to the lower of its neighbours
      const up = Math.min(sky[i - 1]?.y ?? Infinity, sky[i + 1]?.y ?? Infinity);
      sky[i] = { ...s, y: up };
    } else {
      const [p] = line.splice(n, 1);
      // against whichever side stands higher, so what's left open is beside it and not split in two
      const right = i > 0 && (sky[i + 1]?.y ?? -1) > (sky[i - 1]?.y ?? -1) && i < sky.length - 1, x = right ? s.x + s.w - p.w - G : s.x;
      out[p.itemId] = { x, y: s.y, w: p.w, h: p.h };
      const mine = { x, w: p.w + G, y: s.y + p.h + G }, rest = { x: right ? s.x : s.x + p.w + G, w: s.w - p.w - G, y: s.y };
      sky.splice(i, 1, ...(rest.w > 0.5 ? (right ? [rest, mine] : [mine, rest]) : [{ ...mine, w: s.w }]));
    }
    sky = sky.reduce<typeof sky>((a, b) => { const l = a[a.length - 1]; if (l && Math.abs(l.y - b.y) < 0.5) l.w += b.w; else a.push({ ...b }); return a; }, []);
  }
  return out;
}
/** The same, in an order that can be read back from where things lie, so picking something up doesn't stir the rest. */
function settled(order: Placed[], wide: number): { rects: Rects; order: Placed[] } {
  let now = order, rects = fill(now, wide);
  if (order.length > 80) return { rects, order };
  for (let n = 0; n < 6; n++) {
    const next = reading(now.map((p) => ({ ...p, ...rects[p.itemId] }))), to = fill(next, wide);
    now = next;
    if (next.every((p) => Math.abs(to[p.itemId].x - rects[p.itemId].x) + Math.abs(to[p.itemId].y - rects[p.itemId].y) < 1)) break;
    rects = to;
  }
  return { rects, order: now };
}
/** How much of it is empty, and how odd its shape. */
function wrong(rects: Rects): number {
  const all = Object.values(rects), box = union(all)!, used = all.reduce((n, r) => n + (r.w + G) * (r.h + G), 0);
  return 1 - used / ((box.w + G) * (box.h + G)) + off(box.w, box.h) * 0.4;
}
/** The width it packs best in; the one it has, unless another is a good deal better. */
function widthFor(order: Placed[], now: number): number {
  const w = median(order.map((p) => p.w)), widest = most(order.map((p) => p.w)), tries = new Set<number>();
  for (let k = 1; k <= Math.min(12, order.length); k++) tries.add(Math.max(widest, k * (w + G) - G));
  let sum = -G;
  for (const p of order.slice(0, 8)) { sum += p.w + G; tries.add(Math.max(widest, sum)); }
  let best = Math.max(widest, now), low = now ? wrong(settled(order, best).rects) - 0.18 : Infinity;
  for (const t of tries) { const v = wrong(settled(order, t).rects); if (v < low - 0.001) { low = v; best = t; } }
  return best;
}

// ----------------------------------------------------------------

/** One cluster while something's being moved: `rest` lies in it, `mine` is in the hand. */
export class Pack {
  /** How the rest lies without the hand. */ closed: Rects;
  private base: Rects = {};
  private cols: Cols = []; private order: Placed[] = []; private wide = 0; private how: How;
  constructor(private rest: Placed[], private mine: Placed[], pile: Placed[], private grabbed: string, private anchors: Set<string>) {
    this.how = howOf([...rest, ...mine]);
    const lost = pile.length !== rest.length, was = columnsOf(pile);
    // the order it has: whichever way of reading it moves things the least when it's laid out again
    const box = union(pile)!, moved = (o: Placed[]) => { const to = near(fill(o, box.w), o, new Set()); return o.reduce((n, p) => n + Math.hypot(to[p.itemId].x - p.x, to[p.itemId].y - p.y), 0); };
    const gone = new Set(mine.map((p) => p.itemId)), byRow = [...pile].sort((a, b) => midY(a) - midY(b) || a.x - b.x), order = moved(reading(pile)) <= moved(byRow) ? reading(pile) : byRow;
    const kept = order.filter((p) => !gone.has(p.itemId));
    if (howOf(rest) === 'columns') {
      // it keeps its width: a column that's been emptied is filled again from the longest
      const all = was.map((c) => c.filter((p) => !gone.has(p.itemId))), cols = strip(was) ? all.filter((c) => c.length) : all, k = strip(was) ? cols.length : countFor(rest, cols.length);
      this.cols = !lost ? columnsOf(rest) : k === cols.length ? level(cols, new Set()) : pour(reading(rest), k);
      this.closed = lost ? near(drawn(this.cols), rest, anchors) : this.at(rest);
      this.order = kept;
      this.wide = box.w;
    } else {
      const line = strip(was) && was.length === pile.length;
      this.wide = lost && !line ? widthFor(kept, box.w) : box.w;
      const to = lost ? settled(kept, this.wide) : { rects: this.at(rest), order: kept };
      this.closed = lost ? near(to.rects, rest, anchors) : to.rects;
      this.order = to.order;
      if (this.how === 'columns') this.cols = columnsOf(rest);
    }
    if (this.how === 'columns') {
      // with the hand's it may do better in more columns, or fewer
      const now = this.cols.length, k = strip(was) ? now : countFor([...rest, ...mine], now);
      if (k > now || k < now - 1) this.cols = pour(reading(rest.map((p) => ({ ...p, ...this.closed[p.itemId] }))), Math.min(k, rest.length));
      this.base = near(drawn(this.cols), rest.map((p) => ({ ...p, ...this.closed[p.itemId] })), anchors);
    }
    if (this.how === 'packed') this.wide = widthFor([...this.order, ...mine], this.wide);
  }
  private at(list: Placed[]): Rects { return Object.fromEntries(list.map((p) => [p.itemId, { x: p.x, y: p.y, w: p.w, h: p.h }])); }

  /** The ways it could make room for the hand, the ones near it. `key` names each. */
  options(me: Rect): { key: string; rects: Rects; far: number }[] {
    const lead = this.mine.find((p) => p.itemId === this.grabbed)!, others = this.mine.filter((p) => p !== lead), stay = new Set(this.mine.map((p) => p.itemId));
    const out: { key: string; rects: Rects; far: number }[] = [];
    const add = (key: string, to: Rects) => {
      const rects = near(to, this.rest, this.anchors), r = rects[this.grabbed];
      // of two places as near, the one that stirs the others less
      const stir = this.rest.reduce((n, p) => n + Math.min(200, Math.hypot(rects[p.itemId].x - this.closed[p.itemId].x, rects[p.itemId].y - this.closed[p.itemId].y)), 0) / this.rest.length;
      out.push({ key, rects, far: Math.hypot(midX(r) - midX(me), midY(r) - midY(me)) + stir * 0.35 });
    };
    const c = this.closed;
    if (this.how === 'columns') {
      const step = most([...this.rest, ...this.mine].map((p) => p.w)) + G, x0 = least(this.cols.map((q) => this.base[q[0].itemId].x)), at = (midX(me) - x0) / step - 0.5;
      const put = (key: string, cols: Cols) => {
        // more than one in the hand: the others go where there's most room
        for (const p of others) cols.reduce((a, b) => (tall(b) < tall(a) ? b : a)).push(p);
        add(key, drawn(level(cols, stay)));
      };
      for (const i of new Set([Math.floor(at), Math.ceil(at)])) {
        if (i < 0 || i >= this.cols.length) { const cols = this.cols.map((q) => [...q]); cols.splice(i < 0 ? 0 : cols.length, 0, [lead]); put(i < 0 ? 'left' : 'right', cols); continue; }
        const j = this.cols[i].filter((p) => midY(this.base[p.itemId]) < midY(me)).length;
        for (const n of [j - 1, j, j + 1]) if (n >= 0 && n <= this.cols[i].length) { const cols = this.cols.map((q) => [...q]); cols[i].splice(n, 0, lead); put(`${i}:${n}`, cols); }
      }
      return out;
    }
    const near8 = this.order.map((p, i) => ({ i, d: Math.hypot(midX(c[p.itemId]) - midX(me), midY(c[p.itemId]) - midY(me)) })).sort((a, b) => a.d - b.d).slice(0, 6);
    for (const i of new Set([...near8.flatMap(({ i }) => [i, i + 1]), this.order.length])) add(String(i), settled([...this.order.slice(0, i), lead, ...others, ...this.order.slice(i)], this.wide).rects);
    return out;
  }
}

/** These by themselves, in a cluster of their own. */
export function together(list: Placed[]): Rects {
  if (howOf(list) === 'columns') return drawn(pour(list, countFor(list, 0)));
  return settled(list, widthFor(list, 0)).rects;
}
/** A cluster again after something in it changed size; `keep` stays where it is. */
export function repacked(pile: Placed[], size: Rects, keep: string): Rects {
  const was = columnsOf(pile), now = (p: Placed) => ({ ...p, w: size[p.itemId].w, h: size[p.itemId].h }), list = reading(pile).map(now), box = union(pile)!;
  const to = howOf(list) === 'columns' ? drawn(was.map((c) => c.map(now))) : settled(list, widthFor(list, box.w)).rects, a = to[keep], b = size[keep];
  return Object.fromEntries(Object.entries(to).map(([id, r]) => [id, { ...r, x: r.x + b.x - a.x, y: r.y + b.y - a.y }]));
}
