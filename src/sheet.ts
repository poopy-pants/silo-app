/** Pictures together on a page: lined up with their names, or filling it from edge to edge. */
import { backend } from './backend';
import type { Item, Rect } from './types';

export type SheetLayout = 'grid' | 'fill';
export type SheetPage = 'A4' | 'A4L' | 'square' | 'wide';
export interface Sheet {
  layout: SheetLayout; page: SheetPage; as: 'pdf' | 'png'; dark: boolean; gap: number;
  /** for the grid: how many side by side (0: as suits them), the names under them, and words at the top */
  per: number; names: boolean; title: string;
}
export const PAGES: Record<SheetPage, { w: number; h: number; label: string }> = {
  A4: { w: 595.28, h: 841.89, label: 'A4 upright' }, A4L: { w: 841.89, h: 595.28, label: 'A4 sideways' }, square: { w: 800, h: 800, label: 'Square' }, wide: { w: 960, h: 540, label: 'Widescreen' },
};
interface Spot extends Rect { id: string; name?: string }
export interface Laid { w: number; h: number; pages: { spots: Spot[]; head: boolean }[]; per: number }

const MOST_CUT = 0.75;
const MARGIN = 36, NAME = 15, HEAD = 38;
const ratio = (i: Item) => Math.min(8, Math.max(0.125, (i.w || 1) / (i.h || 1)));

export function lay(items: Item[], o: Sheet): Laid {
  const { w, h } = PAGES[o.page];
  return o.layout === 'fill' ? fill(items, w, h, o.gap) : grid(items, w, h, o);
}

function grid(items: Item[], w: number, h: number, o: Sheet): Laid {
  // cells in the shape most of them have
  const shapes = items.map(ratio).sort((a, b) => a - b), shape = Math.min(1.6, Math.max(0.66, shapes[shapes.length >> 1] ?? 1));
  const head = o.title.trim() ? HEAD : 0, under = o.names ? NAME : 0, inner = { w: w - MARGIN * 2, h: h - MARGIN * 2 };
  const sized = (per: number) => {
    const cw = (inner.w - o.gap * (per - 1)) / per, ch = Math.min(cw / shape, inner.h - head - under), step = ch + under + o.gap;
    const rows = (room: number) => Math.max(1, Math.floor((room + o.gap + 0.01) / step));
    return { cw, ch, step, first: rows(inner.h - head) * per, rest: rows(inner.h) * per };
  };
  let per = o.per;
  if (!per) { // the biggest that all go on one page, or a good size over several
    per = [1, 2, 3, 4, 5, 6, 7, 8].find((n) => (n > 1 || items.length === 1) && sized(n).first >= items.length) ?? (w > h ? 7 : 5);
  }
  const c = sized(per), pages: Laid['pages'] = [];
  const put = (list: Item[], top: number) => list.map((i, n): Spot => ({ id: i.id, x: MARGIN + (n % per) * (c.cw + o.gap), y: top + Math.floor(n / per) * c.step, w: c.cw, h: c.ch, ...(o.names ? { name: i.name.replace(/\.\w{2,5}$/, '') } : {}) }));
  // a picture has no pages: it's as long as it needs to be
  if (o.as === 'png' && items.length > c.first) {
    const rows = Math.ceil(items.length / per);
    return { w, h: MARGIN * 2 + head + rows * c.step - o.gap, pages: [{ spots: put(items, MARGIN + head), head: !!head }], per };
  }
  for (let at = 0; at < items.length;) {
    const first = !pages.length, n = first ? c.first : c.rest;
    pages.push({ spots: put(items.slice(at, at + n), MARGIN + (first ? head : 0)), head: first && !!head });
    at += n;
  }
  return { w, h, pages, per };
}

/** Rows (or columns) of whole pictures that come closest to the page's shape; the little that's left is cut off their edges. */
function fill(items: Item[], w: number, h: number, gap: number): Laid {
  const one = (along: number, across: number, shape: (i: Item) => number) => {
    const total = items.reduce((n, i) => n + shape(i), 0);
    let best: { off: number; rows: Item[][]; highs: number[]; k: number } | null = null;
    for (let r = 1; r <= items.length; r++) {
      const rows: Item[][] = [[]];
      let sum = 0;
      items.forEach((i, n) => {
        const left = items.length - n, due = (total * rows.length) / r, last = rows[rows.length - 1];
        // on to the next row when this picture's middle is past its share, or each that's left needs a row of its own
        if (last.length && rows.length < r && (sum + shape(i) / 2 > due || left <= r - rows.length)) rows.push([i]); else last.push(i);
        sum += shape(i);
      });
      if (rows.length !== r) continue;
      const highs = rows.map((row) => Math.max(1, along - gap * (row.length - 1)) / row.reduce((n, i) => n + shape(i), 0));
      const k = (across - gap * (r - 1)) / highs.reduce((a, b) => a + b, 0);
      if (k <= 0) continue;
      // near the page's shape, and rows of much the same height
      const off = Math.abs(Math.log(k)) + 0.12 * Math.log(Math.max(...highs) / Math.min(...highs));
      if (!best || off < best.off) best = { off, rows, highs, k };
    }
    return best!;
  };
  // a little room round the outside, the same as between them
  const W = w - gap * 2, H = h - gap * 2, rows = one(W, H, ratio), cols = one(H, W, (i) => 1 / ratio(i)), across = rows.off <= cols.off, b = across ? rows : cols;
  // never more than a quarter off a picture: with a few that don't suit the page, some of it stays empty instead
  const k = Math.min(1 / MOST_CUT, Math.max(MOST_CUT, b.k)), small = Math.min(1, b.k / MOST_CUT);
  const spots: Spot[] = [], deep = b.highs.reduce((a, x) => a + x * k * small, 0) + gap * (b.rows.length - 1);
  let y = gap + Math.max(0, ((across ? H : W) - deep) / 2);
  b.rows.forEach((row, n) => {
    const high = b.highs[n] * k * small;
    let x = gap + ((across ? W : H) - gap * (row.length - 1)) * (1 - small) / 2;
    for (const i of row) {
      const long = b.highs[n] * small * (across ? ratio(i) : 1 / ratio(i));
      spots.push(across ? { id: i.id, x, y, w: long, h: high } : { id: i.id, x: y, y: x, w: high, h: long });
      x += long + gap;
    }
    y += high + gap;
  });
  return { w, h, pages: [{ spots, head: false }], per: 0 };
}

export const picture = (id: string, size: 'thumb' | 'full') => new Promise<HTMLImageElement | null>((done) => {
  const img = new window.Image();
  img.crossOrigin = 'anonymous'; img.onload = () => done(img); img.onerror = () => done(null); img.src = backend.url(id, size);
});

/** One page drawn at `k` dots for each point. `get`: the picture, when it can be had. */
export async function drawPage(laid: Laid, n: number, o: Sheet, k: number, get: (id: string) => Promise<HTMLImageElement | null> | HTMLImageElement | null, count: number, tell: (n: number) => void = () => {}) {
  const c = document.createElement('canvas'), page = laid.pages[n];
  c.width = Math.round(laid.w * k); c.height = Math.round(laid.h * k);
  const g = c.getContext('2d')!, font = getComputedStyle(document.body).fontFamily, ink = o.dark ? '#f2f3f5' : '#1d1d1f', soft = o.dark ? '#9aa0a8' : '#77736c';
  g.scale(k, k); g.imageSmoothingQuality = 'high';
  g.fillStyle = o.dark ? '#111214' : '#ffffff'; g.fillRect(0, 0, laid.w, laid.h);
  const short = (t: string, most: number) => { if (g.measureText(t).width <= most) return t; while (t.length > 1 && g.measureText(`${t}…`).width > most) t = t.slice(0, -1); return `${t.trimEnd()}…`; };
  if (page.head) {
    g.textBaseline = 'alphabetic';
    g.font = `400 9px ${font}`; g.fillStyle = soft; g.textAlign = 'right';
    const many = `${count} ${count === 1 ? 'picture' : 'pictures'}`; g.fillText(many, laid.w - MARGIN, MARGIN + 13);
    const room = laid.w - MARGIN * 2 - g.measureText(many).width - 16;
    g.font = `600 16px ${font}`; g.fillStyle = ink; g.textAlign = 'left'; g.fillText(short(o.title.trim(), room), MARGIN, MARGIN + 13);
  }
  for (const [at, s] of page.spots.entries()) {
    const img = await get(s.id);
    if (img && img.naturalWidth) {
      const r = img.naturalWidth / img.naturalHeight, wide = s.w / s.h;
      if (o.layout === 'fill') { // covers its place
        const sw = r > wide ? img.naturalHeight * wide : img.naturalWidth, sh = r > wide ? img.naturalHeight : img.naturalWidth / wide;
        g.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, s.x, s.y, s.w, s.h);
      } else { // all of it, standing on its name
        const w = r > wide ? s.w : s.h * r, h = r > wide ? s.w / r : s.h;
        g.drawImage(img, s.x + (s.w - w) / 2, s.y + (o.names ? s.h - h : (s.h - h) / 2), w, h);
      }
    } else { g.fillStyle = o.dark ? '#222428' : '#efeeec'; g.fillRect(s.x, s.y, s.w, s.h); }
    if (s.name) { g.font = `400 7.5px ${font}`; g.fillStyle = soft; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillText(short(s.name, s.w), s.x + s.w / 2, s.y + s.h + 10.5); }
    tell(at + 1);
  }
  return c;
}
