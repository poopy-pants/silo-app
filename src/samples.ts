/** First-launch pictures, all drawn here in code so a new library isn't an empty room. */
import { backend } from './backend';
import { boardSize, centredRows, uid, union } from './geometry';
import { useStore, addToBoard, inView, newBoard, setView, showDoc, docOf, wipe } from './store';
import type { Item } from './types';

type G = CanvasRenderingContext2D;
type Art = [name: string, w: number, h: number, draw: (g: G, w: number, h: number, r: () => number) => void];

const rng = (seed: number) => () => ((seed = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296;
const poly = (g: G, pts: number[][], fill: string) => {
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  g.fillStyle = fill;
  g.fill();
};
const disc = (g: G, x: number, y: number, r: number, fill: string) => { g.beginPath(); g.ellipse(x, y, r, r, 0, 0, 7); g.fillStyle = fill; g.fill(); };
const bg = (g: G, w: number, h: number, ...c: string[]) => {
  const l = g.createLinearGradient(0, 0, w * 0.4, h);
  c.forEach((s, i) => l.addColorStop(c.length > 1 ? i / (c.length - 1) : 0, s));
  g.fillStyle = l;
  g.fillRect(0, 0, w, h);
};
const label = (g: G, s: string, x: number, y: number, size: number, color: string, weight = 700) => { g.font = `${weight} ${size}px -apple-system, "Segoe UI", sans-serif`; g.fillStyle = color; g.fillText(s, x, y); };

const steps = (c: string[], vertical: boolean): Art[3] => (g, w, h) => c.forEach((f, i) => {
  g.fillStyle = f;
  if (vertical) g.fillRect((w * i) / c.length, 0, w / c.length + 1, h);
  else g.fillRect(0, (h * i) / c.length, w, h / c.length + 1);
});

const ART: Art[] = [
  ['Arch study.png', 600, 776, (g, w, h) => {
    bg(g, w, h, '#4b4b4b', '#8a8a8a', '#c9c9c9');
    for (let i = 5; i > 0; i--) {
      const s = i / 5;
      g.fillStyle = `rgb(${[16, 34, 62, 120, 200, 232][i]},${[16, 34, 62, 120, 200, 232][i]},${[16, 34, 62, 120, 200, 232][i]})`;
      g.beginPath(); g.arc(w * 0.5, h * 0.46, w * 0.4 * s, Math.PI, 0); g.lineTo(w * (0.5 + 0.4 * s), h); g.lineTo(w * (0.5 - 0.4 * s), h); g.fill();
    }
    disc(g, w * 0.74, h * 0.14, w * 0.09, '#f2f2f2');
  }],
  ['Quiet hills.png', 800, 560, (g, w, h) => {
    bg(g, w, h, '#f6e7cd', '#f0c893');
    disc(g, w * 0.66, h * 0.36, w * 0.12, '#e2552f');
    ['#a9ccc9', '#5c9ea3', '#2c6575', '#16333f'].forEach((c, i) => {
      g.fillStyle = c;
      g.beginPath();
      g.moveTo(0, h);
      for (let x = 0; x <= w; x += 8) g.lineTo(x, h * (0.5 + 0.13 * i) + Math.sin((x / w) * 4.2 + i * 2.1) * h * 0.055 + Math.sin((x / w) * 8 + i) * h * 0.015);
      g.lineTo(w, h);
      g.fill();
    });
  }],
  ['Warm range.png', 640, 480, steps(['#f4e3c8', '#eeb868', '#e2793a', '#b2432f', '#5c2523'], true)],
  ['Dial.png', 600, 600, (g, w, h) => { g.fillStyle = '#dcdad4'; g.fillRect(0, 0, w, h); disc(g, w / 2, h / 2, w * 0.36, '#f6f5f1'); disc(g, w / 2, h / 2, w * 0.3, '#e8e6e0'); g.fillStyle = '#ff7f44'; g.fillRect(w / 2 - 5, h * 0.22, 10, h * 0.14); }],
  ['Meadow repeat.png', 576, 720, (g, w, h) => {
    g.fillStyle = '#33503f'; g.fillRect(0, 0, w, h);
    for (let yy = -1; yy < 6; yy++) for (let xx = -1; xx < 5; xx++) {
      const x = xx * 160 + (yy % 2) * 80 + 60, y = yy * 144 + 60;
      g.strokeStyle = '#7f8f55'; g.lineWidth = 7;
      g.beginPath(); g.arc(x + 40, y + 40, 74, 2.4, 5.6); g.stroke();
      for (let k = 0; k < 6; k++) { g.save(); g.translate(x, y); g.rotate((k * Math.PI) / 3 + yy); g.fillStyle = k % 2 ? '#dfdca0' : '#eceabf'; g.beginPath(); g.ellipse(0, -30, 13, 30, 0, 0, 7); g.fill(); g.restore(); }
      disc(g, x, y, 10, '#c19a35');
      for (let k = 0; k < 4; k++) { g.save(); g.translate(x + 80, y + 64); g.rotate(k * 1.57 + 0.6); g.fillStyle = '#5d7d52'; g.beginPath(); g.ellipse(0, -26, 9, 24, 0.3, 0, 7); g.fill(); g.restore(); }
      disc(g, x + 80, y + 64, 7, '#d9a441');
    }
  }],
  ['Record player.png', 800, 560, (g, w, h) => {
    g.fillStyle = '#c7cfcc'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#f4f2ed'; g.beginPath(); g.roundRect(60, 60, 680, 440, 26); g.fill();
    disc(g, 300, 280, 186, '#dedbd3');
    disc(g, 300, 280, 170, '#1f1f1f');
    g.strokeStyle = 'rgba(255,255,255,.08)'; g.lineWidth = 2;
    for (let i = 72; i < 166; i += 13) { g.beginPath(); g.arc(300, 280, i, 0, 7); g.stroke(); }
    disc(g, 300, 280, 56, '#ff7f44');
    disc(g, 300, 280, 7, '#f4f2ed');
    disc(g, 610, 138, 40, '#dedbd3');
    g.strokeStyle = '#3a3a3a'; g.lineWidth = 11; g.lineJoin = g.lineCap = 'round';
    g.beginPath(); g.moveTo(610, 138); g.lineTo(616, 316); g.lineTo(440, 372); g.stroke();
    g.lineWidth = 24; g.beginPath(); g.moveTo(448, 369); g.lineTo(426, 376); g.stroke();
    disc(g, 610, 138, 20, '#3a3a3a');
    disc(g, 600, 430, 27, '#3a3a3a');
    disc(g, 676, 430, 27, '#cfcdc6');
  }],
  ['Half circles.png', 640, 640, (g, w, _h, r) => {
    const c = ['#efe9dd', '#e2552f', '#eeb868', '#5c9ea3', '#16333f'], s = w / 4;
    let last = -1;
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      const a = (x + y * 2) % 5, turn = Math.floor(r() * 4);
      let b = Math.floor(r() * 5);
      while (b === a || b === last) b = (b + 1) % 5;
      last = b;
      g.save();
      g.translate((x + 0.5) * s, (y + 0.5) * s);
      g.fillStyle = c[a]; g.fillRect(-s / 2, -s / 2, s + 1, s + 1);
      g.rotate((turn * Math.PI) / 2);
      g.fillStyle = c[b]; g.beginPath(); g.arc(0, -s / 2, s / 2, 0, Math.PI); g.fill();
      g.restore();
    }
  }],
  ['Disc and bar.png', 480, 600, (g, w, h) => { g.fillStyle = '#efe9dd'; g.fillRect(0, 0, w, h); disc(g, w * 0.5, h * 0.36, w * 0.3, '#e2552f'); g.fillStyle = '#222'; g.fillRect(w * 0.2, h * 0.76, w * 0.6, h * 0.06); }],
  ['Cool range.png', 640, 480, steps(['#e6f0ef', '#a9ccc9', '#5c9ea3', '#2c6575', '#16333f'], true)],
  ['Table lamp.png', 560, 720, (g, w, h) => {
    g.fillStyle = '#d9d4c8'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#bfb4a1'; g.fillRect(0, h * 0.83, w, h * 0.17);
    poly(g, [[w * 0.27, h * 0.42], [w * 0.73, h * 0.42], [w * 0.92, h * 0.83], [w * 0.08, h * 0.83]], 'rgba(255,246,218,.6)');
    g.fillStyle = '#2b2b2b'; g.fillRect(w * 0.488, h * 0.42, w * 0.024, h * 0.4);
    g.beginPath(); g.roundRect(w * 0.35, h * 0.8, w * 0.3, h * 0.034, 10); g.fill();
    disc(g, w * 0.5, h * 0.225, w * 0.025, '#2b2b2b');
    g.fillStyle = '#e2552f'; g.beginPath(); g.arc(w * 0.5, h * 0.42, w * 0.25, Math.PI, 0); g.fill();
  }],
  ['Moon phases.png', 1080, 400, (g, w, h, r) => {
    const night = '#1b2740';
    g.fillStyle = night; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) disc(g, r() * w, r() * h, 1 + r() * 1.6, 'rgba(239,230,207,.55)');
    for (let i = 0; i < 5; i++) {
      const x = w * (0.14 + i * 0.18), y = h / 2, R = 72;
      disc(g, x, y, R + 12, night);
      disc(g, x, y, R, '#efe6cf');
      g.save(); g.beginPath(); g.rect(x - R - 12, y - R - 12, 2 * R + 24, 2 * R + 24); g.clip();
      if (i === 0 || i === 4) disc(g, x + (i ? 34 : -34), y, R, night);
      g.fillStyle = night;
      if (i === 1) g.fillRect(x - R - 2, y - R, R + 2, 2 * R);
      if (i === 3) g.fillRect(x, y - R, R + 2, 2 * R);
      g.restore();
    }
  }],
  ['Terrazzo.png', 720, 540, (g, w, h, r) => {
    g.fillStyle = '#ece5d8'; g.fillRect(0, 0, w, h);
    const c = ['#c9694a', '#e6b566', '#2c6575', '#8fb0a5', '#3a3a3a', '#d3c3aa'];
    for (let y = 0; y < 7; y++) for (let x = 0; x < 9; x++) {
      const X = (x + 0.15 + r() * 0.7) * (w / 9), Y = (y + 0.15 + r() * 0.7) * (h / 7), size = 11 + r() * 24, t = r() * 6;
      poly(g, [0, 1, 2, 3, 4].map((k) => { const d = size * (0.65 + r() * 0.55), a = t + (k * Math.PI * 2) / 5; return [X + Math.cos(a) * d, Y + Math.sin(a) * d * 0.8]; }), c[Math.floor(r() * 6)]);
    }
  }],
  ['Wall clock.png', 640, 640, (g, w, h) => {
    g.fillStyle = '#e3e0d9'; g.fillRect(0, 0, w, h);
    const bar = (turn: number, x: number, y: number, bw: number, bh: number, c: string) => { g.save(); g.translate(w / 2, h / 2); g.rotate(turn * Math.PI * 2); g.fillStyle = c; g.fillRect(x, y, bw, bh); g.restore(); };
    disc(g, w / 2, h / 2, w * 0.4, '#f8f7f3');
    for (let i = 0; i < 12; i++) bar(i / 12, -4, -w * 0.365, 8, i % 3 ? 24 : 46, '#3a3a3a');
    bar(0.845, -8, -w * 0.2, 16, w * 0.22, '#222');
    bar(0.145, -6, -w * 0.3, 12, w * 0.33, '#222');
    bar(0.52, -2.5, -w * 0.31, 5, w * 0.38, '#ff7f44');
    disc(g, w / 2, h / 2, 13, '#ff7f44');
  }],
  ['Scallop repeat.png', 576, 720, (g, w, h) => {
    g.fillStyle = '#16333f'; g.fillRect(0, 0, w, h);
    for (let y = 10; y >= -1; y--) for (let x = -1; x < 6; x++) {
      const X = x * 144 + (y & 1 ? 72 : 0), Y = y * 72;
      disc(g, X, Y, 72, '#f0e6cf');
      disc(g, X, Y, 63, '#2c6575');
      disc(g, X, Y, 45, '#5c9ea3');
      disc(g, X, Y, 27, '#eeb868');
    }
  }],
  ['Speaker grid.png', 800, 520, (g, w, h) => { g.fillStyle = '#e9e7e1'; g.fillRect(0, 0, w, h); for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) disc(g, 70 + x * 30, 95 + y * 30, 8, '#3a3a3a'); disc(g, w * 0.78, h * 0.3, 64, '#cfcdc6'); disc(g, w * 0.78, h * 0.7, 30, '#4d8dff'); }],
  ['Vase and stem.png', 540, 720, (g, w, h) => {
    g.fillStyle = '#ccd3c0'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#b3bda4'; g.fillRect(0, h * 0.82, w, h * 0.18);
    for (const [cx, cy, ex, ey] of [[240, 220, 150, 110], [275, 200, 268, 56], [310, 230, 396, 130]]) {
      const at = (t: number) => [(1 - t) ** 2 * 270 + 2 * t * (1 - t) * cx + t * t * ex, (1 - t) ** 2 * 400 + 2 * t * (1 - t) * cy + t * t * ey];
      g.strokeStyle = '#3f5c45'; g.lineWidth = 6; g.lineCap = 'round';
      g.beginPath(); g.moveTo(270, 400); g.quadraticCurveTo(cx, cy, ex, ey); g.stroke();
      for (let k = 0; k < 7; k++) {
        const t = 0.3 + k * 0.116, [x, y] = at(t), [x2, y2] = at(t + 0.02);
        g.save(); g.translate(x, y); g.rotate(Math.atan2(y2 - y, x2 - x) + (k === 6 ? 0 : k % 2 ? 0.75 : -0.75));
        g.fillStyle = k % 2 ? '#55794f' : '#44654a';
        g.beginPath(); g.ellipse(28, 0, 30, 12, 0, 0, 7); g.fill();
        g.restore();
      }
    }
    g.fillStyle = '#c9694a';
    g.beginPath(); g.moveTo(232, 366); g.bezierCurveTo(240, 450, 146, 462, 146, 552); g.bezierCurveTo(146, 618, 196, 650, 214, 650);
    g.lineTo(326, 650); g.bezierCurveTo(344, 650, 394, 618, 394, 552); g.bezierCurveTo(394, 462, 300, 450, 308, 366); g.fill();
    g.fillStyle = 'rgba(255,255,255,.14)';
    g.beginPath(); g.ellipse(200, 540, 20, 62, 0.15, 0, 7); g.fill();
  }],
  ['Green range.png', 640, 480, steps(['#edf0dc', '#c7d3a0', '#8fa86a', '#55794f', '#233d31'], true)],
  ['Round keys.png', 520, 720, (g, w, h) => {
    g.fillStyle = '#d8d5cd'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#262524'; g.beginPath(); g.roundRect(70, 46, 380, 628, 40); g.fill();
    g.fillStyle = '#b9c4a8'; g.beginPath(); g.roundRect(106, 86, 308, 92, 12); g.fill();
    g.textAlign = 'right';
    label(g, '128', 396, 152, 56, '#2a2f22', 500);
    for (let y = 0; y < 5; y++) for (let x = 0; x < 4; x++) {
      disc(g, 144 + x * 77.3, 248 + y * 88, 30, y === 0 && x === 0 ? '#b2432f' : y === 4 && x === 3 ? '#eeb868' : x === 3 ? '#e9e7e1' : y === 0 ? '#6b6156' : '#45403c');
    }
  }],
];

const NAME = 'Sample Board';
/** The three piles they lie in: pictures, colours and patterns, and things. */
const PILES = [
  ['Quiet hills.png', 'Half circles.png', 'Arch study.png', 'Disc and bar.png', 'Vase and stem.png', 'Moon phases.png'],
  ['Warm range.png', 'Meadow repeat.png', 'Cool range.png', 'Terrazzo.png', 'Scallop repeat.png', 'Green range.png'],
  ['Dial.png', 'Record player.png', 'Wall clock.png', 'Table lamp.png', 'Speaker grid.png', 'Round keys.png'],
];
/** Samples there used to be. They're taken out of any library that still has them. */
const RETIRED: Record<string, string> = {
  'Blue facets.png': '1280x720', 'Blue facets wide.png': '1280x720', 'Open ideas slide.png': '1280x720', 'Settings screen.png': '432x720', 'Hexagon outline.png': '640x720',
  'Display stands navy.png': '1080x720', 'Display stands blue.png': '1080x720', 'Celebration tile.png': '720x720', 'Lemon in blue.png': '596x720', 'Fan mark.png': '1640x488',
};
/** Really one of those, and not a picture of the person's own that has the same name. */
const isRetired = (i: Item) => i.storage === 'copied' && !i.sourceUrl && i.name in RETIRED && (!!i.crop || RETIRED[i.name] === `${i.w}x${i.h}`);

async function make([name, w, h, draw]: Art, n: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!, w, h, rng((n + 1) * 7919 + 13));
  const blob = await new Promise<Blob>((res) => c.toBlob((b) => res(b!), 'image/png'));
  const items = await backend.importFile(name, blob);
  useStore.setState((s) => ({ items: { ...s.items, ...Object.fromEntries(items.map((i) => [i.id, i])) } }));
  return items.map((i) => i.id);
}

/** Two piles side by side and one below, under a heading. */
function arrange(board: string) {
  const s = useStore.getState(), doc = docOf(s, board), gap = 110;
  const here = Object.entries(doc.items).filter(([id]) => s.items[id]); // not what the library no longer has
  const mine = here.map(([id]) => s.items[id]);
  const piles = PILES.map((names) => centredRows(names.flatMap((n) => { const i = mine.find((x) => x.name === n); return i ? [{ id: i.id, ...boardSize(i) }] : []; })));
  const [a, b, c] = piles.map((p) => union(Object.values(p)) ?? { x: 0, y: 0, w: 0, h: 0 });
  const to = [{ x: -gap / 2 - a.w, y: -a.h }, { x: gap / 2, y: -b.h }, { x: (b.w - a.w - c.w) / 2, y: gap }];
  const items = Object.fromEntries(here);
  piles.forEach((p, n) => {
    const from = [a, b, c][n];
    for (const [id, r] of Object.entries(p)) items[id] = { ...items[id], ...r, x: r.x - from.x + to[n].x, y: r.y - from.y + to[n].y };
  });
  const t = Object.values(doc.texts)[0] ?? { id: uid(), text: 'Colour and form', size: 40, bold: true, italic: false, color: '#ffffff', z: 99 };
  showDoc(board, { items, texts: { ...doc.texts, [t.id]: { ...t, x: to[0].x, y: -Math.max(a.h, b.h) - 110 } } });
}

/** What a new library starts with. */
export async function addSamples() {
  const ids: string[] = [];
  for (const [n, x] of ART.entries()) ids.push(...(await make(x, n)));
  const b = newBoard(null, NAME);
  addToBoard(ids, b.id);
  arrange(b.id);
  setView(`board:${b.id}`);
  if (useStore.getState().info?.mode === 'normal') done(useStore.getState().info!.libraryPath);
  useStore.setState({ undoStack: [], redoStack: [], toast: null });
}

const DONE = 'silo.samples2';
const tidied = (): string[] => JSON.parse(localStorage.getItem(DONE) ?? '[]');
/** Once for every library. */
export async function tidySamples() {
  const { libraryPath: here, mode } = useStore.getState().info!;
  if (mode !== 'normal') return;
  try {
    if (tidied().includes(here)) return;
    await gather();
    done(here);
  } catch { /* next time */ }
}
const done = (path: string) => { try { localStorage.setItem(DONE, JSON.stringify([...tidied(), path])); } catch { /* private window */ } };

/** An older library gets today's samples: the retired ones go, and the rest are all on their board. */
export async function gather() {
  const old = Object.values(useStore.getState().items).filter(isRetired).map((i) => i.id);
  if (old.length) wipe(old);
  const s = useStore.getState(), b = s.boards.find((x) => x.name === NAME);
  if (!b) return;
  const loose = inView(s, 'inbox').filter((i) => ART.some((x) => x[0] === i.name)).map((i) => i.id);
  const all = new Set(Object.values(s.items).map((i) => i.name));
  let room = ART.length - inView(s, `board:${b.id}`).length - loose.length;
  const ids = [...loose];
  for (const [n, x] of ART.entries()) if (!all.has(x[0]) && room-- > 0) ids.push(...(await make(x, n)));
  if (useStore.getState().info?.libraryPath !== s.info?.libraryPath) return;
  if (ids.length) addToBoard(ids, b.id);
  // with nothing of the person's own on it, it's laid out afresh
  const now = useStore.getState();
  if ((old.length || ids.length) && inView(now, `board:${b.id}`).every((i) => ART.some((x) => x[0] === i.name))) arrange(b.id);
  useStore.setState({ undoStack: [], redoStack: [], toast: null });
}
