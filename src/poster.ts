/** PDFs and videos: which ones they are, and how to get a picture out of them. */
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist';
import worker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

type Kind = { ext: string };
const FILMS = ['mp4', 'm4v', 'mov', 'webm'];
export const isPdf = (i: Kind | undefined) => i?.ext === 'pdf';
export const isVideo = (i: Kind | undefined) => !!i && FILMS.includes(i.ext);
export const isGif = (i: Kind | undefined) => i?.ext === 'gif';
/** The YouTube video it's a picture of; empty for none. */
export const tubeOf = (i: { embed?: string } | undefined) => (i?.embed?.startsWith('youtube:') ? i.embed.slice(8) : '');
/** Shows a picture of itself rather than itself. */
export const hasPoster = (i: Kind | undefined) => isPdf(i) || isVideo(i);
/** Does something when the mouse is over it. */
export const lively = (i: Kind | undefined) => hasPoster(i) || isGif(i);
/** Any file this app takes. */
export const takes = (f: { name: string; type: string }) =>
  /\.(png|jpe?g|webp|gif|svg|bmp|avif|heic|pdf|mp4|m4v|mov|webm)$/i.test(f.name) || f.type.startsWith('image/') || f.type.startsWith('video/') || f.type === 'application/pdf';

export interface Poster { blob: Blob; w: number; h: number; page: number; pages: number; duration: number }

/** The longest side of the picture a page is shown as, in px. */
const PAGE = 1800, FRAME = 1920;

export const clock = (s: number) => {
  const t = Math.max(0, Math.round(s)), m = Math.floor(t / 60), two = (n: number) => String(n).padStart(2, '0');
  return m >= 60 ? `${Math.floor(m / 60)}:${two(m % 60)}:${two(t % 60)}` : `${m}:${two(t % 60)}`;
};

// ---------------------------------------------------------------- PDFs

type Reader = typeof import('pdfjs-dist');
let reader: Promise<Reader> | null = null;
/** Only fetched once there's a PDF to read. */
const pdfjs = () => (reader ??= (import('pdfjs-dist/legacy/build/pdf.mjs') as Promise<Reader>).then((m) => {
  m.GlobalWorkerOptions.workerSrc = new URL(worker, document.baseURI).href;
  return m;
}));

const open = new Map<string, { task: Promise<PDFDocumentLoadingTask>; doc: Promise<PDFDocumentProxy> }>();
/** The PDF at this address. The last few stay open, so turning pages is quick. */
export function pdfAt(url: string): Promise<PDFDocumentProxy> {
  const had = open.get(url);
  if (had) { open.delete(url); open.set(url, had); return had.doc; }
  const task = (async () => {
    const [m, data] = await Promise.all([pdfjs(), fetch(url).then(async (r) => { if (!r.ok) throw new Error('That PDF can’t be found.'); return r.arrayBuffer(); })]);
    const at = new URL('pdfjs/', document.baseURI).href;
    return m.getDocument({ data: new Uint8Array(data), cMapUrl: `${at}cmaps/`, standardFontDataUrl: `${at}standard_fonts/`, wasmUrl: `${at}wasm/`, iccUrl: `${at}iccs/`, isEvalSupported: false } as Parameters<Reader['getDocument']>[0]);
  })();
  const doc = task.then((t) => t.promise);
  doc.catch(() => open.delete(url));
  open.set(url, { task, doc });
  if (open.size > 4) {
    const [oldest, gone] = open.entries().next().value!;
    open.delete(oldest);
    void gone.task.then((t) => t.destroy()).catch(() => {});
  }
  return doc;
}

/** How big a page is shown. */
export async function pageSize(url: string, n: number) {
  const v = (await (await pdfAt(url)).getPage(n)).getViewport({ scale: 1 });
  const k = PAGE / Math.max(v.width, v.height);
  return { w: Math.round(v.width * k), h: Math.round(v.height * k) };
}

/** A page as a picture, its longest side this many px. */
export async function drawPage(url: string, n: number, side: number): Promise<HTMLCanvasElement> {
  const page = await (await pdfAt(url)).getPage(n);
  const v = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: side / Math.max(v.width, v.height) });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  await page.render({ canvas, viewport }).promise;
  return canvas;
}

// ---------------------------------------------------------------- pictures of them

const toBlob = (c: HTMLCanvasElement) => new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('No picture'))), 'image/jpeg', 0.92));

function until(el: HTMLElement, event: string, ms: number) {
  return new Promise<boolean>((res, rej) => {
    const t = setTimeout(() => res(false), ms);
    el.addEventListener(event, () => { clearTimeout(t); res(true); }, { once: true });
    el.addEventListener('error', () => { clearTimeout(t); rej(new Error('That video can’t be played.')); }, { once: true });
  });
}

async function frameOf(url: string): Promise<Poster> {
  const v = document.createElement('video');
  v.crossOrigin = 'anonymous';
  v.muted = true;
  v.playsInline = true;
  v.preload = 'auto';
  v.src = url;
  // kept in the page, out of sight: some only decode what's there
  v.style.cssText = 'position:fixed;left:-10px;top:-10px;width:2px;height:2px;opacity:0;pointer-events:none';
  document.body.append(v);
  try {
    if (v.readyState < 2 && !(await until(v, 'loadeddata', 15_000)) && v.readyState < 2) throw new Error('That video can’t be played.');
    const duration = Number.isFinite(v.duration) ? v.duration : 0;
    const there = until(v, 'seeked', 5000);
    v.currentTime = Math.min(1, duration * 0.1); // the very first moment is often black
    await there;
    await new Promise((r) => { (v as HTMLVideoElement & { requestVideoFrameCallback?: (f: () => void) => void }).requestVideoFrameCallback?.(() => r(0)); setTimeout(r, 200); });
    const w = v.videoWidth, h = v.videoHeight;
    if (!w || !h) throw new Error('That video can’t be played.');
    const k = Math.min(1, FRAME / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k));
    c.height = Math.max(1, Math.round(h * k));
    c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height);
    return { blob: await toBlob(c), w: c.width, h: c.height, page: 1, pages: 1, duration };
  } finally {
    v.removeAttribute('src');
    v.load();
    v.remove();
  }
}

/** The picture that stands for a PDF (one page of it) or a video. */
export async function posterOf(kind: Kind, url: string, page = 1): Promise<Poster> {
  if (!isPdf(kind)) return frameOf(url);
  const pages = (await pdfAt(url)).numPages, n = Math.max(1, Math.min(pages, page));
  const c = await drawPage(url, n, PAGE);
  return { blob: await toBlob(c), w: c.width, h: c.height, page: n, pages, duration: 0 };
}
