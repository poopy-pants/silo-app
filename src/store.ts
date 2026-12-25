import { setAloft, type Flight } from './flight';
import { create } from 'zustand';
import { backend, native } from './backend';
import { boardSize, centredRows, docBounds, grow, overlaps, textRect, uid, union } from './geometry';
import { forget, forgetSmall, tryAgain } from './images';
import { inOrder, neat, pilesOf } from './piles';
import { hasPoster, isPdf, isVideo, posterOf } from './poster';
import { RULES } from './rules';
import { applyAccent, type Accent } from './look';
import { applySettings, DEFAULTS, type Settings } from './settings';
import { COLOUR, colourTags } from './colours';
import type { Board, Data, Doc, Folder, GridLayout, Init, Item, Kind, Mode, Placed, Rect, Smart, Sort, TextNode, Tool, Shelved } from './types';

export interface MenuEntry {
  label?: string;
  icon?: React.ComponentType<{ size?: number; className?: string }>;
  checked?: boolean;
  danger?: boolean;
  disabled?: boolean;
  sep?: boolean;
  run?: () => void;
  /** a menu that opens beside this one */
  entries?: MenuEntry[];
  /** the same, with something other than choices in it */
  panel?: () => React.ReactNode;
}
export interface MenuState { x: number; y: number; entries: MenuEntry[]; up?: boolean; right?: boolean;
  /** as wide as this; `plain`: without the frosted glass */
  width?: number; plain?: boolean;
  /** something other than choices */
  panel?: () => React.ReactNode }
interface Step { undo: () => void; redo: () => void }

/** 'all' | 'inbox' | 'favorites' | 'linked' | 'trash' | 'board:<id>' | 'folder:<id>' | 'smart:<id>' */
export type View = string;

interface State {
  ready: boolean;
  info: Init | null;
  items: Record<string, Item>;
  boards: Board[];
  folders: Folder[];
  smart: Smart[];
  docs: Record<string, Doc>;
  /** which pictures are on which board (kept apart from positions so dragging doesn't refresh lists) */
  members: Record<string, string[]>;
  view: View;
  mode: Mode;
  tool: Tool;
  selection: string[];
  editing: string | null;
  query: string;
  /** the tags to show pictures of: those with all of them, or with any */
  tags: string[];
  /** words to look for, besides what's being typed */
  terms: string[];
  anyTag: boolean;
  /** tags whose pictures are left out */
  without: string[];
  kind: Kind;
  sort: Sort;
  seed: number;
  /** the person's own order in Grid, for each place that has one */
  orders: Record<string, string[]>;
  /** PDFs on their way to another page */
  turning: Record<string, number>;
  gridSize: number;
  gridLayout: GridLayout;
  sidebar: boolean;
  /** which of the library's panels is open beside its rail */
  panel: Panel | null;
  /** boards in their panel as a list, rather than as little stacks */
  boardList: boolean;
  /** while it's away, the sidebar comes out when the mouse is at the edge */
  autohide: boolean;
  /** zen mode: only the work, over the whole screen */
  zen: boolean;
  /** the card that says where the menus went, and how they come back: only until it's been understood once */
  hid: { wide: boolean } | null;
  inspector: boolean;
  accent: Accent;
  /** the picture open in full screen */
  preview: string | null;
  /** where in the window it was, so it can fly out from there and back */
  previewFrom: Rect | null;
  flight: Flight | null;
  /** while cropping: the part that would be kept, as shares of the picture */
  crop: Rect | null;
  /** the last one that was, so its details stay at hand */
  lastOpened: string | null;
  menu: MenuState | null;
  /** a question; with `input`, one that's answered in words */
  confirm: { title: string; body: string; action: string; input?: string; hint?: string; run: (text?: string) => void;
    /** the other answer, instead of Cancel, and what it does; `gentle`: nothing is lost either way */
    cancel?: string; no?: (text?: string) => void; gentle?: boolean;
    /** clicking away answers nothing, rather than giving the other answer */
    close?: boolean } | null;
  /** the window for editing libraries */
  managing: boolean;
  /** the page of Settings that's open */
  configuring: string | null;
  /** the step of the tutorial that's on screen; below 0, the welcome */
  tour: number | null;
  settings: Settings;
  toast: string | null;
  renaming: string | null;
  /** boards whose boards inside are out of sight in the sidebar */
  closed: string[];
  /** leaves out what's on the boards inside this one */
  ownOnly: boolean;
  /** for pictures that may be the same file as another: the same if they are */
  prints: Record<string, string>;
  undoStack: Step[];
  redoStack: Step[];
  /** 'More like this': the picture, and it and the others from the most alike down */
  like: { id: string; order: string[] } | null;
  /** images just sent from the browser, waiting for boards to be picked */
  fromBrowser: { ids: string[]; site: string } | null;
}

const blank: Doc = { items: {}, texts: {} };
export const pref = <T,>(k: string, d: T): T => {
  try {
    const v = localStorage.getItem(`silo.${k}`);
    return v === null ? d : (JSON.parse(v) as T);
  } catch { return d; }
};

/** Remembers a choice for next time, unless this is only a check. */
/** Spacing started at 8 instead of 14 in 0.19: a 14 from before then becomes 8, once. */
function closer(s: Partial<Settings>): Partial<Settings> {
  try {
    if (localStorage.getItem('silo.gap8')) return s;
    localStorage.setItem('silo.gap8', '1');
    if (s.gap === 14) { const next = { ...s, gap: 8 }; localStorage.setItem('silo.settings', JSON.stringify(next)); return next; }
  } catch { /* private window */ }
  return s;
}
/** The neutral highlight took over as the starting colour with the Material look: whatever was set before turns to it, once. */
function plainer(a: Accent): Accent {
  try {
    if (localStorage.getItem('silo.plainStart')) return a;
    localStorage.setItem('silo.plainStart', '1');
    if (a === 'blue' || a === 'teal') { localStorage.setItem('silo.accent', JSON.stringify('neutral')); return 'neutral'; }
  } catch { /* private window */ }
  return a;
}
export function keep(k: string, v: unknown) {
  if (get().info?.mode !== 'normal') return;
  try { localStorage.setItem(`silo.${k}`, JSON.stringify(v)); } catch { /* private window */ }
}

export const useStore = create<State>()(() => ({
  ready: false,
  info: null,
  items: {},
  boards: [],
  folders: [],
  smart: [],
  docs: {},
  members: {},
  view: 'inbox',
  mode: 'grid',
  tool: 'select',
  selection: [],
  editing: null,
  query: '',
  tags: [],
  terms: [],
  anyTag: false,
  without: [],
  kind: 'all',
  sort: 'manual',
  seed: 1,
  orders: {},
  turning: {},
  gridSize: pref('gridSize', RULES.gridRow),
  gridLayout: pref<GridLayout>('gridLayout', 'masonry'),
  sidebar: !pref('autohide', false),
  panel: pref<Panel | null>('panel', null),
  boardList: pref('boardList', false),
  autohide: pref('autohide', false),
  zen: false,
  hid: null,
  inspector: false,
  accent: plainer(pref<Accent>('accent', 'neutral')),
  preview: null,
  previewFrom: null,
  flight: null,
  crop: null,
  lastOpened: null,
  menu: null,
  confirm: null,
  managing: false,
  configuring: null,
  like: null,
  tour: null,
  settings: { ...DEFAULTS, ...closer(pref<Partial<Settings>>('settings', {})) },
  toast: null,
  fromBrowser: null,
  renaming: null,
  closed: pref<string[]>('closed', []),
  ownOnly: false,
  prints: {},
  undoStack: [],
  redoStack: [],
}));

const set = useStore.setState;
const get = useStore.getState;

// ---------------------------------------------------------------- reading

export const docKey = (view: View) => (view.startsWith('board:') ? view.slice(6) : `@${view}`);
export const boardIdOf = (view: View) => (view.startsWith('board:') ? view.slice(6) : null);
export const isWall = (s: State) => s.mode === 'infinity';
export const docOf = (s: State, key: string) => s.docs[key] ?? blank;

/** On a board only because it's on one inside it. It has a place here, but doesn't belong here. */
const GUEST = 'sub-board';
export const isGuest = (p: Placed) => p.groupId === GUEST;
const ownIds = (d: Doc) => Object.values(d.items).filter((p) => !isGuest(p)).map((p) => p.itemId);

/** A board, and every board inside it. */
export function family(boards: Board[], id: string): string[] {
  const out = [id];
  for (let i = 0; i < out.length; i++) out.push(...boards.filter((b) => b.parentId === out[i] && !out.includes(b.id)).map((b) => b.id));
  return out;
}

const kindOk = (i: Item, k: Kind) => {
  if (k === 'images') return i.ext !== 'gif' && !hasPoster(i) && !i.embed;
  if (k === 'videos') return isVideo(i) || !!i.embed;
  if (k === 'pdfs') return isPdf(i);
  if (k === 'gifs') return i.ext === 'gif';
  if (k === 'square') return Math.abs(i.w / i.h - 1) < 0.03;
  if (k === 'liked') return i.favorite;
  if (k === 'untagged') return i.tags.length === 0;
  if (k === 'missing') return !!i.missing;
  return true;
};
/** Whether a picture's name, notes and tags have all these words. */
const says = (i: Item, words: string) => {
  const hay = `${i.name} ${i.notes} ${i.tags.join(' ')} ${colourTags(i).join(' ')} ${i.author ?? ''} ${i.location ?? ''} ${i.context ?? ''} ${i.words ?? ''}`.toLowerCase();
  // a word starting with - or @ is one it mustn't have
  return words.toLowerCase().split(/\s+/).every((w) => (w.length > 1 && (w[0] === '-' || w[0] === '@') ? !hay.includes(w.slice(1).replace(/^#/, '')) : hay.includes(w.replace(/^#/, ''))));
};
const queryOk = (i: Item, f: { query: string; tags: string[]; terms: string[]; anyTag: boolean; without?: string[] }) => {
  const has = (t: string) => (t.startsWith(COLOUR) ? colourTags(i).includes(t.slice(COLOUR.length)) : i.tags.includes(t));
  if (f.without?.some(has)) return false;
  const fits = [...f.tags.map(has), ...f.terms.map((t) => says(i, t))];
  if (fits.length && !(f.anyTag ? fits.some(Boolean) : fits.every(Boolean))) return false;
  return !f.query || says(i, f.query);
};
/** Whether anything is being searched for or filtered out. */
export const searching = (s: State) => !!(s.query || s.tags.length || s.without.length || s.terms.length || s.kind !== 'all');

/** What's on a board and the boards inside it. */
const onBoard = (s: State, board: string) => new Set(family(s.boards, board).flatMap((b) => s.members[b] ?? []));
/** The same for pictures that look alike because they're the same file. */
const sameAs = (s: State, i: Item) => (s.prints[i.id] ? `${s.prints[i.id]}|${i.crop || i.page || ''}` : i.id);
/** These, and on a board also the copies of them that don't show because they're the same file. */
function withCopies(ids: string[]): string[] {
  const s = get(), board = boardIdOf(s.view);
  if (!board) return ids;
  const same = new Set(ids.filter((id) => s.items[id]).map((id) => sameAs(s, s.items[id])));
  const more = [...onBoard(s, board)].filter((id) => s.items[id] && !s.items[id].trashed && same.has(sameAs(s, s.items[id])));
  return [...new Set([...ids, ...more])];
}

export function inView(s: State, view: View): Item[] {
  // what's gone from a linked folder is gone here too, unless it was put on a board: there it's told
  const gone = Object.values(s.items).some((i) => i.missing && i.storage === 'linked');
  const placed = gone ? new Set(Object.values(s.members).flat()) : null;
  const all = Object.values(s.items).filter((i) => !i.missing || i.storage !== 'linked' || placed!.has(i.id));
  if (view === 'trash') return all.filter((i) => i.trashed);
  const live = all.filter((i) => !i.trashed);
  if (view === 'favorites') return live.filter((i) => i.favorite);
  if (view === 'linked') return live.filter((i) => i.storage === 'linked');
  if (view === 'inbox') {
    const placed = new Set(Object.values(s.members).flat());
    return live.filter((i) => i.storage === 'copied' && !placed.has(i.id));
  }
  if (view.startsWith('folder:')) return live.filter((i) => i.folderId === view.slice(7));
  if (view.startsWith('board:')) {
    const own = new Set(s.members[view.slice(6)] ?? []), m = onBoard(s, view.slice(6));
    // a file that's here several times shows once, rather as the board's own than as that of one inside it
    const once = new Map<string, Item>();
    for (const i of live) {
      if (!m.has(i.id)) continue;
      const same = sameAs(s, i), had = once.get(same);
      if (!had || (own.has(i.id) && !own.has(had.id))) once.set(same, i);
    }
    return live.filter((i) => m.has(i.id) && once.get(sameAs(s, i)) === i);
  }
  if (view.startsWith('smart:')) {
    const f = s.smart.find((x) => x.id === view.slice(6))?.filter;
    return f ? live.filter((i) => kindOk(i, f.kind) && queryOk(i, { query: f.query, tags: f.tags ?? (f.tag ? [f.tag] : []), terms: f.terms ?? [], anyTag: !!f.anyTag, without: f.without })) : [];
  }
  return live;
}

/** Every tag in use, with how many pictures have it. */
export function tagCounts(items: Record<string, Item>): Map<string, number> {
  const out = new Map<string, number>();
  for (const i of Object.values(items)) if (!i.trashed) for (const t of i.tags) out.set(t, (out.get(t) ?? 0) + 1);
  return out;
}
/** Shows only pictures with this tag, or (out) leaves those with it out; or stops. */
export const toggleTag = (t: string, out = false) => set((s) => {
  const list = out ? s.without : s.tags, next = list.includes(t) ? list.filter((x) => x !== t) : [...list, t];
  return out ? { without: next, tags: s.tags.filter((x) => x !== t) } : { tags: next, without: s.without.filter((x) => x !== t) };
});

let lastKey: unknown[] = [];
let lastList: Item[] = [];
/** The pictures the current view shows, filtered and sorted. Same array until something relevant changes. */
export function shownItems(s: State): Item[] {
  const key = [s.items, s.members, s.smart, s.view, s.query, s.tags, s.terms, s.anyTag, s.without, s.kind, s.sort, s.seed, s.orders, s.boards, s.ownOnly, s.prints, s.like];
  if (key.length === lastKey.length && key.every((k, i) => k === lastKey[i])) return lastList;
  lastKey = key;
  if (s.like) return (lastList = s.like.order.map((id) => s.items[id]).filter((i) => i && !i.trashed && kindOk(i, s.kind) && queryOk(i, s)));
  const own = s.ownOnly && boardIdOf(s.view) ? new Set(s.members[boardIdOf(s.view)!]) : null;
  lastList = sorted(s, inView(s, s.view).filter((i) => kindOk(i, s.kind) && queryOk(i, s) && (!own || own.has(i.id))));
  return lastList;
}
function sorted(s: State, list: Item[]): Item[] {
  const rnd = (id: string) => {
    let h = s.seed * 2654435761;
    for (let n = 0; n < id.length; n++) h = Math.imul(h ^ id.charCodeAt(n), 16777619);
    return (h ^ (h >>> 13)) >>> 0;
  };
  const own = s.sort === 'manual' && s.orders[docKey(s.view)];
  if (own) {
    const place = new Map(own.map((id, n) => [id, n])); // new ones come after
    list.sort((a, b) => (place.get(a.id) ?? own.length) - (place.get(b.id) ?? own.length));
  }
  if (s.sort === 'newest') list.reverse();
  if (s.sort === 'name') list.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  if (s.sort === 'size') list.sort((a, b) => b.w * b.h - a.w * a.h);
  if (s.sort === 'shuffle') list.sort((a, b) => rnd(a.id) - rnd(b.id));
  return list;
}

/** What's on screen in Grid, in a new order. It's remembered for this place. */
export function reorder(ids: string[]) {
  if (get().like) return; // these are in the order of how alike they are
  const s = get(), key = docKey(s.view), was = { order: s.orders[key] ?? [], sort: s.sort };
  // what a search is hiding stays where it was
  const here = new Set(ids), next = [...ids];
  const order = sorted(s, inView(s, s.view)).map((i) => (here.has(i.id) ? next.shift()! : i.id));
  const show = (order: string[], sort: Sort) => {
    set((x) => {
      const orders = { ...x.orders, [key]: order };
      if (!order.length) delete orders[key];
      return { orders, sort };
    });
    void backend.saveOrder(key, order).catch(oops);
  };
  show(order, 'manual');
  remember({ undo: () => show(was.order, was.sort), redo: () => show(order, 'manual') });
}

export function viewTitle(s: State): string {
  if (s.like) return `Like “${s.items[s.like.id]?.name.replace(/\.\w{2,5}$/, '') ?? ''}”`;
  const names: Record<string, string> = { all: 'All Items', inbox: 'Uncategorised', favorites: 'Favourites', linked: 'Linked Folders', trash: 'Bin' };
  const id = s.view.split(':')[1];
  return (
    names[s.view] ??
    s.boards.find((b) => b.id === id)?.name ?? s.folders.find((f) => f.id === id)?.name ?? s.smart.find((f) => f.id === id)?.name ?? ''
  );
}

// ---------------------------------------------------------------- small actions

let toastTimer = 0;
/** Every message goes by itself after a moment, whoever put it up. One that ends in … is about something still going on, and goes when that's done. */
useStore.subscribe((s, was) => {
  if (s.toast === was.toast || !s.toast || s.toast.endsWith('…')) return;
  const mine = s.toast;
  setTimeout(() => { if (useStore.getState().toast === mine) useStore.setState({ toast: null }); }, 3600);
});
export function say(toast: string) {
  set({ toast });
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => set({ toast: null }), 3200);
}
export const oops = (e: unknown) => say(typeof e === 'string' ? e : e instanceof Error ? e.message : 'Something went wrong.');

export type Panel = 'boards' | 'searches' | 'tags' | 'linked';
/** Opens a panel beside the rail; the one that's open closes. */
export function openPanel(panel: Panel | null) {
  if (panel === get().panel) return;
  set({ panel });
  keep('panel', panel);
}

export function listBoards(boardList: boolean) { set({ boardList }); keep('boardList', boardList); }

/** The sidebar either stays in view or hides by itself, out at the left edge; there's no third way. */
export function showSidebar(sidebar = !get().sidebar) {
  set({ sidebar, autohide: !sidebar });
  keep('autohide', !sidebar);
}
export function toggleAutohide() {
  const autohide = !get().autohide;
  showSidebar(!autohide);
  say(autohide ? 'The sidebar now hides by itself. Move the mouse to the left edge to bring it out.' : 'The sidebar stays in view');
}

/** Which of Grid, Canvas and Wall each place was last seen in. */
const modes = pref<Record<string, Mode>>('modes', {});
const placeOf = (view: View) => `${get().info?.libraryPath}|${view}`;

export function setView(view: View) {
  const b = boardIdOf(view), mode = modes[placeOf(view)] === 'canvas' ? 'grid' : modes[placeOf(view)];
  if (!get().settings.keepMode && mode && mode !== get().mode) setMode(mode);
  set({ view, selection: [], editing: null, preview: null, crop: null, lastOpened: null, tool: 'select', ownOnly: false, like: null });
  if (b && !get().docs[b]) set({ docs: { ...get().docs, [b]: blank } });
}
export const setMode = (mode: Mode) => {
  if (mode === 'canvas') mode = 'grid'; // the canvas is its own place now, beside the library
  modes[placeOf(get().view)] = mode;
  keep('modes', modes);
  set({ mode, editing: null, ...(mode === 'infinity' ? { selection: [] } : {}), tool: 'select' });
};
export const setTool = (tool: Tool) => set({ tool });
export const select = (ids: string[]) => set({ selection: ids });
export const toggle = (id: string) => {
  const s = get().selection;
  set({ selection: s.includes(id) ? s.filter((x) => x !== id) : [...s, id] });
};
/** A click on a picture: full screen, with nothing highlighted. */
export function openImage(id: string, from: Rect | null = null, flight: Flight | null = null) {
  setAloft(flight);
  set({ preview: id, previewFrom: from, flight, crop: null, lastOpened: id, selection: [], editing: null });
  void checkMissing();
}
export const closeImage = () => set({ preview: null, crop: null });
export function setAccent(accent: Accent) {
  applyAccent(accent);
  set({ accent });
  keep('accent', accent);
}

/** The welcome (-1) and the tutorial. Once they've been seen or skipped the tutorial only comes back when asked for. */
let before: Pick<State, 'mode' | 'sidebar' | 'panel' | 'inspector' | 'view'> | null = null;
export const isNew = () => !pref('welcomed', false);
export function startTour(from = 0) {
  const { mode, sidebar, panel, inspector, view } = get();
  before = { mode, sidebar, panel, inspector, view };
  set({ tour: from, view: 'all', configuring: null, menu: null, preview: null, crop: null, selection: [], editing: null, sidebar: true, panel: null, inspector: false });
}
export function endTour() {
  set({ tour: null, ...before });
  before = null;
  keep('welcomed', true);
}

/** Opens Settings at a page, or with null closes it. */
export const configure = (page: string | null) => set({ configuring: page, menu: null });
export function setting(patch: Partial<Settings>) {
  const settings = { ...get().settings, ...patch };
  applySettings(settings);
  if (patch.corner !== undefined) forgetSmall();
  set({ settings });
  keep('settings', settings);
}
/** Takes a board, and those inside it, out of the sidebar, or brings it back. */
export function archive(id: string, on = true) {
  const s = get(), list = s.settings.archived.filter((x) => x !== id);
  // one inside an archived board can only be seen if that one can
  const up: string[] = [];
  for (let b = s.boards.find((x) => x.id === id)?.parentId; b && !up.includes(b); b = s.boards.find((x) => x.id === b)?.parentId) up.push(b);
  setting({ archived: on ? [...list, id] : list.filter((x) => !up.includes(x)) });
  if (!on) return;
  if (family(s.boards, id).includes(boardIdOf(s.view) ?? '')) setView('all');
  say('Archived. It\'s in Settings, under Boards.');
}

let copied: string[] = [];
export function copyTags(ids: string[]) {
  const tags = [...new Set(ids.flatMap((id) => get().items[id]?.tags ?? []))];
  if (!tags.length) return say('No tags to copy.');
  copied = tags;
  say(`Copied ${tags.length} ${tags.length === 1 ? 'tag' : 'tags'}`);
}
export function pasteTags(ids: string[]) {
  if (!copied.length) return say('Copy the tags of an image first.');
  for (const t of copied) tagItems(ids, t);
  say(`Added ${copied.join(', ')}`);
}

// ---------------------------------------------------------------- undo

function remember(step: Step) {
  set((s) => ({ undoStack: [...s.undoStack.slice(-RULES.undoSteps + 1), step], redoStack: [] }));
}
export function undo() {
  const s = get();
  const step = s.undoStack.at(-1);
  if (!step) return;
  set({ undoStack: s.undoStack.slice(0, -1), redoStack: [...s.redoStack, step], editing: null });
  step.undo();
}
export function redo() {
  const s = get();
  const step = s.redoStack.at(-1);
  if (!step) return;
  set({ redoStack: s.redoStack.slice(0, -1), undoStack: [...s.undoStack, step], editing: null });
  step.redo();
}

// ---------------------------------------------------------------- boards and what's on them

const timers = new Map<string, number>();
function saveSoon(key: string) {
  clearTimeout(timers.get(key));
  timers.set(key, window.setTimeout(() => { timers.delete(key); void backend.saveBoard(key, docOf(get(), key)).catch(oops); }, 350));
}
export async function flushSaves() {
  const keys = [...timers.keys()];
  for (const k of keys) { clearTimeout(timers.get(k)); timers.delete(k); }
  await Promise.all(keys.map((k) => backend.saveBoard(k, docOf(get(), k)).catch(oops)));
}

/** Puts a new version of a board on screen without adding an undo step. */
export function showDoc(key: string, doc: Doc) {
  set((s) => {
    const ids = ownIds(doc);
    const real = !key.startsWith('@');
    const changed = real && ids.length !== (s.members[key]?.length ?? 0);
    return { docs: { ...s.docs, [key]: doc }, ...(changed ? { members: { ...s.members, [key]: ids } } : {}) };
  });
  saveSoon(key);
}

/** The same, remembering how it was so it can be undone. */
export function commitDoc(key: string, next: Doc, prev = docOf(get(), key)) {
  if (next === prev) return;
  showDoc(key, next);
  remember({ undo: () => showDoc(key, prev), redo: () => showDoc(key, next) });
}

/** Several boards at once, as one step to undo. */
function commitDocs(next: Record<string, Doc>) {
  const s = get();
  const keys = Object.keys(next).filter((k) => next[k] !== docOf(s, k));
  if (!keys.length) return;
  const prev = Object.fromEntries(keys.map((k) => [k, docOf(s, k)]));
  const show = (docs: Record<string, Doc>) => keys.forEach((k) => showDoc(k, docs[k]));
  show(next);
  remember({ undo: () => show(prev), redo: () => show(next) });
}

/** A board and the boards inside it, with these pictures taken off them all. `into`: the one they're going to. */
function without(board: string, ids: string[], into?: string): Record<string, Doc> {
  const s = get();
  const out: Record<string, Doc> = {};
  for (const b of family(s.boards, board)) {
    const doc = docOf(s, b);
    if (b === into || !ids.some((id) => doc.items[id])) continue;
    const items = { ...doc.items };
    // going to a board inside this one, so it's still seen here, where it was
    const stays = !!into && family(s.boards, b).includes(into);
    for (const id of ids) {
      if (!items[id]) continue;
      if (stays) items[id] = { ...items[id], groupId: GUEST };
      else delete items[id];
    }
    out[b] = { ...doc, items };
  }
  return out;
}

export const topZ = (doc: Doc) => Math.max(0, ...Object.values(doc.items).map((p) => p.z), ...Object.values(doc.texts).map((t) => t.z));

function place(doc: Doc, items: Item[], at?: { x: number; y: number }, guests = false): Doc {
  // one that was only seen here now belongs here too
  const moved = guests ? [] : items.map((i) => doc.items[i.id]).filter((p) => p && isGuest(p));
  if (moved.length) doc = { ...doc, items: { ...doc.items, ...Object.fromEntries(moved.map((p) => [p.itemId, { ...p, groupId: null }])) } };
  const fresh = items.filter((i) => !doc.items[i.id]);
  if (!fresh.length) return doc;
  const boxes = fresh.map((i) => ({ id: i.id, ...boardSize(i) }));
  const rects = centredRows(boxes, at?.x ?? 0, at?.y ?? 0);
  let dy = 0;
  if (!at) {
    const b = docBounds(doc);
    const top = Math.min(...Object.values(rects).map((r) => r.y));
    if (b) dy = b.y + b.h + RULES.itemGap * 2 - top;
  }
  let z = topZ(doc);
  const out = { ...doc.items };
  for (const [id, r] of Object.entries(rects)) out[id] = { itemId: id, ...r, y: r.y + dy, z: ++z, ...(guests ? { groupId: GUEST } : {}) };
  // dropped onto a pile: they join the end of it
  if (at) {
    for (const pile of pilesOf(Object.values(out))) {
      const before = inOrder(pile.filter((p) => doc.items[p.itemId]));
      if (!before.length || before.length === pile.length) continue;
      const rects = neat(before, [...before, ...inOrder(pile.filter((p) => !doc.items[p.itemId]))]);
      for (const [id, r] of Object.entries(rects)) out[id] = { ...out[id], ...r };
    }
  }
  return { ...doc, items: out };
}

/** An automatic layout for pictures that have no position yet: in library views, and those on boards inside this one. */
export function layoutMissing(key: string, items: Item[]) {
  const s = get(), doc = docOf(s, key), board = !key.startsWith('@');
  let next = doc;
  if (board && Object.values(doc.items).some(isGuest)) {
    // those that have left the boards inside leave here too
    const here = new Set(inView(s, `board:${key}`).map((i) => i.id));
    const kept = Object.entries(doc.items).filter(([id, p]) => !isGuest(p) || here.has(id));
    if (kept.length < Object.keys(doc.items).length) next = { ...doc, items: Object.fromEntries(kept) };
  }
  next = place(next, items, undefined, board);
  if (next !== doc) showDoc(key, next);
}

/** Takes images off one board, and only that one. */
export function takeOffBoard(ids: string[], board: string) {
  const doc = docOf(get(), board), items = { ...doc.items };
  for (const id of ids) if (items[id] && !isGuest(items[id])) delete items[id];
  commitDoc(board, { ...doc, items });
  say(`Taken off ${get().boards.find((b) => b.id === board)?.name ?? 'the board'}`);
}
export function addToBoard(ids: string[], board: string, at?: { x: number; y: number }) {
  const s = get();
  const doc = docOf(s, board);
  const fresh = ids.filter((id) => s.items[id] && (!doc.items[id] || isGuest(doc.items[id])));
  if (!fresh.length) return say('Already on that board.');
  commitDoc(board, place(doc, fresh.map((id) => s.items[id]), at));
  say(`Added ${fresh.length} ${fresh.length === 1 ? 'image' : 'images'} to ${s.boards.find((b) => b.id === board)?.name}`);
}

/** From one board (and the boards inside it) to another. */
function moveToBoard(ids: string[], from: string, to: string) {
  const s = get(), all = withCopies(ids);
  let there = place(docOf(s, to), ids.map((id) => s.items[id]));
  // copies that don't show go along, to the same spot
  for (const id of all) {
    const lead = ids.find((x) => sameAs(s, s.items[x]) === sameAs(s, s.items[id]));
    if (lead && !ids.includes(id) && (!there.items[id] || isGuest(there.items[id]))) there = { ...there, items: { ...there.items, [id]: { ...there.items[lead], itemId: id } } };
  }
  const next = { ...without(from, all, to), [to]: there };
  if (Object.entries(next).every(([k, d]) => d === docOf(s, k))) return say('Already on that board.');
  commitDocs(next);
  set({ selection: [] });
  say(`Moved ${ids.length} ${ids.length === 1 ? 'image' : 'images'} to ${s.boards.find((b) => b.id === to)?.name}`);
}

/** Pictures let go on a place in the sidebar. From a board to a board they move, or with `copy` end up on both. */
export function dropOn(target: string, chosen: string[], copy = false) {
  const s = get();
  const ids = chosen.filter((id) => s.items[id]);
  if (!ids.length) return;
  if (target === 'favorites') return setFavorite(ids, true);
  if (target === 'trash') return trash(ids);
  const to = boardIdOf(target), from = boardIdOf(s.view);
  if (to && from && !copy) moveToBoard(ids, from, to);
  else if (to) addToBoard(ids, to);
}

/** Puts the boards inside a board out of sight in the sidebar, or back. */
export function foldBoard(id: string, closed = !get().closed.includes(id)) {
  const s = get();
  const list = s.closed.filter((x) => x !== id);
  if (closed) list.push(id);
  set({ closed: list });
  keep('closed', list);
  // the one that was open is out of sight now
  if (closed && family(s.boards, id).slice(1).includes(boardIdOf(s.view) ?? '')) setView(`board:${id}`);
}

export function newBoard(parentId: string | null = null, name = 'Untitled Board') {
  const b: Board = { id: uid(), parentId, name, sort: Date.now() };
  set((s) => ({ boards: [...s.boards, b], docs: { ...s.docs, [b.id]: blank }, members: { ...s.members, [b.id]: [] } }));
  void backend.upsertBoard(b).catch(oops);
  return b;
}
/** Puts a board inside another, or with null at the top; beside one that's there already, or last. */
export function moveBoard(id: string, parentId: string | null, by?: { id: string; after: boolean }) {
  const s = get(), b = s.boards.find((x) => x.id === id);
  if (!b || (parentId && family(s.boards, id).includes(parentId))) return;
  const kin = s.boards.filter((x) => x.parentId === parentId && x.id !== id);
  const n = by ? kin.findIndex((x) => x.id === by.id) + +by.after : kin.length;
  const order = [...kin.slice(0, n), b, ...kin.slice(n)];
  // it gets a number between its neighbours'; they only change theirs if there's no room
  let low = -Infinity;
  const next = order.map((x) => {
    const up = kin[n]?.sort;
    let sort = x !== b ? x.sort : low === -Infinity ? (up === undefined ? x.sort : up - 1) : up === undefined ? low + 1 : (low + up) / 2;
    if (sort <= low) sort = low + 1;
    low = sort;
    return { id: x.id, parentId, sort };
  });
  const was = order.map((x) => ({ id: x.id, parentId: x.parentId, sort: x.sort }));
  const differ = next.flatMap((x, i) => (x.sort === was[i].sort && x.parentId === was[i].parentId ? [] : [i]));
  if (!differ.length) return;
  const put = (list: typeof was) => {
    set((t) => ({ boards: t.boards.map((x) => ({ ...x, ...list.find((y) => y.id === x.id) })).sort((p, q) => p.sort - q.sort) }));
    for (const x of get().boards) if (list.some((y) => y.id === x.id)) void backend.upsertBoard(x).catch(oops);
  };
  const to = differ.map((i) => next[i]), back = differ.map((i) => was[i]);
  put(to);
  remember({ undo: () => put(back), redo: () => put(to) });
  if (b.parentId === parentId) return;
  if (parentId) foldBoard(parentId, false);
  const parent = s.boards.find((x) => x.id === parentId);
  say(parent ? `Moved “${b.name}” into “${parent.name}”` : `Moved “${b.name}” out`);
}
export function renameBoard(id: string, name: string) {
  const b = get().boards.find((x) => x.id === id);
  if (!b || !name.trim()) return;
  const next = { ...b, name: name.trim() };
  set((s) => ({ boards: s.boards.map((x) => (x.id === id ? next : x)) }));
  void backend.upsertBoard(next).catch(oops);
}
export function askRemoveBoard(id: string) {
  const b = get().boards.find((x) => x.id === id);
  if (b) set({ confirm: { title: `Delete “${b.name}”?`, body: 'Its layout goes away, along with any boards inside it. The images stay in your library.', action: 'Delete', run: () => removeBoard(id) } });
}
export function removeBoard(id: string) {
  const s = get();
  const doomed = [id];
  for (let i = 0; i < doomed.length; i++) doomed.push(...s.boards.filter((b) => b.parentId === doomed[i]).map((b) => b.id));
  const gone = new Set(doomed);
  set({
    boards: s.boards.filter((b) => !gone.has(b.id)),
    members: Object.fromEntries(Object.entries(s.members).filter(([k]) => !gone.has(k))),
    docs: Object.fromEntries(Object.entries(s.docs).filter(([k]) => !gone.has(k))),
    ...(gone.has(boardIdOf(s.view) ?? '') ? { view: 'inbox', selection: [] } : {}),
    // steps that touch a deleted board can't be replayed
    undoStack: [],
    redoStack: [],
  });
  for (const b of doomed) { clearTimeout(timers.get(b)); timers.delete(b); void backend.deleteBoard(b).catch(oops); }
}

export function saveSmart(name: string) {
  const s = get();
  const f: Smart = { id: uid(), name, filter: { query: s.query, kind: s.kind, tag: s.tags[0] ?? null, tags: s.tags, terms: s.terms, anyTag: s.anyTag, without: s.without } };
  set({ smart: [...s.smart, f], query: '', kind: 'all', tags: [], without: [], terms: [], renaming: `smart:${f.id}` });
  void backend.upsertSmart(f).catch(oops);
  setView(`smart:${f.id}`);
}
export function renameSmart(id: string, name: string) {
  const f = get().smart.find((x) => x.id === id);
  if (!f || !name.trim()) return;
  const next = { ...f, name: name.trim() };
  set((s) => ({ smart: s.smart.map((x) => (x.id === id ? next : x)) }));
  void backend.upsertSmart(next).catch(oops);
}
export function removeSmart(id: string) {
  set((s) => ({ smart: s.smart.filter((x) => x.id !== id), ...(s.view === `smart:${id}` ? { view: 'inbox' } : {}) }));
  void backend.deleteSmart(id).catch(oops);
}

// ---------------------------------------------------------------- pictures

export function patchItems(ids: string[], patch: Partial<Item>) {
  set((s) => {
    const items = { ...s.items };
    for (const id of ids) if (items[id]) items[id] = { ...items[id], ...patch };
    return { items };
  });
  void backend.updateItems(ids, patch).catch(oops);
}
/** Puts a tag on these pictures, or takes it off. */
export function tagItems(ids: string[], tag: string, on = true) {
  const s = get(), alike = new Map<string, { ids: string[]; tags: string[] }>();
  for (const id of ids) {
    const i = s.items[id];
    if (!i || i.tags.includes(tag) === on) continue;
    const tags = on ? [...i.tags, tag] : i.tags.filter((t) => t !== tag), k = JSON.stringify(tags), had = alike.get(k);
    if (had) had.ids.push(id); else alike.set(k, { ids: [id], tags });
  }
  for (const g of alike.values()) patchItems(g.ids, { tags: g.tags });
}
/** Gives everything on a board a tag of the board's name. */
export function tagBoard(board: string) {
  const s = get(), tag = (s.boards.find((b) => b.id === board)?.name ?? '').trim().replace(/^#/, '').toLowerCase();
  if (!tag) return;
  const ids = (s.members[board] ?? []).filter((id) => s.items[id] && !s.items[id].tags.includes(tag));
  tagItems(ids, tag);
  say(ids.length ? `Tagged ${ids.length} ${ids.length === 1 ? 'image' : 'images'} “${tag}”` : `Everything on it is tagged “${tag}” already`);
}
/** Gives pictures these tags, those that end up alike in one go. */
function putTags(to: Record<string, string[]>) {
  const alike = new Map<string, string[]>();
  for (const [id, tags] of Object.entries(to)) if (get().items[id]) alike.set(JSON.stringify(tags), [...(alike.get(JSON.stringify(tags)) ?? []), id]);
  for (const [tags, ids] of alike) patchItems(ids, { tags: JSON.parse(tags) as string[] });
}
/** Changes tags everywhere: on every picture, those in the Trash too, in saved searches, and in what's being looked for. One step to undo. */
function retag(change: (t: string) => string | null) {
  const swap = (tags: string[]) => [...new Set(tags.map(change).filter((t): t is string => t !== null))];
  const same = (a: string[], b: string[]) => a.join('\n') === b.join('\n');
  const s = get(), was: Record<string, string[]> = {}, now: Record<string, string[]> = {};
  for (const i of Object.values(s.items)) { const to = swap(i.tags); if (!same(to, i.tags)) { was[i.id] = i.tags; now[i.id] = to; } }
  const folders: [Smart, Smart][] = [];
  for (const f of s.smart) {
    const had = f.filter.tags ?? (f.filter.tag ? [f.filter.tag] : []), tags = swap(had);
    // one that only looked for a deleted tag goes on looking for it, rather than showing everything
    if (same(tags, had) || !(tags.length || f.filter.query || f.filter.terms?.length || f.filter.kind !== 'all')) continue;
    folders.push([f, { ...f, filter: { ...f.filter, tags, tag: tags[0] ?? null } }]);
  }
  const put = (to: Record<string, string[]>, side: 0 | 1) => {
    putTags(to);
    for (const pair of folders) {
      const f = get().smart.find((x) => x.id === pair[0].id);
      if (!f) continue;
      const next = { ...f, filter: pair[side].filter };
      set((x) => ({ smart: x.smart.map((y) => (y.id === f.id ? next : y)) }));
      void backend.upsertSmart(next).catch(oops);
    }
    const there = tagCounts(get().items);
    set((x) => ({ tags: side ? swap(x.tags) : x.tags.filter((t) => there.has(t) || t.startsWith(COLOUR)), without: side ? swap(x.without) : x.without.filter((t) => there.has(t) || t.startsWith(COLOUR)) }));
  };
  put(now, 1);
  remember({ undo: () => put(was, 0), redo: () => put(now, 1) });
}
export function renameTag(from: string, to: string) { retag((t) => (t === from ? to : t)); say(`Renamed “${from}” to “${to}”`); }
export function deleteTags(tags: string[]) { retag((t) => (tags.includes(t) ? null : t)); say(tags.length === 1 ? `Deleted “${tags[0]}”` : `Deleted ${tags.length} tags`); }
/** Whether this computer can say what's in an image. */
export const canAutoTag = () => get().info?.platform === 'macos';
let tagging = false;
/** Tags for what the Mac sees in these images. Nothing leaves the computer, and it's one step to undo. */
export async function autoTag(ids: string[]) {
  if (tagging) return;
  tagging = true;
  const library = get().info?.libraryPath, was: Record<string, string[]> = {}, now: Record<string, string[]> = {};
  try {
    for (const [n, id] of ids.entries()) {
      clearTimeout(toastTimer);
      set({ toast: ids.length > 1 ? `Looking at image ${n + 1} of ${ids.length}…` : 'Looking at the image…' });
      const words = await backend.recognise(id).catch((e) => { if (ids.length === 1) throw e; return [] as string[]; });
      if (get().info?.libraryPath !== library) return set({ toast: null });
      const had = get().items[id]?.tags, more = words.filter((w) => !had?.some((t) => t.toLowerCase() === w));
      if (!had || !more.length) continue;
      was[id] = had;
      now[id] = [...had, ...more];
      patchItems([id], { tags: now[id] });
    }
    const done = Object.keys(now), tags = done.reduce((a, id) => a + now[id].length - was[id].length, 0);
    if (!done.length) return say(ids.length === 1 ? 'No new tags for this image.' : 'No new tags for these images.');
    remember({ undo: () => putTags(was), redo: () => putTags(now) });
    say(done.length === 1 ? `Added ${now[done[0]].slice(was[done[0]].length).join(', ')}` : `Added ${tags} tags to ${done.length} images`);
  } catch (e) { oops(e); } finally { tagging = false; }
}
export function setFavorite(ids: string[], favorite: boolean) { patchItems(ids, { favorite }); }

export function trash(ids: string[], trashed = true, sure = false) {
  if (!ids.length) return;
  if (trashed && !sure && get().settings.askTrash) {
    return set({ confirm: { title: ids.length === 1 ? 'Move this image to the Bin?' : `Move ${ids.length} images to the Bin?`, body: 'You can put it back any time.'.replace('it', ids.length === 1 ? 'it' : 'them'), action: 'Move', run: () => trash(ids, true, true) } });
  }
  if (trashed) ids = withCopies(ids);
  patchItems(ids, { trashed });
  set({ selection: [] });
  remember({ undo: () => patchItems(ids, { trashed: !trashed }), redo: () => patchItems(ids, { trashed }) });
}

/** Out of the library for good. */
/** Gone for good from the library; from the Bin, originals in linked folders too, when that's the setting. */
export function wipe(list: string[], originals = false) {
  const ids = new Set(list);
  const linked = list.filter((id) => get().items[id]?.storage === 'linked').length;
  set((s) => {
    const strip = (d: Doc): Doc => ({ ...d, items: Object.fromEntries(Object.entries(d.items).filter(([k]) => !ids.has(k))) });
    return {
      items: Object.fromEntries(Object.entries(s.items).filter(([k]) => !ids.has(k))), selection: [], undoStack: [], redoStack: [],
      docs: Object.fromEntries(Object.entries(s.docs).map(([k, d]) => [k, strip(d)])),
      members: Object.fromEntries(Object.entries(s.members).map(([k, m]) => [k, m.filter((x) => !ids.has(x))])),
    };
  });
  void backend.deleteItems(list, originals && linked > 0).then((n) => { if (n) say(`${n} ${n === 1 ? 'original' : 'originals'} moved to your computer’s Bin`); }).catch(oops);
}
/** What deleting for good does to originals in linked folders, in words. */
const originalsWord = (ids: string[]) => {
  const s = get(), linked = ids.filter((id) => s.items[id]?.storage === 'linked').length;
  if (!linked) return 'Copies in the library are removed from disk.';
  return s.settings.binOriginals ? `${linked === ids.length ? 'Their' : `The ${linked} from linked folders have their`} original files moved to your computer’s Bin too.` : 'Originals in linked folders are left alone.';
};
export function emptyTrash() {
  const ids = inView(get(), 'trash').map((i) => i.id);
  if (ids.length) deleteForever(ids, 'Empty the Bin?', `${ids.length === 1 ? 'The image in it is' : `The ${ids.length} images in it are`} deleted for good. ${originalsWord(ids)}`, 'Empty Bin');
}
/** Deletes what has been in the Trash for longer than was chosen in Settings. */
async function purge() {
  const days = get().settings.purge, library = get().info?.libraryPath;
  if (!days) return;
  try {
    const ids = (await backend.oldTrash(days)).filter((id) => get().items[id]?.trashed);
    if (ids.length && get().info?.libraryPath === library) wipe(ids, get().settings.binOriginals);
  } catch { /* next time */ }
}

export function deleteForever(ids: string[], title = ids.length === 1 ? 'Delete this image for good?' : `Delete ${ids.length} images for good?`, body = originalsWord(ids), action = 'Delete') {
  set({
    confirm: {
      title, body, action,
      run: () => wipe(ids, get().settings.binOriginals),
    },
  });
}

/** Backspace: off the board on a board, to the trash in the library, for good in the trash. */
export function removeSelected(chosen = get().selection, offBoard = get().settings.offBoard) {
  const s = get();
  if (!chosen.length) return;
  const key = docKey(s.view);
  const doc = docOf(s, key);
  const ids = chosen.filter((id) => s.items[id]);
  const texts = chosen.filter((id) => doc.texts[id]);
  const board = boardIdOf(s.view);
  if (board && !offBoard && ids.length) {
    if (texts.length) commitDoc(key, { ...doc, texts: Object.fromEntries(Object.entries(doc.texts).filter(([k]) => !texts.includes(k))) });
    return trash(ids);
  }
  if (board || texts.length) {
    const all = withCopies(ids);
    const docs = board ? without(board, all) : {};
    const next: Doc = { ...(docs[key] ?? doc), texts: { ...doc.texts } };
    for (const t of texts) delete next.texts[t];
    commitDocs({ ...docs, [key]: next });
    set({ selection: [] });
    const inside = s.boards.filter((b) => b.id !== key && docs[b.id] && all.some((id) => s.members[b.id]?.includes(id)));
    if (inside.length) say(`Taken off ${inside.length === 1 ? inside[0].name : `${inside.length} boards`}`);
    if (board || !ids.length) return;
  }
  if (s.view === 'trash') deleteForever(ids);
  else trash(ids);
}

const sameFile = (i: Item) => (hasPoster(i) ? `${i.ext}|${i.size}` : `${i.ext}|${i.w}|${i.h}|${i.size}`);

/** New pictures come in. One that's here already is only added again if that's what's wanted. */
export function arrive(items: Item[], at?: { x: number; y: number }) {
  if (!items.length) return;
  const s = get(), fresh = new Set(items.map((i) => i.id)), alike = new Set(items.map(sameFile));
  const had = s.settings.duplicates === 'both' ? [] : Object.values(s.items).filter((i) => !fresh.has(i.id) && !i.trashed && !i.missing && !i.crop && alike.has(sameFile(i)));
  if (had.length) void arriveAgain(items, had, at);
  else settle(items, at);
}
async function arriveAgain(items: Item[], had: Item[], at?: { x: number; y: number }) {
  const library = get().info?.libraryPath;
  const prints = await backend.fingerprints([...items, ...had].map((i) => i.id)).catch(() => ({} as Record<string, string>));
  if (get().info?.libraryPath !== library) return;
  const mine = new Map(had.filter((i) => prints[i.id]).map((i) => [prints[i.id], i.id]));
  const again = items.filter((i) => prints[i.id] && mine.has(prints[i.id]));
  if (!again.length) return settle(items, at);
  const both = () => { if (get().info?.libraryPath === library) settle(items, at); };
  const use = () => {
    if (get().info?.libraryPath !== library) return;
    const ids = new Set(again.map((i) => i.id));
    set((s) => ({ items: Object.fromEntries(Object.entries(s.items).filter(([k]) => !ids.has(k))) }));
    void backend.deleteItems([...ids]).catch(oops);
    const list = items.map((i) => (ids.has(i.id) ? get().items[mine.get(prints[i.id])!] : i)).filter(Boolean);
    settle([...new Map(list.map((i) => [i.id, i])).values()], at);
    if (list.length === again.length) say(again.length === 1 ? 'You already have that image, so it wasn\'t added again' : 'You already have those images, so they weren\'t added again');
  };
  if (get().settings.duplicates === 'mine') return use();
  const n = again.length;
  set({ confirm: {
    title: n === 1 ? 'You already have this image' : `You already have ${n} of these images`,
    body: n === 1 ? `“${again[0].name}” is in this library. Use that one, or keep both?` : 'Use the ones in this library, or keep both?',
    action: n === 1 ? 'Use mine' : 'Use those', cancel: 'Keep both', gentle: true, run: use, no: both,
  } });
}
/** New pictures join the view: at a spot on the canvas, or at the end of the board. */
function settle(items: Item[], at?: { x: number; y: number }) {
  set((s) => {
    const next = { ...s.items };
    for (const i of items) next[i.id] = i;
    return { items: next };
  });
  const s = get();
  const key = docKey(s.view);
  const board = boardIdOf(s.view);
  const n = `${items.length} ${items.length === 1 ? 'image' : 'images'}`;
  if (board || (at && ['all', 'inbox'].includes(s.view))) {
    const doc = docOf(s, key);
    if (board) commitDoc(key, place(doc, items, at));
    else showDoc(key, place(doc, items, at));
    set({ selection: [] });
  }
  say(board ? `Added ${n} to ${viewTitle(s)}` : `Added ${n} to Uncategorised`);
}

export async function importing(work: Promise<Item[]>, at?: { x: number; y: number }) {
  try { arrive(await during(work), at); } catch (e) { oops(e); }
}

export async function importFiles(files: { name: string; data: Blob }[], at?: { x: number; y: number }, quiet = false): Promise<Item[]> {
  const got: Item[] = [];
  let bad = 0;
  for (const [n, f] of files.entries()) {
    if (files.length > 4) set({ toast: `Importing ${n + 1} of ${files.length}…` });
    try { got.push(...(await during(backend.importFile(f.name, f.data)))); } catch { bad++; }
  }
  if (got.length) arrive(got, at);
  else if (files.length && !quiet) say('No images, videos or PDFs this app can read.');
  if (got.length && bad) say(`Added ${got.length}, skipped ${bad} that couldn't be read`);
  return got;
}

/** Pictures from the web: for each one, the addresses it could be at. */
export async function importWeb(groups: string[][], page = '', at?: { x: number; y: number }, quiet = false): Promise<boolean> {
  const got: Item[] = [];
  let problem: unknown;
  for (const [n, urls] of groups.entries()) {
    clearTimeout(toastTimer);
    set({ toast: groups.length > 1 ? `Fetching image ${n + 1} of ${groups.length}…` : 'Fetching the image…' });
    try { got.push(...(await during(backend.importWeb(urls, page)))); } catch (e) { problem = e; }
  }
  if (got.length) arrive(got, at);
  else if (quiet) set({ toast: null });
  else oops(problem);
  return got.length > 0;
}

export async function linkFolder() {
  try {
    if (!backend.linkFolder) return;
    const r = await during(backend.linkFolder());
    if (!r) return;
    const [f, items] = r;
    set((s) => ({
      folders: s.folders.some((x) => x.id === f.id) ? s.folders : [...s.folders, f],
      items: { ...s.items, ...Object.fromEntries(items.map((i) => [i.id, i])) },
    }));
    setView(`folder:${f.id}`);
    say(`Linked ${f.name}: ${items.length} ${items.length === 1 ? 'file' : 'files'}`);
    void dressLate();
  } catch (e) { oops(e); }
}
export function askUnlink(id: string) {
  const s = get(), f = s.folders.find((x) => x.id === id), n = Object.values(s.items).filter((i) => i.folderId === id).length;
  if (!f) return;
  // nothing in it, nothing to lose
  if (!n) return unlinkFolder(id);
  set({ confirm: { title: `Stop linking “${f.name}”?`, body: `${n === 1 ? 'Its image leaves' : `Its ${n} images leave`} Silo, and any board or canvas ${n === 1 ? 'it’s' : 'they’re'} on. The folder and its files stay on your computer as they are.`, action: 'Stop linking', run: () => unlinkFolder(id) } });
}
export function unlinkFolder(id: string) {
  set((s) => {
    const gone = new Set(Object.values(s.items).filter((i) => i.folderId === id).map((i) => i.id));
    const items = Object.fromEntries(Object.entries(s.items).filter(([k]) => !gone.has(k)));
    return {
      items,
      folders: s.folders.filter((f) => f.id !== id),
      members: Object.fromEntries(Object.entries(s.members).map(([k, m]) => [k, m.filter((x) => !gone.has(x))])),
      docs: Object.fromEntries(Object.entries(s.docs).map(([k, d]) => [k, { ...d, items: Object.fromEntries(Object.entries(d.items).filter(([i]) => !gone.has(i))) }])),
      ...(s.view === `folder:${id}` ? { view: s.folders.length > 1 ? 'linked' : 'all', selection: [] } : {}),
    };
  });
  void backend.unlinkFolder(id).catch(oops);
}

/** The files themselves, copied to a folder the person chooses. Whether it was done. */
export async function exportFiles(ids: string[]): Promise<boolean> {
  try {
    const n = await backend.exportItems(ids);
    if (n === null) return false;
    say(`Exported ${n} ${n === 1 ? 'file' : 'files'}`);
    return true;
  } catch (e) { oops(e); return false; }
}

/** The canvas as it first was: every picture at its normal size, all in one pile. */
export function resetLayout() {
  const s = get();
  const key = docKey(s.view), doc = docOf(s, key);
  const list = [...new Set([...shownItems(s), ...inView(s, s.view)])]; // also what a search is hiding right now
  if (!list.length) return;
  const rects = centredRows(list.map((i) => ({ id: i.id, ...boardSize(i) })));
  const items = { ...doc.items };
  const own = boardIdOf(s.view) ? new Set(s.members[key]) : null;
  list.forEach((i, n) => { items[i.id] = { itemId: i.id, ...rects[i.id], z: n + 1, ...(own && !own.has(i.id) ? { groupId: GUEST } : {}) }; });
  // words that would lie on the pictures move up above them
  const texts = { ...doc.texts }, box = union(Object.values(rects))!, words = Object.values(texts).map(textRect);
  if (words.some((r) => overlaps(r, grow(box, 14)))) {
    const w = union(words)!, dy = box.y - 40 - (w.y + w.h);
    for (const t of Object.values(doc.texts)) texts[t.id] = { ...t, y: t.y + dy };
  }
  set({ selection: [] });
  commitDoc(key, { items, texts });
}
export function askReset(after: () => void) {
  set({ confirm: {
    title: 'Reset the layout?',
    body: 'Every image on this canvas goes back to its normal size, all together in one group. You can still undo it.',
    action: 'Reset',
    run: () => { resetLayout(); after(); },
  } });
}

// ---------------------------------------------------------------- cropping

export const canCrop = (i: Item | undefined) => !!i && !i.missing && !i.embed && !['gif', 'svg'].includes(i.ext) && !hasPoster(i);

export function startCrop(id: string, from: Rect | null) {
  if (!canCrop(get().items[id])) return say('Only still images can be cropped.');
  if (get().preview !== id) openImage(id, from);
  set({ crop: { x: 0, y: 0, w: 1, h: 1 } });
}

/** Keeps what's inside the frame. The original file is never changed, so it can always come back. */
export async function applyCrop() {
  const { preview: id, crop: c, items } = get();
  set({ crop: null });
  if (!id || !c || (c.w > 0.999 && c.h > 0.999)) return;
  const [x, y, w, h] = items[id].crop ? items[id].crop!.split(',').map(Number) : [0, 0, 1, 1];
  await setCrop(id, [x + c.x * w, y + c.y * h, c.w * w, c.h * h].map((n) => +n.toFixed(5)).join(','));
}
export const uncrop = (id: string) => setCrop(id, '');
export async function restoreCrop() {
  const id = get().preview;
  set({ crop: null });
  if (id) await setCrop(id, '');
}

async function setCrop(id: string, crop: string) {
  const was = get().items[id].crop ?? '';
  if (crop === was) return;
  try {
    const before = get().docs;
    await recrop(id, crop);
    const after = get().docs;
    const keys = Object.keys(after).filter((k) => after[k] !== before[k]);
    const back = (c: string, docs: Record<string, Doc>) => void recrop(id, c, Object.fromEntries(keys.map((k) => [k, docs[k]]))).catch(oops);
    remember({ undo: () => back(was, before), redo: () => back(crop, after) });
  } catch (e) { oops(e); }
}

async function recrop(id: string, crop: string, docs?: Record<string, Doc>) {
  const { w, h, size, colors, crop: now } = await backend.cropItem(id, crop);
  redraw(id, { w, h, size, colors, crop: now }, docs);
}

/** A picture looks different from now on. */
function redraw(id: string, change: Partial<Item> & { w: number; h: number }, docs?: Record<string, Doc>) {
  const { w, h } = change, old = get().items[id];
  if (!old) return;
  forget(id);
  set((s) => ({ items: { ...s.items, [id]: { ...s.items[id], words: null, ...change } }, previewFrom: null }));
  if (!docs && Math.abs((old.w / old.h) / (w / h) - 1) < 0.002) return; // the same shape
  if (docs) { for (const [k, d] of Object.entries(docs)) showDoc(k, d); return; }
  // wherever it lies it keeps its height, and the pile around it closes up
  const s = get();
  for (const [key, doc] of Object.entries(s.docs)) {
    const p = doc.items[id];
    if (!p) continue;
    const nw = Math.min((p.h * w) / h, RULES.itemMaxWidth), nh = (nw * h) / w;
    const next = { ...p, w: nw, h: nh, x: p.x + (p.w - nw) / 2, y: p.y + (p.h - nh) / 2 };
    const here = new Set(inView(s, key.startsWith('@') ? key.slice(1) : `board:${key}`).map((i) => i.id));
    const pile = pilesOf(Object.values(doc.items).filter((q) => here.has(q.itemId))).find((l) => l.some((q) => q.itemId === id)) ?? [];
    const items = { ...doc.items, [id]: next };
    if (pile.length > 1) for (const [k, r] of Object.entries(neat(pile, inOrder(pile).map((q) => items[q.itemId])))) items[k] = { ...items[k], ...r };
    showDoc(key, { ...doc, items });
  }
}

// ---------------------------------------------------------------- PDFs and videos

/** A PDF shows another of its pages from now on. Pressed again before it's there, it goes straight to the last one asked for. */
export async function showPage(id: string, page: number) {
  const from = get().items[id]?.page ?? 1, busy = id in get().turning;
  set((s) => ({ turning: { ...s.turning, [id]: page } }));
  if (busy) return;
  try {
    for (let to = page; ; to = get().turning[id]) {
      await turnTo(id, to);
      if (get().turning[id] === to) {
        if (to !== from) remember({ undo: () => void turnTo(id, from).catch(oops), redo: () => void turnTo(id, to).catch(oops) });
        break;
      }
    }
  } catch (e) { oops(e); } finally {
    set((s) => { const { [id]: _, ...turning } = s.turning; return { turning }; });
  }
}
async function turnTo(id: string, page: number) {
  const i = get().items[id];
  if (!i || i.page === page) return;
  const { w, h, colors, page: now, pages } = await backend.setPoster(id, await posterOf(i, backend.url(id, 'file'), page));
  redraw(id, { w, h, colors, page: now, pages });
}

/** PDFs and videos in linked folders get their pictures one by one, once they're already listed. */
const hopeless = new Set<string>();
let dressing = false;
async function dressLate() {
  if (dressing) return;
  dressing = true;
  try {
    for (;;) {
      const i = Object.values(get().items).find((x) => hasPoster(x) && !x.pages && !x.missing && !hopeless.has(x.id));
      if (!i) return;
      try {
        const { w, h, colors, page, pages, duration } = await backend.setPoster(i.id, await posterOf(i, backend.url(i.id, 'file')));
        redraw(i.id, { w, h, colors, page, pages, duration });
      } catch { hopeless.add(i.id); }
    }
  } finally { dressing = false; }
}

export function patchText(key: string, id: string, patch: Partial<TextNode>, remembering = true) {
  const doc = docOf(get(), key);
  if (!doc.texts[id]) return;
  const next = { ...doc, texts: { ...doc.texts, [id]: { ...doc.texts[id], ...patch } } };
  if (remembering) commitDoc(key, next);
  else showDoc(key, next);
}

// ---------------------------------------------------------------- starting up

export function loadLibrary(info: Init) {
  const d: Data = info.data;
  for (const t of timers.values()) clearTimeout(t);
  timers.clear();
  setAloft(null);
  tryAgain();
  const docs: Record<string, Doc> = {};
  const at = (id: string) => (docs[id] ??= { items: {}, texts: {} });
  const items = Object.fromEntries(d.items.map((i) => [i.id, i]));
  for (const b of d.boards) at(b.id);
  for (const { boardId, ...p } of d.boardItems) if (items[p.itemId]) at(boardId).items[p.itemId] = p;
  for (const { boardId, ...t } of d.texts) at(boardId).texts[t.id] = t;
  set({
    info, items, boards: [...d.boards].sort((a, b) => a.sort - b.sort), folders: d.folders, smart: d.smart, docs, orders: d.orders ?? {}, turning: {},
    members: Object.fromEntries(d.boards.map((b) => [b.id, ownIds(docs[b.id])])),
    view: 'inbox', selection: [], editing: null, undoStack: [], redoStack: [], ready: true,
    preview: null, previewFrom: null, flight: null, crop: null, lastOpened: null, renaming: null, menu: null, query: '', tags: [], without: [], terms: [], kind: 'all', ownOnly: false, prints: {}, like: null,
  });
  startSomewhere();
  void dressLate();
  if (info.mode === 'normal') void purge();
}
/** An assistant changed something: what's on screen catches up. What's being done here right now wins. */
export async function absorb() {
  const library = get().info?.libraryPath;
  let d: Data;
  try { d = await backend.reload(); } catch { return; }
  if (get().info?.libraryPath !== library) return;
  set((s) => {
    const items = Object.fromEntries(d.items.map((i) => [i.id, i]));
    const docs: Record<string, Doc> = {};
    const at = (id: string) => (docs[id] ??= { items: {}, texts: {} });
    for (const b of d.boards) at(b.id);
    for (const { boardId, ...p } of d.boardItems) if (items[p.itemId]) at(boardId).items[p.itemId] = p;
    for (const { boardId, ...t } of d.texts) at(boardId).texts[t.id] = t;
    for (const k of timers.keys()) if (s.docs[k]) docs[k] = s.docs[k]; // not saved yet
    if (s.editing) { const k = docKey(s.view); if (s.docs[k]) docs[k] = s.docs[k]; }
    const gone = boardIdOf(s.view) && !d.boards.some((b) => b.id === boardIdOf(s.view));
    return {
      items, docs, boards: [...d.boards].sort((a, b) => a.sort - b.sort), folders: d.folders, smart: d.smart, orders: d.orders ?? {},
      members: Object.fromEntries(d.boards.map((b) => [b.id, ownIds(docs[b.id])])),
      selection: s.selection.filter((id) => items[id] || docs[docKey(s.view)]?.texts[id]),
      ...(s.preview && !items[s.preview] ? { preview: null, crop: null } : {}), ...(gone ? { view: 'all' } : {}),
    };
  });
  void dressLate();
}
/** With nothing waiting in Uncategorized, a library opens on everything instead. */
export function startSomewhere() {
  const s = get();
  if (s.view === 'inbox' && !inView(s, 'inbox').length && inView(s, 'all').length) set({ view: 'all' });
}

/** Where the person was when Silo was last closed: the same board or other place, seen the same way. */
export function startWhereLeft() {
  const s = get(), was = pref<{ library: string; view: View; mode: Mode } | null>('place', null);
  if (!was || was.library !== s.info?.libraryPath || !['grid', 'canvas', 'infinity'].includes(was.mode)) return;
  const [kind, id] = was.view.split(':');
  const there = id === undefined ? ['all', 'inbox', 'favorites', 'linked', 'trash'].includes(kind)
    : (kind === 'board' ? s.boards : kind === 'folder' ? s.folders : kind === 'smart' ? s.smart : []).some((x) => x.id === id);
  if (there) set({ view: was.view, mode: was.mode === 'canvas' ? 'grid' : was.mode });
}
let keeping = 0;
function keepPlace() {
  const s = get();
  if (s.tour !== null) return; // it changes the view by itself
  keep('place', { library: s.info?.libraryPath, view: s.view, mode: s.mode });
  keep('gridSize', s.gridSize);
}
useStore.subscribe((s, was) => { if (s.gridLayout !== was.gridLayout) keep('gridLayout', s.gridLayout); });
useStore.subscribe((s, was) => {
  if (s.view === was.view && s.mode === was.mode && s.gridSize === was.gridSize && s.info?.libraryPath === was.info?.libraryPath && s.tour === was.tour) return;
  clearTimeout(keeping);
  keeping = window.setTimeout(keepPlace, 250);
});

/** Pictures on their way in. Until they're there, the library they belong in stays open. */
let coming = 0;
export async function during<T>(work: Promise<T>): Promise<T> {
  coming++;
  try { return await work; } finally { coming--; }
}

async function change(open: () => Promise<Init>) {
  if (coming) return say('Images are still coming in. Try again in a moment.');
  try {
    await flushSaves();
    const info = await open();
    loadLibrary(info);
    say(`Opened ${info.libraryName}`);
  } catch (e) { oops(e); }
}
export const switchLibrary = (path: string) => change(() => backend.openLibrary(path));
export const createLibrary = (name: string) => change(() => backend.createLibrary(name));
/** A new library in a folder the person picks: a cloud folder keeps it on every computer they use. */
export async function createLibraryIn(name: string) {
  const dir = native ? await backend.pickLibrary().catch(() => null) : '';
  if (dir === null) return; // they changed their mind
  return change(() => (dir ? backend.createLibraryAt(name, dir) : backend.createLibrary(name)));
}
export async function findLibrary() {
  try {
    const path = await backend.pickLibrary();
    if (path) await switchLibrary(path);
  } catch (e) { oops(e); }
}
export async function renameLibrary(path: string, name: string) {
  const was = get().info?.libraries.find((l) => l.path === path)?.name;
  if (!name.trim() || name.trim() === was) return;
  try { listed(await backend.renameLibrary(path, name)); } catch (e) { oops(e); }
}
/** The list of libraries has changed. */
function listed(libraries: Shelved[]) {
  const info = get().info;
  if (info) set({ info: { ...info, libraries, libraryName: libraries.find((l) => l.path === info.libraryPath)?.name ?? info.libraryName } });
}
/** Opens another library if this is the one that's open. */
async function stepOut(path: string) {
  const info = get().info;
  if (info?.libraryPath !== path) return !!info;
  const next = info.libraries.find((l) => l.path !== path && !l.missing);
  if (next) await switchLibrary(next.path);
  return get().info?.libraryPath !== path;
}
/** Off the list. Its folder and images stay. */
export async function forgetLibrary(path: string) {
  if (!(await stepOut(path))) return;
  try { listed(await backend.forgetLibrary(path)); } catch (e) { oops(e); }
}
export async function deleteLibrary(path: string) {
  const gone = get().info?.libraries.find((l) => l.path === path);
  if (!gone || !(await stepOut(path))) return;
  try {
    const { libraries, left } = await backend.deleteLibrary(path);
    listed(libraries);
    say(left ? `“${gone.name}” is off the list. Its folder has other files in it, so it was left where it is.` : `Deleted “${gone.name}”`);
  } catch (e) { oops(e); }
}

export async function refreshItems() {
  try {
    const list = await backend.listItems();
    set({ items: Object.fromEntries(list.map((i) => [i.id, i])) });
    void dressLate();
  } catch (e) { oops(e); }
}

// ---------------------------------------------------------------- files that aren't there any more

/** Looks whether each image still has its file. One without gets a dot. */
export async function checkMissing() {
  const library = get().info?.libraryPath;
  try {
    const gone = new Set(await backend.missing());
    if (get().info?.libraryPath !== library) return;
    const changed = Object.values(get().items).filter((i) => !!i.missing !== gone.has(i.id));
    if (!changed.length) return;
    const back = changed.filter((i) => i.missing);
    if (back.length) tryAgain();
    back.forEach((i) => forget(i.id));
    set((s) => ({ items: { ...s.items, ...Object.fromEntries(changed.map((i) => [i.id, { ...s.items[i.id], missing: gone.has(i.id) }])) } }));
    if (back.length) void dressLate();
  } catch { /* it looks again soon */ }
}
/** Asks the person where a missing file is. */
export async function findFile(id: string) {
  try {
    const found = await backend.findFile(id);
    if (!found.length) return;
    tryAgain();
    for (const i of found) { hopeless.delete(i.id); if (get().items[i.id]) redraw(i.id, i); }
    say(found.length === 1 ? 'Found it.' : `Found it, and ${found.length - 1} more in the same folder.`);
    void dressLate();
  } catch (e) { oops(e); }
}
/** Takes an image whose file is gone off the board that's open, or else moves it to the Trash. */
export function dropMissing(id: string) {
  if (get().preview) closeImage();
  if (boardIdOf(get().view)) removeSelected([id], true); else trash([id]);
}

// ---------------------------------------------------------------- the same file twice

/** Finds out which pictures are the same file, once there are any that might be. */
let asked = new Set<string>();
useStore.subscribe((s, was) => {
  if (s.info?.libraryPath !== was.info?.libraryPath) asked = new Set();
  if (s.items === was.items) return;
  const alike = new Map<string, string[]>();
  for (const i of Object.values(s.items)) {
    const k = `${i.ext}|${i.w}|${i.h}|${i.size}|${i.crop ?? ''}`;
    const l = alike.get(k);
    if (l) l.push(i.id); else alike.set(k, [i.id]);
  }
  const ids = [...alike.values()].filter((l) => l.length > 1).flat().filter((id) => !asked.has(id));
  if (!ids.length) return;
  ids.forEach((id) => asked.add(id));
  const library = s.info?.libraryPath;
  void backend.fingerprints(ids).then((found) => {
    const now = get();
    if (now.info?.libraryPath !== library) return;
    set({ prints: { ...now.prints, ...found } });
    // one that was just added, but is here already
    const board = boardIdOf(now.view);
    if (!board) return;
    const shows = new Set(inView(get(), now.view).map((i) => i.id)), on = onBoard(now, board);
    if (ids.some((id) => on.has(id) && !shows.has(id) && Date.now() - now.items[id].addedAt < 10_000)) say("That image is already on this board, so it's shown once.");
  }).catch(() => {});
});


// ---------------------------------------------------------------- from the browser extension

/** Boards picked from the browser card most recently, newest first. */
export const recentBrowserBoards = (): string[] => pref<string[]>('browserBoards', []);
export function rememberBrowserBoards(ids: string[]) {
  const next = [...ids, ...recentBrowserBoards().filter((x) => !ids.includes(x))].slice(0, 12);
  try { localStorage.setItem('silo.browserBoards', JSON.stringify(next)); } catch { /* private window */ }
}

/** Reads the silo:// links waiting and brings each image in, one after another. */
let taking = false;
export async function takeBrowserSends() {
  if (!backend.takeBrowserSends || taking) return;
  taking = true;
  try {
    for (;;) {
      const urls = await backend.takeBrowserSends().catch(() => [] as string[]);
      if (!urls.length) break;
      for (const raw of urls) await fromBrowser(raw);
    }
  } finally { taking = false; }
}

/** silo://add?url=<image>&page=<where it was>: fetched, added to the library, then to boards. */
async function fromBrowser(raw: string) {
  let u: URL;
  try { u = new URL(raw); } catch { return; }
  const what = (u.host || u.pathname.replace(/^\/+/, '')).replace(/\/+$/, '');
  if (u.protocol !== 'silo:' || what !== 'add') return;
  const src = u.searchParams.get('url') ?? '', page = u.searchParams.get('page') ?? '';
  if (!/^https?:\/\//i.test(src)) return say('That image can’t be brought in from the browser.');
  let site = '';
  try { site = new URL(page || src).hostname.replace(/^www\./, ''); } catch { /* none */ }
  clearTimeout(toastTimer);
  set({ toast: 'Fetching the image…' });
  let got: Item[];
  try { got = await during(backend.importWeb([src], page)); } catch (e) { return oops(e); }
  if (!got.length) return say('Nothing came through from that page.');
  arrive(got);
  const ids = got.map((i) => i.id);
  const to = get().settings.browserBoard;
  if (to !== 'ask' && to !== 'none' && get().boards.some((b) => b.id === to)) return addToBoard(ids, to);
  if (to === 'none') return say(`Saved from ${site || 'the browser'}`);
  set((s) => ({ toast: null, fromBrowser: s.fromBrowser ? { ids: [...s.fromBrowser.ids, ...ids], site } : { ids, site } }));
}

// for checks while developing: reach the library from the console
if (import.meta.env.DEV) (window as unknown as { silo: unknown }).silo = useStore;
