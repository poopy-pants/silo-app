/**
 * Sending a board to someone: as a PDF or a picture, as a web page to look at, or as a .silo file that opens in their Silo with
 * everything on it. A .silo file is a zip: board.json, and the pictures under files/ and links/.
 */
import { create } from 'zustand';
import { version } from '../../package.json';
import { backend } from '../backend';
import { addToBoard, newBoard, patchItems, say, useStore } from '../store';
import type { Item } from '../types';
import { fit } from './Canvas';
import { cleanDoc } from './clean';
import { bytesOf, clean, draw, pageOf, pdfOf, wholeArea, type Area } from './exporting';
import { placed, within, type Doc } from './model';
import { commit, enter, rootOf, showStudio, useStudio } from './state';
import { webPage, type Sheet } from './webpage';
import { unzip, zip } from './zip';

/** What's being made or opened, while it takes a moment. */
export const useWork = create<{ doing: string | null }>(() => ({ doing: null }));
const tell = (doing: string | null) => useWork.setState({ doing });
const MOST = 600 * 1024 * 1024;
const mb = (n: number) => `${Math.round(n / 1048576)} MB`;
const pause = () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));

/** The workspace that's open, with every folder in it that has something inside. */
function sheetsOf(doc: Doc, root: string): { space: string; area: Area }[] {
  return within(doc, root).spaces.flatMap((space) => { const area = wholeArea(doc, space); return area ? [{ space, area }] : []; });
}

/** Goes through these canvases one by one, drawing each; then back to where you were. */
async function drawEach<T>(what: string, root: string, use: (c: HTMLCanvasElement, a: Area, space: string) => Promise<T>, only?: string): Promise<T[]> {
  const was = useStudio.getState(), keep = { space: was.space, cam: was.cam, selection: was.selection, overview: was.overview }, out: T[] = [];
  const all = sheetsOf(was.doc, root).filter((s) => !only || s.space === only);
  try {
    for (const [n, { space }] of all.entries()) {
      tell(all.length > 1 ? `${what}: ${n + 1} of ${all.length}…` : `${what}…`);
      useStudio.setState({ space, cam: { x: 0, y: 0, k: 1 }, selection: [], editing: null, overview: false });
      await pause();
      // its pictures first, though never waiting on one for long
      const pics = [...document.querySelectorAll<HTMLImageElement>('[data-studio-world] img')].map((i) => { i.loading = 'eager'; return i.decode().catch(() => {}); });
      await Promise.race([Promise.all(pics), new Promise((done) => setTimeout(done, 8000))]);
      await pause();
      const area = wholeArea(useStudio.getState().doc, space); // cards settle into their size as they're drawn
      if (area) out.push(await use(await draw(area, 2), area, space));
    }
  } finally {
    useStudio.setState(keep);
    tell(null);
  }
  return out;
}

const here = () => { const { doc, space } = useStudio.getState(), root = rootOf(doc, space); return { doc, root, name: doc.spaces[root]?.name ?? 'Board' }; };
async function making(run: () => Promise<string | null | undefined>) {
  if (useWork.getState().doing) return;
  try { const done = await run(); if (done) say(done); } catch (e) { say(e instanceof Error && e.message.startsWith('This board') ? e.message : "That couldn't be made. Try again, or share a smaller board."); } finally { tell(null); }
}
const empty = 'There’s nothing on this board yet.';

export const sharePdf = () => making(async () => {
  const { root, name } = here();
  const pages = await drawEach('Making the PDF', root, async (c, a) => { const p = pageOf(a); return { jpeg: await bytesOf(c, 'image/jpeg', 0.92), px: c.width, py: c.height, w: p.w, h: p.h }; });
  if (!pages.length) return empty;
  return (await backend.saveExport(`${clean(name)}.pdf`, 'pdf', pdfOf(pages))) && (pages.length > 1 ? `Saved the PDF: the board, and ${pages.length - 1 === 1 ? 'a page for its folder' : `a page for each of its ${pages.length - 1} folders`}` : 'Saved the PDF');
});

export const sharePicture = () => making(async () => {
  const { root, name } = here(), [png] = await drawEach('Making the picture', root, (c) => bytesOf(c, 'image/png'), root);
  if (!png) return empty;
  return (await backend.saveExport(`${clean(name)}.png`, 'png', png)) && 'Saved the picture';
});

const base64 = (b: Uint8Array) => new Promise<string>((done, fail) => { const r = new FileReader(); r.onload = () => done(String(r.result)); r.onerror = fail; r.readAsDataURL(new Blob([b as BlobPart], { type: 'image/jpeg' })); });
export const shareWebPage = () => making(async () => {
  const { doc, root, name } = here(), items = useStore.getState().items;
  const sheets = await drawEach('Making the web page', root, async (c, a, space): Promise<Sheet> => {
    const now = useStudio.getState().doc, rs = placed(now.els, space), has = new Set(sheetsOf(now, root).map((s) => s.space));
    const spots = Object.values(now.els).filter((e) => e.space === space && rs[e.id]).flatMap((e): Sheet['spots'] => {
      const r = rs[e.id], box = { x: r.x - a.rect.x, y: r.y - a.rect.y, w: r.w, h: r.h }, web = e.kind === 'link' ? e.url : e.kind === 'image' && e.item && items[e.item]?.embed ? items[e.item].sourceUrl : '';
      if (e.kind === 'folder' && e.open && has.has(e.open)) return [{ ...box, to: e.open, name: e.text || 'Folder' }];
      return web && /^https?:\/\//i.test(web) ? [{ ...box, url: web, name: e.text || e.caption || web }] : [];
    });
    const up = now.spaces[space].parent;
    return { id: space, name: now.spaces[space].name, up: space === root ? null : up && has.has(up) ? up : root, w: a.rect.w, h: a.rect.h, src: await base64(await bytesOf(c, 'image/jpeg', 0.88)), spots };
  });
  if (!sheets.length) return empty;
  const css = getComputedStyle(document.documentElement), v = (k: string) => css.getPropertyValue(k).trim();
  const page = webPage(doc.spaces[root].name, sheets, { paper: v('--s-paper'), panel: v('--s-panel'), ink: v('--s-ink'), soft: v('--s-soft') });
  return (await backend.saveExport(`${clean(name)}.html`, 'html', new TextEncoder().encode(page))) && 'Saved the web page. It opens in any browser.';
});

// ---------------------------------------------------------------- a .silo file

const bytesAt = async (url: string) => { const r = await fetch(url); if (!r.ok) throw new Error('gone'); return { bytes: new Uint8Array(await r.arrayBuffer()), type: r.headers.get('content-type') ?? '' }; };
const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg' };

/** The board that's open as the bytes of a .silo file, and how many of its pictures couldn't be found. */
export async function pack(doc: Doc, root: string): Promise<{ bytes: Uint8Array; lost: number }> {
  const w = within(doc, root), els = w.els.map((id) => doc.els[id]), items = useStore.getState().items;
  const files: { name: string; bytes: Uint8Array }[] = [], pictures: Record<string, unknown>[] = [];
  let total = 0, lost = 0;
  const put = (name: string, bytes: Uint8Array) => { total += bytes.length; if (total > MOST) throw new Error(`This board is too big for one file: over ${mb(MOST)}. Videos are usually why.`); files.push({ name, bytes }); };
  for (const id of new Set(els.flatMap((e) => [e.item, e.cover]).filter((x): x is string => !!x && !!items[x]))) {
    const i = items[id];
    tell(`Packing the board: ${pictures.length + 1}…`);
    try {
      // one that was cropped goes as it looks: what was cut off stays with you
      const got = await bytesAt(backend.url(id, i.crop ? 'full' : 'file')), ext = i.crop ? EXT[got.type.split(';')[0]] ?? i.ext : i.ext, file = `files/${pictures.length + 1}.${ext}`;
      put(file, got.bytes);
      pictures.push({ id, name: i.name, ext, file, tags: i.tags, sourceUrl: i.sourceUrl, embed: i.embed });
    } catch (e) { if (e instanceof Error && e.message.startsWith('This board')) throw e; lost++; }
  }
  const links: Record<string, string> = {};
  for (const e of els) {
    const pic = e.kind === 'link' && e.pic !== false ? e.site?.pic : '';
    if (!pic || links[pic]) continue;
    try { put((links[pic] = `links/${Object.keys(links).length + 1}`), (await bytesAt(backend.linkPic(pic))).bytes); } catch { delete links[pic]; }
  }
  const board = { silo: 1, made: version, name: doc.spaces[root].name, root, spaces: Object.fromEntries(w.spaces.map((s) => [s, { name: doc.spaces[s]?.name ?? 'Folder' }])), els: Object.fromEntries(els.map((e) => [e.id, e])), pictures, links };
  return { bytes: zip([{ name: 'board.json', bytes: new TextEncoder().encode(JSON.stringify(board)) }, ...files]), lost };
}
export const shareBoard = () => making(async () => {
  const { doc, root, name } = here();
  if (!within(doc, root).els.length) return empty;
  tell('Packing the board…');
  const { bytes, lost } = await pack(doc, root);
  tell(null);
  return (await backend.saveExport(`${clean(name)}.silo`, 'silo', bytes)) && (lost ? `Saved, without ${lost} ${lost === 1 ? "picture that couldn't" : "pictures that couldn't"} be found` : 'Saved the board. It opens in Silo with a double-click.');
});

/** Reads a .silo file, says what's in it, and once you agree adds it as a workspace of its own. */
export function openBoard(bytes: Uint8Array) {
  let files: Map<string, Uint8Array>, board: Record<string, unknown>;
  try {
    files = unzip(bytes);
    board = JSON.parse(new TextDecoder().decode(files.get('board.json'))) as Record<string, unknown>;
    if (typeof board?.silo !== 'number' || typeof board.root !== 'string') throw new Error('not a board');
  } catch { return say("That file isn't a Silo board, or it's damaged."); }
  if ((board.silo as number) > 1) return say('That board was made in a newer Silo. Update Silo to open it.');
  const name = (typeof board.name === 'string' && board.name.trim().slice(0, 80)) || 'Shared board', els = Object.keys((board.els as object) ?? {}).length, pics = Array.isArray(board.pictures) ? board.pictures.length : 0;
  const n = (x: number, one: string) => `${x} ${one}${x === 1 ? '' : 's'}`;
  useStore.setState({ confirm: { title: `Open “${name}”?`, body: `A board with ${n(els, 'thing')} on it${pics ? `, and ${n(pics, 'picture')} that will go in your library` : ''}. It becomes a new workspace, and nothing you have changes.`, action: 'Open', gentle: true, run: () => void making(() => unpack(files, board, name)) } });
}

async function unpack(files: Map<string, Uint8Array>, board: Record<string, unknown>, name: string): Promise<string | null> {
  const library = useStore.getState().info?.libraryPath, still = () => useStore.getState().info?.libraryPath === library;
  const pics = new Map<string, string>(), links = new Map<string, string>(), added: Item[] = [], list = (Array.isArray(board.pictures) ? board.pictures : []).slice(0, 5000) as Record<string, unknown>[];
  let bad = 0;
  tell('Opening the board…');
  for (const [k, p] of list.entries()) {
    if (list.length > 3) tell(`Opening the board: ${k + 1} of ${list.length} pictures…`);
    const id = String(p?.id), data = files.get(String(p?.file)), ext = /^[a-z0-9]{2,5}$/.test(String(p?.ext)) ? String(p.ext) : 'png', had = useStore.getState().items[id];
    if (!data) { bad++; continue; }
    if (had && !had.trashed && !had.missing && !had.crop && had.ext === ext && had.size === data.length) { pics.set(id, id); continue; } // your own board, opened again
    try {
      const label = String(p.name ?? 'Picture').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 120) || 'Picture';
      const got = (await backend.importFile(label.toLowerCase().endsWith(`.${ext}`) ? label : `${label}.${ext}`, new Blob([data as BlobPart])))[0];
      if (!got) { bad++; continue; }
      if (!still()) return null;
      added.push(got); pics.set(id, got.id);
      useStore.setState((s) => ({ items: { ...s.items, [got.id]: got } }));
      const more: Partial<Item> = {};
      if (Array.isArray(p.tags)) more.tags = p.tags.filter((t): t is string => typeof t === 'string').map((t) => t.slice(0, 60)).slice(0, 50);
      if (typeof p.sourceUrl === 'string' && /^https?:\/\//i.test(p.sourceUrl)) more.sourceUrl = p.sourceUrl.slice(0, 4000);
      if (typeof p.embed === 'string' && /^youtube:[\w-]{11}$/.test(p.embed)) more.embed = p.embed;
      if (Object.keys(more).length) patchItems([got.id], more);
    } catch { bad++; }
  }
  await useTwins(added, pics);
  for (const [was, file] of Object.entries((board.links as object) ?? {}).slice(0, 2000)) {
    const data = files.get(String(file));
    if (data) try { links.set(was, await backend.keepLinkPic(data)); } catch { /* the link looks it up again by itself */ }
  }
  if (!still()) return null;
  const fresh = added.filter((i) => useStore.getState().items[i.id]);
  if (fresh.length) addToBoard(fresh.map((i) => i.id), newBoard(null, name).id);
  // the canvas may not be there yet, when the file is what started Silo
  showStudio(true);
  for (let t = 0; t < 100 && useStudio.getState().loaded !== library; t++) await new Promise((done) => setTimeout(done, 100));
  if (useStudio.getState().loaded !== library) return "The board couldn't be opened. Its pictures are in your library.";
  const s = useStudio.getState(), made = cleanDoc(board, board.root as string, name, pics, links);
  commit({ ...s.doc, spaces: { ...s.doc.spaces, [s.space]: { ...s.doc.spaces[s.space], cam: s.cam }, ...made.doc.spaces }, els: { ...s.doc.els, ...made.doc.els } });
  enter(made.root);
  await pause();
  fit(document.querySelector('[data-studio-stage]')?.getBoundingClientRect() ?? null);
  return bad ? `Opened “${name}”, without ${bad} ${bad === 1 ? "picture that couldn't" : "pictures that couldn't"} be read` : `Opened “${name}”`;
}
/** Pictures you already have aren't kept twice: the board uses yours. */
async function useTwins(added: Item[], pics: Map<string, string>) {
  const mine = new Set(added.map((i) => i.id)), all = Object.values(useStore.getState().items).filter((i) => !mine.has(i.id) && !i.trashed && !i.missing && !i.crop && added.some((a) => a.size === i.size && a.ext === i.ext));
  if (!all.length) return;
  const prints = await backend.fingerprints([...added, ...all].map((i) => i.id)).catch(() => ({}) as Record<string, string>), by = new Map(all.filter((i) => prints[i.id]).map((i) => [prints[i.id], i.id]));
  const twice = added.filter((i) => prints[i.id] && by.has(prints[i.id]));
  if (!twice.length) return;
  for (const [was, now] of pics) { const t = twice.find((i) => i.id === now); if (t) pics.set(was, by.get(prints[t.id])!); }
  const gone = new Set(twice.map((i) => i.id));
  useStore.setState((s) => ({ items: Object.fromEntries(Object.entries(s.items).filter(([k]) => !gone.has(k))) }));
  await backend.deleteItems([...gone]).catch(() => {});
}

export const isBoardFile = (f: { name: string }) => /\.silo$/i.test(f.name);
export async function openBoardFile(f: File) {
  if (f.size > MOST * 1.1) return say('That file is too big to open.');
  openBoard(new Uint8Array(await f.arrayBuffer()));
}
/** Asks for a .silo file. */
export function chooseBoard() {
  const i = document.createElement('input');
  i.type = 'file'; i.accept = '.silo'; i.hidden = true;
  document.body.append(i);
  i.oncancel = () => i.remove();
  i.onchange = () => { i.remove(); const f = i.files?.[0]; if (f) void openBoardFile(f); };
  i.click();
}

let taking = false;
/** Boards opened from the desktop: one after another, each waiting for its answer. */
export async function takeOpened() {
  if (!backend.takeOpened || !backend.readOpened || taking) return;
  taking = true;
  try {
    for (;;) {
      const paths = await backend.takeOpened().catch(() => [] as string[]);
      if (!paths.length) break;
      for (const p of paths) {
        try { openBoard(new Uint8Array(await backend.readOpened(p))); } catch { say("That file couldn't be opened."); }
        while (useStore.getState().confirm || useWork.getState().doing) await new Promise((done) => setTimeout(done, 200));
      }
    }
  } finally { taking = false; }
}
