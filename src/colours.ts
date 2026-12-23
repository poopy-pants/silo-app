/** Colour tags: every picture gets one for its main colour, worked out from its palette, never stored.
 *  The second most used colour is tagged too, for looser filtering. */
import { toLch } from './look';
import type { Item } from './types';

/** How colour tags are written among the tags being looked for, so they never mix up with a tag of the same word. */
export const COLOUR = 'colour:';

/** In the order of the rainbow, then the quiet ones; with the dot each shows. */
export const SWATCH: Record<string, string> = {
  red: '#e5484d', orange: '#f76b15', yellow: '#ffc53d', green: '#46a758', teal: '#12a594', blue: '#3e63dd',
  purple: '#8e4ec6', pink: '#d6409f', brown: '#8d5a3b', beige: '#e4d3b5', black: '#111111', grey: '#8b8d98', white: '#f5f5f5',
};

/** The word for a colour. */
export function colourName(hex: string): string {
  const n = parseInt(hex.slice(1, 7), 16);
  if (Number.isNaN(n)) return 'grey';
  const r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d) h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60;
  if (l < 0.13) return 'black';
  if (s < 0.14 || d < 0.08) return l > 0.85 ? 'white' : l < 0.2 ? 'black' : 'grey';
  if (l > 0.93) return 'white';
  if (h >= 15 && h < 50 && l < 0.42) return 'brown';
  if (h >= 20 && h < 60 && l > 0.78 && s < 0.8) return 'beige';
  if (h < 12 || h >= 345) return l > 0.75 ? 'pink' : 'red';
  if (h < 40) return 'orange';
  if (h < 66) return 'yellow';
  if (h < 160) return 'green';
  if (h < 192) return 'teal';
  if (h < 255) return 'blue';
  if (h < 290) return 'purple';
  return 'pink';
}

const known = new WeakMap<string[], string[]>();
/** A picture's colour tags: its main colour, and the next most used one. */
export function colourTags(i: Item): string[] {
  const had = known.get(i.colors);
  if (had) return had;
  const names = i.colors.map(colourName), out = names.slice(0, 1);
  const next = names.find((n) => n !== names[0]); // the second most used, if it's another colour
  if (next) out.push(next);
  known.set(i.colors, out);
  return out;
}

/** How many pictures have each colour tag, in rainbow order. */
export function colourCounts(items: Record<string, Item>): [string, number][] {
  const out = new Map<string, number>();
  for (const i of Object.values(items)) if (!i.trashed) for (const c of colourTags(i)) out.set(c, (out.get(c) ?? 0) + 1);
  return Object.keys(SWATCH).filter((c) => out.has(c)).map((c) => [c, out.get(c)!]);
}

/** The main colours of a picture, when the library hasn't worked them out. */
async function pixels(src: string, n: number) {
  const img = new window.Image();
  img.crossOrigin = 'anonymous';
  img.src = src;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = n; c.height = Math.min(n * 3, Math.max(1, Math.round((n * img.naturalHeight) / Math.max(1, img.naturalWidth))));
  const g = c.getContext('2d')!;
  g.drawImage(img, 0, 0, c.width, c.height);
  return g.getImageData(0, 0, c.width, c.height).data;
}
export async function paletteOf(src: string): Promise<string[]> {
  const d = await pixels(src, 48), count = new Map<number, [number, number, number, number]>();
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128) continue;
    const key = ((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4), v = count.get(key) ?? [0, 0, 0, 0];
    v[0] += d[i]; v[1] += d[i + 1]; v[2] += d[i + 2]; v[3]++;
    count.set(key, v);
  }
  const all = [...count.values()].sort((a, b) => b[3] - a[3]).map(([r, gg, b, k]) => [r / k, gg / k, b / k]);
  const out: number[][] = [];
  for (const col of all) {
    if (out.every((o) => Math.hypot(o[0] - col[0], o[1] - col[1], o[2] - col[2]) > 48)) out.push(col);
    if (out.length === 6) break;
  }
  return out.map((o) => '#' + o.map((x) => Math.round(x).toString(16).padStart(2, '0')).join(''));
}

/** The colour that stands out in a picture, even when there's only a little of it; nothing when it's all greys. */
export async function standout(src: string): Promise<string | undefined> {
  const d = await pixels(src, 96), hues = Array.from({ length: 24 }, () => ({ n: 0, w: 0, r: 0, g: 0, b: 0, c: 0 }));
  let seen = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128) continue;
    seen++;
    const [l, c, h] = toLch(hexOf(d[i], d[i + 1], d[i + 2]));
    if (c < 0.05 || l < 0.3 || l > 0.92) continue;
    const bin = hues[Math.floor(((h / (2 * Math.PI) + 1) % 1) * 24) % 24], w = c * c; // the purest of a hue counts most, not its edges
    bin.n++; bin.w += w; bin.r += d[i] * w; bin.g += d[i + 1] * w; bin.b += d[i + 2] * w; bin.c += c * w;
  }
  const best = hues.filter((x) => x.n > seen * 0.0015).map((x) => ({ x, s: Math.min(x.c / x.w, 0.18) + Math.min(x.n / seen, 0.3) * 0.25 })).sort((a, b) => b.s - a.s)[0]?.x;
  return best && hexOf(best.r / best.w, best.g / best.w, best.b / best.w);
}
/** Whether two colours look all but the same. */
export const alike = (a: string, b: string) => [1, 3, 5].every((i) => Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)) < 20);
const hexOf = (...rgb: number[]) => '#' + rgb.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('');

/** Which of a picture's colours would make the best colour for the app: lively, not nearly black or white, and plenty of it. */
export function liveliest(colors: string[]): string | undefined {
  const score = (hex: string, n: number) => { const [l, c] = toLch(hex); return Math.min(c, 0.17) * (l > 0.35 && l < 0.88 ? 1 : l < 0.94 ? 0.45 : 0.1) * (1 - n * 0.07); };
  return colors.map((hex, n) => ({ hex, s: score(hex, n) })).sort((a, b) => b.s - a.s)[0]?.hex;
}
