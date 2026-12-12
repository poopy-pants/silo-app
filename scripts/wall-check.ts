/** Lays out the endless wall for libraries of many sizes: how near the same picture comes to itself, and how long it takes. */
import type { Item } from '../src/types';
import { planWall } from '../src/wall';

let seed = 5;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const hue = () => '#' + [0, 0, 0].map(() => Math.floor(rnd() * 256).toString(16).padStart(2, '0')).join('');
// small libraries differ a lot from one another, so many of them are tried
for (const n of [6, 8, 10, 12, 13, 17, 25]) {
  let worst = Infinity, longest = 0;
  for (let k = 0; k < 60; k++) {
    const items = Array.from({ length: n }, (_, i) => ({ id: `${k}-${i}`, w: Math.round((rnd() < 0.15 ? 1500 : 300) + rnd() * 900), h: 600, colors: Array.from({ length: 5 }, hue) }) as unknown as Item);
    const t = performance.now();
    worst = Math.min(worst, planWall(items, 198, 14).closest);
    longest = Math.max(longest, performance.now() - t);
  }
  console.log(`60 libraries of ${n}: never nearer than ${Math.round(worst)} px; at most ${Math.round(longest)} ms`);
}
for (const n of [1, 3, 6, 9, 12, 16, 24, 36, 60, 120, 400, 1200]) {
  const items = Array.from({ length: n }, (_, k) => ({ id: `p${k}`, w: Math.round(300 + rnd() * 900), h: 600, colors: Array.from({ length: 5 }, hue) }) as unknown as Item);
  const t = performance.now(), p = planWall(items, 198, 14);
  console.log(`${n} pictures: the same one is never nearer than ${Math.round(p.closest)} px; ${Math.round(performance.now() - t)} ms`);
}
