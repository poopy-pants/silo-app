/** Where the canvas is looking. Positions on screen = positions on the board * k + (x, y). */
import { useEffect, useReducer } from 'react';
import { clamp } from './geometry';
import { INSPECTOR, RULES, SIDEBAR } from './rules';
import { keep, pref, useStore } from './store';
import type { Rect } from './types';

const easeOut = (t: number) => 1 - (1 - t) ** 3;
const easeBoth = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);

export class Camera {
  x = 0;
  y = 0;
  k = 1;
  ready = false;
  /** how far it zooms out and in */
  min: number = RULES.zoomMin;
  max: number = RULES.zoomMax;
  /** keeps a bounded canvas from being lost off screen */
  limit: ((c: Camera) => void) | null = null;
  private subs = new Set<() => void>();
  private raf = 0;
  private zoom: { k: number; px: number; py: number } | null = null;
  private slide: { x: number; y: number } | null = null;

  on(cb: () => void) {
    this.subs.add(cb);
    return () => void this.subs.delete(cb);
  }
  set(x: number, y: number, k = this.k) {
    this.x = x;
    this.y = y;
    this.k = clamp(k, this.min, this.max);
    this.limit?.(this);
    this.subs.forEach((s) => s());
  }
  stop() {
    cancelAnimationFrame(this.raf);
    this.zoom = this.slide = null;
  }
  /** Each frame until `step` says it's there; `f` is the share of what's left to cover this frame. */
  private follow(step: (f: number) => boolean) {
    let last = performance.now();
    const run = () => {
      const t = performance.now();
      const f = 1 - Math.exp(-Math.min(40, t - last) / RULES.zoomMs);
      last = t;
      if (!step(f)) this.raf = requestAnimationFrame(run);
    };
    this.raf = requestAnimationFrame(run);
  }
  panBy(dx: number, dy: number) {
    const rest = this.slide ?? { x: 0, y: 0 };
    this.stop();
    this.set(this.x + dx + rest.x, this.y + dy + rest.y);
  }
  /** For the clicks of a mouse wheel: they add up into one continuous movement. */
  panSoft(dx: number, dy: number) {
    if (this.slide) {
      this.slide.x += dx;
      this.slide.y += dy;
      return;
    }
    this.stop();
    const s = (this.slide = { x: dx, y: dy });
    this.follow((f) => {
      const done = Math.abs(s.x) + Math.abs(s.y) < 0.5;
      const mx = s.x * (done ? 1 : f), my = s.y * (done ? 1 : f);
      s.x -= mx;
      s.y -= my;
      this.set(this.x + mx, this.y + my);
      if (done) this.slide = null;
      return done;
    });
  }
  private about(px: number, py: number, k: number) {
    k = clamp(k, this.min, this.max);
    this.set(px - ((px - this.x) / this.k) * k, py - ((py - this.y) / this.k) * k, k);
  }
  /** Immediate zoom that keeps the point under the cursor still. */
  zoomTo(px: number, py: number, k: number) {
    this.stop();
    this.about(px, py, k);
  }
  /** The same, but eased: wheel steps add up into one continuous movement. */
  zoomBy(px: number, py: number, factor: number) {
    this.zoomSoft(px, py, (this.zoom?.k ?? this.k) * factor);
  }
  zoomSoft(px: number, py: number, to: number) {
    const k = clamp(to, this.min, this.max);
    if (this.zoom) {
      this.zoom = { k, px, py };
      return;
    }
    this.stop();
    this.zoom = { k, px, py };
    this.follow((f) => {
      const z = this.zoom!;
      const done = Math.abs(Math.log(z.k / this.k)) < 0.0015;
      this.about(z.px, z.py, done ? z.k : this.k * (z.k / this.k) ** f);
      if (done) this.zoom = null;
      return done;
    });
  }
  private tween(ms: number, ease: (t: number) => number, f: (t: number) => void) {
    this.stop();
    const t0 = performance.now();
    const step = () => {
      const t = Math.min(1, (performance.now() - t0) / ms);
      f(ease(t));
      if (t < 1) this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }
  /** Letting go of a pan: a short ease-out that starts at the speed the hand had (px per ms). */
  glide(vx: number, vy: number) {
    if (Math.hypot(vx, vy) < 0.05) return;
    const dx = (vx * RULES.glideMs) / 3, dy = (vy * RULES.glideMs) / 3;
    const { x, y } = this;
    this.tween(RULES.glideMs, easeOut, (t) => this.set(x + dx * t, y + dy * t));
  }
  flyTo(x: number, y: number, k: number, ms = 480) {
    const from = { x: this.x, y: this.y, k: this.k };
    k = clamp(k, this.min, this.max);
    this.tween(ms, easeBoth, (t) => this.set(from.x + (x - from.x) * t, from.y + (y - from.y) * t, from.k + (k - from.k) * t));
  }
  toWorld(px: number, py: number) {
    return { x: (px - this.x) / this.k, y: (py - this.y) / this.k };
  }
  /** The part of the board the window shows. */
  view(): Rect {
    return { x: -this.x / this.k, y: -this.y / this.k, w: innerWidth / this.k, h: innerHeight / this.k };
  }
}

/** The free part of the window between the panels. */
export function freeArea(): Rect {
  const s = useStore.getState();
  const l = s.sidebar ? SIDEBAR : 0;
  const r = s.inspector && !s.settings.infoOnlyOpen ? INSPECTOR + 12 : 0;
  return { x: l, y: 64, w: Math.max(200, innerWidth - l - r), h: Math.max(200, innerHeight - 64 - 64) };
}
export function fitRect(r: Rect, max = 1) {
  const a = freeArea();
  const k = clamp(Math.min((a.w - 48) / Math.max(1, r.w), (a.h - 24) / Math.max(1, r.h)), RULES.zoomMin, max);
  return { k, x: a.x + a.w / 2 - (r.x + r.w / 2) * k, y: a.y + a.h / 2 - (r.y + r.h / 2) * k };
}

/** How far in and where each canvas was, from one time Silo is open to the next: the middle of the window, on the board. */
interface Look { x: number; y: number; k: number }
let looks: Record<string, Look> | null = null;
let keeping = 0;
export function keepCameras() {
  clearTimeout(keeping);
  if (looks) keep('cameras', looks);
}
function rememberLook(key: string, c: Camera) {
  if (!c.ready || !looks) return;
  const { x, y } = c.toWorld(innerWidth / 2, innerHeight / 2);
  delete looks[key]; // the one that moved last goes to the end
  looks[key] = { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, k: +c.k.toFixed(4) };
  const all = Object.keys(looks);
  if (all.length > 150) delete looks[all[0]];
  clearTimeout(keeping);
  keeping = window.setTimeout(keepCameras, 300);
}
/** As if Silo had been closed and opened again. */
export const dropCameras = () => cams.clear();

const cams = new Map<string, Camera>();
export function cameraFor(view: string) {
  const key = `${useStore.getState().info?.libraryPath}|${view}`;
  let c = cams.get(key);
  if (!c) {
    cams.set(key, (c = new Camera()));
    const mine = c;
    looks ??= useStore.getState().info?.mode === 'normal' ? pref<Record<string, Look>>('cameras', {}) : {};
    const was = looks[key];
    if (was && [was.x, was.y, was.k].every(Number.isFinite)) {
      mine.set(innerWidth / 2 - was.x * was.k, innerHeight / 2 - was.y * was.k, was.k);
      mine.ready = true;
    }
    mine.on(() => rememberLook(key, mine));
  }
  return c;
}

/** The canvas on screen, for the toolbar, the shortcuts and drops. */
export const stage: { cam: Camera | null; fit: () => void; reset: () => void; gestureActive: boolean; space: boolean; redraw: () => void; where: (id: string) => Rect | null } = {
  cam: null, fit: () => {}, reset: () => {}, gestureActive: false, space: false, redraw: () => {}, where: () => null,
};

/** Re-renders on every camera movement; for small overlays only. */
export function useCam(cam: Camera) {
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => cam.on(tick), [cam]);
  return cam;
}

export type Zoomable = Pick<Camera, 'k' | 'zoomBy' | 'zoomTo' | 'panBy'> & Partial<Pick<Camera, 'panSoft'>>;

/** A real mouse wheel moves in clicks; a trackpad is smooth already. */
function clicks(e: WheelEvent) {
  const n = (e as WheelEvent & { wheelDelta?: number }).wheelDelta ?? 0;
  return e.deltaMode === 1 || (n !== 0 && n % 120 === 0);
}

/** Cmd or Ctrl with the wheel (and trackpad pinches, which arrive as Ctrl+wheel): how much to zoom. */
export function wheelZoom(e: WheelEvent) {
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1;
  const d = (e.deltaY || e.deltaX) * unit; // Shift turns the wheel sideways
  let s = Math.min(0.01 * Math.abs(d), 0.08 + 0.0027 * Math.min(Math.abs(d), 60));
  // a slow click of a real mouse wheel can report next to nothing, so every click counts
  if (clicks(e)) s = Math.max(s, 0.12);
  return Math.exp(-Math.sign(d) * s);
}

/** Whether turning the wheel zooms. A pinch looks like the wheel with Ctrl held. */
export const zooms = (e: WheelEvent) => e.ctrlKey || (e.metaKey && useStore.getState().settings.scrollZoom);

/** Wheel, trackpad and pinch. Returns the cleanup. */
export function listenWheel(el: HTMLElement, cam: () => Zoomable) {
  const wheel = (e: WheelEvent) => {
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1;
    const dx = e.deltaX * unit, dy = e.deltaY * unit;
    if (zooms(e)) cam().zoomBy(e.clientX, e.clientY, wheelZoom(e));
    else {
      const c = cam(), [mx, my] = e.shiftKey && !dx ? [-dy, 0] : [-dx, -dy];
      if (c.panSoft && clicks(e)) c.panSoft(mx, my);
      else c.panBy(mx, my);
    }
  };
  let k0 = 1;
  type Pinch = UIEvent & { scale: number; clientX: number; clientY: number };
  const pinchStart = (e: Event) => { e.preventDefault(); k0 = cam().k; };
  const pinch = (e: Event) => {
    e.preventDefault();
    const p = e as Pinch;
    cam().zoomTo(p.clientX, p.clientY, k0 * p.scale);
  };
  el.addEventListener('wheel', wheel, { passive: false });
  el.addEventListener('gesturestart', pinchStart);
  el.addEventListener('gesturechange', pinch);
  return () => {
    el.removeEventListener('wheel', wheel);
    el.removeEventListener('gesturestart', pinchStart);
    el.removeEventListener('gesturechange', pinch);
  };
}

/** Speed of the last few pointer moves, in px per ms. */
export class Speed {
  private pts: { x: number; y: number; t: number }[] = [];
  add(x: number, y: number) {
    const t = performance.now();
    this.pts.push({ x, y, t });
    while (this.pts.length > 2 && t - this.pts[0].t > 80) this.pts.shift();
  }
  get() {
    const a = this.pts[0], b = this.pts.at(-1);
    if (!a || !b || b.t - a.t < 8 || performance.now() - b.t > 90) return { x: 0, y: 0 };
    return { x: (b.x - a.x) / (b.t - a.t), y: (b.y - a.y) / (b.t - a.t) };
  }
}
