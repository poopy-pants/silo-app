/** The library, at the side: Silo's own pictures to drag onto the canvas. Nothing is copied; the canvas only points at them. */
import { Search, X } from '../icons';
import { useMemo, useState } from 'react';
import { backend } from '../backend';
import { useStore } from '../store';
import type { Item } from '../types';
import { useLinger } from '../components/bits';
import { placeImage } from './Canvas';
import { commit, showStudio, toggleDrawer, useStudio } from './state';

/** Pictures from the computer: into the library first, then onto the middle of the canvas, side by side. */
export async function importPictures() {
  let got: Item[] = [];
  try { got = await backend.pickImages(); } catch { useStore.setState({ toast: "Those pictures couldn't be added." }); }
  if (!got.length) return;
  useStore.setState((s) => ({ items: { ...s.items, ...Object.fromEntries(got.map((i) => [i.id, i])) } }));
  const b = document.querySelector('[data-studio-stage]')!.getBoundingClientRect(), c = useStudio.getState().cam;
  let doc = useStudio.getState().doc, x = (b.width / 2 - c.x) / c.k;
  const y = (b.height / 2 - c.y) / c.k, made: string[] = [];
  for (const item of got) { const r = placeImage(item, { x, y }, doc, true); doc = r.next; made.push(r.id); }
  commit(doc, { selection: made });
}

export function Drawer() {
  const open = useStudio((s) => s.drawer); // over a document docked at the side, too: you pull a picture, then carry on writing
  const items = useStore((s) => s.items);
  const boards = useStore((s) => s.boards);
  const members = useStore((s) => s.members);
  const [q, setQ] = useState('');
  const [board, setBoard] = useState('');
  const list = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const on = board ? new Set(members[board] ?? []) : null;
    return Object.values(items)
      .filter((i) => !i.trashed && (!on || on.has(i.id)))
      .filter((i) => words.every((w) => i.name.toLowerCase().includes(w) || i.tags.some((t) => t.toLowerCase().includes(w)) || `${i.notes ?? ''} ${i.words ?? ''}`.toLowerCase().includes(w)))
      .sort((a, b) => b.addedAt - a.addedAt)
      .slice(0, 400);
  }, [items, q, board, members]);
  const [there, leaving] = useLinger(open);
  if (!there) return null;
  const cols: typeof list[] = [[], [], []], hs = [0, 0, 0];
  for (const i of list) { const c = hs.indexOf(Math.min(...hs)); cols[c].push(i); hs[c] += (i.h || 1) / (i.w || 1); }
  /** Press a picture and drag it out onto the canvas, or just click to add it in the middle. */
  const pickUp = (e: React.PointerEvent, id: string) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const sx = e.clientX, sy = e.clientY, src = (e.currentTarget as HTMLImageElement).src;
    let ghost: HTMLImageElement | null = null;
    const move = (m: PointerEvent) => {
      if (!ghost && Math.hypot(m.clientX - sx, m.clientY - sy) < 5) return;
      if (!ghost) {
        ghost = document.createElement('img');
        ghost.src = src;
        Object.assign(ghost.style, { position: 'fixed', width: '120px', pointerEvents: 'none', zIndex: '99', borderRadius: '4px', boxShadow: '0 10px 30px rgb(0 0 0 / .3)', opacity: '0.9', transform: 'translate(-50%, -50%) rotate(-2deg)' });
        document.body.appendChild(ghost);
      }
      ghost.style.left = `${m.clientX}px`; ghost.style.top = `${m.clientY}px`;
    };
    const up = (u: PointerEvent) => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up);
      if (!ghost) return putMiddle(id);
      ghost.remove();
      const stage = document.querySelector('[data-studio-stage]')!.getBoundingClientRect(), aside = (e.target as HTMLElement).closest('aside')?.getBoundingClientRect();
      if (aside && u.clientX >= aside.left) return; // let go back on the library: nothing
      if (u.clientX < stage.left || u.clientY < stage.top) return;
      const c = useStudio.getState().cam;
      const { next, id: made } = placeImage(items[id], { x: (u.clientX - stage.left - c.x) / c.k, y: (u.clientY - stage.top - c.y) / c.k });
      commit(next, { selection: [made] });
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  };
  const putMiddle = (id: string) => {
    const b = document.querySelector('[data-studio-stage]')!.getBoundingClientRect(), c = useStudio.getState().cam;
    const { next, id: made } = placeImage(items[id], { x: (b.width / 2 - 170 - c.x) / c.k, y: (b.height / 2 - c.y) / c.k }, undefined, true);
    commit(next, { selection: [made] });
  };
  return (
    <aside data-drawer className={`${leaving ? 'slide-out' : 'slide'} absolute bottom-3 right-3 top-[60px] z-[32] flex w-[388px] flex-col overflow-hidden rounded-panel bg-(--s-panel) shadow-(--s-float)`} onPointerDown={(e) => e.stopPropagation()}>
      <div className="flex items-center gap-2 px-4 pb-3 pt-4">
        <h2 className="flex-1 text-big font-semibold tracking-[-0.01em] text-(--s-ink)">Library</h2>
        <button title="Open the whole library, with its boards, tags and views (⌘2)" onClick={() => showStudio(false)} className="h-7 rounded-full border border-(--s-shade)/20 px-3 text-small font-medium text-(--s-soft) hover:border-(--s-shade)/40 hover:text-(--s-ink)">Open full library</button>
        <button title="Close (I)" onClick={() => toggleDrawer(false)} className="grid size-7 place-items-center rounded-full text-(--s-muted) hover:bg-(--s-shade)/[0.08]"><X size={16} /></button>
      </div>
      <div className="flex gap-2 px-4 pb-3">
        <label className="flex h-8 flex-1 items-center gap-1.5 rounded-full bg-(--s-shade)/[0.06] px-2 text-body">
          <Search size={14} className="text-(--s-muted)" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search names and tags" className="min-w-0 flex-1 bg-transparent text-(--s-ink) outline-none placeholder:text-(--s-muted)" onKeyDown={(e) => e.stopPropagation()} />
        </label>
        <select value={board} onChange={(e) => setBoard(e.target.value)} className="h-8 max-w-28 rounded-full bg-(--s-shade)/[0.06] px-1.5 text-small text-(--s-ink) outline-none">
          <option value="">Everything</option>
          {boards.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      </div>
      <div data-scroll className="flex flex-1 gap-2 overflow-y-auto px-4 pb-4">
        {list.length ? cols.map((c, n) => (
          <div key={n} className="flex flex-1 flex-col gap-2">
            {c.map((i) => (
              <img
                key={i.id} src={backend.url(i.id, 'thumb')} alt={i.name} title={`${i.name}\nDrag onto the canvas, or click to add it`}
                draggable={false} onPointerDown={(e) => pickUp(e, i.id)}
                className="w-full cursor-grab rounded-tile bg-(--s-shade)/5 object-cover transition-opacity hover:opacity-85"
                style={{ aspectRatio: `${i.w || 1} / ${i.h || 1}` }}
              />
            ))}
          </div>
        )) : <p className="mt-10 w-full text-center text-body text-(--s-muted)">{q || board ? 'Nothing matches' : 'Your library is empty. Drop pictures onto the canvas to add them.'}</p>}
      </div>
    </aside>
  );
}
