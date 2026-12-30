/** How each kind of element looks, and how its words are written in it. */
import type { Item } from '../types';
import { Stack as StackIcon, Bold, CalendarDays, GripVertical, Heading, Italic, List, ListChecks, Plus, Strikethrough, Trash2 } from '../icons';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { backend } from '../backend';
import { useStore } from '../store';
import { clock, isGif, isPdf, isVideo } from '../poster';
import { colourName } from '../colours';
import { readColour, shownAs } from './codes';
import { ICONS, type IconName } from './icons';
import { mdToHtml } from './markdown';
import { asUrl, cellOf, countIn, FONTS, gapOf, LINK_COLORS, linkTitle, FOLDER_COLORS, HEAD, inkVar, NOTE_COLORS, uid, wordsIn, type El, type Rect, type Task } from './model';
import { useSize } from '../components/bits';
import { DatePicker } from './DatePicker';
import { Frame, Ink, MindMap, Table } from './extra';
import { look, lost, pictureOf, useLooking } from './links';
import { arriving, fitInGrid, patch, quiet, remove, rename, useStudio } from './state';

/** A lighter card for words: its own colours for the words on it. */
export const LIFT = {
  background: 'var(--s-lift)', color: 'var(--s-lift-ink)', '--s-ink': 'var(--s-lift-ink)', '--s-body': 'var(--s-lift-body)', '--s-muted': 'var(--s-lift-muted)', '--s-soft': 'var(--s-lift-body)', '--s-shade': 'var(--s-lift-shade)',
  '--s-select': 'var(--s-lift-accent)', '--danger': 'var(--s-lift-danger)', '--s-ink-1': 'var(--s-inv-1)', '--s-ink-2': 'var(--s-inv-2)', '--s-ink-3': 'var(--s-inv-3)', '--s-ink-4': 'var(--s-inv-4)',
} as React.CSSProperties;
/** The same for a card in a colour of its own: everything on it in the ink that reads on that colour. */
const inOwn = (color: string) => { const ink = inkOn(color); return { background: color, color: ink, '--s-ink': ink, '--s-body': ink, '--s-soft': ink, '--s-muted': `color-mix(in srgb, ${ink} 75%, transparent)`, '--s-shade': ink, '--s-select': ink, '--danger': ink } as React.CSSProperties; };

const stop = (e: React.SyntheticEvent) => e.stopPropagation();

/** In a grid: as small as the words may get to fit, a little at a time. What still doesn't fit fades out at the edge, and scrolls. */
function squeeze(el: HTMLElement, box: HTMLElement, room: number, least: number) {
  let z = 1;
  for (;;) {
    el.style.width = z < 1 ? `${100 / z}%` : '';
    el.style.transform = z < 1 ? `scale(${z})` : '';
    if (el.offsetHeight * z <= room + 1 || z <= least) break;
    z = Math.max(least, z - 0.05);
  }
  el.style.transformOrigin = '0 0';
  // drawn smaller it still stands in its full height: without that, it would scroll on into nothing
  el.style.marginBottom = z < 1 ? `${-Math.floor(el.offsetHeight * (1 - z))}px` : '';
  box.classList.toggle('cut', el.offsetHeight * z > room + 1);
  hint(box);
}
/** Words that go on past the edge fade there, at the bottom and, once it's been scrolled, at the top. */
function hint(box: HTMLElement) {
  const cut = box.classList.contains('cut'), left = box.scrollHeight - box.clientHeight - box.scrollTop;
  box.style.setProperty('--more', cut && left > 2 ? '28px' : '0px');
  box.style.setProperty('--gone', cut && box.scrollTop > 2 ? '20px' : '0px');
}

/**
 * Grows a box to fit what's written in it; a text fits its words exactly. In a grid the size it's been given stays:
 * there the words fit themselves to it, no smaller than `least` of their size. Only when it's new there, or while more
 * is being written in it, does it take the rows it needs.
 */
export function useFit(e: El, exact: boolean, least = 1) {
  const ref = useRef<HTMLDivElement>(null), opened = useRef<number | null>(null);
  const fit = () => {
    const el = ref.current;
    if (!el) return;
    const now = useStudio.getState().doc.els[e.id];
    if (!now) return;
    const g = now.in ? useStudio.getState().doc.els[now.in] : undefined;
    if (g) {
      const box = el.closest<HTMLElement>('[data-fits]'), card = el.closest<HTMLElement>('[data-el]');
      if (!box || !card) return;
      const writing = useStudio.getState().editing === e.id, fresh = arriving.has(e.id);
      if (writing || fresh) { el.style.width = el.style.transform = el.style.marginBottom = ''; box.classList.remove('cut'); }
      if (!writing) opened.current = null;
      if (!writing && !fresh) return squeeze(el, box, parseFloat(card.style.height), least);
      // while it glides to another width it isn't measured: only what it ends up as counts
      if (Math.abs(card.offsetWidth - parseFloat(card.style.width)) > 1.5) return;
      const step = cellOf(g) + gapOf(g), need = Math.max(1, Math.ceil((el.offsetHeight + gapOf(g)) / step)), cur = now.gh ?? 1;
      if (writing) {
        // opening it to write shows all of it, over what's below; only more words make it take more rows
        opened.current ??= need;
        if (need > cur && need > opened.current) fitInGrid(now.id, need);
        return;
      }
      arriving.delete(e.id);
      if (exact ? need !== cur : need > cur) fitInGrid(now.id, need);
      else squeeze(el, box, parseFloat(card.style.height), least);
      return;
    }
    if (el.style.transform) el.style.width = el.style.transform = el.style.marginBottom = '';
    const h = Math.ceil(el.offsetHeight);
    if (exact ? Math.abs(h - now.h) > 1 : h > now.h + 1) quiet(e.id, { h });
  };
  useLayoutEffect(fit);
  // while typing too: the words grow without this card drawing again
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => fit());
    ro.observe(el);
    return () => ro.disconnect();
  }, [e.id]);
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
export const doneEditing = () => useStudio.setState({ editing: null });

/** While writing a note: bold, italic, struck, a heading, a list, tick boxes; written as Markdown. Over the canvas rather than on it, where the menu of what's chosen is, so it's the same size however far you're zoomed. */
function NoteFormat({ note, ta, set }: { note: React.RefObject<HTMLDivElement | null>;  ta: React.MutableRefObject<HTMLTextAreaElement | null>; set: React.MutableRefObject<((v: string) => void) | null> }) {
  const bar = useRef<HTMLDivElement>(null), stage = document.querySelector('[data-studio-stage]');
  useStudio((s) => s.cam); useSize(); // it goes along with the note
  const place = () => {
    const el = bar.current, n = note.current?.closest('[data-el]')?.getBoundingClientRect(), b = stage?.getBoundingClientRect();
    if (!el || !n || !b) return;
    const half = el.offsetWidth / 2, top = n.top - b.top, below = top < 120;
    el.style.left = `${Math.max(half + 92, Math.min(n.left - b.left + n.width / 2, b.width - half - 12))}px`;
    el.style.top = `${below ? Math.max(62, Math.min(n.bottom - b.top + 14, b.height - 150)) : top - 62}px`;
  };
  useLayoutEffect(place);
  useEffect(() => { // under the note, it moves down as the note grows
    const el = note.current?.closest('[data-el]');
    if (!el) return;
    const ro = new ResizeObserver(place);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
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
    <button title={t} onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); }} onClick={on} className="grid size-9 place-items-center rounded-full text-(--s-soft) transition-colors hover:bg-(--s-shade)/[0.08] hover:text-(--s-ink)">{children}</button>
  );
  if (!stage) return null;
  return createPortal(
    <div ref={bar} data-note-format className="absolute z-[25] flex w-max items-center gap-0.5 rounded-full bg-(--s-panel) px-2 py-1.5 shadow-(--s-float) [transform:translate3d(-50%,0,0)] [will-change:transform]" onPointerDown={stop} onDoubleClick={stop} onClick={stop} onContextMenu={stop} onMouseDown={(e) => e.preventDefault()}>
      <B t="Bold (**)" on={() => wrap('**')}><Bold size={16} strokeWidth={1.8} /></B>
      <B t="Italic (*)" on={() => wrap('*')}><Italic size={16} strokeWidth={1.8} /></B>
      <B t="Strikethrough (~~)" on={() => wrap('~~')}><Strikethrough size={16} strokeWidth={1.8} /></B>
      <B t="Heading (#)" on={() => lines('# ')}><Heading size={16} strokeWidth={1.8} /></B>
      <B t="List (-)" on={() => lines('- ')}><List size={16} strokeWidth={1.8} /></B>
      <B t="Tick boxes (- [ ])" on={() => lines('- [ ] ')}><ListChecks size={16} strokeWidth={1.8} /></B>
    </div>,
    stage,
  );
}

function Note({ e, editing }: { e: El; editing: boolean }) {
  const ref = useFit(e, false, 0.8); // grows to fit its words; can be made bigger by hand
  const ta = useRef<HTMLTextAreaElement | null>(null), set = useRef<((v: string) => void) | null>(null);
  return (
    <div ref={ref} className="relative px-4 py-3.5 text-title leading-[1.5]" style={{ color: !e.color || e.color === NOTE_COLORS[0] ? 'var(--s-ink)' : '#2b2a29' }}>
      {editing ? (
        <>
          <NoteFormat note={ref} ta={ta} set={set} />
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
  const ref = useFit(e, true, Math.min(1, 12 / (e.size ?? 28)));
  const style: React.CSSProperties = {
    fontSize: e.size ?? 28, fontFamily: FONTS[e.font ?? 'sans'], color: inkVar(e.color), lineHeight: 1.2,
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
  const h = hex.replace('#', ''), n = parseInt(h.length === 3 ? h.replace(/./g, '$&$&') : h.slice(0, 6), 16);
  if (Number.isNaN(n)) return '#2b2a29';
  const l = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return l > 0.6 ? '#2b2a29' : '#fff';
};

function Folder({ e, editing, r, chrome }: { e: El; editing: boolean; r: Rect; chrome?: React.ReactNode }) {
  const n = useStudio((s) => (e.open ? countIn(s.doc, e.open) : 0));
  const cover = useStore((s) => (e.cover && !s.items[e.cover]?.trashed ? s.items[e.cover] : undefined));
  const color = !e.color || e.color === FOLDER_COLORS[1] ? 'var(--s-folder)' : e.color;
  const Icon = e.icon ? ICONS[e.icon as IconName] : null;
  const name = editing
    ? <Writing single value={e.text ?? ''} place="Name" className="text-center text-body font-medium" onDone={(v) => { rename(e.id, v.trim() || 'Folder'); doneEditing(); }} />
    : <div className="truncate text-body font-medium">{e.text || 'Folder'}</div>;
  const count = <div className="text-label opacity-80">{n} {n === 1 ? 'element' : 'elements'}</div>;
  if (e.look === 'card') {
    // a plain card: its colour, or its picture, with the name on it
    const ink = cover ? '#fff' : inkOn(color);
    return (
      <div className={`relative flex h-full flex-col items-center ${cover ? 'justify-end' : 'justify-center'} overflow-hidden rounded-[inherit] px-3 text-center`} style={{ background: color, color: ink }}>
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
      <div className="relative">
        {cover ? (
          <img draggable={false} src={backend.url(cover.id, 'thumb')} alt="" className="pointer-events-none object-cover" style={{ width: size * 1.1, height: size * 0.85, borderRadius: 'var(--s-corner)', filter: e.in ? undefined : 'var(--s-cast)' }} />
        ) : <span className={`block ${e.in ? '' : 'cast'}`}><FolderShape color={color} size={size} /></span>}
        {Icon && !cover ? <Icon size={size * 0.32} strokeWidth={1.8} className="absolute left-1/2 top-[58%] -translate-x-1/2 -translate-y-1/2" style={{ color: inkOn(color), opacity: 0.8 }} /> : null}
        {chrome}
      </div>
      <div className="mt-3 w-full">{name}<div className={`text-label ${e.in ? 'text-(--s-soft)' : 'text-(--s-muted)'}`}>{n} {n === 1 ? 'element' : 'elements'}</div></div>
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
      <div className="grid h-full place-items-center bg-(--s-shade)/[0.06] p-3 text-center text-small text-(--s-muted)">
        {item?.trashed ? 'This picture is in the Bin in your library' : 'This picture is no longer in your library'}
      </div>
    );
  }
  const pad = 0, fw = r.w - pad * 2, fh = r.h - pad * 2;
  const at = placeIn(fw, fh, (item.h || 1) / (item.w || 1), e.crop);
  const big = at.w * k * (window.devicePixelRatio || 1) > 900;
  // a caption hangs under the picture, so its bottom corners stay square to meet it
  const under = !e.in && (!!e.caption || editing);
  return (
    <div className="relative h-full w-full" style={{ borderRadius: under ? 'var(--r, var(--s-corner)) var(--r, var(--s-corner)) 0 0' : 'var(--r, var(--s-corner))' }}>
      <div className={`relative h-full w-full ${cropping ? '' : 'overflow-hidden'}`} style={{ borderRadius: under ? 'var(--r, var(--s-corner)) var(--r, var(--s-corner)) 0 0' : 'var(--r, var(--s-corner))' }}>
        {cropping ? <img draggable={false} src={backend.url(item.id, 'thumb')} alt="" className="pointer-events-auto absolute max-w-none cursor-grab opacity-35" style={{ width: at.w, height: at.h, left: at.left, top: at.top }} /> : null}
        <div className={`absolute inset-0 overflow-hidden ${cropping ? 'cursor-grab' : ''}`} style={{ borderRadius: 'inherit' }}>
          <img draggable={false} src={backend.url(item.id, big || isGif(item) ? 'full' : 'thumb')} alt={item.name} className="pointer-events-none absolute max-w-none select-none" style={{ width: at.w, height: at.h, left: at.left, top: at.top }} />
        </div>
        {/* what it is, when it's more than a still: double-click plays it, or turns its pages */}
        {!cropping && (isVideo(item) || item.embed) ? (
          <div className="pointer-events-none absolute inset-0 grid place-items-center">
            <span className="grid place-items-center rounded-full bg-black/45 text-white" style={{ width: Math.min(56, r.w / 3), height: Math.min(56, r.w / 3) }}>
              <svg viewBox="0 0 24 24" width="45%" height="45%" aria-hidden><path d="M8 5.5v13l11-6.5z" fill="currentColor" /></svg>
            </span>
            {item.duration ? <span className="absolute bottom-2 right-2 rounded-full bg-black/55 px-1.5 py-0.5 text-label tabular-nums text-white">{clock(item.duration)}</span> : null}
          </div>
        ) : null}
        {!cropping && isPdf(item) ? <span className="pointer-events-none absolute right-2 top-2 rounded-full bg-black/55 px-1.5 py-0.5 text-label font-medium text-white">PDF{item.pages ? ` · ${item.pages} ${item.pages === 1 ? 'page' : 'pages'}` : ''}</span> : null}
        {cropping ? (
          <div className="pointer-events-none absolute inset-0 outline outline-white" style={{ outlineWidth: 1.5 / k }}>
            {/* what to pull: the corners, and the middle of each side */}
            {[['top', 'left'], ['top', 'right'], ['bottom', 'left'], ['bottom', 'right']].map(([a, b]) => <i key={a + b} className="absolute border-white" style={{ [a]: -4 / k, [b]: -4 / k, width: 16 / k, height: 16 / k, [`border-${a}-width`.replace(/-(\w)/g, (_, c) => c.toUpperCase())]: 4 / k, [`border-${b}-width`.replace(/-(\w)/g, (_, c) => c.toUpperCase())]: 4 / k }} />)}
            {e.in ? null : (['top', 'bottom', 'left', 'right'] as const).map((a) => { const flat = a === 'top' || a === 'bottom'; return <i key={a} className="absolute bg-white" style={{ [a]: -4 / k, [flat ? 'left' : 'top']: `calc(50% - ${9 / k}px)`, width: (flat ? 18 : 4) / k, height: (flat ? 4 : 18) / k }} />; })}
          </div>
        ) : null}
      </div>
      {/* the caption: under a picture on the canvas, over the bottom of one in a grid */}
      {editing ? (
        <div className={`caption-bar absolute inset-x-0 px-3 py-[7px] ${e.in ? 'bottom-0' : 'top-full'}`} style={{ borderRadius: '0 0 var(--r, var(--s-corner)) var(--r, var(--s-corner))' }}>
          {!e.in && <i data-chrome className="cap-ring" style={{ top: `calc(${-r.h}px - var(--o, 1px) * 3)` }} />}
          <Writing single value={e.caption ?? ''} place="Caption" className="text-small text-(--s-body) placeholder:text-(--s-muted)" onDone={(v) => { if (v !== (e.caption ?? '')) patch([e.id], { caption: v.trim() || undefined }); doneEditing(); }} />
        </div>
      ) : e.caption ? (
        // a quiet strip along the bottom, just off the canvas's own colour
        <div data-caption className={`caption-bar pointer-events-none absolute inset-x-0 px-3 py-[7px] text-small leading-[1.4] text-(--s-body) ${e.in ? 'bottom-0 truncate' : 'top-full break-words'}`} style={{ borderRadius: '0 0 var(--r, var(--s-corner)) var(--r, var(--s-corner))' }}>{!e.in && <i data-chrome className="cap-ring" style={{ top: `calc(${-r.h}px - var(--o, 1px) * 3)` }} />}{e.caption}</div>
      ) : null}
    </div>
  );
}

/** How each picture in a stack lies, from the top down: shares of its size to the side and down, and degrees. */
const ASKEW: [number, number, number][] = [[0, 0, -1.2], [0.035, 0.012, 4.2], [-0.04, 0.02, -5.4], [0.02, -0.03, 7.6], [-0.015, 0.03, -8.4]];

/** Pictures on top of each other, taking up the room of one. Double-click lays them out over the whole window. */
function Stack({ e, r, editing }: { e: El; r: Rect; editing: boolean }) {
  const els = useStudio((s) => s.doc.els), k = useStudio((s) => s.cam.k), items = useStore((s) => s.items);
  const pics = stackPics(e, els, items), seen = pics.slice(0, ASKEW.length);
  // in a grid it keeps to its cell, with its name on a line of its own at the bottom
  const foot = e.in && (e.text || editing) ? 26 : 0, room = Math.min(r.w, r.h - foot), spread = e.in ? { x: room, y: room } : { x: r.w, y: r.h };
  const w = r.w * (e.in ? 0.8 : 0.88), h = (r.h - foot) * (e.in ? 0.76 : 0.88), sharp = Math.max(w, h) * k * (window.devicePixelRatio || 1) > 900;
  return (
    <div className={`relative h-full w-full ${e.in ? 'overflow-hidden' : ''}`} style={e.in ? { borderRadius: 'inherit' } : undefined}>
      {seen.map(({ el, item }, i) => {
        const shape = el.h / Math.max(1, el.w), fw = Math.min(w, h / shape), fh = fw * shape, at = placeIn(fw, fh, (item.h || 1) / (item.w || 1), el.crop), [x, y, a] = ASKEW[i];
        return (
          <div key={el.id} className="stack-pic pointer-events-none absolute left-1/2 top-1/2" style={{ ...(foot ? { top: `calc(50% - ${foot / 2}px)` } : {}), zIndex: seen.length - i, width: fw, height: fh, '--dx': `${x * spread.x}px`, '--dy': `${y * spread.y}px`, '--a': `${a}deg` } as React.CSSProperties}>
            <div className="h-full w-full overflow-hidden bg-(--s-hole)" style={{ borderRadius: 'var(--s-corner)', boxShadow: 'var(--s-edge), var(--s-drop)' }}>
              <img draggable={false} src={backend.url(item.id, i === 0 && (sharp || isGif(item)) ? 'full' : 'thumb')} alt="" className="absolute max-w-none select-none" style={{ width: at.w, height: at.h, left: at.left, top: at.top }} />
            </div>
          </div>
        );
      })}
      {seen.length ? null : <div className="grid h-full place-items-center rounded-(--s-corner) bg-(--s-shade)/[0.06] p-3 text-center text-small text-(--s-muted)">These pictures are no longer in your library</div>}
      <span data-stack-count className={`pointer-events-none absolute z-10 flex h-6 items-center gap-1 ${e.in ? 'bottom-1 right-1' : 'bottom-0 right-0'} rounded-full bg-black/65 px-2 text-small font-medium tabular-nums text-white`}><StackIcon size={13} />{pics.length}</span>
      {editing || e.text ? (
        <div className={`absolute inset-x-0 text-center text-body font-medium ${e.in ? 'bottom-0 z-10 px-2.5 pb-1 pr-14 text-left' : 'top-full pt-2'} text-(--s-ink) ${editing ? '' : 'pointer-events-none'}`}>
          {editing ? <Writing single value={e.text ?? ''} place="Name" className={`${e.in ? '' : 'text-center'} text-body font-medium`} onDone={(v) => { if (v.trim() !== (e.text ?? '')) patch([e.id], { text: v.trim() || undefined }); doneEditing(); }} /> : <div className="truncate">{e.text}</div>}
        </div>
      ) : null}
    </div>
  );
}
/** A stack's pictures that are still in the library, the one on top first. */
export const stackPics = (e: El, els: Record<string, El>, items: Record<string, Item>) => (e.order ?? []).flatMap((id) => { const el = els[id], item = el?.item ? items[el.item] : undefined; return item && !item.trashed ? [{ el, item }] : []; });

function Grid({ e, r, editing }: { e: El; r: Rect; editing: boolean }) {
  const chosen = useStudio((s) => s.selection.includes(e.id));
  const empty = !e.order?.length;
  return (
    <div className={`flex h-full w-full flex-col rounded-[3px] outline-offset-4 ${chosen ? 'outline-dashed outline-1 outline-(--s-shade)/25' : 'has-[[data-head]:hover]:outline-dashed has-[[data-head]:hover]:outline-1 has-[[data-head]:hover]:outline-(--s-select)/60'}`} style={{ minHeight: r.h, gap: gapOf(e) }}>
      {e.title != null ? (
        <div data-head title="Click here to choose the whole grid" className="pointer-events-auto grid shrink-0 cursor-grab place-items-center px-4 text-center" style={{ height: HEAD, ...(e.headColor ? inOwn(e.headColor) : LIFT), boxShadow: 'var(--s-edge), var(--s-drop)', borderRadius: e.radius != null ? e.radius : 'var(--s-corner)' }}>
          {editing ? (
            <Writing single value={e.title} place="Heading" className="text-center text-head font-medium text-(--s-ink)" onDone={(v) => { if (v !== e.title) patch([e.id], { title: v }); doneEditing(); }} />
          ) : <div className="w-full truncate text-head font-medium" style={{ color: e.headColor ? inkOn(e.headColor) : 'var(--s-ink)' }}>{e.title || <span className="opacity-30">Heading</span>}</div>}
        </div>
      ) : null}
      {e.title == null ? (
        // no heading: a small tab above to take the whole grid by
        <div data-head title="Click here to choose the whole grid" className="pointer-events-auto absolute -top-6 left-0 flex h-5 cursor-grab items-center gap-1 rounded-[5px] px-1.5 text-label text-(--s-muted) hover:bg-(--s-shade)/[0.08] hover:text-(--s-ink)">⠿ Grid</div>
      ) : null}
      {empty ? <div className="pointer-events-auto grid flex-1 place-items-center border-[1.5px] border-dashed border-(--s-muted) bg-(--s-shade)/[0.05] text-small text-(--s-soft)" style={{ borderRadius: e.radius != null ? e.radius : 'var(--s-corner)' }}>Drop things into this grid</div> : null}
    </div>
  );
}

function Swatch({ e, r }: { e: El; r: Rect }) {
  const c = e.color ?? '#000000', code = e.code ?? 'hex', hex = code === 'hex' ? shownAs(c) : `${code.toUpperCase()} ${shownAs(c, code)}`, word = colourName(c), name = e.text || word[0].toUpperCase() + word.slice(1);
  // the words give way before the colour does: first the code, then the name
  const words = (room: number, ink?: string) => (room < 24 ? null : (
    <div className="min-w-0 leading-tight" style={{ color: ink }}>
      <div className="truncate text-body font-medium" style={{ color: ink ?? 'var(--s-ink)' }}>{name}</div>
      {room >= 44 ? <div className="truncate text-label tabular-nums" style={{ color: ink ?? 'var(--s-muted)', opacity: ink ? 0.8 : 1 }}>{hex}</div> : null}
    </div>
  ));
  switch (e.chip) {
    case 'fill':
      return <div className="flex h-full flex-col justify-end overflow-hidden px-3 py-2.5" style={{ background: c, borderRadius: 'var(--r, var(--s-corner))' }}>{words(r.h - 12, inkOn(c))}</div>;
    case 'circle':
      return (
        <div className="flex h-full flex-col items-center text-center">
          <div className="shrink-0 rounded-full" style={{ background: c, boxShadow: e.in ? 'var(--s-edge)' : 'var(--s-edge), var(--s-drop)', width: Math.max(20, Math.min(r.w, r.h - 44)), height: Math.max(20, Math.min(r.w, r.h - 44)) }} />
          <div className="mt-2 w-full">{words(44)}</div>
        </div>
      );
    case 'wide':
      return (
        <div className="flex h-full overflow-hidden" style={{ ...LIFT, borderRadius: 'var(--r, var(--s-corner))' }}>
          <div className="w-[42%] shrink-0" style={{ background: c }} />
          <div className="flex min-w-0 flex-1 items-center px-3">{words(r.h - 4)}</div>
        </div>
      );
    default:
      return (
        <div className="flex h-full flex-col overflow-hidden" style={{ borderRadius: 'var(--r, var(--s-corner))' }}>
          <div className="min-h-0 flex-1" style={{ background: c }} />
          {r.h >= 56 ? <div className="shrink-0 px-3 py-2" style={LIFT}>{words(r.h >= 92 ? 44 : 24)}</div> : null}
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
function Todo({ e, r, editing }: { e: El; r: Rect; editing: boolean }) {
  const head = useRef<HTMLDivElement>(null), listRef = useRef<HTMLDivElement>(null), inner = useRef<HTMLDivElement>(null);
  const [picking, setPicking] = useState<{ id: string; at: DOMRect } | null>(null);
  const [title, setTitle] = useState(e.title ?? '');
  const [tasks, setTasks] = useState<Task[]>(e.tasks ?? []);
  const [focus, setFocus] = useState<number | null>(null);
  const [dragging, setDragging] = useState<{ from: number; to: number } | null>(null);
  const inputs = useRef<(HTMLTextAreaElement | null)[]>([]);
  useEffect(() => { if (!editing) { setTitle(e.title ?? ''); setTasks(e.tasks ?? []); } }, [e.title, e.tasks, editing]);
  useEffect(() => { if (editing && focus == null) setFocus(Math.max(0, (e.tasks ?? []).findIndex((t) => !t.text))); }, [editing]); // eslint-disable-line
  useEffect(() => { if (focus != null) inputs.current[focus]?.focus(); }, [focus, tasks.length]);
  // as tall as its tasks, up to a point; past that, it scrolls. Measured from the tasks, not the space they're given.
  useLayoutEffect(() => {
    if (!head.current || !inner.current || e.in) return;
    const natural = Math.min(360, Math.ceil(head.current.offsetHeight + inner.current.offsetHeight + 32));
    if (Math.abs(natural - e.h) > 1) quiet(e.id, { h: natural });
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
    <div className={`flex h-full flex-col ${e.in && r.w < 200 ? 'px-3 py-3' : 'px-5 pb-4 pt-4'}`} style={{ color: ink }} onBlur={editing ? leave : undefined}>
      <div ref={head}>
        {editing ? (
          <input value={title} placeholder="To-do list" onChange={(ev) => setTitle(ev.target.value)} onPointerDown={stop}
            onKeyDown={(ev) => { ev.stopPropagation(); if (ev.key === 'Enter') setFocus(0); }}
            className="mb-2 w-full bg-transparent text-head font-medium outline-none placeholder:opacity-30" />
        ) : e.title ? <div className="mb-2 break-words text-head font-medium">{e.title}</div> : null /* no heading given: just the tasks */}
      </div>
      <div ref={listRef} data-scroll className="-mx-2 min-h-0 flex-1 overflow-y-auto px-2">
        <div ref={inner} className="flex flex-col">
        {list.map((t, i) => {
          const due = t.due ? dueLabel(t.due) : null;
          return (
            <div key={t.id} data-task className="group/task relative flex items-start gap-2 py-[3px]" style={{ paddingLeft: (t.depth ?? 0) * 20 }}>
              {dragging && dragging.to === i ? <div className="absolute -top-px left-0 right-0 h-0.5 rounded-[4px] bg-(--s-select)" /> : null}
              {dragging && i === list.length - 1 && dragging.to === list.length ? <div className="absolute -bottom-px left-0 right-0 h-0.5 rounded-[4px] bg-(--s-select)" /> : null}
              <button aria-label={t.done ? 'Not done' : 'Done'} onPointerDown={stop} onDoubleClick={stop} onClick={() => toggle(t.id)}
                className={`mt-[1px] grid size-[18px] shrink-0 place-items-center rounded-[5px] border-[1.5px] ${t.done ? 'border-current bg-current' : 'border-current opacity-40'}`}>
                {t.done ? <svg viewBox="0 0 12 12" className="size-3"><path d="M2.5 6.2 5 8.6l4.6-5" fill="none" stroke={e.color ?? 'var(--s-lift)'} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg> : null}
              </button>
              <div className="flex min-w-0 flex-1 flex-col">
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
                  className={`block w-full min-w-0 resize-none overflow-hidden bg-transparent text-title leading-[1.4] outline-none placeholder:opacity-30 ${t.done ? 'line-through opacity-50' : ''}`} />
              ) : <span className={`min-w-0 whitespace-pre-wrap break-words text-title leading-[1.4] ${t.done ? 'line-through opacity-50' : ''}`}>{t.text || <span className="opacity-30">Something to do</span>}</span>}
              {due ? <span data-due className={`mt-1 text-label leading-none ${due.late && !t.done ? 'font-medium text-danger' : 'text-(--s-muted)'} ${t.done ? 'opacity-60' : ''}`}>{due.late && !t.done ? `${due.text} · late` : due.text}</span> : null}
              </div>
              {/* on hover: a due date, take it away, drag it into order */}
              {/* in a grid they lie over the words, which have the whole width */}
              <div className={`flex shrink-0 items-center opacity-0 transition-opacity group-hover/task:opacity-100 ${e.in ? 'absolute right-0 top-px rounded-full' : ''}`} style={e.in ? { background: e.color ?? 'var(--s-lift)' } : undefined} onPointerDown={stop} onDoubleClick={stop}>
                <button title={t.due ? 'Change the due date' : 'Due date'} onClick={(ev) => setPicking({ id: t.id, at: ev.currentTarget.getBoundingClientRect() })} className="grid size-6 place-items-center rounded-full opacity-60 hover:bg-(--s-shade)/[0.08] hover:opacity-100">
                  <CalendarDays size={13} />
                </button>
                <button title="Take it off the list" onClick={() => change(list.length > 1 ? list.filter((x) => x.id !== t.id) : [{ id: uid(), text: '', done: false }])} className="grid size-6 place-items-center rounded-full opacity-60 hover:bg-(--s-shade)/[0.08] hover:opacity-100"><Trash2 size={13} /></button>
                <button title="Drag to put it in order" onPointerDown={(ev) => reorder(ev, i)} className="grid size-6 cursor-grab place-items-center rounded-full opacity-60 hover:bg-(--s-shade)/[0.08] hover:opacity-100"><GripVertical size={13} /></button>
              </div>
            </div>
          );
        })}
        {editing ? (
          <button onPointerDown={stop} onClick={() => { setTasks([...tasks, { id: uid(), text: '', done: false }]); setFocus(tasks.length); }} className="mt-1.5 flex items-center gap-1.5 text-small opacity-50 hover:opacity-100"><Plus size={13} />Add</button>
        ) : null}
        </div>
      </div>
      {picking ? <DatePicker value={list.find((x) => x.id === picking.id)?.due} at={picking.at} onClose={() => setPicking(null)}
        onPick={(v) => change(list.map((x) => (x.id === picking.id ? { ...x, due: v } : x)))} /> : null}
    </div>
  );
}

/** A page with lines on it: what a document looks like as an icon. */

/** A document: a small page showing how it starts, with its name and length; or a big page. Double-click to write. */
function Doc({ e, r, chrome }: { e: El; r: Rect; chrome?: React.ReactNode }) {
  const words = wordsIn(e.html), paper = 'var(--s-doc)', ink = 'var(--s-doc-ink)'; // a light page in dark and in light
  const label = (
    <div className="min-w-0 leading-tight">
      <div className="truncate text-body font-medium text-(--s-ink)">{e.text || 'Untitled'}</div>
      <div className="text-label text-(--s-muted)">{words} {words === 1 ? 'word' : 'words'}</div>
    </div>
  );
  if (e.page) {
    return (
      <div className="flex h-full flex-col overflow-hidden" style={{ background: paper, boxShadow: lay(e), borderRadius: 'var(--r, var(--s-corner))' }}>
        <div className="doc-mini doc-page pointer-events-none min-h-0 flex-1 overflow-hidden px-5 pt-4" style={{ color: ink }} dangerouslySetInnerHTML={{ __html: e.html || '<p style="opacity:.3">Empty</p>' }} />
        <div className="flex shrink-0 items-center gap-2 border-t border-(--s-shade)/10 px-5 py-2.5" style={e.in && e.color ? inOwn(e.color) : LIFT}>{label}</div>
      </div>
    );
  }
  // the icon: a little page, its corner folded; the writing only shows as a page
  const h = Math.max(40, Math.min(r.h - 44, (r.w - 16) / 0.78)), w = h * 0.78;
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2" style={e.in ? { ...(e.color ? inOwn(e.color) : { background: 'color-mix(in srgb, var(--s-shade) 9%, var(--s-paper))' }), boxShadow: 'var(--s-edge)', borderRadius: 'var(--r, var(--s-corner))' } : undefined}>
      <div className="relative shrink-0">
      <div className={e.in ? '' : 'cast'}><div className="relative overflow-hidden rounded-[3px]" style={{ width: w, height: h, background: paper, clipPath: `polygon(0 0, calc(100% - ${w * 0.22}px) 0, 100% ${w * 0.22}px, 100% 100%, 0 100%)` }}>
        <div className="absolute flex flex-col" style={{ left: w * 0.16, right: w * 0.24, top: h * 0.2, gap: h * 0.075, color: ink }}>
          <span className="font-semibold leading-none" style={{ fontSize: h * 0.2 }}>T</span>
          {[1, 0.85, 1, 0.6].map((f, i) => <span key={i} className="rounded-full bg-current opacity-35" style={{ height: Math.max(1.5, h * 0.03), width: `${f * 100}%` }} />)}
        </div>
        <div className="absolute right-0 top-0" style={{ width: w * 0.22, height: w * 0.22, background: 'linear-gradient(225deg, transparent 50%, rgb(0 0 0 / 0.12) 50%)' }} />
      </div></div>
      {chrome}
      </div>
      <div className="w-full px-1 text-center">{label}</div>
    </div>
  );
}

/** A link: a coloured edge, its title, and where it goes. Double-click opens it in the browser. */
function LinkCard({ e, r, editing }: { e: El; r: Rect; editing: boolean }) {
  const ref = useFit(e, true);
  const [url, setUrl] = useState(e.url ?? ''), [title, setTitle] = useState(e.text ?? '');
  const done = (u = url, t = title) => {
    const whole = asUrl(u);
    if (!whole) { if (!e.url) remove([e.id]); doneEditing(); return; }
    patch([e.id], { url: whole, text: t.trim() });
    doneEditing();
  };
  const field = 'w-full bg-transparent outline-none placeholder:text-(--s-muted)';
  // the website's own picture on top, when it's switched on
  useEffect(() => { if (!editing) void look(e.id); }, [e.id, e.url, e.pic, e.site?.url, editing]);
  const busy = useLooking((s) => !!(e.pic !== false && e.url && s.busy[e.url])), pic = editing ? null : pictureOf(e);
  const own = e.site?.url === e.url ? e.site?.title : '';
  // as wide as the card and in its own shape, but never a sliver or a tower; a small logo sits in the middle instead of being blown up
  const logo = !!pic && pic.w < 260 && pic.h < 260;
  const shape = logo ? 2.4 : pic ? Math.min(2.6, Math.max(1.25, pic.w / Math.max(1, pic.h))) : 1;
  const words = (
    <div className="flex gap-3 py-3 pl-3 pr-4">
      <span className="w-[3px] shrink-0 self-stretch rounded-full" style={{ background: e.color ?? LINK_COLORS[0] }} />
      {editing ? (
        <div className="flex min-w-0 flex-1 flex-col gap-1" onPointerDown={stop} onBlur={(ev) => { if (!ev.currentTarget.contains(ev.relatedTarget as Node)) done(); }}>
          <input autoFocus value={url} onChange={(ev) => setUrl(ev.target.value)} placeholder="Paste a web address" className={`${field} text-body text-(--s-body)`}
            onKeyDown={(ev) => { ev.stopPropagation(); if (ev.key === 'Enter') (ev.currentTarget.nextSibling as HTMLInputElement)?.focus(); if (ev.key === 'Escape') done(); }} />
          <input value={title} onChange={(ev) => setTitle(ev.target.value)} placeholder={own && asUrl(url) === e.url ? own : asUrl(url) ? linkTitle(asUrl(url)) : 'Title (optional)'} className={`${field} text-title font-medium text-(--s-ink)`}
            onKeyDown={(ev) => { ev.stopPropagation(); if (ev.key === 'Enter' || ev.key === 'Escape') done(); }} />
        </div>
      ) : (
        <div className="min-w-0 flex-1 leading-snug">
          <div className={`text-title font-medium text-(--s-ink) ${pic ? 'line-clamp-2' : 'truncate'}`}>{e.text || own || linkTitle(e.url ?? '')}</div>
          <div className="truncate text-small text-(--s-muted)">{busy ? 'Getting its picture…' : (e.url ?? '').replace(/^https?:\/\//, '')}</div>
        </div>
      )}
    </div>
  );
  const picture = (box: string, style: React.CSSProperties) => pic ? (
    <div className={`relative w-full overflow-hidden bg-(--s-shade)/[0.06] ${box}`} style={{ borderRadius: 'var(--r, var(--s-corner)) var(--r, var(--s-corner)) 0 0', ...style }}>
      <img data-link-pic draggable={false} src={backend.linkPic(pic.pic)} alt="" className={`pointer-events-none absolute inset-0 h-full w-full ${logo ? 'object-contain p-4' : 'object-cover'}`}
        onError={() => lost(e)} />
    </div>
  ) : null;
  if (e.in && !editing) {
    // In a grid the card is as big as it's been made, and what's on it follows. With room for all of it a wide picture
    // stays whole and the words sit in the middle of what's left; otherwise it's cropped to the room there is. Too low
    // for a picture on top: beside the words. Too low and too narrow for that: only the words
    const WORDS = 62, top = r.h - WORDS, whole = !logo && r.w / shape <= top, side = Math.min(r.h * 1.4, r.w * 0.42);
    if (pic && top >= 48) return (
      <div className="absolute inset-0 flex flex-col overflow-hidden" style={{ borderRadius: 'inherit' }}>
        {picture(whole ? 'shrink-0' : 'min-h-0 flex-1', whole ? { aspectRatio: shape } : {})}
        <div className={whole ? 'flex min-h-0 flex-1 flex-col justify-center' : 'shrink-0'}>{words}</div>
      </div>
    );
    return (
      <div className="absolute inset-0 flex items-stretch overflow-hidden" style={{ borderRadius: 'inherit' }}>
        {pic && r.w >= 190 ? <div className="relative shrink-0" style={{ width: side }}>{picture('h-full', { borderRadius: 0 })}</div> : null}
        <div className="flex min-w-0 flex-1 flex-col justify-center">{words}</div>
      </div>
    );
  }
  return <div ref={ref}>{picture('', { aspectRatio: shape })}{words}</div>;
}

/** A quote: the words, large and quiet, and who said them. */
function Quote({ e, editing }: { e: El; editing: boolean }) {
  const ref = useFit(e, true, Math.min(1, 12 / (e.size ?? 20)));
  const [text, setText] = useState(e.text ?? ''), [by, setBy] = useState(e.title ?? '');
  const font = FONTS[e.font ?? 'serif'], size = e.size ?? 20;
  const done = () => { if (!text.trim() && !e.text) { remove([e.id]); return doneEditing(); } patch([e.id], { text: text.trim(), title: by.trim() }); doneEditing(); };
  return (
    <div ref={ref} className="relative py-4 pl-12 pr-5" style={{ color: inkVar(e.color) }}>
      <span aria-hidden className="absolute left-4 top-2 select-none leading-none opacity-30" style={{ fontFamily: FONTS.serif, fontSize: size * 2.6 }}>“</span>
      {editing ? (
        <div className="flex flex-col gap-2" onPointerDown={stop} onBlur={(ev) => { if (!ev.currentTarget.contains(ev.relatedTarget as Node)) done(); }}>
          <textarea autoFocus rows={2} value={text} onChange={(ev) => { setText(ev.target.value); ev.target.style.height = '0px'; ev.target.style.height = `${ev.target.scrollHeight}px`; }} placeholder="Something worth keeping"
            onKeyDown={(ev) => { ev.stopPropagation(); if (ev.key === 'Escape') done(); }}
            className="w-full resize-none overflow-hidden bg-transparent italic leading-[1.35] outline-none placeholder:opacity-30" style={{ fontFamily: font, fontSize: size }} />
          <input value={by} onChange={(ev) => setBy(ev.target.value)} placeholder="Who said it (optional)" onKeyDown={(ev) => { ev.stopPropagation(); if (ev.key === 'Enter' || ev.key === 'Escape') done(); }}
            className="w-full bg-transparent text-body text-(--s-muted) outline-none placeholder:opacity-60" />
        </div>
      ) : (
        <>
          <div className="whitespace-pre-wrap break-words italic leading-[1.35]" style={{ fontFamily: font, fontSize: size }}>{e.text || <span className="opacity-30">Something worth keeping</span>}</div>
          {e.title ? <div className="mt-2 text-body text-(--s-muted)">— {e.title}</div> : null}
        </>
      )}
    </div>
  );
}

/** A swatch being set: type or paste its colour, or pick one. */
function SwatchEdit({ e }: { e: El }) {
  const [v, setV] = useState(shownAs(e.color ?? '', e.code));
  const hex = readColour(v, e.code);
  const done = (c = hex) => { if (c) patch([e.id], { color: c }); doneEditing(); };
  return (
    <div className="flex h-full flex-col overflow-hidden" style={{ borderRadius: 'var(--r, var(--s-corner))' }} onPointerDown={stop} onBlur={(ev) => { if (!ev.currentTarget.contains(ev.relatedTarget as Node)) done(); }}>
      <div className="min-h-0 flex-1" style={{ background: hex || e.color }} />
      <div className="flex shrink-0 items-center gap-1.5 bg-(--s-card) px-2 py-1.5">
        <input autoFocus value={v} onChange={(ev) => setV(ev.target.value)} onFocus={(ev) => ev.currentTarget.select()} title="Any way of writing a colour: #E0533D, 224 83 61, cmyk(0, 63, 73, 12)…" placeholder="Colour" spellCheck={false}
          onKeyDown={(ev) => { ev.stopPropagation(); if (ev.key === 'Enter') done(); if (ev.key === 'Escape') doneEditing(); }}
          className="min-w-0 flex-1 bg-transparent text-small uppercase tabular-nums text-(--s-ink) outline-none placeholder:text-(--s-muted)" />
        <label title="Pick a colour" className="relative size-5 shrink-0 cursor-pointer rounded-full ring-1 ring-(--s-shade)/20" style={{ background: hex || e.color }}>
          <input type="color" value={hex || e.color || '#000000'} onChange={(ev) => setV(shownAs(ev.target.value, e.code))} className="absolute inset-0 cursor-pointer opacity-0" />
        </label>
      </div>
    </div>
  );
}

/** Drawn as an icon with its name under it: the box goes round the icon, not the space it stands in. */
export const isIcon = (e: El) => !e.in && ((e.kind === 'folder' && e.look !== 'card') || (e.kind === 'doc' && !e.page));
/** One element's insides. */
export function Card(p: { e: El; r: Rect; editing: boolean; chrome?: React.ReactNode }) {
  if (!p.e.in || !['note', 'text', 'quote', 'table'].includes(p.e.kind)) return <Inside {...p} />;
  // words in a grid keep to their cell; while they're written, all of them show
  return <div data-fits data-scroll onScroll={(ev) => hint(ev.currentTarget)} className={`absolute inset-x-0 top-0 ${p.editing ? 'min-h-full' : 'h-full overflow-hidden'}`} style={{ borderRadius: 'inherit', background: p.editing ? 'inherit' : undefined }}><Inside key={p.editing ? 'write' : 'read'} {...p} /></div>;
}
function Inside({ e, r, editing, chrome }: { e: El; r: Rect; editing: boolean; chrome?: React.ReactNode }) {
  switch (e.kind) {
    case 'note': return <Note e={e} editing={editing} />;
    case 'text': return <Text e={e} editing={editing} />;
    case 'folder': return <Folder e={e} editing={editing} r={r} chrome={chrome} />;
    case 'image': return <Picture e={e} r={r} editing={editing} />;
    case 'grid': return <Grid e={e} r={r} editing={editing} />;
    case 'stack': return <Stack e={e} r={r} editing={editing} />;
    case 'swatch': return editing ? <SwatchEdit e={e} /> : <Swatch e={e} r={r} />;
    case 'todo': return <Todo e={e} r={r} editing={editing} />;
    case 'doc': return <Doc e={e} r={r} chrome={chrome} />;
    case 'link': return <LinkCard e={e} r={r} editing={editing} />;
    case 'quote': return <Quote e={e} editing={editing} />;
    case 'ink': return <Ink e={e} r={r} />;
    case 'table': return <Table e={e} editing={editing} />;
    case 'frame': return <Frame e={e} editing={editing} />;
    case 'mind': return <MindMap e={e} editing={editing} />;
    case 'arrow': return null;
  }
}

/** A card's edge and the shadow it casts. In a grid only its edge: the canvas draws the shadows of what's in there under all of it, so none falls on a neighbour. */
const lay = (e: El) => (e.in ? 'var(--s-edge)' : 'var(--s-edge), var(--s-drop)');
/** In a grid: whether it's a card, to have a shadow drawn under it. */
export const casts = (e: El) => e.kind !== 'text' && !(e.kind === 'swatch' && e.chip === 'circle');
/** What's behind and around each kind. */
export function skin(e: El): React.CSSProperties {
  switch (e.kind) {
    case 'note': return !e.color || e.color === NOTE_COLORS[0] ? { ...LIFT, boxShadow: lay(e), borderRadius: 'var(--r, var(--s-corner))' } : { background: paper(e.color), boxShadow: lay(e), borderRadius: 'var(--r, var(--s-corner))' };
    case 'todo': return e.color ? { ...inOwn(e.color), boxShadow: lay(e), borderRadius: 'var(--r, var(--s-corner))' } : { ...LIFT, boxShadow: lay(e), borderRadius: 'var(--r, var(--s-corner))' };
    case 'image': return { borderRadius: 'var(--r, var(--s-corner))', background: 'var(--s-hole)', boxShadow: e.in ? undefined : 'var(--s-drop)' };
    case 'link': return { ...LIFT, boxShadow: lay(e), borderRadius: 'var(--r, var(--s-corner))' };
    case 'quote': return { ...LIFT, boxShadow: lay(e), borderRadius: 'var(--r, var(--s-corner))' };
    case 'table': return { ...LIFT, boxShadow: lay(e), borderRadius: 'var(--r, var(--s-corner))' };
    case 'swatch': return e.chip === 'circle' ? {} : { boxShadow: lay(e), borderRadius: 'var(--r, var(--s-corner))' };
    case 'stack': return e.in ? { boxShadow: lay(e), background: 'color-mix(in srgb, var(--s-shade) 7%, var(--s-card))' } : {};
    case 'folder': return e.look === 'card' ? { borderRadius: 'var(--r, var(--s-corner))', boxShadow: lay(e) } : e.in ? { boxShadow: lay(e), background: tint(e.color === FOLDER_COLORS[1] ? undefined : e.color) } : {};
    default: return {};
  }
}

/** In a grid: a breath of its colour behind it, so its cell shows. */
const tint = (c = 'var(--s-folder)') => `color-mix(in srgb, ${c} 30%, var(--s-card))`;
/** A note's paper: in the dark, each colour has a deeper one of its own. */
const paper = (c?: string) => { const i = NOTE_COLORS.indexOf(c ?? NOTE_COLORS[0]); return i < 0 ? c : `var(--s-note-${i})`; };
