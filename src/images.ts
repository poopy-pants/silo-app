/**
 * Pictures for the canvases, in four sizes so a thousand of them stay light on memory:
 * micro (192px), thumb (512px), large (1280px) and full (the original). The smallest, of which hundreds are
 * drawn at once, already have rounded corners: rounding each as it is drawn would be slow.
 *
 * What's on screen is never thrown out to make room. When it could be, each picture that came in pushed out
 * another one in view, which then loaded again, and so on for ever: they flickered with nothing being touched.
 */
import { backend } from './backend';
import type { Item } from './types';
import { RULES } from './rules';

export type Tier = 'micro' | 'thumb' | 'large' | 'full';
type Source = HTMLImageElement | ImageBitmap;

/** How many are kept, and how many at the most when that many are on screen: past that, the rest show a size smaller. */
const LIMIT: Record<Tier, number> = { micro: 4000, thumb: 400, large: 100, full: 24 };
const MOST: Record<Tier, number> = { micro: Infinity, thumb: 800, large: 200, full: 36 };
const LOWER: Record<Tier, Tier> = { full: 'large', large: 'thumb', thumb: 'micro', micro: 'micro' };
const MICRO = 192, THUMB = 512, LARGE = 1280;
const cache: Record<Tier, Map<string, Source>> = { micro: new Map(), thumb: new Map(), large: new Map(), full: new Map() };
/** The drawing each was last asked for in, and how many of each size this one has asked for. */
let turn = 1;
const used: Record<Tier, Map<string, number>> = { micro: new Map(), thumb: new Map(), large: new Map(), full: new Map() };
let asked: Record<Tier, number> = { micro: 0, thumb: 0, large: 0, full: 0 };
/** A canvas starts drawing itself. What it asks for from here on is what's on screen. */
export function newDrawing() {
  turn++;
  asked = { micro: 0, thumb: 0, large: 0, full: 0 };
}
const pending = new Set<string>();
const failed = new Set<string>();
const queue: { id: string; tier: Tier }[] = [];
const listeners = new Set<(id: string) => void>();
let busy = 0;

export const onImage = (cb: (id: string) => void) => {
  listeners.add(cb);
  return () => void listeners.delete(cb);
};
export const imagesSettled = () => busy === 0 && queue.length === 0;

function keep(tier: Tier, id: string, img: Source) {
  const m = cache[tier];
  m.delete(id);
  m.set(id, img);
  if (m.size <= LIMIT[tier]) return;
  for (const [other, old] of m) {
    if (other === id || (used[tier].get(other) ?? 0) >= turn - 1) continue; // on screen
    m.delete(other);
    used[tier].delete(other);
    if (old instanceof ImageBitmap) old.close();
    if (m.size <= LIMIT[tier]) break;
  }
}

async function load({ id, tier }: { id: string; tier: Tier }) {
  const img = new Image();
  img.crossOrigin = 'anonymous'; // keeps the canvas readable
  const from = tier === 'full' || tier === 'large' ? 'full' : 'thumb', src = backend.url(id, from);
  img.src = src;
  await img.decode();
  if (src !== backend.url(id, from)) return; // cropped meanwhile
  if (tier === 'full') return keep(tier, id, img);
  const w = img.naturalWidth || THUMB, h = img.naturalHeight || THUMB;
  const s = Math.min(1, (tier === 'micro' ? MICRO : tier === 'large' ? LARGE : THUMB) / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * s));
  c.height = Math.max(1, Math.round(h * s));
  const g = c.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  if (tier === 'micro') {
    g.beginPath();
    g.roundRect(0, 0, c.width, c.height, Math.min(c.width, c.height) * RULES.cornerMicro);
    g.clip();
  }
  g.drawImage(img, 0, 0, c.width, c.height);
  const bitmap = await createImageBitmap(c);
  c.width = c.height = 0; // hands the memory straight back
  keep(tier, id, bitmap);
}

/** A library was opened: pictures that couldn't be found in the last one get another chance. */
export const tryAgain = () => failed.clear();

/** How round corners are has changed: the smallest copies are made again. */
export function forgetSmall() {
  for (const old of cache.micro.values()) if (old instanceof ImageBitmap) old.close();
  cache.micro.clear();
}

/** The picture changed: its copies are loaded afresh. */
export function forget(id: string) {
  for (const tier of Object.keys(cache) as Tier[]) {
    const old = cache[tier].get(id);
    if (old instanceof ImageBitmap) old.close();
    cache[tier].delete(id);
    failed.delete(`${tier}:${id}`);
  }
}

function pump() {
  while (busy < 10 && queue.length) {
    const job = queue.pop()!; // what was asked for last is what's on screen now
    busy++;
    load(job)
      .catch(() => failed.add(`${job.tier}:${job.id}`))
      .finally(() => {
        busy--;
        pending.delete(`${job.tier}:${job.id}`);
        listeners.forEach((l) => l(job.id));
        pump();
      });
  }
}

/** The best copy available right now; asks for the wanted one in the background. */
export function getImage(id: string, tier: Tier): Source | null {
  if (used[tier].get(id) !== turn) {
    if (asked[tier] >= MOST[tier]) return getImage(id, LOWER[tier]);
    asked[tier]++;
    used[tier].set(id, turn);
  }
  const hit = cache[tier].get(id);
  if (hit) {
    if (tier !== 'micro') { cache[tier].delete(id); cache[tier].set(id, hit); } // most recently used last
    return hit;
  }
  const key = `${tier}:${id}`;
  if (!pending.has(key) && !failed.has(key)) {
    pending.add(key);
    queue.push({ id, tier });
    pump();
  }
  return cache.large.get(id) ?? cache.full.get(id) ?? cache.thumb.get(id) ?? cache.micro.get(id) ?? null;
}

export function tierFor(item: Item, shownWidth: number, zoom: number): Tier {
  const px = shownWidth * zoom * (window.devicePixelRatio || 1);
  if (px <= MICRO * 1.35) return 'micro';
  if (Math.max(item.w, item.h) <= THUMB || (zoom <= RULES.originalAbove && px <= 1100)) return 'thumb';
  // the longest side as it shows: the original only once the large copy would look soft
  return px * Math.max(1, item.h / item.w) > LARGE * 1.15 && Math.max(item.w, item.h) > LARGE ? 'full' : 'large';
}
