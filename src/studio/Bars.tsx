/** Studio's bars: the tools on the left, the top with where you are, zoom, and the bar over what's chosen. */
import {
  ArrowLeft, Bold, BookOpenText, Check, ExternalLink, Link2, Quote, Shapes, ChevronDown, ChevronRight, Copy, Expand, Heading, Palette, PenLine, Pencil, FileText, ListTodo, Spline, Folder, FolderOpen, Image, LayoutGrid, Library, Lock, LockOpen, Magnet, Maximize, Minus, MousePointer2, Plus,
  Redo2, Search, Send, Settings, StickyNote, Trash2, Type, Undo2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { backend } from '../backend';
import { configure, useStore } from '../store';
import { ICONS, type IconName } from './icons';
import { FindChips } from './Search';
import { Float, GridTools, HeadsPop, ImageTools, PAINTS, Pop, Swatches, TagsPop, TextStyle } from './panels';
import { fit, openPicture, placeImage, zoomAt } from './Canvas';
import { importPictures } from './Drawer';
import { FOLDER_COLORS, FONTS, INK, LINK_COLORS, NOTE_COLORS, WORKSPACE_COLORS, type El, type Font } from './model';
import { askNewWorkspace } from './NewWorkspace';
import { openLibraryMenu } from '../components/menus';
import { PlaceSwitch } from '../components/PlaceSwitch';
import { colourWorkspace, dotOf, commit, duplicate, enter, newWorkspace, removeWorkspace, renameWorkspace, workspaces, patch, redo, remove, setTool, showStudio, toFront, toggleDrawer, toggleMagnet, undo, useStudio, type Tool } from './state';

const panel = 'rounded-[14px] bg-(--s-panel) shadow-(--s-float)';
const isMac = /Mac/.test(navigator.platform);
const mod = isMac ? '⌘' : 'Ctrl+';

function Btn({ on, title, onClick, children, big, word, tight }: { on?: boolean; title: string; onClick: () => void; children: React.ReactNode; big?: boolean; word?: string; tight?: boolean }) {
  return (
    <button
      title={title} aria-label={title} aria-pressed={on}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={onClick}
      className={`${word ? 'flex h-9 items-center gap-1.5 px-3 text-[13px]' : `grid place-items-center ${big ? 'size-11' : tight ? 'size-7' : 'size-9'}`} shrink-0 ${big ? 'rounded-[10px]' : 'rounded-[11px]'} transition-colors ${on ? (big ? 'bg-(--s-ink) text-(--s-paper)' : 'bg-(--s-shade)/[0.1] text-(--s-ink)') : 'text-(--s-soft) hover:bg-(--s-shade)/[0.05] hover:text-(--s-ink)'}`}
    >
      {children}{word}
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

/** Tools used less often, kept out of the way: they open beside the toolbar. */
const EXTRAS: { id: Tool; label: string; key: string; icon: typeof Type }[] = [
  { id: 'quote', label: 'Quote', key: 'Q', icon: Quote },
  { id: 'link', label: 'Link', key: 'K', icon: Link2 },
  { id: 'swatch', label: 'Colour', key: 'S', icon: Palette },
];
function More({ tool }: { tool: Tool }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const picked = EXTRAS.find((x) => x.id === tool);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    addEventListener('pointerdown', away, true);
    return () => removeEventListener('pointerdown', away, true);
  }, [open]);
  const Icon = picked?.icon ?? Shapes;
  return (
    <div ref={ref} className="relative">
      <Btn big title={picked ? `${picked.label} (${picked.key}) · more tools` : 'More tools: quote, link, colour'} on={!!picked || open} onClick={() => setOpen(!open)}><Icon size={20} strokeWidth={1.6} /></Btn>
      {open ? (
        <div className={`${panel} absolute left-full top-1/2 ml-3 flex -translate-y-1/2 flex-col gap-0.5 p-1.5`}>
          {EXTRAS.map((x) => (
            <button key={x.id} onClick={() => { setTool(x.id); setOpen(false); }}
              className={`flex h-9 items-center gap-2.5 rounded-[10px] pl-2.5 pr-3 text-[13px] ${tool === x.id ? 'bg-(--s-shade)/[0.1] text-(--s-ink)' : 'text-(--s-soft) hover:bg-(--s-shade)/[0.05] hover:text-(--s-ink)'}`}>
              <x.icon size={17} strokeWidth={1.7} /><span className="flex-1 text-left">{x.label}</span><kbd className="font-sans text-[11px] text-(--s-muted)">{x.key}</kbd>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function Rail() {
  const { tool, magnet, drawer } = useStudio(useShallow((s) => ({ tool: s.tool, magnet: s.magnet, drawer: s.drawer })));
  return (
    <div className={`${panel} absolute left-4 top-1/2 z-30 flex flex-col items-center gap-1.5 p-2 [transform:translate3d(0,-50%,0)] [will-change:transform]`} onPointerDown={(e) => e.stopPropagation()}>
      {TOOLS.map((t) => (
        <Btn big key={t.id} title={`${t.label} (${t.key})`} on={t.id !== 'image' && tool === t.id}
          onClick={() => (t.id === 'image' ? void importPictures() : setTool(tool === t.id ? 'select' : t.id))}>
          <t.icon size={20} strokeWidth={1.6} />
        </Btn>
      ))}
      <More tool={tool} />
      <div className="my-1 h-px w-7 bg-(--s-shade)/10" />
      <Btn big title={magnet ? `Magnetic: things line up and lie side by side. Click to let them stack (M or ${mod}U). Hold ⌥ to stack just once.` : `Free: things can stack. Click to make them magnetic (M or ${mod}U)`} on={magnet} onClick={toggleMagnet}>
        <Magnet size={20} strokeWidth={1.6} />
      </Btn>
    </div>
  );
}

const COLOUR_NAMES = ['Yellow', 'Blue', 'Green', 'Coral', 'Purple', 'Teal', 'Peach'];
/** A workspace's coloured dot, as a menu icon. */
const dots = new Map<string, React.ComponentType<{ size?: number; className?: string }>>();
function dot(c: string) {
  if (!dots.has(c)) dots.set(c, () => <span className="grid size-4 place-items-center"><span className="size-2.5 rounded-full" style={{ background: c }} /></span>);
  return dots.get(c)!;
}

/** Switching between workspaces, and making, renaming and deleting them. */
function workspaceMenu(e: React.MouseEvent, now: string) {
  const r = e.currentTarget.getBoundingClientRect();
  useStore.setState({ menu: { x: r.left, y: r.bottom + 6, width: 280, entries: [], panel: () => <WorkspacePanel now={now} /> } });
}

/** The workspaces: pick one; a pencil beside each opens its colour, name and delete, right there. */
function WorkspacePanel({ now }: { now: string }) {
  const doc = useStudio((s) => s.doc), here = useStudio((s) => s.space);
  const [edit, setEdit] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [sure, setSure] = useState(false);
  const all = workspaces(doc), close = () => useStore.setState({ menu: null });
  const open = (id: string) => { setEdit(edit === id ? null : id); setName(doc.spaces[id]?.name ?? ''); setSure(false); };
  const keep = () => { if (edit && name.trim() && name.trim() !== doc.spaces[edit]?.name) renameWorkspace(edit, name); };
  const lib = useStore((x) => x.info?.libraryName || 'Library');
  return (
    <div className="flex flex-col gap-0.5 p-0.5">
      <button title="Each library has its own pictures, boards and workspaces. Switch, or make one in a cloud folder." onClick={(ev) => { const r = ev.currentTarget.getBoundingClientRect(); openLibraryMenu({ x: r.left, y: r.bottom + 4, width: 260 }); }}
        className="mb-1 flex h-9 items-center gap-2 rounded-[10px] px-2.5 text-left text-[12px] text-muted hover:bg-[var(--pill-on)] hover:text-fg">
        <Library size={14} strokeWidth={1.8} className="shrink-0" /><span className="shrink-0">Library</span>
        <span className="min-w-0 flex-1 truncate text-right font-medium text-fg">{lib}</span><ChevronDown size={13} className="shrink-0 opacity-60" />
      </button>
      <div className="mb-1 h-px bg-[var(--line)]" />
      {all.map((w) => (
        <div key={w.id} className={`rounded-[10px] ${edit === w.id ? 'bg-[var(--pill)]' : ''}`}>
          <div className="group flex h-9 items-center rounded-[10px] hover:bg-[var(--pill-on)]">
            <button className="flex h-full min-w-0 flex-1 items-center gap-2.5 pl-2.5 text-left text-[14px]" onClick={() => { if (w.id !== here) enter(w.id); close(); }}>
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: dotOf(doc, w.id) }} />
              <span className={`truncate ${w.id === now ? 'font-semibold' : ''}`}>{w.name}</span>
              {w.id === now && edit !== w.id ? <span className="ml-auto shrink-0 text-[11px] text-muted">open</span> : null}
            </button>
            {edit === w.id ? (
              // while changing it: a clear button that keeps the changes
              <button title="Done: keep the changes (Enter)" aria-label="Done" onMouseDown={(ev) => ev.preventDefault()} onClick={() => { keep(); setEdit(null); }}
                className="mx-1 flex h-7 shrink-0 items-center gap-1 rounded-[8px] bg-accent px-2.5 text-[12px] font-medium text-white hover:brightness-110">
                <Check size={13} strokeWidth={2.4} />Done
              </button>
            ) : (
              <button title={`Colour, name or delete “${w.name}”`} aria-label={`Change ${w.name}`} onClick={() => open(w.id)}
                className="mx-1 grid size-7 shrink-0 place-items-center rounded-[8px] opacity-0 hover:bg-[var(--pill-on)] hover:!opacity-100 group-hover:opacity-60">
                <Pencil size={14} strokeWidth={1.9} />
              </button>
            )}
          </div>
          {edit === w.id ? (
            <div className="flex flex-col gap-2.5 px-2.5 pb-2.5 pt-1">
              <input autoFocus value={name} onChange={(ev) => setName(ev.target.value)} onBlur={keep} onFocus={(ev) => ev.currentTarget.select()}
                onKeyDown={(ev) => { ev.stopPropagation(); if (ev.key === 'Enter') { keep(); setEdit(null); } if (ev.key === 'Escape') setEdit(null); }}
                className="h-8 w-full rounded-[8px] bg-[var(--field)] px-2.5 text-[13px] outline-none ring-1 ring-[var(--line)] focus:ring-ring" />
              <div className="flex items-center justify-between">
                {WORKSPACE_COLORS.map((c, i) => (
                  <button key={c} title={COLOUR_NAMES[i]} aria-label={COLOUR_NAMES[i]} onClick={() => colourWorkspace(w.id, c)}
                    className="grid size-7 place-items-center rounded-full hover:bg-[var(--pill-on)]">
                    <span className={`size-4 rounded-full ${dotOf(doc, w.id) === c ? 'ring-2 ring-[var(--fg)] ring-offset-2 ring-offset-[var(--side-solid)]' : ''}`} style={{ background: c }} />
                  </button>
                ))}
              </div>
              {all.length > 1 ? (
                sure ? (
                  <div className="flex items-center gap-2 text-[12px]">
                    <span className="flex-1 text-muted">Everything on it goes too.</span>
                    <button className="h-7 rounded-[8px] px-2.5 hover:bg-[var(--pill-on)]" onClick={() => setSure(false)}>Keep</button>
                    <button className="h-7 rounded-[8px] bg-danger px-2.5 font-medium text-white" onClick={() => { removeWorkspace(w.id); setEdit(null); }}>Delete</button>
                  </div>
                ) : (
                  <button className="flex h-7 items-center gap-1.5 self-start rounded-[8px] px-1.5 text-[12px] text-danger hover:bg-danger/10" onClick={() => setSure(true)}><Trash2 size={13} />Delete workspace</button>
                )
              ) : null}
            </div>
          ) : null}
        </div>
      ))}
      <div className="my-1 h-px bg-[var(--line)]" />
      <button className="flex h-9 items-center gap-2.5 rounded-[10px] px-2.5 text-left text-[14px] hover:bg-[var(--pill-on)]" onClick={() => { close(); askNewWorkspace(); }}>
        <Plus size={15} strokeWidth={1.9} className="opacity-80" />New workspace…
      </button>
    </div>
  );
}

export function TopBar() {
  const { doc, space, saving, past, future, drawer } = useStudio(useShallow((s) => ({ doc: s.doc, space: s.space, saving: s.saving, past: s.past.length, future: s.future.length, drawer: s.drawer })));
  const library = useStore((s) => s.info?.libraryName || 'Library');
  const path: { id: string; name: string }[] = [];
  for (let sp = doc.spaces[space]; sp; sp = sp.parent ? doc.spaces[sp.parent] : (undefined as never)) path.unshift({ id: sp.id, name: sp.name });
  return (
    <div data-tauri-drag-region className="absolute inset-x-0 top-0 z-30 flex h-12 items-center gap-3 bg-(--s-panel)/90 shadow-[0_1px_0_rgb(0_0_0/0.06),0_6px_18px_-8px_rgb(0_0_0/0.35)] pr-3 backdrop-blur [transform:translateZ(0)]" style={{ paddingLeft: isMac ? 102 : 14 }} onPointerDown={(e) => e.stopPropagation()}>
      <div className="absolute left-1/2 top-[6px] -translate-x-1/2"><PlaceSwitch on="canvas" /></div>
      <button title="Workspaces" aria-haspopup="menu" onClick={(e) => workspaceMenu(e, path[0].id)} className="group flex h-8 min-w-0 max-w-[200px] shrink-0 items-center gap-2 rounded-[10px] pl-2 pr-1.5 text-[14px] font-medium text-(--s-ink) hover:bg-(--s-shade)/[0.07]">
        <span className="size-2.5 shrink-0 rounded-full" style={{ background: dotOf(doc, path[0].id) }} />
        <span className="truncate">{path[0].name}</span>
        <ChevronDown size={14} className="shrink-0 text-(--s-muted) group-hover:text-(--s-ink)" />
      </button>
      <span className="h-5 w-px shrink-0 bg-(--s-shade)/[0.12]" />
      <nav className="flex min-w-0 max-w-[calc(50%-400px)] items-center gap-1 text-[14px]">
        {path.map((p, i) => (
          <span key={p.id} className="flex min-w-0 items-center gap-1">
            {i ? <ChevronRight size={14} className="shrink-0 text-(--s-shade)/30" /> : null}
            <button title={i === 0 && path.length > 1 ? 'Back to the top of the canvas' : undefined} className={`truncate rounded-[8px] px-1.5 py-1 ${i === path.length - 1 ? 'text-(--s-ink)' : 'text-(--s-muted) hover:bg-(--s-shade)/[0.05] hover:text-(--s-ink)'}`} onClick={() => enter(p.id)}>{i === 0 ? 'Canvas' : p.name}</button>
          </span>
        ))}
      </nav>
      <div data-tauri-drag-region className="flex-1 self-stretch" />
      <span className="flex items-center gap-1.5 text-[12px] text-(--s-muted)">
        <span className={`size-1.5 rounded-full ${saving === 'failed' ? 'bg-red-500' : saving === 'saving' ? 'bg-(--s-shade)/25' : 'bg-emerald-500'}`} />
        {saving === 'failed' ? "Couldn't save" : saving === 'saving' ? 'Saving…' : 'Saved'}
      </span>
      <FindChips />
      <div className="-mr-1 flex items-center">
      <Btn tight title={`Find anything (${mod}F)`} onClick={() => dispatchEvent(new Event('studio-search'))}><Search size={16} strokeWidth={2} /></Btn>
      <Btn tight title={`Undo (${mod}Z)`} onClick={undo}><Undo2 size={16} strokeWidth={2} className={past ? '' : 'opacity-30'} /></Btn>
      <Btn tight title={`Redo (⇧${mod}Z)`} onClick={redo}><Redo2 size={16} strokeWidth={2} className={future ? '' : 'opacity-30'} /></Btn>
      <button title={`The library at the side, to drag from: ${library} (I)`} onClick={() => toggleDrawer()} className={`grid size-7 ${drawer ? 'bg-(--s-shade)/[0.09]' : ''} place-items-center rounded-[10px] hover:bg-(--s-shade)/[0.05]`}>
        <Library size={16} strokeWidth={2} className={drawer ? 'text-(--s-ink)' : 'text-(--s-soft)'} />
      </button>
      <Btn tight title={`Settings (${mod},)`} onClick={() => configure('general')}><Settings size={16} strokeWidth={2} /></Btn>
      </div>
    </div>
  );
}

export function ZoomBox() {
  const k = useStudio((s) => s.cam.k);
  const mid = () => { const b = document.querySelector('[data-studio-stage]')!.getBoundingClientRect(); return [b.width / 2, b.height / 2] as const; };
  return (
    <div className={`${panel} absolute bottom-4 right-4 z-30 flex items-center gap-1 p-1 [transform:translateZ(0)] [will-change:transform]`} onPointerDown={(e) => e.stopPropagation()}>
      <Btn tight title="Zoom out" onClick={() => zoomAt(k / 1.25, ...mid())}><Minus size={16} /></Btn>
      <button className="w-12 text-center text-[12px] tabular-nums text-(--s-soft)" title="Back to 100%" onClick={() => zoomAt(1, ...mid())}>{Math.round(k * 100)}%</button>
      <Btn tight title="Zoom in" onClick={() => zoomAt(k * 1.25, ...mid())}><Plus size={16} /></Btn>
      <Btn tight title={`Show everything (${mod}0)`} onClick={() => fit(document.querySelector('[data-studio-stage]')!.getBoundingClientRect())}><Maximize size={15} /></Btn>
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
      <button title="Colour" onClick={() => setOpen(!open)} className="grid size-9 place-items-center rounded-[11px] hover:bg-(--s-shade)/[0.05]">
        <span className="size-[18px] rounded-full ring-1 ring-(--s-shade)/20" style={{ background: show(cur) }} />
      </button>
      {open ? (
        <Float className="flex gap-2 p-3">
          {colors.map((c) => (
            <button key={c} title={c} onClick={() => { onPick(c); setOpen(false); }}
              className={`size-6 rounded-full ring-1 ring-(--s-shade)/15 ${cur === c ? 'outline outline-2 outline-offset-1 outline-(--s-ink)' : ''}`} style={{ background: show(c) }} />
          ))}
        </Float>
      ) : null}
    </div>
  );
}
const Sep = () => <div className="mx-1 h-5 w-px bg-(--s-shade)/10" />;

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
        <Float className="w-[264px] p-3 text-left">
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
        </Float>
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
      <button title="How the swatch looks: chip, colour, circle or wide" className={`flex h-9 items-center gap-1.5 rounded-[11px] px-3 text-[13px] text-(--s-soft) hover:bg-(--s-shade)/[0.05] hover:text-(--s-ink) ${open ? 'bg-(--s-shade)/[0.07]' : ''}`} onClick={() => setOpen(!open)}><span style={{ color: e.color }}>{kinds.find((k) => k.id === now)?.icon}</span>Style</button>
      {open ? (
        <Float className="flex gap-1 p-1.5">
          {kinds.map((k) => (
            <button key={k.id} onClick={() => { patch([e.id], e.in ? { chip: k.id } : { chip: k.id, ...k.size }); setOpen(false); }}
              className={`flex w-14 flex-col items-center gap-1 rounded-[8px] py-1.5 text-[11px] ${now === k.id ? 'bg-(--s-shade)/[0.07] text-(--s-ink)' : 'text-(--s-soft) hover:bg-(--s-shade)/[0.04]'}`} style={{ color: now === k.id ? undefined : undefined }}>
              <span className="grid h-5 place-items-center" style={{ color: e.color }}>{k.icon}</span>{k.label}
            </button>
          ))}
        </Float>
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
      className={`${panel} absolute z-[25] flex items-center gap-0.5 rounded-[16px] p-1.5 [transform:translate3d(-50%,0,0)] [will-change:transform]`}
      style={{ left: at.x, top: below ? at.bottom + 14 : at.y - 62 }}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      {one?.kind === 'note' ? <><Dots colors={NOTE_COLORS} paint={(_, i) => `var(--s-note-${i})`} now={one.color ?? NOTE_COLORS[0]} onPick={(c) => patch(ids, { color: c })} /><Sep /></> : null}
      {one?.kind === 'folder' ? (
        <>
          <Dots colors={FOLDER_COLORS} now={one.color} onPick={(c) => patch(ids, { color: c })} />
          <Sep />
          <FolderLook e={one} />
          <Btn title="Open the folder (Enter)" word="Open" onClick={() => one.open && enter(one.open)}><FolderOpen size={16} strokeWidth={1.7} /></Btn>
          <Btn title="Rename" onClick={() => useStudio.setState({ editing: one.id })}><Pencil size={16} strokeWidth={1.7} /></Btn>
          <Sep />
        </>
      ) : null}
      {one?.kind === 'doc' ? (
        <>
          <Btn title="Open to write (Enter)" word="Open" onClick={() => useStudio.setState({ writing: one.id })}><PenLine size={16} strokeWidth={1.7} /></Btn>
          <Btn title={one.page ? 'Show as an icon' : 'Show as a page, with the writing on it'} on={!!one.page}
            onClick={() => patch(ids, one.page ? { page: false, ...(one.in ? {} : { w: 150, h: 150 }) } : { page: true, ...(one.in ? {} : { w: 200, h: 260 }) })}><BookOpenText size={16} strokeWidth={1.7} /></Btn>
          <Sep />
        </>
      ) : null}
      {one?.kind === 'arrow' ? (
        <>
          <Dots colors={INK} paint={(c, i) => (i ? c : 'var(--s-ink)')} now={one.color ?? INK[0]} onPick={(c) => patch(ids, { color: c })} />
          <Btn title={one.dash ? 'Make it solid' : 'Make it dashed'} on={!!one.dash} onClick={() => patch(ids, { dash: !one.dash })}><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden><path d="M1.5 8h13" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeDasharray="2.5 2.5" /></svg></Btn>
          {one.bend ? <Btn title="Straighten" onClick={() => patch(ids, { bend: 0 })}><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden><path d="M2 12 14 4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /></svg></Btn> : null}
          <Sep />
        </>
      ) : null}
      {one?.kind === 'link' ? (
        <>
          <Btn title="Open it in your browser (Enter)" word="Open" onClick={() => one.url && void backend.openWeb(one.url).catch(() => {})}><ExternalLink size={16} strokeWidth={1.7} /></Btn>
          <Btn title="Change the address or title" onClick={() => useStudio.setState({ editing: one.id })}><Pencil size={16} strokeWidth={1.7} /></Btn>
          <Dots colors={LINK_COLORS} now={one.color} onPick={(c) => patch(ids, { color: c })} />
          <Sep />
        </>
      ) : null}
      {one?.kind === 'quote' ? (
        <>
          <Btn title="Change the words or who said them (Enter)" onClick={() => useStudio.setState({ editing: one.id })}><Pencil size={16} strokeWidth={1.7} /></Btn>
          <Btn title={one.font === 'sans' ? 'In serif' : 'In sans serif'} onClick={() => patch(ids, { font: one.font === 'sans' ? 'serif' : 'sans' })}><span className="text-[14px]" style={{ fontFamily: FONTS[one.font === 'sans' ? 'serif' : 'sans'] }}>Aa</span></Btn>
          <Btn title="Smaller" onClick={() => patch(ids, (e) => ({ size: Math.max(12, Math.round((e.size ?? 20) / 1.15)) }))}><Minus size={16} /></Btn>
          <Btn title="Bigger" onClick={() => patch(ids, (e) => ({ size: Math.min(72, Math.round((e.size ?? 20) * 1.15)) }))}><Plus size={16} /></Btn>
          <Dots colors={INK} paint={(c, i) => (i ? c : 'var(--s-ink)')} now={one.color ?? INK[0]} onPick={(c) => patch(ids, { color: c })} />
          <Sep />
        </>
      ) : null}
      {one?.kind === 'swatch' ? (
        <>
          <label title="Change the colour" className="relative grid size-9 cursor-pointer place-items-center rounded-[11px] hover:bg-(--s-shade)/[0.05]">
            <span className="size-4 rounded-full ring-1 ring-(--s-shade)/20" style={{ background: one.color }} />
            <input type="color" value={one.color ?? '#000000'} onChange={(ev) => patch(ids, { color: ev.target.value })} className="absolute inset-0 cursor-pointer opacity-0" />
          </label>
          <Btn title="Type or paste a colour (Enter)" onClick={() => useStudio.setState({ editing: one.id })}><Pencil size={16} strokeWidth={1.7} /></Btn>
          <SwatchStyle e={one} />
          <button className="h-9 rounded-[11px] px-2.5 text-[13px] tabular-nums text-(--s-soft) hover:bg-(--s-shade)/[0.05]" title="Copy" onClick={() => { void navigator.clipboard.writeText((one.color ?? '').toUpperCase()).catch(() => {}); useStore.setState({ toast: `Copied ${(one.color ?? '').toUpperCase()}` }); }}>{(one.color ?? '').toUpperCase()}</button>
          <Sep />
        </>
      ) : null}
      {one?.kind === 'text' ? (
        <>
          <Pop label={<span className="text-[14px]" style={{ fontFamily: FONTS[one.font ?? 'sans'] }}>Aa</span>} title="Font">
            <div className="flex gap-1">
              {(['sans', 'serif', 'hand'] as Font[]).map((f) => (
                <button key={f} onClick={() => patch(ids, { font: f })}
                  className={`flex flex-1 flex-col items-center gap-0.5 rounded-[8px] py-1.5 ${(one.font ?? 'sans') === f ? 'bg-(--s-shade)/[0.08] text-(--s-ink)' : 'text-(--s-soft) hover:bg-(--s-shade)/[0.05]'}`}>
                  <span className="text-[18px]" style={{ fontFamily: FONTS[f] }}>Aa</span><span className="text-[11px]">{{ sans: 'Plain', serif: 'Serif', hand: 'Hand' }[f]}</span>
                </button>
              ))}
            </div>
          </Pop>
          <Btn title="Smaller" onClick={() => patch(ids, (e) => ({ size: Math.max(10, Math.round((e.size ?? 28) / 1.15)) }))}><Minus size={16} /></Btn>
          <span className="w-8 text-center text-[13px] tabular-nums text-(--s-soft)">{Math.round(one.size ?? 28)}</span>
          <Btn title="Bigger" onClick={() => patch(ids, (e) => ({ size: Math.min(240, Math.round((e.size ?? 28) * 1.15)) }))}><Plus size={16} /></Btn>
          <Sep />
          <Dots colors={INK} paint={(c, i) => (i ? c : 'var(--s-ink)')} now={one.color ?? INK[0]} onPick={(c) => patch(ids, { color: c })} />
          <Sep />
        </>
      ) : null}
      {one?.kind === 'grid' ? (
        <>
          <Btn title={one.title != null ? 'Take the heading away' : 'Add a heading'} on={one.title != null} onClick={() => (one.title != null ? patch(ids, { title: undefined }) : (patch(ids, { title: '' }), useStudio.setState({ editing: one.id })))}><Heading size={17} strokeWidth={1.7} /></Btn>
          <GridTools e={one} />
          <Sep />
        </>
      ) : null}
      {one?.kind === 'image' && one.item ? (
        <>
          {cropping !== one.id ? <Btn title="Full screen: a still with its colours; a video or PDF in the player" word="View" onClick={() => openPicture(one.item!)}><Expand size={16} strokeWidth={1.7} /></Btn> : null}
          <ImageTools e={one} /><Sep />
        </>
      ) : null}
      {one?.kind === 'todo' ? <><Pop label={<span className="block size-[18px] rounded-full ring-1 ring-(--s-shade)/20" style={{ background: one.color ?? 'var(--s-card)' }} />} title="Colour"><Swatches none colors={PAINTS} now={one.color} pick={(c) => patch(ids, { color: c })} /></Pop><Sep /></> : null}
      {one?.kind === 'text' ? <><Pop label={<Bold size={16} strokeWidth={2} />} title="Bold, italic, lining up"><div className="flex flex-wrap gap-0.5"><TextStyle e={one} /></div></Pop><Sep /></> : null}
      {one?.kind === 'arrow' ? <><HeadsPop e={one} /><Sep /></> : null}
      {one && one.kind !== 'arrow' && cropping !== one.id ? <><TagsPop e={one} /><Sep /></> : null}
      <Btn title={locked ? 'Unlock' : 'Lock in place'} onClick={() => patch(ids, { locked: !locked })}>{locked ? <Lock size={16} strokeWidth={1.7} /> : <LockOpen size={16} strokeWidth={1.7} />}</Btn>
      {!els.some((e) => e.in) ? <Btn title="Bring to front" onClick={() => toFront(ids)}><span className="text-[13px]">⤒</span></Btn> : null}
      <Btn title={`Duplicate (${mod}D)`} onClick={() => duplicate(ids)}><Copy size={16} strokeWidth={1.7} /></Btn>
      <Btn title="Delete (⌫)" onClick={() => remove(ids)}><Trash2 size={16} strokeWidth={1.7} /></Btn>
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
