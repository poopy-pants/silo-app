/**
 * Magnetic piles. A pile isn't stored, named or drawn: it's simply pictures lying close together.
 * Pull one near a pile and the pile makes room; pull it away and the pile closes up.
 */
import { centredRows, gapBetween, union } from './geometry';
import { howOf, Pack, repacked, together } from './packing';
import { RULES } from './rules';
import type { Placed, Rect } from './types';

type Rects = Record<string, Rect>;
const midX = (r: Rect) => r.x + r.w / 2;
const midY = (r: Rect) => r.y + r.h / 2;

/** Sorts pictures into piles: any two closer than the magnet's reach lie together. */
export function pilesOf(list: Placed[]): Placed[][] {
  const all = [...list].sort((a, b) => a.y - b.y);
  const root = all.map((_, i) => i);
  const find = (i: number) => {
    while (root[i] !== i) i = root[i] = root[root[i]];
    return i;
  };
  all.forEach((a, i) => {
    for (let j = i + 1; j < all.length && all[j].y <= a.y + a.h + RULES.snapDistance; j++) {
      if (gapBetween(a, all[j]) < RULES.snapDistance) root[find(j)] = find(i);
    }
  });
  const piles = new Map<number, Placed[]>();
  all.forEach((p, i) => {
    const r = find(i);
    if (!piles.has(r)) piles.set(r, []);
    piles.get(r)!.push(p);
  });
  return [...piles.values()];
}

/** Reading order: top row first, left to right. */
export const inOrder = (list: Placed[]): Placed[] => rowsOf(list).flat();
function rowsOf(list: Placed[]): Placed[][] {
  const rows: Placed[][] = [];
  for (const p of [...list].sort((a, b) => midY(a) - midY(b))) {
    const row = rows.at(-1);
    if (row && midY(p) < midY(row[0]) + Math.min(p.h, row[0].h) / 2) row.push(p);
    else rows.push([p]);
  }
  return rows.map((r) => r.sort((a, b) => midX(a) - midX(b)));
}

/**
 * How wide the rows of a pile of big, mixed things may get: about as wide as it's high, but never narrower than a row
 * it already has, so a strip somebody made stays a strip and taking one out only closes its gap.
 */
function roomFor(pile: Placed[]): number {
  const g = RULES.itemGap, row = (r: Placed[]) => r.reduce((a, p) => a + p.w + g, -g);
  const mean = pile.reduce((a, p) => a + p.w, 0) / pile.length, area = pile.reduce((a, p) => a + (p.w + g) * (p.h + g), 0);
  return Math.max(mean * 2.1 + g, Math.sqrt(area) * 1.1 + mean * 0.35, ...rowsOf(pile).map(row)) + 2;
}

const median = (n: number[]) => n.sort((a, b) => a - b)[n.length >> 1] ?? 0;

/** Centred rows that stay put: most of the `still` pictures keep the place they already had. */
function rowsAround(order: Placed[], still: Placed[], wide = 0): Rects {
  const rects = centredRows(order.map((p) => ({ id: p.itemId, w: p.w, h: p.h })), 0, 0, wide);
  const dx = median(still.map((p) => p.x - rects[p.itemId].x));
  const dy = median(still.map((p) => p.y - rects[p.itemId].y));
  for (const id in rects) rects[id] = { ...rects[id], x: rects[id].x + dx, y: rects[id].y + dy };
  return rects;
}

/** One pile in neat rows about its own middle. */
export function neat(pile: Placed[], order = inOrder(pile)): Rects {
  const box = union(pile)!;
  return centredRows(order.map((p) => ({ id: p.itemId, w: p.w, h: p.h })), midX(box), midY(box));
}

/** Whether pictures moved to these places still make one pile. */
const whole = (list: Placed[], at: Rects) => pilesOf(list.map((p) => ({ ...p, ...at[p.itemId] }))).length === 1;

/** Follows one drag: which pile the held pictures are drawn to, and where everything lies meanwhile. */
/** A pile laid out anew after one of its own changed size: `size` has them as they are now. `keep` stays where it is. */
export function relaid(pile: Placed[], size: Rects, keep: string): Rects {
  if (howOf(pile.map((p) => ({ ...p, ...size[p.itemId] }))) !== 'rows') return repacked(pile, size, keep);
  const now = inOrder(pile).map((p) => ({ ...p, w: size[p.itemId].w, h: size[p.itemId].h })), to = rowsAround(now, now, roomFor(now)), a = to[keep], b = size[keep];
  return Object.fromEntries(Object.entries(to).map(([id, r]) => [id, { ...r, x: r.x + b.x - a.x, y: r.y + b.y - a.y }]));
}

export class Magnet {
  private piles: { rest: Placed[]; closed: Rects; wide: number; /** when it's not rows: see packing.ts */ pack: Pack | null }[] = [];
  private key = ''; private turn: { key: string; since: number } | null = null;
  private mine: Placed[];
  private pull: number | null = null;
  private index = -1;
  // what the hand seems to want, and since when: only acted on once it's kept up for a moment
  private wish: { pull: number | null; since: number } | null = null;
  private slot: { index: number; since: number } | null = null;
  /** only part of one pile was taken, so it becomes a pile of its own when dropped in the open */
  private split = false;
  private from: number | null = null;
  private last: { parted: Rects | null; held: Rects } = { parted: null, held: {} };

  /** `mixed`: things of any size, as on the canvas; without it, a library's pictures, which are all about as big. */
  constructor(all: Placed[], held: Set<string>, private grabbed: string, private mixed = false, private anchors = new Set<string>()) {
    this.mine = inOrder(all.filter((p) => held.has(p.itemId)));
    let from = 0;
    const mine = mixed && this.mine.length ? roomFor(this.mine) : 0;
    for (const pile of pilesOf(all)) {
      const rest = inOrder(pile).filter((p) => !held.has(p.itemId));
      const lost = pile.length - rest.length;
      if (lost) from++;
      if (!rest.length) continue;
      if (pile.some((p) => p.itemId === grabbed)) this.pull = this.piles.length;
      const wide = mixed ? roomFor(pile) : 0;
      // most of it still there keeps its width; a big part gone, and it keeps its shape instead
      const area = (l: Placed[]) => l.reduce((a, p) => a + (p.w + RULES.itemGap) * (p.h + RULES.itemGap), 0), left = area(rest) / area(pile), box = union(pile)!;
      const kept = mixed && left < 0.7 && box.h > Math.max(...pile.map((p) => p.h)) * 1.6 ? Math.max(...rest.map((p) => p.w), box.w * Math.sqrt(left) * 1.1) : wide;
      const pack = mixed && howOf([...rest, ...this.mine]) !== 'rows' ? new Pack(rest, this.mine, pile, grabbed, anchors) : null;
      const closed = lost && rest.length > 1 && mixed && howOf(rest) !== 'rows' ? (pack ?? new Pack(rest, this.mine, pile, grabbed, anchors)).closed
        : lost && rest.length > 1 ? this.lay(rest, rest, kept) : Object.fromEntries(rest.map((p) => [p.itemId, p as Rect]));
      if (pack) pack.closed = closed;
      this.piles.push({ rest, closed, pack, wide: mixed ? Math.max(wide, mine, roomFor([...rest, ...this.mine.filter((p) => !pile.includes(p))].map((p, i) => ({ ...p, y: i * 1e5 })))) : 0 });
    }
    this.from = this.pull;
    this.split = from === 1 && this.pull !== null && this.mine.length > 1;
  }

  /** What's around it in the pile it was taken from, if anything. */
  get home(): string[] | null { return this.from !== null ? this.piles[this.from].rest.map((p) => p.itemId) : null; }
  /** Out of that pile, which doesn't draw it back in until `sore` is off again. */
  tear() { this.pull = null; this.index = -1; this.key = ''; this.turn = null; this.wish = this.slot = null; this.sore = true; }
  sore = false;
  /** For copies: they come off this pile without having been in it, so it isn't drawn to them until they've been let settle. */
  graze(me: Rect) {
    const gaps = this.piles.map((p) => Math.min(...Object.values(p.closed).map((r) => gapBetween(me, r)))), n = gaps.indexOf(Math.min(...gaps));
    if (n >= 0 && gaps[n] < RULES.snapDistance) { this.from = n; this.sore = true; }
  }
  get wishing() { return !!this.wish || !!this.slot || !!this.turn; }
  /** How far the hand is from it. */
  gapHome(me: Rect): number { return this.from === null ? Infinity : Math.min(...Object.values(this.piles[this.from].closed).map((r) => gapBetween(me, r))); }

  /** Several pulled out of a pile slide together into one of their own, round the one that's held: how far each goes from how they lay. */
  bunch(): Record<string, { x: number; y: number }> {
    if (!this.split) return {};
    const to = this.mixed && howOf(this.mine) !== 'rows' ? together(this.mine) : centredRows(this.mine.map((p) => ({ id: p.itemId, w: p.w, h: p.h })), 0, 0, this.mixed ? roomFor(this.mine) : 0), me = this.mine.find((p) => p.itemId === this.grabbed)!;
    const x = to[me.itemId].x - me.x, y = to[me.itemId].y - me.y;
    return Object.fromEntries(this.mine.map((p) => [p.itemId, { x: to[p.itemId].x - p.x - x, y: to[p.itemId].y - p.y - y }]));
  }

  /** `held`: where the hand has the pictures. `px`: board units in one screen pixel. `t`: the time, or Infinity to react at once. */
  move(held: Rects, px: number, fast: boolean, t = Infinity): { places: Rects; slots: Rects | null } {
    const me = held[this.grabbed];
    const reach = RULES.snapDistance * Math.max(1, px), letGo = RULES.detachDistance * Math.max(1, px);
    const gaps = this.piles.map((p, n) => {
      let g = Infinity;
      if (this.sore && n === this.from) return g;
      for (const id in p.closed) g = Math.min(g, gapBetween(me, p.closed[id]));
      return g;
    });
    const best = gaps.indexOf(Math.min(...gaps));
    const was = this.pull;
    let pull = was;
    if (pull !== null && (gaps[pull] > letGo || (fast && gaps[pull] > reach))) pull = null;
    if (best >= 0 && gaps[best] < reach && (pull === null || gaps[best] < gaps[pull])) pull = best;
    if (pull === was) this.wish = null;
    else {
      const wish = this.wish?.pull === pull && this.wish ? this.wish : (this.wish = { pull, since: t });
      // letting go happens at once; joining waits until the hand lingers
      if (pull === null || t === Infinity || t - wish.since >= RULES.pileWait) {
        this.pull = pull;
        this.index = -1; this.key = ''; this.turn = null;
        this.wish = this.slot = null;
      }
    }

    const places: Rects = {};
    this.piles.forEach((p, n) => { if (n !== this.pull) Object.assign(places, p.closed); });
    let slots: Rects | null = null;
    this.last = { parted: null, held };
    if (this.pull !== null) {
      const at = this.piles[this.pull], parted = at.pack ? this.make(at.pack, at.rest, me, px, t) : this.part(at, me, px, t);
      this.last.parted = parted;
      slots = {};
      for (const p of this.mine) slots[p.itemId] = parted[p.itemId];
      const { rest, closed } = this.piles[this.pull];
      Object.assign(places, closed);
      if (whole(rest, parted)) for (const p of rest) places[p.itemId] = parted[p.itemId];
    }
    return { places, slots };
  }

  /** Rows around those still there; round a thing that holds its ground, like a grid, when there is one. */
  private lay(order: Placed[], still: Placed[], wide = 0): Rects {
    const to = rowsAround(order, still, wide), a = still.filter((p) => this.anchors.has(p.itemId)).sort((p, q) => q.w * q.h - p.w * p.h)[0];
    if (!a) return to;
    const x = a.x - to[a.itemId].x, y = a.y - to[a.itemId].y;
    return Object.fromEntries(Object.entries(to).map(([id, q]) => [id, { ...q, x: q.x + x, y: q.y + y }]));
  }

  /** The same for a cluster packed in columns, or of any shapes. */
  private make(pack: Pack, rest: Placed[], me: Rect, px: number, t: number): Rects {
    const all = pack.options(me).map((o) => ({ ...o, far: o.far - (o.key === this.key ? RULES.pileStick * px : 0) })).sort((a, b) => a.far - b.far);
    const pick = all.find((o) => whole([...rest, ...this.mine], o.rects)) ?? all[0], kept = all.find((o) => o.key === this.key);
    if (kept && pick.key !== this.key && t !== Infinity) {
      if (this.turn?.key !== pick.key) this.turn = { key: pick.key, since: t };
      if (t - this.turn.since < RULES.pileWait) return kept.rects;
    }
    this.turn = null;
    this.key = pick.key;
    return pick.rects;
  }

  /** The pile with room made where the hand is: of the places near the hand, the one whose slot is nearest. */
  private part({ rest, closed, wide }: { rest: Placed[]; closed: Rects; wide: number }, me: Rect, px: number, t: number): Rects {
    const far = (r: Rect) => Math.hypot(midX(r) - midX(me), midY(r) - midY(me));
    const near = rest.map((p, i) => ({ i, d: far(closed[p.itemId]) })).sort((a, b) => a.d - b.d).slice(0, 8);
    const options = [...new Set([...(this.index >= 0 ? [this.index] : []), ...near.flatMap(({ i }) => [i, i + 1])])].map((i) => {
      const rects = this.lay([...rest.slice(0, i), ...this.mine, ...rest.slice(i)], rest, wide);
      // the slot it already has is a little stickier, so the pile doesn't dither
      return { i, rects, d: far(rects[this.grabbed]) - (i === this.index ? RULES.pileStick * px : 0) };
    }).sort((a, b) => a.d - b.d);
    // making room never cuts the pile in two: then they wait at its end instead
    const pick = options.find((o) => whole(rest, o.rects)) ?? { i: rest.length, rects: this.lay([...rest, ...this.mine], rest, wide) };
    const kept = options.find((o) => o.i === this.index)?.rects, best = pick.rects, index = pick.i;
    if (kept && index !== this.index && t !== Infinity) {
      if (this.slot?.index !== index) this.slot = { index, since: t };
      if (t - this.slot.since < RULES.pileWait) return kept;
    }
    this.slot = null;
    this.index = index;
    return best;
  }

  /** The hand is busy with something else, such as a folder: nothing is drawn in, and what it left closes up. */
  away(): Rects {
    this.pull = null; this.index = -1; this.wish = this.slot = null;
    return Object.assign({}, ...this.piles.map((p) => p.closed));
  }

  /** Where everything ends up when the hand lets go. */
  drop(px: number): Rects {
    if (this.last.held[this.grabbed]) this.move(this.last.held, px, false);
    const { parted, held } = this.last;
    const out: Rects = {};
    for (const p of this.piles) Object.assign(out, p.closed);
    let landed: Rects;
    if (parted) landed = parted;
    else if (this.split && !this.mixed) {
      const box = union(Object.values(held))!;
      landed = centredRows(this.mine.map((p) => ({ id: p.itemId, w: p.w, h: p.h })), midX(box), midY(box));
    } else landed = held;
    Object.assign(out, landed);

    // a pile that grew nudges its neighbours along, so they stay piles of their own
    const others = this.piles.filter((_, n) => !parted || n !== this.pull).map((p) => p.rest.map((r) => r.itemId));
    const queue = [Object.keys(landed)];
    for (const ids of queue) {
      const a = ids.map((id) => out[id]), A = union(a)!;
      for (let n = others.length - 1; n >= 0; n--) {
        const b = others[n].map((id) => out[id]), B = union(b)!;
        if (gapBetween(A, B) >= RULES.snapDistance || !b.some((r) => a.some((q) => gapBetween(q, r) < RULES.snapDistance))) continue;
        const room = RULES.snapDistance * 2;
        const ways = [
          { x: A.x + A.w + room - B.x, y: 0 }, { x: A.x - room - B.x - B.w, y: 0 },
          { x: 0, y: A.y + A.h + room - B.y }, { x: 0, y: A.y - room - B.y - B.h },
        ];
        const to = ways.sort((p, q) => Math.hypot(p.x, p.y) - Math.hypot(q.x, q.y))[0];
        for (const id of others[n]) out[id] = { ...out[id], x: out[id].x + to.x, y: out[id].y + to.y };
        queue.push(others[n]);
        others.splice(n, 1);
      }
    }
    return out;
  }
}
