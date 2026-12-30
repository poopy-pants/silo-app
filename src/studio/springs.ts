/**
 * How a cluster moves: everything on its own spring, so what's left behind recoils, swings a touch past its place and
 * settles, and what's held slides together in the hand. React says where things belong; this draws them on their way
 * there, with a `transform` on top that's gone again once all is still.
 */
import { feel, frames, sway, upright, type Sway } from '../motion';
import { RULES } from '../rules';

type P = { x: number; y: number };
interface Spot extends Sway {
  node: HTMLElement; cast: boolean; id: string;
  /** where React has it */ left: number; top: number;
  /** how far from there it's drawn, and how fast that changes */ ox: number; oy: number; vx: number; vy: number;
  /** where that's heading */ gx: number; gy: number;
  /** its own quickness, so they don't move as one plate */ quick: number; long: number; drawn: boolean;
}
export interface Hand { ids: Set<string>; x: number; y: number }

export class Springs {
  private spots = new Map<string, Spot>();
  private hand: Hand | null = null;
  private handSpeed = 0; private handAt: { x: number; y: number; t: number } | null = null;
  private busy = false; private k = 1;
  private loop = frames((dt) => this.step(dt));
  /** `moved`: a step was drawn. `still`: it's all come to rest. `unit`: the one that leads, for what moves as one with others. */
  constructor(private world: HTMLElement, private moved: () => void, private still: () => void) {}
  unit: (id: string) => string | null = () => null;
  /** The grid something's in. It goes wherever the grid goes, and in the grid it moves the way it always does. */
  inside: (id: string) => string | null = () => null;
  private riders = new Map<string, { node: HTMLElement; grid: string; drawn: boolean }>();
  /** arrows are tied to things here, and have to be drawn again with every step */
  tied = false;

  /** How far a thing is drawn from where it belongs. */
  at(id: string): P { const g = this.inside(id), s = this.spots.get(g && !this.free(id, g, this.hand) ? g : id); return s ? { x: s.ox, y: s.oy } : { x: 0, y: 0 }; }

  /** Taken out of its grid by the hand, rather than along with it. */
  private free(id: string, grid: string, hand: Hand | null) { return !!hand?.ids.has(id) && !hand.ids.has(grid); }

  /** After every render: whatever got a new place stays where it's seen, and sets off from there. True if anything did. */
  sync(hand: Hand | null, k: number): boolean {
    this.k = k;
    let any = false;
    const seen = new Set<string>(), ridden = new Set<string>(), was = this.hand, now = performance.now();
    for (const node of this.world.children as unknown as Iterable<HTMLElement>) {
      const cast = node.dataset.cast !== undefined, id = node.dataset.el ?? node.dataset.cast;
      if (!id) continue;
      const key = cast ? `${id}:s` : id, left = parseFloat(node.style.left), top = parseFloat(node.style.top);
      if (Number.isNaN(left)) continue;
      const grid = this.inside(id);
      if (grid && !this.free(id, grid, hand)) {
        const rider = this.riders.get(key);
        this.riders.set(key, { node, grid, drawn: rider?.drawn || this.spots.has(key) });
        this.spots.delete(key);
        ridden.add(key);
        continue;
      }
      seen.add(key);
      let s = this.spots.get(key);
      if (!s) { this.spots.set(key, s = { ...upright(), node, cast, id, left, top, ox: 0, oy: 0, vx: 0, vy: 0, gx: 0, gy: 0, quick: 1, long: Math.max(node.offsetWidth, node.offsetHeight), drawn: false }); }
      s.node = node;
      // what the hand carries comes along with it; anything else about its place is a new place to go to
      const held = hand?.ids.has(id), before = held && was?.ids.has(id) ? was : null;
      const dx = left - s.left - (held ? hand!.x - (before?.x ?? 0) : 0), dy = top - s.top - (held ? hand!.y - (before?.y ?? 0) : 0);
      s.left = left; s.top = top;
      if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) { s.ox -= dx; s.oy -= dy; any = true; this.draw(s); }
    }
    for (const key of this.spots.keys()) if (!seen.has(key)) this.spots.delete(key);
    for (const key of this.riders.keys()) if (!ridden.has(key)) this.riders.delete(key);
    this.ride();
    if (hand) {
      if (this.handAt && now > this.handAt.t) this.handSpeed = ((hand.x - this.handAt.x + (hand.y - this.handAt.y) * 0.6) * k * 1000) / Math.max(8, now - this.handAt.t);
      this.handAt = { x: hand.x, y: hand.y, t: now };
    } else { this.handSpeed = 0; this.handAt = null; }
    this.hand = hand;
    this.busy = true;
    this.loop.wake();
    return any;
  }

  /** How far things lean from their places for now: towards the hand, or towards the place that waits for them. */
  lean(by: Record<string, P>) {
    for (const s of this.spots.values()) { const g = by[s.id] ?? by[this.unit(s.id) ?? '']; s.gx = g?.x ?? 0; s.gy = g?.y ?? 0; }
  }

  /** Something tore loose at `from`, going `way`: what it leaves recoils, the nearest most, and answers first. */
  kick(from: P, way: P, ids: Set<string>) {
    if (feel.calm) return;
    const n = Math.hypot(way.x, way.y) || 1;
    for (const s of this.spots.values()) {
      const u = this.unit(s.id) ?? s.id;
      if (!ids.has(s.id) && !ids.has(u)) continue;
      const lead = this.spots.get(u) ?? s, near = Math.exp(-Math.hypot(lead.left - from.x, lead.top - from.y) / RULES.kickReach), v = (RULES.kick * (0.35 + 0.65 * near)) / this.k;
      s.vx -= (way.x / n) * v; s.vy -= (way.y / n) * v;
      s.quick = 0.86 + 0.24 * near;
    }
  }

  private step(dt: number): boolean {
    let more = false;
    const fine = 0.15 / this.k, n = Math.ceil(dt / 0.009), h = dt / n;
    for (const s of this.spots.values()) {
      const held = this.hand?.ids.has(s.id) ?? false;
      if (feel.calm) { s.ox = s.oy = s.vx = s.vy = s.tilt = s.vt = 0; this.draw(s); continue; }
      const away = Math.abs(s.gx - s.ox) + Math.abs(s.gy - s.oy), fast = Math.abs(s.vx) + Math.abs(s.vy);
      if (away > fine || fast > fine * 12) {
        const w = (held ? RULES.clusterHand : RULES.clusterSpring) * s.quick, z = held ? RULES.clusterHandFade : RULES.clusterFade;
        for (let i = 0; i < n; i++) {
          s.vx += ((s.gx - s.ox) * w * w - 2 * z * w * s.vx) * h; s.ox += s.vx * h;
          s.vy += ((s.gy - s.oy) * w * w - 2 * z * w * s.vy) * h; s.oy += s.vy * h;
        }
        more = true;
      } else { s.ox = s.gx; s.oy = s.gy; s.vx = s.vy = 0; }
      // a group or a grid is one plate: its pieces don't tilt each on their own
      if (this.unit(s.id) === null && !s.cast && sway(s, ((s.vx + s.vy * 0.6) * this.k + (held ? this.handSpeed : 0)) * 1.8, s.long * this.k, RULES.clusterTilt, dt)) more = true;
      this.draw(s);
    }
    // the hand's speed counts for a moment only: no word from it means it's holding still
    this.handSpeed *= Math.exp(-dt * 14);
    this.ride();
    if (this.tied) this.moved();
    if (more) return true;
    if (!this.hand && this.busy) { this.end(); this.still(); }
    return false;
  }

  /** What's in a grid, drawn along with it. */
  private ride() {
    for (const r of this.riders.values()) {
      const g = this.spots.get(r.grid), off = !!g && (Math.abs(g.ox) > 0.005 || Math.abs(g.oy) > 0.005);
      if (off || r.drawn) r.node.style.transform = off ? `translate(${g.ox}px, ${g.oy}px)` : '';
      r.drawn = off;
    }
  }

  private draw(s: Spot) {
    const off = Math.abs(s.ox) > 0.005 || Math.abs(s.oy) > 0.005, turned = Math.abs(s.tilt) > 0.00005;
    if (!off && !turned) { if (s.drawn) { s.node.style.transform = ''; s.drawn = false; } return; }
    let turn = '';
    if (turned) {
      // about its own middle, also while it grows from the middle of all that's held
      const o = s.node.style.transformOrigin, [ax, ay] = o.includes('px') ? o.split(' ').map(parseFloat) : [NaN, NaN];
      const cx = Number.isNaN(ax) ? 0 : s.node.offsetWidth / 2 - ax, cy = Number.isNaN(ay) ? 0 : s.node.offsetHeight / 2 - ay;
      turn = cx || cy ? ` translate(${cx}px, ${cy}px) rotate(${s.tilt}rad) translate(${-cx}px, ${-cy}px)` : ` rotate(${s.tilt}rad)`;
    }
    s.node.style.transform = `translate(${s.ox}px, ${s.oy}px)${turn}`;
    s.drawn = true;
  }

  /** Everything where it belongs, now. */
  end() {
    this.loop.stop();
    this.busy = false;
    for (const s of [...this.spots.values(), ...this.riders.values()]) s.node.style.transform = '';
    this.spots.clear(); this.riders.clear();
    this.hand = null;
  }
}
