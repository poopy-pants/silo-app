/**
 * Pictures that look alike: the same one twice in another size or quality, and ones in the same spirit.
 * Each picture's small version is boiled down to a grid of colours and how much there is of each; that's kept, so it's only done once.
 */
import { create } from 'zustand';
import { backend } from './backend';
import { hasPoster } from './poster';
import { commitDoc, docOf, patchItems, say, setMode, trash, useStore } from './store';
import type { Item } from './types';
import { commit, useStudio } from './studio/state';

const N = 16; // cells across and down
export interface Look {
  /** the colour of each cell, a row at a time */
  grid: Uint8Array;
  /** how much of the picture is each kind of colour: 12 hues, and 4 greys from black to white */
  hues: Float32Array;
  /** how much goes on in it, 0 to about 60 */
  busy: number;
  /** the average colour, and how much the cells differ from it */
  mean: [number, number, number];
  spread: number;
}

/** From a picture's dots, `size` across and down. */
export function lookOf(d: Uint8ClampedArray, size: number): Look {
  const grid = new Uint8Array(N * N * 3), hues = new Float32Array(16), step = size / N, sum = [0, 0, 0];
  let busy = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let r = 0, g = 0, b = 0, sq = 0, l = 0;
    for (let j = 0; j < step; j++) for (let i = 0; i < step; i++) {
      const p = ((y * step + j) * size + x * step + i) * 4, a = d[p + 3] / 255, R = d[p] * a + 255 * (1 - a), G = d[p + 1] * a + 255 * (1 - a), B = d[p + 2] * a + 255 * (1 - a);
      r += R; g += G; b += B;
      const light = (R + G + B) / 3, top = Math.max(R, G, B), low = Math.min(R, G, B), c = top - low;
      l += light; sq += light * light;
      if (c < 28) hues[12 + Math.min(3, Math.floor(light / 64))]++;
      else {
        const h = top === R ? ((G - B) / c + 6) % 6 : top === G ? (B - R) / c + 2 : (R - G) / c + 4;
        // between two neighbouring kinds, so a slightly different red is still much the same
        const at = h * 2, lo = Math.floor(at) % 12, part = at - Math.floor(at);
        hues[lo] += 1 - part; hues[(lo + 1) % 12] += part;
      }
    }
    const n = step * step, k = (y * N + x) * 3;
    grid[k] = r / n; grid[k + 1] = g / n; grid[k + 2] = b / n;
    sum[0] += r / n; sum[1] += g / n; sum[2] += b / n;
    busy += Math.sqrt(Math.max(0, sq / n - (l / n) ** 2));
  }
  const cells = N * N, mean = sum.map((v) => v / cells) as [number, number, number];
  let off = 0;
  for (let k = 0; k < grid.length; k++) off += (grid[k] - mean[k % 3]) ** 2;
  for (let i = 0; i < 16; i++) hues[i] /= size * size;
  return { grid, hues, busy: busy / cells, mean, spread: Math.sqrt(off / grid.length) };
}

/** The very same picture, whatever its size and quality. */
export function sameLook(a: Look, b: Look) {
  if (Math.abs(a.mean[0] - b.mean[0]) > 5 || Math.abs(a.mean[1] - b.mean[1]) > 5 || Math.abs(a.mean[2] - b.mean[2]) > 5) return false;
  // small differences count for more in a picture where little happens, such as a page of text
  const most = Math.min(7, Math.max(1.2, 0.18 * Math.min(a.spread, b.spread)));
  let off = 0;
  const stop = most * a.grid.length;
  for (let k = 0; k < a.grid.length; k++) { off += Math.abs(a.grid[k] - b.grid[k]); if (off > stop) return false; }
  return Math.abs(a.busy - b.busy) <= 4 + 0.25 * Math.max(a.busy, b.busy);
}
const shape = (i: Item) => (i.w || 1) / (i.h || 1);
const sameShape = (a: Item, b: Item) => Math.abs(shape(a) / shape(b) - 1) < 0.02;

/** 0 to 1: how much one is in the spirit of the other, by looks and by tags. */
export function likeness(a: Item, b: Item, la: Look, lb: Look, weight: Map<string, number>) {
  let hues = 0;
  for (let i = 0; i < 16; i++) hues += Math.min(la.hues[i], lb.hues[i]);
  let off = 0; // where the light and dark is, four by four
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
    let p = 0, q = 0;
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) for (let c = 0; c < 3; c++) { const k = ((y * 4 + j) * N + x * 4 + i) * 3 + c; p += la.grid[k]; q += lb.grid[k]; }
    off += Math.abs(p - q) / 48;
  }
  const layout = Math.max(0, 1 - off / 16 / 90), busy = 1 - Math.min(1, Math.abs(la.busy - lb.busy) / 30);
  const looks = 0.55 * hues + 0.3 * layout + 0.15 * busy;
  if (!a.tags.length || !b.tags.length) return looks * 0.8;
  // a tag that few pictures have says more than one that many have
  const has = new Set(b.tags), all = new Set([...a.tags, ...b.tags]);
  let both = 0, either = 0;
  for (const t of all) { const w = weight.get(t) ?? 1; either += w; if (has.has(t) && a.tags.includes(t)) both += w; }
  return 0.5 * looks + 0.5 * Math.sqrt(both / Math.max(either, 1e-6));
}

// ---------------------------------------------------------------- looking, and remembering what was seen

const seen = new Map<string, Look>();
const keyOf = (i: Item) => `${useStore.getState().info?.libraryPath ?? ''}|${i.id}|${i.w}x${i.h}|${i.size}|${i.crop ?? ''}`;
let opening: Promise<IDBDatabase> | null = null;
const shelf = () => (opening ??= new Promise((done, no) => {
  const ask = indexedDB.open('silo-looks', 1);
  ask.onupgradeneeded = () => ask.result.createObjectStore('looks');
  ask.onsuccess = () => done(ask.result); ask.onerror = () => no(ask.error);
}));
const recall = async (keys: string[]) => { try { const at = (await shelf()).transaction('looks').objectStore('looks'); await Promise.all(keys.map((k) => new Promise<void>((done) => { const ask = at.get(k); ask.onsuccess = () => { if (ask.result) seen.set(k, ask.result as Look); done(); }; ask.onerror = () => done(); }))); } catch { /* they're looked at again */ } };
const store = async (made: [string, Look][]) => { try { const at = (await shelf()).transaction('looks', 'readwrite').objectStore('looks'); for (const [k, l] of made) at.put(l, k); } catch { /* only for this time */ } };

const SIZE = 64;
async function see(i: Item): Promise<Look> {
  const img = new window.Image();
  img.crossOrigin = 'anonymous'; img.src = backend.url(i.id, 'thumb');
  await img.decode();
  const c = document.createElement('canvas'); c.width = c.height = SIZE;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, SIZE, SIZE);
  return lookOf(g.getImageData(0, 0, SIZE, SIZE).data, SIZE);
}
/** What these look like; ones that can't be looked at are left out. */
async function looks(items: Item[], tell: (done: number, of: number) => void = () => {}): Promise<Map<string, Look>> {
  const key = new Map(items.map((i) => [i.id, keyOf(i)]));
  await recall([...key.values()].filter((k) => !seen.has(k)));
  const todo = items.filter((i) => !seen.has(key.get(i.id)!)), made: [string, Look][] = [];
  let done = items.length - todo.length;
  tell(done, items.length);
  const next = async () => { for (let i = todo.pop(); i; i = todo.pop()) { try { const l = await see(i); seen.set(key.get(i.id)!, l); made.push([key.get(i.id)!, l]); } catch { /* not this one */ } tell(++done, items.length); } };
  await Promise.all(Array.from({ length: 6 }, next));
  if (made.length) void store(made);
  return new Map(items.flatMap((i) => { const l = seen.get(key.get(i.id)!); return l ? [[i.id, l] as const] : []; }));
}
const pictures = () => Object.values(useStore.getState().items).filter((i) => !i.trashed && !i.missing);

// ---------------------------------------------------------------- more like this

/** Shows the library in order of how alike each picture is to this one, as far as they are. */
export async function moreLike(id: string) {
  const of = useStore.getState().items[id], library = useStore.getState().info?.libraryPath;
  if (!of) return;
  const all = pictures();
  let last = 0;
  const seenAll = await looks(all, (n, m) => { if (m > 60 && Date.now() - last > 200) { last = Date.now(); useStore.setState({ toast: n < m ? `Looking at ${n} of ${m} pictures…` : null }); } });
  if (useStore.getState().info?.libraryPath !== library) return;
  useStore.setState({ toast: null });
  const mine = seenAll.get(id);
  if (!mine) return say('That picture couldn’t be looked at.');
  const count = new Map<string, number>();
  for (const i of all) for (const t of i.tags) count.set(t, (count.get(t) ?? 0) + 1);
  const weight = new Map([...count].map(([t, n]) => [t, Math.log(1 + all.length / n)]));
  const near = all.filter((i) => i.id !== id && seenAll.has(i.id)).map((i) => ({ id: i.id, s: likeness(of, i, mine, seenAll.get(i.id)!, weight) })).sort((a, b) => b.s - a.s);
  // the ones that stand out: near the best of them, at most forty
  const best = near[0]?.s ?? 0, like = near.filter((x) => x.s >= Math.max(0.42, best * 0.62)).slice(0, 40).map((x) => x.id);
  if (!like.length) return say('Nothing else here is much like that one.');
  if (useStore.getState().mode !== 'grid') setMode('grid');
  useStore.setState({ like: { id, order: [id, ...like] }, query: '', tags: [], without: [], terms: [], kind: 'all', preview: null, selection: [id] });
}

// ---------------------------------------------------------------- lookalikes

export const useAlike = create<{ open: boolean; groups: string[][] | null; done: number; of: number }>(() => ({ open: false, groups: null, done: 0, of: 0 }));
const KEY = 'silo.not-alike';
const apart = (): Set<string> => { try { return new Set(JSON.parse(localStorage.getItem(KEY) ?? '[]')); } catch { return new Set(); } };
const pair = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** The ones worth keeping first: the biggest, then what's been made more of. */
export const bestFirst = (a: Item, b: Item) => b.w * b.h - a.w * a.h || +b.favorite - +a.favorite || b.tags.length - a.tags.length || b.size - a.size || a.addedAt - b.addedAt;

export async function findLookalikes() {
  const library = useStore.getState().info?.libraryPath;
  useAlike.setState({ open: true, groups: null, done: 0, of: 0 });
  const all = pictures().filter((i) => !hasPoster(i) && !i.embed);
  let last = 0;
  const l = await looks(all, (done, of) => { if (done === of || Date.now() - last > 120) { last = Date.now(); useAlike.setState({ done, of }); } });
  if (!useAlike.getState().open || useStore.getState().info?.libraryPath !== library) return;
  const list = all.filter((i) => l.has(i.id)).sort((a, b) => l.get(a.id)!.mean[1] - l.get(b.id)!.mean[1]), no = apart();
  const up = new Map(list.map((i) => [i.id, i.id])), root = (id: string): string => { let r = id; while (up.get(r) !== r) r = up.get(r)!; return r; };
  for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) {
    const x = list[a], y = list[b], lx = l.get(x.id)!, ly = l.get(y.id)!;
    if (ly.mean[1] - lx.mean[1] > 5) break; // sorted, so none after this can be it either
    if (sameShape(x, y) && !no.has(pair(x.id, y.id)) && sameLook(lx, ly)) up.set(root(y.id), root(x.id));
  }
  const sets = new Map<string, Item[]>();
  for (const i of list) { const r = root(i.id); sets.set(r, [...(sets.get(r) ?? []), i]); }
  useAlike.setState({ groups: [...sets.values()].filter((g) => g.length > 1).map((g) => g.sort(bestFirst).map((i) => i.id)) });
}
const drop = (group: string[]) => useAlike.setState((s) => ({ groups: s.groups?.filter((g) => g !== group) ?? null }));

/** They're meant to be two: not brought up again. */
export function keepAll(group: string[]) {
  const no = apart();
  for (const a of group) for (const b of group) if (a !== b) no.add(pair(a, b));
  try { localStorage.setItem(KEY, JSON.stringify([...no].slice(-5000))); } catch { /* private window */ }
  drop(group);
}
/** One stays, and takes the others' places: their tags, their spots on boards and on the canvas. The others go to the Bin. */
export function keepOne(keep: string, group: string[]) {
  const s = useStore.getState(), mine = s.items[keep], others = group.filter((id) => id !== keep && s.items[id]);
  if (!mine || !others.length) return drop(group);
  const them = others.map((id) => s.items[id]);
  patchItems([keep], {
    tags: [...new Set([mine, ...them].flatMap((i) => i.tags))], favorite: mine.favorite || them.some((i) => i.favorite),
    notes: mine.notes || (them.find((i) => i.notes)?.notes ?? ''), sourceUrl: mine.sourceUrl || (them.find((i) => i.sourceUrl)?.sourceUrl ?? ''),
  });
  for (const b of s.boards) {
    const doc = docOf(useStore.getState(), b.id), from = others.find((id) => doc.items[id]);
    if (!from || doc.items[keep]) continue;
    const { [from]: spot, ...rest } = doc.items;
    commitDoc(b.id, { ...doc, items: { ...rest, [keep]: { ...spot, itemId: keep } } });
  }
  const canvas = useStudio.getState().doc, gone = new Set(others);
  const moved = Object.values(canvas.els).filter((e) => (e.item && gone.has(e.item)) || (e.cover && gone.has(e.cover)));
  if (moved.length) commit({ ...canvas, els: { ...canvas.els, ...Object.fromEntries(moved.map((e) => [e.id, { ...e, ...(e.item && gone.has(e.item) ? { item: keep } : {}), ...(e.cover && gone.has(e.cover) ? { cover: keep } : {}) }])) } });
  trash(others, true, true);
  drop(group);
}
/** Where a picture is being used, in a few words. */
export function usedOn(id: string) {
  const s = useStore.getState(), boards = s.boards.filter((b) => docOf(s, b.id).items[id]).map((b) => b.name);
  const n = Object.values(useStudio.getState().doc.els).filter((e) => e.item === id || e.cover === id).length;
  return [boards.length ? `On ${boards.length === 1 ? boards[0] : `${boards.length} boards`}` : '', n ? 'On the canvas' : ''].filter(Boolean).join(' · ');
}
