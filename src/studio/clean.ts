/**
 * A board from someone else, made safe to put on the canvas. Only what this app knows comes through, each part within bounds:
 * nothing in it can run, call out to the web, or leave the canvas in a state it can't draw.
 */
import { THICKEST } from './arrows';
import { ICONS } from './icons';
import { tidyStack } from './state';
import { fresh, uid, type Doc, type El, type End, type Head, type Kind, type Task, type Topic } from './model';

type Raw = Record<string, unknown>;
const obj = (x: unknown): Raw => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Raw) : {});
const list = (x: unknown, most: number): unknown[] => (Array.isArray(x) ? x.slice(0, most) : []);
const str = (x: unknown, most = 20_000) => (typeof x === 'string' ? x.slice(0, most) : undefined);
const num = (x: unknown, lo: number, hi: number) => (typeof x === 'number' && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : undefined);
const yes = (x: unknown) => (typeof x === 'boolean' ? x : undefined);
const one = <T extends string>(x: unknown, of: readonly T[]) => (of.includes(x as T) ? (x as T) : undefined);
export const colour = (x: unknown) => (typeof x === 'string' && /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(x) ? x : undefined);
export const site = (x: unknown) => { try { const u = new URL(String(x)); return ['http:', 'https:'].includes(u.protocol) ? u.href.slice(0, 4000) : undefined; } catch { return undefined; } };

const KINDS: Kind[] = ['note', 'text', 'folder', 'image', 'grid', 'swatch', 'todo', 'doc', 'arrow', 'link', 'quote', 'ink', 'table', 'frame', 'mind', 'stack'];
const HEADS: Head[] = ['none', 'arrow', 'triangle', 'dot', 'bar'];
const FAR = 1_000_000;

const TAGS = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'UL', 'OL', 'LI', 'STRONG', 'B', 'EM', 'I', 'U', 'S', 'STRIKE', 'DEL', 'CODE', 'PRE', 'BLOCKQUOTE', 'BR', 'HR', 'A', 'SPAN']);
const GONE = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'IFRAME', 'OBJECT', 'EMBED', 'NOSCRIPT', 'SVG', 'MATH', 'HEAD', 'TITLE']);
/** A document's writing, built again out of plain writing and nothing else. */
export function cleanHtml(html: string): string {
  const from = new DOMParser().parseFromString(html, 'text/html').body, to = document.implementation.createHTMLDocument('').body;
  const copy = (n: Node, into: Node, deep: number) => {
    for (const c of n.childNodes) {
      if (c.nodeType === 3) { into.appendChild(into.ownerDocument!.createTextNode(c.textContent ?? '')); continue; }
      if (c.nodeType !== 1 || deep > 40) continue;
      const e = c as Element, tag = e.tagName.toUpperCase();
      if (GONE.has(tag)) continue;
      if (!TAGS.has(tag)) { copy(e, into, deep + 1); continue; }
      const made = into.ownerDocument!.createElement(tag);
      if (tag === 'A') { const u = site(e.getAttribute('href')); if (u) { made.setAttribute('href', u); made.setAttribute('target', '_blank'); made.setAttribute('rel', 'noreferrer'); } }
      if (tag === 'UL' && e.classList.contains('ticks')) made.className = 'ticks';
      if (tag === 'SPAN' && e.classList.contains('tick')) { made.className = 'tick'; made.setAttribute('contenteditable', 'false'); }
      if (tag === 'LI' && e.hasAttribute('data-done')) made.setAttribute('data-done', String(e.getAttribute('data-done') === 'true'));
      const lead = /margin-left:\s*(\d+(\.\d+)?)em/.exec(e.getAttribute('style') ?? '');
      if (lead) made.setAttribute('style', `margin-left:${Math.min(8, +lead[1])}em`);
      into.appendChild(made);
      copy(e, made, deep + 1);
    }
  };
  copy(from, to, 0);
  return to.innerHTML;
}

function topic(x: unknown, left: { n: number }, deep = 0): Topic {
  const t = obj(x);
  left.n--;
  return { id: uid(), text: str(t.text, 2000) ?? '', kids: deep > 24 ? [] : list(t.kids, 200).flatMap((k) => (left.n > 0 ? [topic(k, left, deep + 1)] : [])) };
}
const end = (x: unknown, ids: Map<string, string>): End | undefined => {
  if (!x || typeof x !== 'object') return undefined;
  const e = obj(x), el = typeof e.el === 'string' ? ids.get(e.el) : undefined;
  if (typeof e.el === 'string' && !el) return undefined; // what it was stuck to isn't here
  return { x: num(e.x, -FAR, FAR) ?? 0, y: num(e.y, -FAR, FAR) ?? 0, ...(el ? { el } : {}), ...(one(e.side, ['n', 'e', 's', 'w']) ? { side: one(e.side, ['n', 'e', 's', 'w']) } : {}), ...(num(e.at, 0, 1) !== undefined ? { at: num(e.at, 0, 1) } : {}) };
};
const tidy = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

/** The board in new ids, as a workspace of its own called `name`. `pics` and `links`: what its pictures are called here. */
export function cleanDoc(raw: unknown, root: string, name: string, pics: Map<string, string>, links: Map<string, string>): { doc: Pick<Doc, 'spaces' | 'els'>; root: string } {
  const spaces = obj(obj(raw).spaces), all = Object.entries(obj(obj(raw).els)).slice(0, 20_000).map(([id, e]) => ({ id, e: obj(e) })).filter((x) => one(x.e.kind, KINDS));
  // from the top down through its folders: nothing that can't be reached, and no folder inside itself
  const home = uid(), at = new Map([[root, home]]), out: Doc['spaces'] = { [home]: { id: home, name: name.slice(0, 80), parent: null } }, opens = new Map<string, string>();
  const bySpace = new Map<string, typeof all>();
  for (const x of all) { const s = String(x.e.space); bySpace.set(s, [...(bySpace.get(s) ?? []), x]); }
  const walk = [root], kept: typeof all = [];
  for (const s of walk) {
    for (const x of bySpace.get(s) ?? []) {
      kept.push(x);
      if (x.e.kind !== 'folder') continue;
      const id = uid(), inside = typeof x.e.open === 'string' && spaces[x.e.open] && !at.has(x.e.open) ? x.e.open : null;
      if (inside) { at.set(inside, id); walk.push(inside); }
      out[id] = { id, name: str(x.e.text, 200) || 'Folder', parent: at.get(s)! };
      opens.set(x.id, id);
    }
  }
  const here = kept.filter((x) => x.e.kind !== 'image' || pics.has(String(x.e.item)));
  const groups = new Map<string, string>(), group = (x: unknown) => { if (typeof x !== 'string' || !x) return undefined; if (!groups.has(x)) groups.set(x, uid()); return groups.get(x); };
  const ids = new Map(here.map((x) => [x.id, uid()])), grids = new Map(here.filter((x) => x.e.kind === 'grid' || x.e.kind === 'stack').map((x) => [x.id, String(x.e.space)])), stacks = new Set(here.filter((x) => x.e.kind === 'stack').map((x) => x.id));
  const els: Record<string, El> = {};
  for (const { id: was, e } of here) {
    const kind = e.kind as Kind, id = ids.get(was)!, space = at.get(String(e.space))!, base = fresh(kind, space, num(e.x, -FAR, FAR) ?? 0, num(e.y, -FAR, FAR) ?? 0, num(e.z, -100_000, 100_000) ?? 1);
    const inside = typeof e.in === 'string' && grids.get(e.in) === String(e.space) && !['grid', 'frame', 'mind', 'ink', 'arrow'].includes(kind) && (kind === 'image' || !stacks.has(e.in)) ? ids.get(e.in) : undefined;
    const crop = obj(e.crop), s = obj(e.site), pic = links.get(String(s.pic)), url = site(e.url), rows = list(e.rows, 500).map((r) => list(r, 60).map((c) => str(c, 5000) ?? ''));
    const from = end(e.from, ids), to = end(e.to, ids);
    if (kind === 'arrow' && (!from || !to)) continue;
    const wide = Math.max(1, ...rows.map((r) => r.length)), cell = (x: unknown, lo: number) => { const n = num(x, lo, 200); return n === undefined ? undefined : Math.round(n); }, part = (x: unknown, lo: number) => { const n = num(x, lo, 200); return n === undefined ? undefined : Math.round(n * 1000) / 1000; };
    els[id] = tidy<El>({
      ...base, id, open: undefined, w: num(e.w, 1, 20_000) ?? base.w, h: num(e.h, 1, 20_000) ?? base.h,
      ...(inside && stacks.has(String(e.in)) ? { in: inside } : inside ? { in: inside, gc: part(e.gc, 0) ?? 0, gr: Math.round(num(e.gr, 0, 5000) ?? 0), gw: part(e.gw, 0.75) ?? 1, gh: cell(e.gh, 1) ?? 1 } : { group: group(e.group) }),
      text: str(e.text) ?? base.text, title: str(e.title, 2000), color: colour(e.color) ?? base.color, size: num(e.size, 1, kind === 'arrow' ? THICKEST : 400) ?? base.size, font: one(e.font, ['sans', 'serif', 'hand']) ?? base.font,
      item: kind === 'image' ? pics.get(String(e.item)) : undefined, cover: pics.get(String(e.cover)), look: one(e.look, ['folder', 'card']), icon: typeof e.icon === 'string' && Object.hasOwn(ICONS, e.icon) ? e.icon : undefined,
      code: kind === 'swatch' ? one(e.code, ['hex', 'rgb', 'cmyk', 'hsl', 'hsb', 'oklch']) : undefined, chip: one(e.chip, ['chip', 'fill', 'circle', 'wide']) ?? base.chip, cell: num(e.cell, 24, 600) ?? base.cell, cols: kind === 'grid' ? num(e.cols, 1, 12) && Math.round(num(e.cols, 1, 12)!) : undefined, gap: num(e.gap, 0, 200), radius: num(e.radius, 0, 200), headColor: colour(e.headColor),
      tasks: kind === 'todo' ? list(e.tasks, 2000).map((t): Task => { const k = obj(t), due = str(k.due, 10); return tidy({ id: uid(), text: str(k.text, 5000) ?? '', done: k.done === true, due: due && /^\d{4}-\d\d-\d\d$/.test(due) ? due : undefined, depth: num(k.depth, 0, 3) }); }) : undefined,
      html: kind === 'doc' ? cleanHtml(str(e.html, 2_000_000) ?? '') : undefined, page: yes(e.page),
      from, to, bend: num(e.bend, -5000, 5000), dash: yes(e.dash), heads: one(e.heads, ['none', 'end', 'both']), headStart: one(e.headStart, HEADS), headEnd: one(e.headEnd, HEADS),
      caption: str(e.caption, 5000), crop: num(crop.s, 1, 20) ? { x: num(crop.x, 0, 1) ?? 0.5, y: num(crop.y, 0, 1) ?? 0.5, s: num(crop.s, 1, 20)! } : undefined, frame: colour(e.frame),
      url: kind === 'link' ? url ?? '' : undefined, pic: yes(e.pic), wall: kind === 'stack' ? yes(e.wall) : undefined,
      site: kind === 'link' && url && site(s.url) === url ? { url, title: str(s.title, 300) ?? '', pic: pic ?? '', w: num(s.w, 0, 20_000) ?? 0, h: num(s.h, 0, 20_000) ?? 0 } : undefined,
      bold: yes(e.bold), italic: yes(e.italic), underline: yes(e.underline), strike: yes(e.strike), align: one(e.align, ['left', 'center', 'right']), locked: yes(e.locked),
      tags: list(e.tags, 50).flatMap((t) => str(t, 60) ?? []),
      pts: kind === 'ink' ? list(e.pts, 60_000).map((n) => num(n, -FAR, FAR) ?? 0) : undefined, vw: num(e.vw, 1, 100_000), vh: num(e.vh, 1, 100_000), marker: yes(e.marker),
      rows: kind === 'table' ? (rows.length ? rows.map((r) => [...r, ...Array<string>(wide - r.length).fill('')]) : base.rows) : undefined, head: yes(e.head),
      ratio: typeof e.ratio === 'string' && /^[\w:.]{1,12}$/.test(e.ratio) ? e.ratio : undefined, node: kind === 'mind' ? topic(e.node, { n: 3000 }) : undefined,
    });
    if (!els[id].tags?.length) delete els[id].tags;
    if (kind === 'folder') els[id].open = opens.get(was);
    if (kind === 'ink' && els[id].pts!.length % 2) els[id].pts!.pop();
  }
  for (const { id: was, e } of here) if (e.kind === 'grid' || e.kind === 'stack') {
    const id = ids.get(was)!, mine = list(e.order, 5000).map((o) => ids.get(String(o))).filter((o): o is string => !!o && els[o]?.in === id);
    els[id].order = [...new Set([...mine, ...Object.values(els).filter((x) => x.in === id).map((x) => x.id)])];
    if (e.kind === 'stack') tidyStack(els, id);
  }
  return { doc: { spaces: out, els }, root: home };
}
