/** Colour tags: every picture gets one for its main colour, worked out from its palette, never stored.
 *  Mostly white, grey, black or beige with a bright colour next? It gets that one too. */
import type { Item } from './types';

/** How colour tags are written among the tags being looked for, so they never mix up with a tag of the same word. */
export const COLOUR = 'colour:';

/** In the order of the rainbow, then the quiet ones; with the dot each shows. */
export const SWATCH: Record<string, string> = {
  red: '#e5484d', orange: '#f76b15', yellow: '#ffc53d', green: '#46a758', teal: '#12a594', blue: '#3e63dd',
  purple: '#8e4ec6', pink: '#d6409f', brown: '#8d5a3b', beige: '#e4d3b5', black: '#111111', grey: '#8b8d98', white: '#f5f5f5',
};
const QUIET = new Set(['black', 'grey', 'white', 'beige']);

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
/** A picture's colour tags: its main colour, and the next one when the main one is a quiet colour. */
export function colourTags(i: Item): string[] {
  const had = known.get(i.colors);
  if (had) return had;
  const names = i.colors.map(colourName), out = names.slice(0, 1);
  if (names[1] && QUIET.has(names[0]) && !QUIET.has(names[1]) && names[1] !== names[0]) out.push(names[1]);
  known.set(i.colors, out);
  return out;
}

/** How many pictures have each colour tag, in rainbow order. */
export function colourCounts(items: Record<string, Item>): [string, number][] {
  const out = new Map<string, number>();
  for (const i of Object.values(items)) if (!i.trashed) for (const c of colourTags(i)) out.set(c, (out.get(c) ?? 0) + 1);
  return Object.keys(SWATCH).filter((c) => out.has(c)).map((c) => [c, out.get(c)!]);
}
