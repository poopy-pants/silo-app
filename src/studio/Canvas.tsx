/** The endless canvas of one space: moving around it, choosing, dragging, resizing and dropping things on it. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { backend } from '../backend';
import { useStore } from '../store';
import { hasPoster } from '../poster';
import type { Item } from '../types';
import { Card, casts, inkOn, isIcon, placeIn, skin } from './cards';
import { useFits } from './Search';
import { alongAt, ARROW, arrowBox, covers, curveOf, endAt, endShape, headFor, lineOf, thingAt } from './arrows';
import { cellOf, cloned, fresh, gapOf, gridLayout, groupOf, headsOf, inkVar, insides, leastOf, LOOSE, MOST_COLS, overlap, placed, ratioOf, shifted, withColumns, withSizeFrom, startCells, union, uid, whole, type Doc, type El, type Rect } from './model';
import { inkPath, penInk } from './extra';
import { isBoardFile, openBoardFile } from './sharing';
import { nearestFree, settle, snapMove, type Guide } from './snap';
import { SelectionBar } from './Bars';
import { Clusters, clusterOf, regrown, type Ways } from './clusters';
import { RULES } from '../rules';
import { isMac } from '../components/bits';
import { Speed } from '../camera';
import { Springs } from './springs';
import { folderAt, movable, moved, moveTo } from './move';
import { LANDING, liftOf, PICK_UP, PUT_DOWN, type Lift } from './lift';
import { add, onAdd, commit, enter, intoGrid, live, ontoStack, outOfGrids, quiet, undo, select, setCam, topZ, useStudio, type Slot } from './state';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const ZOOM = { min: 0.1, max: 4 };
/** The pointer while a tool is ready to put something down: an arrow with a plus. */
const PLACE = `url("data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><path d="M4 3l12 9.5-5.6.9 3.2 6.4-2.3 1.1-3.1-6.4L4 18.5z" fill="#111" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/><circle cx="20.5" cy="20.5" r="6" fill="#3b82f6" stroke="#fff" stroke-width="1.4"/><path d="M20.5 17.6v5.8M17.6 20.5h5.8" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/></svg>')}") 4 3, copy`;

/** The eraser's pointer: a ring the size of what it rubs out. */
const ERASER = `url("data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><circle cx="10" cy="10" r="8" fill="rgba(255,255,255,0.35)" stroke="#111" stroke-width="1.5"/></svg>')}") 10 10, cell`;

/** Zooms so this point on screen stays where it is. */
export function zoomAt(k: number, sx: number, sy: number) {
  const c = useStudio.getState().cam, nk = clamp(k, ZOOM.min, ZOOM.max);
  setCam({ k: nk, x: sx - ((sx - c.x) / c.k) * nk, y: sy - ((sy - c.y) / c.k) * nk });
}
/** Shows everything in the space, or what's chosen. */
export function fit(stage: DOMRect | null, only?: string[]) {
  const s = useStudio.getState(), rs = placed(s.doc.els, s.space);
  const box = union(Object.entries(rs).filter(([id]) => !only?.length || only.includes(id)).map(([, r]) => r));
  if (!stage) return;
  if (!box) return setCam({ x: 120, y: 110, k: 1 });
  const k = clamp(Math.min((stage.width - 160) / box.w, (stage.height - 160) / box.h, 1), ZOOM.min, ZOOM.max);
  setCam({ k, x: stage.width / 2 - (box.x + box.w / 2) * k, y: stage.height / 2 - (box.y + box.h / 2) * k });
}

/**
 * Where a thing goes when it's let go over a grid. Near the top or bottom of a row: a new row there, shown by a line
 * across. Inside a row: between the things already on it, at the nearest edge, shown by a line down; the rest of
 * that row moves along to make room.
 */
function slotIn(g: El, doc: Doc, p: { x: number; y: number }, size: { w: number; h: number }, moving: string[] = []): Slot & { mark: Rect } {
  const l = gridLayout(g, doc.els), step = l.cell + l.gap;
  const cells = Object.entries(l.cells).filter(([id]) => !moving.includes(id));
  const rows = Math.max(0, ...cells.map(([, q]) => q.r + q.h));
  const fy = (p.y - l.top) / step, ri = Math.floor(fy), within = fy - ri;
  const line = (rb: number): Slot & { mark: Rect } => ({ c: 0, r: rb, mode: 'row', mark: { x: g.x, y: l.top + rb * step - l.gap / 2 - 1, w: l.w, h: 2 } });
  if (!cells.length || ri < 0) return line(0);
  if (ri >= rows) return line(rows);
  const onRow = cells.filter(([, q]) => q.r <= ri && ri < q.r + q.h);
  // a line across only where nothing taller than a row crosses it, so it never runs over a picture
  const crossed = (rb: number) => cells.some(([, q]) => q.r < rb && rb < q.r + q.h);
  if (!onRow.length) return line(within > 0.5 ? ri + 1 : ri);
  if (within < 0.22 || within > 0.78) { const rb = within > 0.5 ? ri + 1 : ri; if (!crossed(rb)) return line(rb); }
  // the edges of what's on this row, where they're drawn
  const edges: { c: number; x: number; left: boolean }[] = [];
  for (const [id, q] of onRow) { const r = l.at[id]; edges.push({ c: q.c, x: r.x, left: true }, { c: q.c + q.w, x: r.x + r.w, left: false }); }
  const best = edges.reduce((a, b) => (Math.abs(b.x - p.x) < Math.abs(a.x - p.x) ? b : a));
  // in the middle of the gap beside that edge, one row tall: between pictures, never over one
  const mid = best.left ? best.x - l.gap / 2 : best.x + l.gap / 2;
  return { c: best.c, r: ri, mode: 'col', mark: { x: mid - 1, y: l.top + ri * step, w: 2, h: l.cell } };
}
/** A picture opened large: a video, YouTube clip or PDF plays or turns its pages in the library's player; a still shows with its colours. */
export function openPicture(id: string) {
  const it = useStore.getState().items[id];
  if (!it) return;
  if (it.embed || hasPoster(it)) useStore.setState({ preview: id });
  else useStudio.setState({ viewing: id });
}
/** A grid's area for dropping into: itself and one cell around its right and bottom. `tight`: only just around it, so with Clusters on there's room to put something beside it. */
const dropArea = (g: El, doc: Doc, tight = false): Rect => { const l = gridLayout(g, doc.els), m = 24; return tight ? { x: g.x - m, y: g.y - m, w: l.w + m * 2, h: l.h + m * 2 } : { x: g.x - l.cell / 2, y: g.y, w: l.w + l.cell * 1.5, h: l.h + l.cell }; };

/** A picture from the library, put down at this point; into a grid if it's over one. */
/** `drop`: let go there by hand, so into a folder if it's over one. */
type Spot = { x: number; y: number; drop?: boolean };
/** Something from outside is held over this point on screen: the folder under it shows that it'll go in there. */
export function holdOver(x: number | null, y = 0) {
  const b = x === null ? null : document.querySelector('[data-studio-stage]')?.getBoundingClientRect(), s = useStudio.getState();
  const over = x === null || !b ? null : folderAt(s.doc, s.space, { x: (x - b.left - s.cam.x) / s.cam.k, y: (y - b.top - s.cam.y) / s.cam.k }, placed(s.doc.els, s.space))?.id ?? null;
  if (over !== s.over) useStudio.setState({ over });
}
/** `gather`: when it would land on something, it goes to the nearest free place beside it, magnet or no magnet. */
export function placeImage(item: Item, at: Spot, doc = useStudio.getState().doc, gather = false) {
  const s = useStudio.getState();
  const w = Math.min(320, Math.max(120, item.w || 320)), h = Math.round(w * ((item.h || 1) / (item.w || 1)));
  return place({ id: uid(), kind: 'image', space: s.space, x: at.x - w / 2, y: at.y - h / 2, w, h, z: topZ(doc, s.space), item: item.id }, at, doc, gather);
}
/** The stack at this point, the one on top if there are two. In a grid only its middle counts: nearer its edge, things go in beside it. */
export function stackAt(doc: Doc, space: string, p: { x: number; y: number }, not?: Set<string>, rs = placed(doc.els, space)) {
  const core = (e: El) => { const r = rs[e.id]; return r && e.in ? { x: r.x + r.w / 4, y: r.y + r.h / 4, w: r.w / 2, h: r.h / 2 } : r; };
  return Object.values(doc.els).filter((e) => { if (e.kind !== 'stack' || e.space !== space || e.locked || not?.has(e.id)) return false; const r = core(e); return !!r && inRect(p, r); }).sort((a, b) => (b.in ? 1 : 0) - (a.in ? 1 : 0) || b.z - a.z)[0]?.id ?? null;
}
/** Puts something ready-made down: into the folder or grid it's let go on, or beside what's there. `id` is what to choose after: what took it in, or itself (`el`). */
export function place(e: El, at: Spot, doc: Doc, gather = false) {
  const s = useStudio.getState();
  const folder = at.drop ? folderAt(doc, s.space, at, placed(doc.els, s.space)) : null;
  if (folder) { const got = moved({ ...doc, els: { ...doc.els, [e.id]: e } }, [e.id], folder.open!, undefined, true); if (got) return { next: got.doc, id: folder.id, el: e.id }; }
  let next: Doc = { ...doc, els: { ...doc.els, [e.id]: e } };
  const grid = Object.values(next.els).find((g) => g.kind === 'grid' && g.space === s.space && inRect(at, dropArea(g, next, s.clusters)));
  const over = gather || e.kind !== 'image' ? null : stackAt(next, s.space, at), stack = over && (!grid || next.els[over].in) ? over : null;
  if (stack) return { next: ontoStack(next, stack, [e.id]), id: stack, el: e.id };
  if (grid) { const size = startCells(e, cellOf(grid)); next = intoGrid(next, [e.id], grid.id, slotIn(grid, next, at, size)); }
  else if (gather) {
    const rs = placed(next.els, e.space), to = nearestFree(rs[e.id], Object.entries(rs).filter(([x]) => x !== e.id && next.els[x]?.kind !== 'frame').map(([, r]) => r));
    next = { ...next, els: { ...next.els, [e.id]: { ...e, x: Math.round(to.x), y: Math.round(to.y) } } };
  } else next = beside(next, e.id);
  if (grid && s.clusters) next = regrown(doc, next, s.space);
  return { next, id: e.id, el: e.id };
}
/** With the magnet on, something new that lands on something else slides off to lie beside it. */
export function beside(doc: Doc, id: string): Doc {
  const s = useStudio.getState(), e = doc.els[id];
  if (!(s.magnet || s.clusters) || !e || e.kind === 'frame') return doc;
  const rs = placed(doc.els, e.space), mine = new Set([id, ...(e.order ?? [])]);
  const st = settle(rs[id], Object.entries(rs).filter(([x]) => !mine.has(x) && doc.els[x]?.kind !== 'frame').map(([, r]) => r));
  return st.dx || st.dy ? { ...doc, els: { ...doc.els, [id]: { ...e, x: e.x + st.dx, y: e.y + st.dy } } } : doc;
}
onAdd(beside);
const inRect = (p: { x: number; y: number }, r: Rect) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
const inside = (a: Rect, b: Rect) => a.x >= b.x - 0.5 && a.y >= b.y - 0.5 && a.x + a.w <= b.x + b.w + 0.5 && a.y + a.h <= b.y + b.h + 0.5;
/** What lies wholly on a frame: it goes where the frame goes. */
export function onFrame(doc: Doc, frame: string, rs = placed(doc.els, doc.els[frame]?.space ?? '')) {
  const f = rs[frame];
  if (!f) return [];
  return Object.keys(rs).filter((id) => id !== frame && !doc.els[id]?.in && doc.els[id]?.kind !== 'frame' && inside(rs[id], f));
}

type Drag =
  | { kind: 'move'; ids: string[]; dx: number; dy: number; guides: Guide[]; grid: string | null; mark: Rect | null; slot: Slot | null; onto: string | null;
      /** the folder it'll go into, or the place at the top it'll go to */ into: string | null; lift: Lift | null;
      /** with Clusters on: how far the things around it have moved over */ by: Ways; /** and those held, among themselves */ hand: Ways }
  | { kind: 'size'; id: string; w: number; h: number; x: number; y: number; /** a grid pulled by its side: its columns change */ cols?: boolean }
  | { kind: 'marquee'; r: Rect }
  | { kind: 'cells'; id: string; mark: Rect; /** its grid, and the columns it would have */ grid: string; cols: number; /** and where it would be */ at: { x: number; y: number } };

export function Canvas() {
  const stage = useRef<HTMLDivElement>(null);
  const { doc, space, cam, selection, editing, tool, magnet } = useStudio();
  const [drag, setDrag] = useState<Drag | null>(null);
  /** just let go: on their way down, still over the rest */
  // with Clusters on, everything's on springs from the moment something's picked up until it's all still again
  const springs = useRef<Springs | null>(null), inHand = useRef<Set<string> | null>(null), drawnAt = useRef({ x: 0, y: 0 }), [settling, setSettling] = useState(false), [, beat] = useState(0);
  useEffect(() => () => { springs.current?.end(); springs.current = null; }, [space]);
  const [landing, setLanding] = useState<{ ids: Set<string>; lift: Lift } | null>(null), down = useRef(0), held = useRef<Record<string, Rect>>({});
  const [panning, setPanning] = useState(false);
  /** a stroke being drawn with the pen, in the space's coordinates */
  const [inking, setInking] = useState<number[] | null>(null);
  const pen = useStudio((s) => s.pen), cut = useStudio((s) => s.cut), aim = useStudio((s) => s.aim);
  const over = useStudio((s) => s.over), calm = useStore((s) => s.zen);
  const spaceKey = useRef(false), scrolled = useRef(0);
  const rects = useMemo(() => placed(doc.els, space), [doc.els, space]);
  // drawn in the order they were made, as what's on top is told by its z-index: a video that's playing starts again when its place among the others changes
  const drawn = useMemo(() => Object.values(doc.els).filter((e) => e.space === space).sort((a, b) => (a.in ? 1 : 0) - (b.in ? 1 : 0)), [doc.els, space]);
  const fitting = useFits(space); // while searching: what fits stays, the rest fades
  const here = useMemo(() => Object.values(doc.els).filter((e) => e.space === space).sort((a, b) => (a.in ? 1 : 0) - (b.in ? 1 : 0) || a.z - b.z), [doc.els, space]);

  const toWorld = (cx: number, cy: number) => {
    const b = stage.current!.getBoundingClientRect(), c = useStudio.getState().cam;
    return { x: (cx - b.left - c.x) / c.k, y: (cy - b.top - c.y) / c.k };
  };

  // moving around: two fingers or the wheel pan, pinching or ⌘ zooms
  useEffect(() => {
    const el = stage.current!;
    const wheel = (e: WheelEvent) => {
      // a pinch is always the canvas's. Two fingers scroll a list, or words being written, but only as long as there's more to see that way
      if (!(e.ctrlKey || e.metaKey)) {
        const own = (e.target as HTMLElement).closest<HTMLElement>('textarea, [data-scroll]'), up = Math.abs(e.deltaY) >= Math.abs(e.deltaX);
        if (own && own.scrollHeight > own.clientHeight + 1) {
          const more = up && (e.deltaY < 0 ? own.scrollTop > 0 : own.scrollTop < own.scrollHeight - own.clientHeight - 1);
          // once it's scrolling, coming to its end doesn't suddenly set the canvas moving
          if (more) { scrolled.current = performance.now(); return; }
          if (performance.now() - scrolled.current < 250) { scrolled.current = performance.now(); return e.preventDefault(); }
        }
      }
      e.preventDefault();
      const cr = useStudio.getState().cropping;
      if (cr && (e.target as HTMLElement).closest(`[data-el="${cr}"]`)) {
        const st = useStudio.getState(), it = st.doc.els[cr], c0 = it?.crop ?? { x: 0.5, y: 0.5, s: 1 };
        if (it) quiet(cr, { crop: { ...c0, s: clamp(c0.s * Math.exp(-e.deltaY * 0.004), 1, 6) } });
        return;
      }
      const b = el.getBoundingClientRect(), c = useStudio.getState().cam;
      if (e.ctrlKey || e.metaKey) zoomAt(c.k * Math.exp(-e.deltaY * (e.ctrlKey && !e.metaKey ? 0.01 : 0.002)), e.clientX - b.left, e.clientY - b.top);
      else setCam({ ...c, x: c.x - e.deltaX, y: c.y - e.deltaY });
    };
    const down = (e: KeyboardEvent) => { if (e.key === ' ' && !(e.target as HTMLElement).closest('textarea, input, [contenteditable]')) spaceKey.current = true; };
    const up = (e: KeyboardEvent) => { if (e.key === ' ') spaceKey.current = false; };
    el.addEventListener('wheel', wheel, { passive: false });
    addEventListener('keydown', down); addEventListener('keyup', up);
    return () => { el.removeEventListener('wheel', wheel); removeEventListener('keydown', down); removeEventListener('keyup', up); };
  }, []);

  const pan = (e: React.PointerEvent) => {
    const c0 = useStudio.getState().cam, sx = e.clientX, sy = e.clientY;
    setPanning(true);
    const move = (m: PointerEvent) => setCam({ ...c0, x: c0.x + m.clientX - sx, y: c0.y + m.clientY - sy });
    const upp = () => { setPanning(false); removeEventListener('pointermove', move); removeEventListener('pointerup', upp); };
    addEventListener('pointermove', move); addEventListener('pointerup', upp);
  };

  /** Cropping: dragging moves the picture, on the frame or beside it; the frame stays where it is and only its edges are pulled. */
  const cropDrag = (e: React.PointerEvent, id: string) => {
    e.stopPropagation();
    const d0 = useStudio.getState().doc, el = d0.els[id], r = rects[id], item = useStore.getState().items[el.item ?? ''];
    if (!item || !r) return;
    const p0 = toWorld(e.clientX, e.clientY), c0 = el.crop ?? { x: 0.5, y: 0.5, s: 1 }, at = placeIn(r.w, r.h, (item.h || 1) / (item.w || 1), c0), mx = at.w - r.w, my = at.h - r.h;
    let first = true;
    const move = (m: PointerEvent) => {
      const q = toWorld(m.clientX, m.clientY);
      const x = mx > 1 ? clamp(c0.x - (q.x - p0.x) / mx, 0, 1) : 0.5, y = my > 1 ? clamp(c0.y - (q.y - p0.y) / my, 0, 1) : 0.5;
      live({ ...d0, els: { ...d0.els, [id]: { ...el, crop: { ...c0, x, y } } } }, first);
      first = false;
    };
    const upp = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', upp); };
    addEventListener('pointermove', move); addEventListener('pointerup', upp);
  };

  /** The arrow tool: press on something (or anywhere) and drag to something else; the ends stick to what they're let go on. */
  const drawArrow = (e: React.PointerEvent) => {
    e.stopPropagation(); e.preventDefault();
    const s = useStudio.getState(), d0 = s.doc, rs = placed(d0.els, s.space), p = toWorld(e.clientX, e.clientY);
    const a: El = { ...fresh('arrow', s.space, 0, 0, topZ(d0, s.space)), from: endAt(p, rs), to: { x: p.x, y: p.y } };
    let first = true;
    const move = (m: PointerEvent) => {
      const q = toWorld(m.clientX, m.clientY), over = thingAt(q, rs, a.from?.el ? [a.from.el] : []);
      live({ ...d0, els: { ...d0.els, [a.id]: { ...a, to: over ? { el: over, x: q.x, y: q.y } : { x: q.x, y: q.y } } } }, first);
      first = false;
    };
    const upp = (u: PointerEvent) => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', upp);
      const q = toWorld(u.clientX, u.clientY);
      if (Math.hypot(q.x - p.x, q.y - p.y) * useStudio.getState().cam.k < 8) { if (!first) undo(); return; }
      if (!first) undo();
      commit({ ...d0, els: { ...d0.els, [a.id]: { ...a, to: endAt(q, rs, a.from?.el ? [a.from.el] : []) } } }, { selection: [a.id], tool: 'select' });
    };
    addEventListener('pointermove', move); addEventListener('pointerup', upp);
  };

  /** What a click on this chooses: its whole group, or from inside the group just this. */
  const picked = (s: { doc: Doc; selection: string[] }, id: string) => {
    const g = groupOf(s.doc.els, s.selection);
    return g?.how === 'part' && g.ids.includes(id) ? [id] : whole(s.doc.els, [id]);
  };

  /** On an arrow: choose it; dragging moves its loose ends, or bends it when both are stuck to something. Its handles move one end, or bend it. */
  const onArrow = (e: React.PointerEvent, id: string, part: 'body' | 'from' | 'to' | 'bend') => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const s = useStudio.getState();
    if (s.tool === 'arrow' && part !== 'bend') return drawArrow(e);
    if (part === 'body' && s.doc.els[id]?.group && picked(s, id).length > 1) return onEl(e, id);
    if (part === 'body' && e.shiftKey) return select(s.selection.includes(id) ? s.selection.filter((x) => x !== id) : [...s.selection, id]);
    if (!s.selection.includes(id) || part === 'body') select([id]);
    const d0 = s.doc, a = d0.els[id], rs = placed(d0.els, s.space), p0 = toWorld(e.clientX, e.clientY), c0 = curveOf(a, rs);
    if (a.locked) return;
    let first = true, moved = false;
    const at = (m: PointerEvent): El => {
      const q = toWorld(m.clientX, m.clientY), dx = q.x - p0.x, dy = q.y - p0.y;
      if (part === 'from' || part === 'to') { const over = thingAt(q, rs, [part === 'from' ? a.to?.el : a.from?.el].filter(Boolean) as string[]); return { ...a, [part]: over ? { el: over, x: q.x, y: q.y } : { x: Math.round(q.x), y: Math.round(q.y) } }; }
      // both ends held: wherever the line's taken hold of, it bends to go through there
      if (part === 'body' && a.from?.el && a.to?.el) {
        const t = Math.max(0.2, Math.min(0.8, alongAt(c0, p0)));
        return { ...a, bend: Math.round((a.bend ?? 0) + (dx * c0.nx + dy * c0.ny) / (4 * t * (1 - t))) };
      }
      if (part === 'bend') {
        const mx = (c0.s.x + c0.e.x) / 2, my = (c0.s.y + c0.e.y) / 2;
        return { ...a, bend: Math.round((q.x - mx) * c0.nx + (q.y - my) * c0.ny) };
      }
      const shift = (end?: El['from']) => (end && !end.el ? { x: Math.round(end.x + dx), y: Math.round(end.y + dy) } : end);
      return { ...a, from: shift(a.from), to: shift(a.to) };
    };
    const move = (m: PointerEvent) => {
      const q = toWorld(m.clientX, m.clientY);
      if (!moved && Math.hypot(q.x - p0.x, q.y - p0.y) * useStudio.getState().cam.k < 3) return;
      moved = true;
      live({ ...d0, els: { ...d0.els, [id]: at(m) } }, first);
      first = false;
    };
    const upp = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', upp); };
    addEventListener('pointermove', move); addEventListener('pointerup', upp);
  };

  /** The pen: a stroke follows the pointer; let go and it's a drawing of its own. The pen stays in hand for the next. */
  const drawInk = (e: React.PointerEvent) => {
    e.preventDefault();
    const pts = [] as number[], at = (m: { clientX: number; clientY: number }) => { const q = toWorld(m.clientX, m.clientY); pts.push(q.x, q.y); };
    at(e); setInking([...pts]);
    const move = (m: PointerEvent) => {
      const q = toWorld(m.clientX, m.clientY), n = pts.length;
      if (Math.hypot(q.x - pts[n - 2], q.y - pts[n - 1]) * useStudio.getState().cam.k < 1.5) return;
      at(m); setInking([...pts]);
    };
    const upp = () => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', upp);
      setInking(null);
      const s = useStudio.getState(), p = s.pen, size = p.marker ? p.size * 4 : p.size, pad = size / 2 + 2;
      const xs = pts.filter((_, i) => i % 2 === 0), ys = pts.filter((_, i) => i % 2 === 1);
      const x = Math.min(...xs) - pad, y = Math.min(...ys) - pad, w = Math.max(...xs) - x + pad, h = Math.max(...ys) - y + pad;
      const local = pts.map((v, i) => Math.round((v - (i % 2 ? y : x)) * 10) / 10);
      const el: El = { ...fresh('ink', s.space, Math.round(x), Math.round(y), topZ(s.doc, s.space)), w: Math.round(w), h: Math.round(h), vw: Math.round(w), vh: Math.round(h), pts: local, color: p.color, size, marker: p.marker || undefined };
      commit({ ...s.doc, els: { ...s.doc.els, [el.id]: el } }, { selection: [] });
    };
    addEventListener('pointermove', move); addEventListener('pointerup', upp);
  };
  /** The eraser: drawings it passes over go. */
  const rub = (e: React.PointerEvent) => {
    e.preventDefault();
    const gone = new Set<string>();
    const hit = (m: { clientX: number; clientY: number }) => {
      const s = useStudio.getState(), q = toWorld(m.clientX, m.clientY), reach = 8 / s.cam.k;
      for (const el of Object.values(s.doc.els)) {
        if (el.kind !== 'ink' || el.space !== s.space || el.locked || gone.has(el.id) || !el.pts) continue;
        if (q.x < el.x - reach || q.y < el.y - reach || q.x > el.x + el.w + reach || q.y > el.y + el.h + reach) continue;
        const sx = el.w / (el.vw || 1), sy = el.h / (el.vh || 1), near = reach + (el.size ?? 3) * Math.sqrt(sx * sy) / 2;
        for (let i = 0; i < el.pts.length; i += 2) if (Math.hypot(el.x + el.pts[i] * sx - q.x, el.y + el.pts[i + 1] * sy - q.y) < near) { gone.add(el.id); break; }
      }
    };
    let first = true;
    const apply = () => { if (!gone.size) return; const d0 = useStudio.getState().doc, els = { ...d0.els }; gone.forEach((id) => delete els[id]); live({ ...d0, els }, first); first = false; };
    hit(e); apply();
    const move = (m: PointerEvent) => { const before = gone.size; hit(m); if (gone.size > before) apply(); };
    const upp = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', upp); };
    addEventListener('pointermove', move); addEventListener('pointerup', upp);
  };

  /** On the empty canvas: put down the tool's thing, or draw a box to choose with. */
  const onStage = (e: React.PointerEvent) => {
    if (e.button === 1 || spaceKey.current) return pan(e);
    if (e.button !== 0) return;
    (document.activeElement as HTMLElement | null)?.blur?.();
    const s = useStudio.getState(), p = toWorld(e.clientX, e.clientY);
    if (s.cropping) useStudio.setState({ cropping: null });
    if (s.tool === 'arrow') return drawArrow(e);
    if (s.tool === 'ink') return s.pen.erase ? rub(e) : drawInk(e);
    if (s.tool !== 'select' && s.tool !== 'image') {
      e.preventDefault(); // or the click takes the typing away from the new thing
      const off = s.tool === 'text' ? { x: 0, y: -20 } : { x: 0, y: 0 };
      add(s.tool, Math.round(p.x + off.x), Math.round(p.y + off.y));
      return;
    }
    const keep = e.shiftKey ? s.selection : [];
    select(keep);
    let moved = false;
    const move = (m: PointerEvent) => {
      const q = toWorld(m.clientX, m.clientY);
      if (!moved && Math.hypot(q.x - p.x, q.y - p.y) * useStudio.getState().cam.k < 3) return;
      moved = true;
      const r = { x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), w: Math.abs(q.x - p.x), h: Math.abs(q.y - p.y) };
      setDrag({ kind: 'marquee', r });
      const all = useStudio.getState().doc.els, rs = placed(all, useStudio.getState().space);
      // arrows that aren't stuck to something at both ends, too: the others follow by themselves
      const loose = Object.values(all).filter((a) => a.kind === 'arrow' && a.space === useStudio.getState().space && !(a.from?.el && a.to?.el));
      select(whole(all, [...new Set([...keep, ...Object.keys(rs).filter((id) => !all[id]?.in && (all[id]?.kind === 'frame' ? inside(rs[id], r) : overlap(r, rs[id]))), ...loose.filter((a) => inside(arrowBox(a, rs), r)).map((a) => a.id)])]));
    };
    const upp = () => { setDrag(null); removeEventListener('pointermove', move); removeEventListener('pointerup', upp); };
    addEventListener('pointermove', move); addEventListener('pointerup', upp);
  };

  /** On an element: choose it, and move what's chosen. */
  const onEl = (e: React.PointerEvent, id0: string) => {
    const id = id0;
    if (e.button === 1 || spaceKey.current) { e.stopPropagation(); return pan(e); }
    if (e.button !== 0) return;
    const s = useStudio.getState();
    if (s.editing === id) return;
    if (s.cropping === id) return cropDrag(e, id);
    if (s.cropping) useStudio.setState({ cropping: null });
    if (s.tool === 'arrow') return drawArrow(e);
    if (s.tool !== 'select' && s.tool !== 'image') return; // the canvas puts the tool's thing down
    e.stopPropagation();
    (document.activeElement as HTMLElement | null)?.blur?.();
    const was = s.selection, mine = picked(s, id);
    let chosen = was;
    if (e.shiftKey) chosen = was.includes(id) ? was.filter((x) => !mine.includes(x)) : [...was, ...mine];
    else if (!was.includes(id)) chosen = mine;
    select(chosen);
    if (e.shiftKey && !chosen.includes(id)) return;
    const base = useStudio.getState().doc, rsBase = placed(base.els, s.space);
    // a grid brings what's in it along by itself
    const ids = chosen.filter((x) => base.els[x] && !base.els[x].locked && !(base.els[x].in && chosen.includes(base.els[x].in!)));
    if (!ids.length) return;
    // a frame takes what lies on it along
    for (const f of ids.filter((x) => base.els[x].kind === 'frame')) for (const x of onFrame(base, f, rsBase)) if (!ids.includes(x) && !base.els[x].locked) ids.push(x);
    for (const a of Object.values(base.els)) if (a.kind === 'arrow' && a.space === s.space && !ids.includes(a.id) && ids.length > chosen.length && (a.from?.el ? ids.includes(a.from.el) : true) && (a.to?.el ? ids.includes(a.to.el) : true) && (a.from?.el || a.to?.el)) ids.push(a.id);
    // ⌘ (Ctrl) with Clusters on: the whole cluster comes along; pressed on the way, things go down just where they're let go
    const lone = (m: { metaKey: boolean; ctrlKey: boolean }) => (isMac ? m.metaKey : m.ctrlKey), all = s.clusters && lone(e);
    if (all) for (const x of [...ids]) for (const y of clusterOf(base, s.space, rsBase, x)) if (!ids.includes(y)) ids.push(y);
    // ⌥: what's dragged is a copy, and the thing itself stays. It can be pressed, or let go of, at any moment
    let alt = e.altKey, copies: { doc: Doc; ids: string[] } | null = null;
    const copy = () => {
      if (copies) return copies;
      const inAll = new Set(ids.flatMap((x) => [x, ...insides(base.els, x)])), arrows = Object.values(base.els).filter((a) => a.kind === 'arrow' && !ids.includes(a.id) && a.from?.el && a.to?.el && inAll.has(a.from.el) && inAll.has(a.to.el)).map((a) => a.id);
      const c = cloned(base, [...ids, ...arrows]), els = { ...base.els, ...c.els }, low = Math.min(0, ...Object.values(base.els).filter((x) => x.space === s.space).map((x) => x.z));
      let z = topZ(base, s.space);
      const old = [...ids, ...arrows];
      [...c.made].sort((a, b) => els[a].z - els[b].z).forEach((x) => { els[x] = { ...els[x], z: els[x].kind === 'frame' ? low - 1 : z++ }; });
      c.made.forEach((x, i) => {
        const from = base.els[old[i]], it = from.in && from.kind === 'image' && from.item ? useStore.getState().items[from.item] : undefined;
        // a picture out of a grid is itself again: its own shape, not the cell's
        if (it?.w) els[x] = { ...els[x], h: Math.round(els[x].w * (it.h / it.w)), crop: undefined };
        // a copy of only some of a group isn't a group
        if (from.group && !whole(base.els, [old[i]]).every((y) => ids.includes(y))) els[x] = { ...els[x], group: undefined };
      });
      return (copies = { doc: { ...base, els, spaces: { ...base.spaces, ...c.spaces } }, ids: c.made });
    };
    let last: PointerEvent | null = null;
    drawnAt.current = { x: 0, y: 0 };
    const p0 = toWorld(e.clientX, e.clientY), p0x = () => p0.x, chosen0 = chosen, ids0 = ids;
    /** One go at it: with the things themselves, or with copies of them. `going`: taking over from the other half-way. */
    const run = (copied: boolean, going: boolean) => {
    const doc0 = copied ? copy().doc : base, ids = copied ? copy().ids : ids0, rs0 = placed(doc0.els, s.space), id = copied ? ids[Math.max(0, ids0.indexOf(ids0.includes(id0) ? id0 : base.els[id0]?.in ?? ''))] : id0;
    const carried = new Set(ids.flatMap((x) => [x, ...insides(doc0.els, x)]));
    const others = Object.entries(rs0).filter(([x]) => !carried.has(x)).map(([, r]) => r);
    // frames are lined up with, never pushed off
    const solid = Object.entries(rs0).filter(([x]) => !carried.has(x) && doc0.els[x]?.kind !== 'frame').map(([, r]) => r);
    const box0 = union(ids.map((x) => rs0[x]).filter(Boolean)) ?? { x: p0x(), y: 0, w: 0, h: 0 };
    const hasGrid = ids.some((x) => LOOSE.includes(doc0.els[x].kind) || doc0.els[x].kind === 'arrow');
    const pics = ids.every((x) => doc0.els[x].kind === 'image' || doc0.els[x].kind === 'stack');
    const hasFrame = ids.some((x) => doc0.els[x].kind === 'frame');
    let state: Drag | null = null, lift: Lift | null = null, clusters: Clusters | null = null, drawn = false, wait = 0;
    const frames0 = Object.values(doc0.els).filter((f) => f.kind === 'frame' && f.space === s.space && !carried.has(f.id) && rs0[f.id]).map((f) => rs0[f.id]);
    // a picture out of a grid is itself again: its own shape, not the cell's
    const own = (x: string): Rect => {
      const el = doc0.els[x], r = rs0[x], it = el.in && el.kind === 'image' && el.item ? useStore.getState().items[el.item] : undefined;
      return it?.w ? { ...r, h: Math.round(r.w * (it.h / it.w)) } : r;
    };
    const fromGrid = ids.every((x) => doc0.els[x].in);
    const spring = (k: number) => {
      // picked up again before it's all still: it goes on from where it's seen
      const had = !!springs.current, sp = springs.current ??= new Springs(document.querySelector<HTMLElement>('[data-studio-world]')!, () => flushSync(() => beat((n) => n + 1)), () => { springs.current = null; setSettling(false); });
      sp.tied = Object.values(doc0.els).some((a) => a.kind === 'arrow' && a.space === s.space && (a.from?.el || a.to?.el));
      // a group's go with the first of the group
      const lead = new Map<string, string>(), one = new Map<string, string>();
      for (const x of Object.values(doc0.els)) if (x.space === s.space && x.group && !lead.has(x.group)) lead.set(x.group, x.id);
      for (const x of Object.values(doc0.els)) { const to = x.group && !x.in ? lead.get(x.group) : x.kind === 'grid' ? x.id : undefined; if (to) one.set(x.id, to); }
      sp.unit = (x) => one.get(x) ?? null;
      sp.inside = (x) => useStudio.getState().doc.els[x]?.in ?? null;
      // it may be on its way already
      if (!had) sp.sync(state || going ? { ids: carried, ...drawnAt.current } : null, k);
      inHand.current = carried;
      setSettling(true);
    };
    const speed = new Speed();
    const move = (m: PointerEvent, still = false) => {
      clearTimeout(wait);
      if (!still) { speed.add(m.clientX, m.clientY); alt = m.altKey; }
      const k = useStudio.getState().cam.k, q = toWorld(m.clientX, m.clientY);
      let dx = q.x - p0.x, dy = q.y - p0.y;
      if (!state && !going && Math.hypot(dx, dy) * k < 3) return;
      last = m;
      if (alt !== copied) return swap();
      if (!state) {
        clearTimeout(down.current); setLanding(null);
        if (all && !copied) select(ids);
        if (s.clusters) clusters = Clusters.of(doc0, s.space, { ...rs0, ...Object.fromEntries(ids.filter((x) => rs0[x]).map((x) => [x, own(x)])) }, ids, id, copied);
        held.current = rs0;
        // out of a grid: the springs start once it's out in the open, until then the grid does as it always does
        if (clusters && (!fromGrid || springs.current)) spring(k);
        else if (springs.current) { springs.current.end(); springs.current = null; setSettling(false); }
        // gathered only when nothing holds them apart: not on a frame, nor with arrows between them
        const loose = !hasFrame && !Object.values(doc0.els).some((a) => a.kind === 'arrow' && a.space === s.space && (ids.includes(a.id) || [a.from?.el, a.to?.el].some((x) => x && carried.has(x))));
        lift = liftOf(loose && (!clusters || fromGrid) ? Object.fromEntries(ids.filter((x) => rs0[x]).map((x) => [x, rs0[x]])) : {}, ids.includes(id) ? id : doc0.els[id]?.in ?? null, box0, k);
      }
      let guides: Guide[] = [];
      const free = useStudio.getState().magnet && !lone(m);
      // over the path at the top: it'll go there; over a folder: into it
      const up = [...document.querySelectorAll<HTMLElement>('[data-to-space]')].find((b) => { const r = b.getBoundingClientRect(); return m.clientX >= r.left && m.clientX <= r.right && m.clientY >= r.top - 6 && m.clientY <= r.bottom + 6; })?.dataset.toSpace ?? null;
      const aimed = up && up !== s.space ? up : null;
      if (useStudio.getState().aim !== aimed) useStudio.setState({ aim: aimed });
      // what a cluster has moved over is aimed at where it is now
      const moved = state?.kind === 'move' ? state.by : {}, rsNow = Object.keys(moved).length ? Object.fromEntries(Object.entries(rs0).map(([x, r]) => { const w = moved[x] ?? moved[doc0.els[x]?.in ?? '']; return [x, w && !carried.has(x) ? { ...r, x: r.x + w.x, y: r.y + w.y } : r]; })) : rs0;
      const folder = aimed ? null : folderAt(doc0, s.space, q, rsNow, carried), into = folder && movable(doc0, ids, folder.open!).length ? folder.id : null;
      // over a grid: it'll go in there, in the cell its corner is nearest
      let grid = hasGrid || into || aimed ? null : Object.values(doc0.els).filter((g) => g.kind === 'grid' && g.space === s.space).map((g) => (moved[g.id] ? { ...g, x: rsNow[g.id].x, y: rsNow[g.id].y } : g)).find((g) => g.kind === 'grid' && g.space === s.space && !carried.has(g.id) && inRect(q, dropArea(g, doc0, !!clusters && !ids.some((x) => doc0.els[x].in === g.id))));
      let mark: Rect | null = null, slot: Slot | null = null, by: Ways = {}, hand: Ways = clusters?.hand ?? {}, lean: Ways = {};
      // pictures over a stack: they'll go on top of it
      const stack = pics && !into && !aimed ? stackAt(doc0, s.space, q, carried, rsNow) : null, onto = stack && (!grid || doc0.els[stack].in) ? stack : null;
      if (onto) grid = null;
      if (grid) {
        const lead = doc0.els[ids[0]], size = startCells(lead.in === grid.id ? lead : { ...lead, in: undefined }, cellOf(grid));
        const sl = slotIn(grid, doc0, q, size, ids); mark = sl.mark; slot = sl;
      }
      // in the open: the things around it make room, and it leans towards the place that's waiting
      drawn = !!clusters && !grid && !onto && !into && !aimed && (all || !lone(m)) && !frames0.some((f) => inRect(q, f));
      if (clusters && drawn) {
        if (state && !springs.current) spring(k);
        const v = still ? 0 : Math.hypot(speed.get().x, speed.get().y), got = clusters.move({ x: dx, y: dy }, k, v > RULES.fastPull, v < 0.25, performance.now());
        by = got.by; lean = got.lean; hand = clusters.hand;
        if (got.left) springs.current?.kick(clusters.from, { x: dx, y: dy }, got.left);
        // a hand that lingers gets its place without having to stir
        if (!still) wait = window.setTimeout(() => move(m, true), RULES.pileWait + 15);
        else if (clusters.waiting) wait = window.setTimeout(() => move(m, true), 40);
      } else if (clusters) { by = clusters.away(); hand = clusters.hand; }
      springs.current?.lean(lean);
      if (!drawn && !grid && free && !onto && !into && !aimed) {
        const lies = clusters ? union(ids.filter((x) => rs0[x]).map((x) => ({ ...rs0[x], x: rs0[x].x + (hand[x]?.x ?? 0), y: rs0[x].y + (hand[x]?.y ?? 0) }))) ?? box0 : box0;
        const sn = snapMove({ ...lies, x: lies.x + dx, y: lies.y + dy }, others, 10 / k);
        dx += sn.dx; dy += sn.dy; guides = sn.guides;
      }
      state = { kind: 'move', ids, dx, dy, guides, grid: grid?.id ?? null, mark, slot, onto, into, lift, by, hand };
      setDrag(state);
    };
    // ⌥ went down or up: the same drag goes on, with the copies or with the things themselves
    const key = (ev: KeyboardEvent) => { if (ev.key !== 'Alt') return; ev.preventDefault(); alt = ev.type === 'keydown'; if (alt !== copied && last && (state || going)) swap(); };
    const stop = () => {
      removeEventListener('pointermove', go); removeEventListener('pointerup', upp); removeEventListener('keydown', key, true); removeEventListener('keyup', key, true); clearTimeout(wait);
      document.documentElement.classList.remove('copying');
    };
    const swap = () => {
      stop();
      useStudio.setState(alt ? { doc: copy().doc, selection: copy().ids } : { doc: base, selection: all ? ids0 : chosen0 });
      run(alt, true);
    };
    const go = (m: PointerEvent) => move(m);
    const upp = (u: PointerEvent) => {
      stop();
      // the copies only count from here: Undo goes back to before there were any
      if (copied) useStudio.setState({ doc: base });
      setDrag(null);
      const aimed = useStudio.getState().aim;
      useStudio.setState({ aim: null });
      if (!state || state.kind !== 'move') {
        // a click on one of several chosen: just that one, or its group
        if (!u.shiftKey && was.includes(id) && was.length > 1) select(mine);
        return;
      }
      const { dx, dy, grid, slot, onto, into, by, hand } = state;
      // what the drag left behind stays closed up, wherever the thing itself went
      const tidy = (d: Doc): Doc => {
        const els = { ...d.els };
        for (const [x, w] of Object.entries(by)) if (els[x] && !carried.has(x)) els[x] = shifted(els[x], Math.round(rs0[x].x + w.x) - rs0[x].x, Math.round(rs0[x].y + w.y) - rs0[x].y);
        return { ...d, els };
      };
      if (lift && !aimed && !into && !onto) { setLanding({ ids: carried, lift }); down.current = window.setTimeout(() => setLanding(null), LANDING); }
      if (aimed) return moveTo(ids, aimed, tidy(doc0));
      if (into) return moveTo(ids, doc0.els[into].open!, tidy(doc0));
      if (onto) return commit(ontoStack(tidy(doc0), onto, [...ids].sort((a, b) => (rs0[a].y - rs0[b].y) || (rs0[a].x - rs0[b].x))), { selection: [onto] });
      let next = doc0;
      if (grid && slot) {
        // into the grid, keeping the order they were in
        const order = [...ids].sort((a, b) => (rs0[a].y - rs0[b].y) || (rs0[a].x - rs0[b].x));
        next = intoGrid(tidy(doc0), order, grid, slot);
      } else {
        const to = clusters && drawn ? clusters.drop(useStudio.getState().cam.k) : null;
        const els = { ...(to ? doc0 : tidy(doc0)).els };
        // where the clusters put it, on whole px
        const go = (x: string) => (to && rs0[x] ? { x: Math.round(rs0[x].x + (to[x]?.x ?? 0)) - rs0[x].x, y: Math.round(rs0[x].y + (to[x]?.y ?? 0)) - rs0[x].y } : { x: dx + (hand[x]?.x ?? 0), y: dy + (hand[x]?.y ?? 0) });
        let z = topZ(doc0, s.space);
        // out of their grids: each keeps its size and goes where it was let go
        const leaving = ids.filter((x) => els[x].in);
        outOfGrids(els, leaving);
        for (const x of Object.keys(to ?? {})) if (!carried.has(x)) els[x] = shifted(els[x], go(x).x, go(x).y);
        for (const x of ids) {
          const el = els[x], r = rs0[x], g = go(x);
          if (leaving.includes(x)) {
            const it = el.kind === 'image' && el.item ? useStore.getState().items[el.item] : undefined;
            els[x] = { ...el, x: Math.round(r.x + g.x), y: Math.round(r.y + g.y), w: Math.round(r.w), h: Math.round(own(x).h), z: z++, ...(it ? { crop: undefined } : {}) };
          }
          else els[x] = shifted(el, g.x, g.y);
        }
        next = { ...doc0, els };
        if (!to && useStudio.getState().magnet && !lone(u) && !hasFrame) {
          // let go on top of something: it slides off to lie beside it
          const rs = placed(next.els, s.space), box = union(ids.map((x) => rs[x]).filter(Boolean))!;
          const st = settle(box, solid);
          if (st.dx || st.dy) for (const x of ids) next.els[x] = shifted(next.els[x], st.dx, st.dy);
        }
      }
      if (useStudio.getState().clusters) next = regrown(doc0, next, s.space);
      commit(next);
    };
    addEventListener('pointermove', go); addEventListener('pointerup', upp); addEventListener('keydown', key, true); addEventListener('keyup', key, true);
    document.documentElement.classList.toggle('copying', copied);
    if (going && last) move(last, true);
    };
    run(false, false);
  };

  /**
   * Resizing from any edge or corner: the side that's held moves, the other stays put.
   * A picture keeps its shape (⇧ for any shape, cropping to fit), a folder stays square, words find their own height.
   */
  const onSize = (e: React.PointerEvent, id: string, dir: string) => {
    e.stopPropagation();
    const d0 = useStudio.getState().doc, el = d0.els[id], r = rects[id], p0 = toWorld(e.clientX, e.clientY);
    if (!el || !r) return;
    select([id]);
    const L = dir.includes('w'), R = dir.includes('e'), T = dir.includes('n'), B = dir.includes('s');
    let first = true, sized: Record<string, El> | null = null;
    // cropping: the picture stays where it is and the edges go anywhere on it (⇧ keeps the shape)
    const item = el.item ? useStore.getState().items[el.item] : undefined, cropped = useStudio.getState().cropping === id && !el.in && item ? placeIn(r.w, r.h, (item.h || 1) / (item.w || 1), el.crop) : null;
    const move = (m: PointerEvent) => {
      const q = toWorld(m.clientX, m.clientY), dx = q.x - p0.x, dy = q.y - p0.y;
      if (cropped) {
        const p = { x: r.x + cropped.left, y: r.y + cropped.top, w: cropped.w, h: cropped.h }, least = 24;
        let x0 = r.x, y0 = r.y, x1 = r.x + r.w, y1 = r.y + r.h;
        if (L) x0 = clamp(x0 + dx, p.x, x1 - least);
        if (R) x1 = clamp(x1 + dx, x0 + least, p.x + p.w);
        if (T) y0 = clamp(y0 + dy, p.y, y1 - least);
        if (B) y1 = clamp(y1 + dy, y0 + least, p.y + p.h);
        if (m.shiftKey && (L || R) && (T || B)) {
          const k = Math.min((x1 - x0) / r.w, (y1 - y0) / r.h);
          if (L) x0 = x1 - r.w * k; else x1 = x0 + r.w * k;
          if (T) y0 = y1 - r.h * k; else y1 = y0 + r.h * k;
        }
        const w = Math.round(x1 - x0), h = Math.round(y1 - y0), x = Math.round(x0), y = Math.round(y0), whole = Math.max(w, h / (p.h / p.w));
        const share = (room: number, off: number) => (room < 0.5 ? 0.5 : clamp(off / room, 0, 1));
        setDrag({ kind: 'size', id, w, h, x, y });
        live({ ...d0, els: { ...d0.els, [id]: { ...el, x, y, w, h, crop: { s: Math.max(1, p.w / whole), x: share(p.w - w, x - p.x), y: share(p.h - h, y - p.y) } } } }, first);
        first = false;
        return;
      }
      const [minW, minH] = el.in ? [24, 24] : leastOf(el);
      let w = Math.max(minW, r.w + (R ? dx : L ? -dx : 0)), h = Math.max(minH, r.h + (B ? dy : T ? -dy : 0));
      const ratio = el.in ? 0 : (el.kind === 'image' || el.kind === 'ink' || el.kind === 'stack') && !m.shiftKey ? el.h / el.w : el.kind === 'frame' ? ratioOf(el) : el.kind === 'folder' && el.look !== 'card' ? 1 : 0; // in a grid, cells: pictures crop to fit
      if (ratio) { if (L || R) h = w * ratio; else w = h / ratio; }
      if ((el.kind === 'grid' && !(T || B)) || el.kind === 'text' || el.kind === 'table') h = r.h;
      const x = L ? r.x + r.w - w : r.x, y = T ? r.y + r.h - h : r.y;
      setDrag({ kind: 'size', id, w, h, x, y });
      const els = { ...d0.els };
      if (el.kind === 'grid') {
        const l = gridLayout(el, d0.els), step = l.cell + l.gap;
        if (!(T || B)) {
          // by its side: more columns, or fewer. Always worked out from how it was, so pulling it back gives back the same grid
          const n = clamp(Math.round((w + l.gap) / step), 1, MOST_COLS);
          Object.assign(els, n === l.cols ? {} : withColumns(d0.els, id, n));
          const to = gridLayout(els[id], els);
          els[id] = { ...els[id], x: Math.round(L ? r.x + r.w - to.w : r.x), w: Math.round(to.w) };
          setDrag({ kind: 'size', id, w: to.w, h: to.h, x: els[id].x, y: el.y, cols: true });
        } else {
          // by a corner: all of it bigger or smaller
          const cell = Math.round(clamp((Math.max(w, (h / r.h) * r.w) + l.gap) / l.cols - l.gap, 48, 480)), to = gridLayout({ ...el, cell }, d0.els);
          els[id] = { ...el, cell, w: Math.round(to.w), x: Math.round(L ? r.x + r.w - to.w : r.x), y: Math.round(T ? r.y + r.h - to.h : r.y) };
        }
      } else if (el.in && els[el.in]) {
        // in a grid: only a dashed outline of the cells it will cover; nothing moves until it's let go
        const g = els[el.in], l = gridLayout(g, d0.els), step = l.cell + l.gap, cells = (v: number) => Math.max(1, Math.round((v + l.gap) / step));
        sized = withSizeFrom(d0.els, id, (w + l.gap) / step, cells(h), L, T);
        let to = gridLayout(sized[g.id], sized);
        // as good as it was: nothing to do
        if (to.cols === l.cols && Math.abs(to.at[id].w - r.w) < 2 && Math.abs(to.at[id].h - r.h) < 2) { sized = null; to = l; }
        setDrag({ kind: 'cells', id, mark: to.at[id], grid: g.id, cols: to.cols, at: sized ? sized[g.id] : g });
        return;
      } else els[id] = { ...el, x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
      live({ ...d0, els }, first);
      first = false;
    };
    const upp = () => {
      setDrag(null); removeEventListener('pointermove', move); removeEventListener('pointerup', upp);
      // let go in a grid: now it takes its new size, and whatever's in its way moves
      const now = useStudio.getState(), space = el.space;
      if (sized) commit(now.clusters ? regrown(d0, { ...d0, els: sized }, space) : { ...d0, els: sized });
      else if (el.kind === 'grid' && !first && now.clusters) live(regrown(d0, now.doc, space), false);
    };
    addEventListener('pointermove', move); addEventListener('pointerup', upp);
  };

  /** Several things chosen: dragging a corner of the box round them scales them all together, from the opposite corner. */
  const onGroupSize = (e: React.PointerEvent, dir: string) => {
    e.stopPropagation();
    const d0 = useStudio.getState().doc, ids = useStudio.getState().selection.filter((x) => d0.els[x] && !d0.els[x].in && !d0.els[x].locked);
    const rs = placed(d0.els, useStudio.getState().space), box = union(ids.map((x) => (d0.els[x].kind === 'arrow' ? arrowBox(d0.els[x], rs) : rs[x])).filter(Boolean));
    if (!box || ids.length < 2) return;
    const L = dir.includes('w'), T = dir.includes('n');
    const ax = L ? box.x + box.w : box.x, ay = T ? box.y + box.h : box.y, p0 = toWorld(e.clientX, e.clientY);
    let first = true;
    const move = (m: PointerEvent) => {
      const q = toWorld(m.clientX, m.clientY);
      const sx = (box.w + (L ? p0.x - q.x : q.x - p0.x)) / box.w, sy = (box.h + (T ? p0.y - q.y : q.y - p0.y)) / box.h;
      // no smaller than the first of them can go
      const least = Math.max(0.1, ...ids.filter((id) => d0.els[id].kind !== 'arrow').map((id) => Math.min(1, leastOf(d0.els[id])[0] / Math.max(1, d0.els[id].w))));
      const s = Math.max(least, sx, sy);
      const els = { ...d0.els };
      for (const id of ids) {
        const el = d0.els[id], at = (v: number, a: number) => Math.round(a + (v - a) * s);
        if (el.kind === 'arrow') { const to = (end?: El['from']) => (end && !end.el ? { ...end, x: at(end.x, ax), y: at(end.y, ay) } : end); els[id] = { ...el, from: to(el.from), to: to(el.to), ...(el.bend ? { bend: Math.round(el.bend * s) } : {}) }; continue; }
        const next: El = { ...el, x: at(el.x, ax), y: at(el.y, ay), w: Math.round(el.w * s), h: Math.round(el.h * s) };
        if (el.kind === 'text') next.size = Math.max(6, Math.round((el.size ?? 28) * s * 10) / 10);
        if (el.kind === 'grid') next.cell = Math.max(24, Math.round(cellOf(el) * s));
        els[id] = next;
      }
      live({ ...d0, els }, first);
      first = false;
    };
    const upp = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', upp); };
    addEventListener('pointermove', move); addEventListener('pointerup', upp);
  };

  /** The invisible edges and corners each thing can be resized by, with the pointer showing which way. */
  const edges = (el: El) => {
    if (el.locked || tool !== 'select' || editing === el.id || drag || el.kind === 'mind') return null;
    const sideways = el.kind === 'text' || el.kind === 'table', grid = el.kind === 'grid'; // its sides for columns, its corners for size
    const t = 7 / cam.k, c = 12 / cam.k;
    if (el.in) {
      // in a grid: two corners to pull by, which make it bigger or smaller by whole cells, each its own way
      const k = cam.k;
      return (['se', 'nw'] as const).map((d) => {
        const [x, y] = d === 'se' ? ['right', 'bottom'] : ['left', 'top'], [X, Y] = d === 'se' ? ['Right', 'Bottom'] : ['Left', 'Top'];
        return (
          <div key={d} data-edge={d} title="Drag to change how many cells it covers"
            className={`pointer-events-auto absolute z-10 ${together?.how === 'all' && selection.includes(el.id) ? 'hidden' : selection.includes(el.id) ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'} transition-opacity`}
            style={{ [x]: -3 / k, [y]: -3 / k, width: 16 / k, height: 16 / k, cursor: 'nwse-resize' }}
            onPointerDown={(ev) => { if (ev.button === 0) onSize(ev, el.id, d); }}>
            <div className={`absolute border-white ${d === 'se' ? 'rounded-br-[6px]' : 'rounded-tl-[6px]'}`} style={{ [x]: 3 / k, [y]: 3 / k, width: 10 / k, height: 10 / k, [`border${X}Width`]: 2.5 / k, [`border${Y}Width`]: 2.5 / k, filter: 'drop-shadow(0 0 0.7px rgb(0 0 0 / 0.9)) drop-shadow(0 0 1.5px rgb(0 0 0 / 0.6))' }} />
          </div>
        );
      });
    }
    const zones: [string, React.CSSProperties, string][] = [
      ['e', { right: -t / 2, top: c, bottom: c, width: t }, 'ew-resize'],
      ['w', { left: -t / 2, top: c, bottom: c, width: t }, 'ew-resize'],
      ...(sideways ? [] : [
        ['s', { bottom: -t / 2, left: c, right: c, height: t }, 'ns-resize'],
        ['n', { top: -t / 2, left: c, right: c, height: t }, 'ns-resize'],
        ['se', { right: -t / 2, bottom: -t / 2, width: c, height: c }, 'nwse-resize'],
        ['nw', { left: -t / 2, top: -t / 2, width: c, height: c }, 'nwse-resize'],
        ['ne', { right: -t / 2, top: -t / 2, width: c, height: c }, 'nesw-resize'],
        ['sw', { left: -t / 2, bottom: -t / 2, width: c, height: c }, 'nesw-resize'],
      ] as [string, React.CSSProperties, string][]),
    ];
    if (grid) {
      // what's in a grid lies right up to its sides, so these are held from just outside it; the sides show a grip
      const o = 14 / cam.k, held = selection.includes(el.id);
      return ['e', 'w', 'se', 'nw', 'ne', 'sw'].map((d) => {
        const wide = d.length === 1, at: React.CSSProperties = { [d.includes('e') ? 'right' : 'left']: -o, width: wide ? o : o * 1.3, ...(wide ? { top: o * 0.4, bottom: o * 0.4 } : { [d.includes('s') ? 'bottom' : 'top']: -o, height: o * 1.3 }) };
        return (
          <div key={d} data-edge={d} title={wide ? 'Drag for more columns, or fewer' : 'Drag to make it all bigger or smaller'} className="group/edge pointer-events-auto absolute z-10" style={{ ...at, cursor: wide ? 'ew-resize' : d === 'se' || d === 'nw' ? 'nwse-resize' : 'nesw-resize' }}
            onPointerDown={(ev) => { if (ev.button === 0) onSize(ev, el.id, d); }}>
            {wide ? <i data-chrome className={`absolute top-1/2 rounded-full bg-(--s-ink) transition-opacity ${held ? 'opacity-50' : 'opacity-0'} group-hover/edge:opacity-100`} style={{ [d === 'e' ? 'left' : 'right']: 5 / cam.k, width: 4 / cam.k, height: 32 / cam.k, marginTop: -16 / cam.k }} /> : null}
          </div>
        );
      });
    }
    return zones.map(([d, style, cursor]) => (
      <div key={d} data-edge={d} className="pointer-events-auto absolute z-10" style={{ ...style, cursor }} onPointerDown={(ev) => { if (ev.button === 0) onSize(ev, el.id, d); }} />
    ));
  };

  // pictures dragged in from the library drawer, or files from the computer
  const onDragOver = (e: React.DragEvent) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; holdOver(e.clientX, e.clientY); };
  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const at = { ...toWorld(e.clientX, e.clientY), drop: true }, inFolder = !!useStudio.getState().over;
    holdOver(null);
    const id = e.dataTransfer.getData('application/x-silo-item');
    const items = useStore.getState().items;
    if (id && items[id]) {
      const { next, id: made } = placeImage(items[id], at);
      return commit(next, { selection: [made] });
    }
    const files = [...e.dataTransfer.files], board = files.find(isBoardFile);
    if (board) return void openBoardFile(board);
    const uri = e.dataTransfer.getData('text/uri-list').split('\n').map((x) => x.trim()).filter((x) => /^https?:/.test(x));
    useStore.setState({ toast: 'Adding to your library…' });
    let got: Item[] = [];
    try {
      for (const f of files) got.push(...(await backend.importFile(f.name, f)));
      if (!files.length && uri.length) got = await backend.importWeb(uri, '');
    } catch { /* told below */ }
    if (!got.length) return useStore.setState({ toast: "There's no picture in that." });
    useStore.setState((s) => ({ toast: null, items: { ...s.items, ...Object.fromEntries(got.map((i) => [i.id, i])) } }));
    let doc = useStudio.getState().doc;
    const made: string[] = [];
    got.forEach((item, i) => { const r = placeImage(item, inFolder ? at : { x: at.x + i * 30, y: at.y + i * 30 }, doc); doc = r.next; made.push(r.id); });
    commit(doc, { selection: made });
  };

  // what's drawn where, while something's being moved or resized
  const moving = drag?.kind === 'move' ? new Set(drag.ids) : null;
  const shown = (el: El): Rect | null => {
    const r = rects[el.id];
    if (!r) return null;
    if (drag?.kind === 'size' && drag.id === el.id && !el.in && el.kind !== 'grid') return { x: drag.x, y: drag.y, w: drag.w, h: drag.h };
    if (moving && drag?.kind === 'move') {
      const by = moving.has(el.id) || (el.in && moving.has(el.in));
      const own = drag.hand[el.id] ?? (el.in ? drag.hand[el.in] : undefined);
      if (by) return { ...r, x: r.x + drag.dx + (own?.x ?? 0), y: r.y + drag.dy + (own?.y ?? 0) };
      const over = drag.by[el.id] ?? (el.in ? drag.by[el.in] : undefined);
      if (over) return { ...r, x: r.x + over.x, y: r.y + over.y };
    }
    return r;
  };
  // a thing on a frame takes the colours that read on that frame
  const light = useStore((s) => s.settings.theme === 'light');
  const frames = here.filter((f) => f.kind === 'frame').sort((a, b) => b.z - a.z);
  const onAt = (x: number, y: number): 'light' | 'dark' | undefined => {
    const f = frames.find((q) => { const b = shown(q); return b && inRect({ x, y }, b); });
    if (!f) return undefined;
    const isLight = f.color ? inkOn(f.color) !== '#fff' : true; // without a colour of its own a frame is light, in either theme
    return isLight === light ? undefined : isLight ? 'light' : 'dark';
  };
  const lively = moving || settling ? Object.fromEntries(Object.entries(rects).map(([id, r0]) => { const r = doc.els[id] ? shown(doc.els[id]) ?? r0 : r0, o = settling && springs.current?.at(id); return [id, o ? { ...r, x: r.x + o.x, y: r.y + o.y } : r]; })) : rects;
  useLayoutEffect(() => {
    if (drag?.kind === 'move') drawnAt.current = { x: drag.dx, y: drag.dy };
    if (!springs.current) return;
    const d = drag?.kind === 'move' && inHand.current ? { ids: inHand.current, x: drag.dx, y: drag.dy } : null;
    // arrows are drawn here, so they need the new places before anything's seen
    if (springs.current.sync(d, cam.k) && springs.current.tied) beat((n) => n + 1);
  });
  /** What picking it up, or putting it down, does to how it's drawn. */
  const raised = (el: El): React.CSSProperties => {
    const up = drag?.kind === 'move' && drag.lift && (moving!.has(el.id) || (el.in && moving!.has(el.in))) ? drag.lift : null, was = up ?? (landing?.ids.has(el.id) ? landing.lift : null), r = rects[el.id];
    if (!was || !r) return {};
    const by = up ? up.by[el.id] ?? (el.in ? up.by[el.in] : undefined) : undefined;
    // it all grows from the one place it's held by, so what's in a grid stays together
    const from = held.current[el.id] ?? r;
    return { transformOrigin: `${was.at.x - from.x}px ${was.at.y - from.y}px`, scale: up ? String(up.s) : '1', translate: by ? `${by.x}px ${by.y}px` : '0px 0px', ...(up ? { ['--s-drop' as string]: 'var(--s-raised)', ['--s-cast' as string]: 'var(--s-cast-raised)' } : {}) };
  };
  // a grid that's got a new place is on a spring, and what's in it along with it; otherwise things in it glide as they always do
  const gridsAt = useRef<Record<string, string>>({}), gridsNow = Object.fromEntries(here.filter((x) => x.kind === 'grid').map((x) => { const r = shown(x); return [x.id, r ? `${r.x},${r.y}` : '']; }));
  useLayoutEffect(() => { gridsAt.current = gridsNow; });
  const columning = drag?.kind === 'size' && !!drag.cols;
  // a grid that gets more columns, or fewer, says so over its top: while it's pulled, and for a moment after anything else did it
  const colsNow = Object.fromEntries(here.filter((x) => x.kind === 'grid' && rects[x.id]).map((x) => [x.id, gridLayout(x, doc.els).cols])), colsKey = JSON.stringify(colsNow), colsWere = useRef<{ space: string; at: Record<string, number> }>({ space: '', at: {} });
  const [told, setTold] = useState<{ id: string; from: number; to: number } | null>(null), telling = useRef(0);
  useEffect(() => {
    const was = colsWere.current;
    colsWere.current = { space, at: colsNow };
    if (was.space !== space) return setTold(null);
    const id = Object.keys(colsNow).find((x) => was.at[x] !== undefined && was.at[x] !== colsNow[x]);
    if (!id) return;
    setTold((t) => ({ id, from: t?.id === id ? t.from : was.at[id], to: colsNow[id] }));
  }, [colsKey, space]);
  useEffect(() => { clearTimeout(telling.current); if (told && !columning) telling.current = window.setTimeout(() => setTold(null), 1500); return () => clearTimeout(telling.current); }, [told, columning]);
  const telled = drag?.kind === 'cells' ? (drag.cols !== colsNow[drag.grid] ? { id: drag.grid, from: colsNow[drag.grid], to: drag.cols } : null) : told ?? (columning && drag?.kind === 'size' ? { id: drag.id, from: colsNow[drag.id], to: colsNow[drag.id] } : null);
  const rides = (el: El) => settling && (!el.in || (gridsAt.current[el.in] ?? gridsNow[el.in]) !== gridsNow[el.in]);
  const slid = (end?: El['from']) => (end && !end.el && drag?.kind === 'move' ? { ...end, x: end.x + drag.dx, y: end.y + drag.dy } : end);
  const together = groupOf(doc.els, selection);
  const chosenBox = union(selection.map((id) => (doc.els[id]?.kind === 'arrow' ? arrowBox(doc.els[id], rects) : doc.els[id] ? shown(doc.els[id]) : null)).filter(Boolean) as Rect[]);

  return (
    <div
      ref={stage}
      data-studio-stage
      className={`absolute inset-x-0 bottom-0 top-12`}
      style={{ cursor: panning ? 'grabbing' : tool === 'ink' ? (pen.erase ? ERASER : 'crosshair') : tool !== 'select' && tool !== 'image' ? PLACE : 'default', background: 'var(--s-paper)' }}
      onPointerDown={onStage}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragLeave={() => holdOver(null)}
    >
      {/* with the bar at the top away, its strip is canvas too */}
      {calm ? <div className="absolute inset-x-0 -top-12 h-12" /> : null}
      <div data-studio-world className="absolute left-0 top-0 origin-top-left" style={{ transform: `translate(${cam.x}px, ${cam.y}px) scale(${cam.k})` }}>
        {/* the shadows of what's in the grids, under all of it: they lie too close together to cast their own */}
        {here.filter((el) => el.in && rects[el.id] && casts(el)).map((el) => {
          const r = shown(el)!, g = doc.els[el.in!], up = moving?.has(el.id) || moving?.has(g.id), high = up || landing?.ids.has(el.id);
          return <div key={`${el.id}:s`} data-cast={el.id} className="pointer-events-none absolute" style={{ left: r.x, top: r.y, width: r.w, height: r.h, zIndex: (high ? 100000 : 0) + g.z, boxShadow: 'var(--s-drop)', borderRadius: g.radius != null ? g.radius : 'var(--s-corner)', transition: drag && !columning ? PICK_UP : rides(el) ? `width 160ms ease, height 160ms ease, ${PUT_DOWN}` : `left 160ms ease, top 160ms ease, width 160ms ease, height 160ms ease, ${PUT_DOWN}`, opacity: fitting && !fitting.has(el.id) ? 0.12 : 1, ...raised(el), ...(up && drag?.kind === 'move' && drag.lift ? { boxShadow: 'var(--s-raised)' } : {}) }} />;
        })}
        {drawn.map((el) => {
          if (el.kind === 'arrow') return null;
          const r = shown(el);
          if (!r) return null;
          const lifted = moving?.has(el.id) || (el.in && moving?.has(el.in));
          // a whole group has one line round it, not one round each
          const isChosen = selection.includes(el.id) && together?.how !== 'all' && !(drag?.kind === 'move' && drag.lift && drag.ids.length > 1), icon = isIcon(el);
          // a picture with words under it: the line goes round both, and the caption draws it (it knows how tall it is)
          const captioned = el.kind === 'image' && !el.in && (!!el.caption || editing === el.id);
          const box = captioned ? null : isChosen ? <div data-chrome className="pointer-events-none absolute" style={{ borderRadius: el.kind === 'grid' || icon ? 6 : `calc(var(--r, var(--s-corner)) + ${3 / cam.k}px)`, inset: (icon ? -6 : -3) / cam.k, boxShadow: `0 0 0 ${1.5 / cam.k}px var(--s-outline)` }} />
            : icon && tool === 'select' ? <div data-chrome className="pointer-events-none absolute opacity-0 group-hover:opacity-50" style={{ borderRadius: 6, inset: -6 / cam.k, boxShadow: `0 0 0 ${1 / cam.k}px var(--s-outline)` }} /> : null;
          return (
            <div
              key={el.id}
              data-el={el.id}
              data-kind={el.kind}
              data-onto={drag?.kind === 'move' && drag.onto === el.id ? '' : undefined}
              data-on={el.kind === 'frame' ? undefined : onAt(r.x + r.w / 2, r.y + r.h / 2)}
              data-ring={captioned ? (isChosen ? 'chosen' : tool === 'select' && !drag ? 'hover' : undefined) : undefined}
              className={`group absolute ${el.kind !== 'grid' && !icon && !captioned && !isChosen && !drag && tool === 'select' ? 'hover:outline hover:outline-1 hover:outline-offset-2 hover:outline-(--s-outline)/50' : ''}`}
              style={{
                left: r.x, top: r.y, width: r.w, height: el.kind === 'text' && !el.in ? undefined : r.h, minHeight: el.kind === 'text' && !el.in ? r.h : undefined,
                zIndex: el.in && editing === el.id ? 90000 : lifted || landing?.ids.has(el.id) ? 100000 + (el.in && !lifted ? doc.els[el.in]?.z ?? 0 : el.z) : el.in ? doc.els[el.in]?.z ?? 0 : el.z,
                transition: drag && !columning ? PICK_UP : rides(el) ? `width 160ms ease, height 160ms ease, ${PUT_DOWN}` : `left 160ms ease, top 160ms ease, width 160ms ease, height 160ms ease, ${PUT_DOWN}`,
                opacity: lifted && drag?.kind === 'move' && (drag.grid || drag.onto || drag.into || aim) ? 0.6 : cut.includes(el.id) || (el.in && cut.includes(el.in)) ? 0.35 : fitting && !fitting.has(el.id) ? 0.12 : 1,
                ...skin(el),
                ...raised(el),
                ...(captioned ? { ['--o' as string]: `${1 / cam.k}px` } : {}),
                ...(el.in ? { ['--r' as string]: doc.els[el.in]?.radius != null ? `${doc.els[el.in].radius}px` : 'var(--s-corner)', borderRadius: 'var(--r)' } : {}),
                // a grid is taken by its heading; what's in it, each on its own
                // a frame by its name, a drawing by its line: around them, the canvas
                ...(el.kind === 'grid' || el.kind === 'frame' || el.kind === 'ink' ? { pointerEvents: 'none' as const } : {}),
              }}
              onPointerDown={(e) => onEl(e, el.id)}
              onDoubleClick={(e) => {
                e.stopPropagation();
                // on a group: into it, to choose or move one thing; again opens that thing
                if (together?.how === 'all' && together.ids.includes(el.id)) return select([el.id]);
                if (el.kind === 'folder' && el.open) return enter(el.open);
                if (el.kind === 'image' && el.item && useStore.getState().items[el.item]) return openPicture(el.item);
                if (el.kind === 'stack') return useStudio.setState({ stack: el.id, selection: [el.id] });
                if (el.kind === 'doc') return useStudio.setState({ writing: el.id, selection: [el.id] });
                if (el.kind === 'link' && el.url) return void backend.openWeb(el.url).catch(() => {});
                if (['note', 'text', 'grid', 'todo', 'link', 'quote', 'swatch', 'table', 'mind', 'frame'].includes(el.kind)) useStudio.setState({ editing: el.id, selection: [el.id] });
              }}
            >
              <Card e={el} r={r} editing={editing === el.id} chrome={icon ? <>{edges(el)}{box}</> : null} />
              {icon ? null : edges(el)}
              {icon ? null : box}
              {el.locked && selection.includes(el.id) ? <div className="pointer-events-none absolute right-1 top-1 rounded-[4px] bg-black/60 px-1 text-label text-white">locked</div> : null}
            </div>
          );
        })}
        {inking ? (
          <svg className="pointer-events-none absolute left-0 top-0 overflow-visible" data-on={onAt(inking[0], inking[1])} style={{ zIndex: 400000 }} width="1" height="1">
            <path d={inkPath(inking)} fill="none" stroke={penInk(pen.color)} strokeWidth={pen.marker ? pen.size * 4 : pen.size} strokeLinecap="round" strokeLinejoin="round" style={{ opacity: pen.marker ? 'var(--s-marker)' : 1 }} />
          </svg>
        ) : null}
        {drag?.kind === 'move' ? drag.guides.map((g, i) => (
          <div key={i} className="pointer-events-none absolute z-[300000] bg-(--s-guide)" style={{ left: g.x1, top: g.y1, width: Math.max(g.x2 - g.x1, 1 / cam.k), height: Math.max(g.y2 - g.y1, 1 / cam.k) }} />
        )) : null}
        {/* arrows, over everything; only their lines take clicks */}
        <svg className="pointer-events-none absolute left-0 top-0 overflow-visible" style={{ zIndex: 150000, opacity: fitting ? 0.15 : 1 }} width="1" height="1">
          {here.filter((a) => a.kind === 'arrow').map((a) => {
            // while things are moved, their arrows go along
            const c = curveOf(drag?.kind === 'move' && moving?.has(a.id) ? { ...a, from: slid(a.from), to: slid(a.to) } : a, lively), chosen = selection.includes(a.id), thick = a.size ?? ARROW, z = 1 / Math.max(0.5, Math.min(cam.k, 1.5)), w = thick * z, col = inkVar(a.color);
            return (
              <g key={a.id} data-arrow={a.id} data-on={onAt(c.mid.x, c.mid.y)}>
                <path d={c.d} fill="none" stroke="transparent" strokeWidth={Math.max(16 / cam.k, w + 8 / cam.k)} style={{ pointerEvents: 'stroke', cursor: chosen && !a.locked ? 'grab' : 'pointer' }} onPointerDown={(ev) => onArrow(ev, a.id, 'body')} />
                {(() => {
                  // chosen: the same thin line, in the choosing colour
                  const ink = chosen ? 'var(--s-select)' : col, [hs, he] = headsOf(a), bs = headFor(thick, hs) * z, be = headFor(thick, he) * z;
                  const ends = [endShape(he, c.e, c.c, be), endShape(hs, c.s, c.c, bs)];
                  return (
                    <>
                      <path d={lineOf(c, covers(hs, bs), covers(he, be))} fill="none" stroke={ink} strokeWidth={w} strokeLinecap="round" strokeDasharray={a.dash ? `${(8 + 2 * thick) * z} ${(5 + 1.5 * thick) * z}` : undefined} />
                      {ends.map((sh, i) => (sh ? <path key={i} d={sh.d} fill={sh.fill ? ink : 'none'} stroke={ink} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" /> : null))}
                    </>
                  );
                })()}
                {chosen && selection.length === 1 && !a.locked && !drag ? (
                  <>
                    {(['from', 'to'] as const).map((k) => { const pt = k === 'from' ? c.s : c.e; return (
                      <circle key={k} cx={pt.x} cy={pt.y} r={5 / cam.k} fill="white" stroke="var(--s-select)" strokeWidth={1.5 / cam.k} style={{ pointerEvents: 'all', cursor: 'move' }} onPointerDown={(ev) => onArrow(ev, a.id, k)} />
                    ); })}
                    {/* easier to catch than it looks; less so on a short arrow, where its ends are close by */}
                    <circle data-bend cx={c.mid.x} cy={c.mid.y} r={Math.max(6, Math.min(14, Math.hypot(c.e.x - c.s.x, c.e.y - c.s.y) * cam.k * 0.2)) / cam.k} fill="transparent" style={{ pointerEvents: 'all', cursor: 'grab' }} onPointerDown={(ev) => onArrow(ev, a.id, 'bend')}><title>Drag to bend</title></circle>
                    <circle cx={c.mid.x} cy={c.mid.y} r={5.5 / cam.k} fill="var(--s-select)" stroke="white" strokeWidth={1.5 / cam.k} style={{ pointerEvents: 'none' }} />
                  </>
                ) : null}
              </g>
            );
          })}
        </svg>
        {/* inside a group: where it is, faintly */}
        {together?.how === 'part' && !drag && !editing ? (() => {
          const b = union(together.ids.map((id) => (doc.els[id].kind === 'arrow' ? arrowBox(doc.els[id], rects) : shown(doc.els[id]))).filter(Boolean) as Rect[]);
          return b ? <div data-in-group className="pointer-events-none absolute z-[199999] rounded-[3px] border-dashed border-(--s-outline)/50" style={{ left: b.x - 8 / cam.k, top: b.y - 8 / cam.k, width: b.w + 16 / cam.k, height: b.h + 16 / cam.k, borderWidth: 1 / cam.k }} /> : null;
        })() : null}
        {/* several chosen: one box round them all, with corners to scale them together */}
        {selection.length > 1 && chosenBox && !drag && !settling && !editing && selection.every((id) => doc.els[id] && !doc.els[id].in) && selection.some((id) => doc.els[id].kind !== 'arrow') ? (
          <div data-group={together?.how} className={`pointer-events-none absolute z-[200000] rounded-[3px] border ${together?.how === 'all' ? 'border-(--s-select)' : 'border-dashed border-(--s-select)/70'}`} style={{ left: chosenBox.x - 6 / cam.k, top: chosenBox.y - 6 / cam.k, width: chosenBox.w + 12 / cam.k, height: chosenBox.h + 12 / cam.k, borderWidth: 1 / cam.k }}>
            {(['nw', 'ne', 'sw', 'se'] as const).map((d) => (
              <div key={d} data-group-corner={d} className="pointer-events-auto absolute rounded-[2px] border border-(--s-select) bg-white"
                style={{ width: 9 / cam.k, height: 9 / cam.k, borderWidth: 1.5 / cam.k, [d.includes('n') ? 'top' : 'bottom']: -5 / cam.k, [d.includes('w') ? 'left' : 'right']: -5 / cam.k, cursor: d === 'nw' || d === 'se' ? 'nwse-resize' : 'nesw-resize' }}
                onPointerDown={(ev) => { if (ev.button === 0) onGroupSize(ev, d); }} />
            ))}
          </div>
        ) : null}
        {telled && rects[telled.id] && doc.els[telled.id]?.kind === 'grid' ? (() => {
          const g = drag?.kind === 'cells' ? drag.at : shown(doc.els[telled.id])!, l = gridLayout(doc.els[telled.id], doc.els), k = cam.k, n = telled.to, step = l.cell + l.gap;
          return (
            <>
              {/* where the columns are, faintly, while they change */}
              {drag && (columning || drag.kind === 'cells') ? Array.from({ length: n }, (_, c) => <div key={c} data-column className="pointer-events-none absolute z-[290000] bg-(--s-select)/10" style={{ left: g.x + c * step, top: g.y + (l.top - doc.els[telled.id].y), width: l.cell, height: l.h - (l.top - doc.els[telled.id].y), borderRadius: 6, boxShadow: `inset 0 0 0 ${1 / k}px color-mix(in srgb, var(--s-ink) 55%, transparent), 0 0 0 ${1 / k}px color-mix(in srgb, var(--s-paper) 70%, transparent)` }} />) : null}
              <div data-columns-told role="status" className="pointer-events-none absolute z-[300001] flex items-center whitespace-nowrap rounded-full bg-(--s-ink) font-medium tabular-nums text-(--s-paper) shadow-(--s-float)"
                style={{ left: g.x + (n * step - l.gap) / 2, top: g.y, height: 28, padding: '0 12px', fontSize: 13, transformOrigin: '0 0', transform: `scale(${1 / k}) translate(-50%, calc(-100% - 10px))` }}>
                {telled.from !== n ? <><span className="opacity-60">{telled.from}</span><span className="mx-1.5 opacity-60">→</span></> : null}{n} {n === 1 ? 'column' : 'columns'}
              </div>
            </>
          );
        })() : null}
        {drag?.kind === 'cells' ? (() => {
          // two tones, one on the other: whatever lies under it, light or dark, one of them stands out
          const u = 1 / cam.k, m = drag.mark, box = { x: 2 * u, y: 2 * u, width: Math.max(0, m.w - 4 * u), height: Math.max(0, m.h - 4 * u), rx: 6, fill: 'none' };
          return (
            <svg data-cells className="pointer-events-none absolute z-[300000] overflow-visible" style={{ left: m.x, top: m.y, width: m.w, height: m.h }}>
              <rect {...box} fill="var(--s-paper)" fillOpacity={0.28} stroke="none" />
              <rect {...box} stroke="var(--s-paper)" strokeWidth={5 * u} strokeOpacity={0.9} />
              <rect {...box} stroke="var(--s-ink)" strokeWidth={2 * u} strokeDasharray={`${7 * u} ${5 * u}`} />
            </svg>
          );
        })() : null}
        {[drag?.kind === 'move' ? drag.onto ?? drag.into : over].map((held) => held && rects[held] ? (() => { const o = rects[held], g = 10 / cam.k; return <div key={held} data-onto-ring className="pointer-events-none absolute z-[300000] border-(--s-select)" style={{ left: o.x - g, top: o.y - g, width: o.w + g * 2, height: o.h + g * 2, borderWidth: 2 / cam.k, borderRadius: 14 / cam.k }} />; })() : null)}
        {drag?.kind === 'move' && drag.mark ? <div className="pointer-events-none absolute z-[300000] rounded-full bg-(--s-select)" style={{ boxShadow: `0 0 0 ${1.5 / cam.k}px var(--s-paper)`, ...(drag.mark.w > drag.mark.h
          ? { left: drag.mark.x, top: drag.mark.y - 0.5 / cam.k, width: drag.mark.w, height: 3 / cam.k }
          : { left: drag.mark.x - 1.5 / cam.k, top: drag.mark.y, width: 3 / cam.k, height: drag.mark.h }) }} /> : null}
        {drag?.kind === 'marquee' ? <div className="pointer-events-none absolute z-[300000] border border-(--s-ink)/40 bg-(--s-shade)/[0.04]" style={{ left: drag.r.x, top: drag.r.y, width: drag.r.w, height: drag.r.h, borderWidth: 1 / cam.k }} /> : null}
      </div>
      {chosenBox && !drag && !editing ? (
        <SelectionBar at={{ x: cam.x + (chosenBox.x + chosenBox.w / 2) * cam.k, y: cam.y + chosenBox.y * cam.k - (selection.some((id) => doc.els[id]?.kind === 'frame') ? 22 : 0), bottom: cam.y + (chosenBox.y + chosenBox.h) * cam.k }} />
      ) : null}
      {here.length === 0 ? (
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
          <div>
            <p className="text-head font-medium text-(--s-ink)/70">{doc.spaces[space]?.parent ? 'An empty folder' : 'An empty space'}</p>
            <p className="mt-1.5 max-w-80 text-body text-(--s-muted)">{doc.spaces[space]?.parent ? 'Drag things onto the folder from outside, or cut them there and paste them here. The tools on the left work here too.' : 'Pick a tool on the left and click to put it down. Or drag pictures in from your library or your computer.'}</p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
