/** Showing the frames of this space one after another, full screen: as big as they fit, with nothing round them. */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from '../icons';
import { backend } from '../backend';
import { useStore } from '../store';
import { placed, type Rect } from './model';
import { setCam, setTool, useStudio } from './state';

/** The frames in the order you'd read them: row by row, each from left to right. */
export function framesInOrder(): string[] {
  const { doc, space } = useStudio.getState(), rs = placed(doc.els, space);
  const all = Object.values(doc.els).filter((e) => e.kind === 'frame' && e.space === space && rs[e.id]).map((e) => ({ id: e.id, r: rs[e.id] as Rect })).sort((a, b) => a.r.y - b.r.y || a.r.x - b.r.x);
  const rows: (typeof all)[] = [];
  for (const f of all) {
    // on the same row as the ones before when their middles are at about the same height
    const row = rows[rows.length - 1], first = row?.[0].r;
    if (first && f.r.y + f.r.h / 2 < first.y + first.h && f.r.y < first.y + first.h / 2) row.push(f); else rows.push([f]);
  }
  return rows.flatMap((row) => row.sort((a, b) => a.r.x - b.r.x).map((f) => f.id));
}

/** `from`: the frame to begin with. */
export function present(from?: string) {
  const s = useStudio.getState(), ids = framesInOrder();
  if (s.presenting) return;
  if (!ids.length) {
    return useStore.setState({ confirm: { title: 'Nothing to present yet', body: 'Silo shows your frames one after another, full screen. Draw a frame round what you want to show first.', action: 'Add a frame', cancel: 'Not now', gentle: true, run: () => setTool('frame') } });
  }
  useStudio.setState({ presenting: { ids, n: Math.max(0, from ? ids.indexOf(from) : 0), cam: s.cam }, selection: [], editing: null, tool: 'select', overview: false, viewing: null, writing: null, cropping: null });
}

const OUT = 130, IN = 240;
export function Present() {
  const show = useStudio((s) => s.presenting), els = useStudio((s) => s.doc.els), space = useStudio((s) => s.space);
  const on = !!show, n = show?.n ?? 0, id = show?.ids[n], count = show?.ids.length ?? 0;
  const [size, setSize] = useState({ w: innerWidth, h: innerHeight });
  const [veil, setVeil] = useState(false);
  const [awake, setAwake] = useState(false);
  const busy = useRef(0), idle = useRef(0), wasFull = useRef(false);

  const end = useCallback(() => {
    const now = useStudio.getState().presenting;
    if (!now) return;
    clearTimeout(busy.current); busy.current = 0; setVeil(false); setAwake(false);
    // back to where you were, and to a window if that's how it was
    useStudio.setState({ presenting: null, cam: now.cam });
    if (!wasFull.current) void backend.fullscreen(false).catch(() => {});
  }, []);
  const go = useCallback((to: number) => {
    const now = useStudio.getState().presenting;
    if (!now || busy.current || to === now.n || to < 0) return;
    if (to >= now.ids.length) return; // stays on the last one
    setVeil(true);
    busy.current = window.setTimeout(() => {
      useStudio.setState((s) => (s.presenting ? { presenting: { ...s.presenting, n: to } } : {}));
      busy.current = 0;
      requestAnimationFrame(() => setVeil(false));
    }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : OUT);
  }, []);

  useEffect(() => {
    if (!on) return;
    let armed = false, over = false;
    const look = async () => {
      setSize({ w: innerWidth, h: innerHeight });
      // left full screen some other way: that ends it too
      const full = await backend.isFullscreen().catch(() => false);
      if (over) return;
      if (full) armed = true; else if (armed) end();
    };
    void backend.isFullscreen().catch(() => false).then(async (was) => { wasFull.current = was; if (!over && !was) await backend.fullscreen(true).catch(() => {}); if (!over) void look(); });
    const key = (e: KeyboardEvent) => {
      if (useStore.getState().confirm) return;
      e.preventDefault(); e.stopImmediatePropagation();
      const at = useStudio.getState().presenting?.n ?? 0;
      if (e.key === 'Escape') return end();
      if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(e.key)) return go(at + (e.shiftKey && e.key === ' ' ? -1 : 1));
      if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(e.key)) return go(at - 1);
      if (e.key === 'Home') return go(0);
      if (e.key === 'End') return go((useStudio.getState().presenting?.ids.length ?? 1) - 1);
    };
    addEventListener('resize', look); addEventListener('keydown', key, true); document.addEventListener('fullscreenchange', look);
    return () => { over = true; clearTimeout(idle.current); removeEventListener('resize', look); removeEventListener('keydown', key, true); document.removeEventListener('fullscreenchange', look); };
  }, [on, end, go]);

  const r = id ? (placed(els, space)[id] as Rect | undefined) : undefined;
  const k = r ? Math.min(size.w / r.w, size.h / r.h) : 1;
  const box = r && { x: (size.w - r.w * k) / 2, y: (size.h - r.h * k) / 2, w: r.w * k, h: r.h * k };
  useLayoutEffect(() => { if (on && r && box) setCam({ k, x: box.x - r.x * k, y: box.y - r.y * k }); }, [on, id, k, box?.x, box?.y]);
  useEffect(() => { if (on && !r) end(); }, [on, !r]);
  if (!show || !box || !id) return null;

  // the frame's own colour carries on to the edges of the screen
  const paper = els[id]?.color ?? 'var(--s-frame)';
  const wake = () => { setAwake(true); clearTimeout(idle.current); idle.current = window.setTimeout(() => setAwake(false), 2200); };
  const b = 'grid size-8 place-items-center rounded-full text-(--s-soft) hover:bg-(--s-shade)/[0.08] hover:text-(--s-ink) disabled:opacity-30';
  return (
    <div data-present={n} role="dialog" aria-label={`Presenting: ${els[id]?.text || 'Frame'}, ${n + 1} of ${count}`} className="absolute inset-0 z-[60] overflow-hidden" style={{ cursor: awake ? 'default' : 'none' }}
      onPointerMove={wake} onPointerDown={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()} onContextMenu={(e) => { e.preventDefault(); go(n - 1); }} onClick={() => go(n + 1)}>
      <div className="pointer-events-none absolute" style={{ left: box.x, top: box.y, width: box.w, height: box.h, boxShadow: `0 0 0 6000px ${paper}` }} />
      <div className="pointer-events-none absolute inset-0 transition-opacity ease-out" style={{ background: paper, opacity: veil ? 1 : 0, transitionDuration: `${veil ? OUT : IN}ms` }} />
      <div onClick={(e) => e.stopPropagation()} className={`absolute bottom-6 left-1/2 flex -translate-x-1/2 items-center gap-0.5 rounded-full bg-(--s-panel) p-1 shadow-(--s-float) transition-opacity duration-200 ${awake ? '' : 'pointer-events-none opacity-0'}`}>
        <button title="Back (←)" aria-label="Back" disabled={n === 0} onClick={() => go(n - 1)} className={b}><ChevronLeft size={17} /></button>
        <span className="min-w-12 text-center text-body tabular-nums text-(--s-soft)">{n + 1} / {count}</span>
        <button title="Next (→)" aria-label="Next" disabled={n === count - 1} onClick={() => go(n + 1)} className={b}><ChevronRight size={17} /></button>
        <span className="mx-1 h-4 w-px bg-(--s-shade)/[0.12]" />
        <button title="Stop presenting (Esc)" aria-label="Stop presenting" onClick={end} className={b}><X size={16} /></button>
      </div>
    </div>
  );
}
