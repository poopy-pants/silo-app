/** A picture open large, with its colours down the side: click one to copy it, or put it on the canvas. */
import { Check, ChevronLeft, ChevronRight, Crop, Heart, Info, Maximize, Palette, Plus, Scan, X } from '../icons';
import { paletteOf } from '../colours';
import { themeFrom } from '../components/Theme';
import { inkOn, stackPics } from './cards';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { backend } from '../backend';
import { hasPoster } from '../poster';
import { listenWheel } from '../camera';
import { useSize } from '../components/bits';
import { clamp } from '../geometry';
import { actionFor, comboOf } from '../keys';
import { frames } from '../motion';
import { INSPECTOR, RULES } from '../rules';
import type { Item } from '../types';
import { setFavorite, useStore } from '../store';
import { fresh, GAP, placed, seenAt, type El } from './model';
import { commit, topZ, useStudio } from './state';

/** These colours onto the canvas as a row of swatches: under the picture when it's there, else in the middle. */
export function putSwatches(id: string, list: string[]) {
  const s = useStudio.getState(), cam = s.cam, b = document.querySelector('[data-studio-stage]')!.getBoundingClientRect();
  const rs = placed(s.doc.els, s.space);
  const pic = Object.values(s.doc.els).find((e) => e.space === s.space && e.kind === 'image' && e.item === id && rs[e.id]);
  const at = pic ? { x: rs[pic.id].x, y: rs[pic.id].y + rs[pic.id].h + GAP } : { x: (b.width / 2 - cam.x) / cam.k - (list.length * (120 + GAP)) / 2, y: (b.height / 2 - 60 - cam.y) / cam.k };
  let doc = s.doc, z = topZ(doc, s.space);
  const made: string[] = [];
  list.forEach((c, i) => {
    const e: El = { ...fresh('swatch', s.space, Math.round(at.x + i * (120 + GAP)), Math.round(at.y), z++), w: 120, h: 120, color: c, code: s.canvas.code };
    doc = { ...doc, els: { ...doc.els, [e.id]: e } };
    made.push(e.id);
  });
  useStudio.setState({ viewing: null });
  commit(doc, { selection: made, stack: null });
}

/** Room round the picture, and what the colours beside it take. */
const ROOM = 48, COLOURS = 68;

/** How big it is when all of it's in sight. `up`: a small one may be made larger, twice at most. */
function fitted(item: Item, win: { w: number; h: number }, beside: number, up: boolean) {
  const iw = item.w || 1, ih = item.h || 1, fills = Math.min((win.w - 2 * ROOM - beside) / iw, (win.h - 2 * ROOM) / ih, 2), fit = Math.max(0.001, Math.min(fills, up ? 2 : 1));
  return { fills, fit, w: iw * fit, h: ih * fit };
}

/**
 * The picture itself, to zoom and move about in, the same as in the library: pinch or Cmd/Ctrl with the wheel goes to
 * what's under the mouse, dragging moves it, Cmd/Ctrl with +, - and 0 work too, and a button goes between all of it and its own size.
 */
function Picture({ item, box, aside, right, near }: { item: Item; box: React.RefObject<HTMLDivElement | null>; /** the colours are beside it */ aside: boolean; right: number; /** it's zoomed in on, and needs the room */ near: (on: boolean) => void }) {
  const size = useSize(), openAt = useStore((s) => s.settings.openAt);
  const win = { w: size.w - right, h: size.h }, beside = aside ? COLOURS : 0;
  const { fills, fit, w, h } = fitted(item, win, beside, openAt === 'fit');
  // the zoom at which it fills the window, and at which it's its own size; and which of the two it's at
  const whole = fills / fit, actual = 1 / fit, least = Math.min(1, actual), most = Math.max(RULES.previewZoomMax, actual);
  const [real, setReal] = useState(false);
  const img = useRef<HTMLImageElement>(null), rest = beside / 2;
  // how far its middle is from the window's: beside the colours that isn't nought
  const now = useRef({ k: 1, x: rest, y: 0 }), aim = useRef({ k: 1, x: rest, y: 0 });

  const paint = () => {
    const n = now.current, el = img.current;
    if (!el) return;
    el.style.transform = `translate(${n.x - rest}px, ${n.y}px) scale(${n.k})`;
    el.style.cursor = aim.current.k > 1.001 ? 'grab' : '';
    el.style.borderRadius = `${RULES.fullCorner / n.k ** (1 + RULES.cornerEase)}px`;
  };
  const go = (k: number, x: number, y: number, atOnce = false) => {
    k = clamp(k, least, most);
    if (Math.abs(k - 1) < 0.004) k = 1;
    setReal(Math.abs(k / actual - 1) < 0.02);
    near(k > 1);
    const mx = Math.max(0, (w * k - win.w * RULES.previewFill) / 2), my = Math.max(0, (h * k - win.h * RULES.previewFill) / 2);
    const to = k > 1 ? { k, x: clamp(x, -mx, mx), y: clamp(y, -my, my) } : { k, x: rest, y: 0 };
    if (atOnce) { now.current.x += to.x - aim.current.x; now.current.y += to.y - aim.current.y; }
    aim.current = to;
    loop.wake();
  };
  /** Zooms so that what's under the mouse stays under it. */
  const zoom = (px: number, py: number, to: number) => {
    const v = aim.current, k = clamp(to, least, most), cx = px - win.w / 2, cy = py - win.h / 2;
    go(k, cx - ((cx - v.x) / v.k) * k, cy - ((cy - v.y) / v.k) * k);
  };
  const hand = useRef({ go, zoom, paint });
  hand.current = { go, zoom, paint };
  const [loop] = useState(() => frames((dt) => {
    const n = now.current, a = aim.current, f = 1 - Math.exp((-dt * 1000) / RULES.zoomMs);
    n.k += (a.k - n.k) * f; n.x += (a.x - n.x) * f; n.y += (a.y - n.y) * f;
    const more = Math.abs(a.k - n.k) > 0.0005 || Math.abs(a.x - n.x) + Math.abs(a.y - n.y) > 0.2;
    if (!more) now.current = { ...a };
    hand.current.paint();
    return more;
  }));

  // a new picture, or another size to fit in, starts from the whole of it
  useLayoutEffect(() => {
    now.current = { k: 1, x: rest, y: 0 };
    aim.current = { k: 1, x: rest, y: 0 };
    hand.current.paint();
    setReal(Math.abs(1 / actual - 1) < 0.02);
    near(false);
    if (openAt === 'actual' && fit < 1) hand.current.go(1 / fit, 0, 0);
  }, [item.id, item.crop, win.w, win.h, rest]);
  useEffect(() => {
    const off = listenWheel(box.current!, () => ({
      get k() { return aim.current.k; },
      zoomBy: (x, y, f) => hand.current.zoom(x, y, aim.current.k * f),
      zoomTo: (x, y, k) => hand.current.zoom(x, y, k),
      panBy: (dx, dy) => hand.current.go(aim.current.k, aim.current.x + dx, aim.current.y + dy),
    }));
    const keys = (e: Event) => { const f = (e as CustomEvent<number>).detail; hand.current.zoom(innerWidth / 2, innerHeight / 2, f ? aim.current.k * f : 1); };
    addEventListener('mb-look', keys);
    return () => { off(); removeEventListener('mb-look', keys); loop.stop(); };
  }, [loop]);

  const down = (e: React.PointerEvent) => {
    if (e.button !== 0 || aim.current.k <= 1.001) return;
    e.preventDefault();
    let { clientX: x, clientY: y } = e;
    const move = (m: PointerEvent) => { hand.current.go(aim.current.k, aim.current.x + m.clientX - x, aim.current.y + m.clientY - y, true); x = m.clientX; y = m.clientY; };
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  };
  return (
    <>
      <img ref={img} data-viewer-picture src={backend.url(item.id, 'full')} alt={item.name} draggable={false} onPointerDown={down} className="absolute max-w-none shadow-(--s-float)" style={{ left: (win.w - w) / 2 + rest, top: (win.h - h) / 2, width: w, height: h }} />
      {Math.abs(whole / actual - 1) > 0.02 ? (
        <button data-viewer-fit aria-label={real ? 'Fit to screen' : 'Actual size'} onClick={() => hand.current.go(real ? whole : actual, 0, 0)}
          className="group absolute bottom-3 z-10 flex h-10 items-center whitespace-nowrap rounded-full bg-(--s-panel) px-3 text-body font-medium text-(--s-soft) shadow-(--s-float) hover:text-(--s-ink)" style={{ right: right + 12 }}>
          {real ? <Maximize size={16} strokeWidth={1.8} /> : <Scan size={16} strokeWidth={1.8} />}
          {/* the words only under the mouse */}
          <span className="max-w-0 overflow-hidden opacity-0 transition-[max-width,opacity,margin] duration-200 ease-out group-hover:ml-2 group-hover:max-w-[120px] group-hover:opacity-100">{real ? 'Fit to screen' : 'Actual size'}</span>
        </button>
      ) : null}
    </>
  );
}

export function Viewer() {
  const box = useRef<HTMLDivElement>(null), [near, setNear] = useState(false), size = useSize(), openAt = useStore((s) => s.settings.openAt);
  const id = useStudio((s) => s.viewing);
  const item = useStore((s) => (id ? s.items[id] : undefined));
  const [colors, setColors] = useState<string[]>([]);
  const [copied, setCopied] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const info = useStore((s) => s.inspector), setInfo = (on: boolean) => useStore.setState({ inspector: on }); // the same details, open or not, as in the library
  // from an open stack: on to the next one, or back to the one before
  const all = useStudio((s) => s.doc.els), stack = useStudio((s) => s.stack), onlyLiked = useStudio((s) => s.onlyLiked), items = useStore((s) => s.items);
  const row = useMemo(() => (id && stack && all[stack] ? [...new Set(stackPics(all[stack], all, items).map((x) => x.item).filter((i) => !i.embed && !hasPoster(i) && (!onlyLiked || i.favorite || i.id === id)).map((i) => i.id))] : []), [id, stack, all, items, onlyLiked]);
  const at = id ? row.indexOf(id) : -1, turn = (by: number) => { if (at >= 0 && row.length > 1) useStudio.setState({ viewing: row[(at + by + row.length) % row.length] }); };
  const turner = useRef(turn); turner.current = turn;
  useEffect(() => setPicked([]), [id]);
  useEffect(() => {
    setColors([]);
    if (!item) return;
    if (item.colors?.length) setColors(item.colors);
    else paletteOf(backend.url(item.id, 'thumb')).then(setColors).catch(() => {});
  }, [item]);
  useEffect(() => {
    if (!id) return;
    const key = (e: KeyboardEvent) => {
      const lib = useStore.getState();
      if ((e.target as HTMLElement | null)?.closest?.('input, textarea') || lib.menu || lib.confirm) return;
      const by = { zoomIn: 1.25, zoomOut: 0.8, zoomNormal: 0 }[actionFor(comboOf(e))?.id ?? ''];
      if (by !== undefined) { e.preventDefault(); e.stopImmediatePropagation(); dispatchEvent(new CustomEvent('mb-look', { detail: by })); return; }
      const k = e.key.toLowerCase(), plain = !e.metaKey && !e.ctrlKey && !e.altKey;
      if (k === 'escape' || k === ' ') { e.preventDefault(); e.stopImmediatePropagation(); useStudio.setState({ viewing: null }); }
      else if (plain && (k === 'arrowright' || k === 'arrowleft')) { e.preventDefault(); e.stopImmediatePropagation(); turner.current(k === 'arrowright' ? 1 : -1); }
      else if (plain && k === 'i') { e.preventDefault(); e.stopImmediatePropagation(); useStore.setState((x) => ({ inspector: !x.inspector })); }
      else if (plain && k === 'l') { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) document.querySelector<HTMLButtonElement>('[data-viewer-like]')?.click(); }
      else if (plain && k === 'c') { e.preventDefault(); e.stopImmediatePropagation(); document.querySelector<HTMLButtonElement>('[data-viewer-crop]')?.click(); }
    };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  }, [id]);
  if (!id || !item) return null;
  const close = () => useStudio.setState({ viewing: null });
  /** The picture on the canvas this is: the chosen one, or the first in this space. */
  const onCanvas = () => {
    const s = useStudio.getState(), els = Object.values(s.doc.els).filter((e) => e.kind === 'image' && e.item === id && seenAt(s.doc.els, e.id) === e.id); // not one in a stack
    return els.find((e) => s.selection.includes(e.id)) ?? els.find((e) => e.space === s.space);
  };
  const crop = () => { const e = onCanvas(); if (e) useStudio.setState({ viewing: null, stack: null, selection: [e.id], cropping: e.id }); };
  const copy = async (c: string) => {
    try { await navigator.clipboard.writeText(c.toUpperCase()); } catch { /* */ }
    setCopied(c);
    setTimeout(() => setCopied((x) => (x === c ? null : x)), 1400);
  };
  const place = (list: string[]) => putSwatches(id, list);
  return (
    <div ref={box} data-viewer className="fixed inset-0 z-[44] overflow-clip bg-(--s-paper)" onPointerDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <Picture key={item.id} item={item} box={box} aside={!info} right={info ? INSPECTOR : 0} near={setNear} />
        {/* the colours, lined up beside the picture; with the details open they're in there, and close up they make room */}
        <div inert={near} className={`${info ? 'hidden' : 'flex'} absolute top-1/2 -translate-y-1/2 flex-col gap-3 transition-opacity duration-200 ${near ? 'opacity-0' : ''}`} style={{ left: `calc(50% - ${fitted(item, size, COLOURS, openAt === 'fit').w / 2 + COLOURS / 2}px)` }}>
          {colors.map((c) => (
            <div key={c} className="group relative">
              <button title={`Copy ${c.toUpperCase()}. ⇧-click to pick several.`} onClick={(ev) => (ev.shiftKey ? setPicked((p) => (p.includes(c) ? p.filter((x) => x !== c) : [...p, c])) : void copy(c))}
                className={`grid size-11 place-items-center rounded-full shadow-(--s-edge) transition-transform hover:scale-110 ${picked.includes(c) ? 'outline outline-2 outline-offset-[3px] outline-(--s-select)' : ''}`} style={{ background: c }}>
                {copied === c ? <Check size={16} strokeWidth={2.5} style={{ color: inkOn(c) }} /> : null}
              </button>
              <button title="Put this colour on the canvas" onClick={() => place([c])} className="absolute -right-1.5 -top-1.5 hidden size-5 place-items-center rounded-full bg-(--s-panel) text-(--s-ink) shadow-(--s-float) group-hover:grid"><Plus size={12} /></button>
            </div>
          ))}
          {colors.length ? (
            <button title={picked.length ? 'Put the picked colours on the canvas' : 'Put every colour on the canvas. ⇧-click to pick just some.'} onClick={() => place(picked.length ? colors.filter((c) => picked.includes(c)) : colors)}
              className="mt-1 h-7 w-11 rounded-full border border-(--s-shade)/25 text-label font-medium leading-none text-(--s-soft) hover:border-(--s-shade)/50 hover:text-(--s-ink)">
              {picked.length ? `Add ${picked.length}` : 'Add all'}
            </button>
          ) : null}
        </div>
      <div className="absolute right-3 top-3 z-10 flex items-center gap-1 rounded-full bg-(--s-panel) p-1 shadow-(--s-float)">
        <button title="Details (I)" aria-pressed={info} onClick={() => setInfo(!info)} className={`grid size-8 place-items-center rounded-full ${info ? 'bg-(--s-on) text-(--s-on-ink)' : 'text-(--s-soft) hover:bg-(--s-shade)/[0.08] hover:text-(--s-ink)'}`}><Info size={16} strokeWidth={1.8} /></button>
        <button title={item.favorite ? 'Unlike (L)' : 'Like (L)'} aria-label="Like" aria-pressed={item.favorite} data-viewer-like onClick={() => setFavorite([item.id], !item.favorite)} className={`grid size-8 place-items-center rounded-full hover:bg-(--s-shade)/[0.08] hover:text-(--s-ink) ${item.favorite ? 'text-(--s-ink)' : 'text-(--s-soft)'}`}><Heart size={16} strokeWidth={1.8} fill={item.favorite ? 'currentColor' : 'none'} /></button>
        <button title={onCanvas() ? 'Crop it on the canvas (C)' : 'Only a picture on the canvas can be cropped here'} data-viewer-crop disabled={!onCanvas()} onClick={crop} className="grid size-8 place-items-center rounded-full text-(--s-soft) hover:bg-(--s-shade)/[0.08] hover:text-(--s-ink) disabled:opacity-30"><Crop size={16} strokeWidth={1.8} /></button>
        <button title="Colour Silo to match this picture" data-viewer-theme onClick={() => void themeFrom(item)} className="grid size-8 place-items-center rounded-full text-(--s-soft) hover:bg-(--s-shade)/[0.08] hover:text-(--s-ink)"><Palette size={16} strokeWidth={1.8} /></button>
        <span className="mx-0.5 h-5 w-px bg-(--s-shade)/[0.12]" />
        <button title="Close (Esc)" onClick={close} className="grid size-8 place-items-center rounded-full text-(--s-soft) hover:bg-(--s-shade)/[0.08] hover:text-(--s-ink)"><X size={16} /></button>
      </div>
      {at >= 0 && row.length > 1 ? (
        <div data-viewer-turn className="absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1 rounded-full bg-(--s-panel) p-1 shadow-(--s-float)">
          <button title="The one before (←)" onClick={() => turn(-1)} className="grid size-8 place-items-center rounded-full text-(--s-soft) hover:bg-(--s-shade)/[0.08] hover:text-(--s-ink)"><ChevronLeft size={18} /></button>
          <span className="min-w-14 text-center text-body tabular-nums text-(--s-soft)">{at + 1} of {row.length}</span>
          <button title="The next one (→)" onClick={() => turn(1)} className="grid size-8 place-items-center rounded-full text-(--s-soft) hover:bg-(--s-shade)/[0.08] hover:text-(--s-ink)"><ChevronRight size={18} /></button>
        </div>
      ) : null}
    </div>
  );
}
