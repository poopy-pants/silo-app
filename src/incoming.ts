/** Pictures dropped on the window or pasted: from the computer, or out of Chrome, Firefox or Safari. */
import { backend, native } from './backend';
import { takes } from './poster';
import { importFiles, importWeb, patchItems } from './store';

type Spot = { x: number; y: number } | undefined;
interface Load { entries: FileSystemEntry[]; files: File[]; html: string; uri: string; text: string; dropped: boolean }

const unique = <T,>(l: T[]) => [...new Set(l)];

/** Everything has to be read out before the first await: after that the browser takes it away. */
export function unload(dt: DataTransfer, dropped: boolean): Load {
  return {
    entries: dropped ? [...dt.items].map((i) => i.webkitGetAsEntry?.()).filter((x): x is FileSystemEntry => !!x) : [],
    files: [...dt.files], html: dt.getData('text/html'), uri: dt.getData('text/uri-list'), text: dt.getData('text/plain'), dropped,
  };
}

/** A web address as it should be, or nothing. */
function web(s: string | null | undefined, base?: string): string | null {
  if (!s) return null;
  let t = s.trim();
  // people leave the start off
  if (!base && /^[\w-]+(\.[\w-]+)+\/\S+\.(png|jpe?g|webp|gif|svg|bmp|avif|pdf|mp4|mov|webm)(\?\S*)?$/i.test(t)) t = `https://${t}`;
  try {
    const u = new URL(t, base);
    return /^https?:$/.test(u.protocol) ? u.href : null;
  } catch { return null; }
}
const biggest = (srcset: string | null) =>
  [...(srcset ?? '').matchAll(/(\S+)\s+([\d.]+)[wx]/g)].sort((a, b) => +b[2] - +a[2])[0]?.[1];

/** The pictures meant: for each one, the addresses it could be at, best first. Some are written out in full instead. */
export function addresses({ html, uri, text }: { html: string; uri: string; text: string }) {
  const links = uri.split(/[\r\n]+/).filter((l) => l && !l.startsWith('#')).map((l) => web(l)).filter((l) => l !== null);
  const groups: string[][] = [], data: string[] = [];
  const doc = new DOMParser().parseFromString(html, 'text/html');
  for (const img of [...doc.querySelectorAll('img')].slice(0, 50)) {
    const src = img.getAttribute('src');
    const around = unique([...links, web(img.closest('a')?.getAttribute('href'), links[0])].filter((l) => l !== null));
    const search = around.filter((l) => /\/imgres\?/.test(l)); // a search result knows where the real picture is
    const own = [biggest(img.getAttribute('srcset')), img.getAttribute('data-src'), src].map((s) => web(s, links[0])).filter((s) => s !== null);
    if (src?.startsWith('data:image/') && !own.length && !search.length) { data.push(src); continue; }
    const all = unique([...search, ...own, ...around]);
    if (all.length) groups.push(all);
  }
  if (!groups.length && !data.length) {
    const words = links.length ? links : text.split(/\s+/).filter(Boolean).slice(0, 51);
    const all = words.map((w) => web(w));
    if (all.length <= 50 && all.every((w) => w !== null)) groups.push(...unique(all).map((w) => [w!]));
  }
  return { groups, data };
}

async function unpack(entries: FileSystemEntry[]) {
  const found: File[] = [];
  const walk = async (en: FileSystemEntry): Promise<void> => {
    if (en.name.startsWith('.')) return;
    if (en.isFile) { found.push(await new Promise<File>((res, rej) => (en as FileSystemFileEntry).file(res, rej))); return; }
    const reader = (en as FileSystemDirectoryEntry).createReader();
    for (;;) {
      const kids = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej));
      if (!kids.length) return;
      for (const k of kids) await walk(k);
    }
  };
  try { for (const en of entries) await walk(en); } catch { /* the plain list will do */ }
  return found;
}

/** Brings it in. False when there was nothing in it to bring. */
export async function bringIn(load: Load, at: Spot): Promise<boolean> {
  const inside = await unpack(load.entries);
  const files = unique([...(inside.length ? inside : load.files)]).filter(takes).map((f) => ({ name: f.name || 'Pasted image.png', data: f as Blob }));
  let { groups, data } = addresses(load), page = '';
  if (native && load.dropped) {
    const d = await backend.dragged().catch(() => null);
    page = d?.page ?? '';
    if (d && !groups.length && !data.length && !files.length) ({ groups, data } = addresses({ html: d.html, uri: d.url, text: d.text }));
  }
  // a browser hands over the picture itself when it can; a moving one only moves in the original
  const moving = groups.length === 1 && groups[0].some((u) => /\.gif([?#]|$)/i.test(u));
  if (files.length && !moving) {
    const got = await importFiles(files, at, groups.length > 0);
    const source = page || groups[0]?.[0];
    if (got.length && groups.length && source) patchItems(got.map((i) => i.id), { sourceUrl: source });
    if (got.length) return true;
  }
  if (data.length) {
    const made = data.map((d) => d.match(/^data:(image\/[\w+.-]+)(?:;[^,;]+)*;base64,(.+)$/s)).filter((m) => m !== null)
      .map((m) => ({ name: 'Web image', data: new Blob([Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0))], { type: m[1] }) }));
    if (made.length && (await importFiles(made, at)).length) return true;
  }
  if (groups.length && (await importWeb(groups, page, at, files.length > 0))) return true;
  if (files.length && moving) await importFiles(files, at);
  return files.length + groups.length + data.length > 0;
}
