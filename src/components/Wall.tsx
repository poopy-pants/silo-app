/** Pictures as a wall: every one of them in endless repeating rows. Still until it's touched. The library is one, and so is an open stack. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Layer, Shape, Stage } from 'react-konva';
import type Konva from 'konva';
import { cameraFor, freeArea, listenWheel, Speed, stage } from '../camera';
import { Heart } from '../icons';
import { newDrawing, onImage } from '../images';
import { frames, spring } from '../motion';
import { aloft, around, type Near } from '../flight';
import { cornerAt, HEART_AT, paintHeart, paintTile } from '../paint';
import { lively } from '../poster';
import { RULES } from '../rules';
import { openImage, setFavorite, shownItems, useStore } from '../store';
import type { Item, Rect } from '../types';
import { planWall, type WallTile } from '../wall';
import { useSize } from './bits';
import { Hovering } from './Media';
import { openItemMenu, openTrashMenu } from './menus';

const H = RULES.wallRow;

/** The library's. */
export function Wall() {
  const view = useStore((s) => s.view);
  return <WallOf items={useStore(shownItems)} name={view} menu={(x, y, hit) => { if (hit) openItemMenu(x, y, [hit.id]); else if (view === 'trash') openTrashMenu(x, y); }} />;
}

/** The heart on the picture under the mouse: goes along with it, and likes it. */
function HeartOn({ id, where }: { id: string; where: () => Rect }) {
  const el = useRef<HTMLButtonElement>(null), asks = useRef(where), liked = useStore((s) => !!s.items[id]?.favorite);
  asks.current = where;
  useLayoutEffect(() => {
    let f = 0;
    const step = () => {
      const r = asks.current(), { size, in: inset } = HEART_AT;
      if (el.current) Object.assign(el.current.style, { transform: `translate(${r.x + r.w - inset - size}px, ${r.y + inset}px)`, visibility: r.w < 56 ? 'hidden' : '' });
      f = requestAnimationFrame(step);
    };
    step();
    return () => cancelAnimationFrame(f);
  }, []);
  return (
    <button ref={el} data-heart aria-pressed={liked} title={liked ? 'Liked (L)' : 'Like (L)'} aria-label={liked ? 'Unlike' : 'Like'} style={{ width: HEART_AT.size, height: HEART_AT.size }}
      onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); setFavorite([id], !liked); }}
      className="absolute left-0 top-0 z-[2] grid place-items-center rounded-full bg-black/60 text-white hover:bg-black/80"><Heart size={18 / 1.12} fill={liked ? 'currentColor' : 'none'} /></button>
  );
}

/** `name` is what its place is remembered by. `hearts`: they can be liked right here, and what's liked shows it. `open`: what a click does instead of opening it as the library does. */
export function WallOf({ items: given, name, hearts, open, menu }: { items: Item[]; name: string; hearts?: boolean; open?: (id: string) => void; menu?: (x: number, y: number, hit?: Near) => void }) {
  // laid out anew only for other pictures or other shapes: liking or tagging one moves nothing
  const shape = given.map((i) => `${i.id}|${i.w}|${i.h}|${i.colors}`).join();
  const items = useMemo(() => given, [shape]); // eslint-disable-line react-hooks/exhaustive-deps
  const G = useStore((s) => s.settings).gap;
  const size = useSize();
  const box = useRef<HTMLDivElement>(null);
  const layer = useRef<Konva.Layer>(null);
  const cam = useMemo(() => Object.assign(cameraFor(`${name}|wall`), { min: RULES.wallZoomMin }), [name]);

  const plan = useMemo(() => planWall(items, H, G), [items, G]);
  const latest = useRef(plan);
  latest.current = plan;

  /** The tiles of one row that cross x0..x1. */
  const walk = (r: number, x0: number, x1: number, f: (t: WallTile, x: number) => void) => {
    const n = plan.rows.length, P = plan.period;
    const row = plan.rows[((r % n) + n) % n];
    for (let base = (Math.floor(x0 / P) - 2) * P; base < x1; base += P) {
      for (const t of row) {
        const x = base + t.x;
        if (x > x1) break;
        if (x + t.w >= x0) f(t, x);
      }
    }
  };
  /** Everything within `m` px on screen of a box in the window. */
  const near = (b: Rect, m: number): Near[] => {
    const p = cam.toWorld(b.x - m, b.y - m), q = cam.toWorld(b.x + b.w + m, b.y + b.h + m), k = cam.k;
    const out: Near[] = [];
    if (!items.length) return out;
    for (let r = Math.floor((p.y - H) / (H + G)); r * (H + G) <= q.y; r++) {
      if (r * (H + G) + H < p.y) continue;
      walk(r, p.x, q.x, (t, x) => out.push({ id: t.i.id, key: `${r}|${x}`, box: { x: x * k + cam.x, y: r * (H + G) * k + cam.y, w: t.w * k, h: H * k } }));
    }
    return out;
  };
  const at = (px: number, py: number): Near | undefined => near({ x: px, y: py, w: 0, h: 0 }, 0)[0];

  // the tile under the mouse, and how far each lately touched one is still grown
  const under = useRef<string | null>(null);
  const all = useStore((s) => s.items);
  const opened = useStore((s) => !!s.preview);
  const [on, setOn] = useState<{ id: string; key: string; r: Rect } | null>(null); // what's under the mouse, for its heart
  const [over, setOver] = useState<{ id: string; key: string; r: Rect } | null>(null); // a PDF, video or GIF under the mouse
  const hot = useRef(new Map<string, { v: number; s: number }>());
  const motion = useMemo(() => frames((dt) => {
    let more = false;
    for (const [key, h] of hot.current) {
      const to = key === under.current ? 1 : 0;
      if (Math.abs(to - h.v) > 0.004) { [h.v, h.s] = spring(h.v, h.s, to, RULES.hoverSpring, dt); more = true; }
      else if (to) h.v = 1;
      else hot.current.delete(key);
    }
    layer.current?.batchDraw();
    return more;
  }), []);
  useEffect(() => () => motion.stop(), [motion]);
  const hover = (e: React.PointerEvent | null) => {
    const hit = e && !stage.gestureActive ? at(e.clientX, e.clientY) : undefined, key = hit?.key ?? null;
    if (key === under.current) return;
    under.current = key;
    const now = hit ? { id: hit.id, key: hit.key, r: { x: (hit.box.x - cam.x) / cam.k, y: (hit.box.y - cam.y) / cam.k, w: hit.box.w / cam.k, h: hit.box.h / cam.k } } : null;
    if (hearts) setOn(now);
    setOver(now && lively(all[now.id]) ? now : null);
    if (key && !hot.current.has(key)) hot.current.set(key, { v: 0, s: 0 });
    motion.wake();
  };

  useEffect(() => {
    const start = () => {
      const a = freeArea();
      cam.flyTo(a.x, a.y, 1);
    };
    if (!cam.ready) { cam.set(freeArea().x - 40, 0, 1); cam.ready = true; }
    Object.assign(stage, { cam, reset: start, fit: start, redraw: () => layer.current?.batchDraw() });
    const redraw = () => layer.current?.batchDraw();
    const off = [cam.on(redraw), onImage(redraw), listenWheel(box.current!, () => cam)];
    return () => { off.forEach((f) => f()); stage.cam = null; };
  }, [cam]);

  /** Where one is on screen, as much bigger as it is under the mouse. */
  const grown = ({ r, key }: { r: Rect; key: string }): Rect => {
    const g = RULES.hoverGrow * (hot.current.get(key)?.v ?? 0), k = cam.k;
    return { x: (r.x - r.w * g) * k + cam.x, y: (r.y - r.h * g) * k + cam.y, w: r.w * (1 + 2 * g) * k, h: r.h * (1 + 2 * g) * k };
  };
  // other pictures now: what was under the mouse may not be there any more
  useEffect(() => { under.current = null; setOn(null); setOver(null); }, [plan]);

  const down = (e: React.PointerEvent) => {
    if (e.button === 2) return;
    (document.activeElement as HTMLElement | null)?.blur();
    cam.stop();
    const speed = new Speed();
    let { clientX: x, clientY: y } = e, moved = 0;
    const still = e.button === 0 && !stage.space;
    stage.gestureActive = true;
    const move = (m: PointerEvent) => {
      moved += Math.abs(m.clientX - x) + Math.abs(m.clientY - y);
      cam.set(cam.x + m.clientX - x, cam.y + m.clientY - y);
      x = m.clientX; y = m.clientY;
      speed.add(x, y);
    };
    const up = (u: PointerEvent) => {
      stage.gestureActive = false;
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      if (moved > 4 || !still) { const v = speed.get(); return cam.glide(v.x, v.y); }
      const hit = at(u.clientX, u.clientY);
      if (!hit) return;
      if (open) return open(hit.id);
      const opened = [hit, ...around(hit.key, hit.box, near({ x: 0, y: 0, w: innerWidth, h: innerHeight }, 0))];
      openImage(hit.id, hit.box, {
        key: hit.key, near: opened.slice(1), redraw: stage.redraw,
        where: (key) => (latest.current === plan ? opened.find((o) => o.key === key)?.box ?? null : null),
      });
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  };

  return (
    <div
      ref={box}
      data-canvas="wall"
      className="fade absolute inset-0 touch-none"
      onPointerDown={down}
      onPointerMove={hover}
      onPointerLeave={() => hover(null)}
      onMouseDown={(e) => e.preventDefault()}
      onContextMenu={(e) => { e.preventDefault(); menu?.(e.clientX, e.clientY, at(e.clientX, e.clientY)); }}
    >
      <Stage width={size.w} height={size.h} listening={false}>
        <Layer ref={layer} listening={false}>
          <Shape
            listening={false}
            sceneFunc={(kc) => {
              if (!items.length) return;
              newDrawing();
              const c = kc._context as CanvasRenderingContext2D;
              const v = cam.view(), k = cam.k;
              const x1 = v.x + v.w, y1 = v.y + v.h;
              const later: (() => void)[] = [];
              c.save();
              c.translate(cam.x, cam.y);
              c.scale(k, k);
              for (let r = Math.floor(v.y / (H + G)); r * (H + G) < y1; r++) {
                const y = r * (H + G);
                walk(r, v.x, x1, (t, x) => {
                  if (aloft.size && aloft.has(`${r}|${x}`)) return;
                  const round = cornerAt(RULES.wallCorner, t.w, H, k);
                  const lit = hot.current.size ? hot.current.get(`${r}|${x}`)?.v ?? 0 : 0;
                  const i = all[t.i.id] ?? t.i, tile = (x: number, y: number, w: number, h: number) => { paintTile(c, i, x, y, w, h, k, round); if (hearts && i.favorite) paintHeart(c, x, y, w, k); };
                  if (!lit) return tile(x, y, t.w, H);
                  const m = RULES.hoverGrow * lit, mx = t.w * m, my = H * m;
                  later.push(() => tile(x - mx, y - my, t.w + 2 * mx, H + 2 * my));
                });
              }
              later.forEach((f) => f());
              c.restore();
            }}
          />
        </Layer>
      </Stage>
      {over && !opened && all[over.id] && !all[over.id].missing && <Hovering key={over.key} item={all[over.id]} where={() => ({ ...grown(over), r: cornerAt(RULES.wallCorner, over.r.w, over.r.h, cam.k) * cam.k })} />}
      {on && hearts && all[on.id] && <HeartOn key={on.key} id={on.id} where={() => grown(on)} />}
    </div>
  );
}
