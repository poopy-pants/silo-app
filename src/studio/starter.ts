/**
 * The welcome canvas: one of each thing, each saying what it is, so a new canvas teaches by being there.
 * Everything on it is real and can be changed, moved or deleted. The library keeps its own tutorial.
 */
import { fresh, uid, type Doc, type El } from './model';
import type { Item } from '../types';

const doc = (html: string) => html.replace(/\n\s*/g, '');

/** Puts the welcome things on `space`; returns them, and where to look at them from. */
/** The pictures the welcome canvas shows: a couple of stills from the library, when it has any. */
export const welcomePicks = (items: Record<string, Item>) =>
  Object.values(items).filter((i) => !i.trashed && !i.missing && !i.embed && !['pdf', 'gif', 'mp4', 'mov', 'webm', 'm4v', 'avi', 'mkv'].includes(i.ext)).slice(0, 2);

export function welcome(space: string, pics: Item[] = []): { els: Record<string, El>; cam: { x: number; y: number; k: number } } {
  const els: Record<string, El> = {};
  let z = 1;
  const put = (e: El) => { els[e.id] = { ...e, z: z++ }; return els[e.id]; };
  const mk = (kind: El['kind'], x: number, y: number, extra: Partial<El>) => put({ ...fresh(kind, space, x, y, 0), ...extra });
  const hero = pics[0], second = pics[1];

  // the left: who this is, and what to try first
  mk('text', 0, 0, { text: 'Welcome to Silo', size: 40, w: 420, h: 48 });
  mk('text', 2, 56, { text: 'Everything here is a real example. Move it, change it, or delete it.', size: 15, w: 560, h: 22, color: '#8d8a84' });
  mk('todo', 0, 110, {
    w: 340, h: 210, title: 'First steps',
    tasks: [
      { id: uid(), text: 'Open Silo', done: true },
      { id: uid(), text: 'Open the library at the side: the icon at the top right, or press I', done: false },
      { id: uid(), text: 'Drag a picture onto the canvas', done: false },
      { id: uid(), text: 'Drop something into the grid', done: false },
      { id: uid(), text: 'Switch to the Library with ⌘2', done: false },
    ],
  });
  mk('link', 0, 495, { w: 340, h: 62, url: 'https://github.com/poopy-pants/silo-app', text: 'Silo on GitHub', color: '#5b9bff' });
  mk('quote', 0, 590, { w: 340, h: 90, text: 'Collect widely. Keep what moves you.', title: 'A note to self', size: 19 });

  // the middle: a picture from the library, with its colours under it
  const hw = 420, hh = hero ? Math.min(480, Math.round((hw * hero.h) / Math.max(1, hero.w))) : 0;
  if (hero) {
    mk('image', 440, 110, { item: hero.id, w: hw, h: hh, caption: 'A picture from your library. Double-click to see it big.' });
    mk('note', 790, 150, { w: 190, h: 64, color: '#ffffff', text: 'Welcome!' });
  }
  const cy = hero ? 110 + hh + 86 : 140;
  if (!hero) mk('text', 440, 110, { text: 'Colours', size: 18, w: 200, h: 24 });
  [['#e9e1d4', 'Paper'], ['#7c8796', 'Slate'], ['#3d4450', 'Ink']].forEach(([c, name], i) => mk('swatch', 440 + i * 146, cy, { color: c, text: name, chip: 'chip', w: 128, h: 140 }));
  mk('text', 440, cy + 164, { text: 'Paste a hex code to make a swatch, or a web address to make a link.', size: 13, w: 420, h: 36, color: '#8d8a84' });

  // the right: a folder, a document, and a grid holding things
  const inside = uid();
  mk('folder', 1020, 110, { text: 'This is a folder', open: inside, w: 150, h: 150 });
  mk('note', 0, 0, { space: inside, w: 300, h: 90, text: 'A folder is a whole canvas of its own. Press U, or click the path at the top, to go back up.' });
  mk('doc', 1200, 110, {
    text: 'This is a document', w: 150, h: 150,
    html: doc(`<h1>This is a document</h1>
      <p>For longer writing: briefs, notes from a call, a plan. Double-click it to open it, and dock it at the side to write while you work on the canvas.</p>
      <p>It understands <strong>Markdown</strong> as you type: <code>#</code> for a heading, <code>-</code> for a list, <code>**bold**</code>.</p>`),
  });
  const grid = mk('grid', 1020, 330, { title: 'This is a grid', cell: 112, gap: 6, radius: 6, w: 346, h: 300 });
  const inGrid = [
    mk('note', 0, 0, { in: grid.id, gc: 0, gr: 0, gw: 2, gh: 2, color: '#ffffff', text: 'A grid keeps things in order. Drag something in and a line shows where it will go.' }),
    ...(second
      ? [mk('image', 0, 0, { in: grid.id, gc: 2, gr: 0, gw: 1, gh: 2, item: second.id })]
      : [mk('swatch', 0, 0, { in: grid.id, gc: 2, gr: 0, gw: 1, gh: 1, color: '#d6c37f', chip: 'fill', text: 'Straw' }),
         mk('swatch', 0, 0, { in: grid.id, gc: 2, gr: 1, gw: 1, gh: 1, color: '#95b4d6', chip: 'fill', text: 'Sky' })]),
    mk('todo', 0, 0, { in: grid.id, gc: 0, gr: 2, gw: 3, gh: 1, title: '', tasks: [{ id: uid(), text: 'Try the Layout button', done: false }, { id: uid(), text: 'Change columns and corners', done: false }] }),
  ];
  els[grid.id] = { ...els[grid.id], order: inGrid.map((e) => e.id) };

  const label = mk('note', 1100, 820, { w: 250, h: 80, color: '#ffffff', text: 'Arrows join things. Press C, then drag from one thing to another.' });
  mk('arrow', 0, 0, { from: { el: label.id, x: 0, y: 0 }, to: { el: grid.id, x: 0, y: 0 }, bend: 0.2, headStart: 'none', headEnd: 'arrow' });

  return { els, cam: { x: 120, y: 70, k: 0.8 } };
}

/** A canvas of its own for a library that has none yet: the welcome things, in a workspace called Welcome. */
export function welcomeDoc(home: string, blank: () => Doc, pics: Item[] = []): Doc {
  const d = blank(), w = welcome(home, pics);
  return { ...d, spaces: { ...d.spaces, [home]: { ...d.spaces[home], name: 'Welcome', cam: w.cam }, ...insideSpaces(w.els, home) }, els: w.els };
}

/** The spaces inside the welcome folders, named after them. */
export function insideSpaces(els: Record<string, El>, parent: string) {
  const out: Doc['spaces'] = {};
  for (const e of Object.values(els)) if (e.kind === 'folder' && e.open) out[e.open] = { id: e.open, name: e.text ?? 'Folder', parent };
  return out;
}
