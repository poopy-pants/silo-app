/** How each kind of element looks, and how its words are written in it. */
import { Bold, CalendarDays, GripVertical, Heading, Italic, List, ListChecks, Plus, Strikethrough, Trash2 } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { backend } from '../backend';
import { useStore } from '../store';
import { colourName } from '../colours';
import { ICONS, type IconName } from './icons';
import { mdToHtml } from './markdown';
import { countIn, FONTS, gapOf, HEAD, INK, NOTE_COLORS, uid, wordsIn, type El, type Rect, type Task } from './model';
import { patch, quiet, remove, rename, useStudio } from './state';

const stop = (e: React.SyntheticEvent) => e.stopPropagation();

/** Grows a box to fit what's written in it; a text fits its words exactly. */
function useFit(e: El, exact: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const h = Math.ceil(el.offsetHeight);
    if (exact ? Math.abs(h - e.h) > 1 : h > e.h + 1) quiet(e.id, { h });
  });
  return ref;
}

/** A box to write in that grows as you type. */
function Writing({ value, place, onDone, className, style, single, taRef, onValue }: { value: string; place: string; onDone: (v: string) => void; className?: string; style?: React.CSSProperties; single?: boolean; taRef?: React.MutableRefObject<HTMLTextAreaElement | null>; onValue?: (set: (v: string) => void) => void }) {
  const [v, setV] = useState(value);
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => { if (taRef) taRef.current = ref.current; onValue?.(setV); });
  useLayoutEffect(() => {
    const t = ref.current;
    if (!t) return;
    t.style.height = '0px';
    t.style.height = `${t.scrollHeight}px`;
  }, [v]);
  useLayoutEffect(() => { ref.current?.focus(); ref.current?.select(); }, []);
  return (
    <textarea
      ref={ref} value={v} placeholder={place} rows={1} spellCheck={false}
      className={`block w-full resize-none overflow-hidden bg-transparent outline-none placeholder:text-(--s-shade)/25 ${className ?? ''}`} style={style}
      onChange={(e) => setV(single ? e.target.value.replace(/\n/g, '') : e.target.value)}
      onBlur={() => onDone(v)}
      onPointerDown={stop}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape' || (e.key === 'Enter' && (single || e.metaKey || e.ctrlKey))) { e.preventDefault(); (e.target as HTMLTextAreaElement).blur(); }
        if (e.key === 'Tab' && !single) {
          // Tab and ⇧Tab move the lines chosen in and out a step, as Markdown lists do
          e.preventDefault();
          const ta = e.target as HTMLTextAreaElement, a = ta.value.lastIndexOf('\n', ta.selectionStart - 1) + 1, b = ta.selectionEnd;
          const lines = ta.value.slice(a, b).split('\n').map((l) => (e.shiftKey ? l.replace(/^( {1,2}|\t)/, '') : `  ${l}`)).join('\n');
          const next = ta.value.slice(0, a) + lines + ta.value.slice(b);
          setV(next);
          requestAnimationFrame(() => { ta.selectionStart = a; ta.selectionEnd = a + lines.length; });
        }
      }}
    />
  );
}
const doneEditing = () => useStudio.setState({ editing: null });

/** While writing a note: bold, italic, struck, a heading, a list, tick boxes; written as Markdown. */
function NoteFormat({ ta, set }: { ta: React.MutableRefObject<HTMLTextAreaElement | null>; set: React.MutableRefObject<((v: string) => void) | null> }) {
  const put = (next: string, a: number, b: number) => {
    set.current?.(next);
    requestAnimationFrame(() => { const el = ta.current; if (el) { el.focus(); el.selectionStart = a; el.selectionEnd = b; } });
  };
  const wrap = (mark: string) => {
    const el = ta.current; if (!el) return;
    const { selectionStart: a, selectionEnd: b, value } = el;
    put(value.slice(0, a) + mark + value.slice(a, b) + mark + value.slice(b), a + mark.length, b + mark.length);
  };
  const lines = (prefix: string) => {
    const el = ta.current; if (!el) return;
    const { selectionStart, selectionEnd, value } = el, a = value.lastIndexOf('\n', selectionStart - 1) + 1;
    const body = value.slice(a, selectionEnd).split('\n').map((l) => (l.startsWith(prefix) ? l.slice(prefix.length) : prefix + l.replace(/^(#{1,3} |[-*] \[[ x]\] |[-*] )/, ''))).join('\n');
    put(value.slice(0, a) + body + value.slice(selectionEnd), a, a + body.length);
  };
  const B = ({ t, on, children }: { t: string; on: () => void; children: React.ReactNode }) => (
    <button title={t} onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); }} onClick={on} className="grid size-7 place-items-center rounded-[7px] text-(--s-soft) hover:bg-(--s-shade)/[0.07] hover:text-(--s-ink)">{children}</button>
  );
  return (
    <div className="absolute -top-11 left-0 z-10 flex items-center rounded-[10px] bg-(--s-panel) p-0.5 shadow-(--s-float)" onPointerDown={stop} onMouseDown={(e) => e.preventDefault()}>
      <B t="Bold (**)" on={() => wrap('**')}><Bold size={14} /></B>
      <B t="Italic (*)" on={() => wrap('*')}><Italic size={14} /></B>
      <B t="Strikethrough (~~)" on={() => wrap('~~')}><Strikethrough size={14} /></B>
      <B t="Heading (#)" on={() => lines('# ')}><Heading size={14} /></B>
      <B t="List (-)" on={() => lines('- ')}><List size={14} /></B>
      <B t="Tick boxes (- [ ])" on={() => lines('- [ ] ')}><ListChecks size={14} /></B>
    </div>
  );
}

function Note({ e, editing }: { e: El; editing: boolean }) {
  const ref = useFit(e, false); // grows to fit its words; can be made bigger by hand
  const ta = useRef<HTMLTextAreaElement | null>(null), set = useRef<((v: string) => void) | null>(null);
  return (
    <div ref={ref} className="relative px-4 py-3.5 text-[14px] leading-[1.5]" style={{ color: !e.color || e.color === NOTE_COLORS[0] ? 'var(--s-ink)' : '#2b2a29' }}>
      {editing ? (
        <>
          <NoteFormat ta={ta} set={set} />
          <Writing taRef={ta} onValue={(s) => { set.current = s; }} value={e.text ?? ''} place="Write something…" onDone={(v) => { if (v !== (e.text ?? '')) patch([e.id], { text: v }); doneEditing(); }} />
        </>
      ) : (
        e.text ? (
          // written in Markdown; its tick boxes can be ticked right here
          <div className="md break-words" dangerouslySetInnerHTML={{ __html: mdToHtml(e.text) }}
            onPointerDown={(ev) => { if ((ev.target as HTMLElement).classList.contains('tick')) ev.stopPropagation(); }}
            onClick={(ev) => {
              const tick = (ev.target as HTMLElement).closest('.tick');
              if (!tick) return;
              const n = [...(ev.currentTarget as HTMLElement).querySelectorAll('.tick')].indexOf(tick as Element);
              let i = -1;
              patch([e.id], { text: (e.text ?? '').replace(/^(\s*[-*+]\s+\[)([ xX])(\])/gm, (all, a, x, b) => (++i === n ? `${a}${x === ' ' ? 'x' : ' '}${b}` : all)) });
            }} />
        ) : <span className="opacity-30">Write something…</span>
      )}
    </div>
  );
}

function Text({ e, editing }: { e: El; editing: boolean }) {
  const ref = useFit(e, true);
  const style: React.CSSProperties = {
    fontSize: e.size ?? 28, fontFamily: FONTS[e.font ?? 'sans'], color: !e.color || e.color === INK[0] ? 'var(--s-ink)' : e.color, lineHeight: 1.2,
    fontWeight: e.bold ? 700 : undefined, fontStyle: e.italic ? 'italic' : undefined, textAlign: e.align,
    textDecoration: [e.underline && 'underline', e.strike && 'line-through'].filter(Boolean).join(' ') || undefined,
  };
  return (
    <div ref={ref} style={style}>
      {editing ? (
        <Writing value={e.text ?? ''} place="Text" style={style} onDone={(v) => { if (!v.trim()) remove([e.id]); else { if (v !== e.text) patch([e.id], { text: v }); } doneEditing(); }} />
      ) : (
        <div className="whitespace-pre-wrap break-words">{e.text || <span className="opacity-30">Text</span>}</div>
      )}
    </div>
  );
}

/** A folder: the shape a folder has, in its colour. */
export function FolderShape({ color, size = 64 }: { color: string; size?: number }) {
  return (
    <svg width={size} height={size * 0.78} viewBox="0 0 64 50" aria-hidden>
      <path d="M2 6a4 4 0 0 1 4-4h16l6 6h30a4 4 0 0 1 4 4v32a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4z" fill={color} />
      <path d="M2 14a4 4 0 0 1 4-4h52a4 4 0 0 1 4 4v30a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4z" fill={color} style={{ filter: 'brightness(1.08)' }} />
    </svg>
  );
}

/** Dark words on a light colour, light words on a dark one. */
export const inkOn = (hex: string) => {
  const n = parseInt(hex.replace('#', '').slice(0, 6), 16);
  if (Number.isNaN(n)) return '#2b2a29';
  const l = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return l > 0.6 ? '#2b2a29' : '#fff';
};

function Folder({ e, editing, r }: { e: El; editing: boolean; r: Rect }) {
  const n = useStudio((s) => (e.open ? countIn(s.doc, e.open) : 0));
  const cover = useStore((s) => (e.cover && !s.items[e.cover]?.trashed ? s.items[e.cover] : undefined));
  const color = e.color ?? '#d9cfc1';
  const Icon = e.icon ? ICONS[e.icon as IconName] : null;
  const name = editing
    ? <Writing single value={e.text ?? ''} place="Name" className="text-center text-[13px] font-medium" onDone={(v) => { rename(e.id, v.trim() || 'Folder'); doneEditing(); }} />
    : <div className="truncate text-[13px] font-medium">{e.text || 'Folder'}</div>;
  const count = <div className="text-[11px] opacity-60">{n} {n === 1 ? 'element' : 'elements'}</div>;
  if (e.look === 'card') {
    // a plain card: its colour, or its picture, with the name on it
    const ink = cover ? '#fff' : inkOn(color);
    return (
      <div className={`relative flex h-full flex-col items-center ${cover ? 'justify-end' : 'justify-center'} overflow-hidden rounded-[4px] px-3 text-center`} style={{ background: color, color: ink }}>
        {cover ? <img draggable={false} src={backend.url(cover.id, 'thumb')} alt="" className="pointer-events-none absolute inset-0 h-full w-full object-cover" /> : null}
        {cover ? <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent" /> : null}
        <div className={`relative w-full ${cover ? 'pb-3' : ''}`}>
          {Icon && !cover ? <Icon size={Math.min(28, r.h * 0.22)} strokeWidth={1.6} className="mx-auto mb-1.5" /> : null}
          {name}{count}
        </div>
      </div>
    );
  }
  const size = Math.min(r.w * 0.5, r.h * 0.5, 96);
  return (
    <div className="flex h-full flex-col items-center justify-center px-2 text-center text-(--s-ink)">
      {cover ? (
        <img draggable={false} src={backend.url(cover.id, 'thumb')} alt="" className="pointer-events-none rounded-[6px] object-cover shadow-sm" style={{ width: size * 1.1, height: size * 0.85 }} />
      ) : (
        <div className="relative">
          <FolderShape color={color} size={size} />
          {Icon ? <Icon size={size * 0.32} strokeWidth={1.8} className="absolute left-1/2 top-[58%] -translate-x-1/2 -translate-y-1/2" style={{ color: inkOn(color), opacity: 0.8 }} /> : null}
        </div>
      )}
      <div className="mt-2 w-full">{name}<div className="text-(--s-muted)">{count}</div></div>
    </div>
  );
}

/** Where a picture sits inside its frame: covering it, moved and zoomed by its crop. */
export function placeIn(fw: number, fh: number, ratio: number, crop?: El['crop']) {
  const s = crop?.s ?? 1, w = Math.max(fw, fh / ratio) * s, h = w * ratio;
  return { w, h, left: (fw - w) * (crop?.x ?? 0.5), top: (fh - h) * (crop?.y ?? 0.5) };
}

function Picture({ e, r, editing }: { e: El; r: Rect; editing: boolean }) {
  const item = useStore((s) => (e.item ? s.items[e.item] : undefined));
  const k = useStudio((s) => s.cam.k), cropping = useStudio((s) => s.cropping === e.id);
  if (!item || item.trashed) {
    return (
      <div className="grid h-full place-items-center bg-(--s-shade)/[0.06] p-3 text-center text-[12px] text-(--s-muted)">
        {item?.trashed ? 'This picture is in the Bin in your library' : 'This picture is no longer in your library'}
      </div>
    );
  }
  const pad = e.frame ? Math.max(4, Math.round(Math.min(r.w, r.h) * 0.04)) : 0, fw = r.w - pad * 2, fh = r.h - pad * 2;
  const at = placeIn(fw, fh, (item.h || 1) / (item.w || 1), e.crop);
  const big = at.w * k * (window.devicePixelRatio || 1) > 900;
  return (
    <div className="relative h-full w-full" style={{ padding: pad, background: e.frame, borderRadius: 'var(--r, 3px)' }}>
      <div className={`relative h-full w-full ${cropping ? '' : 'overflow-hidden'}`} style={{ borderRadius: e.frame ? 2 : 'var(--r, 3px)' }}>
        {cropping ? <img draggable={false} src={backend.url(item.id, 'thumb')} alt="" className="pointer-events-none absolute max-w-none opacity-35" style={{ width: at.w, height: at.h, left: at.left, top: at.top }} /> : null}
        <div className="absolute inset-0 overflow-hidden" style={{ borderRadius: 'inherit' }}>
          <img draggable={false} src={backend.url(item.id, big ? 'full' : 'thumb')} alt={item.name} className="pointer-events-none absolute max-w-none select-none" style={{ width: at.w, height: at.h, left: at.left, top: at.top }} />
        </div>
        {cropping ? <div className="pointer-events-none absolute inset-0 outline outline-2 outline-white" style={{ outlineWidth: 2 / k }} /> : null}
      </div>
      {/* the caption: under a picture on the canvas, over the bottom of one in a grid */}
      {editing ? (
        <div className={e.in ? 'absolute inset-x-0 bottom-0 bg-black/55 px-2.5 py-1.5' : 'absolute inset-x-0 top-full pt-1.5'}>
          <Writing single value={e.caption ?? ''} place="Caption" className={`text-[12px] ${e.in ? 'text-white placeholder:text-white/50' : 'text-(--s-body)'}`} onDone={(v) => { if (v !== (e.caption ?? '')) patch([e.id], { caption: v.trim() || undefined }); doneEditing(); }} />
        </div>
      ) : e.caption ? (
        <div className={e.in ? 'pointer-events-none absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/60 to-transparent px-2.5 pb-1.5 pt-5 text-[12px] text-white' : 'pointer-events-none absolute inset-x-0 top-full pt-1.5 text-[12px] leading-snug text-(--s-body)'} style={{ borderRadius: '0 0 var(--r, 3px) var(--r, 3px)' }}>{e.caption}</div>
      ) : null}
    </div>
  );
}

function Grid({ e, r, editing }: { e: El; r: Rect; editing: boolean }) {
  const chosen = useStudio((s) => s.selection.includes(e.id));
  const empty = !e.order?.length;
  return (
    <div className={`flex h-full w-full flex-col rounded-[3px] outline-offset-4 ${chosen ? 'outline-dashed outline-1 outline-(--s-shade)/25' : 'has-[[data-head]:hover]:outline-dashed has-[[data-head]:hover]:outline-1 has-[[data-head]:hover]:outline-(--s-select)/60'}`} style={{ minHeight: r.h, gap: gapOf(e) }}>
      {e.title != null ? (
        <div data-head title="Click here to choose the whole grid" className="pointer-events-auto grid shrink-0 cursor-grab place-items-center px-4 text-center" style={{ height: HEAD, background: e.headColor ?? 'var(--s-card)', color: e.headColor ? inkOn(e.headColor) : undefined, boxShadow: 'var(--s-edge)', borderRadius: `${Math.max(e.radius ?? 10, 4)}px ${Math.max(e.radius ?? 10, 4)}px ${e.radius ?? 0}px ${e.radius ?? 0}px` }}>
          {editing ? (
            <Writing single value={e.title} place="Heading" className="text-center text-[16px] font-medium text-(--s-ink)" onDone={(v) => { if (v !== e.title) patch([e.id], { title: v }); doneEditing(); }} />
          ) : <div className="w-full truncate text-[16px] font-medium" style={{ color: e.headColor ? inkOn(e.headColor) : 'var(--s-ink)' }}>{e.title || <span className="opacity-30">Heading</span>}</div>}
        </div>
      ) : null}
      {e.title == null ? (
        // no heading: a small tab above to take the whole grid by
        <div data-head title="Click here to choose the whole grid" className="pointer-events-auto absolute -top-6 left-0 flex h-5 cursor-grab items-center gap-1 rounded-[5px] px-1.5 text-[11px] text-(--s-muted) hover:bg-(--s-shade)/[0.06] hover:text-(--s-ink)">⠿ Grid</div>
      ) : null}
      {empty ? <div className="pointer-events-auto grid flex-1 place-items-center border border-dashed border-(--s-shade)/20 text-[12px] text-(--s-shade)/35">Drop things into this grid</div> : null}
    </div>
  );
}

function Swatch({ e, r }: { e: El; r: Rect }) {
  const c = e.color ?? '#000000', hex = c.toUpperCase(), word = colourName(c), name = e.text || word[0].toUpperCase() + word.slice(1);
  const label = (ink?: string) => (
    <div className="min-w-0 leading-tight" style={{ color: ink }}>
      <div className="truncate text-[13px] font-medium" style={{ color: ink ?? 'var(--s-ink)' }}>{name}</div>
      <div className="text-[11px] tabular-nums" style={{ color: ink ?? 'var(--s-muted)', opacity: ink ? 0.75 : 1 }}>{hex}</div>
    </div>
  );
  switch (e.chip) {
    case 'fill':
      return <div className="flex h-full flex-col justify-end overflow-hidden rounded-[4px] p-3" style={{ background: c }}>{label(inkOn(c))}</div>;
    case 'circle':
      return (
        <div className="flex h-full flex-col items-center text-center">
          <div className="shrink-0 rounded-full" style={{ background: c, boxShadow: 'var(--s-edge)', width: Math.max(20, Math.min(r.w, r.h - 44)), height: Math.max(20, Math.min(r.w, r.h - 44)) }} />
          <div className="mt-2 w-full">{label()}</div>
        </div>
      );
    case 'wide':
      return (
        <div className="flex h-full overflow-hidden rounded-[4px]" style={{ background: 'var(--s-card)' }}>
          <div className="w-[42%] shrink-0" style={{ background: c }} />
          <div className="flex min-w-0 flex-1 items-center px-3">{label()}</div>
        </div>
      );
    default:
      return (
        <div className="flex h-full flex-col overflow-hidden">
          <div className="min-h-0 flex-1" style={{ background: c }} />
          <div className="shrink-0 px-3 py-2" style={{ background: 'var(--s-card)' }}>{label()}</div>
        </div>
      );
  }
}

/** A due date, short: "Fri 24 Dec"; and whether it's passed. */
function dueLabel(due: string) {
  const d = new Date(`${due}T00:00:00`), today = new Date(); today.setHours(0, 0, 0, 0);
  const days = Math.round((d.getTime() - today.getTime()) / 86400000);
  const text = days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  return { text, late: days < 0, soon: days >= 0 && days <= 1 };
}

/** A to-do list: tick things off, give them due dates, drag them into order, indent them. Double-click to write in it. */
function Todo({ e, editing }: { e: El; editing: boolean }) {
  const head = useRef<HTMLDivElement>(null), listRef = useRef<HTMLDivElement>(null);
  const [title, setTitle] = useState(e.title ?? '');
  const [tasks, setTasks] = useState<Task[]>(e.tasks ?? []);
  const [focus, setFocus] = useState<number | null>(null);
  const [dragging, setDragging] = useState<{ from: number; to: number } | null>(null);
  const inputs = useRef<(HTMLTextAreaElement | null)[]>([]);
  useEffect(() => { if (!editing) { setTitle(e.title ?? ''); setTasks(e.tasks ?? []); } }, [e.title, e.tasks, editing]);
  useEffect(() => { if (editing && focus == null) setFocus(Math.max(0, (e.tasks ?? []).findIndex((t) => !t.text))); }, [editing]); // eslint-disable-line
  useEffect(() => { if (focus != null) inputs.current[focus]?.focus(); }, [focus, tasks.length]);
  // grows with its tasks up to a point; past that, it scrolls
  useLayoutEffect(() => {
    if (!head.current || !listRef.current || e.in) return;
    const natural = Math.ceil(head.current.offsetHeight + listRef.current.scrollHeight + 40);
    if (natural > e.h + 1 && e.h < 360) quiet(e.id, { h: Math.min(natural, 360) });
  });
  const list = editing ? tasks : e.tasks ?? [];
  const save = (next: Task[], t = title) => patch([e.id], { tasks: next.filter((x, i) => x.text.trim() || i === 0 || x.due), title: t });
  const change = (next: Task[]) => { if (editing) setTasks(next); else save(next); };
  const toggle = (id: string) => { const next = list.map((t) => (t.id === id ? { ...t, done: !t.done } : t)); if (editing) setTasks(next); save(next); };
  const leave = (ev: React.FocusEvent) => {
    if (ev.currentTarget.contains(ev.relatedTarget as Node)) return;
    save(tasks); setFocus(null); doneEditing();
  };
  /** Dragging a task by its grip: the line shows where it goes. */
  const reorder = (ev: React.PointerEvent, from: number) => {
    ev.stopPropagation(); ev.preventDefault();
    const rows = [...(listRef.current?.querySelectorAll('[data-task]') ?? [])].map((x) => x.getBoundingClientRect());
    let to = from;
    const move = (m: PointerEvent) => { to = rows.filter((r) => m.clientY > r.top + r.height / 2).length; setDragging({ from, to }); };
    const up = () => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); setDragging(null);
      if (to === from || to === from + 1) return;
      const next = [...list], [t] = next.splice(from, 1);
      next.splice(to > from ? to - 1 : to, 0, t);
      change(next);
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  };
  const ink = e.color ? inkOn(e.color) : 'var(--s-ink)';
  return (
    <div className="flex h-full flex-col px-5 pb-4 pt-4" style={{ color: ink }} onBlur={editing ? leave : undefined}>
      <div ref={head}>
        {editing ? (
          <input value={title} placeholder="To-do list" onChange={(ev) => setTitle(ev.target.value)} onPointerDown={stop}
            onKeyDown={(ev) => { ev.stopPropagation(); if (ev.key === 'Enter') setFocus(0); }}
            className="mb-2 w-full bg-transparent text-[16px] font-medium outline-none placeholder:opacity-30" />
        ) : <div className="mb-2 break-words text-[16px] font-medium">{e.title || <span className="opacity-30">To-do list</span>}</div>}
      </div>
      <div ref={listRef} data-scroll className="-mx-2 flex min-h-0 flex-1 flex-col overflow-y-auto px-2">
        {list.map((t, i) => {
          const due = t.due ? dueLabel(t.due) : null;
          return (
            <div key={t.id} data-task className="group/task relative flex items-start gap-2 py-[3px]" style={{ paddingLeft: (t.depth ?? 0) * 20 }}>
              {dragging && dragging.to === i ? <div className="absolute -top-px left-0 right-0 h-0.5 rounded bg-(--s-select)" /> : null}
              {dragging && i === list.length - 1 && dragging.to === list.length ? <div className="absolute -bottom-px left-0 right-0 h-0.5 rounded bg-(--s-select)" /> : null}
              <button aria-label={t.done ? 'Not done' : 'Done'} onPointerDown={stop} onDoubleClick={stop} onClick={() => toggle(t.id)}
                className={`mt-[1px] grid size-[18px] shrink-0 place-items-center rounded-[5px] border-[1.5px] ${t.done ? 'border-current bg-current' : 'border-current opacity-40'}`}>
                {t.done ? <svg viewBox="0 0 12 12" className="size-3"><path d="M2.5 6.2 5 8.6l4.6-5" fill="none" stroke={e.color ?? 'var(--s-card)'} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg> : null}
              </button>
              {editing ? (
                <textarea ref={(el) => { inputs.current[i] = el; if (el) { el.style.height = '0px'; el.style.height = `${el.scrollHeight}px`; } }} rows={1} value={t.text} placeholder="Something to do" onPointerDown={stop}
                  onChange={(ev) => setTasks(tasks.map((x) => (x.id === t.id ? { ...x, text: ev.target.value.replace(/\n/g, ' ') } : x)))}
                  onKeyDown={(ev) => {
                    ev.stopPropagation();
                    if (ev.key === 'Enter') { ev.preventDefault(); const next = [...tasks]; next.splice(i + 1, 0, { id: uid(), text: '', done: false, depth: t.depth }); setTasks(next); setFocus(i + 1); }
                    if (ev.key === 'Tab') { ev.preventDefault(); setTasks(tasks.map((x) => (x.id === t.id ? { ...x, depth: Math.max(0, Math.min(3, (x.depth ?? 0) + (ev.shiftKey ? -1 : 1))) } : x))); }
                    if (ev.key === 'Backspace' && !t.text && tasks.length > 1) { ev.preventDefault(); setTasks(tasks.filter((x) => x.id !== t.id)); setFocus(Math.max(0, i - 1)); }
                    if (ev.key === 'ArrowUp' && !ev.shiftKey) setFocus(Math.max(0, i - 1));
                    if (ev.key === 'ArrowDown' && !ev.shiftKey) setFocus(Math.min(tasks.length - 1, i + 1));
                    if (ev.key === 'Escape') (ev.target as HTMLTextAreaElement).blur();
                  }}
                  className={`block min-w-0 flex-1 resize-none overflow-hidden bg-transparent text-[14px] leading-[1.4] outline-none placeholder:opacity-30 ${t.done ? 'line-through opacity-50' : ''}`} />
              ) : <span className={`min-w-0 flex-1 whitespace-pre-wrap break-words text-[14px] leading-[1.4] ${t.done ? 'line-through opacity-50' : ''}`}>{t.text || <span className="opacity-30">Something to do</span>}</span>}
              {due ? <span className={`mt-[1px] shrink-0 rounded-md px-1.5 py-0.5 text-[11px] ${t.done ? 'opacity-50' : due.late ? 'bg-red-500/12 text-red-500' : due.soon ? 'bg-amber-500/15 text-amber-600' : 'opacity-60'}`}>{due.text}</span> : null}
              {/* on hover: a due date, take it away, drag it into order */}
              <div className="flex shrink-0 items-center opacity-0 transition-opacity group-hover/task:opacity-100" onPointerDown={stop} onDoubleClick={stop}>
                <label title={t.due ? 'Change the due date' : 'Due date'} className="relative grid size-6 cursor-pointer place-items-center rounded-md opacity-60 hover:bg-(--s-shade)/[0.07] hover:opacity-100">
                  <CalendarDays size={13} />
                  <input type="date" value={t.due ?? ''} onChange={(ev) => change(list.map((x) => (x.id === t.id ? { ...x, due: ev.target.value || undefined } : x)))} className="absolute inset-0 cursor-pointer opacity-0" />
                </label>
                <button title="Take it off the list" onClick={() => change(list.length > 1 ? list.filter((x) => x.id !== t.id) : [{ id: uid(), text: '', done: false }])} className="grid size-6 place-items-center rounded-md opacity-60 hover:bg-(--s-shade)/[0.07] hover:opacity-100"><Trash2 size={13} /></button>
                <button title="Drag to put it in order" onPointerDown={(ev) => reorder(ev, i)} className="grid size-6 cursor-grab place-items-center rounded-md opacity-60 hover:bg-(--s-shade)/[0.07] hover:opacity-100"><GripVertical size={13} /></button>
              </div>
            </div>
          );
        })}
        {editing ? (
          <button onPointerDown={stop} onClick={() => { setTasks([...tasks, { id: uid(), text: '', done: false }]); setFocus(tasks.length); }} className="mt-1.5 flex items-center gap-1.5 text-[12px] opacity-50 hover:opacity-100"><Plus size={13} />Add</button>
        ) : null}
      </div>
    </div>
  );
}

/** A page with lines on it: what a document looks like as an icon. */
function PageIcon({ size }: { size: number }) {
  return (
    <svg width={size * 0.78} height={size} viewBox="0 0 39 50" aria-hidden>
      <path d="M2 2h25l10 10v36H2z" fill="var(--s-card)" stroke="var(--s-shade)" strokeOpacity="0.18" strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M27 2v10h10" fill="none" stroke="var(--s-shade)" strokeOpacity="0.18" strokeWidth="1.2" strokeLinejoin="round" />
      <text x="8" y="22" fontSize="12" fontWeight="600" fill="var(--s-ink)" fontFamily="-apple-system, sans-serif">T</text>
      {[29, 34, 39].map((y) => <rect key={y} x="8" y={y} width="23" height="1.6" rx="0.8" fill="var(--s-shade)" fillOpacity="0.22" />)}
    </svg>
  );
}

/** A document: a small page showing how it starts, with its name and length; or a big page. Double-click to write. */
function Doc({ e, r }: { e: El; r: Rect }) {
  const words = wordsIn(e.html), paper = e.color ?? 'var(--s-card)', ink = e.color ? inkOn(e.color) : 'var(--s-ink)';
  const label = (
    <div className="min-w-0 leading-tight">
      <div className="truncate text-[13px] font-medium text-(--s-ink)">{e.text || 'Untitled'}</div>
      <div className="text-[11px] text-(--s-muted)">{words} {words === 1 ? 'word' : 'words'}</div>
    </div>
  );
  if (e.page) {
    return (
      <div className="flex h-full flex-col overflow-hidden" style={{ background: paper, boxShadow: 'var(--s-edge)', borderRadius: 'var(--r, 3px)' }}>
        <div className="doc-mini doc-page pointer-events-none min-h-0 flex-1 overflow-hidden px-5 pt-4" style={{ color: ink }} dangerouslySetInnerHTML={{ __html: e.html || '<p style="opacity:.3">Empty</p>' }} />
        <div className="flex shrink-0 items-center gap-2 border-t border-(--s-shade)/10 px-3 py-2" style={{ background: 'var(--s-card)' }}>{label}</div>
      </div>
    );
  }
  // the icon: a little page, its corner folded; the writing only shows as a page
  const h = Math.max(40, Math.min(r.h - 44, (r.w - 16) / 0.78)), w = h * 0.78;
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2" style={e.in ? { background: 'var(--s-card)', boxShadow: 'var(--s-edge)', borderRadius: 'var(--r, 3px)' } : undefined}>
      <div className="relative shrink-0 overflow-hidden rounded-[3px] shadow-[0_0_0_1px_rgb(0_0_0/0.08),0_2px_6px_rgb(0_0_0/0.08)]" style={{ width: w, height: h, background: paper, clipPath: `polygon(0 0, calc(100% - ${w * 0.22}px) 0, 100% ${w * 0.22}px, 100% 100%, 0 100%)` }}>
        <div className="absolute inset-0 grid place-items-center"><PageIcon size={h * 0.55} /></div>
        <div className="absolute right-0 top-0" style={{ width: w * 0.22, height: w * 0.22, background: 'linear-gradient(225deg, transparent 50%, rgb(0 0 0 / 0.12) 50%)' }} />
      </div>
      <div className="w-full px-1 text-center">{label}</div>
    </div>
  );
}

/** One element's insides. */
export function Card({ e, r, editing }: { e: El; r: Rect; editing: boolean }) {
  switch (e.kind) {
    case 'note': return <Note e={e} editing={editing} />;
    case 'text': return <Text e={e} editing={editing} />;
    case 'folder': return <Folder e={e} editing={editing} r={r} />;
    case 'image': return <Picture e={e} r={r} editing={editing} />;
    case 'grid': return <Grid e={e} r={r} editing={editing} />;
    case 'swatch': return <Swatch e={e} r={r} />;
    case 'todo': return <Todo e={e} editing={editing} />;
    case 'doc': return <Doc e={e} r={r} />;
    case 'arrow': return null;
  }
}

/** What's behind and around each kind. */
export function skin(e: El): React.CSSProperties {
  switch (e.kind) {
    case 'note': return { background: paper(e.color), boxShadow: 'var(--s-edge)' };
    case 'todo': return { background: e.color ?? 'var(--s-card)', color: e.color ? inkOn(e.color) : undefined, boxShadow: 'var(--s-edge)', borderRadius: 'var(--r, 3px)' };
    case 'image': return { borderRadius: 'var(--r, 3px)', background: 'var(--s-hole)' };
    case 'swatch': return e.chip === 'circle' ? {} : { boxShadow: 'var(--s-edge)', borderRadius: e.chip === 'fill' || e.chip === 'wide' ? 4 : 0 };
    case 'folder': return e.look === 'card' ? { borderRadius: 4, boxShadow: 'var(--s-edge)' } : e.in ? { boxShadow: 'var(--s-edge)', background: 'var(--s-card)' } : {};
    default: return {};
  }
}

/** A note's paper: in the dark, each colour has a deeper one of its own. */
const paper = (c?: string) => { const i = NOTE_COLORS.indexOf(c ?? NOTE_COLORS[0]); return i < 0 ? c : `var(--s-note-${i})`; };
