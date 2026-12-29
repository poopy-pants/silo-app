/** One interface, two storages: the desktop layer (files + SQLite) or, opened as a plain web page, the browser. */
import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import type { Board, Data, Doc, Folder, Init, Item, SelfTest, Shelved, Smart } from './types';
import { uid } from './geometry';
import { hasPoster, posterOf, takes, type Poster } from './poster';

/** How each cropped picture is cropped, or which page a PDF shows, so a fresh crop or page gets a fresh address. */
const crops = new Map<string, string>();
/** those that got another file, so the old look isn't shown from memory */
const renewed = new Map<string, number>();
function note(items: Item[]) {
  for (const i of items) {
    const look = i.crop || (hasPoster(i) && i.pages ? `p${i.page}` : '');
    if (look) crops.set(i.id, look); else crops.delete(i.id);
  }
  return items;
}

const inApp = '__TAURI_INTERNALS__' in window;
/** Files and SQLite. `?web` is how the app checks its web page version. */
export const native = inApp && !new URLSearchParams(location.search).has('web');

/** What AI assistants may do, and whether the Claude app is here and knows of Silo. */
export interface Assistants { on: boolean; change: boolean; guide: string; claude: 'none' | 'ready' | 'connected'; program: string; adrift: boolean }

export interface LinkPreview { title: string; pic: string; w: number; h: number }
export interface Backend {
  init(): Promise<Init>;
  /** everything again, after something else changed it */
  reload(): Promise<Data>;
  onOutside(cb: () => void): void;
  assistants(): Promise<Assistants>;
  setAssistants(on: boolean, change: boolean): Promise<Assistants>;
  setTagGuide(text: string): Promise<void>;
  connectClaude(on: boolean): Promise<Assistants>;
  openLibrary(path: string): Promise<Init>;
  createLibrary(name: string): Promise<Init>;
  /** a new library inside a folder chosen by the person */
  createLibraryAt(name: string, dir: string): Promise<Init>;
  pickLibrary(): Promise<string | null>;
  renameLibrary(path: string, name: string): Promise<Shelved[]>;
  forgetLibrary(path: string): Promise<Shelved[]>;
  /** `left`: its folder stayed, because other things are in it too */
  deleteLibrary(path: string): Promise<{ libraries: Shelved[]; left: boolean }>;
  libraryCounts(): Promise<Record<string, number>>;
  listItems(): Promise<Item[]>;
  importFile(name: string, data: Blob): Promise<Item[]>;
  /** one picture from the web, from the first of these addresses that works */
  importWeb(urls: string[], page: string): Promise<Item[]>;
  /** silo:// links from the browser extension, waiting to be read (desktop only) */
  takeBrowserSends?(): Promise<string[]>;
  onBrowserSend?(cb: () => void): void;
  /** The canvas's workspaces, as text: kept with the library */
  studioRead(): Promise<string>;
  /** `most`: how many earlier versions there can be */
  studioWrite(text: string, most?: number): Promise<void>;
  /** its earlier versions: when each was saved and its size, the newest first */
  studioVersions(): Promise<[number, number][]>;
  studioVersion(at: number): Promise<string>;
  /** keeps what's saved now as a version */
  studioKeep(most?: number): Promise<void>;
  /** fewer are wanted: the ones over go now */
  studioThin(most: number): Promise<void>;
  /** moves a file that can't be read out of the way */
  studioSetAside(): Promise<void>;
  /** What a link card shows of its page: its title, and its picture's file name ('' when it has none). */
  linkPreview(url: string): Promise<LinkPreview>;
  linkPic(name: string): string;
  /** Keeps a link's picture that came with a shared board; gives back what it's called here. */
  keepLinkPic(bytes: Uint8Array): Promise<string>;
  /** Boards (.silo files) opened from the desktop, waiting to be read, and what's in one (desktop only) */
  takeOpened?(): Promise<string[]>;
  readOpened?(path: string): Promise<ArrayBuffer>;
  onOpened?(cb: () => void): void;
  /** Clips from the web clipper, waiting: which there are, what's in one, and done with one (desktop only) */
  listClips?(): Promise<string[]>;
  readClip?(id: string): Promise<ArrayBuffer>;
  dropClip?(id: string): Promise<void>;
  onClip?(cb: () => void): void;
  /** a picture from the web, only to look at */
  fetchPicture(url: string): Promise<Blob>;
  /** what a browser put on the drag that was just dropped */
  dragged(): Promise<{ html: string; url: string; text: string; page: string } | null>;
  pickImages(): Promise<Item[]>;
  pickFolder(): Promise<Item[]>;
  paste(): Promise<Item[]>;
  linkFolder(): Promise<[Folder, Item[]] | null>;
  unlinkFolder(id: string): Promise<void>;
  updateItems(ids: string[], patch: Partial<Item>): Promise<void>;
  /** with originals, files in linked folders go to the computer's own Bin too; how many did */
  deleteItems(ids: string[], originals?: boolean): Promise<number | void>;
  /** what's been in the Trash for longer than this many days */
  oldTrash(days: number): Promise<string[]>;
  /** what a PDF or video shows */
  setPoster(id: string, p: Poster): Promise<Item>;
  /** the images whose files aren't there any more */
  missing(): Promise<string[]>;
  /** a file there's a new one of, or that went from its place */
  onFiles(cb: () => void): void;
  /** asks where a missing file is: that image, with any others found in the same folder. None when it's cancelled. */
  findFile(id: string): Promise<Item[]>;
  /** words for what's in an image, from the Mac's own image recognition */
  recognise(id: string): Promise<string[]>;
  /** the words written in a picture, kept with it; only in the app */
  readWords?(id: string): Promise<string>;
  /** the person's own order of a place in Grid; empty for none */
  saveOrder(place: string, ids: string[]): Promise<void>;
  /** 'x,y,w,h' as shares of the original; empty brings the original back */
  cropItem(id: string, crop: string): Promise<Item>;
  /** the same for pictures that are the same file */
  fingerprints(ids: string[]): Promise<Record<string, string>>;
  saveBoard(id: string, doc: Doc): Promise<void>;
  upsertBoard(b: Board): Promise<void>;
  deleteBoard(id: string): Promise<void>;
  upsertSmart(s: Smart): Promise<void>;
  deleteSmart(id: string): Promise<void>;
  reveal(id: string): Promise<void>;
  /** a web address, in the browser */
  openWeb(url: string): Promise<void>;
  exportItems(ids: string[]): Promise<number | null>;
  /** A picture or PDF made on the canvas, saved where the person picks; null when they cancel. */
  saveExport(name: string, ext: 'png' | 'pdf' | 'silo' | 'html', bytes: Uint8Array): Promise<string | null>;
  /** `full`: a picture of it, as large as it goes; `file`: the file itself */
  url(id: string, size: 'thumb' | 'full' | 'file'): string;
  onProgress(cb: (done: number, total: number) => void): void;
  onChanged(cb: () => void): void;
  /** Settings was chosen in the menu bar */
  onSettings(cb: () => void): void;
  showLibrary(): Promise<void>;
  /** for the parts of the window the system draws */
  setTheme(theme: 'dark' | 'light'): void;
  /** the app's icon while it's open */
  setIcon(icon: string): void;
  /** the window over the whole screen, or as it was; gives back whether it was over it already */
  fullscreen(on: boolean): Promise<boolean>;
  onFullscreen(cb: (full: boolean) => void): void;
  screenshotReady(): Promise<void>;
  finishSelfTest(r: SelfTest): Promise<void>;
}

/** New PDFs and videos get the picture they're shown as. Those that can't be opened don't stay. */
async function dress(items: Item[]): Promise<Item[]> {
  const out: Item[] = [];
  for (const i of items) {
    if (!hasPoster(i) || i.pages) { out.push(i); continue; }
    try { out.push(await backend.setPoster(i.id, await posterOf(i, backend.url(i.id, 'file')))); }
    catch { void backend.deleteItems([i.id]).catch(() => {}); }
  }
  if (items.length && !out.length) throw new Error(items.length === 1 ? `“${items[0].name}” couldn't be opened.` : 'Those files couldn\'t be opened.');
  return out;
}
/** More than this comes in parts. */
const PART = 16 * 1024 * 1024;

const desktop: Backend = {
  async init() {
    const info = await invoke<Init>('init');
    note(info.data.items);
    return info;
  },
  async openLibrary(path) {
    const info = await invoke<Init>('open_library', { path });
    note(info.data.items);
    return info;
  },
  async reload() {
    const data = await invoke<Data>('reload');
    note(data.items);
    return data;
  },
  onOutside: (cb) => void listen('changed-outside', () => cb()),
  assistants: () => invoke('assistants'),
  setAssistants: (on, change) => invoke('set_assistants', { on, change }),
  setTagGuide: (text) => invoke('set_tag_guide', { text }),
  connectClaude: (on) => invoke('connect_claude', { on }),
  createLibrary: (name) => invoke('create_library', { name }),
  createLibraryAt: (name, dir) => invoke('create_library_at', { name, dir }),
  pickLibrary: () => invoke('pick_folder', { title: 'Choose the folder of a Silo library' }),
  renameLibrary: (path, name) => invoke('rename_library', { path, name }),
  forgetLibrary: (path) => invoke('forget_library', { path }),
  async deleteLibrary(path) {
    const [libraries, left] = await invoke<[Shelved[], boolean]>('delete_library', { path });
    return { libraries, left };
  },
  libraryCounts: () => invoke('library_counts'),
  listItems: async () => note(await invoke<Item[]>('list_items')),
  async importFile(name, data) {
    if (data.size <= PART) return dress(await invoke('import_bytes', new Uint8Array(await data.arrayBuffer()), { headers: { 'x-name': encodeURIComponent(name) } }));
    const id = uid();
    try {
      for (let at = 0; at < data.size; at += PART) await invoke('import_part', new Uint8Array(await data.slice(at, at + PART).arrayBuffer()), { headers: { 'x-upload': id } });
    } catch (e) {
      void invoke('import_parts', { id, name: '' }).catch(() => {});
      throw e;
    }
    return dress(await invoke('import_parts', { id, name }));
  },
  importWeb: async (urls, page) => dress(await invoke('import_web', { urls, page })),
  dragged: () => invoke('dragged_web'),
  async pickImages() {
    const paths = await invoke<string[]>('pick_images');
    return paths.length ? dress(await invoke('import_paths', { paths })) : [];
  },
  async pickFolder() {
    const path = await invoke<string | null>('pick_folder', { title: 'Choose a folder of images to copy in' });
    return path ? dress(await invoke('import_paths', { paths: [path] })) : [];
  },
  paste: async () => dress(await invoke('paste_clipboard')),
  async linkFolder() {
    const path = await invoke<string | null>('pick_folder', { title: 'Choose a folder to link' });
    return path ? invoke('link_folder', { path }) : null;
  },
  unlinkFolder: (id) => invoke('unlink_folder', { id }),
  updateItems: (ids, patch) => invoke('update_items', { ids, patch }),
  deleteItems: (ids, originals) => invoke('delete_items', { ids, originals: !!originals }),
  oldTrash: (days) => invoke('old_trash', { days }),
  setPoster: async (id, p) => note([await invoke<Item>('set_poster', new Uint8Array(await p.blob.arrayBuffer()), { headers: { 'x-id': id, 'x-page': String(p.page), 'x-pages': String(p.pages), 'x-duration': String(p.duration) } })])[0],
  missing: () => invoke('missing'),
  onFiles: (cb) => void listen('files-changed', () => cb()),
  async findFile(id) {
    const found = note(await invoke<Item[]>('find_file', { id }));
    for (const i of found) renewed.set(i.id, (renewed.get(i.id) ?? 0) + 1);
    return found;
  },
  recognise: (id) => invoke('recognise', { id }),
  readWords: (id) => invoke('read_words', { id }),
  saveOrder: (place, ids) => invoke('save_order', { place, ids }),
  cropItem: async (id, crop) => note([await invoke<Item>('crop_item', { id, crop })])[0],
  fingerprints: (ids) => invoke('fingerprints', { ids }),
  saveBoard: (boardId, doc) =>
    invoke('save_board', { boardId, items: Object.values(doc.items), groups: [], texts: Object.values(doc.texts) }),
  upsertBoard: (board) => invoke('upsert_board', { board }),
  deleteBoard: (id) => invoke('delete_board', { id }),
  upsertSmart: (smart) => invoke('upsert_smart', { smart }),
  deleteSmart: (id) => invoke('delete_smart', { id }),
  reveal: (id) => invoke('reveal', { id }),
  openWeb: (url) => invoke('open_web', { url }),
  exportItems: (ids) => invoke('export_items', { ids }),
  saveExport: (name, ext, bytes) => invoke<string | null>('save_export', bytes, { headers: { 'x-name': encodeURIComponent(name), 'x-ext': ext } }),
  url: (id, size) => convertFileSrc(size === 'file' ? `o-${id}` : `${size === 'thumb' ? 't' : 'f'}-${id}${crops.has(id) ? `~${crops.get(id)}` : ''}${renewed.has(id) ? `~n${renewed.get(id)}` : ''}`, 'media'),
  onProgress: (cb) => void listen<[number, number]>('import-progress', (e) => cb(...e.payload)),
  onChanged: (cb) => void listen('library-changed', () => cb()),
  takeBrowserSends: () => invoke('take_browser_sends'),
  studioRead: () => invoke('studio_read'),
  studioWrite: (text, most) => invoke('studio_write', { text, most }),
  studioVersions: () => invoke('studio_versions'),
  studioVersion: (at) => invoke('studio_version', { at }),
  studioKeep: (most) => invoke('studio_keep', { most }),
  studioThin: (most) => invoke('studio_thin', { most }),
  studioSetAside: () => invoke('studio_set_aside'),
  linkPreview: (url) => invoke('link_preview', { url }),
  linkPic: (name) => convertFileSrc(`l-${name}`, 'media'),
  keepLinkPic: (bytes) => invoke('keep_link_pic', bytes),
  takeOpened: () => invoke('take_opened'),
  readOpened: (path) => invoke('read_opened', { path }),
  listClips: () => invoke('list_clips'),
  readClip: (id) => invoke('read_clip', { id }),
  dropClip: (id) => invoke('drop_clip', { id }),
  onClip: (cb) => void listen('clip', () => cb()),
  fetchPicture: async (url) => new Blob([await invoke<ArrayBuffer>('fetch_picture', { url })]),
  onOpened: (cb) => void listen('board-opened', () => cb()),
  onBrowserSend: (cb) => void listen('browser-send', () => cb()),
  onSettings: (cb) => void listen('settings', () => cb()),
  showLibrary: () => invoke('show_library'),
  setTheme: (theme) => void getCurrentWindow().setTheme(theme).catch(() => {}),
  setIcon: (icon) => void invoke('set_icon', { icon }).catch(() => {}),
  fullscreen: async (on) => { try { const w = getCurrentWindow(), was = await w.isFullscreen(); if (was !== on) await w.setFullscreen(on); return was; } catch { return false; } },
  onFullscreen: (cb) => { const w = getCurrentWindow(); void w.onResized(() => void w.isFullscreen().then(cb).catch(() => {})).catch(() => {}); },
  screenshotReady: () => invoke('take_screenshot'),
  finishSelfTest: (result) => invoke('finish_self_test', { result }),
};

// ---------------------------------------------------------------- in a browser

function browser(): Backend {
  const blobs = new Map<string, Blob>();
  const old: { at: number; text: string }[] = []; // the canvas's earlier versions
  const urls = new Map<string, string>();
  const posters = new Map<string, string>(); // of PDFs and videos
  const empty = (): Data => ({ items: [], boards: [], boardItems: [], texts: [], folders: [], smart: [] });
  let data = empty();
  // several libraries, the first of which was there before there could be more
  const HOME = 'This browser';
  let shelf: Shelved[] = [{ path: HOME, name: 'My Library', missing: false }];
  let here = HOME;
  let progress: (done: number, total: number) => void = () => {};
  const memory = new Map<string, Data>(); // the ones opened so far, in case nothing can be stored
  const arriving = new Map<string, File[]>(); // the images of one that's being brought in

  const store: Promise<IDBDatabase | null> = new Promise((res) => {
    try {
      const r = indexedDB.open('silo', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null);
    } catch {
      res(null); // no storage here: everything lives until the page closes
    }
  });
  const kv = async <T,>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> => {
    const db = await store;
    if (!db) return undefined;
    return new Promise((res) => {
      const r = f(db.transaction('kv', mode).objectStore('kv'));
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(undefined);
    });
  };
  let timer = 0;
  const save = () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => void flush(), 200);
  };
  const keyOf = (path: string) => (path === HOME ? 'data' : `data|${path}`);
  const flush = async () => {
    clearTimeout(timer);
    memory.set(here, data);
    await kv('readwrite', (s) => s.put(data, keyOf(here)));
  };
  const keepShelf = () => kv('readwrite', (s) => s.put({ shelf, here }, 'libraries'));
  const read = async (path: string) => {
    const saved = memory.get(path) ?? (await kv<Data>('readonly', (s) => s.get(keyOf(path))));
    if (!saved) return undefined;
    for (const i of saved.items) {
      if (blobs.has(i.id)) continue;
      const b = await kv<Blob>('readonly', (s) => s.get(`blob:${i.id}`));
      if (b) { blobs.set(i.id, b); urls.set(i.id, URL.createObjectURL(b)); }
      const p = hasPoster(i) && (await kv<Blob>('readonly', (s) => s.get(`poster:${i.id}`)));
      if (p) posters.set(i.id, URL.createObjectURL(p));
    }
    saved.items = saved.items.filter((i) => blobs.has(i.id));
    return saved;
  };
  const q = new URLSearchParams(location.search);
  const describe = (fresh: boolean): Init => ({
    libraryPath: here, libraryName: shelf.find((l) => l.path === here)?.name ?? '', libraries: structuredClone(shelf),
    platform: /Mac/.test(navigator.userAgent) ? 'macos' : 'other',
    mode: (q.get('web') as Init['mode']) || (q.has('selftest') ? 'selftest' : 'normal'), view: q.get('view'), fresh, data: structuredClone(data),
  });
  const enter = async (path: string) => {
    await flush();
    const saved = await read(path);
    [here, data] = [path, saved ?? empty()];
    await keepShelf();
  };
  const shelve = (name: string) => {
    const l = { path: `${HOME} / ${uid()}`, name, missing: false };
    shelf.push(l);
    return l.path;
  };
  const files = (folder: boolean) =>
    new Promise<File[]>((res) => {
      const i = document.createElement('input');
      i.type = 'file';
      i.multiple = true;
      if (folder) i.webkitdirectory = true;
      else i.accept = 'image/*,video/*,application/pdf';
      i.onchange = () => res([...(i.files ?? [])]);
      i.oncancel = () => res([]);
      i.click();
    });
  const add = async (name: string, blob: Blob): Promise<Item[]> => {
    if (!takes({ name, type: blob.type })) return [];
    const url = URL.createObjectURL(blob);
    const kinds: Record<string, string> = { 'application/pdf': 'pdf', 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' };
    const ext = kinds[blob.type] ?? (name.split('.').pop() ?? '').toLowerCase();
    let poster: Poster | null = null;
    if (hasPoster({ ext })) {
      try { poster = await posterOf({ ext }, url); } catch { URL.revokeObjectURL(url); return []; }
    }
    const face = poster ? URL.createObjectURL(poster.blob) : url;
    const img = new Image();
    img.src = face;
    try { await img.decode(); } catch { URL.revokeObjectURL(url); return []; }
    const c = document.createElement('canvas');
    c.width = c.height = 12;
    const g = c.getContext('2d')!;
    g.drawImage(img, 0, 0, 12, 12);
    const px = g.getImageData(0, 0, 12, 12).data;
    const seen = new Map<string, number>();
    for (let i = 0; i < px.length; i += 4) {
      const hex = '#' + [0, 1, 2].map((k) => Math.min(255, Math.round(px[i + k] / 36) * 36).toString(16).padStart(2, '0')).join('');
      seen.set(hex, (seen.get(hex) ?? 0) + 1);
    }
    const id = uid();
    const item: Item = {
      id, name, path: name, ext, w: img.naturalWidth || 512, h: img.naturalHeight || 512,
      size: blob.size, storage: 'copied', folderId: null, favorite: false, trashed: false, notes: '', tags: [],
      colors: [...seen].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([h]) => h), addedAt: Date.now(), sourceUrl: '',
      ...(poster ? { page: 1, pages: poster.pages, duration: poster.duration } : {}),
    };
    if (poster) { posters.set(id, face); void kv('readwrite', (s) => s.put(poster.blob, `poster:${id}`)); }
    blobs.set(id, blob);
    urls.set(id, url);
    data.items.push(item);
    void kv('readwrite', (s) => s.put(blob, `blob:${id}`));
    save();
    return [structuredClone(item)];
  };
  const addAll = async (fs: File[]) => (await Promise.all(fs.map((f) => add(f.name, f)))).flat();
  const upsert = <T extends { id: string }>(list: T[], v: T) => {
    const i = list.findIndex((x) => x.id === v.id);
    if (i < 0) list.push(v); else list[i] = v;
    save();
  };

  return {
    async init() {
      const kept = await kv<{ shelf: Shelved[]; here: string }>('readonly', (s) => s.get('libraries'));
      if (kept?.shelf.some((l) => l.path === kept.here)) ({ shelf, here } = kept);
      const saved = await read(here);
      data = saved ?? data;
      return describe(!saved && here === HOME);
    },
    reload: async () => structuredClone(data),
    onOutside: () => {},
    // a web page can't be reached by an assistant
    assistants: () => Promise.reject(new Error('Assistants need the Silo app.')),
    setAssistants: () => Promise.reject(new Error('Assistants need the Silo app.')),
    setTagGuide: () => Promise.reject(new Error('Assistants need the Silo app.')),
    connectClaude: () => Promise.reject(new Error('Assistants need the Silo app.')),
    async openLibrary(path) {
      if (!shelf.some((l) => l.path === path)) throw new Error("That library isn't here any more.");
      await enter(path);
      const files = arriving.get(path) ?? [];
      arriving.delete(path);
      for (const [n, f] of files.entries()) {
        progress(n, files.length);
        await add(f.name, f);
      }
      return describe(false);
    },
    async createLibraryAt(name) { return this.createLibrary(name); },
    async createLibrary(name) {
      await enter(shelve(name.trim()));
      return describe(false);
    },
    /** A folder of images on the computer becomes a library here. */
    async pickLibrary() {
      const all = await files(true);
      const images = all.filter((f) => !/(^|\/)\./.test(f.webkitRelativePath) && takes(f));
      if (!all.length) return null;
      if (!images.length) throw new Error('There are no images in that folder.');
      const name = all[0].webkitRelativePath.split('/')[0];
      const path = shelve(!name || name === 'SiloLibrary' ? 'Imported library' : name);
      arriving.set(path, images);
      return path;
    },
    async renameLibrary(path, name) {
      shelf = shelf.map((l) => (l.path === path ? { ...l, name: name.trim() } : l));
      await keepShelf();
      return structuredClone(shelf);
    },
    /** Here there's no folder it could stay in, so it's really gone. */
    forgetLibrary: async () => structuredClone(shelf),
    async libraryCounts() {
      const out: Record<string, number> = {};
      for (const { path } of shelf) {
        const d = path === here ? data : memory.get(path) ?? (await kv<Data>('readonly', (s) => s.get(keyOf(path))));
        out[path] = d?.items.filter((i) => !i.trashed).length ?? 0;
      }
      return out;
    },
    async deleteLibrary(path) {
      const gone = await read(path);
      shelf = shelf.filter((l) => l.path !== path);
      memory.delete(path);
      await keepShelf();
      for (const i of gone?.items ?? []) for (const k of ['blob', 'poster']) void kv('readwrite', (s) => s.delete(`${k}:${i.id}`));
      await kv('readwrite', (s) => s.delete(keyOf(path)));
      return { libraries: structuredClone(shelf), left: false };
    },
    listItems: async () => structuredClone(data.items),
    importFile: add,
    async importWeb(urls, page) {
      for (const url of urls) {
        try {
          const r = await fetch(url);
          const got = r.ok ? await add(decodeURIComponent(url.split(/[?#]/)[0].split('/').pop() || 'image'), await r.blob()) : [];
          for (const i of got) { i.sourceUrl = page || url; Object.assign(data.items.find((x) => x.id === i.id)!, { sourceUrl: i.sourceUrl }); }
          if (got.length) return got;
        } catch { /* the next one, then */ }
      }
      throw new Error("Most websites don't let this preview fetch their images. The installed Silo app can.");
    },
    dragged: async () => null,
    pickImages: async () => addAll(await files(false)),
    pickFolder: async () => addAll(await files(true)),
    paste: async () => [],
    linkFolder: async () => null,
    unlinkFolder: async () => {},
    async updateItems(ids, patch) {
      for (const i of data.items) if (ids.includes(i.id)) Object.assign(i, patch, patch.trashed ? { trashedAt: Date.now() } : {});
      save();
    },
    async oldTrash(days) {
      const old = Date.now() - days * 86_400_000;
      const list: (Item & { trashedAt?: number })[] = data.items.filter((i) => i.trashed);
      // from before this was kept: they count from now
      for (const i of list) i.trashedAt ??= Date.now();
      save();
      return list.filter((i) => i.trashedAt! < old).map((i) => i.id);
    },
    async deleteItems(ids) {
      data.items = data.items.filter((i) => !ids.includes(i.id));
      data.boardItems = data.boardItems.filter((b) => !ids.includes(b.itemId));
      for (const id of ids) for (const k of ['blob', 'poster']) void kv('readwrite', (s) => s.delete(`${k}:${id}`));
      save();
    },
    async setPoster(id, p) {
      const i = data.items.find((x) => x.id === id);
      if (!i) throw new Error('That file is no longer in the library.');
      posters.set(id, URL.createObjectURL(p.blob));
      void kv('readwrite', (s) => s.put(p.blob, `poster:${id}`));
      Object.assign(i, { w: p.w, h: p.h, page: p.page, pages: p.pages, duration: p.duration });
      save();
      return structuredClone(i);
    },
    missing: async () => [],
    onFiles() {},
    findFile: async () => [],
    recognise: () => Promise.reject(new Error('Automatic tags need the Silo app on a Mac.')),
    async saveOrder(place, ids) {
      data.orders = { ...data.orders, [place]: ids };
      if (!ids.length) delete data.orders[place];
      save();
    },
    async cropItem() { throw new Error('Cropping needs the Silo app.'); },
    async fingerprints(ids) {
      const out: Record<string, string> = {};
      for (const id of ids) {
        const b = blobs.get(id);
        if (b && crypto.subtle) out[id] = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await b.arrayBuffer()))].join('.');
      }
      return out;
    },
    async saveBoard(boardId, doc) {
      const keep = <T extends { boardId: string }>(l: T[]) => l.filter((x) => x.boardId !== boardId);
      const tag = <T,>(o: Record<string, T>) => Object.values(o).map((v) => ({ ...v, boardId }));
      data.boardItems = [...keep(data.boardItems), ...tag(doc.items)];
      data.texts = [...keep(data.texts), ...tag(doc.texts)];
      save();
    },
    upsertBoard: async (b) => upsert(data.boards, b),
    async deleteBoard(id) {
      data.boards = data.boards.filter((b) => b.id !== id);
      data.boardItems = data.boardItems.filter((b) => b.boardId !== id);
      save();
    },
    upsertSmart: async (s) => upsert(data.smart, s),
    async deleteSmart(id) { data.smart = data.smart.filter((s) => s.id !== id); save(); },
    reveal: async () => {},
    fetchPicture: async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(String(r.status)); return r.blob(); },
    linkPreview: async () => { throw new Error('Only the app can look at other websites.'); },
    linkPic: (name) => name,
    keepLinkPic: async (bytes) => URL.createObjectURL(new Blob([bytes as BlobPart])),
    studioRead: async () => localStorage.getItem('silo-studio.spaces') ?? '',
    studioWrite: async (text) => { try { localStorage.setItem('silo-studio.spaces', text); } catch { /* full */ } },
    studioVersions: async () => old.map((v) => [v.at, v.text.length]),
    studioVersion: async (at) => old.find((v) => v.at === at)!.text,
    studioKeep: async () => { const text = localStorage.getItem('silo-studio.spaces'); if (text && text !== old[0]?.text) old.unshift({ at: Date.now(), text }); },
    studioThin: async (most) => { old.length = Math.min(old.length, most); },
    studioSetAside: async () => localStorage.removeItem('silo-studio.spaces'),
    async openWeb(url) { window.open(url, '_blank', 'noopener,noreferrer'); },
    async saveExport(name, ext, bytes) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: { pdf: 'application/pdf', png: 'image/png', html: 'text/html', silo: 'application/x-silo-board' }[ext] }));
      a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      return name;
    },
    async exportItems(ids) {
      for (const id of ids) {
        const a = document.createElement('a');
        a.href = urls.get(id) ?? '';
        a.download = data.items.find((i) => i.id === id)?.name ?? 'image';
        a.click();
      }
      return ids.length;
    },
    url: (id, size) => (size !== 'file' && posters.get(id)) || (urls.get(id) ?? ''),
    onProgress: (cb) => { progress = cb; },
    onChanged: () => {},
    onSettings: () => {},
    showLibrary: async () => {},
    setTheme: () => {},
    setIcon: () => {},
    fullscreen: async (on) => { const was = !!document.fullscreenElement; try { if (on && !was) await document.documentElement.requestFullscreen(); if (!on && was) await document.exitFullscreen(); } catch { /* the browser said no */ } return was; },
    onFullscreen: (cb) => document.addEventListener('fullscreenchange', () => cb(!!document.fullscreenElement)),
    screenshotReady: async () => { if (inApp) await invoke('take_screenshot'); },
    async finishSelfTest(r) {
      if (inApp) return invoke('finish_self_test', { result: r });
      (window as unknown as { selfTest: SelfTest }).selfTest = r; console.log(JSON.stringify(r)); },
  };
}

export const backend: Backend = native ? desktop : browser();
