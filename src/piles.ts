/**
 * Magnetic piles. A pile isn't stored, named or drawn: it's simply pictures lying close together.
 * Pull one near a pile and the pile makes room; pull it away and the pile closes up.
 */
import { centredRows, gapBetween, union } from './geometry';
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
export function inOrder(list: Placed[]): Placed[] {
  const rows: Placed[][] = [];
  for (const p of [...list].sort((a, b) => midY(a) - midY(b))) {
    const row = rows.at(-1);
    if (row && midY(p) < midY(row[0]) + Math.min(p.h, row[0].h) / 2) row.push(p);
    else rows.push([p]);
  }
  return rows.flatMap((r) => r.sort((a, b) => midX(a) - midX(b)));
}

const median = (n: number[]) => n.sort((a, b) => a - b)[n.length >> 1] ?? 0;

/** Centred rows that stay put: most of the `still` pictures keep the place they already had. */
function rowsAround(order: Placed[], still: Placed[]): Rects {
  const rects = centredRows(order.map((p) => ({ id: p.itemId, w: p.w, h: p.h })));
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
export class Magnet {
  private piles: { rest: Placed[]; closed: Rects }[] = [];
  private mine: Placed[];
  private pull: number | null = null;
  private index = -1;
  // what the hand seems to want, and since when: only acted on once it's kept up for a moment
  private wish: { pull: number | null; since: number } | null = null;
  private slot: { index: number; since: number } | null = null;
  /** only part of one pile was taken, so it becomes a pile of its own when dropped in the open */
  private split = false;
  private last: { parted: Rects | null; held: Rects } = { parted: null, held: {} };

  constructor(all: Placed[], held: Set<string>, private grabbed: string) {
    this.mine = inOrder(all.filter((p) => held.has(p.itemId)));
    let from = 0;
    for (const pile of pilesOf(all)) {
      const rest = inOrder(pile).filter((p) => !held.has(p.itemId));
      const lost = pile.length - rest.length;
      if (lost) from++;
      if (!rest.length) continue;
      if (pile.some((p) => p.itemId === grabbed)) this.pull = this.piles.length;
      const closed = lost && rest.length > 1 ? rowsAround(rest, rest) : Object.fromEntries(rest.map((p) => [p.itemId, p as Rect]));
      this.piles.push({ rest, closed });
    }
    this.split = from === 1 && this.pull !== null && this.mine.length > 1;
  }

  /** `held`: where the hand has the pictures. `px`: board units in one screen pixel. `t`: the time, or Infinity to react at once. */
  move(held: Rects, px: number, fast: boolean, t = Infinity): { places: Rects; slots: Rects | null } {
    const me = held[this.grabbed];
    const reach = RULES.snapDistance * Math.max(1, px), letGo = RULES.detachDistance * Math.max(1, px);
    const gaps = this.piles.map((p) => {
      let g = Infinity;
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
        this.index = -1;
        this.wish = this.slot = null;
      }
    }

    const places: Rects = {};
    this.piles.forEach((p, n) => { if (n !== this.pull) Object.assign(places, p.closed); });
    let slots: Rects | null = null;
    this.last = { parted: null, held };
    if (this.pull !== null) {
      const parted = this.part(this.piles[this.pull], me, px, t);
      this.last.parted = parted;
      slots = {};
      for (const p of this.mine) slots[p.itemId] = parted[p.itemId];
      const { rest, closed } = this.piles[this.pull];
      Object.assign(places, closed);
      if (whole(rest, parted)) for (const p of rest) places[p.itemId] = parted[p.itemId];
    }
    return { places, slots };
  }

  /** The pile with room made where the hand is: of the places near the hand, the one whose slot is nearest. */
  private part({ rest, closed }: { rest: Placed[]; closed: Rects }, me: Rect, px: number, t: number): Rects {
    const far = (r: Rect) => Math.hypot(midX(r) - midX(me), midY(r) - midY(me));
    const near = rest.map((p, i) => ({ i, d: far(closed[p.itemId]) })).sort((a, b) => a.d - b.d).slice(0, 8);
    const options = [...new Set([...(this.index >= 0 ? [this.index] : []), ...near.flatMap(({ i }) => [i, i + 1])])].map((i) => {
      const rects = rowsAround([...rest.slice(0, i), ...this.mine, ...rest.slice(i)], rest);
      // the slot it already has is a little stickier, so the pile doesn't dither
      return { i, rects, d: far(rects[this.grabbed]) - (i === this.index ? RULES.pileStick * px : 0) };
    }).sort((a, b) => a.d - b.d);
    // making room never cuts the pile in two: then they wait at its end instead
    const pick = options.find((o) => whole(rest, o.rects)) ?? { i: rest.length, rects: rowsAround([...rest, ...this.mine], rest) };
    const kept = options.find((o) => o.i === this.index)?.rects, best = pick.rects, index = pick.i;
    if (kept && index !== this.index && t !== Infinity) {
      if (this.slot?.index !== index) this.slot = { index, since: t };
      if (t - this.slot.since < RULES.pileWait) return kept;
    }
    this.slot = null;
    this.index = index;
    return best;
  }

  /** Where everything ends up when the hand lets go. */
  drop(px: number): Rects {
    if (this.last.held[this.grabbed]) this.move(this.last.held, px, false);
    const { parted, held } = this.last;
    const out: Rects = {};
    for (const p of this.piles) Object.assign(out, p.closed);
    let landed: Rects;
    if (parted) landed = parted;
    else if (this.split) {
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
