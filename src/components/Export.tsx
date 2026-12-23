/** Saving what's chosen in the library: the files themselves, a contact sheet or one filled page, with how it'll look beside the choices. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import { ChevronLeft, ChevronRight, Columns3, Images, LayoutGrid, X } from '../icons';
import { backend } from '../backend';
import type { Item } from '../types';
import { drawPage, lay, PAGES, picture, type Sheet, type SheetLayout, type SheetPage } from '../sheet';
import { exportFiles, oops, say, shownItems, useStore, viewTitle } from '../store';
import { bytesOf, clean, pdfOf } from '../studio/exporting';
import { Choice, Slider, Toggle } from './Settings';

/** The files themselves, or together: lined up on a sheet, or filling a page. */
type Way = 'items' | SheetLayout;
const KEY = 'silo.sheet';
const FIRST: Omit<Sheet, 'title' | 'layout'> = { page: 'A4', as: 'pdf', dark: false, gap: 12, per: 0, names: true };
const useExport = create<{ ids: string[] | null; way: Way; o: Omit<Sheet, 'layout'> }>(() => ({ ids: null, way: 'items', o: { ...FIRST, title: '' } }));

/** For what's chosen in the library, in the order it shows. */
export function askExport() {
  const s = useStore.getState(), chosen = new Set(s.selection.filter((id) => s.items[id]));
  const shown = shownItems(s).filter((i) => chosen.has(i.id)).map((i) => i.id), ids = [...shown, ...[...chosen].filter((id) => !shown.includes(id))];
  if (!ids.length) return say('Choose some pictures first.');
  let kept: { way?: Way } & Partial<Sheet> = {};
  try { kept = JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { /* as it comes */ }
  const { way, ...o } = kept;
  // one on its own is nearly always wanted as it is
  useExport.setState({ ids, way: ids.length === 1 ? 'items' : way ?? 'items', o: { ...FIRST, ...o, title: viewTitle(s) } });
}
const close = () => useExport.setState({ ids: null });

export function Export() {
  const ids = useExport((s) => s.ids);
  return ids ? <Window key={ids.join()} ids={ids} /> : null;
}

function Window({ ids }: { ids: string[] }) {
  const way = useExport((s) => s.way), kept = useExport((s) => s.o), all = useStore((s) => s.items);
  const o = useMemo((): Sheet => ({ ...kept, layout: way === 'fill' ? 'fill' : 'grid' }), [kept, way]);
  const every = useMemo(() => ids.map((id) => all[id]).filter(Boolean), [ids, all]), items = useMemo(() => every.filter((i) => !i.missing), [every]);
  const laid = useMemo(() => lay(items, o), [items, o]);
  const [page, setPage] = useState(0), [busy, setBusy] = useState(false);
  const n = Math.min(page, laid.pages.length - 1), box = useRef<HTMLDivElement>(null);
  const small = useRef(new Map<string, Promise<HTMLImageElement | null>>());
  const keep = (way: Way, o: Omit<Sheet, 'layout'>) => {
    useExport.setState({ way, o });
    const { title: _, ...rest } = o;
    try { localStorage.setItem(KEY, JSON.stringify({ way, ...rest })); } catch { /* private window */ }
  };
  const change = (p: Partial<Omit<Sheet, 'layout'>>) => keep(way, { ...kept, ...p });

  useEffect(() => {
    if (way === 'items') return;
    let off = false;
    const fit = Math.min(400 / laid.w, 440 / laid.h);
    void drawPage(laid, n, o, fit * Math.min(2, devicePixelRatio || 1), (id) => { if (!small.current.has(id)) small.current.set(id, picture(id, 'thumb')); return small.current.get(id)!; }, items.length).then((c) => {
      if (off || !box.current) return;
      Object.assign(c.style, { width: `${laid.w * fit}px`, height: `${laid.h * fit}px`, display: 'block' });
      box.current.replaceChildren(c);
    });
    return () => { off = true; };
  }, [laid, n, o, items.length, way]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) { e.preventDefault(); e.stopImmediatePropagation(); close(); } else if (!(e.target instanceof HTMLInputElement)) e.stopPropagation(); };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  }, [busy]);

  const save = async () => {
    setBusy(true);
    if (way === 'items') { if (await exportFiles(ids)) close(); return setBusy(false); }
    try {
      // sharp enough to print; a very long picture is drawn smaller, or a computer gives back nothing at all
      const k = Math.min(o.as === 'pdf' ? 300 / 72 : 4, 16_000 / Math.max(laid.w, laid.h), Math.sqrt(80_000_000 / (laid.w * laid.h))), pages = [];
      let png: Uint8Array | null = null, lost = 0, before = 0;
      const get = async (id: string) => { const img = (await picture(id, 'full')) ?? (await picture(id, 'thumb')); if (!img) lost++; return img; };
      for (let i = 0; i < laid.pages.length; i++) {
        const c = await drawPage(laid, i, o, k, get, items.length, (d) => useStore.setState({ toast: `Placing ${before + d} of ${items.length}…` }));
        before += laid.pages[i].spots.length;
        if (o.as === 'png') png = await bytesOf(c, 'image/png');
        else pages.push({ jpeg: await bytesOf(c, 'image/jpeg', 0.92), px: c.width, py: c.height, w: laid.w, h: laid.h });
        c.width = c.height = 0; // gives its memory back
      }
      useStore.setState({ toast: null });
      const where = await backend.saveExport(`${clean(o.title.trim() || (way === 'fill' ? 'Filled page' : 'Contact sheet'))}.${o.as}`, o.as, png ?? pdfOf(pages));
      if (where) { say(lost ? `Saved, without ${lost} ${lost === 1 ? 'picture that couldn’t' : 'pictures that couldn’t'} be read` : o.as === 'pdf' ? 'Saved the PDF' : 'Saved the picture'); close(); }
    } catch (e) { oops(e); } finally { setBusy(false); }
  };

  const choice = (id: Way, label: string, Icon: typeof LayoutGrid) => (
    <button key={id} data-way={id} aria-pressed={way === id} onClick={() => { setPage(0); keep(id, kept); }} className={`flex flex-1 flex-col items-center gap-1 rounded-item py-2.5 text-small font-medium ${way === id ? 'bg-(--s-on) text-(--s-on-ink)' : 'text-muted hover:text-fg'}`}><Icon size={19} />{label}</button>
  );
  const row = (label: string, control: React.ReactNode) => <div className="flex min-h-11 items-center justify-between gap-3 border-t border-fg/[0.07] text-body font-medium first:border-t-0">{label}{control}</div>;
  const turn = 'grid size-7 place-items-center rounded-full hover:bg-[var(--pill-on)] disabled:opacity-30';
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-(--s-veil)" onPointerDown={(e) => e.target === e.currentTarget && !busy && close()}>
      <div data-sheet role="dialog" aria-label="Export" className="pop flex h-[560px] max-h-[92vh] w-[840px] max-w-[calc(100vw-32px)] overflow-hidden rounded-dialog bg-(--s-panel) shadow-(--s-window)">
        <div className="flex min-w-0 flex-1 flex-col items-center justify-center gap-2 overflow-hidden bg-(--s-shade)/[0.05] p-5">
          {way === 'items' ? <Items items={every} /> : <>
            <div ref={box} data-sheet-page className="overflow-hidden rounded-[3px] shadow-(--s-float)" />
            <div className="flex h-7 items-center gap-1 text-small tabular-nums text-muted">
              {laid.pages.length > 1 ? <><button aria-label="Page before" disabled={!n} onClick={() => setPage(n - 1)} className={turn}><ChevronLeft size={15} /></button>Page {n + 1} of {laid.pages.length}<button aria-label="Next page" disabled={n >= laid.pages.length - 1} onClick={() => setPage(n + 1)} className={turn}><ChevronRight size={15} /></button></> : `${items.length} ${items.length === 1 ? 'picture' : 'pictures'} on one ${o.as === 'pdf' ? 'page' : 'picture'}`}
            </div>
          </>}
        </div>
        <div className="flex w-[346px] shrink-0 flex-col p-5">
          <div className="mb-3 flex items-center justify-between"><h1 className="text-big font-semibold">Export</h1><button aria-label="Close" title="Close (Esc)" onClick={close} className="-mr-1 grid size-8 place-items-center rounded-full text-muted hover:bg-[var(--pill-on)] hover:text-fg"><X size={16} /></button></div>
          <div className="mb-2 flex rounded-card bg-(--s-shade)/[0.06] p-1">{choice('items', 'Separate items', Images)}{choice('grid', 'Contact sheet', LayoutGrid)}{choice('fill', 'Filled page', Columns3)}</div>
          <div data-scroll className="min-h-0 flex-1 overflow-y-auto">
            {way === 'items' ? <p className="px-0.5 pt-2 text-title leading-[19px] text-muted">{ids.length === 1 ? 'The file itself, copied to a folder you choose. If you cropped it, it goes out cropped.' : 'Each file on its own, copied to a folder you choose. Cropped pictures go out cropped.'}</p> : <>
            {row('Save as', <Choice label="Save as" value={o.as} set={(as) => change({ as })} options={[['pdf', 'PDF'], ['png', 'PNG picture']]} />)}
            {row('Page', <Choice label="Page" value={o.page} set={(p) => change({ page: p })} options={(Object.keys(PAGES) as SheetPage[]).map((p) => [p, PAGES[p].label])} />)}
            {row('Background', <Choice label="Background" value={o.dark ? 'dark' : 'light'} set={(v) => change({ dark: v === 'dark' })} options={[['light', 'White'], ['dark', 'Dark']]} />)}
            {row('Spacing', <Slider label="Spacing" value={o.gap} most={40} set={(gap) => change({ gap })} />)}
            {way === 'grid' && <>
              {row('Side by side', <Choice label="Side by side" value={o.per} set={(per) => change({ per })} options={[[0, 'Automatic'], ...[2, 3, 4, 5, 6, 7, 8].map((x) => [x, String(x)] as [number, string])]} />)}
              {row('Names', <Toggle label="Names" on={o.names} set={(names) => change({ names })} />)}
              {row('Title', <input aria-label="Title" value={o.title} placeholder="None" maxLength={120} spellCheck={false} onChange={(e) => change({ title: e.target.value })} className="h-8 w-40 rounded-full bg-[var(--field)] px-3 text-body font-normal outline-none ring-1 ring-[var(--line)] focus:ring-ring" />)}
            </>}
            </>}
          </div>
          <button disabled={busy} onClick={() => void save()} className="mt-3 h-10 rounded-full bg-accent text-title font-medium text-(--on-accent) hover:brightness-110 disabled:opacity-60">{busy ? 'Saving…' : way === 'items' ? 'Choose a folder…' : `Save ${o.as === 'pdf' ? 'PDF' : 'PNG'}…`}</button>
        </div>
      </div>
    </div>
  );
}

/** The files that'll be copied, or as many as fit. */
function Items({ items }: { items: Item[] }) {
  const most = 12, shown = items.length > most ? items.slice(0, most - 1) : items, few = items.length < 5;
  return (
    <div data-items className={`grid w-full gap-3 ${items.length === 1 ? 'max-w-[260px] grid-cols-1' : few ? 'max-w-[340px] grid-cols-2' : 'grid-cols-4'}`}>
      {shown.map((i) => (
        <figure key={i.id} className="min-w-0">
          <img src={backend.url(i.id, 'thumb')} alt="" draggable={false} className={`w-full rounded-tile object-cover ${items.length === 1 ? 'max-h-[300px] !object-contain' : 'aspect-square'}`} />
          <figcaption className="mt-1 truncate text-center text-label text-muted" title={i.name}>{i.name}</figcaption>
        </figure>
      ))}
      {items.length > most && <div className="grid aspect-square place-items-center rounded-tile bg-(--s-shade)/[0.06] text-title font-medium text-muted">+{items.length - shown.length}</div>}
    </div>
  );
}
