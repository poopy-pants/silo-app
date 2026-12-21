import { useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Archive, ChevronRight, ChevronUp, CornerLeftUp, Eye, EyeOff, Folder, FolderSymlink, GalleryHorizontal, GalleryVerticalEnd, Heart, Inbox, Palette, PencilLine, Plus, Search, Sparkles, Tag, Trash2, Unlink, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { SIDEBAR, SIDEBAR_EDGE, SIDEBAR_LINGER } from '../rules';
import { archive, askRemoveBoard, family, foldBoard, inView, linkFolder, moveBoard, newBoard, removeSmart, renameBoard, renameSmart, saveSmart, searching, setView, tagBoard, tagCounts, toggleTag, unlinkFolder, useStore, type MenuEntry } from '../store';
import { native } from '../backend';
import { isMac } from './bits';
import type { Board } from '../types';
import { caps, comboFor } from '../keys';
import { openAddMenu, openLibraryMenu, openTrashMenu } from './menus';
import { BoardMark, fuzzy, useBoardTags } from './tags';
import { COLOUR, colourCounts, SWATCH } from '../colours';

type Where = 'inside' | 'before' | 'after';
/** Where a held board would land: by another one, or (null) at the top level. */
type Spot = { id: string; where: Where } | { id: null };
/** A board was let go just now, so the click that comes with that doesn't open anything. */
let letGo = false;

function Row({ id, icon: Icon, label, count, hint, depth = 0, drop, folded, mark, faint, onGrab, onMenu }: {
  id: string; icon: ComponentType<{ size?: number; strokeWidth?: number; className?: string }>; label: string; count: number;
  hint?: boolean; depth?: number; drop?: string;
  /** for a board with boards inside: whether they're out of sight */
  folded?: boolean; onMenu?: (e: React.MouseEvent) => void;
  /** a board held over it would go inside it, or above or below */
  mark?: Where; faint?: boolean; onGrab?: (e: React.PointerEvent) => void;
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
      data-folded={folded ? rid : undefined}
      data-spread={folded === false || undefined}
      onPointerDown={(e) => !renaming && onGrab?.(e)}
      onClick={() => { if (!letGo) setView(id); }}
      onDoubleClick={() => (kind === 'board' || kind === 'smart') && useStore.setState({ renaming: id })}
      onContextMenu={(e) => { e.preventDefault(); onMenu?.(e); }}
      className={`relative mx-2.5 flex h-[33px] items-center rounded-[10px] border pr-2 data-[over=true]:!border-accent data-[over=true]:bg-[var(--row)] ${mark === 'inside' ? '!border-accent bg-[var(--row)]' : ''} ${faint ? 'opacity-40' : ''} ${on ? 'border-[var(--row-line)] bg-[var(--row)]' : 'border-transparent hover:bg-[var(--row)]'}`}
      style={{ paddingLeft: indent }}
    >
      {(mark === 'before' || mark === 'after') && <span className={`pointer-events-none absolute right-1 h-0.5 rounded-full bg-accent ${mark === 'before' ? '-top-0.5' : '-bottom-0.5'}`} style={{ left: indent }} />}
      <Icon size={17} strokeWidth={1.6} className={`mr-[11px] shrink-0 ${on ? 'text-[var(--here)]' : 'opacity-90'}`} />
      {renaming ? (
        <input autoFocus defaultValue={label} onFocus={(e) => e.target.select()} onClick={(e) => e.stopPropagation()} onBlur={(e) => rename(e.target.value)}
          onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = label; e.currentTarget.blur(); } }}
          className="min-w-0 flex-1 rounded bg-[var(--field)] px-1 outline-none ring-1 ring-ring" />
      ) : <span className="min-w-0 flex-1 truncate">{label}</span>}
      {folded !== undefined && !renaming && (
        <button title={folded ? 'Expand' : 'Collapse'} aria-label={`${folded ? 'Expand' : 'Collapse'} ${label}`} aria-expanded={!folded} data-fold={rid} onClick={(e) => { e.stopPropagation(); foldBoard(rid); }} onDoubleClick={(e) => e.stopPropagation()}
          className="grid h-full w-7 shrink-0 place-items-center text-[var(--faint)] hover:text-fg">
          <ChevronRight size={14} strokeWidth={2.2} className={`transition-transform duration-150 ${folded ? '' : 'rotate-90'}`} />
        </button>
      )}
      {hint && keys.length > 0 ? (
        <span className="flex gap-0.5 text-[10px] font-semibold text-[var(--faint)]">
          {keys.map((k) => <kbd key={k} className="grid h-4 min-w-4 place-items-center rounded border border-[var(--line)] px-0.5 font-sans">{k}</kbd>)}
        </span>
      ) : <span className={`grid h-[17px] min-w-[22px] place-items-center rounded-full px-[7px] text-[11px] font-semibold ${on ? 'bg-accent text-white' : 'bg-[var(--pill)] text-[var(--faint)]'}`}>{count}</span>}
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
        <button data-more={id} aria-expanded={all} onClick={() => foldBoard(`more:${id}`)} className="ml-5 mt-1.5 flex items-center gap-1 text-[11px] font-medium text-muted hover:text-fg">
          {all ? 'Show less' : `Show all ${children.length}`}
          <ChevronRight size={10} strokeWidth={2.6} className={`transition-transform ${all ? '-rotate-90' : 'rotate-90'}`} />
        </button>
      )}
    </div>
  );
}

function Section({ title, out, onAdd, addTitle, aside, fold, children }: { title: string; out?: boolean; onAdd?: () => void; addTitle?: string; aside?: ReactNode; fold?: string; children: ReactNode }) {
  const shut = useStore((s) => !!fold && s.closed.includes(fold));
  return (
    <section className="mt-5">
      <header data-out={out || undefined} className="mb-1.5 flex h-5 items-center justify-between pl-5 pr-[18px]">
        <span className="text-[11.5px] font-semibold uppercase tracking-[0.01em] text-[var(--faint)]">
          {fold ? (
            <button data-fold={fold} aria-expanded={!shut} title={shut ? 'Show' : 'Hide'} onClick={() => foldBoard(fold)} className="flex items-center gap-1 uppercase hover:text-fg">
              {title}<ChevronRight size={11} strokeWidth={2.6} className={`transition-transform ${shut ? '' : 'rotate-90'}`} />
            </button>
          ) : title}
        </span>
        {!shut && aside}
        {onAdd && (
          <button title={addTitle} onClick={onAdd} className="grid size-3.5 place-items-center rounded-full bg-[var(--faint)] text-[var(--side-solid)] hover:opacity-80">
            <Plus size={10} strokeWidth={3} />
          </button>
        )}
      </header>
      {!shut && children}
    </section>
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
      else if (e.clientX <= SIDEBAR) stay();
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
  const s = useStore(useShallow((s) => ({ open: s.sidebar, auto: s.autohide, boards: s.boards, folders: s.folders, smart: s.smart, items: s.items, members: s.members, prints: s.prints, closed: s.closed, tags: s.tags, without: s.without, anyTag: s.anyTag, info: s.info, hidden: s.settings.hidden, archived: s.settings.archived, filtering: searching(s) })));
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
        className="mb-1.5 mt-2.5 flex items-center gap-1.5 px-5 text-[10.5px] font-semibold uppercase tracking-[0.01em] text-[var(--faint)] hover:text-fg">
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
      className={`flex h-[22px] items-center gap-1 rounded-full px-2.5 text-[12px] ${s.tags.includes(t) ? 'bg-accent text-white' : s.without.includes(t) ? 'bg-[var(--pill)] text-fg/45 line-through' : 'bg-[var(--pill)] text-fg/75 hover:text-fg'}`}>{board && <BoardMark />}{hue ? <><span className="size-2 shrink-0 rounded-full ring-1 ring-fg/20" style={{ background: SWATCH[hue] }} />{hue}</> : t}</button>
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
      const r = row.getBoundingClientRect(), part = (y - r.top) / r.height;
      // a collapsed board opens up after a moment, to reach the ones inside
      if (waiting !== (row.dataset.folded ?? '')) {
        clearTimeout(wait);
        waiting = row.dataset.folded ?? '';
        if (waiting) wait = window.setTimeout(() => foldBoard(id, false), 650);
      }
      return { id, where: part < 0.27 ? 'before' : part > 0.73 && !row.dataset.spread ? 'after' : 'inside' };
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
  const tree = (parent: string | null, depth: number): ReactNode =>
    boards.filter((b) => b.parentId === parent).map((b) => {
      const folded = boards.some((x) => x.parentId === b.id) ? s.closed.includes(b.id) : undefined;
      return <div key={b.id}>
        <Row id={`board:${b.id}`} icon={GalleryVerticalEnd} label={b.name} count={counts(`board:${b.id}`)} depth={depth} drop={`board:${b.id}`} folded={folded} faint={held?.id === b.id}
          mark={held?.spot && held.spot.id === b.id ? held.spot.where : undefined} onGrab={(e) => grab(e, b)}
          onMenu={(e) => menu(e, [
            { label: 'Rename', icon: PencilLine, run: () => useStore.setState({ renaming: `board:${b.id}` }) },
            { label: 'New board inside', icon: Plus, run: () => start(b.id) },
            { label: `Tag its images “${b.name.trim().toLowerCase()}”`, icon: Tag, run: () => tagBoard(b.id) },
            ...(b.parentId ? [{ label: `Move out of “${s.boards.find((x) => x.id === b.parentId)?.name}”`, icon: CornerLeftUp, run: () => moveBoard(b.id, s.boards.find((x) => x.id === b.parentId)?.parentId ?? null, { id: b.parentId!, after: true }) }] : []),
            { label: 'Archive', icon: Archive, run: () => archive(b.id) },
            { sep: true },
            { label: 'Delete board…', icon: Trash2, danger: true, run: () => askRemoveBoard(b.id) },
          ])} />
        {!folded && tree(b.id, depth + 1)}
      </div>;
    });

  return (
    <aside data-hud="sidebar" aria-hidden={!open} data-auto={s.auto || undefined} data-peek={peek || undefined} className="sidebar absolute bottom-3 left-3 top-[60px] z-30 flex flex-col overflow-hidden transition-transform duration-300 ease-out" style={{ width: SIDEBAR - 12, transform: open ? 'none' : `translateX(-${SIDEBAR + 8}px)` }}>
      <div className="relative h-11 shrink-0">
        <span className="absolute left-[18px] top-[14px] text-[11px] font-semibold uppercase tracking-wide text-(--s-muted)">Library</span>
        <button title="Add" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); openAddMenu({ x: r.left - 4, y: r.bottom + 4 }); }} className="absolute right-[12px] top-[10px] grid size-6 place-items-center rounded-md text-(--s-soft) hover:bg-(--s-shade)/[0.06] hover:text-(--s-ink)">
          <Plus size={17} />
        </button>
      </div>
      <nav className="scroll min-h-0 flex-1 overflow-y-auto pb-3">
        <Row id="all" icon={GalleryHorizontal} label="All Items" count={counts('all')} hint={hints} />
        {shows('inbox') && <Row id="inbox" icon={Inbox} label="Uncategorised" count={counts('inbox')} hint={hints} />}
        {shows('favorites') && <Row id="favorites" icon={Heart} label="Favourites" count={counts('favorites')} hint={hints} drop="favorites" />}
        {shows('linked') && <Row id="linked" icon={FolderSymlink} label="Linked Folders" count={counts('linked')} hint={hints} onMenu={(e) => native && menu(e, [{ label: 'Link a folder…', icon: FolderSymlink, run: () => void linkFolder() }])} />}
        {shows('linked') && s.folders.map((f) => (
          <Row key={f.id} id={`folder:${f.id}`} icon={Folder} label={f.name} count={counts(`folder:${f.id}`)} depth={1}
            onMenu={(e) => menu(e, [{ label: 'Stop linking (files stay)', icon: Unlink, run: () => unlinkFolder(f.id) }])} />
        ))}
        {shows('trash') && <Row id="trash" icon={Trash2} label="Bin" count={counts('trash')} hint={hints} drop="trash" onMenu={(e) => openTrashMenu(e.clientX, e.clientY)} />}

        {shows('collections') && <Section title="Collections" fold="section:collections" out addTitle="New Board" onAdd={() => start(null)}>
          {tree(null, 0)}
          {lifted?.parentId && <div data-out className={`mx-2.5 mt-1 grid h-[33px] place-items-center rounded-[10px] border border-dashed text-[12px] ${held?.spot?.id === null ? 'border-accent bg-[var(--row)]' : 'border-[var(--line)] text-muted'}`}>Drop here to move it out</div>}
          {!s.boards.length && <button onClick={() => start(null)} className="ml-5 text-[13px] text-muted hover:text-fg">+ New Board</button>}
        </Section>}
        {shows('smart') && <Section title="Smart Folders" fold="section:smart" addTitle={s.filtering ? 'Save this search' : 'Search or filter first, then save it here'}
          onAdd={() => (s.filtering ? saveSmart('New Smart Folder') : useStore.setState({ toast: 'Search or filter first, then press + to keep it here.' }))}>
          {s.smart.map((f) => (
            <Row key={f.id} id={`smart:${f.id}`} icon={Sparkles} label={f.name} count={counts(`smart:${f.id}`)}
              onMenu={(e) => menu(e, [
                { label: 'Rename', icon: PencilLine, run: () => useStore.setState({ renaming: `smart:${f.id}` }) },
                { label: 'Delete smart folder', icon: Trash2, danger: true, run: () => removeSmart(f.id) },
              ])} />
          ))}
        </Section>}
        {shows('tags') && (tags.length > 0 || (shows('colours') && colours.length > 0)) && (
          <Section title="Tags" fold="section:tags" aside={(s.tags.length > 0 || s.without.length > 0) && (
            <span className="flex items-center gap-1 text-[11px] text-muted">
              {s.tags.length > 1 && <button data-match title={s.anyTag ? 'Showing images with any of these tags' : 'Showing images with all of these tags'} onClick={() => useStore.setState({ anyTag: !s.anyTag })} className="rounded-full bg-[var(--pill)] px-2 leading-[18px] hover:text-fg">Match {s.anyTag ? 'any' : 'all'}</button>}
              <button title="Show every tag again" onClick={() => useStore.setState({ tags: [], without: [] })} className="rounded-full px-1 leading-[18px] hover:text-fg">Clear</button>
            </span>
          )}>
            <label className="mx-4 mb-1 flex h-7 items-center gap-1.5 rounded-lg bg-[var(--field)] px-2 text-[12.5px] ring-1 ring-[var(--line)] focus-within:ring-ring">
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
            {q && !mine.length && !theirs.length && !(shows('colours') && hues.length) && <p data-no-tags className="px-5 pt-1.5 text-[12px] text-muted">No tags like “{find.trim()}”</p>}
          </Section>
        )}
      </nav>
      {lifted && createPortal(
        <div ref={ghost} className="glass pointer-events-none fixed z-50 flex h-8 max-w-52 items-center gap-2 rounded-lg px-2.5 text-[13px]" style={{ left: hand.current.x + 10, top: hand.current.y + 6 }}>
          <GalleryVerticalEnd size={15} className="shrink-0 opacity-80" /><span className="truncate">{lifted.name}</span>
        </div>, document.body)}
      <div className="shrink-0 px-4 pb-[18px] pt-2">
        <button onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); openLibraryMenu({ x: r.left, y: r.top - 6, up: true, width: r.width, plain: true }); }} data-library title={s.info?.libraryPath} className="flex h-[33px] w-full items-center rounded-[9px] border border-[var(--row-line)] bg-[var(--row)] pl-[13px] pr-2.5">
          <GalleryHorizontal size={15} strokeWidth={1.6} className="mr-3" />
          <span className="flex-1 truncate text-left">{s.info?.libraryName}</span>
          <span className="grid h-3.5 w-6 place-items-center rounded-full bg-[var(--pill)] text-muted"><ChevronUp size={12} /></span>
        </button>
      </div>
    </aside>
  );
}
