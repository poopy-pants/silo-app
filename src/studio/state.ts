/** The canvas's own state: the spaces, what's chosen, the tool in hand. Saved with the library. */
import { create } from 'zustand';
import { useStore } from '../store';
import { insideSpaces, welcome, welcomeDoc } from './starter';
import type { Item } from '../types';
import { backend } from '../backend';
import { regrown } from './clusters';
import { blank, blocksOf, cellOf, cloned, cellsOf, fresh, GAP, GG, gridLayout, groupOf, holds, insides, HOME, NOTE_COLORS, WORKSPACE_COLORS, evened, settleGrid, startCells, withColumns, placed, uid, union, within, type Cam, type Cells, type Doc, type El, type Kind, type Rect } from './model';
import { nearestFree } from './snap';

export type Tool = 'select' | Kind;
type Saving = 'saved' | 'saving' | 'failed';

interface S {
  /** this is the first look at the welcome canvas: the tutorial shows by itself */
  filled: boolean;
  loaded: string | null;
  /** the canvas's file is there but can't be read ('cloud', 'gone', 'damaged', or in words): nothing is saved until it can */
  trouble: string | null;
  /** Studio is showing; otherwise the library is */
  open: boolean;
  doc: Doc;
  space: string;
  cam: Cam;
  selection: string[];
  editing: string | null;
  tool: Tool;
  /** things lying near each other pull together; off, they can stack freely */
  magnet: boolean;
  /** things close together hold together, make room and close up; see clusters.ts */
  clusters: boolean;
  drawer: boolean;
  /** cut, and not pasted yet: faded where they are */
  cut: string[];
  /** the place at the top that what's being dragged is over */
  aim: string | null;
  /** the folder that something from the library or the computer is held over */
  over: string | null;
  /** what the web clipper sent, open at the side: there, or the library */
  clips: boolean;
  /** the picture open large, with its colours */
  viewing: string | null;
  /** the stack that's open, its pictures laid out in a grid */
  stack: string | null;
  /** in it, only what's liked shows */
  onlyLiked: boolean;
  /** the document open for writing in, and whether it's at the side */
  writing: string | null;
  docked: boolean;
  /** the picture being cropped */
  cropping: string | null;
  /** the video playing where it lies */
  playing: string | null;
  saving: Saving;
  past: Doc[];
  future: Doc[];
  canvas: CanvasPrefs;
  /** the pen in hand: its colour and thickness, a highlighter, or rubbing out */
  pen: Pen;
  /** everything in this workspace, laid out together */
  overview: boolean;
}
export interface Pen { color: string; size: number; marker: boolean; erase: boolean }

const prefs = (() => { try { return JSON.parse(localStorage.getItem('silo-studio.prefs') ?? '{}'); } catch { return {}; } })();
const keepPrefs = () => { const s = useStudio.getState(); try { localStorage.setItem('silo-studio.prefs', JSON.stringify({ ...prefs, magnet: s.magnet, open: s.open, drawer: s.drawer, docked: s.docked, space: s.space, pen: s.pen, ...s.canvas })); } catch { /* */ } };

/** The canvas's own settings, in Settings › Canvas. */
export interface CanvasPrefs {
  /** which half opens first: where you were, or always the same one */
  opensOn: 'last' | 'canvas' | 'library';
  /** new notes; new grids' spacing and corners */
  noteColor: string; gridGap: number;
  /** how round everything on the canvas is; a grid can have its own */
  corners: number;
  /** new link cards show the website's picture */
  linkPics: boolean;
  /** whether Clusters is on when Silo opens */
  startClusters: boolean;
  /** how a new swatch writes its colour: the way last chosen */
  code: NonNullable<El['code']>;
  /** how many earlier versions of the canvas are kept, at most */
  versions: number;
}
export const CANVAS_DEFAULTS: CanvasPrefs = { opensOn: 'last', noteColor: NOTE_COLORS[1], gridGap: GG, corners: 8, linkPics: true, startClusters: false, code: 'hex', versions: 20 };

export const useStudio = create<S>(() => ({
  canvas: { ...CANVAS_DEFAULTS, ...Object.fromEntries(Object.keys(CANVAS_DEFAULTS).filter((k) => k in prefs).map((k) => [k, prefs[k]])) },
  loaded: null, trouble: null, open: prefs.opensOn === 'canvas' ? true : prefs.opensOn === 'library' ? false : prefs.open ?? true, doc: blank(), space: HOME, cam: { x: 0, y: 0, k: 1 },
  cut: [], aim: null, over: null,
  selection: [], editing: null, tool: 'select', magnet: prefs.magnet ?? true, clusters: prefs.startClusters ?? false, drawer: prefs.drawer ?? false, clips: false, viewing: null, playing: null, stack: null, onlyLiked: false, writing: null, docked: prefs.docked ?? false, cropping: null,
  saving: 'saved', past: [], future: [], filled: false,
  pen: { color: '#1d1d1f', size: 4, marker: false, erase: false, ...(prefs.pen ?? {}) }, overview: false,
}));
const get = useStudio.getState, set = useStudio.setState;

// ---------------------------------------------------------------- loading and saving

/** Nothing open or chosen, for the tutorial to point at things. */
export const calmDown = () => set({ selection: [], editing: null, tool: 'select', overview: false, viewing: null, stack: null, writing: null });
/** The tutorial has been seen or skipped: it only comes back when asked for. */
export const guided = () => { set({ filled: false }); prefs.guided = true; keepPrefs(); };

export async function loadStudio(library: string, pics: Item[] = []) {
  let doc = blank(), text = '', trouble: string | null = null;
  try { text = await backend.studioRead(); } catch (e) { trouble = String((e as Error)?.message ?? e) || 'other'; }
  if (text) { try { const d = JSON.parse(text) as Doc; if (d?.spaces?.[HOME] && d.els) doc = d; else trouble = 'damaged'; } catch { trouble = 'damaged'; } }
  // never taken for an empty canvas: that would be saved over it
  if (trouble) return set({ loaded: library, trouble, doc, space: HOME, selection: [], editing: null, writing: null, viewing: null, stack: null, past: [], future: [], saving: 'saved' });
  // a library with no canvas yet starts on the welcome one
  if (!text) { doc = welcomeDoc(HOME, blank, pics); set({ filled: !prefs.guided }); }
  // back in the workspace (or folder) you were in last
  const space = prefs.space && doc.spaces[prefs.space] ? prefs.space as string : HOME;
  set({ loaded: library, trouble: null, doc, space, cam: doc.spaces[space].cam ?? { x: 120, y: 110, k: 1 }, selection: [], editing: null, past: [], future: [], saving: 'saved' });
}

let timer = 0;
function save() {
  clearTimeout(timer);
  set({ saving: 'saving' });
  timer = window.setTimeout(flushStudio, 500);
}
export async function flushStudio() {
  clearTimeout(timer);
  if (!get().loaded || get().trouble) return;
  try { await backend.studioWrite(JSON.stringify(get().doc), get().canvas.versions); set({ saving: 'saved' }); } catch { set({ saving: 'failed' }); }
}

/** A change to the spaces, which Undo can take back. */
export function commit(next: Doc, also: Partial<S> = {}) {
  const s = get();
  if (s.trouble) return;
  set({ doc: next, past: [...s.past.slice(-99), s.doc], future: [], ...also });
  save();
}
/** For a change in the middle of a drag: the first one is what Undo goes back to. */
export function live(next: Doc, first: boolean) {
  const s = get();
  if (s.trouble) return;
  set(first ? { doc: next, past: [...s.past.slice(-99), s.doc], future: [] } : { doc: next });
  save();
}
export function undo() {
  const s = get();
  if (!s.past.length) return;
  set({ doc: s.past[s.past.length - 1], past: s.past.slice(0, -1), future: [s.doc, ...s.future], selection: [], editing: null });
  fixSpace(); save();
}
export function redo() {
  const s = get();
  if (!s.future.length) return;
  set({ doc: s.future[0], future: s.future.slice(1), past: [...s.past, s.doc], selection: [], editing: null });
  fixSpace(); save();
}
const fixSpace = () => { if (!get().doc.spaces[get().space]) set({ space: HOME }); };

// ---------------------------------------------------------------- helpers

export const topZ = (doc: Doc, space: string) => Math.max(0, ...Object.values(doc.els).filter((e) => e.space === space).map((e) => e.z)) + 1;
export const setTool = (tool: Tool) => set({ tool, editing: null });
export const setPen = (p: Partial<Pen>) => { set({ pen: { ...get().pen, ...p } }); keepPrefs(); };
export const setCanvas = (patch: Partial<CanvasPrefs>) => { set({ canvas: { ...get().canvas, ...patch } }); keepPrefs(); };
export const toggleClusters = () => set({ clusters: !get().clusters });
export const toggleMagnet = () => { set({ magnet: !get().magnet }); keepPrefs(); };
/** With nothing said it's the person opening it, so the search box is ready to type in; brought back by something else, it isn't. */
export const toggleDrawer = (on?: boolean) => { const to = on ?? !get().drawer; set({ drawer: to, ...(to ? { clips: false } : {}) }); keepPrefs(); if (on === undefined && to) setTimeout(() => document.querySelector<HTMLInputElement>('[data-drawer] input')?.focus({ preventScroll: true })); };
export const toggleDocked = (on = !get().docked) => { set({ docked: on }); keepPrefs(); };
export const showStudio = (open: boolean) => { set({ open, editing: null }); keepPrefs(); };
export const select = (ids: string[]) => set({ selection: ids, editing: ids.includes(get().editing ?? '') ? get().editing : null });
export const setCam = (cam: Cam) => set({ cam });

export function patch(ids: string[], p: Partial<El> | ((e: El) => Partial<El>)) {
  const d = get().doc, els = { ...d.els };
  for (const id of ids) if (els[id]) els[id] = { ...els[id], ...(typeof p === 'function' ? p(els[id]) : p) };
  commit({ ...d, els });
}

/** Puts a new element down; things to write in open for writing straight away. */
/** Set by the canvas: how something new makes room for itself. */
let besideHook: ((d: Doc, id: string) => Doc) | null = null;
export const onAdd = (f: (d: Doc, id: string) => Doc) => { besideHook = f; };

export function add(kind: Kind, x: number, y: number, extra: Partial<El> = {}) {
  const s = get(), c = s.canvas;
  const mine: Partial<El> = kind === 'swatch' ? { ...(c.code !== 'hex' ? { code: c.code } : {}) } : kind === 'note' ? { color: c.noteColor } : kind === 'grid' ? { ...(c.gridGap !== GG ? { gap: c.gridGap } : {}) } : kind === 'link' && !c.linkPics ? { pic: false } : {};
  // a frame lies under everything, so what's put on it stays on top
  const z = kind === 'frame' ? Math.min(0, ...Object.values(s.doc.els).filter((o) => o.space === s.space).map((o) => o.z)) - 1 : topZ(s.doc, s.space);
  const e = { ...fresh(kind, s.space, x, y, z), ...mine, ...extra };
  if (kind === 'frame') e.text = `Frame ${Object.values(s.doc.els).filter((o) => o.space === s.space && o.kind === 'frame').length + 1}`;
  const doc = { ...s.doc, els: { ...s.doc.els, [e.id]: e }, spaces: { ...s.doc.spaces } };
  if (kind === 'folder') { const sp = uid(); e.open = sp; doc.spaces[sp] = { id: sp, name: e.text ?? 'Folder', parent: s.space }; }
  commit(besideHook && kind !== 'frame' ? besideHook(doc, e.id) : doc, { selection: [e.id], tool: 'select', editing: ['note', 'text', 'folder', 'grid', 'todo', 'link', 'quote', 'swatch', 'table', 'mind'].includes(kind) ? e.id : null, ...(kind === 'doc' ? { writing: e.id } : {}) });
  return e;
}

/** Takes these away; a folder takes its space and all that's in it too. */
export function remove(ids: string[]) {
  const d = get().doc, els = { ...d.els }, spaces = { ...d.spaces };
  for (const id of ids) {
    const e = els[id];
    if (!e || e.locked) continue;
    if (e.kind === 'folder' && e.open) {
      const w = within(d, e.open);
      w.els.forEach((x) => delete els[x]);
      w.spaces.forEach((x) => delete spaces[x]);
    }
    for (const c of insides(els, id)) delete els[c];
    if (e.in && els[e.in]) outOfGrids(els, [id]);
    delete els[id];
  }
  // arrows to or from what's gone go too
  for (const a of Object.values(els)) {
    if (a.kind === 'arrow' && ((a.from?.el && !els[a.from.el]) || (a.to?.el && !els[a.to.el]))) delete els[a.id];
  }
  commit({ ...d, els, spaces }, { selection: [], editing: null });
}

export function duplicate(ids: string[]) {
  const d = get().doc, els = { ...d.els }, spaces = { ...d.spaces }, made: string[] = [], copies = new Map<string, string>(), groups = new Map<string, string>();
  let z = topZ(d, get().space);
  for (const id of ids) {
    const e = els[id];
    if (!e) continue;
    // a folder with everything inside it
    const all = e.kind === 'folder' ? cloned(d, [id]) : null;
    if (all) { Object.assign(els, all.els); Object.assign(spaces, all.spaces); }
    const copy: El = { ...e, ...(all ? { open: all.els[all.made[0]].open } : {}), id: all?.made[0] ?? uid(), z: z++, x: e.x + 24, y: e.y + 24 };
    copies.set(id, copy.id);
    // a copy of a group is a group of its own; a copy of one thing in it is in it too
    if (e.group && groupOf(d.els, ids.filter((x) => d.els[x]?.group === e.group))?.how === 'all') { if (!groups.has(e.group)) groups.set(e.group, uid()); copy.group = groups.get(e.group); }
    if (holds(e)) {
      const fill = (from: El, to: El) => { to.order = (from.order ?? []).filter((c) => els[c]).map((c) => { const n = { ...els[c], id: uid(), in: to.id }; els[n.id] = n; if (holds(n)) fill(els[c], n); return n.id; }); };
      fill(e, copy);
    }
    els[copy.id] = copy;
    if (e.in && els[e.in]) {
      // in a grid: right beside the original
      els[copy.id] = { ...copy, gc: (e.gc ?? 0) + (e.gw ?? 1) };
      els[e.in] = { ...els[e.in], order: [...(els[e.in].order ?? []), copy.id] };
      settleGrid(els, e.in, [copy.id]);
    }
    made.push(copy.id);
  }
  // arrows copied along with what they join, join the copies
  for (const id of made) {
    const a = els[id];
    if (a.kind !== 'arrow') continue;
    const to = (end?: El['from']) => (end?.el ? { ...end, el: copies.get(end.el) ?? end.el } : end ? { ...end, x: end.x + 24, y: end.y + 24 } : end);
    els[id] = { ...a, from: to(a.from), to: to(a.to) };
  }
  commit({ ...d, els, spaces }, { selection: made });
}

/** Whether these can be made one group: two or more, not in a grid, and not one already. */
export const canGroup = (els: Record<string, El>, ids: string[]) => ids.length > 1 && ids.every((id) => els[id] && !els[id].in) && groupOf(els, ids)?.how !== 'all';
/** One group of all these; any groups among them become part of it. */
export function group(ids = get().selection) {
  if (!canGroup(get().doc.els, ids)) return;
  const id = uid();
  patch(ids, { group: id });
}
/** Whole groups come apart; from inside one, only what's chosen leaves it. */
export function ungroup(ids = get().selection) {
  const d = get().doc, out = ids.filter((id) => d.els[id]?.group);
  if (!out.length) return;
  const els = { ...d.els }, left = new Map<string, string[]>();
  for (const id of out) { const { group: _, ...rest } = els[id]; els[id] = rest; }
  // one on its own isn't a group
  for (const e of Object.values(els)) if (e.group) left.set(e.group, [...(left.get(e.group) ?? []), e.id]);
  for (const [g, rest] of left) if (rest.length === 1 && out.some((id) => d.els[id].group === g)) { const { group: _, ...e } = els[rest[0]]; els[rest[0]] = e; }
  commit({ ...d, els });
}

export function toFront(ids: string[]) {
  const z = topZ(get().doc, get().space);
  patch(ids, (e) => ({ z: z + ids.indexOf(e.id) }));
}

/** Opens a folder's space, or goes back up to one. */
export function enter(space: string) {
  const s = get();
  if (!s.doc.spaces[space]) return;
  const spaces = { ...s.doc.spaces, [s.space]: { ...s.doc.spaces[s.space], cam: s.cam } };
  set({ doc: { ...s.doc, spaces }, space, cam: spaces[space].cam ?? { x: 120, y: 110, k: 1 }, selection: [], editing: null, tool: 'select', overview: false, stack: null });
  save(); keepPrefs();
}

/** Workspaces: the canvases at the top, each with its own folders inside. */
export const workspaces = (d: Doc) => Object.values(d.spaces).filter((x) => !x.parent);
export const dotOf = (d: Doc, id: string) => d.spaces[id]?.color ?? WORKSPACE_COLORS[Math.max(0, workspaces(d).findIndex((w) => w.id === id)) % WORKSPACE_COLORS.length];
export function colourWorkspace(id: string, color: string) {
  const d = get().doc;
  if (d.spaces[id]) commit({ ...d, spaces: { ...d.spaces, [id]: { ...d.spaces[id], color } } });
}
export function rootOf(d: Doc, space: string) {
  let sp = d.spaces[space];
  while (sp?.parent && d.spaces[sp.parent]) sp = d.spaces[sp.parent];
  return sp?.id ?? HOME;
}
export function newWorkspace(name: string) {
  const s = get(), id = uid();
  const here = { ...s.doc.spaces[s.space], cam: s.cam };
  commit({ ...s.doc, spaces: { ...s.doc.spaces, [s.space]: here, [id]: { id, name: name.trim() || 'Workspace', parent: null } } });
  enter(id);
}
/** The welcome canvas again, as a workspace of its own. */
export function addWelcome(pics: Item[] = [], wanted = '') {
  const s = get(), id = uid(), w = welcome(id, pics);
  // its own name: Welcome, then Welcome 2, and so on
  const names = new Set(workspaces(s.doc).map((x) => x.name));
  let name = wanted.trim() || 'Welcome';
  if (!wanted.trim()) for (let n = 2; names.has(name); n++) name = `Welcome ${n}`;
  commit({ ...s.doc, spaces: { ...s.doc.spaces, [s.space]: { ...s.doc.spaces[s.space], cam: s.cam }, [id]: { id, name, parent: null, cam: w.cam }, ...insideSpaces(w.els, id) }, els: { ...s.doc.els, ...w.els } });
  enter(id);
}
export function renameWorkspace(id: string, name: string) {
  const d = get().doc;
  if (!d.spaces[id]) return;
  commit({ ...d, spaces: { ...d.spaces, [id]: { ...d.spaces[id], name: name.trim() || d.spaces[id].name } } });
}
/** Everything in it goes too: its folders, and what's in them. There's always one left. */
export function removeWorkspace(id: string) {
  const s = get(), d = s.doc, roots = workspaces(d);
  if (roots.length < 2 || !d.spaces[id]) return;
  const w = within(d, id), els = { ...d.els }, spaces = { ...d.spaces };
  w.els.forEach((x) => delete els[x]);
  w.spaces.forEach((x) => delete spaces[x]);
  for (const a of Object.values(els)) {
    if (a.kind === 'arrow' && ((a.from?.el && !els[a.from.el]) || (a.to?.el && !els[a.to.el]))) delete els[a.id];
  }
  const away = rootOf(d, s.space) === id;
  const next = roots.find((r) => r.id !== id)!.id;
  commit({ ...d, els, spaces }, away ? { space: next, cam: spaces[next].cam ?? { x: 120, y: 110, k: 1 }, selection: [], editing: null } : {});
}

export function rename(id: string, text: string) {
  const d = get().doc, e = d.els[id];
  if (!e) return;
  const els = { ...d.els, [id]: { ...e, text } };
  const spaces = e.kind === 'folder' && e.open && d.spaces[e.open] ? { ...d.spaces, [e.open]: { ...d.spaces[e.open], name: text || 'Folder' } } : d.spaces;
  commit({ ...d, els, spaces });
}

/** A place in a grid: a new row at row `r`, or on row `r` at column `c`, moving the rest of that row along. */
export interface Slot { c: number; r: number; mode?: 'row' | 'col' }

/** Takes these out of whatever grid they're in, closing up what's left. */
export function outOfGrids(els: Record<string, El>, ids: string[]) {
  const grids = new Set<string>();
  for (const id of ids) {
    const e = els[id];
    if (!e?.in || !els[e.in]) continue;
    grids.add(e.in);
    els[e.in] = { ...els[e.in], order: (els[e.in].order ?? []).filter((x) => x !== id) };
    // a colour is all colour in a grid, and a chip with its name again outside it
    els[id] = { ...e, in: undefined, gc: undefined, gr: undefined, gw: undefined, gh: undefined, ...(e.kind === 'swatch' && e.chip === 'fill' ? { chip: 'chip' as const } : {}) };
  }
  for (const g of grids) { settleGrid(els, g); tidyStack(els, g); }
}

// ---------------------------------------------------------------- stacks

/** Arrows to or from these go to (or from) that instead; one from a thing to itself goes. */
export function rejoin(els: Record<string, El>, from: string[], to: string) {
  const was = new Set(from);
  for (const a of Object.values(els)) {
    if (a.kind !== 'arrow' || !(was.has(a.from?.el ?? '') || was.has(a.to?.el ?? ''))) continue;
    const end = (p?: El['from']) => (p?.el && was.has(p.el) ? { ...p, el: to } : p), next = { ...a, from: end(a.from), to: end(a.to) };
    if (next.from?.el && next.from.el === next.to?.el) delete els[a.id]; else els[a.id] = next;
  }
}
/** A stack with one picture left is just that picture again, where the stack was; with none, it's gone. */
export function tidyStack(els: Record<string, El>, id: string) {
  const s = els[id], order = (s?.order ?? []).filter((x) => els[x]);
  if (s?.kind !== 'stack' || order.length > 1) return;
  const last = els[order[0]];
  // in a grid, the picture takes the stack's place there
  if (last && s.in && els[s.in]) {
    els[last.id] = { ...last, in: s.in, group: undefined, gc: s.gc, gr: s.gr, gw: s.gw, gh: s.gh };
    els[s.in] = { ...els[s.in], order: (els[s.in].order ?? []).map((x) => (x === id ? last.id : x)) };
    rejoin(els, [id], last.id);
  } else if (last) { els[last.id] = { ...last, in: undefined, group: s.group, x: Math.round(s.x + (s.w - last.w) / 2), y: Math.round(s.y + (s.h - last.h) / 2), z: s.z }; rejoin(els, [id], last.id); }
  delete els[id];
}
/** Pictures and stacks, two or more things in all. */
export const canStack = (els: Record<string, El>, ids: string[]) => ids.length > 1 && ids.every((id) => (els[id]?.kind === 'image' || els[id]?.kind === 'stack') && !els[id].locked);

/** Puts pictures (and all that's in other stacks) on top of a stack, in this order. */
export function ontoStack(doc: Doc, stack: string, ids: string[]): Doc {
  const els = { ...doc.els }, pics = ids.filter((id) => id !== stack).flatMap((id) => (els[id]?.kind === 'stack' ? els[id].order ?? [] : els[id]?.kind === 'image' ? [id] : []));
  if (!els[stack] || !pics.length) return doc;
  outOfGrids(els, ids.filter((id) => id !== stack && (pics.includes(id) || els[id]?.kind === 'stack') && els[id].in)); // those of another stack come with it
  for (const id of ids) if (id !== stack && els[id]?.kind === 'stack') delete els[id];
  for (const id of pics) els[id] = { ...els[id], in: stack, group: undefined, locked: undefined, space: els[stack].space };
  els[stack] = { ...els[stack], order: [...pics, ...(els[stack].order ?? []).filter((x) => !pics.includes(x))] };
  rejoin(els, [...ids.filter((id) => id !== stack), ...pics], stack);
  return { ...doc, els };
}
/** One stack of these, where they lay. When there's a stack among them already, the rest goes onto that one. */
export function stackUp(ids = get().selection) {
  const s = get(), d = s.doc;
  if (!canStack(d.els, ids)) return;
  const rs = placed(d.els, s.space), old = ids.find((id) => d.els[id].kind === 'stack');
  // in the order they're read: the first is the one on top
  const order = [...ids].sort((a, b) => (rs[a]?.y ?? 0) - (rs[b]?.y ?? 0) || (rs[a]?.x ?? 0) - (rs[b]?.x ?? 0));
  if (old) return commit(ontoStack(d, old, order), { selection: [old] });
  const box = union(ids.map((id) => rs[id]).filter(Boolean)) ?? { x: 0, y: 0, w: 240, h: 240 };
  // all from one grid: the stack goes in there, where the first of them was
  const grid = d.els[order[0]].in, first = d.els[order[0]];
  if (grid && d.els[grid]?.kind === 'grid' && ids.every((id) => d.els[id].in === grid)) {
    const cells = cellsOf(d.els[grid], d.els), q = cells[first.id], alone = !Object.entries(cells).some(([x, o]) => !ids.includes(x) && o.r < q.r + q.h && q.r < o.r + o.h);
    const at: El = { ...fresh('stack', s.space, Math.round(rs[first.id].x), Math.round(rs[first.id].y), topZ(d, s.space)), w: Math.round(rs[first.id].w), h: Math.round(rs[first.id].h) };
    return commit(intoGrid(ontoStack({ ...d, els: { ...d.els, [at.id]: at } }, at.id, order), [at.id], grid, { c: q.c, r: q.r, mode: alone ? 'row' : 'col' }), { selection: [at.id] });
  }
  const side = (k: 'w' | 'h') => Math.round(Math.max(140, Math.min(300, Math.max(...ids.map((id) => rs[id]?.[k] ?? 0)))) * 1.12);
  const w = side('w'), h = side('h'), mid = { x: Math.round(box.x + (box.w - w) / 2), y: Math.round(box.y + (box.h - h) / 2), w, h };
  // with the magnet on, never over something that isn't part of it
  const to = s.magnet ? nearestFree(mid, inTheWay(d.els, s.space, ids)) : mid;
  const at: El = { ...fresh('stack', s.space, Math.round(to.x), Math.round(to.y), topZ(d, s.space)), w, h };
  commit(ontoStack({ ...d, els: { ...d.els, [at.id]: at } }, at.id, order), { selection: [at.id] });
}
const inTheWay = (els: Record<string, El>, space: string, not: string[]) => Object.entries(placed(els, space)).filter(([x]) => !not.includes(x) && els[x]?.kind !== 'frame').map(([, r]) => r);
/** Its pictures side by side on the canvas again, each the size it was, clear of what's around. */
export function unstack(ids = get().selection) {
  const d = get().doc, els = { ...d.els }, made: string[] = [];
  for (const id of ids) {
    const s = els[id], pics = (s?.order ?? []).filter((x) => els[x]);
    if (s?.kind !== 'stack' || s.locked) continue;
    if (s.in && els[s.in]?.kind === 'grid') {
      // in a grid they stay in it, in rows from where the stack was
      const grid = s.in, l = gridLayout(els[grid], els), r = l.cells[id]?.r ?? 0, per = Math.max(1, Math.floor(Math.max(2, l.cols) / 2));
      if (pics.length) rejoin(els, [id], pics[0]);
      els[grid] = { ...els[grid], order: (els[grid].order ?? []).filter((x) => x !== id) };
      delete els[id];
      for (const p of pics) els[p] = { ...els[p], in: undefined };
      for (let i = Math.floor((pics.length - 1) / per) * per; i >= 0; i -= per) Object.assign(els, intoGrid({ ...d, els }, pics.slice(i, i + per), grid, { c: 0, r, mode: 'row' }).els);
      made.push(...pics);
      continue;
    }
    // in rows about as wide as they are tall altogether
    const wide = Math.max(...pics.map((x) => els[x].w), Math.sqrt(pics.reduce((n, x) => n + els[x].w * els[x].h, 0)) * 1.35);
    const at: Record<string, Rect> = {};
    let x = 0, y = 0, tall = 0;
    for (const p of pics) { const e = els[p]; if (x && x + e.w > wide) { x = 0; y += tall + GAP; tall = 0; } at[p] = { x, y, w: e.w, h: e.h }; x += e.w + GAP; tall = Math.max(tall, e.h); }
    const box = union(Object.values(at)) ?? { x: 0, y: 0, w: 0, h: 0 };
    delete els[id];
    const to = nearestFree({ ...box, x: Math.round(s.x + (s.w - box.w) / 2), y: Math.round(s.y + (s.h - box.h) / 2) }, inTheWay(els, s.space, pics));
    pics.forEach((p, i) => { els[p] = { ...els[p], in: undefined, x: Math.round(to.x + at[p].x), y: Math.round(to.y + at[p].y), z: s.z + i / 100 }; made.push(p); });
    if (pics.length) rejoin(els, [id], pics[0]);
  }
  if (made.length) commit({ ...d, els }, { selection: made, stack: null });
}
/** One picture off its stack, put down beside it. */
export function offStack(id: string) {
  const d = get().doc, els = { ...d.els }, stack = els[els[id]?.in ?? ''];
  if (stack?.kind !== 'stack') return;
  const was = placed(d.els, stack.space)[stack.id] ?? stack, base = stack.in && placed(d.els, stack.space)[stack.in] || was; // beside the grid, when the stack's in one
  outOfGrids(els, [id]);
  const e = els[id], to = nearestFree({ x: base.x + base.w + GAP, y: was.y, w: e.w, h: e.h }, inTheWay(els, stack.space, [id]));
  els[id] = { ...e, x: Math.round(to.x), y: Math.round(to.y), z: topZ(d, stack.space) };
  commit({ ...d, els }, els[stack.id] ? {} : { stack: null });
}
export const topOfStack = (id: string) => { const s = get().doc.els[get().doc.els[id]?.in ?? '']; if (s) patch([s.id], { order: [id, ...(s.order ?? []).filter((x) => x !== id)] }); };

/** Puts these into a grid with the first at this cell and the rest beside it; what's in the way moves down. */
export function intoGrid(doc: Doc, ids: string[], grid: string, at: Slot): Doc {
  const els = { ...doc.els };
  const g = els[grid];
  if (!g) return doc;
  const cell = cellOf(g), sizes: Record<string, { w: number; h: number }> = {};
  for (const id of ids) sizes[id] = startCells({ ...els[id], in: els[id]?.in === grid ? grid : undefined }, cell);
  outOfGrids(els, ids.filter((id) => els[id]?.in && els[id].in !== grid));
  const order = (els[grid].order ?? []).filter((x) => !ids.includes(x));
  const total = { w: ids.reduce((n, id) => n + (sizes[id]?.w ?? 0), 0), h: Math.max(1, ...ids.map((id) => sizes[id]?.h ?? 1)) };
  // make room: a whole new row pushes everything from there down; a place on a row pushes the rest of that row along
  for (const o of order) {
    const q = els[o];
    if (!q || q.gr == null || q.gc == null) continue;
    if (at.mode === 'row' && q.gr >= at.r) els[o] = { ...q, gr: q.gr + total.h };
    if (at.mode === 'col' && q.gc >= at.c && q.gr < at.r + total.h && at.r < q.gr + (q.gh ?? 1)) els[o] = { ...q, gc: q.gc + total.w };
  }
  let c = at.mode === 'row' ? 0 : at.c;
  for (const id of ids) {
    if (!els[id]) continue;
    const fresh = els[id].in !== grid;
    if (fresh && ['note', 'text', 'quote', 'table'].includes(els[id].kind)) arriving.add(id);
    els[id] = { ...els[id], ...(fresh && els[id].kind === 'swatch' ? { chip: 'fill' as const } : {}), group: undefined, in: grid, gc: Math.max(0, c), gr: Math.max(0, at.r), gw: sizes[id].w, gh: sizes[id].h };
    c += sizes[id].w;
    order.push(id);
  }
  els[grid] = { ...els[grid], order };
  // Room left in that row, columns that stay as many as they are, or something that was in this grid already: no columns are added, the row is shared.
  // Moved along in its own row it keeps its size
  if (at.mode === 'col') {
    const row = order.filter((x) => !ids.includes(x) && els[x].gr === at.r), end = Math.max(0, ...row.map((x) => (doc.els[x]?.gc ?? 0) + (doc.els[x]?.gw ?? 1)));
    const same = ids.every((id) => doc.els[id]?.in === grid && doc.els[id]?.gr === at.r), n = gridLayout(g, doc.els).cols;
    if (row.length && !same && (g.cols || ids.every((id) => doc.els[id]?.in === grid) || end < n - 0.02 || end + total.w <= n + 0.02)) {
      // taller than the row it joins: what's under the row makes way first, so it's still one row
      const was = cellsOf(g, doc.els);
      for (const id of ids) delete was[id];
      const b = blocksOf(was).find((x) => x.r === at.r), more = total.h - (b?.h ?? 0);
      if (b?.band && more > 0) for (const x of order) if (!ids.includes(x) && (els[x].gr ?? 0) >= at.r + b.h) els[x] = { ...els[x], gr: els[x].gr! + more };
      evened(els, grid, ids, n);
    }
  }
  settleGrid(els, grid, ids);
  return { ...doc, els };
}

/** For a grid: its height as laid out. */
export const gridHeight = (g: El, doc: Doc) => gridLayout(g, doc.els).h;

/** A grid with this many columns; with null, as many as what's in it needs, growing as things are added. */
export function setGridColumns(grid: string, n: number | null) {
  const s = get(), d = s.doc, g = d.els[grid];
  if (g?.kind !== 'grid') return;
  const { cols: _, ...loose } = g, next = { ...d, els: n === null ? { ...d.els, [grid]: loose } : withColumns(d.els, grid, n) };
  commit(s.clusters ? regrown(d, next, g.space) : next);
}

/** Just put into a grid: these take the rows their words need, once. After that the size is the person's. */
export const arriving = new Set<string>();
/** The most rows a thing has turned out not to fit in, and with what around it. */
const outgrown = new Map<string, { rows: number; as: string }>();
/** Words in a grid that need more (or fewer) rows: it takes them, and the rows below move. Undo needn't know. */
export function fitInGrid(id: string, rows: number) {
  const d = get().doc, e = d.els[id];
  const g = e?.in ? d.els[e.in] : undefined, now = e?.gh ?? 1;
  if (!g || now === rows) return;
  // Growing can change how wide it is, and with that how much it needs. Having outgrown a height, it doesn't go back to
  // it while its words and the columns stay what they are: it would only grow again, and so on without end.
  const as = JSON.stringify([g.cols, g.cell, g.gap, (g.order ?? []).map((x) => [x, d.els[x]?.gc, d.els[x]?.gw]), e.text, e.title, e.url, e.site?.pic, e.size, e.rows]), was = outgrown.get(id);
  if (rows < now) { if (was?.as === as && rows <= was.rows) return; }
  else outgrown.set(id, { rows: was?.as === as ? Math.max(was.rows, now) : now, as });
  const els = { ...d.els, [id]: { ...e, gh: rows } };
  settleGrid(els, g.id, [id], 'rows');
  set({ doc: { ...d, els } });
  save();
}

/** A change Undo needn't know about: a note or text growing to fit its words. */
export function quiet(id: string, p: Partial<El>) {
  const d = get().doc;
  if (!d.els[id]) return;
  set({ doc: { ...d, els: { ...d.els, [id]: { ...d.els[id], ...p } } } });
  save();
}

// for checks while developing: reach the canvas from the console
if (import.meta.env.DEV) (window as unknown as { studio: unknown }).studio = { useStudio, add, commit, intoGrid, outOfGrids, stackUp, unstack };
