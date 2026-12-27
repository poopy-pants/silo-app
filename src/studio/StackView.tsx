/** A stack that's open: its pictures side by side over the whole window, or as an endless wall. Click one to see it large; like some, and see only those. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BringFront, Bricks, Expand, Heart, HeartOff, LayoutGrid, TakeOut, Unstack, X } from '../icons';
import { backend } from '../backend';
import { feel } from '../motion';
import { clock, isGif, isPdf, isVideo } from '../poster';
import { stage } from '../camera';
import { Edge } from '../components/Edge';
import { usePeek } from '../components/peek';
import { WallOf } from '../components/Wall';
import { actionFor, comboOf } from '../keys';
import { setFavorite, useStore } from '../store';
import { openPicture } from './Canvas';
import type { Item } from '../types';
import { stackPics } from './cards';
import type { El } from './model';
import { BAR_START } from '../components/PlaceSwitch';
import { offStack, patch, quiet, topOfStack, unstack, useStudio } from './state';

const GAP = 12, TOP = 76, SIDE = 32;
const round = 'grid size-8 place-items-center rounded-full text-(--s-soft) hover:bg-(--s-shade)/[0.08] hover:text-(--s-ink)';

/** Rows of pictures that fill the width, each as tall as the others in its row. A row that's not full isn't stretched, and lies in the middle. */
function rows(shapes: number[], wide: number, want: number) {
  const out: { x: number; y: number; w: number; h: number }[] = [];
  let y = 0;
  for (let i = 0; i < shapes.length; ) {
    let n = 0, sum = 0;
    while (i + n < shapes.length && (n === 0 || sum * want + GAP * (n - 1) < wide)) sum += 1 / shapes[i + n++];
    const full = sum * want + GAP * (n - 1) >= wide * 0.92, h = full ? (wide - GAP * (n - 1)) / sum : want;
    let x = full ? 0 : Math.max(0, (wide - sum * h - GAP * (n - 1)) / 2);
    for (let j = i; j < i + n; j++) { const w = h / shapes[j]; out.push({ x, y, w, h }); x += w + GAP; }
    y += h + GAP; i += n;
  }
  return { at: out, tall: Math.max(0, y - GAP) };
}

export function StackView() {
  const id = useStudio((s) => s.stack), els = useStudio((s) => s.doc.els), items = useStore((s) => s.items), e = id ? els[id] : undefined;
  const box = useRef<HTMLDivElement>(null), [size, setSize] = useState({ w: 0, h: 0 }), [leaving, setLeaving] = useState(false);
  const [name, setName] = useState('');
  const onlyLiked = useStudio((s) => s.onlyLiked), zen = useStore((s) => s.zen), out = usePeek(zen, 'top'), wall = !!e?.wall;
  const all = useMemo(() => (e?.kind === 'stack' ? stackPics(e, els, items) : []), [e, els, items]);
  const pics = useMemo(() => (onlyLiked ? all.filter((p) => p.item.favorite) : all), [all, onlyLiked]);
  const onWall = useMemo(() => [...new Map(pics.map((p) => [p.item.id, p.item])).values()], [pics]); // each once, however often it's in here
  const loved = useMemo(() => all.filter((p) => p.item.favorite).length, [all]);
  const mouse = useRef<string | null>(null); // the picture under it, in the grid
  const open = !!e && e.kind === 'stack';
  useLayoutEffect(() => {
    const el = box.current;
    setLeaving(false);
    if (!el) return;
    const see = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    see();
    const ro = new ResizeObserver(see);
    ro.observe(el);
    return () => ro.disconnect();
  }, [id, open, wall]);
  useEffect(() => setName(e?.text ?? ''), [id, e?.text]);
  useEffect(() => useStudio.setState({ onlyLiked: false }), [id]);
  // as big as they can be with all of them in the window; when that would make them too small, it scrolls
  const l = useMemo(() => {
    const shapes = pics.map(({ item }) => Math.max(0.25, Math.min(4, (item.h || 1) / (item.w || 1)))), wide = Math.max(200, size.w - SIDE * 2), room = size.h - TOP - SIDE;
    for (let want = Math.min(460, room); want > 170; want -= 10) { const r = rows(shapes, wide, want); if (r.tall <= room) return r; }
    return rows(shapes, wide, 200);
  }, [pics, size]);
  const ready = size.w > 0;

  /** The pictures fly out of the stack, and back into it. */
  const fly = (back: boolean) => {
    const from = id ? document.querySelector(`[data-el="${id}"]`)?.getBoundingClientRect() : null;
    if (!from || feel.calm) return 0;
    const cx = from.x + from.width / 2, cy = from.y + from.height / 2;
    box.current?.querySelectorAll<HTMLElement>('[data-stack-tile]').forEach((t, i) => {
      const r = t.getBoundingClientRect(), s = Math.min(from.width / r.width, from.height / r.height) * 0.88, tilt = [-1, 4, -5, 7, -8][i % 5];
      const there = { transform: `translate(${cx - r.x - r.width / 2}px, ${cy - r.y - r.height / 2}px) scale(${s}) rotate(${tilt}deg)`, opacity: i < 5 ? 1 : 0 }, here = { transform: 'none', opacity: 1 };
      t.animate(back ? [here, there] : [there, here], { duration: back ? 240 : 420, delay: back ? 0 : Math.min(i * 14, 170), easing: back ? 'cubic-bezier(0.5, 0, 0.8, 0.4)' : 'cubic-bezier(0.22, 0.8, 0.2, 1)', fill: back ? 'both' : 'backwards' });
    });
    return back ? 230 : 0;
  };
  useLayoutEffect(() => { if (open && ready) fly(false); }, [id, open, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  const close = () => {
    if (leaving) return;
    setLeaving(true);
    setTimeout(() => useStudio.setState((s) => (s.stack === id ? { stack: null } : {})), fly(true));
  };
  useEffect(() => {
    if (!open) return;
    const key = (ev: KeyboardEvent) => {
      const silo = useStore.getState();
      if (useStudio.getState().viewing || silo.preview || silo.menu || silo.confirm || silo.configuring || silo.managing || (ev.target as HTMLElement | null)?.closest?.('input, textarea')) return;
      if (ev.key === 'Escape' || ev.key === ' ') { ev.preventDefault(); ev.stopImmediatePropagation(); close(); return; }
      if ((ev.key === '1' || ev.key === '2') && !ev.metaKey && !ev.ctrlKey && !ev.altKey) { ev.preventDefault(); ev.stopImmediatePropagation(); if (id && !ev.repeat && wall !== (ev.key === '2')) quiet(id, { wall: ev.key === '2' || undefined }); return; }
      if (ev.key.toLowerCase() === 'l' && !ev.metaKey && !ev.ctrlKey && !ev.altKey) {
        ev.preventDefault(); ev.stopImmediatePropagation();
        if (ev.repeat) return;
        if (wall) document.querySelector<HTMLButtonElement>('[data-stack-view] [data-heart]')?.click();
        else if (mouse.current && silo.items[mouse.current]) setFavorite([mouse.current], !silo.items[mouse.current].favorite);
        return;
      }
      const by = wall ? { zoomIn: 1.25, zoomOut: 0.8, zoomNormal: 0 }[actionFor(comboOf(ev))?.id ?? ''] : undefined;
      if (by !== undefined) { ev.preventDefault(); ev.stopImmediatePropagation(); if (by) stage.cam?.zoomBy(innerWidth / 2, innerHeight / 2, by); else stage.reset(); }
    };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  });
  if (!open || !e) return null;
  /** On a right-click: what's done to a picture's place in the stack is only in here, so on the picture itself it's just opening and liking. */
  const menu = (x: number, y: number, el: El, item: Item) => useStore.setState({ menu: { x, y, entries: [
    { label: 'Open full screen', icon: Expand, run: () => openPicture(item.id) },
    { label: item.favorite ? 'Unlike' : 'Like', icon: item.favorite ? HeartOff : Heart, run: () => setFavorite([item.id], !item.favorite) },
    { sep: true },
    { label: 'Put on top of the stack', icon: BringFront, disabled: all[0]?.el.id === el.id, run: () => topOfStack(el.id) },
    { label: 'Take out of the stack', icon: TakeOut, run: () => offStack(el.id) },
  ] } });
  const rename = () => { if (name.trim() !== (e.text ?? '')) patch([e.id], { text: name.trim() || undefined }); };
  return (
    <div data-stack-view role="dialog" aria-label={e.text || 'Stack'} className={`fixed inset-0 z-[43] bg-(--s-paper) text-(--s-ink) ${leaving ? 'pointer-events-none opacity-0 transition-opacity duration-200' : 'fade'}`}>
      {wall ? <WallOf key={`${id}${onlyLiked}`} items={onWall} name={`stack:${id}`} hearts open={openPicture} menu={(x, y, hit) => { const p = hit && pics.find((q) => q.item.id === hit.id); if (p) menu(x, y, p.el, p.item); }} /> : (
      <div ref={box} data-scroll className="scroll absolute inset-0 overflow-y-auto" onClick={(ev) => { if (!(ev.target as HTMLElement).closest('[data-stack-tile]')) close(); }}>
        {/* in the middle of the window while there's room round them */}
        <div className="relative" style={{ margin: `${Math.max(TOP, (size.h - l.tall) / 2)}px ${SIDE}px ${SIDE}px`, height: l.tall }}>
          {ready ? pics.map(({ el, item }, i) => {
            const r = l.at[i], b = 'grid size-7 place-items-center rounded-full bg-black/60 text-white hover:bg-black/80';
            return (
              <div key={el.id} data-stack-tile={el.id} onContextMenu={(ev) => { ev.preventDefault(); menu(ev.clientX, ev.clientY, el, item); }} onPointerEnter={() => { mouse.current = item.id; }} onPointerLeave={() => { if (mouse.current === item.id) mouse.current = null; }} className="group absolute" style={{ left: r.x, top: r.y, width: r.w, height: r.h, zIndex: pics.length - i, transition: 'left 240ms ease, top 240ms ease, width 240ms ease, height 240ms ease' }}>
                <button aria-label={el.caption || item.name} onClick={() => openPicture(item.id)} className="block h-full w-full overflow-hidden rounded-(--s-corner) bg-(--s-hole) shadow-(--s-drop) outline-none!">
                  <img draggable={false} src={backend.url(item.id, isGif(item) ? 'full' : 'thumb')} alt={item.name} className="h-full w-full object-cover" />
                </button>
                {isVideo(item) || item.embed ? <span className="pointer-events-none absolute left-1/2 top-1/2 grid size-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-black/50 text-white"><svg viewBox="0 0 24 24" width="45%" height="45%" aria-hidden><path d="M8 5.5v13l11-6.5z" fill="currentColor" /></svg></span> : null}
                {item.duration || isPdf(item) ? <span className="pointer-events-none absolute bottom-2 right-2 rounded-full bg-black/55 px-1.5 py-0.5 text-label tabular-nums text-white">{item.duration ? clock(item.duration) : 'PDF'}</span> : null}
                {el.caption ? <span className="pointer-events-none absolute bottom-2 left-2 max-w-[calc(100%-16px)] truncate rounded-full bg-black/55 px-2 py-0.5 text-small text-white">{el.caption}</span> : null}
                <button data-tile-heart aria-pressed={item.favorite} title={item.favorite ? 'Liked (L)' : 'Like (L)'} aria-label={item.favorite ? 'Unlike' : 'Like'} className={`${b} absolute right-2 top-2 transition-opacity ${item.favorite ? '' : 'opacity-0 focus-visible:opacity-100 group-hover:opacity-100'}`} onClick={() => setFavorite([item.id], !item.favorite)}><Heart size={15} fill={item.favorite ? 'currentColor' : 'none'} /></button>
              </div>
            );
          }) : null}
        </div>
      </div>
      )}
      {onlyLiked && !pics.length ? (
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center"><div>
          <Heart size={28} className="mx-auto mb-3 text-(--s-muted)" />
          <p className="text-head font-medium">Nothing liked yet</p>
          <p className="mb-4 mt-1 text-body text-(--s-muted)">Click the heart on a picture to like it.</p>
          <button onClick={() => useStudio.setState({ onlyLiked: false })} className="pointer-events-auto h-8 rounded-full bg-(--s-on) px-4 text-body font-medium text-(--s-on-ink)">Show them all</button>
        </div></div>
      ) : null}
      {/* clear of the window's own buttons, and level with them */}
      <Edge at="top" hides={zen} out={out} z={10}>
      <div className="pointer-events-none absolute inset-x-0 top-0 flex h-12 items-center gap-3 bg-(--s-paper)/90 pr-4" style={{ paddingLeft: Math.max(32, BAR_START) }}>
        <input value={name} onChange={(ev) => setName(ev.target.value)} onBlur={rename} onKeyDown={(ev) => { ev.stopPropagation(); if (ev.key === 'Enter' || ev.key === 'Escape') ev.currentTarget.blur(); }} placeholder="Name this stack" aria-label="Name" size={Math.max(16, name.length + 1)}
          className="pointer-events-auto max-w-[50vw] rounded-item bg-transparent py-1 text-head font-medium outline-none placeholder:text-(--s-muted) focus:bg-(--s-shade)/[0.06] focus:px-2" />
        <span className="text-body text-(--s-muted)">{onlyLiked ? `${pics.length} of ${all.length} liked` : `${pics.length} ${pics.length === 1 ? 'picture' : 'pictures'}`}</span>
        <span className="flex-1" />
        <button data-only-liked aria-pressed={onlyLiked} title={onlyLiked ? 'Show them all' : 'Show only the ones that are liked'} onClick={(ev) => { ev.currentTarget.blur(); useStudio.setState({ onlyLiked: !onlyLiked }); }}
          className={`pointer-events-auto flex h-8 items-center gap-1.5 rounded-full px-3 text-body tabular-nums ${onlyLiked ? 'bg-(--s-on) text-(--s-on-ink)' : 'text-(--s-soft) hover:bg-(--s-shade)/[0.08] hover:text-(--s-ink)'}`}><Heart size={16} fill={onlyLiked || loved ? 'currentColor' : 'none'} />Liked{loved ? ` ${loved}` : ''}</button>
        {/* the same two ways to look as in the library: the one that's on is bright */}
        <span data-stack-look className="pointer-events-auto flex">
          {([[false, 'Grid', LayoutGrid], [true, 'Wall', Bricks]] as const).map(([on, title, Icon]) => <button key={title} title={`${title} (${on ? 2 : 1})`} aria-label={title} aria-pressed={wall === on} onClick={(ev) => { ev.currentTarget.blur(); quiet(e.id, { wall: on || undefined }); }} className={`grid h-8 w-8 place-items-center rounded-full transition-opacity ${wall === on ? '' : 'opacity-45 hover:opacity-100'}`}><Icon size={16} strokeWidth={1.9} /></button>)}
        </span>
        <span className="h-5 w-px bg-(--s-shade)/[0.12]" />
        <button title="Put them all side by side on the canvas again" onClick={() => unstack([e.id])} className="pointer-events-auto flex h-8 items-center gap-1.5 rounded-full px-3 text-body text-(--s-soft) hover:bg-(--s-shade)/[0.08] hover:text-(--s-ink)"><Unstack size={16} />Unstack</button>
        <button title="Close (Esc)" aria-label="Close" onClick={close} className={`pointer-events-auto ${round}`}><X size={16} /></button>
      </div>
      </Edge>
    </div>
  );
}
