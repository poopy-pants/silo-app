/** The freeform board behind Canvas: images and text on one Konva stage. */
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type Konva from 'konva';
import { Group as KGroup, Layer, Rect as KRect, Shape, Stage, Text as KText } from 'react-konva';
import { cameraFor, fitRect, freeArea, listenWheel, Speed, stage, useCam, type Camera } from '../camera';
import { Carry } from '../carry';
import { clamp, docBounds, FONT, grow, inside, overlaps, textRect, uid } from '../geometry';
import { newDrawing, onImage } from '../images';
import { ink, look } from '../look';
import { aloft, around, type Near } from '../flight';
import { chase, frames, resting, spring, sway, upright, type Moving, type Sway } from '../motion';
import { inOrder, Magnet, neat, pilesOf } from '../piles';
import { cornerAt, paintRing, paintTile } from '../paint';
import { lively } from '../poster';
import { RULES } from '../rules';
import { commitDoc, docKey, docOf, dropOn, layoutMissing, openImage, patchText, select, showDoc, shownItems, toggle, topZ, useStore } from '../store';
import type { Doc, Placed, Rect, TextNode } from '../types';
import { Ghost, useSize, type Carried } from './bits';
import { Hovering } from './Media';
import { openItemMenu, openTrashMenu } from './menus';
import { TextBar } from './TextBar';

/** A picture as it's drawn this instant. `ox, oy`: its lean from the hand, `lift`: how far off the board, `seen`: how far faded in, `hot`: how far grown under the mouse. */
type Spot = Moving & Sway & { ox: number; oy: number; vox: number; voy: number; lift: number; vl: number; seen: number; vs: number; hot: number; vh2: number };
/** What's going on while something is held. */
interface Grip { hand: Record<string, Rect>; places: Record<string, Rect>; lean: Record<string, { x: number; y: number }>; lifts: boolean; aside: boolean; tick: () => void }

/** The board with pictures at new places (and sizes). */
function moveTo(doc: Doc, rects: Record<string, Rect>): Doc {
  const items = { ...doc.items };
  for (const [id, { x, y, w, h }] of Object.entries(rects)) items[id] = { ...items[id], x, y, w, h };
  return { ...doc, items };
}

// ---------------------------------------------------------------- what gets drawn

const TextShape = memo(function TextShape({ t, k, picked, ring, color }: { t: TextNode; k: number; picked: boolean; ring: string; color: string }) {
  const r = textRect(t);
  const pad = 6 / k;
  return (
    <KGroup x={t.x} y={t.y}>
      <KText text={t.text} fontSize={t.size} fontFamily={FONT} lineHeight={1.25} fill={color}
        fontStyle={`${t.italic ? 'italic ' : ''}${t.bold ? 'bold' : 'normal'}`} perfectDrawEnabled={false} />
      {picked && <KRect x={-pad} y={-pad} width={r.w + 2 * pad} height={r.h + 2 * pad} cornerRadius={6 / k} stroke={ring} strokeWidth={1.5} strokeScaleEnabled={false} opacity={0.8} />}
    </KGroup>
  );
});

// ---------------------------------------------------------------- the board

export function Board() {
  const key = useStore((s) => docKey(s.view));
  const doc = useStore((s) => docOf(s, key));
  const shown = useStore(shownItems);
  const items = useStore((s) => s.items);
  const selection = useStore((s) => s.selection);
  const tool = useStore((s) => s.tool);
  const editing = useStore((s) => s.editing);
  useStore((s) => s.accent); // drawn again when the highlight colour changes
  const set = useStore((s) => s.settings); // …or anything in Settings
  const size = useSize();
  const cam = useMemo(() => cameraFor(`${key}|canvas`), [key]);

  const box = useRef<HTMLDivElement>(null);
  const world = useRef<Konva.Group>(null);
  // where each picture is drawn right now: gliding to its place, or exactly under the hand
  const spots = useRef(new Map<string, Spot>());
  const grip = useRef<Grip | null>(null);
  const exact = useRef<string | null>(null); // the one being resized
  const under = useRef<string | null>(null); // the one under the mouse
  const [live, setLive] = useState<Set<string> | null>(null);
  const [over, setOver] = useState<string | null>(null); // a PDF, video or GIF under the mouse
  const opened = useStore((s) => !!s.preview);
  const [ghost, setGhost] = useState<Carried | null>(null);
  const [marquee, setMarquee] = useState<Rect | null>(null);
  // what's drawn: the window plus half a window around it, refreshed as the camera leaves it
  const [win, setWin] = useState<{ r: Rect; k: number }>(() => ({ r: { x: -2000, y: -2000, w: 4000, h: 4000 }, k: 1 }));

  const shownIds = useMemo(() => new Set(shown.map((i) => i.id)), [shown]);
  const picked = useMemo(() => new Set(selection), [selection]);

  useEffect(() => layoutMissing(key, shown), [key, shown, doc.items]);

  // ---- camera
  const hasContent = Object.keys(doc.items).length + Object.keys(doc.texts).length > 0;
  useEffect(() => {
    if (cam.ready) return;
    const b = docBounds(docOf(useStore.getState(), key), shownIds);
    const f = b ? fitRect(b) : fitRect({ x: -400, y: -300, w: 800, h: 600 });
    cam.set(f.x, f.y, f.k);
    if (hasContent) cam.ready = true;
  }, [cam, key, hasContent, shownIds]);

  useEffect(() => {
    cam.limit = (c) => {
      const b = docBounds(docOf(useStore.getState(), key));
      if (!b) return;
      const a = freeArea(), keep = RULES.canvasKeepVisible;
      c.x = clamp(c.x, a.x + keep - (b.x + b.w) * c.k, a.x + a.w - keep - b.x * c.k);
      c.y = clamp(c.y, a.y + keep - (b.y + b.h) * c.k, a.y + a.h - keep - b.y * c.k);
    };
    const apply = () => {
      world.current?.position({ x: cam.x, y: cam.y });
      world.current?.scale({ x: cam.k, y: cam.k });
      const v = cam.view();
      setWin((w) => {
        const ok = v.x >= w.r.x && v.y >= w.r.y && v.x + v.w <= w.r.x + w.r.w && v.y + v.h <= w.r.y + w.r.h;
        if (ok && cam.k / w.k < 1.12 && cam.k / w.k > 0.89) return w;
        return { r: grow(v, Math.max(v.w, v.h) * 0.35), k: cam.k };
      });
    };
    apply();
    const fit = () => {
      const b = docBounds(docOf(useStore.getState(), key), new Set(shownItems(useStore.getState()).map((i) => i.id)));
      const f = fitRect(b ?? { x: -400, y: -300, w: 800, h: 600 });
      cam.flyTo(f.x, f.y, f.k);
    };
    Object.assign(stage, { cam, fit, reset: fit, where: onScreen, redraw: () => world.current?.getLayer()?.batchDraw() });
    const off = [cam.on(apply), onImage(() => stage.redraw()), listenWheel(box.current!, () => cam)];
    return () => { off.forEach((f) => f()); cam.stop(); if (stage.cam === cam) stage.cam = null; };
  }, [cam, key, size.w, size.h]);

  // ---- finding what's under the pointer
  const nodeAt = (x: number, y: number) => {
    const d = docOf(useStore.getState(), key);
    // words always sit above pictures
    const text = Object.values(d.texts).sort((a, b) => b.z - a.z).find((t) => inside(textRect(t), x, y));
    if (text) return text.id;
    let top: Placed | null = null;
    for (const p of Object.values(d.items)) if (shownIds.has(p.itemId) && inside(p, x, y) && (!top || p.z > top.z)) top = p;
    return top?.itemId ?? null;
  };
  const onBoard = (d: Doc) => Object.values(d.items).filter((p) => shownIds.has(p.itemId));
  /** Where a picture is in the window, for flying out of it. */
  const onScreen = (id: string): Rect | null => {
    const s = spots.current.get(id);
    return s ? { x: s.x * cam.k + cam.x, y: s.y * cam.k + cam.y, w: s.w * cam.k, h: s.h * cam.k } : null;
  };
  const open = (id: string) => {
    const from = onScreen(id);
    if (!from) return openImage(id);
    const all: Near[] = [];
    for (const p of pictures) { const box = onScreen(p.itemId); if (box) all.push({ key: p.itemId, id: p.itemId, box }); }
    openImage(id, from, { key: id, near: around(id, from, all), where: onScreen, redraw: stage.redraw });
  };
  const single = selection.length === 1 ? doc.items[selection[0]] : undefined;
  const corners = (p: Rect) => [[0, 0], [1, 0], [0, 1], [1, 1]].map(([cx, cy]) => ({ cx, cy, x: p.x + cx * p.w, y: p.y + cy * p.h }));

  // ---- gestures
  const gesture = (onMove: (e: PointerEvent) => void, onUp: (e: PointerEvent) => void) => {
    stage.gestureActive = true;
    const up = (e: PointerEvent) => {
      stage.gestureActive = false;
      removeEventListener('pointermove', onMove);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
      onUp(e);
    };
    addEventListener('pointermove', onMove);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  };

  const pan = (e: React.PointerEvent) => {
    cam.stop();
    const speed = new Speed();
    let { clientX: x, clientY: y } = e;
    if (box.current) box.current.style.cursor = 'grabbing';
    gesture((m) => {
      cam.set(cam.x + m.clientX - x, cam.y + m.clientY - y);
      x = m.clientX; y = m.clientY;
      speed.add(x, y);
    }, () => {
      if (box.current) box.current.style.cursor = '';
      const v = speed.get();
      cam.glide(v.x, v.y);
    });
  };

  const resize = (e: React.PointerEvent, p: Placed, c: { cx: number; cy: number }) => {
    const start = docOf(useStore.getState(), key);
    const pile = pilesOf(onBoard(start)).find((l) => l.some((q) => q.itemId === p.itemId)) ?? [];
    const ax = c.cx ? p.x : p.x + p.w, ay = c.cy ? p.y : p.y + p.h, aspect = p.w / p.h;
    exact.current = p.itemId;
    gesture((m) => {
      const q = cam.toWorld(m.clientX, m.clientY);
      const w = Math.max(24, Math.max(Math.abs(q.x - ax), Math.abs(q.y - ay) * aspect)), h = w / aspect;
      showDoc(key, { ...start, items: { ...start.items, [p.itemId]: { ...p, w, h, x: c.cx ? ax : ax - w, y: c.cy ? ay : ay - h } } });
    }, () => {
      exact.current = null;
      const now = docOf(useStore.getState(), key);
      if (now === start) return;
      // the rest of its pile makes room for the new size
      const rects = pile.length > 1 ? neat(pile, inOrder(pile).map((q) => now.items[q.itemId])) : {};
      commitDoc(key, moveTo(now, rects), start);
    });
  };

  const drag = (e: React.PointerEvent, ids: string[], grabbed: string, onClick: () => void) => {
    const start = docOf(useStore.getState(), key);
    const from = cam.toWorld(e.clientX, e.clientY);
    const sx = e.clientX, sy = e.clientY;
    const speed = new Speed();
    const moving = new Set(ids);
    const z0 = topZ(start);
    const words = ids.some((id) => start.texts[id]);
    const pics = ids.filter((id) => start.items[id]), carry = new Carry();
    let magnet: Magnet | null = null, began = false, px = sx, py = sy;

    /** The board with the held things where the hand has them. */
    const carried = (): Doc => {
      const q = cam.toWorld(px, py);
      const dx = q.x - from.x, dy = q.y - from.y;
      let z = z0;
      const d: Doc = { items: { ...start.items }, texts: { ...start.texts } };
      for (const id of ids) {
        const p = start.items[id], t = start.texts[id];
        if (p) d.items[id] = { ...p, x: p.x + dx, y: p.y + dy, z: ++z };
        else if (t) d.texts[id] = { ...t, x: t.x + dx, y: t.y + dy, z: ++z };
      }
      return d;
    };
    /** Once a frame: follow the hand, and let the piles around it react. Pictures aren't stored until it lets go. */
    const tick = () => {
      const g = grip.current!, d = carried();
      for (const id of ids) if (d.items[id]) g.hand[id] = d.items[id];
      if (words) showDoc(key, { ...d, items: start.items });
      // on its way to the sidebar, nothing on the canvas stirs
      if (g.aside) { g.places = {}; g.lean = {}; return; }
      if (!magnet) return;
      const v = speed.get();
      const { places, slots } = magnet.move({ ...g.hand }, 1 / cam.k, Math.hypot(v.x, v.y) > RULES.fastPull, performance.now());
      g.places = places;
      // held pictures lean a little towards the place that's waiting for them
      g.lean = {};
      const most = RULES.magnetMax / cam.k;
      for (const [id, to] of Object.entries(slots ?? {})) {
        const x = (to.x - g.hand[id].x) * RULES.magnet, y = (to.y - g.hand[id].y) * RULES.magnet;
        const n = Math.min(1, most / (Math.hypot(x, y) || 1));
        g.lean[id] = { x: x * n, y: y * n };
      }
    };

    gesture((m) => {
      speed.add(m.clientX, m.clientY);
      px = m.clientX; py = m.clientY;
      if (began && pics.length) {
        const aside = carry.move(px, py);
        grip.current!.aside = aside;
        setGhost(aside ? { x: px, y: py, n: pics.length, id: start.items[grabbed] ? grabbed : pics[0] } : null);
      }
      if (began || Math.hypot(px - sx, py - sy) < 4) return;
      began = true;
      select(ids); // what's dragged is highlighted, and stays so
      if (start.items[grabbed]) magnet = new Magnet(onBoard(start), moving, grabbed);
      // picked up from wherever it's drawn right now, even half-way through a glide
      for (const id of ids) {
        const s = spots.current.get(id), p = start.items[id];
        if (s && p) Object.assign(s, { ox: s.x - p.x, oy: s.y - p.y, vox: 0, voy: 0 });
      }
      grip.current = { hand: {}, places: {}, lean: {}, lifts: moving.size <= 12, aside: false, tick };
      setLive(moving);
      motion.wake();
    }, (u) => {
      if (!began) return onClick();
      const place = carry.end();
      if (grip.current?.aside) {
        // let go over the sidebar: on to where it was dropped, or back to where it was
        grip.current = null;
        setLive(null);
        setGhost(null);
        if (words) showDoc(key, start);
        if (place) dropOn(place, pics, u.altKey);
        return motion.wake();
      }
      tick();
      grip.current = null;
      setLive(null);
      const landed = magnet ? moveTo(carried(), magnet.drop(1 / cam.k)) : carried();
      commitDoc(key, landed, start);
      // it keeps the speed it was let go with, as far as that carries it the right way
      const v = speed.get();
      for (const id of ids) {
        const s = spots.current.get(id), to = landed.items[id];
        if (!s || !to) continue;
        const dx = to.x - s.x, dy = to.y - s.y, far = Math.hypot(dx, dy) || 1;
        const along = clamp(((v.x * dx + v.y * dy) / far) * (1000 / cam.k), 0, far * RULES.glideSpring * 0.8) / far;
        s.vx = dx * along;
        s.vy = dy * along;
      }
      motion.wake();
    });
  };

  /** The mouse is over the board (or, with null, has left it). */
  const hover = (e: React.PointerEvent | null) => {
    if (stage.gestureActive) return;
    let id: string | null = null, cursor = '';
    if (e && tool === 'select') {
      const q = cam.toWorld(e.clientX, e.clientY);
      const c = single && corners(single).find((c) => Math.hypot((c.x - q.x) * cam.k, (c.y - q.y) * cam.k) < 9);
      if (c) cursor = c.cx === c.cy ? 'nwse-resize' : 'nesw-resize';
      const n = nodeAt(q.x, q.y);
      if (n && doc.items[n]) id = n;
    }
    if (box.current) box.current.style.cursor = cursor;
    if (id === under.current) return;
    under.current = id;
    setOver(id && lively(items[id]) ? id : null);
    motion.wake();
  };

  const down = (e: React.PointerEvent) => {
    if (e.button === 2) return;
    if (useStore.getState().menu) return;
    if (editing) { (document.activeElement as HTMLElement | null)?.blur(); if (tool === 'select') return; }
    (document.activeElement as HTMLElement | null)?.blur();
    const q = cam.toWorld(e.clientX, e.clientY);
    if (e.button === 1 || stage.space) return pan(e);
    if (tool === 'text') {
      const hit = docOf(useStore.getState(), key).texts[nodeAt(q.x, q.y) ?? ''];
      return hit ? startEditing(key, hit.id) : addText(key, q.x, q.y);
    }
    if (single) {
      const c = corners(single).find((c) => Math.hypot((c.x - q.x) * cam.k, (c.y - q.y) * cam.k) < 9);
      if (c) return resize(e, single, c);
    }
    const add = e.shiftKey || e.metaKey || e.ctrlKey;
    const id = nodeAt(q.x, q.y);
    if (id) {
      if (add) return toggle(id);
      const text = !!doc.texts[id];
      const keep = selection.includes(id);
      if (!keep) select(text ? [id] : []);
      let ids = keep ? selection.filter((s) => doc.items[s] || doc.texts[s]) : [id];
      if (e.altKey && !text) ids = pilesOf(onBoard(doc)).find((l) => l.some((p) => p.itemId === id))?.map((p) => p.itemId) ?? ids;
      return drag(e, ids, id, () => (text || !set.oneClick ? select([id]) : open(id)));
    }
    const before = add ? selection : [];
    if (!add) select([]);
    gesture((m) => {
      const p = cam.toWorld(m.clientX, m.clientY);
      const r = { x: Math.min(q.x, p.x), y: Math.min(q.y, p.y), w: Math.abs(p.x - q.x), h: Math.abs(p.y - q.y) };
      setMarquee(r);
      const d = docOf(useStore.getState(), key);
      const hits = [
        ...Object.values(d.items).filter((n) => shownIds.has(n.itemId) && overlaps(n, r)).map((n) => n.itemId),
        ...Object.values(d.texts).filter((t) => overlaps(textRect(t), r)).map((t) => t.id),
      ];
      select([...new Set([...before, ...hits])]);
    }, () => setMarquee(null));
  };

  const pictures = useMemo(
    () => Object.values(doc.items).filter((p) => shownIds.has(p.itemId) && items[p.itemId]).sort((a, b) => a.z - b.z),
    [doc.items, shownIds, items],
  );

  // pictures glide to new places instead of jumping there
  const drawn = useRef(pictures);
  const motion = useMemo(() => frames((dt) => {
    const g = grip.current, fine = 0.3 / cam.k, quick = RULES.handSpring;
    g?.tick();
    let more = !!g;
    for (const p of drawn.current) {
      const s = spots.current.get(p.itemId);
      if (!s) continue;
      const hand = g?.hand[p.itemId], x0 = s.x, y0 = s.y;
      if (hand) {
        const lean = g!.lean[p.itemId];
        [s.ox, s.vox] = spring(s.ox, s.vox, lean?.x ?? 0, quick, dt);
        [s.oy, s.voy] = spring(s.oy, s.voy, lean?.y ?? 0, quick, dt);
        Object.assign(s, resting(hand), { x: hand.x + s.ox, y: hand.y + s.oy });
      } else if (exact.current === p.itemId) Object.assign(s, resting(p));
      else if (chase(s, g?.places[p.itemId] ?? p, RULES.glideSpring, dt, fine)) more = true;
      if (exact.current === p.itemId) Object.assign(s, upright());
      else if (sway(s, ((s.x - x0 + (s.y - y0) * 0.6) / dt) * cam.k, Math.max(s.w, s.h) * cam.k, RULES.wiggleMost, dt)) more = true;
      const up = hand && g!.lifts ? 1 : 0;
      if (Math.abs(up - s.lift) > 0.004) { [s.lift, s.vl] = spring(s.lift, s.vl, up, quick, dt); more = true; } else s.lift = up;
      const hot = under.current === p.itemId ? 1 : 0;
      if (Math.abs(hot - s.hot) > 0.004) { [s.hot, s.vh2] = spring(s.hot, s.vh2, hot, RULES.hoverSpring, dt); more = true; } else { s.hot = hot; s.vh2 = 0; }
      if (s.seen < 0.996) { [s.seen, s.vs] = spring(s.seen, s.vs, 1, quick, dt); more = true; } else s.seen = 1;
    }
    world.current?.getLayer()?.drawScene();
    return more;
  }), [cam]);
  useLayoutEffect(() => {
    const map = spots.current, first = !map.size;
    drawn.current = pictures;
    const ids = new Set(pictures.map((p) => p.itemId));
    for (const id of map.keys()) if (!ids.has(id)) map.delete(id);
    for (const p of pictures) {
      if (!map.has(p.itemId)) map.set(p.itemId, { ...resting(p), ...upright(), ox: 0, oy: 0, vox: 0, voy: 0, lift: 0, vl: 0, seen: first ? 1 : 0, vs: 0, hot: 0, vh2: 0 });
    }
    motion.wake();
  }, [pictures, motion]);
  useEffect(() => () => motion.stop(), [motion]);

  const dbl = (e: React.MouseEvent) => {
    const q = cam.toWorld(e.clientX, e.clientY);
    const id = nodeAt(q.x, q.y);
    if (id && doc.texts[id]) startEditing(key, id);
    else if (id && !set.oneClick) open(id);
  };

  const menu = (e: React.MouseEvent) => {
    e.preventDefault();
    const q = cam.toWorld(e.clientX, e.clientY);
    const id = nodeAt(q.x, q.y);
    if (id) {
      if (!selection.includes(id)) select([id]);
      return openItemMenu(e.clientX, e.clientY);
    }
    if (useStore.getState().view === 'trash') openTrashMenu(e.clientX, e.clientY);
  };

  // ---- drawing
  const textPicked = selection.length === 1 ? doc.texts[selection[0]] : editing ? doc.texts[editing] : undefined;

  return (
    <>
      <div ref={box} data-canvas="board" className={`fade absolute inset-0 touch-none ${tool === 'text' ? 'cursor-text' : ''}`} onPointerDown={down} onPointerMove={hover} onPointerLeave={() => hover(null)} onMouseDown={(e) => e.preventDefault()} onDoubleClick={dbl} onContextMenu={menu}>
        <Stage width={size.w} height={size.h} listening={false}>
          <Layer listening={false}>
            <KGroup ref={world}>
              <Shape
                listening={false}
                perfectDrawEnabled={false}
                sceneFunc={(kc) => {
                  newDrawing();
                  const c = kc._context as CanvasRenderingContext2D;
                  const v = grow(cam.view(), 8 / cam.k), k = cam.k;
                  // what's held is on top
                  const order = live ? [...pictures.filter((p) => !live.has(p.itemId)), ...pictures.filter((p) => live.has(p.itemId))] : pictures;
                  for (const at of order) {
                    if (aloft.has(at.itemId)) continue;
                    const s = spots.current.get(at.itemId);
                    const p = s ? { ...at, x: s.x, y: s.y, w: s.w, h: s.h } : at;
                    if (!overlaps(p, v)) continue;
                    const lift = s?.lift ?? 0, hot = s?.hot ?? 0;
                    const g = RULES.hoverGrow * Math.max(lift, hot);
                    if (g > 0) Object.assign(p, { x: p.x - p.w * g, y: p.y - p.h * g, w: p.w * (1 + 2 * g), h: p.h * (1 + 2 * g) });
                    const round = cornerAt(RULES.corner, p.w, p.h, k);
                    const tilt = s?.tilt ?? 0, mx = p.x + p.w / 2, my = p.y + p.h / 2;
                    if (tilt) { c.save(); c.translate(mx, my); c.rotate(tilt); c.translate(-mx, -my); }
                    const faint = grip.current?.aside && live?.has(at.itemId) ? 0.3 : 1;
                    if (lift > 0) {
                      // and comes up off the board a touch
                      c.save();
                      c.globalAlpha = lift * faint;
                      c.shadowColor = 'rgba(0,0,0,.45)';
                      c.shadowBlur = 22 * k;
                      c.shadowOffsetY = 8 * k;
                      c.fillStyle = '#000';
                      c.beginPath();
                      c.roundRect(p.x + 1, p.y + 1, p.w - 2, p.h - 2, round);
                      c.fill();
                      c.restore();
                    }
                    if ((s?.seen ?? 1) * faint < 1) c.globalAlpha = Math.max(0, (s?.seen ?? 1) * faint);
                    paintTile(c, items[p.itemId], p.x, p.y, p.w, p.h, k, round);
                    c.globalAlpha = 1;
                    if (picked.has(p.itemId)) paintRing(c, p.x, p.y, p.w, p.h, k, round);
                    if (tilt) c.restore();
                  }
                }}
              />
              {Object.values(doc.texts).filter((t) => t.id !== editing && overlaps(textRect(t), win.r)).map((t) => <TextShape key={t.id} t={t} k={win.k} picked={picked.has(t.id)} ring={look.ring} color={ink(t.color)} />)}
              {marquee && <KRect x={marquee.x} y={marquee.y} width={marquee.w} height={marquee.h} fill={`${look.ring}1a`} stroke={`${look.ring}cc`} strokeWidth={1} strokeScaleEnabled={false} />}
            </KGroup>
          </Layer>
        </Stage>
        {over && !live && !opened && items[over] && !items[over].missing && doc.items[over] && <Hovering key={over} item={items[over]} where={() => {
          const s = spots.current.get(over);
          if (!s) return null;
          const g = RULES.hoverGrow * Math.max(s.lift, s.hot), k = cam.k, w = s.w * (1 + 2 * g), h = s.h * (1 + 2 * g);
          return { x: (s.x - s.w * g) * k + cam.x, y: (s.y - s.h * g) * k + cam.y, w: w * k, h: h * k, r: cornerAt(RULES.corner, w, h, k) * k };
        }} />}
      </div>
      {ghost && <Ghost {...ghost} />}
      {editing && doc.texts[editing] && <TextEditor key={editing} cam={cam} docKeyName={key} node={doc.texts[editing]} />}
      {textPicked && !live && !marquee && <TextBar cam={cam} docKeyName={key} node={textPicked} />}
    </>
  );
}

// ---------------------------------------------------------------- writing

/** How the board was before typing began, so the whole edit is one undo step. */
let beforeEdit: Doc | null = null;

function startEditing(key: string, id: string) {
  beforeEdit = docOf(useStore.getState(), key);
  useStore.setState({ editing: id, selection: [id], tool: 'select' });
}
function addText(key: string, x: number, y: number) {
  const doc = docOf(useStore.getState(), key);
  beforeEdit = doc;
  const t: TextNode = { id: uid(), x, y: y - RULES.h2 * 0.6, text: '', size: RULES.h2, bold: true, italic: false, color: '#ffffff', z: topZ(doc) + 1 };
  showDoc(key, { ...doc, texts: { ...doc.texts, [t.id]: t } });
  useStore.setState({ editing: t.id, selection: [t.id], tool: 'select' });
}
function finishEditing(key: string, id: string) {
  const s = useStore.getState();
  const doc = docOf(s, key);
  const start = beforeEdit ?? doc;
  beforeEdit = null;
  if (s.editing === id) useStore.setState({ editing: null });
  const t = doc.texts[id];
  if (!t) return;
  if (!t.text.trim()) {
    const texts = { ...doc.texts };
    delete texts[id];
    if (start.texts[id]) commitDoc(key, { ...doc, texts }, start);
    else showDoc(key, { ...doc, texts });
    useStore.setState({ selection: s.selection.filter((x) => x !== id) });
  } else if (doc !== start) commitDoc(key, doc, start);
}

function TextEditor({ cam, docKeyName, node }: { cam: Camera; docKeyName: string; node: TextNode }) {
  useCam(cam);
  const ref = useRef<HTMLTextAreaElement>(null);
  const r = textRect(node);
  useEffect(() => {
    const el = ref.current!;
    el.focus();
    el.select();
    return () => finishEditing(docKeyName, node.id);
  }, [docKeyName, node.id]);
  return (
    <textarea
      ref={ref}
      value={node.text}
      placeholder="Type…"
      spellCheck={false}
      onChange={(e) => patchText(docKeyName, node.id, { text: e.target.value }, false)}
      onBlur={() => useStore.setState((s) => (s.editing === node.id ? { editing: null } : {}))}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') e.currentTarget.blur();
      }}
      className="absolute z-10 m-0 resize-none overflow-hidden whitespace-pre border-0 bg-transparent p-0 outline-none placeholder:opacity-40"
      style={{
        left: node.x * cam.k + cam.x, top: node.y * cam.k + cam.y,
        width: (Math.max(r.w, node.text ? 0 : node.size * 3.2) + node.size) * cam.k, height: r.h * cam.k + 4,
        fontSize: node.size * cam.k, lineHeight: 1.25, fontFamily: FONT, color: ink(node.color),
        fontWeight: node.bold ? 700 : 400, fontStyle: node.italic ? 'italic' : 'normal', caretColor: 'var(--ring)',
      }}
    />
  );
}
