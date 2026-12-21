/** The smaller panels that open from the bar over what's chosen. */
import { AlignCenter, AlignLeft, AlignRight, Bold, Check, Crop, Italic, Strikethrough, Tag, Underline } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { addToBoard, takeOffBoard, useStore } from '../store';
import { TagField } from '../components/TagField';
import { cellOf, gapOf, gridLayout, headsOf, type El, type Head } from './model';
import { patch, quiet, useStudio } from './state';

export const chip = 'h-7 rounded-[8px] px-1.5 text-[12px] text-(--s-soft) hover:bg-(--s-shade)/[0.05]';
const on = 'bg-(--s-shade)/[0.08] text-(--s-ink)';

/** A button in the bar with a panel under it; closes when you click elsewhere. */
export function Pop({ label, title, children, wide }: { label: React.ReactNode; title?: string; children: React.ReactNode; wide?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    addEventListener('pointerdown', away, true);
    return () => removeEventListener('pointerdown', away, true);
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button title={title} className={`${chip} ${open ? on : ''} flex items-center gap-1`} onClick={() => setOpen(!open)}>{label}</button>
      {open ? (
        <div className={`absolute left-1/2 top-full mt-2 -translate-x-1/2 rounded-[12px] bg-(--s-panel) p-3 text-left shadow-(--s-float) ${wide ? 'w-[280px]' : 'w-[230px]'}`}>{children}</div>
      ) : null}
    </div>
  );
}
const Label = ({ children }: { children: React.ReactNode }) => <p className="mb-1.5 text-[11px] font-medium text-(--s-muted)">{children}</p>;

/** Colours to pick from, with "none" first when there can be none. */
export function Swatches({ colors, now, pick, none }: { colors: string[]; now?: string; pick: (c: string | undefined) => void; none?: boolean }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {none ? <button title="None" onClick={() => pick(undefined)} className={`grid size-6 place-items-center rounded-full text-[11px] text-(--s-muted) ring-1 ring-(--s-shade)/20 ${!now ? 'outline outline-2 outline-offset-1 outline-(--s-ink)' : ''}`}>–</button> : null}
      {colors.map((c) => <button key={c} title={c} onClick={() => pick(c)} className={`size-6 rounded-full ring-1 ring-(--s-shade)/15 ${now === c ? 'outline outline-2 outline-offset-1 outline-(--s-ink)' : ''}`} style={{ background: c }} />)}
      <label title="Any colour" className="relative size-6 cursor-pointer rounded-full ring-1 ring-(--s-shade)/15" style={{ background: 'conic-gradient(red, yellow, lime, aqua, blue, magenta, red)' }}>
        <input type="color" value={now ?? '#888888'} onChange={(e) => pick(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
      </label>
    </div>
  );
}
export const PAINTS = ['#ffffff', '#f4f1ea', '#2b2a29', '#e0533d', '#f2a541', '#ffe36e', '#7cc47a', '#3f7d5a', '#a8d2ff', '#3d5fa8', '#d6b8ff', '#a47e64'];

/** A picture: crop it, give it back its own shape, a caption, a frame, and Silo boards. */
export function ImageTools({ e }: { e: El }) {
  const cropping = useStudio((s) => s.cropping === e.id);
  const item = useStore((s) => (e.item ? s.items[e.item] : undefined));
  const boards = useStore((s) => s.boards), members = useStore((s) => s.members);
  if (!item) return null;
  const ratio = (item.h || 1) / (item.w || 1);
  /** Back to the picture's own shape, uncropped. */
  const original = () => {
    const d = useStudio.getState().doc;
    if (e.in && d.els[e.in]) {
      const g = d.els[e.in], l = gridLayout(g, d.els), w = l.at[e.id]?.w ?? cellOf(g);
      patch([e.id], { crop: undefined, gh: Math.max(1, Math.round((w * ratio + gapOf(g)) / (cellOf(g) + gapOf(g)))) });
    } else patch([e.id], { crop: undefined, h: Math.round(e.w * ratio) });
  };
  if (cropping) {
    const c = e.crop ?? { x: 0.5, y: 0.5, s: 1 };
    return (
      <>
        <span className="px-1.5 text-[12px] text-(--s-muted)">Drag to move · scroll to zoom</span>
        <input type="range" min={1} max={6} step={0.01} value={c.s} onChange={(ev) => quiet(e.id, { crop: { ...c, s: +ev.target.value } })} className="mx-1 w-24 accent-(--s-select)" />
        <button className={chip} onClick={() => quiet(e.id, { crop: undefined })}>Reset</button>
        <button className={`${chip} flex items-center gap-1 text-(--s-ink)`} onClick={() => useStudio.setState({ cropping: null })}><Check size={14} />Done</button>
        <span className="mx-0.5 h-4 w-px bg-(--s-shade)/10" />
      </>
    );
  }
  const on = (b: string) => (members[b] ?? []).includes(item.id);
  return (
    <>
      <button className={`${chip} flex items-center gap-1`} title="Crop: move and zoom the picture inside its frame" onClick={() => useStudio.setState({ cropping: e.id })}><Crop size={13} />Crop</button>
      <button className={chip} title="Back to the picture's own shape, uncropped" onClick={original}>Original</button>
      <button className={chip} onClick={() => useStudio.setState({ editing: e.id })}>Caption</button>
      <Pop label="Frame"><Label>Frame</Label><Swatches none colors={PAINTS} now={e.frame} pick={(c) => patch([e.id], { frame: c })} /></Pop>
      <Pop label="Silo" title="Put it on boards in Silo; tag it" wide>
        <Label>Boards in Silo</Label>
        <div data-scroll className="max-h-44 overflow-y-auto">
          {boards.length ? boards.map((b) => (
            <label key={b.id} className="flex cursor-pointer items-center gap-2 rounded-md px-1 py-1 text-[13px] text-(--s-ink) hover:bg-(--s-shade)/[0.05]">
              <input type="checkbox" checked={on(b.id)} onChange={() => (on(b.id) ? takeOffBoard([item.id], b.id) : addToBoard([item.id], b.id))} className="accent-(--s-select)" />
              <span className="truncate">{b.name}</span>
            </label>
          )) : <p className="text-[12px] text-(--s-muted)">No boards yet</p>}
        </div>
        <div className="mt-3"><Label>Tags in Silo</Label><div className="rounded-lg bg-(--s-shade)/[0.04] p-1.5 text-[13px]"><TagField ids={[item.id]} /></div></div>
      </Pop>
    </>
  );
}

/** A grid: its heading's colour, the space between things, how round their corners are. */
export function GridTools({ e }: { e: El }) {
  return (
    <>
      {e.title != null ? <Pop label="Heading colour"><Label>Heading</Label><Swatches none colors={PAINTS} now={e.headColor} pick={(c) => patch([e.id], { headColor: c })} /></Pop> : null}
      <Pop label="Layout">
        <Label>Spacing · {gapOf(e)}px</Label>
        <input type="range" min={0} max={32} value={gapOf(e)} onChange={(ev) => quiet(e.id, { gap: +ev.target.value })} onPointerUp={() => patch([e.id], { gap: gapOf(useStudio.getState().doc.els[e.id]) })} className="w-full accent-(--s-select)" />
        <div className="mt-3"><Label>Corners · {e.radius ?? 3}px</Label></div>
        <input type="range" min={0} max={32} value={e.radius ?? 3} onChange={(ev) => quiet(e.id, { radius: +ev.target.value })} onPointerUp={() => patch([e.id], { radius: useStudio.getState().doc.els[e.id].radius })} className="w-full accent-(--s-select)" />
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
export function HeadsPop({ e }: { e: El }) {
  const [start, end] = headsOf(e);
  const row = (which: 'headStart' | 'headEnd', now: Head) => (
    <div className="flex gap-1">
      {HEADS.map((h) => (
        <button key={h.id} title={h.label} onClick={() => patch([e.id], { [which]: h.id, heads: undefined })} className={`grid h-8 flex-1 place-items-center rounded-lg ${now === h.id ? on : 'text-(--s-soft) hover:bg-(--s-shade)/[0.05]'}`}>
          <svg width="24" height="16" viewBox="0 0 24 16" style={{ transform: which === 'headStart' ? 'scaleX(-1)' : undefined }}><path d={h.d} fill={h.fill ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
      ))}
    </div>
  );
  return (
    <Pop label="Ends" wide>
      <Label>Start</Label>{row('headStart', start)}
      <div className="mt-3"><Label>End</Label></div>{row('headEnd', end)}
    </Pop>
  );
}

/** A text: bold, italic, underline, struck through, and which way it lines up. */
export function TextStyle({ e }: { e: El }) {
  const T = ({ k, title, children }: { k: 'bold' | 'italic' | 'underline' | 'strike'; title: string; children: React.ReactNode }) => (
    <button title={title} onClick={() => patch([e.id], { [k]: !e[k] })} className={`grid size-7 place-items-center rounded-[8px] ${e[k] ? on : 'text-(--s-soft) hover:bg-(--s-shade)/[0.05]'}`}>{children}</button>
  );
  const A = ({ a, children }: { a: 'left' | 'center' | 'right'; children: React.ReactNode }) => (
    <button title={`Line up ${a}`} onClick={() => patch([e.id], { align: a })} className={`grid size-7 place-items-center rounded-[8px] ${(e.align ?? 'left') === a ? on : 'text-(--s-soft) hover:bg-(--s-shade)/[0.05]'}`}>{children}</button>
  );
  return (
    <>
      <T k="bold" title="Bold"><Bold size={14} /></T><T k="italic" title="Italic"><Italic size={14} /></T>
      <T k="underline" title="Underline"><Underline size={14} /></T><T k="strike" title="Strikethrough"><Strikethrough size={14} /></T>
      <A a="left"><AlignLeft size={14} /></A><A a="center"><AlignCenter size={14} /></A><A a="right"><AlignRight size={14} /></A>
    </>
  );
}

/** Tags on anything in Studio, to find it by; a picture's tags are its tags in Silo. */
export function TagsPop({ e }: { e: El }) {
  const [text, setText] = useState('');
  const all = useStudio((s) => s.doc.els);
  const known = [...new Set(Object.values(all).flatMap((x) => x.tags ?? []))].filter((t) => !(e.tags ?? []).includes(t) && t.toLowerCase().includes(text.toLowerCase())).slice(0, 6);
  if (e.kind === 'image' && e.item) return <Pop label={<><Tag size={13} />Tags</>} wide><Label>Tags (shared with Silo)</Label><div className="rounded-lg bg-(--s-shade)/[0.04] p-1.5 text-[13px]"><TagField ids={[e.item]} /></div></Pop>;
  const addTag = (t: string) => { const v = t.trim(); if (v && !(e.tags ?? []).includes(v)) patch([e.id], { tags: [...(e.tags ?? []), v] }); setText(''); };
  return (
    <Pop label={<><Tag size={13} />{e.tags?.length ? e.tags.length : 'Tags'}</>} wide>
      <Label>Tags</Label>
      <div className="flex flex-wrap gap-1">
        {(e.tags ?? []).map((t) => (
          <span key={t} className="flex items-center gap-1 rounded-md bg-(--s-shade)/[0.07] px-1.5 py-0.5 text-[12px] text-(--s-ink)">
            {t}<button title="Take off" onClick={() => patch([e.id], { tags: (e.tags ?? []).filter((x) => x !== t) })} className="text-(--s-muted) hover:text-(--s-ink)">×</button>
          </span>
        ))}
        <input value={text} autoFocus placeholder="Add a tag" onChange={(ev) => setText(ev.target.value)}
          onKeyDown={(ev) => { ev.stopPropagation(); if (ev.key === 'Enter' || ev.key === ',') { ev.preventDefault(); addTag(text); } if (ev.key === 'Backspace' && !text && e.tags?.length) patch([e.id], { tags: e.tags.slice(0, -1) }); }}
          className="min-w-20 flex-1 bg-transparent px-1 text-[12px] text-(--s-ink) outline-none placeholder:text-(--s-muted)" />
      </div>
      {known.length ? <div className="mt-2 flex flex-wrap gap-1">{known.map((t) => <button key={t} onClick={() => addTag(t)} className="rounded-md px-1.5 py-0.5 text-[12px] text-(--s-muted) ring-1 ring-(--s-shade)/15 hover:text-(--s-ink)">{t}</button>)}</div> : null}
    </Pop>
  );
}
