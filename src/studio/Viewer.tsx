/** A picture open large, with its colours down the side: click one to copy it, or put it on the canvas. */
import { Check, ChevronLeft, ChevronRight, Crop, Info, Palette, Plus, X } from '../icons';
import { paletteOf } from '../colours';
import { themeFrom } from '../components/Theme';
import { inkOn, stackPics } from './cards';
import { useEffect, useMemo, useRef, useState } from 'react';
import { backend } from '../backend';
import { hasPoster } from '../poster';
import { useStore } from '../store';
import { fresh, GAP, placed, seenAt, type El } from './model';
import { commit, topZ, useStudio } from './state';

export function Viewer() {
  const id = useStudio((s) => s.viewing);
  const item = useStore((s) => (id ? s.items[id] : undefined));
  const [colors, setColors] = useState<string[]>([]);
  const [copied, setCopied] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [info, setInfo] = useState(false);
  // from an open stack: on to the next one, or back to the one before
  const all = useStudio((s) => s.doc.els), stack = useStudio((s) => s.stack), items = useStore((s) => s.items);
  const row = useMemo(() => (id && stack && all[stack] ? [...new Set(stackPics(all[stack], all, items).map((x) => x.item).filter((i) => !i.embed && !hasPoster(i)).map((i) => i.id))] : []), [id, stack, all, items]);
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
      if ((e.target as HTMLElement | null)?.closest?.('input, textarea')) return;
      const k = e.key.toLowerCase(), plain = !e.metaKey && !e.ctrlKey && !e.altKey;
      if (k === 'escape' || k === ' ') { e.preventDefault(); e.stopImmediatePropagation(); useStudio.setState({ viewing: null }); }
      else if (plain && (k === 'arrowright' || k === 'arrowleft')) { e.preventDefault(); e.stopImmediatePropagation(); turner.current(k === 'arrowright' ? 1 : -1); }
      else if (plain && k === 'i') { e.preventDefault(); e.stopImmediatePropagation(); setInfo((x) => !x); }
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
  /** These colours onto the canvas as a row of swatches: under the picture when it's there, else in the middle. */
  const place = (list: string[]) => {
    const s = useStudio.getState(), cam = s.cam, b = document.querySelector('[data-studio-stage]')!.getBoundingClientRect();
    const rs = placed(s.doc.els, s.space);
    const pic = Object.values(s.doc.els).find((e) => e.space === s.space && e.kind === 'image' && e.item === id && rs[e.id]);
    const at = pic ? { x: rs[pic.id].x, y: rs[pic.id].y + rs[pic.id].h + GAP } : { x: (b.width / 2 - cam.x) / cam.k - (list.length * (120 + GAP)) / 2, y: (b.height / 2 - 60 - cam.y) / cam.k };
    let doc = s.doc, z = topZ(doc, s.space);
    const made: string[] = [];
    list.forEach((c, i) => {
      const e: El = { ...fresh('swatch', s.space, Math.round(at.x + i * (120 + GAP)), Math.round(at.y), z++), w: 120, h: 120, color: c };
      doc = { ...doc, els: { ...doc.els, [e.id]: e } };
      made.push(e.id);
    });
    close();
    commit(doc, { selection: made, stack: null });
  };
  return (
    <div className={`fixed inset-0 z-[44] flex items-center justify-center bg-(--s-paper) p-12 ${info ? 'pr-[332px]' : ''}`} onPointerDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="flex max-h-full max-w-full items-center gap-6">
        {/* the colours, lined up beside the picture */}
        <div className="flex shrink-0 flex-col gap-3">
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
        <img src={backend.url(item.id, 'full')} alt={item.name} className={`max-h-[calc(100vh-96px)] min-w-0 ${info ? 'max-w-[calc(100vw-500px)]' : 'max-w-[calc(100vw-180px)]'} rounded-item object-contain shadow-(--s-float)`} />
      </div>
      <div className="absolute right-4 top-4 z-10 flex items-center gap-1 rounded-full bg-(--s-panel) p-1 shadow-(--s-float)">
        <button title="Details (I)" aria-pressed={info} onClick={() => setInfo(!info)} className={`grid size-8 place-items-center rounded-full ${info ? 'bg-(--s-on) text-(--s-on-ink)' : 'text-(--s-soft) hover:bg-(--s-shade)/[0.08] hover:text-(--s-ink)'}`}><Info size={16} strokeWidth={1.8} /></button>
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
      {info ? <Details item={item} /> : null}
    </div>
  );
}

const sizeOf = (n: number) => (n < 1048576 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1048576).toFixed(1)} MB`);

/** What's known about the picture, at the side. */
function Details({ item }: { item: NonNullable<ReturnType<typeof useStore.getState>['items'][string]> }) {
  const row = (label: string, value: React.ReactNode) => (value ? <div className="py-2"><div className="text-small font-medium text-(--s-muted)">{label}</div><div className="mt-0.5 break-words text-body text-(--s-ink)">{value}</div></div> : null);
  return (
    <aside className="absolute bottom-4 right-4 top-[68px] w-[300px] overflow-y-auto rounded-panel bg-(--s-panel) px-5 py-3 shadow-(--s-float)" onPointerDown={(e) => e.stopPropagation()}>
      {row('Name', item.name)}
      {row('Size', `${item.w} × ${item.h} · ${item.ext.toUpperCase()} · ${sizeOf(item.size)}`)}
      {row('Added', new Date(item.addedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }))}
      {row('Tags', item.tags.length ? <span className="flex flex-wrap gap-1 pt-0.5">{item.tags.map((t) => <span key={t} className="rounded-full bg-(--s-shade)/[0.08] px-2 py-0.5 text-small">{t}</span>)}</span> : null)}
      {row('Notes', item.notes)}
      {row('By', item.author)}
      {row('From', item.sourceUrl ? <a href={item.sourceUrl} onClick={(e) => { e.preventDefault(); void backend.openWeb?.(item.sourceUrl).catch(() => {}); }} className="text-(--s-select) underline">{item.sourceUrl.replace(/^https?:\/\/(www\.)?/, '').slice(0, 60)}</a> : null)}
      {row('Kept', item.storage === 'linked' ? 'In a linked folder' : 'In the library')}
    </aside>
  );
}
