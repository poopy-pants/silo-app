/**
 * Lays out the endless wall so that the same picture, or one that looks much like it, stays well away
 * from itself. Every row is the whole library, started 8/21 of the way further along than the row
 * above, which is the spacing that keeps repeats furthest apart. Within a row, neighbours trade
 * places a little, so no run of pictures is ever seen twice and look-alikes don't end up touching.
 */
import type { Item } from './types';

export interface WallTile { i: Item; x: number; w: number }
/** `rows` repeat downwards, and each row repeats sideways every `period`. `closest`: how near a picture gets to itself. */
export interface WallPlan { rows: WallTile[][]; period: number; closest: number }

const ROWS = 21; // rows before the pattern comes round again: several screens' worth
const STEP = 8 / 21;
const NEAR = 5; // rows up and down that count as near
const BIN = 420;

const palette = (i: Item) => i.colors.map((c) => [1, 3, 5].map((n) => parseInt(c.slice(n, n + 2), 16) || 0));
const apart = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** 0: nothing alike, 1: the very same colours. */
function alike(a: number[][], b: number[][]) {
  if (!a.length || !b.length) return 0;
  const one = (p: number[][], q: number[][]) => p.reduce((s, x) => s + Math.min(...q.map((y) => apart(x, y))), 0) / p.length;
  return Math.max(0, 1 - (one(a, b) + one(b, a)) / 2 / 70);
}

export function planWall(items: Item[], H: number, G: number): WallPlan {
  const n = items.length;
  if (!n) return { rows: [], period: 1, closest: 0 };
  const pitch = H + G;
  const width = items.map((i) => Math.min((i.w / i.h) * H, H * 5));
  const lap = width.reduce((s, w) => s + w + G, 0);
  // with few pictures a row is several rounds of them
  const rounds = Math.min(40, Math.max(1, Math.ceil(5000 / lap)));
  const period = lap * rounds;

  // how much two pictures mind being close: 1 for the same one, less for look-alikes
  const colours = items.map(palette);
  const twin = items.map((i) => `${i.w}x${i.h}|${i.colors.join()}`);
  const mind = (a: number, b: number) => {
    if (a === b || twin[a] === twin[b]) return 1;
    const s = n > 400 ? Math.max(0, 1 - apart(colours[a][0] ?? [0, 0, 0], colours[b][0] ?? [0, 0, 0]) / 60) : alike(colours[a], colours[b]);
    return 0.5 * s * s;
  };
  const minds = n <= 400 ? items.map((_, a) => Float32Array.from(items, (_, b) => mind(a, b))) : null;

  // the same pictures in the same order always give the same wall
  let seed = n;
  for (const i of items.slice(0, 40)) for (const ch of i.id) seed = (Math.imul(seed, 31) + ch.charCodeAt(0)) >>> 0;
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  type Spot = { a: number; x: number; w: number };
  const bins = Math.max(1, Math.floor(period / BIN));
  const binOf = (x: number) => Math.min(bins - 1, Math.floor((((x % period) + period) % period) / (period / bins)));
  const reach = Math.min(4, Math.floor((bins - 1) / 2));
  const free = Math.max(1, Math.min(6, Math.floor(n / 6))); // how many pictures ahead it may pick from

  const look = n > 200 ? 1 : NEAR; // in a big library the same picture is far away anyway
  const attempt = (choice: number) => {
    const base = items.map((_, k) => k);
    for (let k = n - 1; k > 0; k--) { const j = Math.floor(rnd() * (k + 1)); [base[k], base[j]] = [base[j], base[k]]; }
    const bin: Spot[][][] = Array.from({ length: ROWS }, () => Array.from({ length: bins }, () => []));
    let cost = 0;
    const rows = bin.map((own, r) => {
      const queue = Array.from({ length: n * rounds }, (_, k) => ({ a: base[k % n], skipped: 0 }));
      const spots: Spot[] = [];
      let x = ((r * STEP) % 1) * lap;
      for (let at = 0; at < queue.length; at++) {
        // what's already placed around here, and how many rows of other pictures are between
        const b0 = binOf(x + H * 0.7), around: (Spot & { up: number })[] = [];
        for (let d = -look; d <= look; d++) {
          const row = bin[(r + d + ROWS) % ROWS], up = Math.max(0, Math.abs(d) - 1);
          for (let b = -reach; b <= reach; b++) for (const s of row[(b0 + b + bins) % bins]) around.push({ ...s, up });
        }
        let pick = at, least = Infinity;
        for (let k = at; k < Math.min(queue.length, at + choice); k++) {
          const a = queue[k].a;
          let c = 0;
          for (const s of around) {
            const m = minds ? minds[a][s.a] : mind(a, s.a);
            if (m < 0.02) continue;
            let dx = Math.abs(s.x - x - width[a] / 2) % period;
            dx = Math.min(dx, period - dx);
            const gap = Math.max(0, dx - (s.w + width[a]) / 2) / pitch; // clear space between them sideways, in rows
            c += m / (Math.hypot(gap, s.up) + 0.35) ** 3;
          }
          if (c < least) { least = c; pick = k; }
          if (queue[k].skipped >= 4) break; // it has waited long enough
        }
        const [it] = queue.splice(pick, 1);
        for (let k = at; k < pick; k++) queue[k].skipped++;
        queue.splice(at, 0, it);
        const s: Spot = { a: it.a, x: x + width[it.a] / 2, w: width[it.a] };
        spots.push(s);
        own[binOf(s.x)].push(s);
        cost += least * least; // one bad neighbour is worse than a few so-so ones
        x += s.w + G;
      }
      return spots.map((s) => ({ i: items[s.a], x: s.x - s.w / 2, w: s.w }));
    });
    return { rows, cost };
  };
  /** How near the same picture ever comes to itself, edge to edge. */
  const near = (rows: WallTile[][]) => {
    let closest = Infinity;
    const where = new Map<string, { r: number; t: WallTile }[]>();
    rows.forEach((row, r) => row.forEach((t) => { const l = where.get(t.i.id); if (l) l.push({ r, t }); else where.set(t.i.id, [{ r, t }]); }));
    for (const l of n > 400 ? [] : where.values()) {
      for (let a = 0; a < l.length; a++) {
        for (let b = a + 1; b < l.length; b++) {
          let dr = Math.abs(l[a].r - l[b].r);
          dr = Math.min(dr, ROWS - dr);
          if (dr > NEAR) continue;
          let dx = Math.abs(l[a].t.x - l[b].t.x) % period;
          dx = Math.min(dx, period - dx);
          closest = Math.min(closest, Math.hypot(Math.max(0, dx - l[a].t.w), Math.max(0, dr * pitch - H)));
        }
      }
    }
    return closest;
  };
  // the layout whose repeats stay furthest apart wins, and look-alikes settle a tie
  const enough = pitch;
  const rate = (choice: number) => { const a = attempt(choice); return { ...a, room: Math.min(enough, near(a.rows)) }; };
  const tries = n <= 60 ? 24 : n <= 150 ? 4 : 1;
  let best = rate(free);
  // a small library gets more goes until one is good enough, keeping strictly to the order in the end
  for (let t = 1; t < tries || (n >= 6 && n <= 60 && best.room < enough && t < 60); t++) {
    const a = rate(t < 40 ? free : 1);
    if (a.room > best.room || (a.room === best.room && a.cost < best.cost)) best = a;
  }
  return { rows: best.rows, period, closest: near(best.rows) };
}
