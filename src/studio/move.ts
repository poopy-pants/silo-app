/**
 * Moving things between the canvas and its folders: let go on a folder, dragged out again onto the path at the top,
 * sent somewhere from the bar, or cut and pasted. However it's done, what's moved keeps its layout and stays itself.
 */
import { copiedAs } from './codes';
import { say, useStore } from '../store';
import { curveOf } from './arrows';
import { onFrame } from './Canvas';
import { cloned, fresh, GAP, insides, placed, shifted, union, within, type Doc, type El, type Rect } from './model';
import { nearestFree } from './snap';
import { commit, outOfGrids, rejoin, topZ, useStudio } from './state';

type P = { x: number; y: number };
const START = { x: 120, y: 110, k: 1 };

/** A place's name: the top of a workspace is its canvas. */
export const placeName = (d: Doc, space: string) => (d.spaces[space]?.parent ? d.spaces[space].name || 'Folder' : 'Canvas');

/** Those that can go there: not locked, not already carried by what they're in, and never a folder into itself. */
export function movable(d: Doc, ids: string[], to: string) {
  const all = new Set(ids);
  return ids.filter((id) => {
    const e = d.els[id];
    return e && !e.locked && !(e.in && all.has(e.in)) && !(e.kind === 'folder' && e.open && within(d, e.open).spaces.includes(to));
  });
}

/** The folder at this point, the one on top if there are two. In a grid only its middle counts, so things can still go beside it. */
export function folderAt(d: Doc, space: string, p: P, rs: Record<string, Rect>, not?: Set<string>) {
  return Object.values(d.els).filter((e) => {
    const r = rs[e.id];
    if (e.kind !== 'folder' || !e.open || e.space !== space || !r || not?.has(e.id)) return false;
    const m = e.in ? 0.2 : 0;
    return p.x >= r.x + r.w * m && p.x <= r.x + r.w * (1 - m) && p.y >= r.y + r.h * m && p.y <= r.y + r.h * (1 - m);
  }).sort((a, b) => b.z - a.z)[0] ?? null;
}

/** The middle of what's in view in a space, or what was last time. */
function middleOf(space: string): P {
  const s = useStudio.getState(), c = space === s.space ? s.cam : s.doc.spaces[space]?.cam ?? START;
  return { x: (innerWidth / 2 - c.x) / c.k, y: ((innerHeight - 48) / 2 - c.y) / c.k };
}

/**
 * These in another space, laid out as they were, at the free place nearest to a point (or to the middle of the view there).
 * A frame brings what lies on it, a folder all that's inside, and arrows come along when both their ends do.
 * `alone`: just these, for copies, which still lie right over what they were copied from.
 */
export function moved(d: Doc, wanted: string[], to: string, at?: P, alone = false): { doc: Doc; made: string[] } | null {
  const ids = movable(d, wanted, to);
  if (!ids.length || !d.spaces[to]) return null;
  const from = d.els[ids[0]].space, rs = placed(d.els, from);
  if (!alone) for (const f of ids.filter((id) => d.els[id].kind === 'frame')) for (const id of movable(d, onFrame(d, f, rs), to)) if (!ids.includes(id)) ids.push(id);
  const els = { ...d.els }, spaces = { ...d.spaces };
  const carried = new Set(ids.flatMap((id) => [id, ...insides(els, id)]));
  // out of their grids and stacks first; a picture is its own shape again, not the cell's
  const leaving = ids.filter((id) => els[id].in);
  outOfGrids(els, leaving);
  for (const id of leaving) {
    const e = els[id], r = rs[id], it = e.kind === 'image' && e.item ? useStore.getState().items[e.item] : undefined;
    if (r) els[id] = { ...e, x: r.x, y: r.y, w: Math.round(r.w), h: it?.w ? Math.round(r.w * (it.h / it.w)) : Math.round(r.h), ...(it ? { crop: undefined } : {}) };
  }
  // arrows: along with both their ends; from here to what's gone, to the folder it went into, if that's here
  const folder = Object.values(els).find((e) => e.kind === 'folder' && e.open === to && e.space === from);
  for (const a of Object.values(els)) {
    if (a.kind !== 'arrow' || a.space !== from || a.locked) continue;
    const s = a.from?.el, e = a.to?.el, ins = !!s && carried.has(s), ine = !!e && carried.has(e);
    if (!ids.includes(a.id)) { if ((ins || ine) && (ins || !s) && (ine || !e)) ids.push(a.id); continue; }
    // one that was chosen itself, with an end on something that stays: that end comes loose
    const c = curveOf(d.els[a.id], rs);
    els[a.id] = { ...a, from: s && !ins ? { x: c.s.x, y: c.s.y } : a.from, to: e && !ine ? { x: c.e.x, y: c.e.y } : a.to };
  }
  const left = [...carried].filter((id) => els[id]?.kind !== 'arrow');
  if (folder) { const stay = Object.fromEntries(ids.filter((id) => els[id].kind === 'arrow').map((id) => [id, els[id]])); for (const id in stay) delete els[id]; rejoin(els, left, folder.id); Object.assign(els, stay); }
  else if (from !== to) for (const a of Object.values(els)) if (a.kind === 'arrow' && a.space === from && !ids.includes(a.id) && (carried.has(a.from?.el ?? '') || carried.has(a.to?.el ?? ''))) delete els[a.id];

  // where they'll lie there
  const mine = new Set(ids), size = (id: string): Rect => { const g = els[id].kind === 'grid' ? rs[id] : undefined; return g ?? els[id]; };
  const boxes = ids.map((id) => { const e = els[id]; if (e.kind !== 'arrow') return size(id); const c = curveOf(e, rs); return { x: Math.min(c.s.x, c.e.x), y: Math.min(c.s.y, c.e.y), w: Math.abs(c.s.x - c.e.x), h: Math.abs(c.s.y - c.e.y) }; });
  const box = union(boxes)!, mid = at ?? middleOf(to);
  const taken = Object.entries(placed(els, to)).filter(([id]) => !mine.has(id) && !carried.has(id) && els[id].kind !== 'frame').map(([, r]) => r);
  const spot = nearestFree({ ...box, x: mid.x - box.w / 2, y: mid.y - box.h / 2 }, taken), dx = Math.round(spot.x - box.x), dy = Math.round(spot.y - box.y);
  let z = topZ({ ...d, els }, to), low = Math.min(0, ...Object.values(els).filter((e) => e.space === to).map((e) => e.z)) - ids.length - 1;
  for (const id of [...ids].sort((a, b) => els[a].z - els[b].z)) {
    const e = shifted(els[id], dx, dy);
    els[id] = { ...e, space: to, z: e.kind === 'frame' ? low++ : z++ };
    for (const k of insides(els, id)) els[k] = { ...els[k], space: to };
    if (e.kind === 'folder' && e.open && spaces[e.open]) spaces[e.open] = { ...spaces[e.open], parent: to };
  }
  // one left alone on either side isn't a group any more
  const groups = new Map<string, string[]>();
  for (const e of Object.values(els)) if (e.group) groups.set(`${e.space}|${e.group}`, [...(groups.get(`${e.space}|${e.group}`) ?? []), e.id]);
  for (const [k, g] of groups) if (g.length === 1 && (k.startsWith(`${from}|`) || k.startsWith(`${to}|`))) els[g[0]] = { ...els[g[0]], group: undefined };
  return { doc: { ...d, els, spaces }, made: ids };
}

const things = (n: number) => (n === 1 ? 'Moved' : `Moved ${n} things`);
/** Moves these there and says so. Out of a folder they land beside it; into one, it's what's chosen after. */
/** `d`: the canvas with whatever else the drag changed. */
export function moveTo(ids: string[], to: string, d = useStudio.getState().doc) {
  const s = useStudio.getState();
  if (to === s.space) return;
  const rs = placed(d.els, to), box = union(ids.map((id) => placed(d.els, s.space)[id]).filter(Boolean));
  // the folder there that this is in, however far down
  let sp = s.space;
  while (d.spaces[sp]?.parent && d.spaces[sp].parent !== to) sp = d.spaces[sp].parent!;
  const door = d.spaces[sp]?.parent === to ? Object.values(d.els).find((e) => e.open === sp) : undefined, r = door && rs[door.id];
  const got = moved(d, ids, to, r && box ? { x: r.x + r.w + GAP * 2 + box.w / 2, y: r.y + box.h / 2 } : undefined);
  if (!got) return say(ids.every((id) => d.els[id]?.locked) ? 'That’s locked in place. Unlock it first.' : 'A folder can’t go inside itself.');
  const into = Object.values(got.doc.els).find((e) => e.open === to && e.space === s.space);
  commit(got.doc, { selection: into ? [into.id] : [], editing: null });
  say(`${things(movable(d, ids, to).filter((id) => d.els[id].kind !== 'arrow').length)} to ${placeName(d, to) === 'Canvas' ? 'the canvas' : `“${placeName(d, to)}”`}`);
}

/** A new folder where these are, with them in it, its name ready to type. */
export function intoNewFolder(ids: string[]) {
  const s = useStudio.getState(), d = s.doc, go = movable(d, ids, s.space), box = union(go.map((id) => placed(d.els, s.space)[id]).filter(Boolean));
  if (!go.length || !box) return;
  const f: El = { ...fresh('folder', s.space, 0, 0, topZ(d, s.space)) }, open = `${f.id}s`;
  f.open = open; f.x = Math.round(box.x + (box.w - f.w) / 2); f.y = Math.round(box.y + (box.h - f.h) / 2);
  const got = moved({ ...d, spaces: { ...d.spaces, [open]: { id: open, name: f.text!, parent: s.space } }, els: { ...d.els, [f.id]: f } }, go, open);
  if (!got) return;
  const at = nearestFree(f, Object.entries(placed(got.doc.els, s.space)).filter(([id]) => id !== f.id && got.doc.els[id].kind !== 'frame').map(([, r]) => r));
  got.doc.els[f.id] = { ...got.doc.els[f.id], x: Math.round(at.x), y: Math.round(at.y) };
  commit(got.doc, { selection: [f.id], editing: f.id });
}

// ---------------------------------------------------------------- cut, copy and paste

/** What was cut or copied: the things as they were then, and the words that went to the computer's clipboard with them. */
let clip: { how: 'cut' | 'copy'; ids: string[]; was: Doc; words: string; kept: boolean } | null = null;

const plain = (t: string) => t.replace(/\r\n?/g, '\n').trim();
/** What of these can be pasted in another app: their words, or else their names. */
function wordsOf(d: Doc, ids: string[]) {
  const items = useStore.getState().items;
  return plain(ids.map((id) => {
    const e = d.els[id];
    return [e.title, e.kind === 'swatch' ? copiedAs(e.color ?? '', e.code) : e.kind === 'link' ? e.url : e.text, ...(e.tasks ?? []).map((t) => t.text), e.kind === 'image' ? e.caption || items[e.item ?? '']?.name : ''].filter(Boolean).join('\n');
  }).filter(Boolean).join('\n\n')) || 'From Silo';
}

export function take(how: 'cut' | 'copy', ids = useStudio.getState().selection) {
  const d = useStudio.getState().doc, all = new Set(ids);
  const go = ids.filter((id) => d.els[id] && !(d.els[id].in && all.has(d.els[id].in!)) && (how === 'copy' || !d.els[id].locked));
  if (go.length) {
    // what lies on a frame, and the arrows between these
    for (const f of go.filter((id) => d.els[id].kind === 'frame')) for (const id of onFrame(d, f)) if (!go.includes(id) && (how === 'copy' || !d.els[id].locked)) go.push(id);
    const held = new Set(go.flatMap((id) => [id, ...insides(d.els, id)]));
    for (const a of Object.values(d.els)) if (a.kind === 'arrow' && !go.includes(a.id) && a.from?.el && a.to?.el && held.has(a.from.el) && held.has(a.to.el)) go.push(a.id);
  }
  if (!go.length) return ids.length ? say('That’s locked in place. Unlock it first.') : undefined;
  const c = { how, ids: go, was: d, words: wordsOf(d, go), kept: false };
  clip = c;
  // cut things stay, faded, until they're pasted: nothing can get lost on the way
  useStudio.setState({ cut: how === 'cut' ? go : [] });
  navigator.clipboard?.writeText(c.words).then(() => { c.kept = true; }, () => {});
}
/** Cut things are left where they are after all. */
export const uncut = () => { if (clip?.how === 'cut') clip = null; useStudio.setState({ cut: [] }); };

/** Pastes what was cut or copied here, unless something else was copied since. */
export function pasteClip(text: string, files: boolean): boolean {
  const c = clip;
  if (!c || (c.kept && (files || plain(text) !== c.words))) { if (c) uncut(); return false; }
  const s = useStudio.getState(), d = s.doc;
  if (c.how === 'cut') {
    const got = moved(d, c.ids.filter((id) => d.els[id]), s.space);
    if (!got) { say(c.ids.some((id) => d.els[id]) ? 'A folder can’t go inside itself.' : 'What you cut isn’t there any more.'); return true; }
    commit(got.doc, { selection: got.made.filter((id) => got.doc.els[id].kind !== 'arrow'), editing: null, cut: [] });
    // pasted again, it's a copy
    clip = { ...c, how: 'copy', ids: got.made, was: got.doc };
    return true;
  }
  const n = cloned(c.was, c.ids), els = { ...d.els, ...n.els };
  const got = moved({ ...d, spaces: { ...d.spaces, ...n.spaces }, els }, n.made, s.space, undefined, true);
  if (got) commit(got.doc, { selection: got.made.filter((id) => got.doc.els[id].kind !== 'arrow'), editing: null });
  return true;
}
