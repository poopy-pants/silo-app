/** What the web clipper sent: kept as it came until it's been put on the canvas, or cleared. */
import { create } from 'zustand';
import { backend } from '../backend';
import { patchItems, say, useStore } from '../store';
import type { Item } from '../types';
import { place, placeImage } from './Canvas';
import { colour, site } from './clean';
import { fresh, uid, type Doc, type El } from './model';
import { commit, showStudio, topZ, useStudio } from './state';
import { unzip } from './zip';

export interface Clip {
  id: string;
  /** the clip it came in */
  from: string;
  kind: 'colour' | 'text' | 'image' | 'font' | 'link';
  /** the page it was on */
  page?: string;
  title: string;
  hex?: string;
  text?: string;
  /** a picture: where it is on the web, its size, and the picture itself once it's here */
  url?: string;
  w: number;
  h: number;
  blob?: Blob;
  src?: string;
  lost?: boolean;
  /** a font's name and how it was written; a picture's name */
  name: string;
  says: string;
  used: boolean;
}
export const useClips = create<{ things: Clip[]; busy: Record<string, true> }>(() => ({ things: [], busy: {} }));
const get = useClips.getState;
const change = (id: string, p: Partial<Clip>) => useClips.setState((s) => ({ things: s.things.map((t) => (t.id === id ? { ...t, ...p } : t)) }));

// which things have been used or taken out, by the clip they came in: a clip's file goes when all of it has
type Notes = Record<string, { used: string[]; gone: string[] }>;
const KEY = 'silo.clips';
const notes = (): Notes => { try { const n = JSON.parse(localStorage.getItem(KEY) ?? '{}'); return n && typeof n === 'object' ? n : {}; } catch { return {}; } };
const write = (n: Notes) => { try { localStorage.setItem(KEY, JSON.stringify(n)); } catch { /* private window */ } };
const noteUsed = () => {
  const n = notes();
  for (const from of new Set(get().things.map((t) => t.from))) n[from] = { used: get().things.filter((t) => t.from === from && t.used).map((t) => t.id), gone: n[from]?.gone ?? [] };
  write(n);
};

const str = (x: unknown, most: number) => (typeof x === 'string' ? x.slice(0, most).trim() : '');
const size = (x: unknown) => (typeof x === 'number' && x > 0 && x < 100_000 ? Math.round(x) : 0);
const PICTURES: [string, (b: Uint8Array) => boolean][] = [
  ['image/png', (b) => b[0] === 0x89 && b[1] === 0x50],
  ['image/jpeg', (b) => b[0] === 0xff && b[1] === 0xd8],
  ['image/gif', (b) => b[0] === 0x47 && b[1] === 0x49],
  ['image/webp', (b) => b[0] === 0x52 && b[8] === 0x57],
  ['image/avif', (b) => String.fromCharCode(...b.slice(4, 11)) === 'ftypavi'],
  ['image/svg+xml', (b) => /^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE[^>]*>\s*)?<svg[\s>]/i.test(new TextDecoder().decode(b.slice(0, 1500)))],
];
/** A picture, told by what's in it rather than by what it says it is. */
const picture = (b: Uint8Array) => { const type = PICTURES.find(([, is]) => is(b))?.[0]; return type ? new Blob([b as Uint8Array<ArrayBuffer>], { type }) : undefined; };

/** What's in one, with nothing in it but what this knows how to show. */
export function readClip(bytes: Uint8Array, from: string): Clip[] {
  const files = unzip(bytes), about = JSON.parse(new TextDecoder().decode(files.get('clip.json') ?? new Uint8Array())) as { clip?: number; things?: unknown[] } | null;
  if (about?.clip !== 1 || !Array.isArray(about.things)) throw new Error('not a clip');
  return about.things.slice(0, 500).flatMap((x, i): Clip[] => {
    if (!x || typeof x !== 'object') return [];
    const t = x as Record<string, unknown>, file = typeof t.file === 'string' ? files.get(t.file) : undefined, blob = file && picture(file);
    const c: Clip = { id: `${from}.${i}`, from, kind: 'text', page: site(t.page), title: str(t.title, 300), w: size(t.w), h: size(t.h), name: str(t.name, 200), says: '', used: false };
    const pic = () => ({ blob, src: blob && URL.createObjectURL(blob) });
    if (t.kind === 'colour') { const hex = colour(t.hex); return hex ? [{ ...c, kind: 'colour', hex }] : []; }
    if (t.kind === 'text') { const text = str(t.text, 20_000); return text ? [{ ...c, text }] : []; }
    if (t.kind === 'link') return c.page ? [{ ...c, kind: 'link' }] : [];
    if (t.kind === 'font') return blob ? [{ ...c, ...pic(), kind: 'font', name: str(t.family, 120) || 'Font', says: str(t.says, 160), w: 960, h: 480 }] : [];
    if (t.kind === 'image') { const url = site(t.url); return blob || url ? [{ ...c, ...pic(), kind: 'image', url }] : []; }
    return [];
  });
}

let reading = false, again = false;
/** Reads what's waiting. `show`: something was just sent, so it opens at the side of the canvas. */
export async function loadClips(show: boolean) {
  if (show) arrived();
  if (!backend.listClips || !backend.readClip) return;
  if (reading) { again = true; return; }
  reading = true;
  try {
    do {
      again = false;
      const ids = await backend.listClips(), n = notes();
      for (const id of ids) {
        if (get().things.some((t) => t.from === id) || n[id]?.gone.includes('*')) continue;
        const drop = () => void backend.dropClip?.(id).catch(() => {});
        try {
          const got = readClip(new Uint8Array(await backend.readClip(id)), id).filter((t) => !n[id]?.gone.includes(t.id)).map((t) => ({ ...t, used: !!n[id]?.used.includes(t.id) }));
          if (got.length) join(got); else drop();
        } catch { drop(); say('Something from the web clipper couldn’t be read.'); }
      }
      write(Object.fromEntries(Object.entries(notes()).filter(([id]) => ids.includes(id)))); // forget the ones that are gone
    } while (again);
  } catch { /* next time */ } finally { reading = false; }
}
function join(got: Clip[]) {
  useClips.setState((s) => ({ things: [...s.things, ...got] }));
  for (const t of got) if (t.kind === 'image' && !t.blob) void bring(t.id);
}
/** Brings the canvas up with the clip at its side. */
function arrived() {
  showStudio(true);
  const s = useStudio.getState();
  useStudio.setState({ clips: true, drawer: false, overview: false, viewing: null, ...(s.docked ? {} : { writing: null }) });
}

const coming = new Map<string, Promise<void>>();
/** A picture the browser wasn't allowed to read for us: fetched from where it is. */
function bring(id: string): Promise<void> {
  const t = get().things.find((x) => x.id === id);
  if (!t?.url || t.blob) return Promise.resolve();
  const had = coming.get(id);
  if (had) return had;
  const p = backend.fetchPicture(t.url).then(async (raw) => {
    const blob = picture(new Uint8Array(await raw.arrayBuffer()));
    if (!blob) throw new Error('not a picture');
    change(id, { blob, src: URL.createObjectURL(blob), lost: false });
  }).catch(() => change(id, { lost: true })).finally(() => coming.delete(id));
  coming.set(id, p);
  return p;
}

// a picture put down twice is one picture in the library
const inLibrary = new Map<string, string>();
async function itemOf(id: string): Promise<Item | null> {
  const had = useStore.getState().items[inLibrary.get(id) ?? ''];
  if (had && !had.trashed) return had;
  await bring(id);
  const t = get().things.find((x) => x.id === id);
  if (!t?.blob) return null;
  let file = '';
  try { file = decodeURIComponent(new URL(t.url ?? '').pathname.split('/').pop() ?? '').replace(/\.\w{2,5}$/, ''); } catch { /* it has none */ }
  const ext = t.blob.type.replace('image/', '').replace('svg+xml', 'svg').replace('jpeg', 'jpg');
  const plain = (t.name || file || t.title).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Clipped image';
  const [item] = await backend.importFile(`${plain}.${ext}`, t.blob).catch(() => [] as Item[]);
  if (!item) return null;
  useStore.setState((s) => ({ items: { ...s.items, [item.id]: item } }));
  if (t.page) patchItems([item.id], { sourceUrl: t.page });
  inLibrary.set(id, item.id);
  return useStore.getState().items[item.id];
}

type Spot = { x: number; y: number; drop?: boolean };
type Put = (doc: Doc) => { next: Doc; id: string };
/** How to put this thing on a canvas with its middle at `at`; null when its picture can't be had. */
async function making(t: Clip, at: Spot): Promise<Put | null> {
  const s = useStudio.getState();
  const make = (kind: El['kind'], extra: Partial<El>): Put => (doc) => {
    const e = { ...fresh(kind, s.space, 0, 0, topZ(doc, s.space)), ...extra };
    return place({ ...e, x: Math.round(at.x - e.w / 2), y: Math.round(at.y - e.h / 2) }, at, doc);
  };
  if (t.kind === 'colour') return make('swatch', { color: t.hex, code: s.canvas.code });
  if (t.kind === 'text') return make('note', { text: t.text, color: s.canvas.noteColor, w: t.text!.length > 220 ? 320 : 220 });
  if (t.kind === 'link') return make('link', { url: t.page, text: t.title, ...(s.canvas.linkPics ? {} : { pic: false }) });
  const item = await itemOf(t.id);
  if (!item) return null;
  return (doc) => {
    const r = placeImage(item, at, doc);
    return t.kind === 'font' ? { ...r, next: { ...r.next, els: { ...r.next.els, [r.el]: { ...r.next.els[r.el], caption: `${t.name} · ${t.says}` } } } } : r;
  };
}
const setBusy = (ids: string[], on: boolean) => useClips.setState((s) => { const busy = { ...s.busy }; for (const id of ids) if (on) busy[id] = true; else delete busy[id]; return { busy }; });

/** Puts one down where it was let go. */
export async function putDown(id: string, at: Spot) {
  const t = get().things.find((x) => x.id === id), space = useStudio.getState().space;
  if (!t || get().busy[id]) return;
  setBusy([id], true);
  const put = await making(t, at).catch(() => null);
  setBusy([id], false);
  if (!put) return say('That picture couldn’t be fetched. A snapshot of it would work.');
  if (useStudio.getState().space !== space) return; // you've gone somewhere else meanwhile
  const r = put(useStudio.getState().doc);
  commit(r.next, { selection: [r.id], tool: 'select', editing: null });
  change(id, { used: true }); noteUsed();
}

/** Everything that hasn't been used yet, laid out in columns where you're looking, or under what's there. */
export async function putAll() {
  const things = get().things.filter((t) => !t.used && !get().busy[t.id]), ids = things.map((t) => t.id);
  const b = document.querySelector('[data-studio-stage]')?.getBoundingClientRect(), { cam, space } = useStudio.getState();
  if (!things.length || !b) return;
  setBusy(ids, true);
  const puts = await Promise.all(things.map((t) => making(t, { x: 0, y: 0 }).catch(() => null)));
  setBusy(ids, false);
  if (useStudio.getState().space !== space) return;
  // each on an empty sheet by itself first, to know how big it is
  const doc = useStudio.getState().doc, sheet: Doc = { ...doc, els: {} }, z = topZ(doc, space);
  const list = puts.flatMap((put, i) => { if (!put) return []; const r = put(sheet); return [{ e: r.next.els[r.id], t: things[i] }]; });
  const high = (e: El, t: Clip) => (e.kind === 'note' ? Math.max(e.h, 40 + Math.ceil(t.text!.length / (e.w / 7.2)) * 20) : e.kind === 'link' ? (e.pic === false ? 74 : 260) : e.h + (e.caption ? 36 : 0));
  const COLS = Math.min(4, Math.max(1, Math.ceil(Math.sqrt(list.length)))), W = 320, G = 24, tops = Array<number>(COLS).fill(0), els: Doc['els'] = {};
  // colours last and two to a row, so they don't each take one
  let half: { c: number; y: number } | null = null;
  for (const { e, t } of [...list.filter((x) => x.t.kind !== 'colour'), ...list.filter((x) => x.t.kind === 'colour')]) {
    if (t.kind === 'colour' && half) { els[e.id] = { ...e, x: half.c * (W + G) + e.w + G, y: half.y }; half = null; continue; }
    const c = tops.indexOf(Math.min(...tops)), y = tops[c];
    els[e.id] = { ...e, x: c * (W + G), y };
    if (t.kind === 'colour') half = { c, y };
    tops[c] += high(e, t) + G;
  }
  const made = Object.keys(els);
  if (made.length) {
    const wide = COLS * (W + G) - G, tall = Math.max(...tops) - G, left = 76, room = b.width - 344 - left; // between the tools and the window
    const ox = Math.round((left + room / 2 - cam.x) / cam.k - wide / 2);
    let oy = Math.round((b.height / 2 - cam.y) / cam.k - tall / 2);
    const over = Object.values(doc.els).filter((e) => e.space === space && !e.in && e.kind !== 'arrow' && e.x < ox + wide && e.x + e.w > ox);
    if (over.some((e) => e.y < oy + tall && e.y + e.h > oy)) oy = Math.round(Math.max(...over.map((e) => e.y + e.h)) + 80);
    made.forEach((id, i) => { els[id] = { ...els[id], x: els[id].x + ox, y: els[id].y + oy, z: z + i }; });
    const k = Math.max(0.1, Math.min(cam.k, (room - 48) / wide, (b.height - 80) / tall));
    commit({ ...doc, els: { ...doc.els, ...els } }, { selection: made, tool: 'select', editing: null, cam: { k, x: left + room / 2 - (ox + wide / 2) * k, y: b.height / 2 - (oy + tall / 2) * k } });
  }
  const done = new Set(list.map((x) => x.t.id)), missed = things.length - list.length;
  useClips.setState((s) => ({ things: s.things.map((t) => (done.has(t.id) ? { ...t, used: true } : t)) })); noteUsed();
  if (missed) say(`${missed} ${missed === 1 ? 'picture' : 'pictures'} couldn’t be fetched.`);
}

/** Takes these out of the clip; a clip's file goes with the last of it. */
export function takeOut(ids: string[]) {
  const out = get().things.filter((t) => ids.includes(t.id)), n = notes();
  for (const t of out) { if (t.src) URL.revokeObjectURL(t.src); (n[t.from] ??= { used: [], gone: [] }).gone.push(t.id); }
  useClips.setState((s) => ({ things: s.things.filter((t) => !ids.includes(t.id)) }));
  for (const from of new Set(out.map((t) => t.from))) if (!get().things.some((t) => t.from === from)) { n[from].gone = ['*']; void backend.dropClip?.(from).catch(() => {}); }
  write(n);
  if (!get().things.length) useStudio.setState({ clips: false });
}
/** Closed: what's been used goes, the rest waits. */
export function closeClips() {
  takeOut(get().things.filter((t) => t.used).map((t) => t.id));
  useStudio.setState({ clips: false });
}
export function clearClips() {
  const left = get().things.filter((t) => !t.used).length, run = () => takeOut(get().things.map((t) => t.id));
  if (!left) return run();
  useStore.setState({ confirm: { title: 'Clear the clip?', body: `${left} ${left === 1 ? 'thing hasn’t' : 'things haven’t'} been put on the canvas yet.`, action: 'Clear', run } });
}

// for trying it while developing: `receive` is as if this had just been sent
if (import.meta.env.DEV) Object.assign(window, { clips: { useClips, putDown, putAll, takeOut, closeClips, receive: (bytes: Uint8Array) => { const got = readClip(bytes, uid()); join(got); arrived(); return got.length; } } });
