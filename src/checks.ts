/** The two ways Craft Anything starts the program to check it: take a picture, or try the core loop. */
import { invoke } from '@tauri-apps/api/core';
import { backend } from './backend';
import { dropCameras, stage } from './camera';
import { isMac } from './components/bits';
import { aloft } from './flight';
import { clip, pdf, spin } from './fixtures';
import { gapBetween } from './geometry';
import { imagesSettled } from './images';
import { pilesOf } from './piles';
import { addToBoard, applyCrop, autoTag, importWeb, arrive, askReset, checkMissing, closeImage, configure, createLibrary, deleteLibrary, emptyTrash, docKey, docOf, findLibrary, flushSaves, forgetLibrary, importFiles, inView, isGuest, isWall, newBoard, openImage, patchItems, refreshItems, removeBoard, removeSelected, renameLibrary, select, setAccent, setMode, setting, setView, showDoc, tagBoard, toggleTag, shownItems, showPage, startCrop, startTour, switchLibrary, toggleAutohide, trash, undo, useStore, wipe } from './store';
import { openItemMenu, openTags } from './components/menus';
import { addPickedColour } from './eyedropper';
import { colourName, colourTags } from './colours';
import { useUpdate } from './components/Update';
import { useSpot } from './components/Spotlight';
import { RULES } from './rules';
import { gather } from './samples';
import type { Init, Mode, SelfTest } from './types';
import { planWall } from './wall';

/**
 * While the program is being checked, the person may be using the mouse or keyboard over its window.
 * Only the check's own clicks and keys count then; theirs would change what's being measured.
 */
let strays = 0;
export function keepHandsOff() {
  const kinds = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'pointerover', 'pointerout', 'pointerenter', 'pointerleave', 'mousedown', 'mousemove', 'mouseup', 'mouseover', 'mouseout', 'click', 'dblclick', 'auxclick', 'contextmenu',
    'wheel', 'gesturestart', 'gesturechange', 'gestureend', 'keydown', 'keypress', 'keyup', 'paste', 'dragstart', 'dragenter', 'dragover', 'drop'];
  for (const k of kinds) {
    addEventListener(k, (e) => {
      if (!e.isTrusted) return;
      strays++;
      e.stopImmediatePropagation();
      if (e.cancelable) e.preventDefault();
    }, { capture: true, passive: false });
  }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Frames that really got drawn, with a way out if the system stops drawing the window. */
const frames = (n: number) =>
  new Promise<void>((res) => {
    const out = setTimeout(res, n * 60 + 500);
    const step = () => (n-- > 0 ? requestAnimationFrame(step) : (clearTimeout(out), res()));
    requestAnimationFrame(step);
  });

/** The checks need pictures that aren't on a board: all but the last few samples come off theirs. */
function loosen() {
  const s = useStore.getState(), b = s.boards[0], doc = docOf(s, b.id), off = new Set(Object.keys(s.items).slice(0, 12));
  showDoc(b.id, { ...doc, items: Object.fromEntries(Object.entries(doc.items).filter(([id]) => !off.has(id))) });
  setView('inbox');
}

export async function runScreenshot(info: Init) {
  const [mode, ...extra] = (info.view ?? 'grid').split('+');
  if (mode === 'stress' || extra.includes('nested') || extra.includes('loose')) loosen();
  if (['grid', 'canvas', 'infinity'].includes(mode)) setMode(mode as Mode);
  const board = useStore.getState().boards[0];
  if (mode === 'board' && board) { setView(`board:${board.id}`); setMode('canvas'); }
  if (mode === 'stress') await stress();
  if (extra.includes('nested') && board) {
    const ids = inView(useStore.getState(), 'inbox').map((i) => i.id);
    const inside = newBoard(board.id, 'Colours'), deeper = newBoard(inside.id, 'Blues'), other = newBoard(null, 'Client work');
    addToBoard(ids.slice(1, 3), deeper.id);
    addToBoard(ids.slice(3, 6), inside.id);
    newBoard(other.id, 'Round one');
    if (extra.includes('folded')) useStore.setState({ closed: [other.id] });
    setView(`board:${board.id}`);
    useStore.setState({ toast: null });
  }
  if (extra.includes('tags')) {
    const ids = shownItems(useStore.getState()).map((i) => i.id);
    const some = [['Poster', 'Blue'], ['Pattern', 'Blue'], ['Pattern'], ['Packaging', 'Blue'], ['Poster', 'Red']];
    some.forEach((tags, n) => patchItems([ids[n + 1]], { tags }));
    useStore.setState({ tags: ['Blue', 'Poster'], anyTag: true, inspector: true });
    select([ids[1]]);
    if (extra.includes('typing')) { useStore.setState({ tags: [] }); select([ids[6]]); }
    await wait(400);
    if (extra.includes('typing')) { document.querySelector<HTMLElement>('[data-add="tags"]')?.click(); await wait(100); }
    const box = document.querySelector<HTMLInputElement>('[data-field="tag"]');
    if (box && extra.includes('typing')) {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(box, 'p');
      box.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }
  if (extra.includes('tagmenu')) {
    select(shownItems(useStore.getState()).slice(1, 4).map((i) => i.id));
    await frames(4);
    document.querySelectorAll('[data-id]')[2]?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 620, clientY: 260 }));
    await frames(6);
    [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((b) => b.textContent === 'Add tag')?.click();
  }
  if (extra.includes('searching')) {
    useStore.setState({ tags: ['Blue'], inspector: false });
    dispatchEvent(new Event('mb-search'));
    await wait(300);
    const box = document.querySelector<HTMLInputElement>('[data-spot-input]');
    if (box) {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(box, 'p');
      box.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }
  const page = extra.find((x) => x.startsWith('settings='))?.slice(9);
  const tour = extra.find((x) => x.startsWith('tour='))?.slice(5);
  if (tour) startTour(+tour);
  if (page) {
    useStore.setState({ configuring: page });
  }
  if (extra.includes('media')) {
    await importFiles([{ name: 'Guide.pdf', data: pdf() }, { name: 'Clip.mp4', data: clip() }, { name: 'Spin.gif', data: spin() }]);
    await wait(600);
    useStore.setState({ toast: null });
    const book = Object.values(useStore.getState().items).find((i) => i.ext === 'pdf')!;
    if (extra.includes('hover')) { const el = document.querySelector(`[data-id="${book.id}"]`)!, r = el.getBoundingClientRect(); at(el, 'pointerover', r.x + 20, r.y + 20, { buttons: 0 }); }
    if (extra.includes('book')) { openImage(book.id); await wait(700); dispatchEvent(new CustomEvent('mb-page', { detail: 1, cancelable: true })); await wait(700); }
    if (extra.includes('film')) { openImage(Object.values(useStore.getState().items).find((i) => i.ext === 'mp4')!.id); await wait(900); }
    if (extra.includes('pages')) { await wait(300); document.querySelector<HTMLElement>('[title="Choose a page"]')?.click(); await wait(900); }
  }
  if (extra.includes('shift')) {
    // half-way through moving an image in Grid
    await wait(900);
    const tiles = [...document.querySelectorAll('[data-hud="grid"] [data-id]')], a = tiles[1].getBoundingClientRect(), b = tiles[5].getBoundingClientRect();
    at(tiles[1], 'pointerdown', a.x + 30, a.y + 30);
    for (let i = 1; i <= 12; i++) { at(document.body, 'pointermove', a.x + 30 + ((b.x + 20 - a.x) * i) / 12, a.y + 30 + i * 2); await wait(16); }
    await wait(500);
  }
  if (extra.includes('tube')) {
    await importWeb([['https://www.youtube.com/watch?v=aqz-KE-bpKQ']]);
    await wait(400);
    const it = Object.values(useStore.getState().items).find((i) => i.embed);
    useStore.setState({ toast: null });
    if (it && extra.includes('open')) { openImage(it.id); await wait(6000); }
  }
  if (extra.includes('lost')) {
    await wait(400);
    const lost = shownItems(useStore.getState()).slice(1, 4).map((i) => i.id);
    useStore.setState((s) => ({ items: { ...s.items, ...Object.fromEntries(lost.map((id) => [id, { ...s.items[id], missing: true }])) } }));
    await wait(300);
    if (extra.includes('open')) {
      openImage(lost[0]);
      await wait(700);
      useStore.setState((s) => ({ items: { ...s.items, [lost[0]]: { ...s.items[lost[0]], missing: true } } }));
      await wait(200);
    } else if (extra.includes('info')) select([lost[0]]);
  }
  if (extra.includes('trashmenu')) {
    trash(shownItems(useStore.getState()).slice(0, 3).map((i) => i.id));
    await wait(500);
    const bin = document.querySelector('[data-hud="sidebar"] [data-drop="trash"]')!, r = bin.getBoundingClientRect();
    bin.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.x + 60, clientY: r.y + 14 }));
  }
  if (extra.includes('light')) setting({ theme: 'light' });
  if (extra.includes('oled')) setting({ theme: 'oled' });
  if (extra.includes('several')) { select(shownItems(useStore.getState()).slice(0, 3).map((i) => i.id)); useStore.setState({ inspector: true }); }
  if (extra.includes('leftout')) { const l = shownItems(useStore.getState()).map((i) => i.id); patchItems(l.slice(0, 6), { tags: ['warm'] }); patchItems(l.slice(6, 10), { tags: ['blue', 'pattern'] }); patchItems(l.slice(10, 13), { tags: ['poster'] }); useStore.setState({ tags: [], without: ['warm'], sidebar: true, autohide: false }); }
  if (extra.includes('boardtags')) {
    const l = shownItems(useStore.getState()).map((i) => i.id);
    patchItems(l.slice(0, 5), { tags: ['warm'] }); patchItems(l.slice(5, 9), { tags: ['pattern'] });
    const b = newBoard(null, 'Lighting');
    addToBoard(l.slice(2, 6), b.id);
    tagBoard(useStore.getState().boards[0].id); tagBoard(b.id);
    select([l[2]]);
    useStore.setState({ sidebar: true, autohide: false, inspector: true });
  }
  if (extra.includes('loupe')) {
    const id = shownItems(useStore.getState())[1].id;
    await wait(1200);
    void addPickedColour(id, true);
    await wait(300);
    const r = document.querySelector<HTMLElement>(`[data-id="${id}"] img`)?.getBoundingClientRect();
    if (r) document.querySelector('[data-sampler]')?.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: r.left + r.width * 0.55, clientY: r.top + r.height * 0.4 }));
    await wait(500);
  }
  if (extra.includes('mixtags')) { const l = shownItems(useStore.getState()).map((i) => i.id); patchItems(l.slice(0, 5), { tags: ['warm'] }); patchItems(l.slice(5, 9), { tags: ['pattern'] }); const b = newBoard(null, 'Lighting'); addToBoard(l.slice(2, 6), b.id); tagBoard(b.id); useStore.setState({ sidebar: true, autohide: false }); }
  if (extra.includes('manytags')) { const l = Object.keys(useStore.getState().items); ['moodboard','editorial','packaging','typography','poster','minimal','retro','warm tones','print','branding','illustration','texture','geometric','vintage','modern','pattern','nature','interior'].forEach((t, n) => patchItems([l[n % l.length]], { tags: [t] })); useStore.setState({ sidebar: true, autohide: false }); }
  if (extra.includes('update')) { await wait(800); useUpdate.setState({ found: { version: '0.19.1', name: 'Silo_0.19.1_universal.app.tar.gz', size: 18.9e6, page: '' }, progress: null, error: null }); }
  if (extra.includes('spotdone')) { await wait(800); useStore.setState({ tags: ['poster'], without: ['retro'] }); }
  if (extra.includes('spot')) { await wait(800); const l = Object.keys(useStore.getState().items); ['poster','warm tones','editorial','typography','retro','minimal','pattern','print'].forEach((t, n) => patchItems(l.slice(n, n + 5), { tags: [t, 'moodboard'] })); useSpot.setState({ open: true }); await wait(200); const b = document.querySelector<HTMLInputElement>('[data-spot-input]'); if (b) { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(b, 'mood'); b.dispatchEvent(new Event('input', { bubbles: true })); await wait(100); b.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true })); } await wait(400); }
  if (extra.includes('sketch')) {
    await wait(800);
    openImage(shownItems(useStore.getState())[1].id);
    await wait(1200);
    document.querySelector<HTMLElement>('[data-draw]')?.click();
    await wait(200);
    const pad = document.querySelector('[data-sketch-pad]'), r = document.querySelector('[data-preview] img[draggable="false"]')?.getBoundingClientRect();
    if (pad && r) {
      const ev = (type: string, x: number, y: number) => pad.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, pointerId: 1, clientX: x, clientY: y }));
      const ring = (cx: number, cy: number, rad: number) => { ev('pointerdown', cx + rad, cy); for (let k = 1; k <= 40; k++) ev('pointermove', cx + rad * Math.cos(k / 40 * 6.6), cy + rad * 0.8 * Math.sin(k / 40 * 6.6)); ev('pointerup', cx, cy); };
      ring(r.left + r.width * 0.55, r.top + r.height * 0.35, r.width * 0.12);
      await wait(100);
      document.querySelector<HTMLElement>('[data-ink="#000000"]')?.click();
      await wait(100);
      ev('pointerdown', r.left + r.width * 0.2, r.top + r.height * 0.75);
      for (let k = 1; k <= 20; k++) ev('pointermove', r.left + r.width * (0.2 + k * 0.012), r.top + r.height * (0.75 - k * 0.012));
      ev('pointerup', 0, 0);
    }
    await wait(400);
  }
  if (extra.includes('boardpick')) {
    for (const n of ['Lighting', 'Textures', 'Type', 'Packaging', 'Client work 2']) newBoard(null, n);
    const ids = shownItems(useStore.getState()).slice(0, 1).map((i) => i.id);
    select(ids);
    addToBoard(ids, useStore.getState().boards.at(-1)!.id);
    await wait(200);
    openItemMenu(560, 160, ids);
    await wait(200);
    [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((b) => b.textContent === 'Add to board')?.click();
  }
  if (extra.includes('libmenu')) { await wait(300); document.querySelector<HTMLElement>('[data-library]')?.click(); }
  if (extra.includes('empty')) setView('favorites');
  if (extra.includes('looks')) setting({ names: true, sizes: true, corner: 14, gap: 24 });
  if (extra.includes('swaying')) {
    await wait(700);
    useStore.setState({ sort: 'newest' });
    await wait(260);
  }
  if (extra.includes('moving')) {
    await wait(500);
    const [from, to] = ['Blues', 'Client work'].map((n) => { const b = useStore.getState().boards.find((x) => x.name === n)!; return document.querySelector(`[data-drop="board:${b.id}"]`)!; });
    const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
    at(from, 'pointerdown', a.x + 60, a.y + 16);
    for (let i = 1; i <= 8; i++) { at(document.body, 'pointermove', a.x + 60 + i * 4, a.y + 16 + ((b.y - a.y) * i) / 8); await wait(16); }
  }
  if (extra.includes('peek')) {
    toggleAutohide();
    await wait(400);
    at(document.body, 'pointermove', 2, 300);
    await wait(500);
  }
  if (extra.includes('carry') && board) {
    // an image half-way to another board
    await wait(1200);
    const id = shownItems(useStore.getState())[0].id, p = docOf(useStore.getState(), docKey(useStore.getState().view)).items[id], c = stage.cam!;
    const x = (p.x + p.w / 2) * c.k + c.x, y = (p.y + p.h / 2) * c.k + c.y, r = document.querySelector('[data-drop^="board:"]:last-child')!.getBoundingClientRect();
    at(canvasEl(), 'pointerdown', x, y);
    for (let i = 1; i <= 12; i++) { at(canvasEl(), 'pointermove', x + ((r.x + 90 - x) * i) / 12, y + ((r.y + 15 - y) * i) / 12); await wait(16); }
  }
  if (extra.includes('piles')) {
    // take seven out of the first pile and put them to the right, as a hand would
    await wait(900);
    const ids = shownItems(useStore.getState()).slice(1, 8).map((i) => i.id), p = docOf(useStore.getState(), docKey(useStore.getState().view)).items[ids[0]], c = stage.cam!;
    select(ids);
    await frames(4);
    const x = (p.x + p.w / 2) * c.k + c.x, y = (p.y + p.h / 2) * c.k + c.y;
    await drag(canvasEl(), x, y, x + 660 * c.k, y + 110 * c.k);
    select([]);
    await wait(600);
    stage.fit();
  }
  if (extra.includes('preview')) { await wait(800); openImage(shownItems(useStore.getState())[8]?.id ?? ''); }
  if (extra.includes('fly')) {
    // half-way through opening the picture in the middle
    await wait(1500);
    const x = innerWidth * (mode === 'infinity' ? 0.55 : 0.4), y = mode === 'grid' ? 240 : innerHeight * (mode === 'canvas' ? 0.3 : 0.5), el = canvasSpot(x, y);
    at(el, 'pointermove', x, y);
    at(el, 'pointerdown', x, y);
    at(el, 'pointerup', x, y);
    await frames(1);
    document.querySelector('[data-preview]')?.getAnimations({ subtree: true }).forEach((a) => { a.pause(); a.currentTime = 110; });
  }
  if (extra.includes('select')) { await wait(800); select(shownItems(useStore.getState()).slice(1, 4).map((i) => i.id)); }
  if (extra.includes('info')) { await wait(300); select([shownItems(useStore.getState())[1]?.id ?? '']); useStore.setState({ inspector: true }); }
  if (extra.includes('text')) { await wait(600); select(Object.keys(docOf(useStore.getState(), docKey(useStore.getState().view)).texts).slice(0, 1)); }
  if (extra.includes('crop')) { await wait(800); startCrop(shownItems(useStore.getState())[3]?.id ?? '', null); await wait(600); useStore.setState({ crop: { x: 0.12, y: 0.1, w: 0.6, h: 0.75 } }); }
  if (extra.includes('close')) { await wait(600); stage.cam?.zoomTo(innerWidth / 2, innerHeight / 2, 2.6); }
  if (extra.includes('sizes')) { await wait(600); document.querySelector<HTMLElement>('[data-hud="tools"] [aria-label="Zoom"]')?.click(); }
  if (extra.includes('reset')) { await wait(600); askReset(() => {}); }
  if (['library', 'naming', 'managing'].some((x) => extra.includes(x))) {
    const home = useStore.getState().info!.libraryPath;
    await createLibrary('Client work');
    await switchLibrary(home);
    await wait(500);
    document.querySelector<HTMLElement>('[data-library]')?.click();
    await frames(4);
    if (extra.includes('managing')) [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((b) => b.textContent === 'Edit libraries…')?.click();
    if (extra.includes('naming')) [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((b) => b.textContent === 'New library…')?.click();
  }
  await frames(120);
  for (let i = 0; i < 40 && !imagesSettled(); i++) await wait(100);
  await Promise.all([...document.images].map((i) => i.decode().catch(() => {})));
  await frames(6);
  await backend.screenshotReady();
}

/** `--view stress`: fills the throw-away library with 1,200 pictures and times every view. */
async function stress() {
  const make = async (n: number) => {
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = 360 + (n % 5) * 80;
    const g = c.getContext('2d')!;
    g.fillStyle = `hsl(${(n * 47) % 360} 60% 50%)`;
    g.fillRect(0, 0, 640, c.height);
    g.fillStyle = '#fff';
    g.font = '160px sans-serif';
    g.fillText(String(n), 60, 220);
    const b = await new Promise<Blob>((r) => c.toBlob((x) => r(x!), 'image/jpeg', 0.9));
    return backend.importFile(`Stress ${n}.jpg`, b);
  };
  const t0 = performance.now();
  for (let n = 0; n < 1200; n += 12) {
    const batch = await Promise.all(Array.from({ length: 12 }, (_, i) => make(n + i)));
    useStore.setState((s) => ({ items: { ...s.items, ...Object.fromEntries(batch.flat().map((i) => [i.id, i])) } }));
  }
  const out = [`import ${((performance.now() - t0) / 1000).toFixed(1)}s`];
  // typical frame / slowest twentieth, in ms
  const time = async (move: (i: number) => void) => {
    const ms: number[] = [];
    let last = performance.now();
    for (let i = 0; i < 120; i++) {
      move(i);
      await new Promise((r) => requestAnimationFrame(r));
      const t = performance.now();
      ms.push(t - last);
      last = t;
    }
    ms.sort((a, b) => a - b);
    return `${ms[60].toFixed(1)}/${ms[113].toFixed(1)}`;
  };
  setMode('grid');
  await wait(2500);
  const el = document.querySelector('[data-hud="grid"]')!;
  out.push(`grid ${await time((i) => { el.scrollTop = i * 60; })}`);
  setMode('canvas');
  await wait(4000);
  const c = stage.cam!;
  for (const k of [0.12, 0.25, 0.5, 1]) {
    c.zoomTo(innerWidth / 2, innerHeight / 2, k);
    await wait(2500);
    out.push(`canvas ${k}x ${await time((i) => c.panBy(i < 60 ? 12 : -12, i < 60 ? 6 : -6))}`);
  }
  c.zoomTo(innerWidth / 2, innerHeight / 2, 0.12);
  await wait(800);
  const all = Object.values(docOf(useStore.getState(), '@inbox').items);
  const p = all[Math.floor(all.length / 2)];
  const x = (p.x + p.w / 2) * c.k + c.x, y = (p.y + p.h / 2) * c.k + c.y;
  at(canvasEl(), 'pointerdown', x, y);
  out.push(`drag ${await time((i) => at(canvasEl(), 'pointermove', x + i, y + i / 2))}`);
  at(canvasEl(), 'pointerup', x + 120, y + 60);
  setMode('infinity');
  await wait(1500);
  const w = stage.cam!;
  for (const k of [1, 1.6, 3]) {
    w.zoomTo(innerWidth / 2, innerHeight / 2, k);
    await wait(3000);
    out.push(`wall ${k}x ${await time((i) => w.panBy(i < 60 ? 12 : -12, 4))}`);
  }
  useStore.setState({ toast: out.join(' | ') });
}

// ---------------------------------------------------------------- self-test

const at = (el: Element, type: string, x: number, y: number, init: PointerEventInit = {}) =>
  el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1, pointerId: 1, ...init }));

/** Presses, moves in small steps and lets go, like a hand with a mouse. */
async function drag(el: Element, x0: number, y0: number, x1: number, y1: number, steps = 24) {
  at(el, 'pointerdown', x0, y0);
  for (let i = 1; i <= steps; i++) {
    at(el, 'pointermove', x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps);
    await wait(16);
  }
  await wait(120); // the hand rests before letting go
  at(el, 'pointermove', x1, y1);
  at(el, 'pointerup', x1, y1);
  await wait(60);
}
const key = (k: string, init: KeyboardEventInit = {}) => {
  const o = { key: k, code: k.length === 1 ? `Key${k.toUpperCase()}` : k, bubbles: true, cancelable: true, ...init };
  document.body.dispatchEvent(new KeyboardEvent('keydown', o));
  document.body.dispatchEvent(new KeyboardEvent('keyup', o));
};
const scrollZoom = (el: Element, deltaY: number) =>
  el.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY, clientX: innerWidth / 2, clientY: innerHeight / 2, metaKey: isMac, ctrlKey: !isMac }));
const canvasSpot = (x: number, y: number) => document.elementFromPoint(x, y) ?? document.body;
const canvasEl = () => document.querySelector('[data-canvas="board"]')!;
const seen = (sel: string) => {
  const r = document.querySelector(sel)?.getBoundingClientRect();
  return !!r && r.width > 4 && r.height > 4 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
};

/** How a new library starts: 18 samples, every one of them on the one board. */
function samplesOk() {
  const s = useStore.getState(), b = s.boards[0];
  return s.boards.length === 1 && s.view === `board:${b.id}` && shownItems(s).length === 18 && !inView(s, 'inbox').length && pilesOf(Object.values(docOf(s, b.id).items)).length === 3;
}

/** What a step had found when it stopped. */
let sofar: Record<string, boolean> = {};
export async function runSelfTest() {
  const steps: SelfTest['steps'] = [];
  // never end without a word: what had been tried, and whether the system was still drawing the window
  let drawn = 0, now = 'getting ready';
  const count = () => { drawn++; requestAnimationFrame(count); };
  requestAnimationFrame(count);
  const late = (why: string) => backend.finishSelfTest({ version: 1, steps: [...steps, { step: now, passed: false, detail: `stopped: ${why} after ${Object.keys(sofar).slice(-2).join(' / ')}, ${drawn} frames drawn, window ${document.visibilityState}${document.querySelector('#root, [data-hud]') ? '' : `, ${document.body.textContent}`}` }] });
  setTimeout(() => void late('ran out of time'), 95_000);
  const started = samplesOk();
  // a library from before: twelve samples in Uncategorized, and one that isn't there at all
  loosen();
  const clock = Object.values(useStore.getState().items).find((i) => i.name === 'Wall clock.png')!.id;
  useStore.setState((s) => ({ items: Object.fromEntries(Object.entries(s.items).filter(([id]) => id !== clock)) }));
  await backend.deleteItems([clock]);
  const sb = useStore.getState().boards[0].id, sd = docOf(useStore.getState(), sb);
  showDoc(sb, { ...sd, items: { ...sd.items, [clock]: sd.items[clock] ?? { ...Object.values(sd.items)[0] } } }); // still on the board, as if it had been lost
  // two with the name of a retired sample: the sample goes, a picture of the person's own stays
  const paper = async (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return new Promise<Blob>((r) => c.toBlob((x) => r(x!), 'image/png')); };
  const [retired] = await backend.importFile('Fan mark.png', await paper(1640, 488)), [own] = await backend.importFile('Fan mark.png', await paper(300, 200));
  await refreshItems();
  await gather();
  await wait(300);
  const stored = (await backend.listItems()).map((i) => i.id), right = !stored.includes(retired.id) && !useStore.getState().items[retired.id] && stored.includes(own.id);
  wipe([own.id]);
  await wait(200);
  setView(`board:${useStore.getState().boards[0].id}`);
  const ready = started && right && shownItems(useStore.getState()).length === 18 && !inView(useStore.getState(), 'inbox').length;
  loosen();
  const step = async (name: string, f: () => Promise<[boolean, string]>) => {
    now = name;
    try {
      const [passed, detail] = await f();
      steps.push({ step: name, passed, detail });
    } catch (e) {
      steps.push({ step: name, passed: false, detail: `stopped: ${e instanceof Error ? e.message : String(e)}, after ${Object.keys(sofar).slice(-3).join(' / ')}` });
    }
  };
  const S = () => useStore.getState();
  const doc = () => docOf(S(), docKey(S().view));
  const centre = (id: string) => {
    const p = doc().items[id], c = stage.cam!;
    return { x: (p.x + p.w / 2) * c.k + c.x, y: (p.y + p.h / 2) * c.k + c.y };
  };

  setView('inbox');
  setMode('canvas');
  await frames(30);
  await wait(400);

  await step('move', async () => {
    const n = shownItems(S()).length;
    if (!n || !stage.cam) return [false, `${n} images on the canvas`];
    // the last picture has free space below it
    const id = Object.values(doc().items).sort((a, b) => b.y - a.y)[0].itemId;
    const before = { ...doc().items[id] };
    const c = centre(id);
    const top = c.y - before.h * stage.cam.k * 0.35; // held near its top, and pulled far enough for its pile to let go
    await drag(canvasEl(), c.x, top, c.x + 40, top + 240);
    const after = doc().items[id];
    const moved = Math.hypot(after.x - before.x, after.y - before.y) * stage.cam.k;
    await flushSaves();
    const cx = stage.cam.x;
    await drag(canvasEl(), innerWidth - 60, innerHeight - 160, innerWidth - 60, innerHeight - 160);
    key(' ', { code: 'Space' });
    stage.space = true;
    await drag(canvasEl(), innerWidth / 2, innerHeight - 160, innerWidth / 2 - 60, innerHeight - 160);
    stage.space = false;
    await wait(250);
    const panned = Math.abs(stage.cam.x - cx);
    return [moved > 80 && panned > 20, `dragged an image ${Math.round(moved)} px and panned the canvas ${Math.round(panned)} px`];
  });

  await step('act', async () => {
    // import: a picture made here goes through the real import, thumbnail and database path
    const c = document.createElement('canvas');
    c.width = 300; c.height = 200;
    const g = c.getContext('2d')!;
    g.fillStyle = '#4d8dff';
    g.fillRect(0, 0, 300, 200);
    const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/png'));
    const n0 = Object.keys(S().items).length;
    arrive(await backend.importFile('Self-test.png', blob), { x: 0, y: 0 });
    await frames(5);
    const n1 = Object.keys(S().items).length;

    // a pile: pull an image near a lonely one until it's drawn in
    const [a, b] = Object.values(doc().items).slice(0, 2).map((p) => p.itemId);
    const far = { x: 4000, y: 0 };
    const d0 = doc();
    useStore.setState({ docs: { ...S().docs, [docKey(S().view)]: { ...d0, items: { ...d0.items, [a]: { ...d0.items[a], ...far }, [b]: { ...d0.items[b], x: far.x + 900, y: 0 } } } } });
    stage.cam!.set(innerWidth / 2 - 4500, innerHeight / 2 - 80, 1);
    await frames(10);
    const pb = centre(b), A = doc().items[a], B = doc().items[b], k = stage.cam!.k;
    const gapTo = (A.x + A.w + 16 - B.x) * k;
    await drag(canvasEl(), pb.x, pb.y, pb.x + gapTo, pb.y, 40);
    const gap = () => Math.round(gapBetween(doc().items[a], doc().items[b]));
    const together = () => pilesOf(Object.values(doc().items)).some((l) => l.length === 2 && l.every((p) => p.itemId === a || p.itemId === b));
    const joined = together() && gap() === 14;

    const lit = S().selection.join() === b;

    // pull it out again: well past the distance where the magnet lets go
    await frames(15);
    const pc = centre(b);
    await drag(canvasEl(), pc.x, pc.y, pc.x + 260, pc.y + 30, 60);
    const dist = gap();
    const apart = !together() && dist > 60;
    await wait(900);
    undo();
    const back = together();

    // and it glides there: where it's drawn, frame by frame
    const path = [stage.where(b)!.x], times = [0];
    for (let i = 0; i < 70; i++) { times.push(await new Promise<number>((r) => requestAnimationFrame(r))); await wait(0); path.push(stage.where(b)!.x); }
    const way = Math.abs(path[70] - path[0]);
    const hops = path.slice(1).map((x, i) => (Math.abs(x - path[i]) / Math.max(1, way)) * (i ? 16.7 / Math.max(8, times[i + 1] - times[i]) : 1)); // as if every frame took 1/60 s
    const biggest = Math.max(...hops);
    const smooth = way > 60 && biggest < 0.18 && hops[0] < 0.1 && Math.abs(stage.where(b)!.x - doc().items[b].x * stage.cam!.k - stage.cam!.x) < 1;

    // a plain click opens the picture full screen with nothing highlighted; another click, on it or beside it, goes back
    await frames(20);
    const pd = centre(b);
    at(canvasEl(), 'pointerdown', pd.x, pd.y);
    at(canvasEl(), 'pointerup', pd.x, pd.y);
    await wait(500);
    const opens = S().preview === b && !S().selection.length && seen('[data-preview] img');
    const away = async (sel: string) => {
      document.querySelector(sel)?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await wait(700);
      return !S().preview && !document.querySelector('[data-preview]');
    };
    const stays = ['Details (I)', 'Like', 'Crop'].every((n) => seen(`[aria-label="${n}"]`)) && !seen('[aria-label="Filter"]');
    let closes = await away('[data-preview] img');
    openImage(b);
    await wait(500);
    closes = (await away('[data-preview]')) && closes;

    // Cmd (Mac) or Ctrl (Windows) with the wheel zooms
    const k0 = stage.cam!.k;
    scrollZoom(canvasEl(), -60);
    await wait(400);
    const zooms = stage.cam!.k > k0 * 1.1;
    scrollZoom(canvasEl(), 60);
    await wait(400);

    // crop the picture that was just made, and take it back
    const made = Object.values(S().items).find((i) => i.name === 'Self-test.png')!.id;
    openImage(made);
    startCrop(made, null);
    useStore.setState({ crop: { x: 0.5, y: 0, w: 0.5, h: 1 } });
    await applyCrop();
    await wait(500);
    const shape = (id: string) => { const p = doc().items[id]; return p ? p.w / p.h : 0; };
    const cropped = S().items[made].w === 150 && S().items[made].h === 200 && Math.abs(shape(made) - 0.75) < 0.01 && document.querySelector<HTMLImageElement>('[data-preview] img')?.naturalWidth === 150;
    undo();
    await wait(500);
    const whole = S().items[made].w === 300 && Math.abs(shape(made) - 1.5) < 0.01;
    useStore.setState({ preview: null });
    await wait(400);

    // everything back into one pile, but only once it's confirmed
    askReset(() => {});
    const piles = () => pilesOf(shownItems(S()).map((i) => doc().items[i.id])).length;
    const asks = !!S().confirm && piles() > 1;
    S().confirm?.run();
    useStore.setState({ confirm: null });
    const one = asks && piles() === 1;

    // text
    key('t');
    await frames(6);
    at(canvasEl(), 'pointerdown', innerWidth / 2, innerHeight / 2 + 240);
    at(canvasEl(), 'pointerup', innerWidth / 2, innerHeight / 2 + 240);
    await frames(6);
    const tid = S().editing;
    const area = document.querySelector('textarea');
    if (area) {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(area, 'Hello');
      area.dispatchEvent(new Event('input', { bubbles: true }));
    }
    await frames(4);
    const bar = seen('[data-textbar]');
    useStore.setState({ editing: null });
    await frames(4);
    const wrote = !!tid && doc().texts[tid]?.text === 'Hello';

    // and it's all really saved: read it back from storage
    await flushSaves();
    await refreshItems();
    const disk = (await backend.init()).data.boardItems.find((p) => p.boardId === docKey(S().view) && p.itemId === b);
    const saved = Object.keys(S().items).length === n1 && !!disk && Math.abs(disk.x - doc().items[b].x) < 0.001;

    // out of a browser: what Chrome, Firefox and Safari each put on a drag, and pasted addresses, from a small website of the check's own
    const from = `http://127.0.0.1:${await invoke<number>('check_site')}`;
    const added: string[] = [];
    const brings = async (kind: 'drop' | 'paste', what: Record<string, string>, source: string) => {
      const had = new Set(Object.keys(S().items));
      const dt = new DataTransfer();
      for (const [type, v] of Object.entries(what)) dt.setData(type, v);
      const el = document.querySelector('[data-canvas="board"]')!;
      const o = { bubbles: true, cancelable: true, clientX: innerWidth / 2, clientY: innerHeight / 2 };
      if (kind === 'drop') el.dispatchEvent(new DragEvent('drop', { ...o, dataTransfer: dt }));
      else document.body.dispatchEvent(new ClipboardEvent('paste', { ...o, clipboardData: dt }));
      let fresh: string[] = [];
      for (let i = 0; i < 40 && !fresh.length; i++) { await wait(50); fresh = Object.keys(S().items).filter((x) => !had.has(x)); }
      added.push(...fresh);
      const i = S().items[fresh[0]];
      return fresh.length === 1 && i.w === 90 && i.h === 60 && i.sourceUrl === source && !!doc().items[i.id];
    };
    const pic = `${from}/pic.png`;
    const chrome = await brings('drop', { 'text/uri-list': pic, 'text/html': `<meta charset='utf-8'><img src="${pic}" alt="A picture"/>` }, pic);
    const firefox = await brings('drop', { 'text/x-moz-url': `${from}/empty\nA page`, 'text/uri-list': `${from}/empty`, 'text/html': `<a href="${from}/empty"><img srcset="${from}/gone.png 100w, ${from}/fussy.png 800w" src="${from}/gone.png"></a>` }, `${from}/fussy.png`);
    const safari = await brings('drop', { 'text/uri-list': pic, 'text/plain': pic }, pic);
    const pasted = (await brings('paste', { 'text/plain': pic }, pic)) && (await brings('paste', { 'text/plain': `${from}/page` }, `${pic}?a=1&b=2`));
    const none = !(await brings('drop', { 'text/plain': 'just some words' }, ''));
    await backend.deleteItems(added);
    await refreshItems();

    const all = { 'dragged from Chrome': chrome, 'dragged from Firefox': firefox, 'dragged from Safari': safari, 'pasted an address': pasted, 'words bring nothing': none && added.length === 5, imported: n1 === n0 + 1, 'drawn into the pile': joined, 'stays highlighted': lit, 'pulled out': apart, undone: back, 'glides smoothly': smooth, 'click opens full screen': opens, 'buttons stay in full screen': stays, 'another click goes back': closes, crops: cropped, 'crop undone': whole, 'reset makes one group': one, 'zooms with the wheel': zooms, 'text written': wrote, 'format bar': bar, saved };
    return [Object.values(all).every(Boolean), `${Object.entries(all).map(([n, v]) => `${n}: ${v ? 'yes' : 'NO'}`).join(', ')}; ${dist} px apart after pulling out; biggest step in one frame ${(biggest * 100).toFixed(1)}% of the way`];
  });

  await step('hud', async () => {
    // from a clean start, whatever the step before left behind
    useStore.setState({ preview: null, crop: null, confirm: null, menu: null });
    setView('inbox');
    setMode('canvas');
    await wait(500);
    const parts: Record<string, boolean> = sofar = { sidebar: seen('[data-hud="sidebar"]'), switcher: seen('[data-hud="switcher"]'), count: seen('[data-hud="count"]'), tools: seen('[data-hud="tools"]') };
    const lit = (el: HTMLCanvasElement | null) => {
      if (!el) return false;
      const t = document.createElement('canvas');
      t.width = t.height = 40;
      const g = t.getContext('2d')!;
      g.drawImage(el, 0, 0, 40, 40);
      const px = g.getImageData(0, 0, 40, 40).data;
      let n = 0;
      for (let i = 3; i < px.length; i += 4) if (px[i] > 10) n++;
      return n > 8;
    };
    stage.fit(); // the step before left it looking elsewhere
    await wait(900);
    parts['canvas drawn'] = lit(document.querySelector('[data-canvas="board"] canvas'));
    setMode('infinity');
    await frames(30);
    parts['infinity drawn'] = isWall(S()) && lit(document.querySelector('[data-canvas="wall"] canvas'));
    stage.cam!.zoomTo(innerWidth / 2, innerHeight / 2, 0.05);
    parts['infinity stops zooming out'] = stage.cam!.k === 1;
    const wall = document.querySelector('[data-canvas="wall"]')!;
    // the middle may be a gap, so try a few places
    for (let i = 0; i < 4 && !S().preview; i++) {
      const x = innerWidth / 2 + i * 40, y = innerHeight / 2 + i * 30;
      at(wall, 'pointerdown', x, y);
      at(wall, 'pointerup', x, y);
      await frames(2);
    }
    parts['18 samples on the board'] = ready;
    // in three rows or more of a window this size, at least ten others are in view
    const flew = S().flight?.near.length ?? 0;
    parts['every other image shoots away'] = !!S().preview && flew >= 10 && aloft.size === flew + 1 && S().flight!.near.some((n) => n.box.y < 150) && S().flight!.near.some((n) => n.box.y + n.box.h > innerHeight - 150);
    await wait(500);
    closeImage();
    await wait(600);
    parts['and come back'] = !document.querySelector('[data-preview]') && !aloft.size;
    const plan = planWall(shownItems(S()), RULES.wallRow, RULES.wallGap);
    parts[`no image near itself (closest ${Math.round(plan.closest)} px)`] = plan.closest > 100;
    setMode('grid');
    await frames(20);
    parts['grid drawn'] = seen('[data-id] img');
    const g0 = S().gridSize;
    scrollZoom(document.querySelector('[data-id]')!, -60);
    await frames(6);
    parts['grid zooms'] = S().gridSize > g0;
    useStore.setState({ gridSize: g0 });
    await frames(4);
    select([shownItems(S())[0].id]);
    useStore.setState({ inspector: true });
    await frames(10);
    const press = async (sel: string) => { document.querySelector<HTMLElement>(sel)?.click(); await frames(3); };
    parts['details panel'] = seen('[data-hud="inspector"] [data-field="title"]') && !!document.querySelector('[data-hud="inspector"] [data-dimensions]');
    {
      // writing a note; for several, a number and what they share
      const [a1, a2] = shownItems(S()).map((i) => i.id);
      patchItems([a1, a2], { notes: '' });
      await frames(4);
      await press('[data-hud="inspector"] [data-add="notes"]');
      const who = document.querySelector<HTMLTextAreaElement>('[data-hud="inspector"] textarea[data-field="notes"]');
      if (who) { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(who, 'Ana'); who.dispatchEvent(new Event('input', { bubbles: true })); who.blur(); }
      await frames(4);
      const wrote = S().items[a1].notes === 'Ana' && !document.querySelector('[data-hud="inspector"] [data-writing="author"], [data-hud="inspector"] [data-writing="location"], [data-hud="inspector"] [data-writing="context"]');
      select([a1, a2]);
      await frames(6);
      const count = document.querySelector('[data-hud="inspector"] [data-count]')?.textContent, mixed = document.querySelector('[data-hud="inspector"] [data-writing="notes"] [data-field="notes"]')?.textContent;
      patchItems([a1], { notes: '' });
      select([a1]);
      await frames(4);
      {
        const was = S().items[a1].colors;
        // our own loupe (the Mac app uses the Mac's, which only a person can click)
        const picking = addPickedColour(a1, true);
        await frames(3);
        const img = document.querySelector<HTMLElement>(`[data-id="${a1}"] img`), r = img?.getBoundingClientRect();
        const cover = document.querySelector<HTMLElement>('[data-sampler]');
        const loupe = !!cover && getComputedStyle(cover).cursor === 'none';
        if (cover && r) {
          const at = { bubbles: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
          cover.dispatchEvent(new PointerEvent('pointermove', at));
          await wait(400);
          cover.dispatchEvent(new MouseEvent('click', at));
        }
        await Promise.race([picking, wait(3000)]);
        await frames(4);
        const got = S().items[a1].colors.at(-1) ?? '';
        const one = /^#[0-9a-f]{6}$/.test(got) && S().items[a1].colors.length === was.length + 1 && !document.querySelector('[data-sampler]');
        const swatch = !!document.querySelector(`[data-hud="inspector"] [data-colour="${got}"]`);
        const swapped = loupe;
        patchItems([a1], { colors: was });
        await frames(2);
        parts['picks a colour off the screen for the palette'] = one && swapped && swatch;
        if (!parts['picks a colour off the screen for the palette']) parts[`palette: ${[one, loupe, swatch, got]}`] = true;
      }
      parts['details: a note, and several at once'] = wrote && count === '2' && mixed === 'Different for each';
      if (!parts['details: a note, and several at once']) parts[`details: ${[wrote, count, mixed]}`] = true;
    }

    // tags: several at once, and suggestions while typing one
    const [t0, t1, t2] = shownItems(S()).map((i) => i.id);
    patchItems([t0], { tags: ['Alpine', 'red'] });
    patchItems([t1], { tags: ['Alpine'] });
    await frames(4);
    const list = () => shownItems(S()).map((i) => i.id).sort().join();
    await press('[data-tag="Alpine"]');
    const first = list() === [t0, t1].sort().join();
    await press('[data-tag="red"]');
    const both = list() === t0;
    await press('[data-match]');
    parts['several tags at once'] = first && both && list() === [t0, t1].sort().join();
    useStore.setState({ tags: [], anyTag: false });
    await frames(4);
    document.querySelector('[data-tag="red"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true, altKey: true }));
    await frames(4);
    const hid = S().without.join() === 'red' && !list().split(',').includes(t0) && list().split(',').includes(t1) && !!document.querySelector('[data-tag="red"][data-out]');
    useStore.setState({ without: [], query: '-alpine' });
    await frames(4);
    const typedOut = !list().split(',').includes(t0) && !list().split(',').includes(t1);
    useStore.setState({ query: '@alpine' });
    await frames(4);
    const atOut = !list().split(',').includes(t0) && !list().split(',').includes(t1) && list().length > 0;
    useStore.setState({ query: '' });
    await press('[data-fold="section:tags"]');
    const folded = !document.querySelector('[data-tag="red"]');
    await press('[data-fold="section:tags"]');
    parts['tags can be left out, and the list folds'] = hid && typedOut && atOut && folded && !!document.querySelector('[data-tag="red"]');
    if (!parts['tags can be left out, and the list folds']) parts[`left out: ${[hid, typedOut, folded]}`] = true;
    select([t2]);
    await frames(4);
    await press('[data-hud="inspector"] [data-add="tags"]');
    const box = document.querySelector<HTMLInputElement>('[data-field="tag"]');
    if (box) {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(box, 'alp');
      box.dispatchEvent(new Event('input', { bubbles: true }));
    }
    await frames(4);
    const offered = [...document.querySelectorAll<HTMLElement>('[data-suggest]')].map((b) => b.dataset.suggest).join();
    await press('[data-suggest="Alpine"]');
    parts['suggests tags'] = offered === 'Alpine' && S().items[t2].tags.join() === 'Alpine';
    patchItems([t0, t1, t2], { tags: [] });

    {
      const named = [['#ffffff', 'white'], ['#e5484d', 'red'], ['#3e63dd', 'blue'], ['#f5e6c8', 'beige'], ['#2f7d32', 'green'], ['#151515', 'black'], ['#808080', 'grey'], ['#6b3e1f', 'brown']].every(([h, n]) => colourName(h) === n);
      const was = S().items[t2].colors;
      patchItems([t2], { colors: ['#f4f4f2', '#2f7d32', '#aaaaaa'] });
      await frames(4);
      const both = colourTags(S().items[t2]).join() === 'white,green';
      patchItems([t2], { colors: ['#2f7d32', '#2e7c31', '#3e63dd'] });
      await frames(2);
      const second = colourTags(S().items[t2]).join() === 'green,blue';
      patchItems([t2], { colors: ['#f4f4f2', '#2f7d32', '#aaaaaa'] });
      await frames(2);
      toggleTag('colour:green');
      await frames(4);
      const only = list().split(',').includes(t2) && shownItems(S()).every((i) => colourTags(i).includes('green'));
      const side = { sidebar: S().sidebar, autohide: S().autohide };
      useStore.setState({ sidebar: true, autohide: false });
      await frames(6);
      const chip = !!document.querySelector('[data-colour-tags] [data-tag="colour:green"][aria-pressed="true"]');
      document.querySelector<HTMLElement>('[data-fold="section:colours"]')?.click();
      await frames(4);
      const shut = !document.querySelector('[data-colour-tags]');
      document.querySelector<HTMLElement>('[data-fold="section:colours"]')?.click();
      await frames(4);
      const folds = shut && !!document.querySelector('[data-colour-tags]');
      useStore.setState({ ...side, tags: [], query: 'green' });
      await frames(4);
      const looked = list().split(',').includes(t2);
      {
        // lots of tags: three rows, faded, and a button for the rest
        const many = Object.values(S().items).filter((i) => !i.trashed).slice(0, 12).map((i) => i.id);
        many.forEach((id, n) => patchItems([id], { tags: [`many tag ${n}`, `another ${n}`] }));
        useStore.setState({ sidebar: true, autohide: false });
        await wait(300);
        const box = () => document.querySelector<HTMLElement>('[data-clamp="tags"] > div')!;
        const dbg = document.querySelectorAll('[data-clamp="tags"] [data-tag]').length;
        const chips = () => box()?.querySelectorAll('[data-tag]').length ?? 0;
        const short = chips() === 20 && !!document.querySelector('[data-more="tags"]');
        await press('[data-more="tags"]');
        const open = chips() === 24;
        await press('[data-more="tags"]');
        const back = chips() === 20;
        const findBox = document.querySelector<HTMLInputElement>('[data-tag-search]');
        if (findBox) { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(findBox, 'antr3'); findBox.dispatchEvent(new Event('input', { bubbles: true })); }
        await frames(4);
        const fuzzy = [...document.querySelectorAll<HTMLElement>('[data-clamp] [data-tag]')].map((b) => b.dataset.tag).join() === 'another 3';
        if (findBox) { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(findBox, ''); findBox.dispatchEvent(new Event('input', { bubbles: true })); }
        await frames(4);
        patchItems(many, { tags: [] });
        useStore.setState(side);
        await frames(4);
        parts['lots of tags fade, and show all'] = short && open && back && fuzzy;
        parts['finds a tag in the sidebar, loosely'] = fuzzy;
        if (!parts['lots of tags fade, and show all']) parts[`many tags: ${[short, open, back, dbg]}`] = true;
      }
      useStore.setState({ query: '' });
      patchItems([t2], { colors: was });
      await frames(4);
      parts['colour tags from the main colour'] = named && both && second && only && chip && looked && folds;
      if (!parts['colour tags from the main colour']) parts[`colour tags: ${[named, both, second, only, chip, looked, folds]}`] = true;
    }

    // tags for several images at once, from the right-click menu
    const item = (label: string) => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((b) => b.textContent === label);
    const put = async (box: HTMLInputElement | null, text: string, k: string) => {
      if (!box) return;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(box, text);
      box.dispatchEvent(new Event('input', { bubbles: true }));
      await frames(4);
      box.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
      await frames(4);
    };
    select([t0, t1]);
    await frames(4);
    document.querySelector(`[data-id="${t1}"]`)?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 500, clientY: 200 }));
    await frames(4);
    item('Add tag')?.click();
    await frames(4);
    const firstPick = document.querySelector<HTMLElement>('[data-tagmenu] [data-pick]')?.dataset.pick;
    await put(document.querySelector('[data-tagmenu] input'), 'Fresh', 'Enter');
    const given = [t0, t1].every((id) => S().items[id].tags.join() === 'fresh');
    await press('[data-pick="fresh"]');
    parts['tags several images from the menu'] = given && !!S().menu && [t0, t1].every((id) => !S().items[id].tags.length);
    useStore.setState({ menu: null });
    {
      // what's on them comes first
      patchItems([t1], { tags: ['zzz'] });
      patchItems([t2], { tags: ['aaa'] });
      await frames(4);
      openTags([t1]);
      await frames(4);
      const top = document.querySelector<HTMLElement>('[data-tagmenu] [data-pick]')?.dataset.pick;
      useStore.setState({ menu: null });
      patchItems([t1, t2], { tags: [] });
      parts['the tags on it come first'] = top === 'zzz';
      if (!parts['the tags on it come first']) parts[`first tag: ${[top, firstPick]}`] = true;
    }
    {
      // lots of boards: a box to find them in, with the ones it's on first; and a board's name as a tag
      const made = ['Pick one', 'Pick two', 'Pick three', 'Pick four', 'Pick five', 'Pick six'].map((n) => newBoard(null, n).id);
      addToBoard([t0], made[4]);
      await frames(4);
      select([t0]);
      await frames(4);
      openItemMenu(500, 200, [t0]);
      await frames(4);
      const labels = (S().menu?.entries ?? []).map((e) => ('label' in e ? e.label : '-')).join('/');
      item('Add to board')?.click();
      await frames(4);
      const top = document.querySelector<HTMLElement>('[data-boardmenu] [data-pick-board]')?.dataset.pickBoard;
      const box = document.querySelector<HTMLInputElement>('[data-boardmenu] input');
      if (box) { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(box, 'six'); box.dispatchEvent(new Event('input', { bubbles: true })); }
      await frames(4);
      const shown = [...document.querySelectorAll<HTMLElement>('[data-boardmenu] [data-pick-board]')].map((b) => b.dataset.pickBoard).join();
      await press('[data-pick-board="Pick six"]');
      const added = !!S().members[made[5]]?.includes(t0);
      useStore.setState({ menu: null });
      tagBoard(made[4]);
      const side = { sidebar: S().sidebar, autohide: S().autohide };
      useStore.setState({ sidebar: true, autohide: false });
      await frames(6);
      const tagged = S().items[t0].tags.includes('pick five') && !!document.querySelector('[data-board-tags] [data-tag="pick five"] [data-board-mark]');
      useStore.setState(side);
      patchItems([t0], { tags: [] });
      for (const b of made) removeBoard(b);
      await frames(4);
      parts['finds boards in the right-click menu'] = top === 'Pick five' && shown === 'Pick six' && added && tagged;
      if (!parts['finds boards in the right-click menu']) parts[`boards box: ${[top, shown, added, tagged, labels]}`] = true;
    }

    // searching: Tab keeps what was typed, as a tag or as words
    patchItems([t0, t1], { tags: ['meadow'] });
    dispatchEvent(new Event('mb-search'));
    await frames(6);
    const word = S().items[t0].name.split('.')[0].toLowerCase();
    await put(document.querySelector('[data-spot-input]'), 'mead', 'Tab');
    const tagged = S().tags.join() === 'meadow' && !S().query && list() === [t0, t1].sort().join();
    await put(document.querySelector('[data-spot-input]'), word, 'Tab');
    parts['search suggests tags, Tab adds more'] = tagged && S().terms.join() === word && !S().query && list() === t0;
    useStore.setState({ query: '', tags: [], terms: [] });
    useSpot.setState({ open: false });
    patchItems([t0, t1], { tags: [] });
    {
      // ⌘F: the search bar, tags kept and left out filter what's showing as they're chosen; Enter puts it away, the search top right brings it back
      const was = S().view;
      setView('all');
      patchItems([t0], { tags: ['meadow', 'dusk'] });
      patchItems([t1], { tags: ['meadow'] });
      await frames(4);
      key('f', { metaKey: isMac, ctrlKey: !isMac });
      await frames(6);
      const opened = !!document.querySelector('[data-spotlight]');
      await put(document.querySelector('[data-spot-input]'), 'mdw', 'Tab');
      const kept = !!document.querySelector('[data-spot-chip="meadow"]') && S().tags.join() === 'meadow' && shownItems(S()).length === 2, n1 = document.querySelector('[data-spot-count]')?.textContent;
      await put(document.querySelector('[data-spot-input]'), '@dsk', 'Tab');
      const left = !!document.querySelector('[data-spot-chip="dusk"][data-out]'), n2 = document.querySelector('[data-spot-count]')?.textContent;
      const live = S().without.join() === 'dusk' && shownItems(S()).map((i) => i.id).join() === t1 && !document.querySelector('[data-spot-results]');
      document.querySelector('[data-spot-input]')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await frames(6);
      const shown = live && S().tags.join() === 'meadow' && S().without.join() === 'dusk' && S().view === 'all' && !document.querySelector('[data-spotlight]') && shownItems(S()).map((i) => i.id).join() === t1
        && !!document.querySelector('[data-search] [data-chip="meadow"]') && !!document.querySelector('[data-search] [data-chip="dusk"][data-out]');
      document.querySelector<HTMLElement>('[data-search]')?.click();
      await frames(6);
      const back = !!document.querySelector('[data-spot-chip="meadow"]');
      document.querySelector<HTMLElement>('[data-spot-done]')?.click();
      await frames(4);
      useStore.setState({ query: '', tags: [], without: [], terms: [] });
      setView(was);
      patchItems([t0, t1], { tags: [] });
      await frames(6);
      parts['searches in a window of its own'] = opened && kept && n1 === '2 items' && left && n2 === '1 item' && shown && back;
      if (!parts['searches in a window of its own']) parts[`spotlight: ${[opened, kept, n1, left, n2, shown, back]}`] = true;
    }

    // the highlight colour
    useStore.setState({ configuring: 'appearance' });
    await frames(4);
    const dots = document.querySelectorAll<HTMLElement>('[data-setting="App colour"] button'), colours = dots.length;
    const shade = () => document.documentElement.style.getPropertyValue('--accent');
    const blue = shade();
    dots[3]?.click();
    await frames(3);
    useStore.setState({ configuring: null });
    parts['highlight colours'] = colours === 6 && blue === '#3b82f6' && shade() === '#8b5cf6' && S().accent === 'purple' && !S().menu;
    setAccent('blue');

    // the sidebar that hides itself
    const save = () => key('s', { metaKey: isMac, ctrlKey: !isMac });
    const side = () => seen('[data-hud="sidebar"]');
    save();
    await wait(600);
    const hidden = !side() && S().autohide;
    at(document.body, 'pointermove', 2, 300);
    await wait(600);
    const out = side();
    at(document.body, 'pointermove', 700, 300);
    await wait(1100);
    const back = !side();
    save();
    await wait(600);
    parts['sidebar hides itself'] = hidden && out && back && side() && !S().autohide;
    {
      // the sidebar button: in view or hiding by itself, never just off
      const both = () => `${S().sidebar}/${S().autohide}`;
      key('\\', { metaKey: isMac, ctrlKey: !isMac });
      await wait(300);
      const first = both();
      key('\\', { metaKey: isMac, ctrlKey: !isMac });
      await wait(300);
      parts['the sidebar stays or hides by itself'] = first === 'false/true' && both() === 'true/false';
      if (!parts['the sidebar stays or hides by itself']) parts[`sidebar: ${[first, both()]}`] = true;
    }

    // Settings
    const find = (name: string) => document.querySelector<HTMLElement>(`[data-settings] [data-setting="${name}"]`);
    const comma = () => key(',', { code: 'Comma', metaKey: isMac, ctrlKey: !isMac });
    comma();
    await frames(6);
    const pages = [...document.querySelectorAll<HTMLElement>('[data-page]')], opened = seen('[data-settings="general"]');
    let full = pages.length === 9;
    for (const p of pages) { p.click(); await frames(4); full &&= seen(`[data-settings="${p.dataset.page}"] section`); }
    await press('[data-page="appearance"]');
    find('Show file names')?.querySelector('button')?.click();
    await wait(300);
    const named = S().settings.names && seen('[data-caption]');
    setting({ theme: 'light' });
    await frames(6);
    const ground = () => getComputedStyle(document.body).backgroundColor, pale = ground();
    setting({ theme: 'dark' });
    await frames(6);
    setting({ theme: 'oled' });
    await frames(6);
    const black = ground();
    setting({ theme: 'dark' });
    await frames(6);
    parts['light mode and back'] = pale === 'rgb(244, 244, 245)' && black === 'rgb(0, 0, 0)' && ground() === 'rgb(30, 30, 30)' && !!find('Theme');
    if (!parts['light mode and back']) parts[`themes: ${[pale, black, ground()]}`] = true;
    await press('[data-page="about"]');
    {
      // a new version on offer: shown, and Later puts it away
      useUpdate.setState({ found: { version: '9.9.9', name: 'Silo_9.9.9_universal.app.tar.gz', size: 19e6, page: '' }, progress: null, error: null });
      await frames(4);
      const offer = document.querySelector('[data-update]')?.textContent ?? '';
      document.querySelector<HTMLElement>('[data-update-later]')?.click();
      await frames(4);
      parts['offers a new version'] = offer.includes('Silo 9.9.9 is out') && !!offer.match(/Update and restart/) && !document.querySelector('[data-update]') && useUpdate.getState().later === '9.9.9';
      useUpdate.setState({ later: null });
    }
    parts['about'] = !!document.querySelector('[data-made]')?.textContent?.startsWith('Made for the love♥') && !document.querySelector('[data-version]');
    await press('[data-page="shortcuts"]');
    await press('[data-shortcut="like"]');
    key('j');
    await frames(4);
    const recorded = S().settings.keys.like === 'j';
    await press('[data-shortcut="details"]');
    key('j');
    await frames(4);
    const taken = S().settings.keys.like === '' && S().settings.keys.details === 'j';
    key('Escape');
    await frames(4);
    const shut0 = !document.querySelector('[data-settings]'), had = S().inspector;
    key('j');
    const works = S().inspector !== had;
    key('j');
    setting({ names: false, keys: {} });
    parts['settings open and work'] = opened && full && named && shut0;
    parts['shortcuts can be changed'] = recorded && taken && works;

    // the tutorial: every step points at something, and it can be skipped
    startTour(-1);
    await wait(900);
    const choice = (name: string) => [...document.querySelectorAll<HTMLElement>('[data-welcome] button')].find((b) => b.textContent === name);
    const logo = document.querySelector<HTMLImageElement>('[data-welcome] img'), greeted = !!logo?.naturalWidth && seen('[data-welcome] h1');
    choice('Skip and start')?.click();
    await wait(600);
    const skipped = S().tour === null && !document.querySelector('[data-welcome], [data-tour]');
    startTour(-1);
    await wait(200);
    choice('Take a tour')?.click();
    await wait(900);
    parts['welcome'] = greeted && skipped && seen('[data-tour="0"]');
    const onward = () => [...document.querySelectorAll<HTMLElement>('[data-tour] button')].find((b) => ['Next', 'Done'].includes(b.textContent ?? ''));
    let points = 0, stepsSeen = 0, named3 = 0, plain3 = 0;
    for (let i = 0; i < 16 && S().tour !== null; i++) {
      stepsSeen++;
      const told = [...document.querySelectorAll('[data-tour] [data-told]')], bold = told.flatMap((p) => [...p.querySelectorAll('b')]);
      named3 += bold.length;
      plain3 += (told.map((p) => p.textContent).join(' ').match(/\b(Grid|Canvas|Infinity|Library)\b/g)?.length ?? 0) - bold.length;
      if ((document.querySelector<HTMLElement>('[data-tour] > div')?.offsetWidth ?? 0) > 20) points++;
      onward()?.click();
      await wait(450);
    }
    const done = S().tour === null && S().mode === 'grid';
    startTour();
    await wait(100);
    [...document.querySelectorAll<HTMLElement>('[data-tour] button')].find((b) => b.textContent === 'Skip')?.click();
    await frames(3);
    await wait(1500); // the panels it put away are back, and the images have settled
    parts['tutorial'] = stepsSeen === 11 && points === 11 && named3 === 4 && plain3 === 0 && done && !document.querySelector('[data-tour]');

    // the wiggle: tilted on the way, upright at the end
    const tilt = () => Math.max(0, ...[...document.querySelectorAll<HTMLElement>('[data-hud="grid"] [data-id]')].map((el) => Math.abs(+(el.style.transform.match(/rotate\(([-\d.e]+)rad/)?.[1] ?? 0))));
    const wiggles = async () => {
      const size = S().gridSize;
      useStore.setState({ gridSize: size * 1.8 });
      let most = 0;
      for (let i = 0; i < 40; i++) { await frames(1); most = Math.max(most, tilt()); }
      for (let i = 0; i < 60 && tilt(); i++) await wait(50);
      const rest = tilt();
      useStore.setState({ gridSize: size });
      await wait(900);
      return [most, rest];
    };
    const [lean, rest] = await wiggles();
    setting({ calm: true });
    const [none] = await wiggles();
    setting({ calm: false });
    if (!(lean > 0.001 && rest === 0 && none === 0)) parts[`wiggle: ${lean} ${rest} ${none}`] = true;
    parts['images wiggle and settle'] = lean > 0.001 && lean <= RULES.wiggleGrid * 1.6 && rest === 0 && none === 0;

    // the same file again, when only one is wanted; then the Trash, emptied with a right-click
    const speck = document.createElement('canvas');
    speck.width = 66; speck.height = 44;
    const file = await new Promise<Blob>((r) => speck.toBlob((x) => r(x!), 'image/png'));
    const total = Object.keys(S().items).length;
    setting({ duplicates: 'mine' });
    const [first1] = await importFiles([{ name: 'Once.png', data: file }]);
    await importFiles([{ name: 'Once more.png', data: file }]);
    for (let i = 0; i < 30; i++) await wait(50);
    parts['adds the same file once'] = Object.keys(S().items).length === total + 1;
    setting({ duplicates: 'both' });
    trash([first1.id]);
    await frames(4);
    const bin = document.querySelector('[data-hud="sidebar"] [data-drop="trash"]')!, at0 = bin.getBoundingClientRect();
    bin.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: at0.x + 40, clientY: at0.y + 10 }));
    await frames(4);
    item('Empty Bin…')?.click();
    await frames(4);
    const asked = !!S().confirm && !!S().items[first1.id];
    [...document.querySelectorAll<HTMLElement>('button')].find((b) => b.textContent === 'Empty Bin')?.click();
    await wait(300);
    parts['right-click empties the Bin'] = asked && !S().items[first1.id] && !(await backend.listItems()).some((i) => i.id === first1.id);

    // boards inside boards
    const pick = shownItems(S()).slice(0, 2).map((i) => i.id), [p0, p1] = pick;
    const outer = newBoard(null, 'Outer'), inner = newBoard(outer.id, 'Inner'), deep = newBoard(inner.id, 'Deep'), next = newBoard(null, 'Next');
    const on = (b: { id: string }) => [...(S().members[b.id] ?? [])].sort().join(), ids = (...l: string[]) => l.sort().join();
    const showing = () => ids(...shownItems(S()).map((i) => i.id));
    addToBoard([p0], inner.id);
    addToBoard([p1], deep.id);
    setView(`board:${outer.id}`);
    await frames(10);
    parts['shows its sub-boards\' images'] = showing() === ids(p0, p1) && on(outer) === '' && document.querySelectorAll('[data-hud="grid"] [data-id]').length === 2;
    useStore.setState({ sort: 'newest' });
    const newest = shownItems(S()).map((i) => i.id).join();
    useStore.setState({ sort: 'added', query: S().items[p1].name });
    const found = showing() === p1;
    useStore.setState({ query: '', ownOnly: true });
    parts['sorts and filters them'] = newest === [p1, p0].join() && found && showing() === '';
    useStore.setState({ ownOnly: false });

    const row = (b: { id: string }) => document.querySelector(`[data-drop="board:${b.id}"]`);
    const middle = (el: Element | null | undefined) => { const r = el!.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] as const; };
    await frames(4);
    const parent = (b: { id: string }) => S().boards.find((x) => x.id === b.id)!.parentId;
    await drag(row(next)!, ...middle(row(next)), ...middle(row(outer)));
    const went = parent(next) === outer.id && !!row(next);
    await drag(row(next)!, ...middle(row(next)), ...middle(document.querySelector('[data-out]')));
    const left = parent(next) === null;
    await drag(row(outer)!, ...middle(row(outer)), ...middle(row(inner))); // not into itself
    parts['boards drag into boards and out'] = went && left && parent(outer) === null && S().view === `board:${outer.id}`;
    const tile = document.querySelector(`[data-id="${p0}"]`)!;
    await drag(tile, ...middle(tile), ...middle(row(next)));
    const moved = on(next) === p0 && on(inner) === '' && showing() === p1;
    undo();
    parts['drags to another board'] = moved && on(next) === '' && on(inner) === p0;
    setMode('canvas');
    await wait(500);
    const c0 = centre(p0);
    await drag(canvasEl(), c0.x, c0.y, ...middle(row(next)));
    const movedToo = on(next) === p0 && on(inner) === '' && showing() === p1;
    undo();
    const spot = centre(p1);
    await drag(canvasEl(), spot.x, spot.y, ...middle(row(outer)));
    const up = on(outer) === p1 && on(deep) === '';
    undo();
    await flushSaves();
    const kept = (await backend.init()).data.boardItems.filter((p) => p.boardId === outer.id);
    parts['and from the canvas'] = movedToo && up && on(inner) === p0 && on(deep) === p1 && kept.length === 2 && kept.every(isGuest);

    // the same file, brought in twice, is shown once
    const same = document.createElement('canvas');
    same.width = 70; same.height = 40;
    const copy = await new Promise<Blob>((r) => same.toBlob((x) => r(x!), 'image/png'));
    const two = [...(await backend.importFile('Twin.png', copy)), ...(await backend.importFile('Twin again.png', copy))].map((i) => i.id);
    await refreshItems();
    addToBoard(two, deep.id);
    addToBoard([two[1]], outer.id);
    for (let i = 0; i < 40 && !S().prints[two[1]]; i++) await wait(50);
    const onceOnly = showing() === ids(p0, p1, two[1]);
    removeSelected([two[1]]);
    parts['shows the same file once'] = onceOnly && showing() === ids(p0, p1) && !on(deep).includes(two[0]);
    await backend.deleteItems(two);
    await refreshItems();

    const fold = () => (document.querySelector(`[data-fold="${outer.id}"]`) as HTMLElement).click();
    const wide = !!row(inner) && !!row(deep);
    setView(`board:${deep.id}`);
    fold();
    await frames(4);
    const shut = !row(inner) && !row(deep) && S().view === `board:${outer.id}`;
    fold();
    await frames(4);
    parts['boards collapse'] = wide && shut && !!row(inner) && !!row(deep);
    removeBoard(outer.id);
    removeBoard(next.id);
    useStore.setState({ view: 'inbox', selection: [] });
    setMode('grid');
    await frames(10);

    // another library: empty at first, with what's put in it kept to itself
    const home = S().info!.libraryPath, here = Object.keys(S().items).length, boards = S().boards.length;
    await createLibrary('Second / library');
    const other = S().info!.libraryPath;
    parts['new library starts empty'] = other !== home && !Object.keys(S().items).length && !S().boards.length && S().info!.libraries.length === 2 && S().info!.libraryName === 'Second / library';
    const dot = document.createElement('canvas');
    dot.width = dot.height = 60;
    const red = await new Promise<Blob>((r) => dot.toBlob((x) => r(x!), 'image/png'));
    arrive(await backend.importFile('Only here.png', red));
    await renameLibrary(S().info!.libraryPath, 'Renamed');
    await switchLibrary(home);
    await frames(20);
    parts['switches back'] = S().info!.libraryPath === home && S().info!.libraryName === 'My Library' && Object.keys(S().items).length === here && S().boards.length === boards && seen('[data-id] img');
    await switchLibrary(other);
    parts['each keeps its own images'] = Object.values(S().items).map((i) => i.name).join() === 'Only here.png' && S().info!.libraryName === 'Renamed';
    const counts = await backend.libraryCounts();
    parts['counts them'] = counts[other] === 1 && counts[home] === here;
    await forgetLibrary(other);
    parts['comes off the list'] = S().info!.libraryPath === home && S().info!.libraries.length === 1;
    await switchLibrary(other); // its folder is still there
    await deleteLibrary(other);
    const gone = await backend.openLibrary(other).then(() => false, () => true);
    parts['is deleted'] = gone && S().info!.libraryPath === home && S().info!.libraries.length === 1;
    // the person's own order in Grid
    const order = () => shownItems(S()).map((i) => i.id), square = (id: string) => document.querySelector<HTMLElement>(`[data-hud="grid"] [data-id="${id}"]`);
    setMode('grid');
    setView('all');
    useStore.setState({ sort: 'manual', inspector: false });
    await wait(900);
    const listed = order(), mover = listed[0];
    await drag(square(mover)!, ...middle(square(mover)), ...middle(square(listed[3])));
    await wait(400);
    const shifted = order(), stored1 = (await backend.reload()).orders?.['@all'] ?? [];
    const moved1 = shifted.indexOf(mover) >= 2 && shifted.length === listed.length && shifted.filter((x) => x !== mover).join() === listed.slice(1).join() && stored1.join() === shifted.join();
    undo();
    await wait(300);
    parts['images move around in Grid'] = moved1 && order().join() === listed.join() && !document.querySelector('[data-held]');

    // a PDF, a video and a GIF
    const point = (el: Element | null, type: string) => { const [x, y] = middle(el); at(el!, type, x, y, { buttons: 0 }); };
    await importFiles([{ name: 'Guide.pdf', data: pdf() }, { name: 'Clip.mp4', data: clip() }, { name: 'Spin.gif', data: spin() }]);
    await wait(900);
    const added = (n: string) => Object.values(S().items).find((i) => i.name.startsWith(n))!;
    const book = added('Guide'), movie = added('Clip'), turn = () => S().items[book.id];
    const face = () => square(book.id)?.querySelector('img');
    for (let i = 0; i < 40 && !face()?.naturalWidth; i++) await wait(50);
    const bookIn = book?.pages === 3 && book.page === 1 && book.h > book.w && (face()?.naturalHeight ?? 0) > (face()?.naturalWidth ?? 1);
    point(square(book.id), 'pointerover');
    await wait(200);
    const next1 = square(book.id)?.querySelector<HTMLElement>('[data-paging] [title="Next page"], [data-paging] button');
    document.querySelector<HTMLElement>('[data-paging] [title="Choose a page"]')?.click();
    const thumbs = () => [...document.querySelectorAll<HTMLCanvasElement>('[data-page-thumb] canvas')];
    for (let i = 0; i < 60 && !(thumbs().length === 3 && thumbs().every((c) => c.width !== 80)); i++) await wait(50);
    const listing = document.querySelectorAll('[data-page-thumb]').length === 3 && [...document.querySelectorAll<HTMLCanvasElement>('[data-page-thumb] canvas')].every((c) => c.width !== 80);
    document.querySelector<HTMLElement>('[data-page-thumb="2"]')?.click();
    for (let i = 0; i < 40 && turn().page !== 2; i++) await wait(50);
    for (let i = 0; i < 60 && !((face()?.naturalWidth ?? 0) > (face()?.naturalHeight ?? 0)); i++) await wait(50);
    const flat = turn().page === 2 && turn().w > turn().h && (face()?.naturalWidth ?? 0) > (face()?.naturalHeight ?? 1) && (await backend.listItems()).find((i) => i.id === book.id)?.page === 2;
    if (!(bookIn && next1 && listing && flat)) parts[`PDF: ${bookIn} ${!!next1} ${listing} ${[turn().page, turn().w, turn().h, face()?.naturalWidth, face()?.naturalHeight]}`] = true;
    parts['PDF: pages to choose from'] = bookIn && !!next1 && listing && flat;
    await showPage(book.id, 1);
    openImage(book.id);
    await wait(1000);
    const onSheet = (n: number) => !!document.querySelector(`[data-sheet="${n}"] canvas`);
    const first2 = onSheet(1) && seen('[data-page-bar]');
    key('ArrowRight');
    await wait(700);
    const second2 = onSheet(2);
    key('End', { code: 'End' });
    await wait(700);
    const third2 = onSheet(3) && S().preview === book.id && turn().page === 1;
    closeImage();
    await wait(700);
    parts['PDF: pages turn in full screen'] = first2 && second2 && third2;

    point(square(movie.id), 'pointerover');
    await wait(900);
    const small1 = square(movie.id)?.querySelector('video'), playing = !!small1 && small1.currentTime > 0 && small1.videoWidth === 160;
    openImage(movie.id);
    await wait(1200);
    const big = document.querySelector<HTMLVideoElement>('[data-preview] video'), plays = !!big && !big.paused && big.currentTime > 0 && big.muted;
    closeImage();
    await wait(600);
    parts['video plays'] = movie?.duration! > 1.5 && playing && plays;
    const gif1 = added('Spin');
    point(square(gif1.id), 'pointerover');
    await wait(150);
    const spins = square(gif1.id)?.querySelector('img')?.src === backend.url(gif1.id, 'full');
    setMode('canvas');
    await wait(500);
    stage.fit();
    await wait(900);
    const over = async (id: string) => { const r = stage.where(id)!; at(canvasEl(), 'pointermove', r.x + r.w / 2, r.y + r.h / 2, { buttons: 0 }); await wait(400); return document.querySelector(`[data-hovering="${id}"]`); };
    parts['and in Canvas'] = spins && !!(await over(movie.id))?.querySelector('video') && !!(await over(gif1.id))?.querySelector('img') && !!(await over(book.id))?.querySelector('[data-paging]');

    // where it was zoomed to, after it's been closed
    stage.cam!.zoomTo(700, 500, 1.7);
    await frames(3);
    const spot1 = stage.cam!.toWorld(700, 500);
    setMode('grid');
    dropCameras();
    await wait(200);
    setMode('canvas');
    await wait(400);
    const spot2 = stage.cam!.toWorld(700, 500);
    parts['remembers the zoom'] = Math.abs(stage.cam!.k - 1.7) < 0.01 && Math.hypot(spot1.x - spot2.x, spot1.y - spot2.y) < 2;
    setMode('grid');
    wipe([book.id, movie.id, gif1.id]);

    // tags from what the Mac sees in an image, and back
    if (isMac) {
      const two = shownItems(S()).filter((i) => !i.tags.length && ['Wall clock.png', 'Record player.png'].includes(i.name)).map((i) => i.id);
      await autoTag(two);
      const got1 = two.flatMap((id) => S().items[id].tags);
      undo();
      if (two.length < 2 || !got1.length) parts[`tags: ${two.length} ${got1}`] = true;
      parts['tags by themselves'] = two.length === 2 && got1.length > 1 && got1.every((t) => t === t.toLowerCase()) && two.every((id) => !S().items[id].tags.length);
    }

    // a file that isn't there any more, and is again
    {
      const id = shownItems(S())[0].id, lose = () => useStore.setState((s) => ({ items: { ...s.items, [id]: { ...s.items[id], missing: true } } }));
      setMode('grid');
      lose();
      await frames(6);
      const tile = document.querySelector(`[data-hud="grid"] [data-id="${id}"]`), told = !!tile?.querySelector('[data-missing]') && !!tile.querySelector('img');
      tile?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 400, clientY: 200 }));
      await frames(4);
      const offered = [...document.querySelectorAll('[role="menuitem"]')].some((b) => b.textContent === 'Find missing file…');
      useStore.setState({ menu: null });
      const only = (() => { useStore.setState({ kind: 'missing' }); const n = shownItems(S()).length; useStore.setState({ kind: 'all' }); return n === 1; })();
      openImage(id);
      await wait(300);
      lose();
      await frames(6);
      const note = !!document.querySelector('[data-preview] [data-missing-note]');
      await checkMissing();
      await frames(6);
      const found = !S().items[id].missing && !document.querySelector('[data-missing-note]');
      closeImage();
      await wait(700);
      parts['missing files: told, and found again'] = told && offered && only && note && found;
      if (!parts['missing files: told, and found again']) parts[`missing: ${[told, offered, only, note, found]}`] = true;

      // full screen: actual size, and back
      openImage(shownItems(S())[1].id);
      await wait(900);
      const pic = () => Math.round(document.querySelector('[data-preview] img[draggable="false"]')!.getBoundingClientRect().width), i1 = S().items[S().preview!];
      const w1 = pic(), b1 = document.querySelector<HTMLElement>('[data-fit]')?.textContent;
      await press('[data-fit]');
      await wait(900);
      const w2 = pic(), b2 = document.querySelector<HTMLElement>('[data-fit]')?.textContent;
      await press('[data-fit]');
      await wait(900);
      const w3 = pic();
      parts['full screen: actual size and fit'] = b1 === 'Actual size' && b2 === 'Fit to screen' && Math.abs(w2 - i1.w) < 3 && Math.abs(w1 - w3) < 3 && Math.abs(w1 - w2) > 10 && !!S().preview;
      if (!parts['full screen: actual size and fit']) parts[`fit: ${[b1, b2, w1, w2, w3, i1.w]}`] = true;
      {
        // drawing on it: inks, clearing, and nothing left after stopping
        const stroke = async (x0: number, y0: number) => {
          const pad = document.querySelector('[data-sketch-pad]');
          if (!pad) return;
          const ev = (type: string, x: number, y: number) => pad.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, pointerId: 1, clientX: x, clientY: y }));
          ev('pointerdown', x0, y0);
          for (let k = 1; k <= 6; k++) ev('pointermove', x0 + k * 12, y0 + k * 6);
          ev('pointerup', x0 + 72, y0 + 36);
          await frames(3);
        };
        const lines = () => [...document.querySelectorAll<SVGPathElement>('[data-sketch] path')];
        const r = document.querySelector('[data-preview] img[draggable="false"]')!.getBoundingClientRect(), cx = r.left + r.width / 3, cy = r.top + r.height / 3;
        await press('[data-draw]');
        const pad = !!document.querySelector('[data-sketch-pad]') && !!document.querySelector('[data-sketch-tools]');
        await stroke(cx, cy);
        const drew = lines().length === 1 && lines()[0].getAttribute('stroke') === '#ff453a' && !!S().preview;
        await press('[data-ink="#ffd60a"]');
        await stroke(cx, cy + 40);
        const yellow = lines().length === 2 && lines()[1].getAttribute('stroke') === '#ffd60a';
        await press('[data-ink="#000000"]');
        await stroke(cx, cy + 80);
        const black = lines().length === 3 && lines()[2].getAttribute('stroke') === '#000000';
        await press('[data-clear]');
        const cleared = lines().length === 0;
        await stroke(cx, cy);
        await press('[data-draw]');
        const wiped = lines().length === 0 && !document.querySelector('[data-sketch-pad]') && !!S().preview;
        parts['draws in full screen, and wipes it'] = pad && drew && yellow && black && cleared && wiped;
        if (!parts['draws in full screen, and wipes it']) parts[`drawing: ${[pad, drew, yellow, black, cleared, wiped]}`] = true;
      }
      closeImage();
      await wait(700);

      // a YouTube video plays in full screen
      const tubeId = shownItems(S())[2].id;
      useStore.setState((s) => ({ items: { ...s.items, [tubeId]: { ...s.items[tubeId], embed: 'youtube:aqz-KE-bpKQ' } } }));
      await frames(4);
      const marked = !!document.querySelector(`[data-hud="grid"] [data-id="${tubeId}"] [data-badge]`), asVideo = (() => { useStore.setState({ kind: 'videos' }); const n = shownItems(S()).some((i) => i.id === tubeId); useStore.setState({ kind: 'all' }); return n; })();
      openImage(tubeId);
      await wait(700);
      const frame = document.querySelector<HTMLIFrameElement>('[data-preview] iframe[data-tube]');
      parts['YouTube plays in full screen'] = marked && asVideo && !!frame?.src.match(/^http:\/\/127\.0\.0\.1:\d+\/youtube\/aqz-KE-bpKQ$/) && !document.querySelector('[data-fit]');
      if (!parts['YouTube plays in full screen']) parts[`tube: ${[marked, asVideo, frame?.src]}`] = true;
      closeImage();
      await wait(700);
      useStore.setState((s) => ({ items: { ...s.items, [tubeId]: { ...s.items[tubeId], embed: '' } } }));
    }

    // a source address is a link, with a pencil to change it
    {
      const id = shownItems(S())[3].id;
      setMode('grid');
      patchItems([id], { sourceUrl: 'https://example.com/poster' });
      select([id]);
      useStore.setState({ inspector: true });
      await frames(6);
      const link = document.querySelector('[data-field="source-link"] button')?.textContent;
      await press('[data-edit-source]');
      const field = document.querySelector<HTMLInputElement>('[data-field="source"]'), editing = field?.value === 'https://example.com/poster' && document.activeElement === field;
      field?.blur();
      await frames(4);
      parts['source links, and can be edited'] = link === 'example.com/poster' && editing && !!document.querySelector('[data-field="source-link"]');
      if (!parts['source links, and can be edited']) parts[`source: ${[link, editing]}`] = true;
      patchItems([id], { sourceUrl: '' });
      select([]);
    }

    // tags renamed, combined and deleted everywhere
    {
      const [u, v, w] = shownItems(S()).filter((i) => !i.tags.length).slice(0, 3).map((i) => i.id), tagsOf = () => [u, v, w].map((id) => S().items[id].tags.join('+')).join(' ');
      patchItems([u, v], { tags: ['zig'] });
      patchItems([w], { tags: ['zag', 'zig'] });
      configure('tags');
      await frames(6);
      const typeName = async (to: string) => {
        await press('[data-tag-row="zig"] [data-rename]');
        const field = document.querySelector<HTMLInputElement>('[data-tag-row="zig"] input[aria-label="New name"]');
        if (field) { field.value = to; field.blur(); }
        await frames(6);
      };
      await typeName('#Zed');
      const told = [tagsOf()];
      undo();
      await frames(4);
      await typeName('zag');
      S().confirm?.run();
      useStore.setState({ confirm: null });
      await frames(4);
      told.push(tagsOf());
      await press('[data-tag-row="zag"] [data-delete]');
      const question = S().confirm?.body ?? '';
      S().confirm?.run();
      useStore.setState({ confirm: null });
      await frames(4);
      told.push(tagsOf());
      undo();
      told.push(tagsOf());
      patchItems([u, v, w], { tags: [] });
      const right = told.join(', ') === 'zed zed zag+zed, zag zag zag,   , zag zag zag' && question.startsWith('It comes off 3 images');
      if (!right) parts[`tags page: ${told.join(', ')} | ${question}`] = true;
      parts['tags managed in settings'] = right;
      configure(null);
      await frames(4);
    }

    // putting one setting back
    setting({ corner: 20 });
    configure('appearance');
    await wait(150);
    const undoIt = find('Corner radius')?.querySelector<HTMLElement>('[data-reset]'), alone = document.querySelectorAll('[data-settings] [data-reset]').length === 1;
    undoIt?.click();
    await wait(150);
    parts['settings reset one by one'] = alone && S().settings.corner === 7 && !document.querySelector('[data-settings] [data-reset]');
    configure('mcp');
    await wait(300);
    find('Let assistants use your library')?.querySelector<HTMLElement>('[role="switch"]')?.click();
    await wait(300);
    const let1 = await backend.assistants();
    find('Let assistants use your library')?.querySelector<HTMLElement>('[data-reset]')?.click();
    await wait(300);
    parts['assistants only when allowed'] = let1.on && !let1.change && !(await backend.assistants()).on;
    {
      // emptying the Bin: originals in linked folders go to the computer's Bin too, unless that's switched off
      const x = shownItems(S())[3].id, was = S().items[x].storage;
      useStore.setState((st) => ({ items: { ...st.items, [x]: { ...st.items[x], storage: 'linked' } } }));
      trash([x]);
      await frames(4);
      emptyTrash();
      const on = S().confirm?.body ?? '';
      useStore.setState({ confirm: null });
      setting({ binOriginals: false });
      emptyTrash();
      const off = S().confirm?.body ?? '';
      useStore.setState({ confirm: null });
      setting({ binOriginals: true });
      trash([x], false);
      useStore.setState((st) => ({ items: { ...st.items, [x]: { ...st.items[x], storage: was } } }));
      await frames(4);
      parts['emptying the Bin deletes originals too'] = String(on).includes('moved to your computer’s Bin') && String(off).includes('left alone') && !S().items[x].trashed;
      if (!parts['emptying the Bin deletes originals too']) parts[`bin: ${[String(on).slice(-50), String(off).slice(-30)]}`] = true;
    }
    {
      // how they tag: a preset, kept, and back to nothing
      document.querySelector<HTMLElement>('[data-guide="Graphic design"]')?.click();
      await wait(900);
      const kept = (await backend.assistants()).guide;
      const shown = document.querySelector<HTMLTextAreaElement>('[data-tag-guide]')?.value ?? '';
      await backend.setTagGuide('');
      parts['assistants tag the way you ask'] = kept.startsWith('Tag for a graphic designer') && shown === kept && (await backend.assistants()).guide === '';
      if (!parts['assistants tag the way you ask']) parts[`guide: ${[kept.slice(0, 20), shown.slice(0, 20)]}`] = true;
    }
    configure(null);
    return [Object.values(parts).every(Boolean), Object.entries(parts).map(([n, v]) => `${n}: ${v ? 'yes' : 'NO'}`).join(', ') + (strays ? `; left out ${strays} real mouse or key movements` : '')];
  });

  await backend.finishSelfTest({ version: 1, steps });
}

/** `--view web --self-test`: the libraries of the version that runs as a web page. */
export async function runWebCheck() {
  const S = () => useStore.getState(), names = () => S().info!.libraries.map((l) => l.name).join();
  const parts: Record<string, boolean> = {};
  const home = S().info!.libraryPath, count = Object.keys(S().items).length;
  try {
    await wait(500);
    document.querySelector<HTMLElement>('[data-library]')?.click();
    await frames(3);
    const menu = [...document.querySelectorAll('[role="menuitem"]')].map((m) => m.textContent);
    useStore.setState({ menu: null });
    parts['in the menu'] = ['My Library', 'New library…', 'Import a library…', 'Edit libraries…'].every((n) => menu.includes(n));
    await createLibrary('Second');
    parts['starts empty'] = S().info!.libraryName === 'Second' && !Object.keys(S().items).length && names() === 'My Library,Second';
    await renameLibrary(S().info!.libraryPath, 'Renamed');
    await switchLibrary(home);
    parts['switches back'] = count > 0 && Object.keys(S().items).length === count && S().boards.length > 0;

    // a folder of images, as if it had been chosen in the file window
    const c = document.createElement('canvas');
    c.width = c.height = 50;
    const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/png'));
    const file = (path: string) => Object.defineProperty(new File([blob], path.split('/').pop()!, { type: 'image/png' }), 'webkitRelativePath', { value: path });
    const click = HTMLInputElement.prototype.click;
    HTMLInputElement.prototype.click = function () {
      Object.defineProperty(this, 'files', { value: ['Holiday/a.png', 'Holiday/assets/b.png', 'Holiday/.thumbnails/c.png'].map(file) });
      this.onchange?.(new Event('change'));
    };
    await findLibrary();
    HTMLInputElement.prototype.click = click;
    parts['imports a folder'] = S().info!.libraryName === 'Holiday' && Object.values(S().items).map((i) => i.name).sort().join() === 'a.png,b.png';
    await wait(400);

    const again = await backend.init(); // as after closing and opening it again
    parts['is remembered'] = again.libraryName === 'Holiday' && again.libraries.map((l) => l.name).join() === 'My Library,Renamed,Holiday' && again.data.items.length === 2;
    await deleteLibrary(S().info!.libraryPath);
    parts['goes away'] = S().info!.libraryPath === home && names() === 'My Library,Renamed' && Object.keys(S().items).length === count;
  } catch (e) { parts[`stopped: ${e instanceof Error ? e.message : String(e)}`] = false; }
  await backend.finishSelfTest({ version: 1, steps: [{ step: 'libraries', passed: Object.values(parts).every(Boolean), detail: Object.entries(parts).map(([n, v]) => `${n}: ${v ? 'yes' : 'NO'}`).join(', ') }] });
}
