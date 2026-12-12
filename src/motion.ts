/** The one way things move: a spring that sets off gently, arrives gently and never bounces. Only its tilt wiggles. */
import { RULES } from './rules';
import type { Rect } from './types';

/** How much of it the person wants, from Settings. */
export const feel = { calm: false, wiggle: true };

/** One step of a critically damped spring. Returns the new [position, speed]; smooth even if the goal moves mid-way. */
export function spring(x: number, v: number, to: number, stiffness: number, dt: number): [number, number] {
  if (feel.calm) return [to, 0];
  const d = x - to, e = Math.exp(-stiffness * dt), n = (v + stiffness * d) * dt;
  return [to + (d + n) * e, (v - stiffness * n) * e];
}

export interface Moving extends Rect { vx: number; vy: number; vw: number; vh: number }
export const resting = (r: Rect): Moving => ({ x: r.x, y: r.y, w: r.w, h: r.h, vx: 0, vy: 0, vw: 0, vh: 0 });

/** Moves a box towards its goal. True while it's still on the way. `fine`: a distance too small to see. */
export function chase(s: Moving, to: Rect, stiffness: number, dt: number, fine: number) {
  const left = Math.abs(to.x - s.x) + Math.abs(to.y - s.y) + Math.abs(to.w - s.w) + Math.abs(to.h - s.h);
  const speed = Math.abs(s.vx) + Math.abs(s.vy) + Math.abs(s.vw) + Math.abs(s.vh);
  if (feel.calm || (left < fine && speed < fine * 20)) {
    Object.assign(s, resting(to));
    return false;
  }
  [s.x, s.vx] = spring(s.x, s.vx, to.x, stiffness, dt);
  [s.y, s.vy] = spring(s.y, s.vy, to.y, stiffness, dt);
  [s.w, s.vw] = spring(s.w, s.vw, to.w, stiffness, dt);
  [s.h, s.vh] = spring(s.h, s.vh, to.h, stiffness, dt);
  return true;
}

/** How far something is tilted, and how fast that changes. */
export interface Sway { tilt: number; vt: number }
export const upright = (): Sway => ({ tilt: 0, vt: 0 });
/**
 * What's moving leans into it, and wiggles a little as it comes to rest. `speed`: px per second on screen, sideways
 * first; `long`: its longer side on screen; `most`: the furthest it may lean. True while it's not upright yet.
 */
export function sway(s: Sway, speed: number, long: number, most: number, dt: number): boolean {
  if (feel.calm || !feel.wiggle) { s.tilt = s.vt = 0; return false; }
  // the bigger it is the less it takes to see it
  const top = Math.min(most, RULES.wiggleEdge / Math.max(1, long / 2));
  const to = Math.max(-top, Math.min(top, speed * RULES.wigglePer));
  const w = RULES.wiggleSpring;
  s.vt += ((to - s.tilt) * w * w - 2 * RULES.wiggleFade * w * s.vt) * dt;
  s.tilt += s.vt * dt;
  if (Math.abs(to) < 0.0006 && Math.abs(s.tilt) < 0.0006 && Math.abs(s.vt) < 0.01) { s.tilt = s.vt = 0; return false; }
  return true;
}

/** Runs `step(seconds)` every frame until it returns false; `wake` sets it going (again). */
export function frames(step: (dt: number) => boolean) {
  let raf = 0, last = 0;
  const run = (t: number) => {
    const dt = last ? Math.min(0.034, Math.max(0.001, (t - last) / 1000)) : 1 / 60;
    last = t;
    raf = step(dt) ? requestAnimationFrame(run) : 0;
    if (!raf) last = 0;
  };
  return {
    wake: () => { if (!raf) raf = requestAnimationFrame(run); },
    stop: () => { cancelAnimationFrame(raf); raf = 0; last = 0; },
  };
}
