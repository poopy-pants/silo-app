import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Archive, ChevronRight, ChevronUp, CornerLeftUp, Eye, EyeOff, Folder, FolderSymlink, GalleryVerticalEnd, Heart, Image, Inbox, LayoutGrid, List, Palette, PencilLine, Plus, Search, Sparkles, Tag, Trash2, Unlink, X } from '../icons';
import { useShallow } from 'zustand/react/shallow';
import { PANEL, RAIL, SIDEBAR_EDGE, SIDEBAR_LINGER } from '../rules';
import { archive, askRemoveBoard, family, foldBoard, inView, linkFolder, moveBoard, listBoards, newBoard, openPanel, removeSmart, renameBoard, renameSmart, saveSmart, searching, setView, tagBoard, tagCounts, toggleTag, askUnlink, useStore, type MenuEntry, type Panel } from '../store';
import { backend, native } from '../backend';
import { isMac, useLinger } from './bits';
import type { Board } from '../types';
import { caps, comboFor } from '../keys';
import { openAddMenu, openTrashMenu } from './menus';
import { Frost } from './PlaceSwitch';
import { BoardMark, fuzzy, useBoardTags } from './tags';
import { COLOUR, colourCounts, SWATCH } from '../colours';

type Where = 'inside' | 'before' | 'after';
/** Where a held board would land: by another one, or (null) at the top level. */
type Spot = { id: string; where: Where } | { id: null };
/** A board was let go just now, so the click that comes with that doesn't open anything. */
let letGo = false;

function Row({ id, icon: Icon, pic, label, count, hint, depth = 0, drop, folded, mark, faint, off, onGrab, onMenu }: {
  id: string; icon: ComponentType<{ size?: number; strokeWidth?: number; className?: string }>; /** a picture in place of the icon */ pic?: string; label: string; count: number;
  hint?: boolean; depth?: number; drop?: string;
  /** for a board with boards inside: whether they're out of sight */
  folded?: boolean; onMenu?: (e: React.MouseEvent) => void;
  /** a board held over it would go inside it, or above or below */
  mark?: Where; faint?: boolean; onGrab?: (e: React.PointerEvent) => void;
  /** for a linked folder: a click on the one that's chosen lets go of it again; and the button that stops linking it */
  off?: { free: true; unlink?: () => void };
}) {
  const on = useStore((s) => s.view === id);
  const renaming = useStore((s) => s.renaming === id);
  const [kind, rid] = id.split(':');
  const keys = hint ? caps(comboFor(`go:${id}`)) : [];
  const indent = 10 + Math.min(depth, 6) * 16;
  const rename = (v: string) => {
    useStore.setState({ renaming: null });
    if (kind === 'board') renameBoard(rid, v);
    if (kind === 'smart') renameSmart(rid, v);
  };
  return (
    <div
      role="button"
      aria-current={on || undefined}
      data-drop={drop}
      data-as="row"
      data-folded={folded ? rid : undefined}
      data-spread={folded === false || undefined}
      onPointerDown={(e) => !renaming && onGrab?.(e)}
      onClick={() => { if (!letGo) setView(on && off ? 'all' : id); }}
      title={on && off ? 'Click again to show all images' : undefined}
      onDoubleClick={() => (kind === 'board' || kind === 'smart') && useStore.setState({ renaming: id })}
      onContextMenu={(e) => { e.preventDefault(); onMenu?.(e); }}
      className={`relative mx-2.5 flex h-[33px] items-center rounded-full border pr-2 data-[over=true]:!border-accent data-[over=true]:bg-[var(--row)] ${mark === 'inside' ? '!border-accent bg-[var(--row)]' : ''} ${faint ? 'opacity-40' : ''} ${on ? 'border-transparent bg-(--s-on) font-medium text-(--s-on-ink)' : 'border-transparent hover:bg-[var(--row)]'}`}
      style={{ paddingLeft: indent }}
    >
      {(mark === 'before' || mark === 'after') && <span className={`pointer-events-none absolute right-1 h-0.5 rounded-full bg-accent ${mark === 'before' ? '-top-0.5' : '-bottom-0.5'}`} style={{ left: indent }} />}
      {pic ? <img src={backend.url(pic, 'thumb')} alt="" draggable={false} loading="lazy" className="-ml-0.5 mr-2.5 size-[21px] shrink-0 rounded-[5px] object-cover" />
        : <Icon size={17} strokeWidth={1.6} className={`mr-[11px] shrink-0 ${on ? 'text-[var(--here)]' : 'opacity-90'}`} />}
      {renaming ? (
        <input autoFocus defaultValue={label} onFocus={(e) => e.target.select()} onClick={(e) => e.stopPropagation()} onBlur={(e) => rename(e.target.value)}
          onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = label; e.currentTarget.blur(); } }}
          className="min-w-0 flex-1 rounded-[4px] bg-[var(--field)] px-1 outline-none ring-1 ring-ring" />
      ) : <span className="min-w-0 flex-1 truncate">{label}</span>}
      {folded !== undefined && !renaming && (
        <button title={folded ? 'Expand' : 'Collapse'} aria-label={`${folded ? 'Expand' : 'Collapse'} ${label}`} aria-expanded={!folded} data-fold={rid} onClick={(e) => { e.stopPropagation(); foldBoard(rid); }} onDoubleClick={(e) => e.stopPropagation()}
          className="grid h-full w-7 shrink-0 place-items-center text-[var(--faint)] hover:text-fg">
          <ChevronRight size={14} strokeWidth={2.2} className={`transition-transform duration-150 ${folded ? '' : 'rotate-90'}`} />
        </button>
      )}
      {off?.unlink && (
        <button title="Stop linking this folder. Its files stay where they are." aria-label={`Stop linking ${label}`} onClick={(e) => { e.stopPropagation(); off.unlink!(); }}
          className={`grid size-6 shrink-0 place-items-center rounded-full hover:bg-(--s-shade)/[0.12] ${on ? 'text-(--s-on-ink)' : 'text-(--s-muted) hover:text-(--s-ink)'}`}><Unlink size={14} strokeWidth={1.8} /></button>
      )}
      {hint && keys.length > 0 ? (
        <span className="flex gap-0.5 text-small font-medium text-[var(--faint)]">
          {keys.map((k) => <kbd key={k} className="grid h-4 min-w-4 place-items-center rounded-[4px] border border-[var(--line)] px-0.5 font-sans">{k}</kbd>)}
        </span>
      ) : <span className={`grid h-[17px] min-w-[22px] place-items-center rounded-full px-[7px] text-small font-medium ${on ? 'text-(--s-on-ink)' : 'text-(--s-muted)'}`}>{count}</span>}
    </div>
  );
}

/** A group of tags: past the first few, the last row fades out, with a button to show them all (remembered), and back. */
function Clamp({ id, data, keep, children }: { id: string; data?: string; keep: number; children: ReactNode[] }) {
  const all = useStore((s) => s.closed.includes(`more:${id}`));
  const many = children.length > keep, cut = many && !all;
  const fade = 'linear-gradient(to bottom, #000 calc(100% - 26px), transparent)';
  return (
    <div data-clamp={id}>
      <div {...(data ? { [`data-${data}`]: true } : {})} className="flex flex-wrap gap-1.5 px-5" style={cut ? { maskImage: fade, WebkitMaskImage: fade } : undefined}>
        {cut ? children.slice(0, keep) : children}
      </div>
      {many && (
        <button data-more={id} aria-expanded={all} onClick={() => foldBoard(`more:${id}`)} className="ml-5 mt-1.5 flex items-center gap-1 text-label font-medium text-muted hover:text-fg">
          {all ? 'Show less' : `Show all ${children.length}`}
          <ChevronRight size={10} strokeWidth={2.6} className={`transition-transform ${all ? '-rotate-90' : 'rotate-90'}`} />
        </button>
      )}
    </div>
  );
}

/** How the three pictures on a board's cover lie. */
const LIE = [-1, -6, 8];
const imgs = (n: number) => `${n} ${n === 1 ? 'image' : 'images'}`;

/** A board as a small stack of what's on it, with its name under it. */
function BoardCard({ b, inside, folded, mark, faint, onGrab, onMenu }: { b: Board; inside: number; folded?: boolean; mark?: Where; faint?: boolean; onGrab: (e: React.PointerEvent) => void; onMenu: (e: React.MouseEvent) => void }) {
  const id = `board:${b.id}`, on = useStore((s) => s.view === id), renaming = useStore((s) => s.renaming === id);
  const items = useStore((s) => s.items), members = useStore((s) => s.members), ref = useRef<HTMLDivElement>(null);
  const [cover, n] = useMemo(() => { const all = inView(useStore.getState(), id); return [all.slice(0, 3), all.length]; }, [items, members, id]);
  useEffect(() => { if (renaming || on) ref.current?.scrollIntoView({ block: 'nearest' }); }, [renaming, on]);
  const rename = (v: string) => { useStore.setState({ renaming: null }); renameBoard(b.id, v); };
  return (
    <div ref={ref} role="button" tabIndex={0} aria-current={on || undefined} aria-label={b.name} data-drop={id} data-folded={folded ? b.id : undefined} data-spread={folded === false || undefined}
      onPointerDown={(e) => !renaming && onGrab(e)} onClick={() => { if (!letGo) setView(id); }} onDoubleClick={() => useStore.setState({ renaming: id })}
      onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) setView(id); }}
      onContextMenu={(e) => { e.preventDefault(); onMenu(e); }}
      className={`relative flex min-w-0 flex-col items-center rounded-item border px-2 pb-2 pt-3 text-center data-[over=true]:!border-accent data-[over=true]:bg-[var(--row)] ${mark === 'inside' ? '!border-accent bg-[var(--row)]' : ''} ${faint ? 'opacity-40' : ''} ${on ? 'border-transparent bg-(--s-on) text-(--s-on-ink)' : 'border-transparent hover:bg-[var(--row)]'}`}>
      {(mark === 'before' || mark === 'after') && <span className={`pointer-events-none absolute inset-y-1.5 w-0.5 rounded-full bg-accent ${mark === 'before' ? '-left-[5px]' : '-right-[5px]'}`} />}
      <span aria-hidden className="pointer-events-none relative block h-[72px] w-[76px]">
        {cover.length ? cover.map((i, k) => (
          <img key={i.id} src={backend.url(i.id, 'thumb')} alt="" draggable={false} loading="lazy" className="absolute left-1.5 top-1 h-16 w-16 rounded-[7px] bg-(--s-hole) object-cover shadow-[0_1px_5px_rgb(0_0_0/0.3)]" style={{ zIndex: 3 - k, transform: `rotate(${LIE[k]}deg)` }} />
        )) : <span className="absolute left-1.5 top-1 grid h-16 w-16 place-items-center rounded-[7px] border border-dashed border-(--s-muted)/60 text-(--s-muted)"><GalleryVerticalEnd size={20} strokeWidth={1.6} /></span>}
      </span>
      {renaming ? (
        <input autoFocus defaultValue={b.name} onFocus={(e) => e.target.select()} onClick={(e) => e.stopPropagation()} onBlur={(e) => rename(e.target.value)}
          onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = b.name; e.currentTarget.blur(); } }}
          className="mt-1.5 w-full rounded-[4px] bg-[var(--field)] px-1 text-center text-body outline-none ring-1 ring-ring" />
      ) : <span className="mt-1.5 w-full truncate text-body font-medium" title={b.name.length > 15 ? b.name : undefined}>{b.name}</span>}
      <span className={`flex h-4 items-center text-label ${on ? 'text-(--s-on-ink)/80' : 'text-(--s-muted)'}`}>
        {folded === undefined ? imgs(n) : (
          <button data-fold={b.id} aria-expanded={!folded} title={`${imgs(n)}. ${folded ? 'Show' : 'Hide'} the ${inside === 1 ? 'board' : `${inside} boards`} inside`} onClick={(e) => { e.stopPropagation(); foldBoard(b.id); }} onDoubleClick={(e) => e.stopPropagation()} className="flex items-center gap-0.5 rounded-full px-1.5 hover:text-fg">
            {n} + {inside} inside<ChevronRight size={11} strokeWidth={2.4} className={`transition-transform duration-150 ${folded ? '' : 'rotate-90'}`} />
          </button>
        )}
      </span>
    </div>
  );
}

/** One of the rail's round buttons: a place to go, or a panel to open. */
function RailButton({ title, icon: Icon, on, open, drop, spring, keys, onClick, onMenu }: { title: string; icon: ComponentType<{ size?: number; strokeWidth?: number; className?: string }>; on?: boolean; open?: boolean; drop?: string; spring?: boolean; keys?: string[]; onClick: (e: React.MouseEvent<HTMLButtonElement>) => void; onMenu?: (e: React.MouseEvent) => void }) {
  return (
    <button title={title} aria-label={title} aria-current={on || undefined} aria-expanded={open} data-drop={drop} data-spring={spring ? 'boards' : undefined} onClick={onClick} onContextMenu={(e) => { if (!onMenu) return; e.preventDefault(); onMenu(e); }}
      className={`relative grid size-11 shrink-0 place-items-center rounded-full transition-colors data-[over=true]:ring-2 data-[over=true]:ring-accent ${on ? 'bg-(--s-on) text-(--s-on-ink)' : open ? 'bg-(--s-shade)/[0.1] text-(--s-ink)' : 'text-(--s-soft) hover:bg-(--s-shade)/[0.08] hover:text-(--s-ink)'}`}>
      <Icon size={20} strokeWidth={1.6} />
      {keys?.length ? <span className="absolute left-full ml-3.5 flex gap-0.5 rounded-[6px] bg-(--s-panel) p-1 text-small font-medium text-(--s-soft) shadow-(--s-float)">{keys.map((k) => <kbd key={k} className="font-sans">{k}</kbd>)}</span> : null}
    </button>
  );
}

/** With autohide on, whether the sidebar is out: from when the mouse is at the window's left edge until it's clear of the sidebar. */
function usePeek() {
  const auto = useStore((s) => s.autohide && !s.sidebar);
  const [peek, setPeek] = useState(false);
  useEffect(() => {
    if (!auto) { setPeek(false); return; }
    let timer = 0;
    const stay = () => { clearTimeout(timer); timer = 0; };
    const hide = (ms: number) => {
      if (timer) return;
      timer = window.setTimeout(() => {
        timer = 0;
        const s = useStore.getState();
        // not while something that came out of it is still open
        if (s.menu || s.renaming || s.confirm || s.managing || s.configuring) hide(ms);
        else setPeek(false);
      }, ms);
    };
    const edge = () => { const s = useStore.getState(); if (s.preview || s.confirm || s.managing || s.configuring || s.tour !== null) return; stay(); setPeek(true); };
    const move = (e: PointerEvent) => {
      if (e.clientX <= SIDEBAR_EDGE) edge();
      else if (e.clientX <= RAIL + (useStore.getState().panel ? PANEL : 0)) stay();
      else hide(SIDEBAR_LINGER);
    };
    // out of the window, perhaps too quickly to have been seen at the edge
    const out = (e: MouseEvent) => { if (e.relatedTarget) return; if (e.clientX <= 20) edge(); hide(SIDEBAR_LINGER * 4); };
    addEventListener('pointermove', move);
    document.addEventListener('mouseout', out);
    return () => { stay(); removeEventListener('pointermove', move); document.removeEventListener('mouseout', out); };
  }, [auto]);
  return auto && peek;
}

export function Sidebar({ hints }: { hints: boolean }) {
  const s = useStore(useShallow((s) => ({ open: s.sidebar, panel: s.panel, list: s.boardList, view: s.view, renaming: s.renaming, auto: s.autohide, boards: s.boards, folders: s.folders, smart: s.smart, items: s.items, members: s.members, prints: s.prints, closed: s.closed, tags: s.tags, without: s.without, anyTag: s.anyTag, info: s.info, hidden: s.settings.hidden, archived: s.settings.archived, filtering: searching(s) })));
  const peek = usePeek(), open = s.open || peek;
  const counts = useMemo(() => {
    const st = useStore.getState();
    return (v: string) => inView(st, v).length;
  }, [s.items, s.members, s.smart, s.folders, s.boards, s.prints]);
  const tags = useMemo(() => [...tagCounts(s.items).keys()].sort(), [s.items]);
  const boardTags = useBoardTags();
  const colours = useMemo(() => colourCounts(s.items), [s.items]);
  // the box above the tags: what's typed only has to be in a tag in the same order, not side by side
  const [find, setFind] = useState('');
  const q = find.trim().toLowerCase();
  const mine = tags.filter((t) => !boardTags.has(t) && fuzzy(q, t)), theirs = tags.filter((t) => boardTags.has(t) && fuzzy(q, t));
  const hues = colours.filter(([c]) => fuzzy(q, c));
  /** The heading of a group of tags, which folds it. */
  const subHead = (fold: string, Icon: ComponentType<{ size?: number; strokeWidth?: number; className?: string }>, label: string) => {
    const shut = s.closed.includes(fold);
    return (
      <button data-fold={fold} aria-expanded={!shut} title={shut ? 'Show' : 'Hide'} onClick={() => foldBoard(fold)}
        className="mb-1.5 mt-2.5 flex items-center gap-1.5 px-5 text-small font-medium text-[var(--faint)] hover:text-fg">
        <Icon size={11} strokeWidth={2.2} />{label}<ChevronRight size={10} strokeWidth={2.6} className={`transition-transform ${shut ? '' : 'rotate-90'}`} />
      </button>
    );
  };
  const tagChip = (t: string, board = false, hue = t.startsWith(COLOUR) ? t.slice(COLOUR.length) : '') => (
    <button key={t} data-tag={t} aria-pressed={s.tags.includes(t)} data-out={s.without.includes(t) || undefined} data-board-tag={board || undefined}
      title={s.without.includes(t) ? `Images tagged “${hue || t}” are left out. Click to show them again.` : `Click to show only these. ${isMac ? 'Option' : 'Alt'}-click or right-click to leave them out.`}
      onClick={(e) => (e.altKey || s.without.includes(t) ? toggleTag(t, true) : toggleTag(t))}
      onContextMenu={(e) => { e.preventDefault(); menu(e, [
        { label: s.tags.includes(t) ? 'Stop showing only these' : 'Show only these', icon: Eye, run: () => toggleTag(t) },
        { label: s.without.includes(t) ? 'Stop leaving these out' : 'Leave these out', icon: EyeOff, run: () => toggleTag(t, true) },
      ]); }}
      className={`flex h-[22px] items-center gap-1 rounded-full px-2.5 text-small ${s.tags.includes(t) ? 'bg-accent text-(--on-accent)' : s.without.includes(t) ? 'bg-[var(--pill)] text-fg/45 line-through' : 'bg-[var(--pill)] text-fg/75 hover:text-fg'}`}>{board && <BoardMark />}{hue ? <><span className="size-2 shrink-0 rounded-full ring-1 ring-fg/20" style={{ background: SWATCH[hue] }} />{hue}</> : t}</button>
  );
  const menu = (e: React.MouseEvent, entries: MenuEntry[]) => useStore.setState({ menu: { x: e.clientX, y: e.clientY, entries } });

  const start = (parent: string | null) => {
    const b = newBoard(parent);
    if (parent) foldBoard(parent, false);
    setView(`board:${b.id}`);
    useStore.setState({ renaming: `board:${b.id}` });
  };
  // ---- a board dragged to another place in the list
  const [held, setHeld] = useState<{ id: string; spot: Spot | null } | null>(null);
  const ghost = useRef<HTMLDivElement>(null), hand = useRef({ x: 0, y: 0 });
  const grab = (e: React.PointerEvent, b: Board) => {
    if (e.button !== 0 || (e.target as Element).closest('button, input')) return;
    const sx = e.clientX, sy = e.clientY, own = new Set(family(s.boards, b.id));
    let began = false, spot: Spot | null = null, wait = 0, waiting = '';
    const find = (x: number, y: number): Spot | null => {
      const el = document.elementFromPoint(x, y);
      if (el?.closest('[data-out]')) return b.parentId ? { id: null } : null;
      const row = el?.closest<HTMLElement>('[data-drop^="board:"]'), id = row?.dataset.drop!.slice(6);
      if (!row || !id || own.has(id)) return null;
      const r = row.getBoundingClientRect(), rows = row.dataset.as === 'row', part = rows ? (y - r.top) / r.height : (x - r.left) / r.width; // stacks lie side by side
      // a collapsed board opens up after a moment, to reach the ones inside
      if (waiting !== (row.dataset.folded ?? '')) {
        clearTimeout(wait);
        waiting = row.dataset.folded ?? '';
        if (waiting) wait = window.setTimeout(() => foldBoard(id, false), 650);
      }
      return { id, where: part < 0.25 ? 'before' : part > 0.75 && !(rows && row.dataset.spread) ? 'after' : 'inside' };
    };
    const move = (m: PointerEvent) => {
      if (!began && Math.hypot(m.clientX - sx, m.clientY - sy) < 6) return;
      hand.current = { x: m.clientX, y: m.clientY };
      if (ghost.current) Object.assign(ghost.current.style, { left: `${m.clientX + 10}px`, top: `${m.clientY + 6}px` });
      const next = find(m.clientX, m.clientY);
      if (began && JSON.stringify(next) === JSON.stringify(spot)) return;
      began = true;
      spot = next;
      setHeld({ id: b.id, spot });
    };
    const end = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', end);
      removeEventListener('keydown', esc, true);
      clearTimeout(wait);
      setHeld(null);
    };
    const up = () => {
      end();
      if (!began) return;
      letGo = true;
      setTimeout(() => { letGo = false; }, 50);
      if (!spot) return;
      if (spot.id === null) return moveBoard(b.id, null);
      if (spot.where === 'inside') return moveBoard(b.id, spot.id);
      const to = spot.id;
      moveBoard(b.id, useStore.getState().boards.find((x) => x.id === to)?.parentId ?? null, { id: to, after: spot.where === 'after' });
    };
    const esc = (k: KeyboardEvent) => { if (k.key === 'Escape' && began) { k.stopPropagation(); end(); } };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', end);
    addEventListener('keydown', esc, true);
  };
  const lifted = held ? s.boards.find((b) => b.id === held.id) : undefined;

  const boards = s.boards.filter((b) => !s.archived.includes(b.id));
  const shows = (part: string) => !s.hidden.includes(part);
  const kids = (id: string | null) => boards.filter((b) => b.parentId === id);
  const boardMenu = (e: React.MouseEvent, b: Board) => menu(e, [
    { label: 'Rename', icon: PencilLine, run: () => useStore.setState({ renaming: `board:${b.id}` }) },
    { label: 'New board inside', icon: Plus, run: () => start(b.id) },
    { label: `Tag its images “${b.name.trim().toLowerCase()}”`, icon: Tag, run: () => tagBoard(b.id) },
    ...(b.parentId ? [{ label: `Move out of “${s.boards.find((x) => x.id === b.parentId)?.name}”`, icon: CornerLeftUp, run: () => moveBoard(b.id, s.boards.find((x) => x.id === b.parentId)?.parentId ?? null, { id: b.parentId!, after: true }) }] : []),
    { label: 'Archive', icon: Archive, run: () => archive(b.id) },
    { sep: true },
    { label: 'Delete board…', icon: Trash2, danger: true, run: () => askRemoveBoard(b.id) },
  ]);
  /** What a board is called, or a part of it, in the box over them: then all that fit, whatever they're in. */
  const [seek, setSeek] = useState(''), sought = seek.trim().toLowerCase();
  const first = (id: string) => inView(useStore.getState(), `board:${id}`)[0]?.id;
  const row = (b: Board, depth: number, flat = false) => {
    const folded = !flat && kids(b.id).length ? s.closed.includes(b.id) : undefined;
    return <Row key={b.id} id={`board:${b.id}`} icon={GalleryVerticalEnd} pic={first(b.id)} label={b.name} count={counts(`board:${b.id}`)} depth={depth} drop={`board:${b.id}`} folded={folded} faint={held?.id === b.id}
      mark={held?.spot && held.spot.id === b.id ? held.spot.where : undefined} onGrab={(e) => grab(e, b)} onMenu={(e) => boardMenu(e, b)} />;
  };
  const tree = (parent: string | null, depth: number): ReactNode => kids(parent).map((b) => <div key={b.id}>{row(b, depth)}{!s.closed.includes(b.id) && tree(b.id, depth + 1)}</div>);
  /** Side by side, two in a row; what's inside an open one is in a tray of its own under that row. */
  const cards = (parent: string | null, only?: Board[]): ReactNode => (
    <div className="grid grid-flow-row-dense grid-cols-2 gap-2">
      {(only ?? kids(parent)).flatMap((b) => {
        const inside = only ? 0 : kids(b.id).length, folded = inside ? s.closed.includes(b.id) : undefined;
        const card = <BoardCard key={b.id} b={b} inside={inside} folded={folded} faint={held?.id === b.id} mark={held?.spot && held.spot.id === b.id ? held.spot.where : undefined} onGrab={(e) => grab(e, b)}
          onMenu={(e) => boardMenu(e, b)} />;
        return folded === false ? [card, <div key={`${b.id}:in`} data-inside={b.id} className="col-span-2 rounded-item bg-(--s-shade)/[0.05] p-2"><p className="mb-1.5 truncate px-1 text-label font-medium text-(--s-muted)">In {b.name}</p>{cards(b.id)}</div>] : [card];
      })}
    </div>
  );

  // a panel that isn't shown (Settings › Sidebar) can't be the open one; naming something opens the panel it's in
  const PART: Record<Panel, string> = { boards: 'collections', searches: 'smart', tags: 'tags', linked: 'linked' };
  const panel = s.panel && shows(PART[s.panel]) ? s.panel : null;
  useEffect(() => { if (s.panel && !panel) openPanel(null); }, [s.panel, panel]);
  useEffect(() => { if (s.renaming?.startsWith('board:')) openPanel('boards'); if (s.renaming?.startsWith('smart:')) openPanel('searches'); }, [s.renaming]);
  const [there, leaving] = useLinger(!!panel), last = useRef<Panel>('boards');
  if (panel) last.current = panel;
  const flip = (p: Panel) => openPanel(panel === p ? null : p);
  // the keys stand out at the side of the rail, which would cut them off while it scrolls: in a low window they're left out, and beside an open panel
  const rail = useRef<HTMLElement>(null), showKeys = hints && !panel && !!rail.current && rail.current.scrollHeight <= rail.current.clientHeight + 1;
  const go = (id: string, title: string, Icon: typeof Heart, more: { drop?: string; onMenu?: (e: React.MouseEvent) => void } = {}) => (
    <RailButton title={`${title} · ${counts(id)}`} icon={Icon} on={s.view === id} keys={showKeys ? caps(comboFor(`go:${id}`)) : undefined} onClick={() => setView(id)} {...more} />
  );
  const Rule = () => <i aria-hidden className="my-0.5 h-px w-6 shrink-0 bg-(--s-shade)/[0.12]" />;
  const add = (title: string, word: string, run: () => void) => <button title={title} onClick={run} className="flex h-7 items-center gap-1 rounded-full bg-(--s-shade)/[0.07] pl-2 pr-2.5 text-small font-medium text-(--s-soft) hover:bg-(--s-shade)/[0.12] hover:text-(--s-ink)"><Plus size={14} />{word}</button>;
  const nothing = (words: string) => <p className="px-1 pb-1 text-small leading-[1.5] text-(--s-muted)">{words}</p>;

  const inPanel = (p: Panel): { title: string; aside?: ReactNode; body: ReactNode } => {
    if (p === 'boards') {
      const fit = sought ? boards.filter((b) => fuzzy(sought, b.name.toLowerCase())) : null;
      const how = (list: boolean, title: string, Icon: typeof Heart) => <button title={title} aria-label={title} aria-pressed={s.list === list} onClick={() => listBoards(list)} className={`grid h-6 w-7 place-items-center rounded-full ${s.list === list ? 'bg-(--s-shade)/[0.14] text-(--s-ink)' : 'text-(--s-muted) hover:text-(--s-ink)'}`}><Icon size={14} strokeWidth={1.9} /></button>;
      return { title: 'Boards', aside: <>
        <span className="flex rounded-full bg-(--s-shade)/[0.06] p-0.5">{how(false, 'As little stacks', LayoutGrid)}{how(true, 'As a list', List)}</span>
        {add('New board', 'New', () => start(null))}
      </>, body: <>
        {/* with a handful there's nothing to look for */}
        {(boards.length > 8 || seek) && (
          <label className="mx-3 mb-2.5 flex h-8 items-center gap-1.5 rounded-full bg-[var(--field)] px-2.5 text-body ring-1 ring-[var(--line)] focus-within:ring-ring">
            <Search size={14} className="shrink-0 text-muted" />
            <input data-board-search value={seek} placeholder="Find a board" spellCheck={false} autoComplete="off" aria-label="Find a board" onChange={(e) => setSeek(e.target.value)}
              onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') { setSeek(''); e.currentTarget.blur(); } if (e.key === 'Enter' && fit?.[0]) setView(`board:${fit[0].id}`); }} className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted" />
            {seek && <button aria-label="Clear" title="Clear" onClick={() => setSeek('')} className="text-muted hover:text-fg"><X size={12} /></button>}
          </label>
        )}
        {s.list ? <div className="-mx-0.5">{fit ? fit.map((b) => row(b, 0, true)) : tree(null, 0)}</div> : <div className="px-3">{cards(null, fit ?? undefined)}</div>}
        {fit && !fit.length && <div className="px-3">{nothing(`No boards like “${seek.trim()}”`)}</div>}
        {lifted?.parentId && <div data-out className={`mx-3 mt-2 grid h-[33px] place-items-center rounded-full border border-dashed text-small ${held?.spot?.id === null ? 'border-accent bg-[var(--row)]' : 'border-[var(--line)] text-muted'}`}>Drop here to move it out</div>}
        {!boards.length && <div className="px-3">{nothing('A board is a collection of your own: for a project, a mood, a client. Press New to make one, then drag images onto it.')}</div>}
      </> };
    }
    if (p === 'searches') return { title: 'Searches', aside: add(s.filtering ? 'Save this search' : 'Search or filter first, then save it here', 'Save', () => (s.filtering ? saveSmart('New saved search') : useStore.setState({ toast: 'Search or filter first, then press Save to keep it here.' }))), body: <>
      {s.smart.map((f) => (
        <Row key={f.id} id={`smart:${f.id}`} icon={Sparkles} label={f.name} count={counts(`smart:${f.id}`)}
          onMenu={(e) => menu(e, [
            { label: 'Rename', icon: PencilLine, run: () => useStore.setState({ renaming: `smart:${f.id}` }) },
            { label: 'Delete saved search', icon: Trash2, danger: true, run: () => removeSmart(f.id) },
          ])} />
      ))}
      {!s.smart.length && <div className="px-3">{nothing('Search or filter your images, then press Save. The search stays here and always shows what fits it, new images too.')}</div>}
    </> };
    if (p === 'linked') return { title: 'Linked folders', aside: native ? add('Link a folder: its files stay where they are', 'Link', () => void linkFolder()) : undefined, body: <>
      {/* with one folder, all of them is that one */}
      {s.folders.length > 1 && <Row id="linked" icon={FolderSymlink} label="All of them" count={counts('linked')} off={{ free: true }} />}
      {s.folders.map((f) => (
        <Row key={f.id} id={`folder:${f.id}`} icon={Folder} label={f.name} count={counts(`folder:${f.id}`)} off={{ free: true, unlink: () => askUnlink(f.id) }}
          onMenu={(e) => menu(e, [{ label: 'Stop linking…', icon: Unlink, run: () => askUnlink(f.id) }])} />
      ))}
      {!s.folders.length && <div className="px-3">{nothing('Press Link to show the images in a folder on your computer. They stay where they are, and new ones show up by themselves.')}</div>}
    </> };
    return { title: 'Tags', aside: (s.tags.length > 0 || s.without.length > 0) && (
      <span className="flex items-center gap-1 text-label text-muted">
        {s.tags.length > 1 && <button data-match title={s.anyTag ? 'Showing images with any of these tags' : 'Showing images with all of these tags'} onClick={() => useStore.setState({ anyTag: !s.anyTag })} className="rounded-full bg-[var(--pill)] px-2 leading-[18px] hover:text-fg">Match {s.anyTag ? 'any' : 'all'}</button>}
        <button title="Show every tag again" onClick={() => useStore.setState({ tags: [], without: [] })} className="rounded-full px-1 leading-[18px] hover:text-fg">Clear</button>
      </span>
    ), body: TAGS };
  };
  const TAGS = !tags.length && !colours.length ? <div className="px-3">{nothing('Tags you give your images show up here, to find them by.')}</div> : <>
        <label className="mx-4 mb-1 flex h-7 items-center gap-1.5 rounded-full bg-[var(--field)] px-2 text-body ring-1 ring-[var(--line)] focus-within:ring-ring">
          <Search size={13} className="shrink-0 text-muted" />
          <input data-tag-search value={find} placeholder="Find a tag" spellCheck={false} autoComplete="off" aria-label="Find a tag"
            onChange={(e) => setFind(e.target.value)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') { setFind(''); e.currentTarget.blur(); } }}
            className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted" />
          {find && <button aria-label="Clear" title="Clear" onClick={() => setFind('')} className="text-muted hover:text-fg"><X size={12} /></button>}
        </label>
        {mine.length > 0 && <>
          {subHead("section:mytags", Tag, "Tags")}
          {(q || !s.closed.includes("section:mytags")) && <Clamp id="tags" keep={q ? Infinity : 20}>{mine.map((t) => tagChip(t))}</Clamp>}
        </>}
        {shows('colours') && hues.length > 0 && <>
          {subHead("section:colours", Palette, "Colour tags")}
          {(q || !s.closed.includes("section:colours")) && <Clamp id="colours" data="colour-tags" keep={q ? Infinity : 10}>{hues.map(([c]) => tagChip(COLOUR + c))}</Clamp>}
        </>}
        {theirs.length > 0 && <>
          {subHead("section:boardtags", GalleryVerticalEnd, "Board tags")}
          {(q || !s.closed.includes("section:boardtags")) && <Clamp id="boardtags" data="board-tags" keep={q ? Infinity : 10}>{theirs.map((t) => tagChip(t, true))}</Clamp>}
        </>}
        {q && !mine.length && !theirs.length && !(shows('colours') && hues.length) && <p data-no-tags className="px-5 pt-1.5 text-small text-muted">No tags like “{find.trim()}”</p>}
  </>;
  const shown = inPanel(panel ?? last.current);
  /** The panel lies in the middle of the rail and grows up and down with what's in it. While something's looked for it
   * doesn't get smaller, so the box that's typed in stays where it is. */
  const inside = useRef<HTMLDivElement>(null), [tall, setTall] = useState<number>(), looking = !!(panel === 'boards' ? sought : panel === 'tags' ? q : '');
  const seeking = useRef(looking);
  seeking.current = looking;
  useLayoutEffect(() => {
    const el = inside.current;
    if (!el) return setTall(undefined);
    const see = () => { const h = Math.ceil((el.offsetHeight + 48) / 2) * 2; // even, so its middle is on a whole px
      setTall((was) => (seeking.current && was ? Math.max(was, h) : h)); };
    see();
    const ro = new ResizeObserver(see);
    ro.observe(el);
    return () => ro.disconnect();
  }, [there, looking]);
  return (
    <div data-hud="sidebar" aria-hidden={!open} data-auto={s.auto || undefined} data-peek={peek || undefined} className="pointer-events-none absolute bottom-3 left-4 top-[60px] z-30 transition-transform duration-300 ease-out" style={{ width: RAIL - 20 + (panel ? PANEL - 4 : 0), transform: open ? 'none' : `translateX(-${RAIL + PANEL + 8}px)` }}>
      <nav ref={rail} aria-label="Library" data-rail className={`pointer-events-auto absolute left-0 top-[calc(50%-24px)] flex max-h-[calc(100%-48px)] w-[60px] flex-col items-center gap-1.5 rounded-full p-2 ${showKeys ? 'overflow-visible' : 'overflow-y-auto'} shadow-(--s-float) [scrollbar-width:none] [transform:translate3d(0,-50%,0)] [&::-webkit-scrollbar]:hidden`}>
        <Frost />
        <RailButton title="Add" icon={Plus} onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); openAddMenu({ x: r.right + 10, y: r.top }); }} />
        <Rule />
        {go('all', 'All images', Image)}
        {shows('inbox') && go('inbox', 'Uncategorised', Inbox)}
        {shows('favorites') && go('favorites', 'Favourites', Heart, { drop: 'favorites' })}
        <Rule />
        {shows('collections') && <RailButton title="Boards" icon={GalleryVerticalEnd} on={s.view.startsWith('board:')} open={panel === 'boards'} spring={panel !== 'boards'} onClick={() => flip('boards')} />}
        {shows('tags') && <RailButton title="Tags" icon={Tag} on={s.tags.length + s.without.length > 0} open={panel === 'tags'} onClick={() => flip('tags')} />}
        {shows('smart') && <RailButton title="Saved searches" icon={Sparkles} on={s.view.startsWith('smart:')} open={panel === 'searches'} onClick={() => flip('searches')} />}
        {shows('linked') && <RailButton title="Linked folders" icon={FolderSymlink} on={s.view === 'linked' || s.view.startsWith('folder:')} open={panel === 'linked'} keys={showKeys ? caps(comboFor('go:linked')) : undefined} onClick={() => flip('linked')} />}
        {shows('trash') && <><Rule />{go('trash', 'Bin', Trash2, { drop: 'trash', onMenu: (e) => openTrashMenu(e.clientX, e.clientY) })}</>}
      </nav>
      {there && (
        <section data-panel={panel ?? last.current} aria-label={shown.title} className={`sidebar pointer-events-auto absolute top-[round(down,calc(50%-24px),1px)] flex max-h-[round(down,calc(100%-48px),2px)] -translate-y-1/2 flex-col overflow-hidden transition-[height] duration-200 ease-out ${leaving ? 'panel-out' : 'panel-in'}`} style={{ left: RAIL - 12, width: PANEL - 12, height: tall }}>
          <header data-out={shown.title === 'Boards' || undefined} className="flex h-12 shrink-0 items-center gap-2 pl-4 pr-3">
            <h2 className="flex-1 truncate text-head font-semibold text-(--s-ink)">{shown.title}</h2>
            {shown.aside}
            <button title="Close" aria-label={`Close ${shown.title}`} onClick={() => openPanel(null)} className="-ml-1 -mr-1 grid size-7 shrink-0 place-items-center rounded-full text-(--s-muted) hover:bg-(--s-shade)/[0.08] hover:text-(--s-ink)"><X size={14} /></button>
          </header>
          <div className="scroll min-h-0 flex-1 overflow-y-auto"><div ref={inside} className="flow-root pb-3">{shown.body}</div></div>
        </section>
      )}
      {lifted && createPortal(
        <div ref={ghost} className="glass pointer-events-none fixed z-50 flex h-8 max-w-52 items-center gap-2 rounded-full px-2.5 text-body" style={{ left: hand.current.x + 10, top: hand.current.y + 6 }}>
          <GalleryVerticalEnd size={15} className="shrink-0 opacity-80" /><span className="truncate">{lifted.name}</span>
        </div>, document.body)}
    </div>
  );
}
