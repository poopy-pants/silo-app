import { useEffect, useState } from 'react';
import {
  ArrowDownWideNarrow, BadgeAlert, Columns3, Crop, FileText, Film, GalleryVerticalEnd, Grid2x2, Heart, Image, Images, Info, LayoutGrid, ListFilter, Maximize, Menu, Minus, PanelLeft, Plus,
  RefreshCw, Rows3, Shuffle, SlidersHorizontal, Square, TriangleAlert, Type, Undo2, ZoomIn,
} from '../icons';
import { findLookalikes } from '../alike';
import { useShallow } from 'zustand/react/shallow';
import { Camera, stage, useCam } from '../camera';
import { RULES, SIDEBAR } from '../rules';
import { applyCrop, askReset, canCrop, isWall, restoreCrop, saveSmart, searching, setFavorite, setMode, setTool, shownItems, showSidebar, startCrop, undo, useStore, viewTitle } from '../store';
import type { GridLayout, Kind, Mode, Sort } from '../types';
import { below, IconButton, isMac, mod } from './bits';
import { askExport } from './Export';
import { importEntries, openLibraryMenu } from './menus';
import { SearchBox } from './SearchBox';
import { BAR_START, BarLine, Frost, PlaceName, PlaceSwitch } from './PlaceSwitch';

const pill = 'glass flex h-9 items-center rounded-full';

export function TopBar() {
  const s = useStore(useShallow((s) => ({ mode: s.mode, sidebar: s.sidebar, title: viewTitle(s), count: shownItems(s).length, library: s.info?.libraryName || 'Library', path: s.info?.libraryPath })));

  return (
    <header data-tauri-drag-region className="absolute inset-x-0 top-0 z-30 flex h-12 items-center shadow-(--s-bar) pr-3" style={{ paddingLeft: BAR_START }}>
      <Frost />
      {/* up to the switch in the middle */}
      <div data-tauri-drag-region className="flex min-w-0 items-center gap-3 overflow-hidden" style={{ maxWidth: `calc(50vw - ${BAR_START + 92}px)` }}>
      <PlaceName data-library title={`Libraries and settings. This one is in ${s.path}`} name={s.library} mark={<Images size={15} className="-ml-0.5 shrink-0 text-(--s-soft)" />}
        onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); openLibraryMenu({ x: r.left, y: r.bottom + 6, width: 300 }); }} />
      <BarLine />
      <div data-tauri-drag-region className="flex min-w-0 items-center gap-1">
      <button title={`${s.sidebar ? 'Let the sidebar hide by itself' : 'Keep the sidebar in view'} (${isMac ? '⌘' : 'Ctrl+'}\\)`} onClick={() => showSidebar()} className="-ml-1.5 grid size-7 shrink-0 place-items-center rounded-full text-(--s-soft) hover:bg-(--s-shade)/[0.08] hover:text-(--s-ink)">
        <PanelLeft size={17} strokeWidth={1.7} />
      </button>
      <div data-tauri-drag-region className="flex min-w-0 items-baseline gap-2 overflow-hidden">
        <span className="truncate text-title font-medium text-(--s-ink)">{s.title}</span>
        <span data-hud="count" className="shrink-0 text-small text-(--s-muted)">{s.count} {s.count === 1 ? 'item' : 'items'}</span>
      </div>
      </div>
      </div>
      <PlaceSwitch on="library" />
    </header>
  );
}

/** Details, like, crop, filter and search. In full screen the first three stay, for the picture that's open. */
export function TopRight() {
  const s = useStore(useShallow((s) => ({ mode: s.mode, inspector: s.inspector, kind: s.kind, items: s.items, selection: s.selection, preview: s.preview, cropping: !!s.crop, plain: !searching(s), ownOnly: s.ownOnly, inside: s.boards.some((b) => `board:${b.parentId}` === s.view) })));
  const open = s.preview ? s.items[s.preview] : undefined;
  const picked = open ? [open.id] : s.selection.filter((id) => s.items[id]);
  const liked = picked.length > 0 && picked.every((id) => s.items[id].favorite);
  const one = picked.length === 1 ? s.items[picked[0]] : undefined;

  const filter = (e: React.MouseEvent) => {
    const kinds: [Kind, string, typeof Image][] = [['all', 'Show all', LayoutGrid], ['images', 'Only images', Image], ['gifs', 'Only GIFs', Images], ['videos', 'Only videos', Film], ['pdfs', 'Only PDFs', FileText], ['square', 'Only square', Square], ['liked', 'Only liked', Heart], ['untagged', 'Only untagged', BadgeAlert]];
    // only when there are any
    if (s.kind === 'missing' || Object.values(s.items).some((i) => i.missing && !i.trashed)) kinds.push(['missing', 'Only missing files', TriangleAlert]);
    useStore.setState({ menu: { ...below(e, true), entries: [
      ...kinds.map(([k, label, icon]) => ({ label, icon, checked: s.kind === k, run: () => useStore.setState({ kind: k }) })),
      { sep: true },
      ...(s.inside ? [{ label: 'Leave out sub-boards', icon: GalleryVerticalEnd, checked: s.ownOnly, run: () => useStore.setState({ ownOnly: !s.ownOnly }) }, { sep: true }] : []),
      { label: 'Find lookalikes…', icon: Images, run: () => void findLookalikes() },
      { label: 'Save as smart folder…', icon: SlidersHorizontal, disabled: s.plain, run: () => saveSmart('New Smart Folder') },
    ] } });
  };
  /** Where a picture is on screen, for flying out of it. */
  const place = (id: string) => {
    if (s.mode === 'canvas') return stage.where(id);
    const r = document.querySelector(`[data-hud="grid"] [data-id="${CSS.escape(id)}"]`)?.getBoundingClientRect();
    return r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null;
  };

  const word = 'h-7 rounded-full px-3 text-body font-medium';
  const details = <IconButton title="Details (I)" on={s.inspector} onClick={() => useStore.setState({ inspector: !s.inspector })}><Info size={16} strokeWidth={2} /></IconButton>;
  return (
    <div data-hud="actions" data-flat={!open || undefined} className={`absolute flex ${open ? 'gap-1' : 'gap-0'} ${open ? 'right-3 top-3 z-[47]' : 'right-2 top-[10px] z-[31]'}`}>
      {open && s.cropping ? (
        <div className={`${pill} gap-1 px-1`}>
          {open.crop && <button title="Bring the whole image back" onClick={() => void restoreCrop()} className={`${word} hover:bg-[var(--pill-on)]`}>Original</button>}
          <button title="Cancel (Esc)" onClick={() => useStore.setState({ crop: null })} className={`${word} hover:bg-[var(--pill-on)]`}>Cancel</button>
          <button title="Crop (Enter)" onClick={() => void applyCrop()} className={`${word} bg-accent text-(--on-accent) hover:brightness-110`}>Crop</button>
        </div>
      ) : (
        <div className={`${pill} ${open ? 'gap-1.5 px-1' : '!h-7 gap-0 px-0'}`}>
          {open && details}
          {/* on the endless wall nothing can be chosen, so these wait until an image is opened */}
          {(open || s.mode !== 'infinity') && (
            <>
              <IconButton title={picked.length ? (liked ? 'Unlike' : 'Like') : 'Like: choose an image first'} disabled={!picked.length} onClick={() => setFavorite(picked, !liked)}><Heart size={16} strokeWidth={2} fill={liked ? 'currentColor' : 'none'} className={liked ? 'text-accent' : ''} /></IconButton>
              <IconButton title={!one ? 'Crop: choose an image first' : canCrop(one) ? 'Crop' : 'Only still images can be cropped'} disabled={!canCrop(one)} onClick={() => one && startCrop(one.id, place(one.id))}><Crop size={16} strokeWidth={2} /></IconButton>
            </>
          )}
          {!open && <IconButton title="Filter" on={s.kind !== 'all' || s.ownOnly} onClick={filter}><ListFilter size={16} strokeWidth={2} /></IconButton>}
        </div>
      )}
      {!open && <SearchBox />}
      {/* the panel at the side is last, as it is on the canvas */}
      {!open && details}
    </div>
  );
}

export function BottomBar() {
  const s = useStore(useShallow((s) => ({ mode: s.mode, wall: isWall(s), sort: s.sort, layout: s.gridLayout, size: s.gridSize, undo: s.undoStack.length > 0, n: s.selection.filter((id) => s.items[id]).length, tool: s.tool, sidebar: s.sidebar })));
  const [sizing, setSizing] = useState(false);
  const [cam, setCam] = useState<Camera | null>(null);
  // the canvas mounts alongside this bar; pick its camera up once it has
  useEffect(() => setCam(stage.cam), [sizing]);
  const shuffle = () => useStore.setState((x) => ({ sort: 'shuffle', seed: x.seed + 1 }));
  const layouts: [GridLayout, string, typeof Rows3][] = [['rows', 'Rows', Menu], ['masonry', 'Columns', Columns3], ['square', 'Squares', Grid2x2]];
  const L = layouts.find((l) => l[0] === s.layout)![2];

  const sortMenu = (e: React.MouseEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    const sorts: [Sort, string][] = [['manual', 'My own order'], ['added', 'Oldest first'], ['newest', 'Newest first'], ['name', 'Name'], ['size', 'Size'], ['shuffle', 'Shuffled']];
    useStore.setState({ menu: { x: r.right, y: r.top - 8, up: true, right: true, entries: sorts.map(([k, label]) => ({ label, checked: s.sort === k, run: () => useStore.setState({ sort: k }) })) } });
  };
  const layoutMenu = (e: React.MouseEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    useStore.setState({ menu: { x: r.right, y: r.top - 8, up: true, right: true, entries: layouts.map(([k, label, icon]) => ({ label, icon, checked: s.layout === k, run: () => useStore.setState({ gridLayout: k }) })) } });
  };

  return (
    <>
      {(s.mode === 'grid' || s.wall) && (
        <button title="Shuffle" onClick={shuffle} className={`${pill} absolute bottom-3 z-20 w-9 justify-center hover:brightness-125`} style={{ left: 'calc(var(--left) + 16px)' }}><Shuffle size={17} strokeWidth={1.9} /></button>
      )}
      <div data-hud="tools" className="absolute bottom-3 z-20 flex" style={{ right: 'calc(var(--right) + 12px)' }}>
        <div className={`${pill} gap-1 px-1`}>
          {s.n > 0 && <button data-export title="As separate items, a contact sheet or one filled page" onClick={askExport} className="h-7 rounded-full px-3 text-title font-medium hover:bg-[var(--pill-on)]">Export {s.n} {s.n === 1 ? 'file' : 'files'}</button>}
          {/* the sidebar has its own, so it's only here while that's away */}
          {!s.sidebar && <IconButton title="Import files" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); useStore.setState({ menu: { x: r.right, y: r.top - 8, up: true, right: true, entries: importEntries() } }); }}><Plus size={17} strokeWidth={1.8} /></IconButton>}
          {s.mode === 'canvas' && <IconButton title="Text (T)" on={s.tool === 'text'} onClick={() => setTool(s.tool === 'text' ? 'select' : 'text')}><Type size={16} strokeWidth={1.8} /></IconButton>}
          {sizing && (s.mode === 'grid'
            ? <input aria-label="Thumbnail size" type="range" min={RULES.gridMin} max={RULES.gridMax} value={s.size} onChange={(e) => useStore.setState({ gridSize: +e.target.value })} className="ml-3 mr-2 w-28" style={{ '--part': (s.size - RULES.gridMin) / (RULES.gridMax - RULES.gridMin) } as React.CSSProperties} />
            : cam && <Zoom cam={cam} />)}
          <IconButton title={s.mode === 'grid' ? 'Thumbnail size' : 'Zoom'} on={sizing} onClick={() => setSizing(!sizing)}><ZoomIn size={17} strokeWidth={1.8} /></IconButton>
          {s.mode === 'grid' && (
            <>
              <IconButton title="Layout" onClick={layoutMenu}><L size={17} strokeWidth={1.8} /></IconButton>
              <IconButton title="Sort" onClick={sortMenu}><ArrowDownWideNarrow size={17} strokeWidth={1.8} /></IconButton>
            </>
          )}
          {s.mode !== 'grid' && <IconButton title={s.wall ? 'Back to the start' : 'Fit to screen (Shift+1)'} onClick={() => stage.fit()}><Maximize size={15} strokeWidth={1.9} /></IconButton>}
          {s.mode === 'canvas' && <IconButton title="Reset the layout" onClick={() => askReset(() => stage.fit())}><RefreshCw size={15} strokeWidth={1.9} /></IconButton>}
          {s.mode === 'canvas' && s.undo && <IconButton title={`Undo (${mod}Z)`} onClick={undo}><Undo2 size={16} strokeWidth={1.9} /></IconButton>}
        </div>
      </div>
    </>
  );
}

function Zoom({ cam }: { cam: Camera }) {
  useCam(cam);
  const mid = (): [number, number] => [(useStore.getState().sidebar ? SIDEBAR / 2 : 0) + innerWidth / 2, innerHeight / 2];
  return (
    <>
      <IconButton title="Zoom out" onClick={() => cam.zoomBy(...mid(), 0.8)}><Minus size={14} /></IconButton>
      <input aria-label="Zoom" type="range" min={Math.log(cam.min)} max={Math.log(cam.max)} step={0.01} value={Math.log(cam.k)} onChange={(e) => cam.zoomTo(...mid(), Math.exp(+e.target.value))} className="w-24" style={{ '--part': Math.log(cam.k / cam.min) / Math.log(cam.max / cam.min) } as React.CSSProperties} />
      <IconButton title="Zoom in" onClick={() => cam.zoomBy(...mid(), 1.25)}><Plus size={14} /></IconButton>
      <button title="Actual size" onClick={() => cam.zoomSoft(...mid(), 1)} className="w-11 text-center text-small tabular-nums text-muted hover:text-fg">{Math.round(cam.k * 100)}%</button>
    </>
  );
}
