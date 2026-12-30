/** The smaller panels that open from the bar over what's chosen. */
import { AlignCenter, AlignLeft, AlignRight, Bold, Caption, Check, Crop, ImageUpscale, Italic, Minus, Plus, Columns3, LineWeight, Spacing, Strikethrough, Tag, Underline } from '../icons';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { addToBoard, takeOffBoard, useStore } from '../store';
import { TagField } from '../components/TagField';
import { ARROW, THICKEST } from './arrows';
import { cellOf, gapOf, MOST_COLS, gridLayout, headsOf, settleGrid, type El, type Head } from './model';
import { commit, patch, quiet, setGridColumns, useStudio } from './state';

export const chip = 'h-9 rounded-full px-2.5 text-body text-(--s-soft) hover:bg-(--s-shade)/[0.08]';
const on = 'bg-(--s-on) text-(--s-on-ink)';
const icon = 'grid size-9 shrink-0 place-items-center rounded-full text-(--s-soft) hover:bg-(--s-shade)/[0.08] hover:text-(--s-ink)';

/** A button in the bar with a panel under it; closes when you click elsewhere. */
/**
 * A panel that opens under a button in a bar. It's drawn at the top of the window, not inside the bar, so nothing on
 * the canvas can ever be drawn over it (the Mac draws moving canvas layers in its own order otherwise).
 */
export function Float({ className = '', children }: { className?: string; children: React.ReactNode }) {
  const spot = useRef<HTMLSpanElement>(null);
  const [at, setAt] = useState<{ x: number; y: number; up: boolean } | null>(null);
  useLayoutEffect(() => {
    let raf = 0;
    const place = () => {
      const a = spot.current?.parentElement?.getBoundingClientRect();
      if (a) {
        const up = a.bottom + 260 > innerHeight && a.top > 280;
        setAt((o) => (o && o.x === a.left + a.width / 2 && o.y === (up ? a.top : a.bottom) && o.up === up ? o : { x: a.left + a.width / 2, y: up ? a.top : a.bottom, up }));
      }
      raf = requestAnimationFrame(place);
    };
    place();
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <>
      <span ref={spot} hidden />
      {at ? createPortal(
        <div data-float className={`fixed z-[60] rounded-panel bg-(--s-panel) text-(--s-ink) shadow-(--s-float) [transform:translate3d(-50%,0,0)] ${className}`}
          style={{ left: Math.min(Math.max(at.x, 150), innerWidth - 150), ...(at.up ? { bottom: innerHeight - at.y + 8 } : { top: at.y + 8 }) }}
          onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
          {children}
        </div>, document.body) : null}
    </>
  );
}

/** `hover`: opens as soon as the mouse is on it, too, and closes a moment after it leaves. */
export function Pop({ label, title, children, wide, hover }: { label: React.ReactNode; title?: string; children: React.ReactNode; wide?: boolean; hover?: boolean }) {
  const [open, setOpen] = useState(false), pinned = useRef(false), leaving = useRef(0);
  useEffect(() => () => clearTimeout(leaving.current), []);
  const near = hover ? { onMouseEnter: () => { clearTimeout(leaving.current); setOpen(true); }, onMouseLeave: () => { clearTimeout(leaving.current); if (!pinned.current) leaving.current = window.setTimeout(() => setOpen(false), 260); } } : {};
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node) && !(e.target as Element)?.closest?.('[data-float]')) { pinned.current = false; setOpen(false); } };
    addEventListener('pointerdown', away, true);
    return () => removeEventListener('pointerdown', away, true);
  }, [open]);
  return (
    <div ref={ref} className="relative" {...near}>
      <button title={hover ? undefined : title} aria-label={title} className={`${chip} ${open ? '!bg-(--s-on) !text-(--s-on-ink)' : ''} flex items-center gap-1`} onClick={() => { if (hover) { pinned.current = !pinned.current; setOpen(true); } else setOpen(!open); }}>{label}</button>
      {open ? (
        <Float className={`p-4 text-left ${wide ? 'w-[300px]' : 'w-[260px]'}`}>{children}</Float>
      ) : null}
    </div>
  );
}
const Label = ({ children }: { children: React.ReactNode }) => <p className="mb-2 text-small font-semibold text-(--s-soft)">{children}</p>;

/** Colours to pick from, with "none" first when there can be none. */
export function Swatches({ colors, now, pick, none }: { colors: string[]; now?: string; pick: (c: string | undefined) => void; none?: boolean }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {none ? <button title="None" onClick={() => pick(undefined)} className={`grid size-6 place-items-center rounded-full text-label text-(--s-muted) ring-1 ring-(--s-shade)/20 ${!now ? 'outline outline-2 outline-offset-1 outline-(--s-ink)' : ''}`}>–</button> : null}
      {colors.map((c) => <button key={c} title={c} onClick={() => pick(c)} className={`size-6 rounded-full ring-1 ring-(--s-shade)/15 ${now === c ? 'outline outline-2 outline-offset-1 outline-(--s-ink)' : ''}`} style={{ background: c }} />)}
      <label title="Any colour" className="relative size-6 cursor-pointer rounded-full ring-1 ring-(--s-shade)/15" style={{ background: 'conic-gradient(red, yellow, lime, aqua, blue, magenta, red)' }}>
        <input type="color" value={now ?? '#888888'} onChange={(e) => pick(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
      </label>
    </div>
  );
}
export const PAINTS = ['#ffffff', '#f4f1ea', '#2b2a29', '#e0533d', '#f2a541', '#ffe36e', '#7cc47a', '#3f7d5a', '#a8d2ff', '#3d5fa8', '#d6b8ff', '#a47e64'];

/** A picture: crop it, give it back its own shape, a caption, and Silo boards. */
export function ImageTools({ e }: { e: El }) {
  const cropping = useStudio((s) => s.cropping === e.id);
  const item = useStore((s) => (e.item ? s.items[e.item] : undefined));
  if (!item) return null;
  const ratio = (item.h || 1) / (item.w || 1);
  /** Back to the picture's own shape, uncropped. */
  const original = () => {
    const d = useStudio.getState().doc;
    if (e.in && d.els[e.in]) {
      const g = d.els[e.in], l = gridLayout(g, d.els), w = l.at[e.id]?.w ?? cellOf(g);
      // taller (or shorter) in the grid: the rows below move with it, so nothing ends up covered
      const els = { ...d.els, [e.id]: { ...d.els[e.id], crop: undefined, gh: Math.max(1, Math.round((w * ratio + gapOf(g)) / (cellOf(g) + gapOf(g)))) } };
      settleGrid(els, g.id, [e.id], 'rows');
      commit({ ...d, els });
    } else patch([e.id], { crop: undefined, h: Math.round(e.w * ratio) });
  };
  if (cropping) {
    const c = e.crop ?? { x: 0.5, y: 0.5, s: 1 };
    return (
      <>
        <span className="px-1.5 text-small text-(--s-muted)">{e.in ? 'Drag to move · scroll to zoom' : 'Pull the edges · drag to move'}</span>
        <input type="range" min={1} max={6} step={0.01} value={c.s} onChange={(ev) => quiet(e.id, { crop: { ...c, s: +ev.target.value } })} className="mx-1 w-24" style={{ '--part': (c.s - 1) / 5 } as React.CSSProperties} />
        <button className={chip} title="The whole picture again, in its own shape" onClick={() => { original(); useStudio.setState({ cropping: null }); }}>Reset</button>
        <button className={`${chip} flex items-center gap-1 text-(--s-ink)`} onClick={() => useStudio.setState({ cropping: null })}><Check size={16} />Done</button>
      </>
    );
  }
  return (
    <>
      <button className={icon} title="Crop: any shape you like, and what shows in it" aria-label="Crop" onClick={() => useStudio.setState({ cropping: e.id })}><Crop size={16} strokeWidth={1.7} /></button>
      {e.in ? <button className={icon} title="Original: back to the picture's own shape, uncropped" aria-label="Original" onClick={original}><ImageUpscale size={16} strokeWidth={1.7} /></button> : null}
      <button className={icon} title="Caption" aria-label="Caption" onClick={() => useStudio.setState({ editing: e.id })}><Caption size={16} strokeWidth={1.7} /></button>
    </>
  );
}

/** How many columns wide the grid is: fewer squeezes what's in it to fit. */
function Columns({ e }: { e: El }) {
  const els = useStudio((s) => s.doc.els);
  const n = Math.max(1, gridLayout(e, els).cols);
  const b = 'grid h-9 w-12 place-items-center rounded-full bg-(--s-shade)/[0.08] text-(--s-ink) hover:bg-(--s-shade)/[0.14] active:scale-95 disabled:opacity-30';
  return (
    <>
      <Label>Columns</Label>
      <div className="flex items-center justify-center gap-3 rounded-item bg-(--s-shade)/[0.05] p-1.5">
        <button className={b} aria-label="One column fewer" title="One column fewer: what's in the grid shares the narrower width" disabled={n <= 1} onClick={() => setGridColumns(e.id, n - 1)}><Minus size={16} strokeWidth={2} /></button>
        <span className="w-10 text-center text-head font-semibold tabular-nums text-(--s-ink)">{n}</span>
        <button className={b} aria-label="One column more" title="One column more: what's in the grid shares the wider width" disabled={n >= MOST_COLS} onClick={() => setGridColumns(e.id, n + 1)}><Plus size={16} strokeWidth={2} /></button>
      </div>
      <button aria-pressed={!e.cols} title="On: a column is added whenever something needs one. Off: the grid keeps the columns it has" onClick={() => setGridColumns(e.id, e.cols ? null : n)}
        className="mt-2 flex h-8 w-full items-center justify-between rounded-full px-2.5 text-small text-(--s-soft) hover:bg-(--s-shade)/[0.06]">
        Add columns as needed
        <span className={`flex h-[18px] w-8 items-center rounded-full p-0.5 transition-colors ${e.cols ? 'bg-(--s-shade)/20' : 'bg-(--s-ink)'}`}><span className={`size-3.5 rounded-full bg-(--s-panel) transition-transform ${e.cols ? '' : 'translate-x-3.5'}`} /></span>
      </button>
    </>
  );
}

/** A grid: its heading's colour, the space between things, how round their corners are. */
export function GridTools({ e }: { e: El }) {
  const corners = useStudio((x) => x.canvas.corners), radius = e.radius ?? corners;
  return (
    <>
      {e.title != null ? <Pop label={<span className="block size-[18px] rounded-full ring-1 ring-(--s-shade)/20" style={{ background: e.headColor ?? 'var(--s-lift)' }} />} title="Heading colour"><Label>Heading</Label><Swatches none colors={PAINTS} now={e.headColor} pick={(c) => patch([e.id], { headColor: c })} /></Pop> : null}
      <Pop hover label={<Columns3 size={16} strokeWidth={1.7} />} title="Columns"><Columns e={e} /></Pop>
      <Pop label={<Spacing size={16} strokeWidth={1.7} />} title="Spacing and corners">
        <div><Label>Spacing · {gapOf(e)}px</Label></div>
        <input type="range" min={0} max={32} value={gapOf(e)} onChange={(ev) => quiet(e.id, { gap: +ev.target.value })} onPointerUp={() => patch([e.id], { gap: gapOf(useStudio.getState().doc.els[e.id]) })} className="w-full" style={{ '--part': gapOf(e) / 32 } as React.CSSProperties} />
        <div className="mt-3"><Label>Corners · {radius}px</Label></div>
        <input type="range" min={0} max={32} value={radius} onChange={(ev) => quiet(e.id, { radius: +ev.target.value })} onPointerUp={() => patch([e.id], { radius: useStudio.getState().doc.els[e.id].radius })} className="w-full" style={{ '--part': (radius) / 32 } as React.CSSProperties} />
      </Pop>
    </>
  );
}

const HEADS: { id: Head; label: string; d: string; fill?: boolean }[] = [
  { id: 'none', label: 'None', d: 'M2 8h20' },
  { id: 'arrow', label: 'Arrow', d: 'M2 8h19M15 3l6 5-6 5' },
  { id: 'triangle', label: 'Triangle', d: 'M2 8h14M14 3l8 5-8 5z', fill: true },
  { id: 'dot', label: 'Dot', d: 'M2 8h15M21 8a3 3 0 1 1-6 0a3 3 0 1 1 6 0', fill: true },
  { id: 'bar', label: 'Bar', d: 'M2 8h19M21 3v10' },
];
/** An arrow's two ends: what each one looks like. */
export function HeadsPop({ e, ids = [e.id] }: { e: El; ids?: string[] }) {
  const [start, end] = headsOf(e);
  const row = (which: 'headStart' | 'headEnd', now: Head) => (
    <div className="flex gap-1">
      {HEADS.map((h) => (
        <button key={h.id} title={h.label} onClick={() => patch(ids, { [which]: h.id, heads: undefined })} className={`grid h-8 flex-1 place-items-center rounded-full ${now === h.id ? on : 'text-(--s-soft) hover:bg-(--s-shade)/[0.08]'}`}>
          <svg width="24" height="16" viewBox="0 0 24 16" style={{ transform: which === 'headStart' ? 'scaleX(-1)' : undefined }}><path d={h.d} fill={h.fill ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
      ))}
    </div>
  );
  return (
    <Pop label={<><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden><path d="M1.5 8h12M9.5 4l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>Ends</>} title="What each end of the arrow looks like" wide>
      <Label>Start</Label>{row('headStart', start)}
      <div className="mt-3"><Label>End</Label></div>{row('headEnd', end)}
    </Pop>
  );
}

/** How thick an arrow's line is: a few to pick from, or anything between. */
export function ThickPop({ e, ids = [e.id] }: { e: El; ids?: string[] }) {
  const now = e.size ?? ARROW, before = useRef<Record<string, number | undefined> | null>(null);
  // the whole slide is one step to undo
  const slide = (size: number) => {
    const els = useStudio.getState().doc.els;
    before.current ??= Object.fromEntries(ids.map((id) => [id, els[id]?.size]));
    ids.forEach((id) => quiet(id, { size }));
  };
  const done = () => {
    const was = before.current; before.current = null;
    if (!was) return;
    const size = useStudio.getState().doc.els[ids[0]]?.size;
    ids.forEach((id) => quiet(id, { size: was[id] }));
    patch(ids, { size });
  };
  return (
    <Pop label={<LineWeight size={16} strokeWidth={1.7} />} title="Line thickness" wide>
      <Label>Thickness · {now}px</Label>
      <div className="flex gap-1">
        {[1, 2, 4, 8, 12].map((n) => (
          <button key={n} title={`${n}px`} onClick={() => patch(ids, { size: n })} className={`grid h-8 flex-1 place-items-center rounded-full ${now === n ? on : 'text-(--s-soft) hover:bg-(--s-shade)/[0.08]'}`}>
            <span className="block w-5 rounded-full bg-current" style={{ height: n }} />
          </button>
        ))}
      </div>
      <input type="range" aria-label="Line thickness" min={1} max={THICKEST} value={now} onChange={(ev) => slide(+ev.target.value)} onPointerUp={done} onKeyUp={done} onBlur={done} className="mt-3 w-full" style={{ '--part': (now - 1) / (THICKEST - 1) } as React.CSSProperties} />
    </Pop>
  );
}

/** A text: bold, italic, underline, struck through, and which way it lines up. */
export function TextStyle({ e, ids = [e.id] }: { e: El; ids?: string[] }) {
  const T = ({ k, title, children }: { k: 'bold' | 'italic' | 'underline' | 'strike'; title: string; children: React.ReactNode }) => (
    <button title={title} onClick={() => patch(ids, { [k]: !e[k] })} className={`grid size-9 place-items-center rounded-full ${e[k] ? on : 'text-(--s-soft) hover:bg-(--s-shade)/[0.08]'}`}>{children}</button>
  );
  const A = ({ a, children }: { a: 'left' | 'center' | 'right'; children: React.ReactNode }) => (
    <button title={`Line up ${a}`} onClick={() => patch(ids, { align: a })} className={`grid size-9 place-items-center rounded-full ${(e.align ?? 'left') === a ? on : 'text-(--s-soft) hover:bg-(--s-shade)/[0.08]'}`}>{children}</button>
  );
  return (
    <>
      <T k="bold" title="Bold"><Bold size={16} /></T><T k="italic" title="Italic"><Italic size={16} /></T>
      <T k="underline" title="Underline"><Underline size={16} /></T><T k="strike" title="Strikethrough"><Strikethrough size={16} /></T>
      <A a="left"><AlignLeft size={16} /></A><A a="center"><AlignCenter size={16} /></A><A a="right"><AlignRight size={16} /></A>
    </>
  );
}

/** Tags on anything in Studio, to find it by; a picture's tags are its tags in Silo. */
/** A picture's tags and boards: the same ones it has in the library, since it's the same picture. */
function PictureTags({ item: id }: { item: string }) {
  const item = useStore((s) => s.items[id]);
  const boards = useStore((s) => s.boards), members = useStore((s) => s.members);
  if (!item) return null;
  const on = (b: string) => (members[b] ?? []).includes(item.id);
  const n = item.tags.length;
  return (
    <Pop label={<><Tag size={16} strokeWidth={1.7} />{n ? <span className="text-label tabular-nums">{n}</span> : null}</>} title="Tags and boards: the same as in the library" wide>
      <Label>Tags</Label>
      <div className="rounded-item bg-(--s-shade)/[0.04] p-1.5 text-body"><TagField ids={[item.id]} /></div>
      <div className="mt-3"><Label>Boards</Label></div>
      <div data-scroll className="max-h-44 overflow-y-auto">
        {boards.length ? boards.map((b) => (
          <label key={b.id} className="flex cursor-pointer items-center gap-2 rounded-item px-1 py-1 text-body text-(--s-ink) hover:bg-(--s-shade)/[0.08]">
            <input type="checkbox" checked={on(b.id)} onChange={() => (on(b.id) ? takeOffBoard([item.id], b.id) : addToBoard([item.id], b.id))} />
            <span className="truncate">{b.name}</span>
          </label>
        )) : <p className="text-small text-(--s-muted)">No boards yet</p>}
      </div>
      <p className="mt-2 text-label leading-snug text-(--s-muted)">The same tags and boards the picture has in the library.</p>
    </Pop>
  );
}

export function TagsPop({ e }: { e: El }) {
  const [text, setText] = useState('');
  const all = useStudio((s) => s.doc.els);
  const known = [...new Set(Object.values(all).flatMap((x) => x.tags ?? []))].filter((t) => !(e.tags ?? []).includes(t) && t.toLowerCase().includes(text.toLowerCase())).slice(0, 6);
  if (e.kind === 'image' && e.item) return <PictureTags item={e.item} />;
  const addTag = (t: string) => { const v = t.trim(); if (v && !(e.tags ?? []).includes(v)) patch([e.id], { tags: [...(e.tags ?? []), v] }); setText(''); };
  return (
    <Pop label={<><Tag size={16} strokeWidth={1.7} />{e.tags?.length ? <span className="text-label tabular-nums">{e.tags.length}</span> : null}</>} title="Tags" wide>
      <Label>Tags</Label>
      <div className="flex flex-wrap gap-1">
        {(e.tags ?? []).map((t) => (
          <span key={t} className="flex items-center gap-1 rounded-item bg-(--s-shade)/[0.07] px-1.5 py-0.5 text-small text-(--s-ink)">
            {t}<button title="Take off" onClick={() => patch([e.id], { tags: (e.tags ?? []).filter((x) => x !== t) })} className="text-(--s-muted) hover:text-(--s-ink)">×</button>
          </span>
        ))}
        <input value={text} autoFocus placeholder="Add a tag" onChange={(ev) => setText(ev.target.value)}
          onKeyDown={(ev) => { ev.stopPropagation(); if (ev.key === 'Enter' || ev.key === ',') { ev.preventDefault(); addTag(text); } if (ev.key === 'Backspace' && !text && e.tags?.length) patch([e.id], { tags: e.tags.slice(0, -1) }); }}
          className="min-w-20 flex-1 bg-transparent px-1 text-small text-(--s-ink) outline-none placeholder:text-(--s-muted)" />
      </div>
      {known.length ? <div className="mt-2 flex flex-wrap gap-1">{known.map((t) => <button key={t} onClick={() => addTag(t)} className="rounded-item px-1.5 py-0.5 text-small text-(--s-muted) ring-1 ring-(--s-shade)/15 hover:text-(--s-ink)">{t}</button>)}</div> : null}
    </Pop>
  );
}
