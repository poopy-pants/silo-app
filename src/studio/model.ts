/**
 * The canvas's spaces: endless canvases of notes, text, folders, pictures and grids.
 * A folder opens a space of its own; a grid holds other elements in tidy rows.
 * Pictures are never copied in: an image element only points at a picture in the Silo library.
 */
export type Head = 'none' | 'arrow' | 'triangle' | 'dot' | 'bar';
export type Kind = 'note' | 'text' | 'folder' | 'image' | 'grid' | 'swatch' | 'todo' | 'doc' | 'arrow' | 'link' | 'quote' | 'ink' | 'table' | 'frame' | 'mind' | 'stack';
export type Font = 'sans' | 'serif' | 'hand';

/** A mind map's topic, and the topics that branch off it. */
export interface Topic { id: string; text: string; kids: Topic[] }

export interface Task { id: string; text: string; done: boolean; /** yyyy-mm-dd */ due?: string; /** how far it's indented, 0 to 3 */ depth?: number }
/** One end of an arrow: stuck to a thing (at a side, as a share along it), or loose at a point. */
export interface End { el?: string; side?: 'n' | 'e' | 's' | 'w'; at?: number; x: number; y: number }

export interface El {
  id: string;
  kind: Kind;
  /** the space it lies in */
  space: string;
  x: number;
  y: number;
  w: number;
  h: number;
  z: number;
  /** what it's grouped with: everything here with the same one is chosen and moved together. Never in a grid */
  group?: string;
  /** the grid or stack it sits in, if any; then x and y don't count */
  in?: string;
  /** in a grid: its column and row, and how many cells wide and tall it is */
  gc?: number;
  gr?: number;
  gw?: number;
  gh?: number;
  /** a note's words, a text's words, a folder's name */
  text?: string;
  /** a note's heading */
  title?: string;
  /** a note's paper, a folder's colour, a text's ink */
  color?: string;
  /** a text's size */
  size?: number;
  font?: Font;
  /** an image: the picture in the library */
  item?: string;
  /** a folder: the space it opens */
  open?: string;
  /** a folder: drawn as a folder, or as a plain card in its colour */
  look?: 'folder' | 'card';
  /** a folder: a small picture over it, by name */
  icon?: string;
  /** a folder: a picture from the library in place of the folder */
  cover?: string;
  /** a swatch: a paint chip, all colour, a circle, or a wide strip */
  chip?: 'chip' | 'fill' | 'circle' | 'wide';
  /** a swatch: how its colour is written under it; hex when nothing's said */
  code?: 'hex' | 'rgb' | 'cmyk' | 'hsl' | 'hsb' | 'oklch';
  /** a grid: the size of its square cells; a grid or a stack: what's in it (a stack's first is the one on top) */
  cell?: number;
  order?: string[];
  /** a stack: opens as an endless wall rather than side by side */
  wall?: boolean;
  /** a to-do list's tasks */
  tasks?: Task[];
  /** a document's writing, as HTML; and whether it shows as an icon or a page */
  html?: string;
  page?: boolean;
  /** an arrow: its ends, how far its middle is pulled to one side, and how it's drawn */
  from?: End;
  to?: End;
  bend?: number;
  dash?: boolean;
  heads?: 'none' | 'end' | 'both';
  headStart?: Head;
  headEnd?: Head;
  /** a picture: words under it; which part shows, and how close, when it's cropped; a coloured frame */
  caption?: string;
  crop?: { x: number; y: number; s: number };
  frame?: string;
  /** a link card's web address; `pic: false` when it shouldn't show the website's picture, and what was found there: the page's own title, its picture and that picture's size, and the address they came from */
  url?: string;
  pic?: boolean;
  site?: { url: string; title: string; pic: string; w: number; h: number };
  /** a grid: how many columns it has, once somebody's said so. Until then it's as wide as what's in it */
  cols?: number;
  /** a grid: the space between its cells, how round their corners are, its heading's colour */
  gap?: number;
  radius?: number;
  headColor?: string;
  /** a text: how it's written */
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  align?: 'left' | 'center' | 'right';
  /** words to find it by, like Silo's tags */
  tags?: string[];
  locked?: boolean;
  /** a drawing: its points as x, y, x, y…, laid out in a box vw by vh (it stretches with the element); a highlighter's see-through stroke */
  pts?: number[];
  vw?: number;
  vh?: number;
  marker?: boolean;
  /** a table: its cells, row by row; whether the first row is its heading */
  rows?: string[][];
  head?: boolean;
  /** a frame: its shape, like 16:9 or A4, or free */
  ratio?: string;
  /** a mind map: its middle topic, with all that branches off it */
  node?: Topic;
}

export interface Cam { x: number; y: number; k: number }
export interface Space { id: string; name: string; parent: string | null; cam?: Cam; color?: string }
/** A workspace's dot, unless it has been given its own. */
export const WORKSPACE_COLORS = ['#e0b23c', '#5b9bff', '#4cc38a', '#f0705c', '#b896ea', '#5fc4c9', '#e8937a'];

export interface Doc {
  v: 1;
  spaces: Record<string, Space>;
  els: Record<string, El>;
}

export const HOME = 'home';
export const GAP = 10;
export const HEAD = 52; // a grid's heading // between things that lie together, and between a grid's cells
export const blank = (): Doc => ({ v: 1, spaces: { [HOME]: { id: HOME, name: 'Home', parent: null } }, els: {} });

export const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export interface Rect { x: number; y: number; w: number; h: number }
export const overlap = (a: Rect, b: Rect) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 1;
export function union(rs: Rect[]): Rect | null {
  if (!rs.length) return null;
  const x = Math.min(...rs.map((r) => r.x)), y = Math.min(...rs.map((r) => r.y));
  return { x, y, w: Math.max(...rs.map((r) => r.x + r.w)) - x, h: Math.max(...rs.map((r) => r.y + r.h)) - y };
}

export const NOTE_COLORS = ['#ffffff', '#ffe36e', '#ffb59e', '#b5e3a1', '#a8d2ff', '#d6b8ff'];
export const FOLDER_COLORS = ['#2b2a29', '#d9cfc1', '#b9b39f', '#a47e64', '#7d8c96', '#c9a227', '#e0533d', '#3f7d5a', '#3d5fa8', '#ffffff'];
export const INK = ['#1d1d1f', '#6b6b6b', '#b3412e', '#2f6b4f', '#2c5aa0'];
/** An ink on the canvas: each has a lighter one for the dark and a darker one for the light, so it always reads. */
export const inkVar = (c?: string) => { const i = INK.indexOf(c ?? INK[0]); return i < 0 ? c! : i ? `var(--s-ink-${i})` : 'var(--s-ink)'; };
/** The smallest a thing can be made: enough to still see what it is. */
export function leastOf(e: El): [number, number] {
  switch (e.kind) {
    case 'swatch': return e.chip === 'wide' ? [140, 48] : e.chip === 'circle' ? [72, 112] : e.chip === 'fill' ? [72, 56] : [88, 96];
    case 'note': return [90, 40];
    case 'todo': case 'link': case 'quote': return [160, 40];
    case 'table': return [60 * Math.max(1, e.rows?.[0]?.length ?? 1), 40];
    case 'doc': return e.page ? [120, 140] : [90, 100];
    case 'folder': return e.look === 'card' ? [90, 64] : [90, 90];
    case 'text': case 'image': return [40, 40];
    case 'stack': return [90, 90];
    case 'ink': return [12, 12];
    default: return [60, 40];
  }
}
export const FONTS: Record<Font, string> = {
  sans: '-apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", system-ui, sans-serif',
  serif: '"New York", "Iowan Old Style", Georgia, serif',
  hand: '"Bradley Hand", "Segoe Print", "Comic Neue", cursive',
};

/** What a new element of each kind looks like. */
export function fresh(kind: Kind, space: string, x: number, y: number, z: number): El {
  const base = { id: uid(), kind, space, z, x, y };
  switch (kind) {
    case 'note': return { ...base, w: 220, h: 220, text: '', color: NOTE_COLORS[1] };
    case 'todo': return { ...base, w: 300, h: 120, title: '', tasks: [{ id: uid(), text: '', done: false }] };
    case 'doc': return { ...base, w: 150, h: 150, text: 'Untitled', html: '' };
    case 'arrow': return { ...base, w: 0, h: 0, from: { x, y }, to: { x, y }, bend: 0, headStart: 'none', headEnd: 'arrow', color: INK[0] };
    case 'text': return { ...base, w: 240, h: 40, text: '', size: 28, font: 'sans', color: INK[0] };
    case 'folder': return { ...base, w: 150, h: 150, text: 'New folder', color: FOLDER_COLORS[1] };
    case 'grid': return { ...base, w: 228, h: 120, cell: 112, order: [], title: 'Untitled' };
    case 'image': return { ...base, w: 300, h: 300 };
    case 'swatch': return { ...base, w: 128, h: 150, color: '#a47e64', chip: 'chip' };
    case 'link': return { ...base, w: 320, h: 74, url: '', text: '', color: LINK_COLORS[0] };
    case 'quote': return { ...base, w: 360, h: 120, text: '', title: '', font: 'serif' };
    case 'ink': return { ...base, w: 1, h: 1, pts: [], vw: 1, vh: 1, color: INK[0], size: 3 };
    case 'table': return { ...base, w: 420, h: 120, head: true, rows: [['', '', ''], ['', '', ''], ['', '', '']] };
    case 'frame': return { ...base, w: 640, h: 360, ratio: '16:9', text: 'Frame' };
    case 'stack': return { ...base, w: 240, h: 240, order: [] };
    case 'mind': return { ...base, w: 180, h: 48, node: { id: uid(), text: '', kids: [] } };
  }
}


/** A frame's shapes: height over width; free keeps whatever it's given. */
export const RATIOS: { id: string; label: string; r: number }[] = [
  { id: '16:9', label: 'Wide 16:9', r: 9 / 16 }, { id: '4:3', label: 'Screen 4:3', r: 3 / 4 }, { id: '1:1', label: 'Square', r: 1 },
  { id: '4:5', label: 'Portrait 4:5', r: 5 / 4 }, { id: '9:16', label: 'Story 9:16', r: 16 / 9 }, { id: 'A4', label: 'A4 page', r: 297 / 210 },
  { id: 'A4L', label: 'A4 wide', r: 210 / 297 }, { id: 'free', label: 'Free', r: 0 },
];
/** A frame with a size of its own keeps that shape as it's resized. */
export const ratioOf = (e: El) => (e.ratio === 'custom' ? e.h / Math.max(1, e.w) : 0) || (RATIOS.find((x) => x.id === (e.ratio ?? 'free'))?.r ?? 0);
/** Kinds that never go into a grid. */
export const LOOSE: Kind[] = ['grid', 'frame', 'mind', 'ink'];
/** Kinds that hold other things. */
export const holds = (e?: El) => e?.kind === 'grid' || e?.kind === 'stack';
/** Everything in it, and in what's in it: a grid's things and the pictures of its stacks. */
export const insides = (els: Record<string, El>, id: string): string[] => (holds(els[id]) ? (els[id].order ?? []).filter((x) => els[x]).flatMap((x) => [x, ...insides(els, x)]) : []);
/** Where a thing is to be found on the canvas: itself, or the stack it's in, which is all that's drawn of it there. */
export const seenAt = (els: Record<string, El>, id: string) => { const h = els[id]?.in; return h && els[h]?.kind === 'stack' ? h : id; };
/** Pen colours: the ink of the page first, then bright ones that read on both. */
export const PENS = ['#1d1d1f', '#e0533d', '#e0b23c', '#4cc38a', '#3b82f6', '#b896ea'];
export const MARKERS = ['#ffe36e', '#b5e3a1', '#a8d2ff', '#ffb59e', '#d6b8ff'];

/** The edge of a link card. */
export const LINK_COLORS = ['#7c8796', '#e0533d', '#e0b23c', '#4cc38a', '#5b9bff', '#b896ea'];
/** A web address written loosely, made whole; '' when it isn't one. */
export function asUrl(text: string) {
  const t = text.trim();
  if (!t || /\s/.test(t)) return '';
  if (/^https?:\/\/[^\s.]+\.[^\s]+/i.test(t)) return t;
  if (/^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(t)) return `https://${t}`;
  return '';
}
/** What a link card shows when it hasn't been given a title: the site, then where on it. */
export function linkTitle(url: string) {
  try { const u = new URL(url); const path = u.pathname.replace(/\/$/, '').split('/').filter(Boolean).pop(); return `${u.hostname.replace(/^www\./, '')}${path ? ` · ${decodeURIComponent(path).replace(/[-_]+/g, ' ')}` : ''}`; } catch { return url; }
}

/** Inside a grid: square cells, close together. */
export const GG = 4;
export const cellOf = (g: El) => g.cell ?? 112;
export const gapOf = (g: El) => g.gap ?? GG;
/** Where a thing sits in a grid, in cells: column, row, and how many of each it covers. In a row that's split evenly, columns can be parts of one: two things in three columns are one and a half each. */
export interface Cells { c: number; r: number; w: number; h: number }

/** The cells a thing covers when it first goes into a grid. */
export function startCells(e: El, cell: number): { w: number; h: number } {
  if (e.in && e.gw) return { w: Math.max(1, Math.round(e.gw)), h: e.gh ?? 1 };
  switch (e.kind) {
    case 'swatch': case 'folder': case 'doc': return { w: 1, h: 1 };
    case 'image': { const w = 2; return { w, h: Math.max(1, Math.min(6, Math.round((w * cell * (e.h / Math.max(1, e.w))) / cell))) }; }
    default: return { w: 2, h: Math.max(1, Math.min(4, Math.round(e.h / cell))) };
  }
}

/** Every thing in a grid and its cells. (Things from before cells were kept get a place once, reading order.) */
export function cellsOf(g: El, els: Record<string, El>): Record<string, Cells> {
  const out: Record<string, Cells> = {}, cell = cellOf(g), taken = new Set<string>();
  const ids = (g.order ?? []).filter((id) => els[id]);
  const mark = (q: Cells) => { for (let r = q.r; r < q.r + q.h; r++) for (let c = q.c; c < q.c + q.w; c++) taken.add(`${c},${r}`); };
  const free = (q: Cells) => { for (let r = q.r; r < q.r + q.h; r++) for (let c = q.c; c < q.c + q.w; c++) if (taken.has(`${c},${r}`)) return false; return true; };
  for (const id of ids) { const e = els[id]; if (e.gc != null && e.gr != null) { out[id] = { c: e.gc, r: e.gr, w: e.gw ?? 1, h: e.gh ?? 1 }; mark(out[id]); } }
  for (const id of ids) {
    if (out[id]) continue;
    const { w, h } = startCells({ ...els[id], in: undefined }, cell);
    const width = Math.max(3, w);
    for (let n = 0; ; n++) { const q = { c: n % width, r: Math.floor(n / width), w, h }; if (q.c + w <= width && free(q)) { out[id] = q; mark(q); break; } }
  }
  return out;
}

/** The most columns a grid can have. */
export const MOST_COLS = 12;
/** A grid's rows, taken together where something reaches from one into the next. `band`: a row, all of them starting on it with nothing under them. How tall each is doesn't matter: a card as tall as its words mustn't change its own width by growing. */
export interface Block { ids: string[]; r: number; h: number; band: boolean; /** where its last column ends */ end: number }
export function blocksOf(cells: Record<string, Cells>): Block[] {
  const out: Block[] = [];
  for (const id of Object.keys(cells).sort((a, b) => cells[a].r - cells[b].r || cells[a].c - cells[b].c)) {
    const q = cells[id], b = out[out.length - 1];
    if (!b || q.r >= b.r + b.h) { out.push({ ids: [id], r: q.r, h: q.h, band: true, end: q.c + q.w }); continue; }
    b.band = b.band && q.r === b.r;
    b.h = Math.max(b.h, q.r + q.h - b.r); b.end = Math.max(b.end, q.c + q.w); b.ids.push(id);
  }
  for (const b of out) b.ids.sort((x, y) => cells[x].c - cells[y].c || cells[x].r - cells[y].r);
  return out;
}

/** Where everything in a grid goes, in its space's coordinates, and how big the grid is. */
export function gridLayout(g: El, els: Record<string, El>) {
  const cell = cellOf(g), gap = gapOf(g), cells = cellsOf(g, els), at: Record<string, Rect> = {}, step = cell + gap;
  const top = g.y + (g.title != null ? HEAD + gap : 0), blocks = blocksOf(cells);
  const rows = Math.max(0, ...blocks.map((b) => b.r + b.h)), cols = g.cols ?? Math.max(2, ...blocks.map((b) => Math.ceil(b.end - 0.02)));
  const w = cols * step - gap, h = (top - g.y) + (rows ? rows * step - gap : cell);
  for (const b of blocks) {
    if (b.band && b.ids.length > 1) {
      // things in a row share the whole width
      const units = b.ids.reduce((n, id) => n + cells[id].w, 0), room = w - (b.ids.length - 1) * gap;
      let x = g.x;
      for (const id of b.ids) { const bw = (room * cells[id].w) / units; at[id] = { x, y: top + b.r * step, w: bw, h: cells[id].h * step - gap }; x += bw + gap; }
      continue;
    }
    // one thing on its own keeps its size, with a gap beside it; several that don't fit are drawn closer together
    const alone = b.ids.length === 1, f = !alone && b.end > cols ? cols / b.end : 1;
    for (const id of b.ids) {
      const q = cells[id], cw = alone ? Math.min(q.w, cols) : q.w, c = alone ? Math.min(q.c, cols - cw) : q.c;
      at[id] = { x: g.x + c * f * step, y: top + q.r * step, w: cw * f * step - gap, h: q.h * step - gap };
    }
  }
  return { at, w, h, cell, gap, top, cols, rows, cells };
}

/**
 * Tidies a grid after something moved or changed size: whatever's in the way of `first` moves down out of it,
 * and rows or columns with nothing left in them close up. Nothing else moves.
 */
export function settleGrid(els: Record<string, El>, grid: string, first: string[] = [], close: 'all' | 'rows' = 'all') {
  const g = els[grid];
  if (g?.kind !== 'grid') return;
  const cells = cellsOf(g, els), ids = Object.keys(cells);
  const order = [...ids.filter((id) => first.includes(id)), ...ids.filter((id) => !first.includes(id)).sort((a, b) => cells[a].r - cells[b].r || cells[a].c - cells[b].c)];
  const done: Cells[] = [];
  const hit = (a: Cells, b: Cells) => a.c < b.c + b.w - 0.02 && b.c < a.c + a.w - 0.02 && a.r < b.r + b.h && b.r < a.r + a.h;
  // what's moved or grown pushes whole rows down, not just the things it lands on: a row stays a row
  for (const f of first) {
    const q = cells[f];
    if (!q) continue;
    const struck = ids.filter((o) => !first.includes(o) && hit(q, cells[o]));
    if (!struck.length) continue;
    const from = Math.min(...struck.map((o) => cells[o].r)), by = q.r + q.h - from;
    for (const o of ids) if (!first.includes(o) && cells[o].r >= from) cells[o] = { ...cells[o], r: cells[o].r + by };
  }
  for (const id of order) {
    const q = { ...cells[id], c: Math.max(0, cells[id].c), r: Math.max(0, cells[id].r) };
    while (done.some((d) => hit(q, d))) q.r++;
    cells[id] = q; done.push(q);
  }
  // close up empty rows and columns
  const squeeze = (key: 'r' | 'c', span: 'h' | 'w') => {
    const used = new Set<number>();
    for (const q of Object.values(cells)) for (let i = Math.floor(q[key] + 0.02); i < q[key] + q[span] - 0.02; i++) used.add(i);
    const most = Math.max(0, ...[...used].map((i) => i + 1)), shift: number[] = [];
    for (let i = 0, gone = 0; i < most; i++) { if (!used.has(i)) gone++; shift[i] = gone; }
    for (const q of Object.values(cells)) q[key] -= shift[Math.floor(q[key] + 0.02)] ?? 0;
  };
  // more in one row than there are columns: the last of them start a row of their own under it
  if (g.cols) for (let n = 0; n < 500; n++) {
    const b = blocksOf(cells).find((x) => x.band && x.ids.length > g.cols!);
    if (!b) break;
    const over = b.ids.slice(g.cols), below = b.r + b.h;
    for (const id of ids) if (!over.includes(id) && cells[id].r >= below) cells[id] = { ...cells[id], r: cells[id].r + b.h };
    let c = 0;
    for (const id of over) { cells[id] = { ...cells[id], c, r: below }; c += cells[id].w; }
  }
  // parts of columns are for things sharing a row; anywhere else it's whole ones
  for (const b of blocksOf(cells)) if (!b.band || b.ids.length === 1) for (const id of b.ids) {
    const q = cells[id], c = Math.round(q.c), w = Math.max(1, Math.round(q.c + q.w) - c);
    if (c !== q.c || w !== q.w) cells[id] = { ...q, c, w: b.ids.length === 1 ? Math.max(1, Math.round(q.w)) : w };
  }
  // empty rows always close up, so what's below follows; after a resize, gaps beside things stay
  squeeze('r', 'h');
  if (close === 'all') squeeze('c', 'w');
  for (const id of ids) els[id] = { ...els[id], gc: cells[id].c, gr: cells[id].r, gw: cells[id].w, gh: cells[id].h };
  els[grid] = { ...g, order: [...ids].sort((a, b) => cells[a].r - cells[b].r || cells[a].c - cells[b].c) };
}

/** Cells drawn onto this many columns: every edge to the nearest one. Null when something would have none left. */
function onto(cells: Record<string, Cells>, ids: string[], f: number): Record<string, Cells> | null {
  const out: Record<string, Cells> = {};
  for (const id of ids) { const q = cells[id], c = Math.round(q.c * f), e = Math.round((q.c + q.w) * f); if (e <= c) return null; out[id] = { ...q, c, w: e - c }; }
  return out;
}
/** Whole columns for things in these proportions, `n` in all and at least one each. */
function shares(ws: number[], n: number): number[] {
  const sum = ws.reduce((a, b) => a + b, 0) || 1;
  let at = 0, from = 0;
  return ws.map((w, i) => { at += w; const to = Math.min(n - (ws.length - 1 - i), Math.max(from + 1, Math.round((at / sum) * n))), got = to - from; from = to; return Math.max(1, got); });
}
const fine = (v: number) => Math.round(v * 1000) / 1000;
const even = (ws: number[]) => ws.every((w) => Math.abs(w - ws[0]) < 0.02);
/** This much room for things in these proportions: evenly when they were even, else in whole columns where that goes. */
function split(ws: number[], room: number): number[] {
  if (even(ws)) return ws.map(() => fine(room / ws.length));
  if (Math.abs(room - Math.round(room)) < 0.02 && ws.length <= room + 0.02) return shares(ws, Math.round(room));
  const sum = ws.reduce((a, b) => a + b, 0) || 1;
  return ws.map((w) => fine((w / sum) * room));
}
const keep = (els: Record<string, El>, cells: Record<string, Cells>) => { for (const [id, q] of Object.entries(cells)) els[id] = { ...els[id], gc: q.c, gr: q.r, gw: q.w, gh: q.h }; };

/** A grid with this many columns. Rows stay rows: things in them share the new width, and what filled it still does. */
export function withColumns(els0: Record<string, El>, grid: string, n: number): Record<string, El> {
  const g = els0[grid], els = { ...els0 };
  if (g?.kind !== 'grid') return els0;
  const l = gridLayout(g, els0), cells = { ...l.cells };
  n = Math.max(1, Math.min(MOST_COLS, n));
  for (const b of blocksOf(l.cells)) {
    if (b.ids.length === 1) { const q = cells[b.ids[0]], w = q.w >= l.cols ? n : Math.min(q.w, n); cells[b.ids[0]] = { ...q, w, c: Math.min(q.c, n - w) }; }
    // too many side by side for that: they go under each other instead
    else if (!b.band && (b.end >= l.cols || b.end > n)) Object.assign(cells, onto(cells, b.ids, n / b.end) ?? Object.fromEntries(b.ids.map((id) => { const q = cells[id], w = Math.min(q.w, n); return [id, { ...q, w, c: Math.min(q.c, n - w) }]; })));
  }
  keep(els, cells);
  els[grid] = { ...g, cols: n };
  settleGrid(els, grid, [], 'rows');
  return els;
}

/**
 * Something in a grid made this many columns wide and rows tall, as it's seen. In a row, what's to its right gives way,
 * or takes the room; the last one gives to, or takes from, those before it. Past the grid's own side it adds columns.
 */
export function withSize(els0: Record<string, El>, id: string, w: number, h: number): Record<string, El> {
  const grid = els0[id]?.in ?? '', g = els0[grid];
  if (g?.kind !== 'grid') return els0;
  const l = gridLayout(g, els0), n = l.cols, cells = { ...l.cells }, all = blocksOf(cells), b = all.find((x) => x.ids.includes(id))!, row = b.band && b.ids.length > 1;
  let els = { ...els0 }, wide = n;
  // first in columns as they're seen: things may be drawn wider or narrower than they were made
  for (const x of all) if (x.ids.length === 1) { const o = cells[x.ids[0]], ow = Math.min(o.w, n); cells[x.ids[0]] = { ...o, w: ow, c: Math.min(o.c, n - ow) }; }
  if (row) {
    const ws = b.ids.map((x) => cells[x].w);
    let c = 0;
    (Math.abs(ws.reduce((p, q) => p + q, 0) - n) < 0.02 ? ws : split(ws, n)).forEach((sw, i) => { cells[b.ids[i]] = { ...cells[b.ids[i]], c: fine(c), w: sw }; c += sw; });
  }
  else if (b.end > n) Object.assign(cells, onto(cells, b.ids, n / b.end) ?? {});
  const q = cells[id];
  if (row) {
    const i = b.ids.indexOf(id), left = b.ids.slice(0, i), right = b.ids.slice(i + 1), from = q.c;
    const lay = (ids: string[], ws: number[], c: number) => ids.forEach((x, j) => { cells[x] = { ...cells[x], c: fine(c), w: fine(ws[j]) }; c += ws[j]; });
    /** how wide it can be with its side on the edge of a column */
    const edges = (at: number, most: number) => Array.from({ length: Math.floor(most + 0.02) + 1 }, (_, j) => fine(j - at)).filter((v) => v >= 0.75);
    const nearest = (v: number, of: number[]) => fine(of.reduce((p, q) => (Math.abs(q - v) < Math.abs(p - v) ? q : p)));
    if (right.length) {
      // its side goes to the edge of a column, or to where it's as wide as what's to its right
      const k = nearest(w, [...edges(from, n - right.length), (n - from) / (right.length + 1)]);
      lay([id, ...right], [k, ...split(right.map((x) => (Math.abs(k - (n - from) / (right.length + 1)) < 0.02 ? 1 : cells[x].w)), n - from - k)], from);
    } else {
      const grows = w > n - from + 0.5, half = n / b.ids.length, k = grows ? Math.max(1, Math.min(Math.round(from + w), MOST_COLS) - from) : nearest(w, [...edges(0, n - left.length), half, n - from]), held = g.cols || all.some((x) => x !== b && x.end >= n);
      wide = Math.max(n, Math.round(from + k));
      // the grid's still as wide: those before it take the room. Otherwise the grid itself gets narrower
      if (from + k < n - 0.02 && (held || k !== Math.round(k) || from !== Math.round(from))) { lay(left, split(left.map((x) => (Math.abs(k - half) < 0.02 ? 1 : cells[x].w)), n - k), 0); lay([id], [k], fine(n - k)); }
      else lay([id], [k], from);
    }
    cells[id] = { ...cells[id], h };
    keep(els, cells);
    if (g.cols && wide > n) els = withColumns(els, grid, wide); else settleGrid(els, grid, h === q.h ? [] : [id], 'rows');
    return els;
  }
  const k = Math.max(1, Math.min(Math.round(w), MOST_COLS - q.c));
  keep(els, { ...cells, [id]: { ...q, w: k, h } });
  if (g.cols && q.c + k > n) els[grid] = { ...g, cols: q.c + k };
  settleGrid(els, grid, [id], 'rows');
  return els;
}

/** Everything's cells as they're seen, all within the grid's columns; null when something's too narrow for that. */
function seen(g: El, els: Record<string, El>, n: number): Record<string, Cells> | null {
  const cells = cellsOf(g, els), out = { ...cells };
  for (const b of blocksOf(cells)) {
    if (b.ids.length === 1) { const q = cells[b.ids[0]], w = Math.min(q.w, n); out[b.ids[0]] = { ...q, w, c: Math.min(q.c, n - w) }; }
    else if (b.band && b.end <= n + 0.02) continue;
    else if (b.band) { if (b.ids.length > n) return null; let c = 0; split(b.ids.map((x) => cells[x].w), n).forEach((w, i) => { out[b.ids[i]] = { ...cells[b.ids[i]], c: fine(c), w }; c += w; }); }
    else if (b.end > n) { const to = onto(cells, b.ids, n / b.end); if (!to) return null; Object.assign(out, to); }
  }
  return out;
}

/**
 * The same, pulled by its top left corner: then the grid gives way, or grows, to the left and upwards, and what's to its
 * right and under it stays where it is.
 */
export function withSizeFrom(els0: Record<string, El>, id: string, w: number, h: number, left: boolean, top: boolean): Record<string, El> {
  const grid = els0[id]?.in ?? '', g = els0[grid];
  if (g?.kind !== 'grid') return els0;
  const l = gridLayout(g, els0), step = l.cell + l.gap;
  const turned = (cells: Record<string, Cells>, n: number) => {
    const out: Record<string, Cells> = {};
    for (const b of blocksOf(cells)) {
      // things in a row share its width whatever it is, so only their order turns
      if (b.band && b.ids.length > 1) { let c = 0; for (const x of [...b.ids].reverse()) { out[x] = { ...cells[x], c: fine(c) }; c += cells[x].w; } }
      else for (const x of b.ids) out[x] = { ...cells[x], c: n - cells[x].c - cells[x].w };
    }
    return out;
  };
  // seen in a mirror, left is right: worked out there, and turned back
  const from = left ? seen(g, els0, l.cols) : null;
  let els = { ...els0 };
  if (from) keep(els, turned(from, l.cols));
  els = { ...withSize(els, id, w, h) };
  if (from) {
    const n = gridLayout(els[grid], els).cols, back = seen(els[grid], els, n);
    if (!back) return withSizeFrom(els0, id, w, h, false, top);
    keep(els, turned(back, n));
    settleGrid(els, grid, [], 'rows');
  }
  const to = gridLayout(els[grid], els);
  els[grid] = { ...els[grid], x: Math.round(g.x - (from ? (to.cols - l.cols) * step : 0)), y: Math.round(g.y - (top ? (to.rows - l.rows) * step : 0)) };
  return els;
}

/** Things just put into a row, which keeps to these columns: if it was split evenly (or had one thing in it) it is again, them included; otherwise they fit in by size. */
export function evened(els: Record<string, El>, grid: string, came: string[], n: number) {
  const g = els[grid], cells = cellsOf(g, els), b = blocksOf(cells).find((x) => came.every((id) => x.ids.includes(id)));
  if (!b?.band || b.ids.length < 2 || b.ids.length > n) return;
  const all = b.ids.map((x) => cells[x].w), same = even(b.ids.filter((x) => !came.includes(x)).map((x) => cells[x].w));
  if (!same && all.reduce((p, q) => p + q, 0) <= n + 0.02) return;
  let c = 0;
  split(same ? all.map(() => 1) : all, n).forEach((w, i) => { els[b.ids[i]] = { ...els[b.ids[i]], gc: fine(c), gw: w }; c += w; });
}

/** Each element's rectangle as drawn: in a grid, where the grid puts it. */
export function placed(els: Record<string, El>, space: string) {
  const out: Record<string, Rect> = {};
  for (const e of Object.values(els)) {
    if (e.space !== space || e.in || e.kind === 'arrow') continue;
    if (e.kind === 'grid') {
      const l = gridLayout(e, els);
      out[e.id] = { x: e.x, y: e.y, w: l.w, h: l.h };
      Object.assign(out, l.at);
    } else out[e.id] = { x: e.x, y: e.y, w: e.w, h: e.h };
  }
  return out;
}

/** Everything inside a folder's space, and inside the folders in it, all the way down. */
export function within(doc: Doc, space: string): { spaces: string[]; els: string[] } {
  const spaces = [space], els: string[] = [];
  for (let i = 0; i < spaces.length; i++) {
    for (const e of Object.values(doc.els)) {
      if (e.space !== spaces[i]) continue;
      els.push(e.id);
      if (e.kind === 'folder' && e.open) spaces.push(e.open);
    }
  }
  return { spaces, els };
}

/**
 * Copies of these with ids of their own, all that's in them too: what's in a grid or stack, and a folder's space with
 * everything in that. One that was in a grid itself is on its own again, the size it was there.
 */
export function cloned(doc: Doc, ids: string[]): { els: Record<string, El>; spaces: Record<string, Space>; made: string[] } {
  const id = new Map<string, string>(), sp = new Map<string, string>(), gr = new Map<string, string>(), top = new Set(ids);
  const put = (x: string) => { if (doc.els[x] && !id.has(x)) id.set(x, uid()); };
  for (const x of ids) {
    const e = doc.els[x];
    put(x);
    insides(doc.els, x).forEach(put);
    if (e?.kind === 'folder' && e.open && doc.spaces[e.open]) { const w = within(doc, e.open); w.els.forEach(put); w.spaces.forEach((s) => sp.set(s, uid())); }
  }
  const els: Record<string, El> = {}, spaces: Record<string, Space> = {};
  for (const [s, n] of sp) if (doc.spaces[s]) spaces[n] = { ...doc.spaces[s], id: n, parent: sp.get(doc.spaces[s].parent ?? '') ?? doc.spaces[s].parent };
  const rects = new Map<string, Record<string, Rect>>();
  for (const [x, n] of id) {
    const e = doc.els[x], end = (p?: End): End | undefined => (p?.el ? (id.has(p.el) ? { ...p, el: id.get(p.el) } : { x: p.x, y: p.y }) : p);
    if (e.group && !gr.has(e.group)) gr.set(e.group, uid());
    const c: El = { ...e, id: n, space: sp.get(e.space) ?? e.space, ...(e.group ? { group: gr.get(e.group) } : {}), ...(e.open ? { open: sp.get(e.open) ?? e.open } : {}),
      ...(e.order ? { order: e.order.map((o) => id.get(o)).filter(Boolean) as string[] } : {}), ...(e.kind === 'arrow' ? { from: end(e.from), to: end(e.to) } : {}) };
    if (e.in && id.has(e.in)) c.in = id.get(e.in);
    else if (e.in) {
      if (!rects.has(e.space)) rects.set(e.space, placed(doc.els, e.space));
      const r = rects.get(e.space)![x];
      Object.assign(c, { in: undefined, gc: undefined, gr: undefined, gw: undefined, gh: undefined, ...(r ? { x: r.x, y: r.y, w: Math.round(r.w), h: Math.round(r.h) } : {}), ...(e.kind === 'swatch' && e.chip === 'fill' ? { chip: 'chip' } : {}) });
    }
    if (top.has(x)) delete c.locked;
    els[n] = c;
  }
  return { els, spaces, made: ids.filter((x) => id.has(x)).map((x) => id.get(x)!) };
}

export const countIn = (doc: Doc, space: string) => Object.values(doc.els).filter((e) => e.space === space && e.kind !== 'grid' && e.kind !== 'stack' && e.kind !== 'arrow').length;

/** Words in a document's writing. */
export const wordsIn = (html?: string) => (html ?? '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').split(/\s+/).filter(Boolean).length;

/** A colour written as #rrggbb, or nothing if it isn't one. */
export function asHex(text: string): string | null {
  const m = text.trim().match(/^#?([0-9a-f]{6}|[0-9a-f]{3})$/i);
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
  return `#${h.toLowerCase()}`;
}

/** An arrow's two ends, as they're drawn: arrows from before kept a single setting for both. */
export const headsOf = (a: El): [Head, Head] => [a.headStart ?? (a.heads === 'both' ? 'arrow' : 'none'), a.headEnd ?? (a.heads === 'none' ? 'none' : 'arrow')];

/** Moved by this much; an arrow by its loose ends, since the others go with what they're stuck to. */
export const shifted = (e: El, dx: number, dy: number): El => {
  const end = (p?: End) => (p && !p.el ? { ...p, x: Math.round(p.x + dx), y: Math.round(p.y + dy) } : p);
  return e.kind === 'arrow' ? { ...e, from: end(e.from), to: end(e.to) } : { ...e, x: Math.round(e.x + dx), y: Math.round(e.y + dy) };
};

// ---------------------------------------------------------------- groups

/** These and everything they're grouped with. */
export function whole(els: Record<string, El>, ids: string[]): string[] {
  const keys = new Set(ids.map((id) => els[id]?.group && !els[id].in ? `${els[id].space}|${els[id].group}` : '').filter(Boolean));
  if (!keys.size) return ids;
  return [...new Set([...ids, ...Object.values(els).filter((e) => e.group && !e.in && keys.has(`${e.space}|${e.group}`)).map((e) => e.id)])];
}
/** The one group these are all of ('all'), or some of ('part'). */
export function groupOf(els: Record<string, El>, ids: string[]): { id: string; how: 'all' | 'part'; ids: string[] } | null {
  const g = els[ids[0]]?.group;
  if (!g || ids.some((id) => els[id]?.group !== g || els[id].in)) return null;
  const all = whole(els, [ids[0]]);
  return all.length < 2 ? null : { id: g, how: ids.length === all.length ? 'all' : 'part', ids: all };
}
