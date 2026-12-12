/** Takes pictures out of big piles in hundreds of ways and counts how often what's left falls apart. */
import { centredRows } from '../src/geometry';
import { inOrder, Magnet, pilesOf } from '../src/piles';
import type { Placed, Rect } from '../src/types';

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

function run(name: string, height: () => number, mode: 'middle' | 'any', times = 400) {
  let split = 0, shown = 0, moved = 0;
  for (let n = 0; n < times; n++) {
    const count = 8 + Math.floor(rnd() * 30);
    const pics = Array.from({ length: count }, (_, i) => { const h = height(); return { id: `p${i}`, w: h * (0.6 + rnd() * 1.4), h }; });
    const all: Placed[] = Object.entries(centredRows(pics)).map(([id, r], i) => ({ itemId: id, ...r, z: i }) as unknown as Placed);
    if (pilesOf(all).length !== 1) { n--; continue; }
    const order = inOrder(all), take = 1 + Math.floor(rnd() * Math.min(6, count / 3));
    const at = mode === 'middle' ? Math.floor((count - take) / 2) : Math.floor(rnd() * (count - take));
    const held = new Set(order.slice(at, at + take).map((p) => p.itemId));
    const grabbed = [...held][Math.floor(rnd() * take)];
    const magnet = new Magnet(all, held, grabbed);
    const turn = rnd() * Math.PI * 2, far = 60 + rnd() * 2200;
    let t = 0, torn = false;
    for (let s = 1; s <= 40; s++) {
      const hand: Record<string, Rect> = {};
      for (const p of all) if (held.has(p.itemId)) hand[p.itemId] = { ...p, x: p.x + (Math.cos(turn) * far * s) / 40, y: p.y + (Math.sin(turn) * far * s) / 40 };
      const { places } = magnet.move(hand, 1, false, (t += 16));
      const left = all.filter((p) => !held.has(p.itemId)).map((p) => ({ ...p, ...places[p.itemId] }));
      if (pilesOf(left).length > 1) torn = true;
    }
    if (torn) shown++;
    const out = magnet.drop(1);
    const end = all.map((p) => ({ ...p, ...out[p.itemId] }));
    const left = all.filter((p) => !held.has(p.itemId)).map((p) => p.itemId);
    const homes = pilesOf(end).filter((l) => l.some((p) => left.includes(p.itemId)));
    if (homes.length > 1) split++;
    if (homes.every((l) => l.every((p) => left.includes(p.itemId)))) moved++;
  }
  console.log(`${name}, ${mode}: fell apart after the drop ${split}, looked apart while held ${shown}, taken right out ${moved}, of ${times}`);
  return split + shown;
}

let bad = 0;
for (const mode of ['middle', 'any'] as const) {
  bad += run('same height', () => 156, mode);
  bad += run('slightly mixed', () => 120 + rnd() * 80, mode);
  bad += run('very mixed', () => 60 + rnd() * 340, mode);
}
process.exit(bad ? 1 : 0);
