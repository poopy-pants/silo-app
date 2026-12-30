/**
 * Clusters on the canvas: things lying close together hold together. Pull one out and the rest close up; bring it near
 * others and they make room; let go in the open and it's the start of a new cluster. Nothing about them is stored.
 * A group counts as one thing, and so does a grid with all that's in it; inside a grid, nothing changes. Frames and what lies on them, drawings, and what's locked stay as they are.
 */
import { Magnet, pilesOf, relaid } from '../piles';
import { gapBetween } from '../geometry';
import { feel } from '../motion';
import { RULES } from '../rules';
import type { Placed } from '../types';
import { placed, shifted, union, whole, type Doc, type El, type Rect } from './model';

type P = { x: number; y: number };
/** How far each thing goes from where it was, by its id. */
export type Ways = Record<string, P>;
/** One thing as clusters see it: a card, a grid, or a whole group. */
interface Unit { id: string; ids: string[]; rect: Rect; grid: boolean }

const IN = 0.5;
const lies = (a: Rect, b: Rect) => a.x >= b.x - IN && a.y >= b.y - IN && a.x + a.w <= b.x + b.w + IN && a.y + a.h <= b.y + b.h + IN;

/** The words under a picture hang out below it: they need room too. */
function shape(e: El, r: Rect): Rect {
  const n = e.kind === 'image' && e.caption && !e.in ? document.querySelector<HTMLElement>(`[data-el="${e.id}"] [data-caption]`) : null;
  return n ? { ...r, h: Math.max(r.h, n.offsetTop + n.offsetHeight) } : r;
}

/** `held`: what's in the hand, wherever it came from. */
function unitsOf(doc: Doc, space: string, rs: Record<string, Rect>, held: string[] = []): { mine: Unit[]; others: Unit[] } {
  const els = doc.els, frames = Object.values(els).filter((e) => e.kind === 'frame' && e.space === space).map((e) => rs[e.id]).filter(Boolean);
  const hand = new Set(held), done = new Set<string>(), mine: Unit[] = [], others: Unit[] = [];
  const unit = (ids: string[]): Unit | null => {
    const box = union(ids.filter((x) => rs[x]).map((x) => shape(els[x], rs[x])));
    return box && { id: ids[0], ids, rect: box, grid: ids.some((x) => els[x].kind === 'grid') };
  };
  for (const e of Object.values(els)) {
    if (e.space !== space || done.has(e.id) || !rs[e.id] || (e.in && !hand.has(e.id))) continue;
    const inHand = hand.has(e.id), ids = whole(els, [e.id]).filter((x) => hand.has(x) === inHand);
    ids.forEach((x) => done.add(x));
    if (!inHand && ids.some((x) => els[x].locked || els[x].kind === 'frame' || (rs[x] && frames.some((f) => lies(rs[x], f))))) continue;
    if (!inHand && ids.length === 1 && e.kind === 'ink') continue;
    const u = unit(ids);
    if (u) (inHand ? mine : others).push(u);
  }
  return { mine, others };
}
const asPlaced = (u: Unit) => ({ itemId: u.id, z: 0, ...u.rect }) as Placed;

/** Everything in the cluster this is part of. */
export function clusterOf(doc: Doc, space: string, rs: Record<string, Rect>, id: string): string[] {
  const { others } = unitsOf(doc, space, rs), mine = others.find((u) => u.ids.includes(id));
  if (!mine) return [];
  const pile = pilesOf(others.map(asPlaced)).find((l) => l.some((p) => p.itemId === mine.id)) ?? [];
  return pile.flatMap((p) => others.find((u) => u.id === p.itemId)!.ids);
}

/** After a grid grew or shrank: the rest of its cluster makes room, or closes up, around it. */
export function regrown(was: Doc, now: Doc, space: string): Doc {
  const before = placed(was.els, space);
  let doc = now;
  for (const g of Object.values(now.els)) {
    const r0 = before[g.id];
    if (g.kind !== 'grid' || g.space !== space || g.locked || !r0) continue;
    const rs = placed(doc.els, space), r = rs[g.id];
    if (Math.abs(r.w - r0.w) < 1 && Math.abs(r.h - r0.h) < 1) continue;
    // who was with it goes by the size it had
    const units = unitsOf(doc, space, { ...rs, [g.id]: { ...r, w: r0.w, h: r0.h } }).others, mine = units.find((u) => u.ids.includes(g.id));
    if (!mine) continue;
    const pile = pilesOf(units.map(asPlaced)).find((l) => l.some((p) => p.itemId === mine.id)) ?? [];
    if (pile.length < 2) continue;
    const size = Object.fromEntries(units.map((u) => [u.id, union(u.ids.filter((x) => rs[x]).map((x) => shape(doc.els[x], rs[x])))!])), to = relaid(pile, size, mine.id), els = { ...doc.els };
    for (const p of pile) for (const id of units.find((u) => u.id === p.itemId)!.ids) els[id] = shifted(els[id], to[p.itemId].x - size[p.itemId].x, to[p.itemId].y - size[p.itemId].y);
    doc = { ...doc, els };
  }
  return doc;
}

/** Follows one drag. `rs`: where everything lay when it began, what's in the hand in the shape it will have when let go. */
export class Clusters {
  private units: Unit[]; private mine: Unit[]; private magnet: Magnet;
  /** it's come loose from where it was; how those held lie together since */
  private torn = false; private bunch: Ways = {}; private slowSince = 0;
  private constructor(mine: Unit[], others: Unit[], private grabbed: string, fresh: boolean) {
    this.mine = mine;
    this.units = [...mine, ...others];
    // copies lie right on what they were copied from, but belong to nothing yet: out of the way while the piles are made out
    this.magnet = new Magnet([...mine.map((u) => ({ ...asPlaced(u), x: u.rect.x + (fresh ? 1e7 : 0) })), ...others.map(asPlaced)], new Set(mine.map((u) => u.id)), grabbed, true, new Set(others.filter((u) => u.grid).map((u) => u.id)));
    if (fresh) { this.torn = true; this.magnet.graze(mine.find((u) => u.id === grabbed)!.rect); }
  }
  static of(doc: Doc, space: string, rs: Record<string, Rect>, ids: string[], grabbed: string, fresh = false): Clusters | null {
    if (ids.some((x) => doc.els[x].kind === 'frame' || (doc.els[x].kind === 'ink' && ids.length === 1))) return null;
    const { mine, others } = unitsOf(doc, space, rs, ids);
    const lead = mine.find((u) => u.ids.includes(grabbed)) ?? mine.find((u) => u.ids.includes(doc.els[grabbed]?.in ?? '')) ?? mine[0];
    return lead ? new Clusters(mine, others, lead.id, fresh) : null;
  }
  private ways(to: Record<string, Rect>): Ways {
    const out: Ways = {};
    for (const u of this.units) {
      const r = to[u.id], x = r ? r.x - u.rect.x : 0, y = r ? r.y - u.rect.y : 0;
      if (Math.abs(x) > 0.01 || Math.abs(y) > 0.01) for (const id of u.ids) out[id] = { x, y };
    }
    return out;
  }
  /** Spread from units to everything in them. */
  private each(by: Record<string, P>): Ways { return Object.fromEntries(this.units.flatMap((u) => (by[u.id] ? u.ids.map((id) => [id, by[u.id]]) : []))); }
  /** How those held lie, next to how they lay: by themselves once they've come loose. */
  get hand(): Ways { return this.each(this.bunch); }
  private loose() { if (!this.torn) { this.torn = true; this.bunch = this.magnet.bunch(); if (this.magnet.home) this.magnet.tear(); } }

  /**
   * The hand is `d` from where it began. `by`: where the others go. `lean`: how far things are drawn from there for now:
   * what's held towards the place that waits for it, and the cluster along with the hand before it lets go. `left`: it
   * tore loose just now, from these.
   */
  move(d: P, k: number, fast: boolean, slow: boolean, t: number): { by: Ways; lean: Ways; left: Set<string> | null } {
    const at = () => Object.fromEntries(this.mine.map((u) => { const b = this.bunch[u.id]; return [u.id, { ...u.rect, x: u.rect.x + d.x + (b?.x ?? 0), y: u.rect.y + d.y + (b?.y ?? 0) }]; }));
    const lean: Record<string, P> = {}, home = this.magnet.home, far = Math.hypot(d.x, d.y);
    let left: Set<string> | null = null;
    if (!this.torn) {
      // it hasn't let go yet: it holds back, and the ones around it give a little, the nearest most
      if (home && far * k < RULES.tear) {
        const me = this.mine.find((u) => u.id === this.grabbed)!.rect, most = Math.min(RULES.strain * far, RULES.strainMax / k);
        if (!feel.calm) {
          for (const u of this.mine) lean[u.id] = { x: -d.x * RULES.magnet, y: -d.y * RULES.magnet };
          for (const u of this.units) if (home.includes(u.id)) { const f = (most / (far || 1)) * Math.exp((-0.7 * Math.max(0, gapBetween(u.rect, me))) / RULES.strainReach); lean[u.id] = { x: d.x * f, y: d.y * f }; }
        }
        return { by: {}, lean: this.each(lean), left };
      }
      this.loose();
      if (home) left = new Set(this.units.filter((u) => home.includes(u.id)).flatMap((u) => u.ids));
    }
    const me = at()[this.grabbed];
    if (this.magnet.sore) {
      if (!slow) this.slowSince = t;
      if (this.magnet.gapHome(me) > RULES.detachDistance / k || t - this.slowSince > RULES.tearRest) this.magnet.sore = false;
    }
    const got = this.magnet.move(at(), 1 / k, fast, t);
    const hand = at();
    // all that's held leans as one, so it stays the neat bunch it is
    const s = got.slots?.[this.grabbed];
    if (s) {
      const x = (s.x - hand[this.grabbed].x) * RULES.magnet, y = (s.y - hand[this.grabbed].y) * RULES.magnet, n = Math.min(1, RULES.magnetMax / k / (Math.hypot(x, y) || 1));
      for (const u of this.mine) lean[u.id] = { x: x * n, y: y * n };
    }
    return { by: this.ways(got.places), lean: this.each(lean), left };
  }
  /** Where what the hand has hold of was, before it moved. */
  get from(): P { const r = this.mine.find((u) => u.id === this.grabbed)!.rect; return { x: r.x, y: r.y }; }
  /** It'll join something if the hand stays where it is. */
  get waiting() { return this.magnet.sore || this.magnet.wishing; }
  away(): Ways { this.loose(); return this.ways(this.magnet.away()); }
  /** Let go: how far everything ends up from where it was, what was held included. */
  drop(k: number): Ways {
    if (!this.torn && this.magnet.home) return {}; // it never let go: back it goes
    this.magnet.sore = false;
    return this.ways(this.magnet.drop(1 / k));
  }
}
