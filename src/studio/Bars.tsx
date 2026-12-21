/** Studio's bars: the tools on the left, the top with where you are, zoom, and the bar over what's chosen. */
import {
  ArrowLeft, ChevronDown, ChevronRight, Copy, LayoutDashboard, Pencil, Square, FileText, ListTodo, Spline, Folder, FolderOpen, Image, LayoutGrid, Library, Lock, LockOpen, Magnet, Maximize, Minus, MousePointer2, Plus,
  Redo2, Search, Send, Settings, StickyNote, Trash2, Type, Undo2,
} from 'lucide-react';
import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { backend } from '../backend';
import { configure, useStore } from '../store';
import { ICONS, type IconName } from './icons';
import { FindChips } from './Search';
import { GridTools, HeadsPop, ImageTools, PAINTS, Pop, Swatches, TagsPop, TextStyle } from './panels';
import { fit, placeImage, zoomAt } from './Canvas';
import { importPictures } from './Drawer';
import { FOLDER_COLORS, FONTS, INK, NOTE_COLORS, type El, type Font } from './model';
import { PlaceSwitch } from '../components/PlaceSwitch';
import { commit, duplicate, enter, newWorkspace, removeWorkspace, renameWorkspace, workspaces, patch, redo, remove, setTool, showStudio, toFront, toggleDrawer, toggleMagnet, undo, useStudio, type Tool } from './state';

const panel = 'rounded-[14px] bg-(--s-panel) shadow-(--s-float)';
const isMac = /Mac/.test(navigator.platform);
const mod = isMac ? '⌘' : 'Ctrl+';

function Btn({ on, title, onClick, children, big }: { on?: boolean; title: string; onClick: () => void; children: React.ReactNode; big?: boolean }) {
  return (
    <button
      title={title} aria-label={title} aria-pressed={on}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={onClick}
      className={`grid shrink-0 place-items-center rounded-[10px] transition-colors ${big ? 'size-11' : 'size-7'} ${on ? 'bg-(--s-ink) text-(--s-paper)' : 'text-(--s-soft) hover:bg-(--s-shade)/[0.05] hover:text-(--s-ink)'}`}
    >
      {children}
    </button>
  );
}

const TOOLS: { id: Tool; label: string; key: string; icon: typeof Type }[] = [
  { id: 'select', label: 'Select', key: 'V', icon: MousePointer2 },
  { id: 'note', label: 'Note', key: 'N', icon: StickyNote },
  { id: 'text', label: 'Text', key: 'T', icon: Type },
  { id: 'folder', label: 'Folder', key: 'F', icon: Folder },
  { id: 'image', label: 'Add pictures from your computer', key: 'P', icon: Image },
  { id: 'doc', label: 'Document', key: 'D', icon: FileText },
  { id: 'grid', label: 'Grid', key: 'G', icon: LayoutGrid },
  { id: 'todo', label: 'To-do list', key: 'L', icon: ListTodo },
  { id: 'arrow', label: 'Arrow: drag from one thing to another', key: 'C', icon: Spline },
];

export function Rail() {
  const { tool, magnet, drawer } = useStudio(useShallow((s) => ({ tool: s.tool, magnet: s.magnet, drawer: s.drawer })));
  return (
    <div className={`${panel} absolute left-4 top-1/2 z-20 flex -translate-y-1/2 flex-col items-center gap-1.5 p-2`} onPointerDown={(e) => e.stopPropagation()}>
      {TOOLS.map((t) => (
        <Btn big key={t.id} title={`${t.label} (${t.key})`} on={t.id !== 'image' && tool === t.id}
          onClick={() => (t.id === 'image' ? void importPictures() : setTool(tool === t.id ? 'select' : t.id))}>
          <t.icon size={20} strokeWidth={1.6} />
        </Btn>
      ))}
      <div className="my-1 h-px w-7 bg-(--s-shade)/10" />
      <Btn big title={magnet ? 'Magnetic: things line up and lie side by side. Click to let them stack (M). Hold ⌥ to stack just once.' : 'Free: things can stack. Click to make them magnetic (M)'} on={magnet} onClick={toggleMagnet}>
        <Magnet size={20} strokeWidth={1.6} />
      </Btn>
    </div>
  );
}

/** Switching between workspaces, and making, renaming and deleting them. */
function workspaceMenu(e: React.MouseEvent, now: string) {
  const r = e.currentTarget.getBoundingClientRect(), d = useStudio.getState().doc, all = workspaces(d), here = useStudio.getState().space;
  const name = d.spaces[now]?.name ?? 'Workspace';
  useStore.setState({ menu: { x: r.left, y: r.bottom + 6, width: 230, entries: [
    ...all.map((w) => ({ label: w.name, icon: w.id === now ? LayoutDashboard : Square, checked: w.id === now, run: () => { if (w.id !== here) enter(w.id); } })),
    { sep: true },
    { label: 'New workspace…', icon: Plus, run: () => useStore.setState({ confirm: { title: 'New workspace', body: 'A fresh canvas of its own, with its own folders.', action: 'Make it', input: `Workspace ${all.length + 1}`, run: (t) => newWorkspace(t ?? '') } }) },
    { label: `Rename “${name}”…`, icon: Pencil, run: () => useStore.setState({ confirm: { title: 'Rename workspace', body: '', action: 'Rename', input: name, run: (t) => renameWorkspace(now, t ?? '') } }) },
    { label: `Delete “${name}”…`, icon: Trash2, danger: true, disabled: all.length < 2, run: () => useStore.setState({ confirm: { title: `Delete “${name}”?`, body: 'Everything on it goes too, with its folders. Pictures stay in your library. You can undo this.', action: 'Delete', run: () => removeWorkspace(now) } }) },
  ] } });
}

export function TopBar() {
  const { doc, space, saving, past, future, drawer } = useStudio(useShallow((s) => ({ doc: s.doc, space: s.space, saving: s.saving, past: s.past.length, future: s.future.length, drawer: s.drawer })));
  const library = useStore((s) => s.info?.libraryName || 'Library');
  const path: { id: string; name: string }[] = [];
  for (let sp = doc.spaces[space]; sp; sp = sp.parent ? doc.spaces[sp.parent] : (undefined as never)) path.unshift({ id: sp.id, name: sp.name });
  return (
    <div data-tauri-drag-region className="absolute inset-x-0 top-0 z-30 flex h-12 items-center gap-3 border-b border-(--s-shade)/[0.06] bg-(--s-panel)/90 pl-[84px] pr-3 backdrop-blur" onPointerDown={(e) => e.stopPropagation()}>
      <div className="absolute left-1/2 top-[6px] -translate-x-1/2"><PlaceSwitch on="canvas" /></div>
      <nav className="flex min-w-0 max-w-[calc(50%-180px)] items-center gap-1 text-[14px]">
        {path.map((p, i) => (
          <span key={p.id} className="flex min-w-0 items-center gap-1">
            {i ? <ChevronRight size={14} className="text-(--s-shade)/30" /> : null}
            {i === 0 ? (
              <button title="Workspaces" className={`flex min-w-0 items-center gap-1 rounded-[8px] px-1.5 py-0.5 font-medium hover:bg-(--s-shade)/[0.05] ${path.length === 1 ? 'text-(--s-ink)' : 'text-(--s-muted) hover:text-(--s-ink)'}`} onClick={(e) => workspaceMenu(e, p.id)}>
                <span className="truncate">{p.name}</span><ChevronDown size={14} className="shrink-0 opacity-60" />
              </button>
            ) : (
              <button className={`truncate rounded px-1 ${i === path.length - 1 ? 'text-(--s-ink)' : 'text-(--s-muted) hover:text-(--s-ink)'}`} onClick={() => enter(p.id)}>{p.name}</button>
            )}
          </span>
        ))}
      </nav>
      <div data-tauri-drag-region className="flex-1 self-stretch" />
      <span className="flex items-center gap-1.5 text-[12px] text-(--s-muted)">
        <span className={`size-1.5 rounded-full ${saving === 'failed' ? 'bg-red-500' : saving === 'saving' ? 'bg-(--s-shade)/25' : 'bg-emerald-500'}`} />
        {saving === 'failed' ? "Couldn't save" : saving === 'saving' ? 'Saving…' : 'Saved'}
      </span>
      <FindChips />
      <Btn title={`Find anything (${mod}F)`} onClick={() => dispatchEvent(new Event('studio-search'))}><Search size={17} strokeWidth={1.7} /></Btn>
      <Btn title={`Undo (${mod}Z)`} onClick={undo}><Undo2 size={17} strokeWidth={1.7} className={past ? '' : 'opacity-30'} /></Btn>
      <Btn title={`Redo (⇧${mod}Z)`} onClick={redo}><Redo2 size={17} strokeWidth={1.7} className={future ? '' : 'opacity-30'} /></Btn>
      <button title={`The library at the side, to drag from: ${library} (I)`} onClick={() => toggleDrawer()} className={`grid size-8 ${drawer ? 'bg-(--s-shade)/[0.09]' : ''} place-items-center rounded-[10px] hover:bg-(--s-shade)/[0.05]`}>
        <img src="/silo.png" alt="" className="size-[18px] rounded-[5px]" />
      </button>
      <Btn title={`Settings (${mod},)`} onClick={() => configure('general')}><Settings size={17} strokeWidth={1.7} /></Btn>
    </div>
  );
}

export function ZoomBox() {
  const k = useStudio((s) => s.cam.k);
  const mid = () => { const b = document.querySelector('[data-studio-stage]')!.getBoundingClientRect(); return [b.width / 2, b.height / 2] as const; };
  return (
    <div className={`${panel} absolute bottom-4 right-4 z-20 flex items-center gap-1 p-1`} onPointerDown={(e) => e.stopPropagation()}>
      <Btn title="Zoom out" onClick={() => zoomAt(k / 1.25, ...mid())}><Minus size={16} /></Btn>
      <button className="w-12 text-center text-[12px] tabular-nums text-(--s-soft)" title="Back to 100%" onClick={() => zoomAt(1, ...mid())}>{Math.round(k * 100)}%</button>
      <Btn title="Zoom in" onClick={() => zoomAt(k * 1.25, ...mid())}><Plus size={16} /></Btn>
      <Btn title={`Show everything (${mod}0)`} onClick={() => fit(document.querySelector('[data-studio-stage]')!.getBoundingClientRect())}><Maximize size={15} /></Btn>
    </div>
  );
}

/** One circle in the colour it is now; its other colours open from it. */
function Dots({ colors, now, onPick, paint }: { colors: string[]; now?: string; onPick: (c: string) => void; paint?: (c: string, i: number) => string }) {
  const [open, setOpen] = useState(false);
  const show = (c: string) => (paint ? paint(c, colors.indexOf(c)) : c);
  const cur = now && colors.includes(now) ? now : colors[0];
  return (
    <div className="relative px-0.5">
      <button title="Colour" onClick={() => setOpen(!open)} className="grid size-7 place-items-center rounded-[8px] hover:bg-(--s-shade)/[0.05]">
        <span className="size-4 rounded-full ring-1 ring-(--s-shade)/20" style={{ background: show(cur) }} />
      </button>
      {open ? (
        <div className="absolute left-1/2 top-full mt-2 flex -translate-x-1/2 gap-1.5 rounded-[12px] bg-(--s-panel) p-2 shadow-(--s-float)">
          {colors.map((c) => (
            <button key={c} title={c} onClick={() => { onPick(c); setOpen(false); }}
              className={`size-5 rounded-full ring-1 ring-(--s-shade)/15 ${cur === c ? 'outline outline-2 outline-offset-1 outline-(--s-ink)' : ''}`} style={{ background: show(c) }} />
          ))}
        </div>
      ) : null}
    </div>
  );
}
const Sep = () => <div className="mx-0.5 h-4 w-px bg-(--s-shade)/10" />;

/** A folder's look: a folder or a card, an icon on it, or a picture from the library instead. */
function FolderLook({ e }: { e: El }) {
  const [open, setOpen] = useState(false);
  const items = useStore((s) => s.items);
  const recent = Object.values(items).filter((i) => !i.trashed).sort((a, b) => b.addedAt - a.addedAt).slice(0, 24);
  const seg = (on: boolean) => `h-7 flex-1 rounded-[7px] text-[12px] ${on ? 'bg-(--s-panel) text-(--s-ink) shadow-(--s-edge)' : 'text-(--s-soft)'}`;
  return (
    <div className="relative">
      <button className="h-7 rounded-[8px] px-1.5 text-[12px] text-(--s-soft) hover:bg-(--s-shade)/[0.05]" onClick={() => setOpen(!open)}>Look</button>
      {open ? (
        <div className="absolute left-1/2 top-full mt-2 w-[264px] -translate-x-1/2 rounded-[12px] bg-(--s-panel) p-3 text-left shadow-(--s-float)">
          <div className="flex gap-1 rounded-[9px] bg-(--s-shade)/[0.06] p-0.5">
            <button className={seg(e.look !== 'card')} onClick={() => patch([e.id], { look: 'folder', w: Math.max(e.w, e.h), h: Math.max(e.w, e.h) })}>Folder</button>
            <button className={seg(e.look === 'card')} onClick={() => patch([e.id], { look: 'card', ...(e.in ? {} : { w: Math.max(e.w, 220), h: Math.min(e.h, 96) }) })}>Card</button>
          </div>
          <p className="mb-1.5 mt-3 text-[11px] font-medium text-(--s-muted)">Icon</p>
          <div className="grid grid-cols-7 gap-1">
            <button title="No icon" onClick={() => patch([e.id], { icon: undefined })} className={`grid size-7 place-items-center rounded-[7px] text-[11px] text-(--s-muted) hover:bg-(--s-shade)/[0.06] ${!e.icon ? 'bg-(--s-shade)/[0.08]' : ''}`}>–</button>
            {(Object.keys(ICONS) as IconName[]).map((k) => { const I = ICONS[k]; return (
              <button key={k} title={k} onClick={() => patch([e.id], { icon: k, cover: undefined })} className={`grid size-7 place-items-center rounded-[7px] text-(--s-soft) hover:bg-(--s-shade)/[0.06] ${e.icon === k ? 'bg-(--s-shade)/[0.08] text-(--s-ink)' : ''}`}><I size={15} strokeWidth={1.7} /></button>
            ); })}
          </div>
          <p className="mb-1.5 mt-3 text-[11px] font-medium text-(--s-muted)">Picture</p>
          <div data-scroll className="grid max-h-[156px] grid-cols-6 gap-1 overflow-y-auto">
            <button title="No picture" onClick={() => patch([e.id], { cover: undefined })} className={`grid aspect-square place-items-center rounded-[5px] text-[11px] text-(--s-muted) hover:bg-(--s-shade)/[0.06] ${!e.cover ? 'bg-(--s-shade)/[0.08]' : ''}`}>–</button>
            {recent.map((i) => (
              <button key={i.id} title={i.name} onClick={() => patch([e.id], { cover: i.id, icon: undefined })} className={`aspect-square overflow-hidden rounded-[5px] ${e.cover === i.id ? 'outline outline-2 outline-(--s-select)' : ''}`}>
                <img src={backend.url(i.id, 'thumb')} alt="" className="h-full w-full object-cover" />
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** A swatch's style: a paint chip, all colour, a circle or a wide strip; each with the size that suits it. */
function SwatchStyle({ e }: { e: El }) {
  const [open, setOpen] = useState(false);
  const now = e.chip ?? 'chip';
  const kinds = [
    { id: 'chip', label: 'Chip', size: { w: 150, h: 150 }, icon: <span className="flex h-5 w-4 flex-col overflow-hidden rounded-[2px] ring-1 ring-(--s-shade)/20"><span className="flex-1 bg-current" /><span className="h-1.5 bg-(--s-card)" /></span> },
    { id: 'fill', label: 'Colour', size: { w: 150, h: 150 }, icon: <span className="h-5 w-4 rounded-[2px] bg-current" /> },
    { id: 'circle', label: 'Circle', size: { w: 130, h: 174 }, icon: <span className="size-4 rounded-full bg-current" /> },
    { id: 'wide', label: 'Wide', size: { w: 250, h: 80 }, icon: <span className="flex h-3 w-6 overflow-hidden rounded-[2px] ring-1 ring-(--s-shade)/20"><span className="w-2.5 bg-current" /><span className="flex-1 bg-(--s-card)" /></span> },
  ] as const;
  return (
    <div className="relative">
      <button className="h-7 rounded-[8px] px-1.5 text-[12px] text-(--s-soft) hover:bg-(--s-shade)/[0.05]" onClick={() => setOpen(!open)}>Style</button>
      {open ? (
        <div className="absolute left-1/2 top-full mt-2 flex -translate-x-1/2 gap-1 rounded-[12px] bg-(--s-panel) p-1.5 shadow-(--s-float)">
          {kinds.map((k) => (
            <button key={k.id} onClick={() => { patch([e.id], e.in ? { chip: k.id } : { chip: k.id, ...k.size }); setOpen(false); }}
              className={`flex w-14 flex-col items-center gap-1 rounded-[8px] py-1.5 text-[11px] ${now === k.id ? 'bg-(--s-shade)/[0.07] text-(--s-ink)' : 'text-(--s-soft) hover:bg-(--s-shade)/[0.04]'}`} style={{ color: now === k.id ? undefined : undefined }}>
              <span className="grid h-5 place-items-center" style={{ color: e.color }}>{k.icon}</span>{k.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** Over what's chosen: what can be done to it. */
export function SelectionBar({ at }: { at: { x: number; y: number; bottom: number } }) {
  const all = useStudio((s) => s.doc.els), selection = useStudio((s) => s.selection), cropping = useStudio((s) => s.cropping);
  const els = selection.map((id) => all[id]).filter(Boolean);
  if (!els.length) return null;
  const one = els.length === 1 ? els[0] : null, ids = els.map((e) => e.id), locked = els.every((e) => e.locked);
  const below = at.y < 120;
  return (
    <div
      className={`${panel} absolute z-[25] flex -translate-x-1/2 items-center gap-0 rounded-[11px] p-0.5`}
      style={{ left: at.x, top: below ? at.bottom + 12 : at.y - 44 }}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      {one?.kind === 'note' ? <><Dots colors={NOTE_COLORS} paint={(_, i) => `var(--s-note-${i})`} now={one.color ?? NOTE_COLORS[0]} onPick={(c) => patch(ids, { color: c })} /><Sep /></> : null}
      {one?.kind === 'folder' ? (
        <>
          <Dots colors={FOLDER_COLORS} now={one.color} onPick={(c) => patch(ids, { color: c })} />
          <Sep />
          <FolderLook e={one} />
          <Btn title="Open" onClick={() => one.open && enter(one.open)}><FolderOpen size={14} strokeWidth={1.7} /></Btn>
          <button className="h-8 rounded-[8px] px-1.5 text-[12px] text-(--s-soft) hover:bg-(--s-shade)/[0.05]" onClick={() => useStudio.setState({ editing: one.id })}>Rename</button>
          <Sep />
        </>
      ) : null}
      {one?.kind === 'doc' ? (
        <>
          <button className="h-7 rounded-[8px] px-1.5 text-[12px] text-(--s-soft) hover:bg-(--s-shade)/[0.05]" onClick={() => useStudio.setState({ writing: one.id })}>Open</button>
          <button className="h-7 rounded-[8px] px-1.5 text-[12px] text-(--s-soft) hover:bg-(--s-shade)/[0.05]" title="Show it as an icon, or as a page with its start on it"
            onClick={() => patch(ids, one.page ? { page: false, ...(one.in ? {} : { w: 150, h: 150 }) } : { page: true, ...(one.in ? {} : { w: 200, h: 260 }) })}>{one.page ? 'Icon' : 'Page'}</button>
          <Sep />
        </>
      ) : null}
      {one?.kind === 'arrow' ? (
        <>
          <Dots colors={INK} paint={(c, i) => (i ? c : 'var(--s-ink)')} now={one.color ?? INK[0]} onPick={(c) => patch(ids, { color: c })} />
          <button className="h-7 rounded-[8px] px-1.5 text-[12px] text-(--s-soft) hover:bg-(--s-shade)/[0.05]" onClick={() => patch(ids, { dash: !one.dash })}>{one.dash ? 'Solid' : 'Dashed'}</button>
          {one.bend ? <button className="h-7 rounded-[8px] px-1.5 text-[12px] text-(--s-soft) hover:bg-(--s-shade)/[0.05]" onClick={() => patch(ids, { bend: 0 })}>Straighten</button> : null}
          <Sep />
        </>
      ) : null}
      {one?.kind === 'swatch' ? (
        <>
          <label title="Change the colour" className="relative grid size-7 cursor-pointer place-items-center rounded-[8px] hover:bg-(--s-shade)/[0.05]">
            <span className="size-4 rounded-full ring-1 ring-(--s-shade)/20" style={{ background: one.color }} />
            <input type="color" value={one.color ?? '#000000'} onChange={(ev) => patch(ids, { color: ev.target.value })} className="absolute inset-0 cursor-pointer opacity-0" />
          </label>
          <SwatchStyle e={one} />
          <button className="h-7 rounded-[8px] px-1.5 text-[12px] tabular-nums text-(--s-soft) hover:bg-(--s-shade)/[0.05]" title="Copy" onClick={() => { void navigator.clipboard.writeText((one.color ?? '').toUpperCase()).catch(() => {}); useStore.setState({ toast: `Copied ${(one.color ?? '').toUpperCase()}` }); }}>{(one.color ?? '').toUpperCase()}</button>
          <Sep />
        </>
      ) : null}
      {one?.kind === 'text' ? (
        <>
          {(['sans', 'serif', 'hand'] as Font[]).map((f) => (
            <button key={f} title={{ sans: 'Plain', serif: 'Serif', hand: 'Handwritten' }[f]} onClick={() => patch(ids, { font: f })}
              className={`h-7 rounded-[8px] px-1.5 text-[14px] ${one.font === f || (!one.font && f === 'sans') ? 'bg-(--s-shade)/[0.07] text-(--s-ink)' : 'text-(--s-soft) hover:bg-(--s-shade)/[0.05]'}`} style={{ fontFamily: FONTS[f] }}>Aa</button>
          ))}
          <Sep />
          <Btn title="Smaller" onClick={() => patch(ids, (e) => ({ size: Math.max(10, Math.round((e.size ?? 28) / 1.15)) }))}><Minus size={14} /></Btn>
          <span className="w-7 text-center text-[12px] tabular-nums text-(--s-soft)">{Math.round(one.size ?? 28)}</span>
          <Btn title="Bigger" onClick={() => patch(ids, (e) => ({ size: Math.min(240, Math.round((e.size ?? 28) * 1.15)) }))}><Plus size={14} /></Btn>
          <Sep />
          <Dots colors={INK} paint={(c, i) => (i ? c : 'var(--s-ink)')} now={one.color ?? INK[0]} onPick={(c) => patch(ids, { color: c })} />
          <Sep />
        </>
      ) : null}
      {one?.kind === 'grid' ? (
        <>
          <button className="h-7 rounded-[8px] px-1.5 text-[12px] text-(--s-soft) hover:bg-(--s-shade)/[0.05]" onClick={() => (one.title == null ? patch(ids, { title: '' }) : null, useStudio.setState({ editing: one.id }))}>Heading</button>
          {one.title != null ? <button className="h-7 rounded-[8px] px-1.5 text-[12px] text-(--s-soft) hover:bg-(--s-shade)/[0.05]" onClick={() => patch(ids, { title: undefined })}>No heading</button> : null}
          <GridTools e={one} />
          <Sep />
        </>
      ) : null}
      {one?.kind === 'image' && one.item ? (
        <>
          {cropping !== one.id ? <button className="h-7 rounded-[8px] px-1.5 text-[12px] text-(--s-soft) hover:bg-(--s-shade)/[0.05]" onClick={() => useStudio.setState({ viewing: one.item! })}>Colours</button> : null}
          <ImageTools e={one} /><Sep />
        </>
      ) : null}
      {one?.kind === 'todo' || one?.kind === 'doc' ? <><Pop label={<span className="block size-4 rounded-full ring-1 ring-(--s-shade)/20" style={{ background: one.color ?? 'var(--s-card)' }} />} title="Colour"><Swatches none colors={PAINTS} now={one.color} pick={(c) => patch(ids, { color: c })} /></Pop><Sep /></> : null}
      {one?.kind === 'text' ? <><TextStyle e={one} /><Sep /></> : null}
      {one?.kind === 'arrow' ? <><HeadsPop e={one} /><Sep /></> : null}
      {one && one.kind !== 'arrow' && cropping !== one.id ? <><TagsPop e={one} /><Sep /></> : null}
      <Btn title={locked ? 'Unlock' : 'Lock in place'} onClick={() => patch(ids, { locked: !locked })}>{locked ? <Lock size={14} strokeWidth={1.7} /> : <LockOpen size={14} strokeWidth={1.7} />}</Btn>
      {!els.some((e) => e.in) ? <Btn title="Bring to front" onClick={() => toFront(ids)}><span className="text-[13px]">⤒</span></Btn> : null}
      <Btn title={`Duplicate (${mod}D)`} onClick={() => duplicate(ids)}><Copy size={14} strokeWidth={1.7} /></Btn>
      <Btn title="Delete (⌫)" onClick={() => remove(ids)}><Trash2 size={14} strokeWidth={1.7} /></Btn>
    </div>
  );
}

/** In the library: the way back, and what's chosen or open sent over to Studio. */
export function BackToStudio() {
  const sel = useStore((s) => s.selection), items = useStore((s) => s.items), preview = useStore((s) => s.preview);
  const ids = preview ? [preview] : sel.filter((id) => items[id]);
  if (!ids.length) return null;
  return (
    <div className="pointer-events-none fixed bottom-5 z-[48] flex justify-center" style={{ left: 'var(--left, 0px)', right: 'var(--right, 0px)' }}>
      <button title="Put on the canvas and go there. Hold ⌥ to stay in the library." onClick={(e) => sendToStudio(ids, e.altKey)} className="pointer-events-auto flex h-11 items-center gap-2 rounded-full bg-[#e0b23c] px-5 text-[14px] font-semibold text-[#2b2a29] shadow-[0_8px_30px_rgb(0_0_0/0.35)] transition-transform hover:scale-[1.03] active:scale-[0.98]">
        <Send size={16} strokeWidth={2.2} />Put {ids.length > 1 ? `${ids.length} pictures` : 'picture'} on the canvas
      </button>
    </div>
  );
}

/** Pictures from the library onto the middle of the Studio space that's open, chosen there, side by side. */
export function sendToStudio(ids: string[], stay: boolean) {
  const items = useStore.getState().items, s = useStudio.getState(), c = s.cam;
  const mid = { x: (innerWidth / 2 - c.x) / c.k, y: ((innerHeight - 48) / 2 - c.y) / c.k };
  let doc = s.doc, x = mid.x;
  const made: string[] = [];
  for (const id of ids) {
    if (!items[id]) continue;
    const r = placeImage(items[id], { x, y: mid.y }, doc);
    doc = r.next; made.push(r.id);
    x += 60;
  }
  if (!made.length) return;
  commit(doc, { selection: made, tool: 'select' });
  if (stay) useStore.setState({ toast: `Put ${made.length} on the canvas` });
  else { useStore.setState({ preview: null }); showStudio(true); }
}
