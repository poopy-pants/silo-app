/** What PDFs, videos and GIFs have on top of a still image: pages to turn, and playing. */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, FileText, FolderSearch, LayoutGrid, Pin, Play, TriangleAlert, X } from 'lucide-react';
import { backend } from '../backend';
import { clock, drawPage, isGif, isPdf, isVideo, tubeOf } from '../poster';
import { boardIdOf, dropMissing, findFile, showPage, useStore } from '../store';
import type { Item, Rect } from '../types';

/** Keeps a click on something from also being one on the image under it. */
export const own = {
  onPointerDown: (e: React.SyntheticEvent) => e.stopPropagation(),
  onMouseDown: (e: React.SyntheticEvent) => e.stopPropagation(),
  onClick: (e: React.SyntheticEvent) => e.stopPropagation(),
  onDoubleClick: (e: React.SyntheticEvent) => e.stopPropagation(),
};

/** Says that it's a PDF or a video. An orange dot: its file isn't there any more, which is told in full screen. */
export function Badge({ item }: { item: Item }) {
  if (item.missing) return <span data-missing className="pointer-events-none absolute left-2 top-2 size-2.5 rounded-full bg-[#ff8a1f] shadow-[0_0_0_1.5px_rgb(12_12_13/.35)]" />;
  if (!isPdf(item) && !isVideo(item) && !tubeOf(item)) return null;
  const text = isPdf(item) ? String(item.pages || '') : item.duration ? clock(item.duration) : '';
  return (
    <span data-badge className="pointer-events-none absolute left-1.5 top-1.5 flex h-[18px] items-center gap-1 rounded-full bg-[rgb(12_12_13/.66)] px-1.5 text-[10.5px] font-semibold tabular-nums leading-none text-white">
      {isPdf(item) ? <FileText size={10} strokeWidth={2.2} /> : <Play size={9} fill="currentColor" />}{text}
    </span>
  );
}

/** Plays by itself, without sound. */
export function Film({ item, className = '', style }: { item: Item; className?: string; style?: React.CSSProperties }) {
  return <video data-film src={backend.url(item.id, 'file')} poster={backend.url(item.id, 'full')} muted loop autoPlay playsInline disablePictureInPicture className={className} style={style} />;
}

// ---------------------------------------------------------------- the pages of a PDF

/** Small pictures of pages, kept so the page selector opens at once the second time. */
const small = new Map<string, Promise<HTMLCanvasElement>>();
function smallPage(id: string, n: number) {
  const key = `${id}|${n}`;
  let p = small.get(key);
  if (!p) {
    p = drawPage(backend.url(id, 'file'), n, 260);
    p.catch(() => small.delete(key));
    small.set(key, p);
    if (small.size > 400) small.delete(small.keys().next().value!);
  }
  return p;
}
function Thumb({ id, n, now, pick }: { id: string; n: number; now: boolean; pick: () => void }) {
  const ref = useRef<HTMLButtonElement>(null), canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (now) ref.current?.scrollIntoView({ block: 'center' });
    let off = false;
    const o = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      o.disconnect();
      void smallPage(id, n).then((from) => {
        const c = canvas.current;
        if (off || !c) return;
        c.width = from.width; c.height = from.height;
        c.getContext('2d')!.drawImage(from, 0, 0);
      }).catch(() => {});
    }, { rootMargin: '200px' });
    o.observe(ref.current!);
    return () => { off = true; o.disconnect(); };
  }, [id, n]);
  return (
    <button ref={ref} data-page-thumb={n} aria-label={`Page ${n}`} aria-current={now || undefined} onClick={pick} className="rounded-lg p-1.5 text-center hover:bg-[var(--pill-on)]">
      <span className="grid h-[112px] place-items-center"><canvas ref={canvas} width={80} height={112} className="max-h-full max-w-full rounded-[3px] bg-white" style={{ boxShadow: now ? '0 0 0 2px var(--ring)' : '0 0 0 1px rgb(0 0 0 / .14)' }} /></span>
      <span className={`mt-1 block text-[11px] tabular-nums ${now ? 'font-semibold' : 'text-muted'}`}>{n}</span>
    </button>
  );
}
/** Every page, to choose one from. */
function PagePicker({ item, now, pick }: { item: Item; now: number; pick: (n: number) => void }) {
  return (
    <div data-pages className="w-[300px]">
      <div className="px-2 pb-1.5 pt-1 text-[12px] font-medium text-muted">Choose a page</div>
      <div className="grid grid-cols-3 gap-0.5">
        {Array.from({ length: item.pages ?? 1 }, (_, i) => i + 1).map((n) => <Thumb key={n} id={item.id} n={n} now={n === now} pick={() => { useStore.setState({ menu: null }); pick(n); }} />)}
      </div>
    </div>
  );
}
function choosePage(e: React.MouseEvent, item: Item, now: number, pick: (n: number) => void) {
  const r = e.currentTarget.getBoundingClientRect(), up = r.top > innerHeight / 2;
  useStore.setState({ menu: { x: r.left + r.width / 2 - 156, y: up ? r.top - 8 : r.bottom + 8, up, entries: [], panel: () => <PagePicker item={item} now={now} pick={pick} /> } });
}

/** Under the mouse: which page shows. Pressing the number shows them all. */
export function Paging({ item, wide }: { item: Item; wide: boolean }) {
  const turning = useStore((s) => s.turning[item.id]);
  const pages = item.pages ?? 1, now = turning ?? item.page ?? 1;
  if (pages < 2) return null;
  const go = (by: number) => void showPage(item.id, ((now - 1 + by + pages) % pages) + 1);
  const arrow = 'grid h-full w-[19px] place-items-center hover:text-white';
  return (
    <div data-paging {...own} className="pointer-events-auto absolute bottom-1.5 left-1/2 z-[1] flex h-[22px] -translate-x-1/2 items-center whitespace-nowrap rounded-full bg-[rgb(12_12_13/.78)] px-0.5 text-[11px] font-medium tabular-nums text-white/85">
      {wide && <button title="Previous page" onClick={() => go(-1)} className={arrow}><ChevronLeft size={14} /></button>}
      <button title="Choose a page" onClick={(e) => choosePage(e, item, now, (n) => void showPage(item.id, n))} className="h-full px-1 hover:text-white">{now}/{pages}</button>
      {wide && <button title="Next page" onClick={() => go(1)} className={arrow}><ChevronRight size={14} /></button>}
    </div>
  );
}

/** Over an image in Canvas or Infinity, which are drawings: the same as Grid's tiles can do. `where` is asked every frame. */
export function Hovering({ item, where }: { item: Item; where: () => (Rect & { r: number }) | null }) {
  const el = useRef<HTMLDivElement>(null);
  const asks = useRef(where);
  asks.current = where;
  const plays = useStore((s) => s.settings.gifs !== 'never');
  const [wide, setWide] = useState(0);
  useLayoutEffect(() => {
    let f = 0;
    const step = () => {
      const r = asks.current(), d = el.current;
      if (d) {
        d.style.visibility = r ? '' : 'hidden';
        if (r) {
          Object.assign(d.style, { transform: `translate(${r.x}px, ${r.y}px)`, width: `${r.w}px`, height: `${r.h}px`, borderRadius: `${r.r}px` });
          setWide(Math.min(r.w, r.h * 2));
        }
      }
      f = requestAnimationFrame(step);
    };
    step();
    return () => cancelAnimationFrame(f);
  }, []);
  return (
    <div ref={el} data-hovering={item.id} className="pointer-events-none absolute left-0 top-0 z-[1] overflow-hidden" style={{ visibility: 'hidden' }}>
      {isGif(item) && plays && <img src={backend.url(item.id, 'full')} alt="" draggable={false} className="size-full" />}
      {isVideo(item) && plays && <Film item={item} className="size-full object-fill" />}
      {isPdf(item) && wide >= 44 && <Paging item={item} wide={wide >= 76} />}
    </div>
  );
}

// ---------------------------------------------------------------- full screen

/** One page, sharp at whatever size it's shown. The one before stays until it's there. */
export function Sheet({ id, n, w, h, zoom }: { id: string; n: number; w: number; h: number; zoom: number }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let off = false;
    // never more than 24 million px, however far it's zoomed in
    const side = Math.max(w, h) * (devicePixelRatio || 1) * zoom, most = Math.sqrt((24e6 * Math.max(w, h)) / Math.max(1, Math.min(w, h)));
    drawPage(backend.url(id, 'file'), n, Math.round(Math.min(side, most))).then((c) => {
      if (off) return;
      c.className = 'absolute inset-0 size-full';
      box.current?.replaceChildren(c);
      box.current?.setAttribute('data-sheet', String(n));
    }).catch(() => {});
    return () => { off = true; };
  }, [id, n, Math.round(w), Math.round(h), zoom]);
  return <div ref={box} className="absolute inset-0" />;
}

/** About a file that isn't there any more, with what can be done. */
export function MissingNote({ item }: { item: Item }) {
  const board = useStore((s) => !!boardIdOf(s.view)), trashed = item.trashed;
  const button = `flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[12.5px] font-medium`;
  return (
    <div data-missing-note {...own} className="glass flex w-max max-w-[calc(100vw-24px)] cursor-default items-center gap-4 rounded-2xl py-2.5 pl-4 pr-2.5">
      <div className="flex min-w-0 gap-2.5">
        <TriangleAlert size={16} strokeWidth={2} className="mt-px shrink-0 text-[#ff8a1f]" />
        <div className="min-w-0 text-[12.5px] leading-[17px]"><b className="block font-semibold">File missing</b><span className="text-muted">It was moved or deleted. Silo kept this small copy.</span></div>
      </div>
      {!trashed && (
        <div className="flex shrink-0 gap-2">
          <button onClick={() => void findFile(item.id)} className={`${button} bg-accent text-white hover:brightness-110`}><FolderSearch size={14} />Find file…</button>
          <button onClick={() => dropMissing(item.id)} className={`${button} bg-[var(--pill-on)] hover:brightness-125`}><X size={14} />{board ? 'Remove from board' : 'Move to Trash'}</button>
        </div>
      )}
    </div>
  );
}

/** Turning a PDF's pages in full screen. */
export function PageBar({ item, n, go, x }: { item: Item; n: number; go: (n: number) => void; x: number }) {
  const pages = item.pages ?? 1, shown = n === item.page;
  const button = 'flex h-7 min-w-7 items-center justify-center gap-1.5 rounded-full hover:bg-[var(--pill-on)]';
  return (
    <div data-page-bar {...own} className="glass absolute bottom-4 z-[2] flex h-9 -translate-x-1/2 cursor-default items-center gap-0.5 whitespace-nowrap rounded-full px-1 text-[13px] font-medium" style={{ left: x }}>
      <button title="Previous page (←)" disabled={n <= 1} onClick={() => go(n - 1)} className={`${button} disabled:opacity-30`}><ChevronLeft size={17} /></button>
      <button title="Choose a page" onClick={(e) => choosePage(e, item, n, go)} className={`${button} px-2.5 tabular-nums`}><LayoutGrid size={14} strokeWidth={1.9} />{n} / {pages}</button>
      <button title="Next page (→)" disabled={n >= pages} onClick={() => go(n + 1)} className={`${button} disabled:opacity-30`}><ChevronRight size={17} /></button>
      <span className="mx-1 h-4 w-px bg-[var(--line)]" />
      <button title="The page that shows on your boards" disabled={shown} onClick={() => void showPage(item.id, n)} className={`${button} px-2.5 disabled:opacity-60`}><Pin size={14} strokeWidth={1.9} />{shown ? 'Shown on boards' : 'Show this page on boards'}</button>
    </div>
  );
}
