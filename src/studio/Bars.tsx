/** Studio's bars: the tools on the left, the top with where you are, zoom, and the bar over what's chosen. */
import {
  BringFront, Stack, Unstack, Group, Ungroup, ArrowLeft, Brush, Columns3, Download, Eraser, Frame, Highlighter, LayoutDashboard, Network, Rows3, Table, Bold, BookOpenText, Check, ExternalLink, Link2, Quote, SidePanel, MoreTools, ChevronDown, ChevronRight, Copy, Expand, Heading, Palette, PenLine, Pencil, FileText, ListTodo, Spline, Folder, FolderOpen, Image, LayoutGrid, Library, Lock, LockOpen, Clusters, Magnet, Maximize, Minus, MousePointer2, Plus,
  Redo2, Search, Send, Settings, StickyNote, Trash2, Type, Undo2,
  ChevronLeft, Globe, Share, FolderInput, FolderPlus, Zen } from '../icons';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { backend } from '../backend';
import { configure, useStore } from '../store';
import { ICONS, type IconName } from './icons';
import { FindChips } from './Search';
import { CODES, copiedAs, shownAs } from './codes';
import { Float, GridTools, HeadsPop, ImageTools, PAINTS, Pop, Swatches, TagsPop, TextStyle, ThickPop } from './panels';
import { reshape } from './extra';
import { showPicture } from './links';
import { chooseBoard, shareBoard, sharePdf, sharePicture, shareWebPage, useWork } from './sharing';
import { allFrames, chosenArea, exportAreas } from './exporting';
import { fit, openPicture, placeImage } from './Canvas';
import { ClipsButton } from './ClipTray';
import { importPictures } from './Drawer';
import { FOLDER_COLORS, FONTS, groupOf, INK, inkVar, LINK_COLORS, MARKERS, NOTE_COLORS, PENS, RATIOS, WORKSPACE_COLORS, within, type El, type Font } from './model';
import { intoNewFolder, movable, moveTo } from './move';
import { askNewWorkspace } from './NewWorkspace';
import { useSize } from '../components/bits';
import { openLibraryMenu } from '../components/menus';
import { INSPECTOR } from '../rules';
import { usePeek } from '../components/peek';
import { zen } from '../zen';
import { BAR_START, BarLine, Frost, PlaceSwitch, PlaceName } from '../components/PlaceSwitch';
import { canGroup, canStack, stackUp, unstack, colourWorkspace, dotOf, commit, duplicate, enter, flushStudio, group, newWorkspace, removeWorkspace, renameWorkspace, rootOf, workspaces, patch, redo, remove, setPen, setTool, showStudio, toFront, toggleDrawer, setCanvas, toggleClusters, toggleMagnet, undo, ungroup, useStudio, type Tool } from './state';

const panel = 'rounded-panel bg-(--s-panel) shadow-(--s-float)';
const isMac = /Mac/.test(navigator.platform);
const mod = isMac ? '⌘' : 'Ctrl+';

/** `faint`: on, but something else has the lead: as bright an icon, on a quieter ground. */
function Btn({ on, faint, title, onClick, children, big, word, tight, mini }: { on?: boolean; faint?: boolean; title: string; onClick: () => void; children: React.ReactNode; big?: boolean; word?: string; tight?: boolean; mini?: boolean }) {
  return (
    <button
      title={title} aria-label={title} aria-pressed={on}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={onClick}
      className={`${word ? 'flex h-9 items-center gap-1.5 px-3 text-body' : `grid place-items-center ${big ? 'size-11' : mini ? 'size-6' : tight ? 'size-7' : 'size-9'}`} shrink-0 rounded-full transition-colors ${on ? `${faint ? 'bg-(--s-on)/40' : 'bg-(--s-on)'} text-(--s-on-ink)` : 'text-(--s-soft) hover:bg-(--s-shade)/[0.08] hover:text-(--s-ink)'}`}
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
  { id: 'ink', label: 'Pen: draw, highlight, rub out', key: 'B', icon: Brush },
];

/** Tools used less often, kept out of the way: they open beside the toolbar. */
const EXTRAS: { id: Tool; label: string; key: string; icon: typeof Type }[] = [
  { id: 'frame', label: 'Frame', key: 'A', icon: Frame },
  { id: 'table', label: 'Table', key: '', icon: Table },
  { id: 'mind', label: 'Mind map', key: '', icon: Network },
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
  const Icon = picked?.icon ?? MoreTools;
  return (
    <div ref={ref} className="relative">
      <Btn big title={picked ? `${picked.label}${picked.key ? ` (${picked.key})` : ''} · more tools` : 'More tools: frame, table, mind map, quote, link, colour'} on={!!picked || open} onClick={() => setOpen(!open)}><Icon size={20} strokeWidth={1.6} /></Btn>
      {open ? (
        <div className={`${panel} absolute left-full top-1/2 ml-3 flex -translate-y-1/2 flex-col gap-0.5 p-1.5`}>
          {EXTRAS.map((x) => (
            <button key={x.id} onClick={() => { setTool(x.id); setOpen(false); }}
              className={`flex h-9 items-center gap-2.5 rounded-full pl-2.5 pr-3 text-body ${tool === x.id ? 'bg-(--s-on) text-(--s-on-ink)' : 'text-(--s-soft) hover:bg-(--s-shade)/[0.08] hover:text-(--s-ink)'}`}>
              <x.icon size={17} strokeWidth={1.7} /><span className="flex-1 whitespace-nowrap text-left">{x.label}</span><kbd className="font-sans text-label text-(--s-muted)">{x.key}</kbd>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** The pen's own settings, beside the toolbar while it's in hand. */
function PenBar() {
  const pen = useStudio((s) => s.pen);
  const colors = pen.marker ? MARKERS : PENS;
  const use = (marker: boolean) => setPen({ marker, erase: false, ...(marker !== pen.marker ? { color: (marker ? MARKERS : PENS)[0] } : {}) });
  return (
    <div data-pen-bar className={`${panel} !rounded-full absolute left-full top-1/2 ml-3 flex -translate-y-1/2 flex-col items-center gap-1.5 p-2 py-3`}>
      <Btn title="Pen" on={!pen.marker && !pen.erase} onClick={() => use(false)}><Brush size={17} strokeWidth={1.7} /></Btn>
      <Btn title="Highlighter" on={pen.marker && !pen.erase} onClick={() => use(true)}><Highlighter size={17} strokeWidth={1.7} /></Btn>
      <Btn title="Eraser: pass over a drawing to rub it out" on={pen.erase} onClick={() => setPen({ erase: true })}><Eraser size={17} strokeWidth={1.7} /></Btn>
      {!pen.erase ? (
        <>
          <div className="h-px w-6 bg-(--s-shade)/10" />
          {colors.map((c, i) => (
            <button key={c} title="Colour" onClick={() => setPen({ color: c })} className="grid size-7 place-items-center rounded-full hover:bg-(--s-shade)/[0.08]">
              <span className={`size-[18px] rounded-full ring-1 ring-(--s-shade)/20 ${pen.color === c ? 'outline outline-2 outline-offset-2 outline-(--s-ink)' : ''}`} style={{ background: !pen.marker && i === 0 ? 'var(--s-ink)' : c }} />
            </button>
          ))}
          <div className="h-px w-6 bg-(--s-shade)/10" />
          {[2, 4, 8].map((n) => (
            <Btn key={n} tight title={{ 2: 'Thin', 4: 'Medium', 8: 'Thick' }[n]!} on={pen.size === n} onClick={() => setPen({ size: n })}><span className="rounded-full bg-current" style={{ width: n + 3, height: n + 3 }} /></Btn>
          ))}
        </>
      ) : null}
    </div>
  );
}

/** Saves what's chosen as a picture or a PDF. */
function ExportPop({ ids }: { ids: string[] }) {
  const frames = useStudio((s) => Object.values(s.doc.els).filter((e) => e.kind === 'frame' && e.space === s.space).length);
  const row = 'flex h-9 w-full items-center gap-2.5 rounded-item px-2.5 text-left text-body text-(--s-soft) hover:bg-(--s-shade)/[0.08] hover:text-(--s-ink)';
  const go = (as: 'png' | 'pdf') => { const a = chosenArea(useStudio.getState().doc, ids); if (a) void exportAreas([a], as); };
  return (
    <Pop label={<Download size={16} strokeWidth={1.7} />} title="Export as a picture or PDF">
      <div className="-m-2">
        <button className={row} onClick={() => go('png')}><Image size={16} strokeWidth={1.7} />Picture (PNG)</button>
        <button className={row} onClick={() => go('pdf')}><FileText size={16} strokeWidth={1.7} />PDF</button>
        {frames > 1 ? <button className={row} onClick={() => { const s = useStudio.getState(); void exportAreas(allFrames(s.doc, s.space), 'pdf', s.doc.spaces[s.space]?.name ?? 'Frames'); }}><Frame size={16} strokeWidth={1.7} />All {frames} frames, one PDF</button> : null}
      </div>
    </Pop>
  );
}

/** A frame's size typed in, in pixels: what a picture saved from it will measure. */
function FrameSize({ e }: { e: El }) {
  const [w, setW] = useState(String(Math.round(e.w))), [h, setH] = useState(String(Math.round(e.h)));
  const ok = (v: string) => { const n = Math.round(+v); return n >= 40 && n <= 8000 ? n : 0; };
  const set = () => { if (ok(w) && ok(h)) patch([e.id], { ratio: 'custom', w: ok(w), h: ok(h) }); };
  const field = (v: string, put: (v: string) => void, label: string) => (
    <input aria-label={label} title={`${label}, 40 to 8000`} value={v} inputMode="numeric" onChange={(ev) => put(ev.target.value.replace(/\D/g, '').slice(0, 4))} onFocus={(ev) => ev.currentTarget.select()}
      onKeyDown={(ev) => { ev.stopPropagation(); if (ev.key === 'Enter') set(); }}
      className={`h-8 w-0 flex-1 rounded-item bg-(--s-shade)/[0.06] px-2.5 text-center text-body tabular-nums outline-none focus:ring-1 focus:ring-(--s-select) ${ok(v) ? '' : 'text-danger'}`} />
  );
  return (
    <div className="-mx-1 mt-4 border-t border-(--s-shade)/10 pt-3">
      <p className="mb-2 px-1 text-small font-medium text-(--s-soft)">Custom size, in pixels</p>
      <div className="flex items-center gap-1.5">
        {field(w, setW, 'Width')}<span className="text-(--s-muted)">×</span>{field(h, setH, 'Height')}
        <button onClick={set} disabled={!ok(w) || !ok(h)} className={`h-8 rounded-full px-3.5 text-body font-medium disabled:opacity-40 ${e.ratio === 'custom' ? 'bg-(--s-on) text-(--s-on-ink)' : 'bg-(--s-shade)/[0.1] hover:bg-(--s-shade)/[0.16]'}`}>Set</button>
      </div>
    </div>
  );
}

/** One less, how many, one more. */
function Count({ icon, n, what, less, more }: { icon: React.ReactNode; n: number; what: string; less: () => void; more: () => void }) {
  return (
    <span className="flex items-center text-(--s-soft)">
      <Btn tight title={`One ${what} fewer`} onClick={less}><Minus size={14} /></Btn>
      <span title={`${n} ${what}s`} className="flex min-w-9 items-center justify-center gap-1 text-body tabular-nums">{icon}{n}</span>
      <Btn tight title={`One ${what} more`} onClick={more}><Plus size={14} /></Btn>
    </span>
  );
}

export function Rail() {
  const tool = useStudio((s) => s.tool), calm = useStore((s) => s.zen), peek = usePeek(calm, 'left', () => 88), out = !calm || peek;
  return (
    <div data-rail data-guide="tools" aria-hidden={!out} style={{ transform: `translate3d(${out ? 0 : -100}px, -50%, 0)` }} className={`transition-transform duration-300 ease-out rounded-full shadow-(--s-float) absolute left-4 top-1/2 z-30 flex flex-col items-center gap-1.5 p-2 [will-change:transform]`} onPointerDown={(e) => e.stopPropagation()}>
      <Frost />
      {TOOLS.map((t) => (
        <Btn big key={t.id} title={`${t.label} (${t.key})`} on={t.id !== 'image' && tool === t.id}
          onClick={() => (t.id === 'image' ? void importPictures() : setTool(tool === t.id ? 'select' : t.id))}>
          <t.icon size={20} strokeWidth={1.6} />
        </Btn>
      ))}
      <More tool={tool} />
      {calm ? <Btn big on title="Leave zen mode (Esc)" onClick={() => void zen(false)}><Zen size={20} /></Btn> : null}
      {tool === 'ink' ? <PenBar /> : null}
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

/** Under the workspace's name: switching between workspaces, sharing this one, and the settings. */
function workspaceMenu(e: React.MouseEvent, now: string) {
  const r = e.currentTarget.getBoundingClientRect();
  useStore.setState({ menu: { x: r.left, y: r.bottom + 6, width: 300, entries: [], panel: () => <WorkspacePanel now={now} /> } });
}

/** The workspaces: pick one; a pencil beside each opens its colour, name and delete, right there. */
function WorkspacePanel({ now }: { now: string }) {
  const doc = useStudio((s) => s.doc), here = useStudio((s) => s.space);
  const [edit, setEdit] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [sure, setSure] = useState(false);
  const [sharing, setSharing] = useState(false);
  const all = workspaces(doc), close = () => useStore.setState({ menu: null });
  const open = (id: string) => { setEdit(edit === id ? null : id); setName(doc.spaces[id]?.name ?? ''); setSure(false); };
  const keep = () => { if (edit && name.trim() && name.trim() !== doc.spaces[edit]?.name) renameWorkspace(edit, name); };
  const lib = useStore((x) => x.info?.libraryName || 'Library');
  if (sharing) return <SharePanel back={() => setSharing(false)} />;
  const more = (Icon: typeof Image, label: string, run: () => void, end?: React.ReactNode) => (
    <button role="menuitem" className="flex h-9 items-center gap-2.5 rounded-full px-2.5 text-left text-title hover:bg-[var(--pill-on)]" onClick={run}>
      <Icon size={15} strokeWidth={1.9} className="opacity-80" /><span className="flex-1">{label}</span>{end}
    </button>
  );
  return (
    <div className="flex flex-col gap-0.5 p-0.5">
      <button title="Each library has its own pictures, boards and workspaces. Switch, or make one in a cloud folder." onClick={(ev) => { const r = ev.currentTarget.getBoundingClientRect(); openLibraryMenu({ x: r.left, y: r.bottom + 4, width: 260 }); }}
        className="mb-1 flex h-9 items-center gap-2 rounded-full px-2.5 text-left text-small text-muted hover:bg-[var(--pill-on)] hover:text-fg">
        <Library size={14} strokeWidth={1.8} className="shrink-0" /><span className="shrink-0">Library</span>
        <span className="min-w-0 flex-1 truncate text-right font-medium text-fg">{lib}</span><ChevronDown size={13} className="shrink-0 opacity-60" />
      </button>
      <div className="mb-1 h-px bg-[var(--line)]" />
      {all.map((w) => (
        <div key={w.id} className={`rounded-card ${edit === w.id ? 'bg-[var(--pill)]' : ''}`}>
          <div className="group flex h-9 items-center rounded-full hover:bg-[var(--pill-on)]">
            <button className="flex h-full min-w-0 flex-1 items-center gap-2.5 pl-2.5 text-left text-title" onClick={() => { if (w.id !== here) enter(w.id); close(); }}>
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: dotOf(doc, w.id) }} />
              <span className={`truncate ${w.id === now ? 'font-semibold' : ''}`}>{w.name}</span>
              {w.id === now && edit !== w.id ? <span className="ml-auto shrink-0 text-label text-muted">open</span> : null}
            </button>
            {edit === w.id ? (
              // while changing it: a clear button that keeps the changes
              <button title="Done: keep the changes (Enter)" aria-label="Done" onMouseDown={(ev) => ev.preventDefault()} onClick={() => { keep(); setEdit(null); }}
                className="mx-1 flex h-7 shrink-0 items-center gap-1 rounded-full bg-accent px-2.5 text-small font-medium text-(--on-accent) hover:brightness-110">
                <Check size={13} strokeWidth={2.4} />Done
              </button>
            ) : (
              <button title={`Colour, name or delete “${w.name}”`} aria-label={`Change ${w.name}`} onClick={() => open(w.id)}
                className="mx-1 grid size-7 shrink-0 place-items-center rounded-full opacity-0 hover:bg-[var(--pill-on)] hover:!opacity-100 group-hover:opacity-60">
                <Pencil size={14} strokeWidth={1.9} />
              </button>
            )}
          </div>
          {edit === w.id ? (
            <div className="flex flex-col gap-2.5 px-2.5 pb-2.5 pt-1">
              <input autoFocus value={name} onChange={(ev) => setName(ev.target.value)} onBlur={keep} onFocus={(ev) => ev.currentTarget.select()}
                onKeyDown={(ev) => { ev.stopPropagation(); if (ev.key === 'Enter') { keep(); setEdit(null); } if (ev.key === 'Escape') setEdit(null); }}
                className="h-8 w-full rounded-full bg-[var(--field)] px-2.5 text-body outline-none ring-1 ring-[var(--line)] focus:ring-ring" />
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
                  <div className="flex items-center gap-2 text-small">
                    <span className="flex-1 text-muted">Everything on it goes too.</span>
                    <button className="h-7 rounded-full px-2.5 hover:bg-[var(--pill-on)]" onClick={() => setSure(false)}>Keep</button>
                    <button className="h-7 rounded-full bg-danger px-2.5 font-medium text-(--on-danger)" onClick={() => { removeWorkspace(w.id); setEdit(null); }}>Delete</button>
                  </div>
                ) : (
                  <button className="flex h-7 items-center gap-1.5 self-start rounded-full px-1.5 text-small text-danger hover:bg-danger/10" onClick={() => setSure(true)}><Trash2 size={13} />Delete workspace</button>
                )
              ) : null}
            </div>
          ) : null}
        </div>
      ))}
      <div className="my-1 h-px bg-[var(--line)]" />
      <button className="flex h-9 items-center gap-2.5 rounded-full px-2.5 text-left text-title hover:bg-[var(--pill-on)]" onClick={() => { close(); askNewWorkspace(); }}>
        <Plus size={15} strokeWidth={1.9} className="opacity-80" />New workspace…
      </button>
      <div className="my-1 h-px bg-[var(--line)]" />
      {more(Share, 'Share this board', () => setSharing(true), <ChevronRight size={14} className="text-muted" />)}
      {more(FolderOpen, 'Open a board…', () => { close(); chooseBoard(); })}
      {more(Settings, 'Settings', () => { close(); configure('general'); }, <span className="text-small text-muted">{mod},</span>)}
    </div>
  );
}

export function TopBar() {
  const { doc, space, saving, past, future, drawer, overview } = useStudio(useShallow((s) => ({ doc: s.doc, space: s.space, saving: s.saving, past: s.past.length, future: s.future.length, drawer: s.drawer, overview: s.overview })));
  const library = useStore((s) => s.info?.libraryName || 'Library'), aim = useStudio((s) => s.aim);
  const path: { id: string; name: string }[] = [];
  for (let sp = doc.spaces[space]; sp; sp = sp.parent ? doc.spaces[sp.parent] : (undefined as never)) path.unshift({ id: sp.id, name: sp.name });
  return (
    <div data-tauri-drag-region className="absolute inset-x-0 top-0 z-30 flex h-12 items-center gap-3 shadow-(--s-bar) pr-3 [transform:translateZ(0)]" style={{ paddingLeft: BAR_START }} onPointerDown={(e) => e.stopPropagation()}>
      <Frost />
      <PlaceSwitch on="canvas" />
      {/* where you are, up to the switch in the middle */}
      <div className="flex min-w-0 items-center gap-3" style={{ maxWidth: `calc(50vw - ${BAR_START + 92}px)` }}>
      <PlaceName data-guide="workspace" title="Workspaces, sharing and settings" onClick={(e) => workspaceMenu(e, path[0].id)} name={path[0].name}
        mark={<span className="size-2.5 shrink-0 rounded-full" style={{ background: dotOf(doc, path[0].id) }} />} />
      <BarLine />
      <nav className="flex min-w-0 items-center gap-1 text-title">
        {path.map((p, i) => (
          <span key={p.id} className={`flex min-w-0 items-center gap-1 ${i === path.length - 1 ? 'shrink-[0.15]' : ''}`}>
            {i ? <ChevronRight size={14} className="shrink-0 text-(--s-shade)/30" /> : null}
            <button data-to-space={p.id} title={i === 0 && path.length > 1 ? 'Back to the top of the canvas. Drag things here to take them out of the folder' : undefined} className={`truncate rounded-item px-1.5 py-1 ${aim === p.id ? 'bg-accent text-(--on-accent)' : i === path.length - 1 ? 'text-(--s-ink)' : 'text-(--s-muted) hover:bg-(--s-shade)/[0.08] hover:text-(--s-ink)'}`} onClick={() => enter(p.id)}>{i === 0 ? 'Canvas' : p.name}</button>
          </span>
        ))}
      </nav>
      </div>
      <div data-tauri-drag-region className="flex-1 self-stretch" />
      {/* everything's saved as you go, so it's only worth a word when it couldn't be */}
      {saving === 'failed' && (
        <button role="status" title="Your last change isn't saved yet. Click to try again" onClick={() => void flushStudio()} className="flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2 text-small font-medium text-danger hover:bg-danger/10">
          <span className="size-1.5 rounded-full bg-danger" />Couldn't save
        </button>
      )}
      <FindChips />
      <div className="-mr-1 flex items-center">
      <Btn tight title={`Undo (${mod}Z)`} onClick={undo}><Undo2 size={16} strokeWidth={2} className={past ? '' : 'opacity-30'} /></Btn>
      <Btn tight title={`Redo (⇧${mod}Z)`} onClick={redo}><Redo2 size={16} strokeWidth={2} className={future ? '' : 'opacity-30'} /></Btn>
      <span className="mx-2 h-5 w-px bg-(--s-shade)/[0.12]" />
      <Btn tight title="Everything in this workspace, side by side (O)" on={overview} onClick={() => useStudio.setState({ overview: !overview, selection: [], editing: null })}><LayoutDashboard size={16} strokeWidth={2} /></Btn>
      <ClipsButton />
      <Btn tight title={`Find anything (${mod}F)`} onClick={() => dispatchEvent(new Event('studio-search'))}><Search size={16} strokeWidth={2} /></Btn>
      <button data-guide="library" title={`The library at the side, to drag from: ${library} (I)`} onClick={() => toggleDrawer()} className={`grid size-7 ${drawer ? 'bg-(--s-shade)/[0.09]' : ''} place-items-center rounded-full hover:bg-(--s-shade)/[0.08]`}>
        <SidePanel size={16} strokeWidth={2} className={drawer ? 'text-(--s-ink)' : 'text-(--s-soft)'} />
      </button>
      </div>
    </div>
  );
}

/** Sending this board to someone: the same menu, one step further in. */
function SharePanel({ back }: { back: () => void }) {
  const { name, folders } = useStudio(useShallow((s) => { const root = rootOf(s.doc, s.space); return { name: s.doc.spaces[root]?.name ?? 'Board', folders: within(s.doc, root).spaces.length - 1 }; }));
  const row = (Icon: typeof Image, label: string, hint: string, run: () => void) => (
    <button role="menuitem" onClick={() => { useStore.setState({ menu: null }); run(); }} className="flex w-full items-start gap-3 rounded-item px-2.5 py-2 text-left hover:bg-[var(--pill-on)]">
      <Icon size={18} strokeWidth={1.6} className="mt-px shrink-0 text-(--s-soft)" />
      <span className="min-w-0"><span className="block text-title text-(--s-ink)">{label}</span><span className="mt-0.5 block text-small leading-[16px] text-muted">{hint}</span></span>
    </button>
  );
  const inside = folders ? (folders === 1 ? ', with a page for its folder' : ', with a page for each folder') : '';
  return (
    <div data-share>
      <button title="Back" onClick={back} className="mb-1 flex h-9 w-full items-center gap-1.5 rounded-full px-2 text-left text-small font-medium text-muted hover:bg-[var(--pill-on)] hover:text-fg">
        <ChevronLeft size={15} className="shrink-0" /><span className="truncate">Share “{name}”</span>
      </button>
      {row(FileText, 'PDF', `The whole board${inside}`, () => void sharePdf())}
      {row(Image, 'Picture', 'The whole board as one PNG', () => void sharePicture())}
      {row(Globe, 'Web page', 'To look around in any browser. They don’t need Silo', () => void shareWebPage())}
      {row(LayoutDashboard, 'Silo board', 'To open and change in their own Silo, pictures included', () => void shareBoard())}
    </div>
  );
}

/** Over everything while a board is drawn, packed or opened. */
export function Working() {
  const doing = useWork((s) => s.doing);
  return doing ? (
    <div role="status" className="fixed inset-0 z-[80] grid place-items-center bg-(--s-paper)">
      <div className="flex items-center gap-3 text-title text-(--s-ink)"><span className="size-4 animate-spin rounded-full border-2 border-(--s-shade)/20 border-t-(--s-ink)" />{doing}</div>
    </div>
  ) : null;
}

/** Bottom right: how things behave and what's in view; the tools themselves are on the left. */
export function ZoomBox() {
  const magnet = useStudio((s) => s.magnet), clusters = useStudio((s) => s.clusters);
  const beside = useStudio((s) => !!s.writing && s.docked); // a document at the side: next to it, not over it
  return (
    <div className={`rounded-full shadow-(--s-float) absolute bottom-3 ${beside ? 'right-[484px]' : 'right-3'} z-30 flex items-center p-1 [transform:translateZ(0)] [will-change:transform]`} onPointerDown={(e) => e.stopPropagation()}>
      <Frost />
      {/* Clusters does the pulling while it's on: the magnet’s ground is quieter, but it still works on frames */}
      <Btn mini title={clusters ? `Magnet ${magnet ? 'on' : 'off'}. While Clusters is on it only works on frames (M or ${mod}U)` : magnet ? `Magnet on: things line up and lie side by side. Hold ${mod.replace('+', '')} to stack just once (M or ${mod}U)` : `Magnet off: things can stack freely (M or ${mod}U)`} on={magnet} faint={clusters} onClick={toggleMagnet}><Magnet size={15} strokeWidth={1.7} /></Btn>
      <Btn mini title={clusters ? `Clusters on: things close together hold together, and close up when you pull one out. Hold ${mod.replace('+', '')} to move a whole cluster (⇧M)` : 'Clusters off: things stay where you put them (⇧M)'} on={clusters} onClick={toggleClusters}><Clusters size={15} /></Btn>
      <Btn mini title={`Zen mode: only your canvas, over the whole screen (⇧${mod}F)`} onClick={() => void zen()}><Zen size={16} /></Btn>
      <Btn mini title={`Fit everything on screen (${mod}0)`} onClick={() => fit(document.querySelector('[data-studio-stage]')!.getBoundingClientRect())}><Maximize size={15} /></Btn>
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
      <button title="Colour" onClick={() => setOpen(!open)} className="grid size-9 place-items-center rounded-full hover:bg-(--s-shade)/[0.08]">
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
  const seg = (on: boolean) => `h-7 flex-1 rounded-full text-small ${on ? 'bg-(--s-panel) text-(--s-ink) shadow-(--s-edge)' : 'text-(--s-soft)'}`;
  return (
    <div className="relative">
      <button className="h-7 rounded-full px-1.5 text-small text-(--s-soft) hover:bg-(--s-shade)/[0.08]" onClick={() => setOpen(!open)}>Look</button>
      {open ? (
        <Float className="w-[264px] p-3 text-left">
          <div className="flex gap-1 rounded-item bg-(--s-shade)/[0.06] p-0.5">
            <button className={seg(e.look !== 'card')} onClick={() => patch([e.id], { look: 'folder', w: Math.max(e.w, e.h), h: Math.max(e.w, e.h) })}>Folder</button>
            <button className={seg(e.look === 'card')} onClick={() => patch([e.id], { look: 'card', ...(e.in ? {} : { w: Math.max(e.w, 220), h: Math.min(e.h, 96) }) })}>Card</button>
          </div>
          <p className="mb-1.5 mt-3 text-label font-medium text-(--s-muted)">Icon</p>
          <div className="grid grid-cols-7 gap-1">
            <button title="No icon" onClick={() => patch([e.id], { icon: undefined })} className={`grid size-7 place-items-center rounded-full text-label text-(--s-muted) hover:bg-(--s-shade)/[0.08] ${!e.icon ? 'bg-(--s-shade)/[0.08]' : ''}`}>–</button>
            {(Object.keys(ICONS) as IconName[]).map((k) => { const I = ICONS[k]; return (
              <button key={k} title={k} onClick={() => patch([e.id], { icon: k, cover: undefined })} className={`grid size-7 place-items-center rounded-full text-(--s-soft) hover:bg-(--s-shade)/[0.08] ${e.icon === k ? 'bg-(--s-on) text-(--s-on-ink)' : ''}`}><I size={15} strokeWidth={1.7} /></button>
            ); })}
          </div>
          <p className="mb-1.5 mt-3 text-label font-medium text-(--s-muted)">Picture</p>
          <div data-scroll className="grid max-h-[156px] grid-cols-6 gap-1 overflow-y-auto">
            <button title="No picture" onClick={() => patch([e.id], { cover: undefined })} className={`grid aspect-square place-items-center rounded-[5px] text-label text-(--s-muted) hover:bg-(--s-shade)/[0.08] ${!e.cover ? 'bg-(--s-shade)/[0.08]' : ''}`}>–</button>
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
function SwatchStyle({ e, ids = [e.id] }: { e: El; ids?: string[] }) {
  const [open, setOpen] = useState(false);
  const now = e.chip ?? 'chip';
  const kinds = [
    { id: 'chip', label: 'Chip', size: { w: 128, h: 150 }, icon: <span className="flex h-5 w-4 flex-col overflow-hidden rounded-[2px] ring-1 ring-(--s-shade)/20"><span className="flex-1 bg-current" /><span className="h-1.5 bg-(--s-lift)" /></span> },
    { id: 'fill', label: 'Colour', size: { w: 150, h: 150 }, icon: <span className="h-5 w-4 rounded-[2px] bg-current" /> },
    { id: 'circle', label: 'Circle', size: { w: 130, h: 174 }, icon: <span className="size-4 rounded-full bg-current" /> },
    { id: 'wide', label: 'Wide', size: { w: 250, h: 80 }, icon: <span className="flex h-3 w-6 overflow-hidden rounded-[2px] ring-1 ring-(--s-shade)/20"><span className="w-2.5 bg-current" /><span className="flex-1 bg-(--s-lift)" /></span> },
  ] as const;
  return (
    <div className="relative">
      <button title="How the swatch looks: chip, colour, circle or wide" className={`flex h-9 items-center gap-1.5 rounded-full px-3 text-body text-(--s-soft) hover:bg-(--s-shade)/[0.08] hover:text-(--s-ink) ${open ? 'bg-(--s-shade)/[0.07]' : ''}`} onClick={() => setOpen(!open)}><span style={{ color: e.color }}>{kinds.find((k) => k.id === now)?.icon}</span>Style</button>
      {open ? (
        <Float className="flex gap-1 p-1.5">
          {kinds.map((k) => (
            <button key={k.id} onClick={() => { patch(ids, (x) => (x.in ? { chip: k.id } : { chip: k.id, ...k.size })); setOpen(false); }}
              className={`flex w-14 flex-col items-center gap-1 rounded-item py-1.5 text-label ${now === k.id ? 'bg-(--s-shade)/[0.07] text-(--s-ink)' : 'text-(--s-soft) hover:bg-(--s-shade)/[0.08]'}`} style={{ color: now === k.id ? undefined : undefined }}>
              <span className="grid h-5 place-items-center" style={{ color: e.color }}>{k.icon}</span>{k.label}
            </button>
          ))}
        </Float>
      ) : null}
    </div>
  );
}

const copyCode = (text: string) => { void navigator.clipboard.writeText(text).catch(() => {}); useStore.setState({ toast: `Copied ${text}` }); };
/** A swatch's colour as a code: a click copies it, and the arrow beside it has the other ways of writing it. */
function CodePop({ e, ids, many }: { e: El; ids: string[]; many: boolean }) {
  const [open, setOpen] = useState(false), ref = useRef<HTMLDivElement>(null), now = e.code ?? 'hex', color = e.color ?? '#000000';
  useEffect(() => {
    if (!open) return;
    const away = (ev: PointerEvent) => { if (!ref.current?.contains(ev.target as Node) && !(ev.target as Element)?.closest?.('[data-float]')) setOpen(false); };
    addEventListener('pointerdown', away, true);
    return () => removeEventListener('pointerdown', away, true);
  }, [open]);
  return (
    <div ref={ref} className="relative flex items-center">
      {!many && <button className="h-9 whitespace-nowrap rounded-full pl-2.5 pr-1.5 text-body tabular-nums text-(--s-soft) hover:bg-(--s-shade)/[0.08] hover:text-(--s-ink)" title="Copy" onClick={() => copyCode(copiedAs(color, now))}>{shownAs(color, now)}</button>}
      <button title="HEX, RGB, CMYK and other ways of writing it" aria-label="Ways of writing the colour" aria-expanded={open} onClick={() => setOpen(!open)}
        className={`flex h-7 items-center gap-0.5 rounded-full px-2 text-label font-semibold ${open ? 'bg-(--s-on) text-(--s-on-ink)' : 'bg-(--s-shade)/[0.07] text-(--s-soft) hover:bg-(--s-shade)/[0.12] hover:text-(--s-ink)'}`}>
        {now.toUpperCase()}<ChevronDown size={12} />
      </button>
      {open ? (
        <Float className="flex w-[292px] flex-col gap-0.5 p-1.5">
          {CODES.map((c) => (
            <div key={c.id} data-code={c.id} className={`group/code flex h-9 items-center rounded-item ${now === c.id ? 'bg-(--s-shade)/[0.09]' : 'hover:bg-(--s-shade)/[0.06]'}`}>
              <button title={c.what} aria-pressed={now === c.id} className="flex h-full min-w-0 flex-1 items-center gap-2 pl-2.5 text-left"
                onClick={() => { patch(ids, { code: c.id }); setCanvas({ code: c.id }); }}>
                <span className="w-[52px] shrink-0 text-label font-semibold text-(--s-soft)">{c.name}</span>
                <span className="truncate text-body tabular-nums text-(--s-ink)">{shownAs(color, c.id)}</span>
              </button>
              <button title={`Copy ${copiedAs(color, c.id)}`} aria-label={`Copy ${c.name}`} onClick={() => copyCode(copiedAs(color, c.id))} className="mx-1 grid size-7 shrink-0 place-items-center rounded-full text-(--s-soft) opacity-50 hover:bg-(--s-shade)/[0.1] hover:text-(--s-ink) hover:opacity-100 group-hover/code:opacity-100"><Copy size={14} /></button>
            </div>
          ))}
        </Float>
      ) : null}
    </div>
  );
}

/** Where what's chosen can go: a new folder, or any other place in any workspace. */
function MovePop({ ids }: { ids: string[] }) {
  const doc = useStudio((s) => s.doc), here = useStudio((s) => s.space);
  const rows: { id: string; name: string; deep: number; top: boolean }[] = [];
  const walk = (id: string, deep: number) => {
    rows.push({ id, name: doc.spaces[id].name || 'Folder', deep, top: !deep });
    Object.values(doc.els).filter((e) => e.kind === 'folder' && e.space === id && e.open && doc.spaces[e.open]).sort((a, b) => (a.text ?? '').localeCompare(b.text ?? '')).forEach((e) => walk(e.open!, deep + 1));
  };
  workspaces(doc).forEach((w) => walk(w.id, 0));
  const row = 'flex h-8 w-full items-center gap-2 rounded-item pr-2 text-left text-body text-(--s-ink) enabled:hover:bg-(--s-shade)/[0.08] disabled:text-(--s-muted)';
  return (
    <Pop label={<FolderInput size={16} strokeWidth={1.7} />} title="Move to a folder or another workspace">
      <div data-move className="-m-2 max-h-[300px] overflow-y-auto">
        <button className={`${row} pl-2`} onClick={() => intoNewFolder(ids)}><FolderPlus size={16} strokeWidth={1.7} className="shrink-0" />New folder with {ids.length > 1 ? 'these' : 'this'}</button>
        <div className="mx-2 my-1.5 h-px bg-(--s-shade)/10" />
        {rows.map((r) => (
          <button key={r.id} disabled={r.id === here || !movable(doc, ids, r.id).length} className={row} style={{ paddingLeft: 8 + r.deep * 18 }} onClick={() => moveTo(ids, r.id)}>
            {r.top ? <span className="grid size-4 shrink-0 place-items-center"><span className="size-2.5 rounded-full" style={{ background: dotOf(doc, r.id) }} /></span> : <Folder size={16} strokeWidth={1.7} className="shrink-0" />}
            <span className="truncate">{r.name}</span>{r.id === here ? <span className="ml-auto shrink-0 text-small text-(--s-muted)">here</span> : null}
          </button>
        ))}
      </div>
    </Pop>
  );
}

/** Over what's chosen: what can be done to it. */
export function SelectionBar({ at }: { at: { x: number; y: number; bottom: number } }) {
  const all = useStudio((s) => s.doc.els), selection = useStudio((s) => s.selection), cropping = useStudio((s) => s.cropping);
  const els = selection.map((id) => all[id]).filter(Boolean);
  const one = els.length === 1 ? els[0] : null, ids = els.map((e) => e.id), locked = els.every((e) => e.locked);
  // several of one kind: what can be changed for all of them stays
  const many = els.length > 1 && els.every((e) => e.kind === els[0].kind && !!e.in === !!els[0].in), lead = one ?? (many ? els[0] : null), together = groupOf(all, ids);
  const below = at.y < 120;
  const bar = useRef<HTMLDivElement>(null), [half, setHalf] = useState(0);
  useLayoutEffect(() => { const w = (bar.current?.offsetWidth ?? 0) / 2; if (Math.abs(w - half) > 1) setHalf(w); });
  if (!els.length) return null;
  // clear of the tools on the left, and of the window's right edge
  const left = Math.max(half + 92, Math.min(at.x, innerWidth - half - 12));
  return (
    <div
      ref={bar}
      className={`${panel} absolute z-[25] flex w-max items-center gap-0.5 whitespace-nowrap !rounded-full px-2 py-1.5 [transform:translate3d(-50%,0,0)] [will-change:transform]`}
      style={{ left, top: below ? Math.max(62, Math.min(at.bottom + 14, innerHeight - 150)) : at.y - 62 }} // in sight, even under something taller than the window
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      {lead?.kind === 'note' ? <><Dots colors={NOTE_COLORS} paint={(_, i) => `var(--s-note-${i})`} now={lead.color ?? NOTE_COLORS[0]} onPick={(c) => patch(ids, { color: c })} /><Sep /></> : null}
      {lead?.kind === 'folder' ? (
        <>
          <Dots colors={FOLDER_COLORS} paint={(c, i) => (i === 1 ? 'var(--s-folder)' : c)} now={lead.color} onPick={(c) => patch(ids, { color: c })} />
          <Sep />
          {!many && <FolderLook e={lead} />}
          {!many && <Btn title="Open the folder (Enter)" word="Open" onClick={() => lead.open && enter(lead.open)}><FolderOpen size={16} strokeWidth={1.7} /></Btn>}
          {!many && <Btn title="Rename" onClick={() => useStudio.setState({ editing: lead.id })}><Pencil size={16} strokeWidth={1.7} /></Btn>}
          <Sep />
        </>
      ) : null}
      {lead?.kind === 'doc' ? (
        <>
          {!many && <Btn title="Open to write (Enter)" word="Open" onClick={() => useStudio.setState({ writing: lead.id })}><PenLine size={16} strokeWidth={1.7} /></Btn>}
          {/* in a grid it has a tile of its own, which can be any colour */}
          {lead.in ? <Pop label={<span className="block size-[18px] rounded-full ring-1 ring-(--s-shade)/20" style={{ background: lead.color ?? 'color-mix(in srgb, var(--s-shade) 9%, var(--s-paper))' }} />} title="Background"><Swatches none colors={PAINTS} now={lead.color} pick={(c) => patch(ids, { color: c })} /></Pop> : null}
          <Btn title={lead.page ? 'Show as an icon' : 'Show as a page, with the writing on it'} on={!!lead.page}
            onClick={() => patch(ids, lead.page ? { page: false, ...(lead.in ? {} : { w: 150, h: 150 }) } : { page: true, ...(lead.in ? {} : { w: 200, h: 260 }) })}><BookOpenText size={16} strokeWidth={1.7} /></Btn>
          <Sep />
        </>
      ) : null}
      {lead?.kind === 'arrow' ? (
        <>
          <Dots colors={INK} paint={inkVar} now={lead.color ?? INK[0]} onPick={(c) => patch(ids, { color: c })} />
          <Btn title={lead.dash ? 'Make it solid' : 'Make it dashed'} on={!!lead.dash} onClick={() => patch(ids, { dash: !lead.dash })}><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden><path d="M1.5 8h13" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeDasharray="2.5 2.5" /></svg></Btn>
          {lead.bend ? <Btn title="Straighten" onClick={() => patch(ids, { bend: 0 })}><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden><path d="M2 12 14 4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /></svg></Btn> : null}
          <Sep />
        </>
      ) : null}
      {lead?.kind === 'ink' ? (
        <>
          <Dots colors={lead.marker ? MARKERS : PENS} paint={(c, i) => (lead.marker || i ? c : 'var(--s-ink)')} now={lead.color} onPick={(c) => patch(ids, { color: c })} />
          <Btn title="Thinner" onClick={() => patch(ids, (e) => ({ size: Math.max(1, Math.round((e.size ?? 3) / 1.4)) }))}><Minus size={16} /></Btn>
          <Btn title="Thicker" onClick={() => patch(ids, (e) => ({ size: Math.min(80, Math.ceil((e.size ?? 3) * 1.4)) }))}><Plus size={16} /></Btn>
          <Sep />
        </>
      ) : null}
      {one?.kind === 'table' ? (
        <>
          <Btn title="Write in it (Enter)" word="Edit" onClick={() => useStudio.setState({ editing: one.id })}><Pencil size={16} strokeWidth={1.7} /></Btn>
          <Count icon={<Rows3 size={14} />} n={one.rows?.length ?? 1} what="row" less={() => patch(ids, (e) => ({ rows: reshape(e, -1, 0) }))} more={() => patch(ids, (e) => ({ rows: reshape(e, 1, 0) }))} />
          <Count icon={<Columns3 size={14} />} n={one.rows?.[0]?.length ?? 1} what="column" less={() => patch(ids, (e) => ({ rows: reshape(e, 0, -1) }))} more={() => patch(ids, (e) => ({ rows: reshape(e, 0, 1) }))} />
          <Btn title={one.head === false ? 'Make the first row a heading' : 'First row like the others'} on={one.head !== false} onClick={() => patch(ids, { head: one.head === false })}><Heading size={16} strokeWidth={1.7} /></Btn>
          <Sep />
        </>
      ) : null}
      {one?.kind === 'mind' ? <><Btn title="Add and change topics (Enter)" word="Edit" onClick={() => useStudio.setState({ editing: one.id })}><Pencil size={16} strokeWidth={1.7} /></Btn><Sep /></> : null}
      {one?.kind === 'frame' ? (
        <>
          <Pop label={<><Frame size={16} strokeWidth={1.7} />{one.ratio === 'custom' ? `${Math.round(one.w)} × ${Math.round(one.h)}` : one.ratio === 'free' ? 'Free' : one.ratio === 'A4L' ? 'A4' : one.ratio}</>} title="Shape">
            <div className="-m-2 grid grid-cols-2 gap-0.5">
              {RATIOS.map((x) => (
                <button key={x.id} onClick={() => patch(ids, (e) => ({ ratio: x.id, ...(x.r ? { h: Math.round(e.w * x.r) } : {}) }))}
                  className={`flex h-10 items-center gap-2.5 rounded-full px-2.5 text-body ${one.ratio === x.id ? 'bg-(--s-on) text-(--s-on-ink)' : 'text-(--s-soft) hover:bg-(--s-shade)/[0.08]'}`}>
                  <span className="grid size-5 place-items-center"><span className={`rounded-[2px] border-[1.5px] border-current ${x.r ? '' : 'border-dashed'}`} style={{ width: x.r > 1 ? 18 / x.r : 18, height: x.r ? (x.r > 1 ? 18 : 18 * x.r) : 14 }} /></span>{x.label}
                </button>
              ))}
            </div>
            <FrameSize key={`${one.w}x${one.h}`} e={one} />
          </Pop>
          <Pop label={<span className="block size-[18px] rounded-full ring-1 ring-(--s-shade)/20" style={{ background: one.color ?? 'var(--s-lift)' }} />} title="Background"><Swatches none colors={['#ffffff', '#1d1d1f', ...PAINTS]} now={one.color} pick={(c) => patch(ids, { color: c })} /></Pop>
          <Btn title="Rename" onClick={() => useStudio.setState({ editing: one.id })}><Pencil size={16} strokeWidth={1.7} /></Btn>
          <Sep />
        </>
      ) : null}
      {lead?.kind === 'link' ? (
        <>
          {!many && <Btn title="Open it in your browser (Enter)" word="Open" onClick={() => lead.url && void backend.openWeb(lead.url).catch(() => {})}><ExternalLink size={16} strokeWidth={1.7} /></Btn>}
          <Btn title={lead.pic !== false ? "Without the website's picture" : "Show the website's picture"} on={lead.pic !== false} onClick={() => ids.forEach((id) => showPicture(id, lead.pic === false))}><Image size={16} strokeWidth={1.7} /></Btn>
          {!many && <Btn title="Change the address or title" onClick={() => useStudio.setState({ editing: lead.id })}><Pencil size={16} strokeWidth={1.7} /></Btn>}
          <Dots colors={LINK_COLORS} now={lead.color} onPick={(c) => patch(ids, { color: c })} />
          <Sep />
        </>
      ) : null}
      {lead?.kind === 'quote' ? (
        <>
          {!many && <Btn title="Change the words or who said them (Enter)" onClick={() => useStudio.setState({ editing: lead.id })}><Pencil size={16} strokeWidth={1.7} /></Btn>}
          <Btn title={lead.font === 'sans' ? 'In serif' : 'In sans serif'} onClick={() => patch(ids, { font: lead.font === 'sans' ? 'serif' : 'sans' })}><span className="text-title" style={{ fontFamily: FONTS[lead.font === 'sans' ? 'serif' : 'sans'] }}>Aa</span></Btn>
          <Btn title="Smaller" onClick={() => patch(ids, (e) => ({ size: Math.max(12, Math.round((e.size ?? 20) / 1.15)) }))}><Minus size={16} /></Btn>
          <Btn title="Bigger" onClick={() => patch(ids, (e) => ({ size: Math.min(72, Math.round((e.size ?? 20) * 1.15)) }))}><Plus size={16} /></Btn>
          <Dots colors={INK} paint={(_, i) => (i ? `var(--s-inv-${i})` : 'var(--s-lift-ink)')} now={lead.color ?? INK[0]} onPick={(c) => patch(ids, { color: c })} />
          <Sep />
        </>
      ) : null}
      {lead?.kind === 'swatch' ? (
        <>
          <label title="Change the colour" className="relative grid size-9 cursor-pointer place-items-center rounded-full hover:bg-(--s-shade)/[0.08]">
            <span className="size-4 rounded-full ring-1 ring-(--s-shade)/20" style={{ background: lead.color }} />
            <input type="color" value={lead.color ?? '#000000'} onChange={(ev) => patch(ids, { color: ev.target.value })} className="absolute inset-0 cursor-pointer opacity-0" />
          </label>
          {!many && <Btn title="Type or paste a colour (Enter)" onClick={() => useStudio.setState({ editing: lead.id })}><Pencil size={16} strokeWidth={1.7} /></Btn>}
          <SwatchStyle e={lead} ids={ids} />
          <CodePop e={lead} ids={ids} many={many} />
          <Sep />
        </>
      ) : null}
      {lead?.kind === 'text' ? (
        <>
          <Pop label={<span className="text-title" style={{ fontFamily: FONTS[lead.font ?? 'sans'] }}>Aa</span>} title="Font">
            <div className="flex gap-1">
              {(['sans', 'serif', 'hand'] as Font[]).map((f) => (
                <button key={f} onClick={() => patch(ids, { font: f })}
                  className={`flex flex-1 flex-col items-center gap-0.5 rounded-item py-1.5 ${(lead.font ?? 'sans') === f ? 'bg-(--s-on) text-(--s-on-ink)' : 'text-(--s-soft) hover:bg-(--s-shade)/[0.08]'}`}>
                  <span className="text-big" style={{ fontFamily: FONTS[f] }}>Aa</span><span className="text-label">{{ sans: 'Plain', serif: 'Serif', hand: 'Hand' }[f]}</span>
                </button>
              ))}
            </div>
          </Pop>
          <Btn title="Smaller" onClick={() => patch(ids, (e) => ({ size: Math.max(10, Math.round((e.size ?? 28) / 1.15)) }))}><Minus size={16} /></Btn>
          <span className="w-8 text-center text-body tabular-nums text-(--s-soft)">{Math.round(lead.size ?? 28)}</span>
          <Btn title="Bigger" onClick={() => patch(ids, (e) => ({ size: Math.min(240, Math.round((e.size ?? 28) * 1.15)) }))}><Plus size={16} /></Btn>
          <Sep />
          <Dots colors={INK} paint={inkVar} now={lead.color ?? INK[0]} onPick={(c) => patch(ids, { color: c })} />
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
      {one?.kind === 'stack' ? (
        <>
          <Btn title="See them all side by side (Enter, or double-click)" word="Open" onClick={() => useStudio.setState({ stack: one.id })}><Expand size={16} strokeWidth={1.7} /></Btn>
          <Btn title="Name it" onClick={() => useStudio.setState({ editing: one.id })}><Pencil size={16} strokeWidth={1.7} /></Btn>
        </>
      ) : null}
      {els.every((e) => e.kind === 'stack') ? <><Btn title="Put the pictures side by side on the canvas again" word="Unstack" onClick={() => unstack(ids)}><Unstack size={16} /></Btn><Sep /></> : null}
      {canStack(all, ids) ? <><Btn title="Put these pictures on top of each other. Double-click the stack to see them all" word="Stack" onClick={() => stackUp(ids)}><Stack size={16} /></Btn><Sep /></> : null}
      {lead?.kind === 'todo' ? <><Pop label={<span className="block size-[18px] rounded-full ring-1 ring-(--s-shade)/20" style={{ background: lead.color ?? 'var(--s-card)' }} />} title="Colour"><Swatches none colors={PAINTS} now={lead.color} pick={(c) => patch(ids, { color: c })} /></Pop><Sep /></> : null}
      {lead?.kind === 'text' ? <><Pop label={<Bold size={16} strokeWidth={2} />} title="Bold, italic, lining up"><div className="flex flex-wrap gap-0.5"><TextStyle e={lead} ids={ids} /></div></Pop><Sep /></> : null}
      {lead?.kind === 'arrow' ? <><ThickPop e={lead} ids={ids} /><HeadsPop e={lead} ids={ids} /><Sep /></> : null}
      {one && one.kind !== 'arrow' && cropping !== one.id ? <><TagsPop e={one} /><Sep /></> : null}
      {together?.how === 'all' ? <><Btn title={`Take the group apart (⇧${mod}G)`} word="Ungroup" onClick={() => ungroup(ids)}><Ungroup size={16} /></Btn><Sep /></>
        : together && cropping !== one?.id ? <><Btn title={`Take it out of its group (⇧${mod}G)`} onClick={() => ungroup(ids)}><Ungroup size={16} /></Btn><Sep /></>
        : canGroup(all, ids) ? <><Btn title={`Make these one group: they’re chosen and moved together (${mod}G)`} word="Group" onClick={() => group(ids)}><Group size={16} /></Btn><Sep /></> : null}
      {!cropping && els.some((e) => !e.locked && e.kind !== 'arrow') ? <MovePop ids={ids} /> : null}
      {!cropping ? <ExportPop ids={ids} /> : null}
      <Btn title={locked ? 'Unlock' : 'Lock in place'} onClick={() => patch(ids, { locked: !locked })}>{locked ? <Lock size={16} strokeWidth={1.7} /> : <LockOpen size={16} strokeWidth={1.7} />}</Btn>
      {!els.some((e) => e.in || e.kind === 'frame') ? <Btn title="Bring to front" onClick={() => toFront(ids)}><BringFront size={16} /></Btn> : null}
      <Btn title={`Duplicate (${mod}D, or drag with ${isMac ? '⌥' : 'Alt'} held)`} onClick={() => duplicate(ids)}><Copy size={16} strokeWidth={1.7} /></Btn>
      <Btn title="Delete (⌫)" onClick={() => remove(ids)}><Trash2 size={16} strokeWidth={1.7} /></Btn>
    </div>
  );
}

/** In the library: the way back, and what's chosen or open sent over to Studio. */
export function BackToStudio() {
  const sel = useStore((s) => s.selection), items = useStore((s) => s.items), preview = useStore((s) => s.preview), cropping = useStore((s) => !!s.crop);
  const ids = preview ? [preview] : sel.filter((id) => items[id]);
  // with little room between the panels it goes above the bar at the bottom right, not over it
  const { w } = useSize(), sides = useStore((s) => (s.inspector ? INSPECTOR : 0)), tight = !preview && w - sides < 860;
  if (!ids.length || cropping) return null;
  return (
    <div data-send className={`pointer-events-none fixed ${tight ? 'bottom-[60px]' : 'bottom-5'} z-[48] flex justify-center`} style={{ left: 'var(--left, 0px)', right: 'var(--right, 0px)' }}>
      <button title="Put on the canvas and go there. Hold ⌥ to stay in the library." onClick={(e) => sendToStudio(ids, e.altKey)} className="pointer-events-auto flex h-11 items-center gap-2 rounded-full bg-accent px-5 text-title font-medium text-(--on-accent) shadow-(--s-float) transition-transform hover:scale-[1.03] active:scale-[0.98]">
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
    const r = placeImage(items[id], { x, y: mid.y }, doc, true);
    doc = r.next; made.push(r.id);
  }
  if (!made.length) return;
  commit(doc, { selection: made, tool: 'select' });
  if (stay) useStore.setState({ toast: `Put ${made.length} on the canvas` });
  else { useStore.setState({ preview: null }); showStudio(true); }
}
