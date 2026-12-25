/** Saving part of the canvas as a picture or a PDF: a frame, a grid, or whatever is chosen. */
import { toCanvas } from 'html-to-image';
import { backend } from '../backend';
import { useStore } from '../store';
import { arrowBox } from './arrows';
import { onFrame } from './Canvas';
import { holds, overlap, placed, union, type Doc, type Rect } from './model';
import { useStudio } from './state';

const frames = () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));

/** What a part of the canvas shows: these elements (and arrows between them), in this rectangle. */
export interface Area { rect: Rect; ids: Set<string>; name: string; ratio?: string }

/** A frame: everything on it, cut to its edges. */
export function frameArea(doc: Doc, id: string): Area {
  const f = doc.els[id], rs = placed(doc.els, f.space), ids = new Set([id]);
  // what's partly on it shows too, cut off at the frame's edge
  for (const [x, r] of Object.entries(rs)) if (x !== id && !doc.els[x]?.in && doc.els[x]?.kind !== 'frame' && overlap(r, rs[id])) ids.add(x);
  for (const x of onFrame(doc, id, rs)) ids.add(x);
  return withInsides(doc, { rect: rs[id], ids, name: f.text || 'Frame', ratio: f.ratio });
}
/** What's chosen: all of it, with a little room round it. */
export function chosenArea(doc: Doc, sel: string[]): Area | null {
  const space = useStudio.getState().space, rs = placed(doc.els, space);
  const ids = new Set(sel.filter((x) => doc.els[x]));
  const box = union([...ids].map((x) => (doc.els[x].kind === 'arrow' ? arrowBox(doc.els[x], rs) : rs[x])).filter(Boolean) as Rect[]);
  if (!box) return null;
  const one = ids.size === 1 ? doc.els[[...ids][0]] : null;
  if (one?.kind === 'frame') return frameArea(doc, one.id);
  const pad = 24, captioned = [...ids].some((x) => doc.els[x].caption || (doc.els[x].kind === 'stack' && doc.els[x].text));
  const name = one ? (one.kind === 'grid' ? one.title : one.text || one.title) || 'Canvas' : 'Canvas';
  return withInsides(doc, { rect: { x: box.x - pad, y: box.y - pad, w: box.w + pad * 2, h: box.h + pad * 2 + (captioned ? 40 : 0) }, ids, name });
}
/** Everything on a canvas, with some room round it; nothing when it's empty. */
export function wholeArea(doc: Doc, space: string): Area | null {
  const rs = placed(doc.els, space), els = Object.values(doc.els).filter((e) => e.space === space);
  const box = union(els.map((e) => (e.kind === 'arrow' ? arrowBox(e, rs) : rs[e.id])).filter(Boolean) as Rect[]);
  if (!box) return null;
  const pad = 48;
  return { rect: { x: box.x - pad, y: box.y - pad, w: box.w + pad * 2, h: box.h + pad * 2 + (els.some((e) => e.caption || (e.kind === 'stack' && e.text)) ? 40 : 0) }, ids: new Set(els.map((e) => e.id)), name: doc.spaces[space]?.name ?? 'Canvas' };
}
/** A grid brings what's in it. */
function withInsides(doc: Doc, a: Area): Area {
  for (const x of [...a.ids]) for (const c of holds(doc.els[x]) ? doc.els[x].order ?? [] : []) a.ids.add(c);
  for (const e of Object.values(doc.els)) {
    if (e.kind !== 'arrow' || a.ids.has(e.id)) continue;
    const ends = [e.from?.el, e.to?.el].filter(Boolean) as string[];
    if (ends.length && ends.every((x) => a.ids.has(x))) a.ids.add(e.id);
  }
  return a;
}

/** The area drawn onto a canvas, `scale` pixels for each point. */
export async function draw(a: Area, scale = 2): Promise<HTMLCanvasElement> {
  // a very big canvas is drawn smaller: past this, a computer gives back nothing at all
  scale = Math.min(scale, 16_000 / Math.max(a.rect.w, a.rect.h), Math.sqrt(80_000_000 / (a.rect.w * a.rect.h)));
  const s = useStudio.getState(), keep = { selection: s.selection, editing: s.editing };
  useStudio.setState({ selection: [], editing: null });
  document.documentElement.toggleAttribute('data-exporting', true);
  await frames();
  try {
    const world = document.querySelector<HTMLElement>('[data-studio-world]');
    if (!world) throw new Error('no canvas');
    const paper = getComputedStyle(document.documentElement).getPropertyValue('--s-paper').trim() || '#ffffff';
    return await toCanvas(world, {
      width: Math.ceil(a.rect.w), height: Math.ceil(a.rect.h), pixelRatio: scale, backgroundColor: paper, skipFonts: true, cacheBust: false,
      style: { transform: `translate(${-a.rect.x}px, ${-a.rect.y}px)`, transformOrigin: '0 0' },
      filter: (n) => {
        if (!(n instanceof Element)) return true;
        const el = n.getAttribute('data-el'), arrow = n.getAttribute('data-arrow');
        if (el) return a.ids.has(el);
        if (arrow) return a.ids.has(arrow);
        return !n.hasAttribute('data-edge') && !n.hasAttribute('data-chrome');
      },
    });
  } finally {
    document.documentElement.toggleAttribute('data-exporting', false);
    useStudio.setState(keep);
  }
}

export const bytesOf = (c: HTMLCanvasElement, type: string, q?: number) =>
  new Promise<Uint8Array>((done, fail) => c.toBlob((b) => (b ? b.arrayBuffer().then((x) => done(new Uint8Array(x))) : fail(new Error('empty'))), type, q));

/** A PDF of whole-page pictures, one page each. Pages are as big as the picture, or A4 when the frame is. */
export function pdfOf(pages: { jpeg: Uint8Array; px: number; py: number; w: number; h: number }[]): Uint8Array {
  const enc = new TextEncoder(), parts: Uint8Array[] = [], at: number[] = [];
  let size = 0;
  const put = (x: string | Uint8Array) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); size += b.length; };
  const obj = (n: number, body: () => void) => { at[n] = size; put(`${n} 0 obj\n`); body(); put('\nendobj\n'); };
  put('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');
  const kids = pages.map((_, i) => 3 + i * 3);
  obj(1, () => put('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, () => put(`<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${pages.length} >>`));
  pages.forEach((p, i) => {
    const n = 3 + i * 3, w = p.w.toFixed(2), h = p.h.toFixed(2), draw = `q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`;
    obj(n, () => put(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im0 ${n + 2} 0 R >> >> /Contents ${n + 1} 0 R >>`));
    obj(n + 1, () => { put(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`); });
    obj(n + 2, () => { put(`<< /Type /XObject /Subtype /Image /Width ${p.px} /Height ${p.py} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`); put(p.jpeg); put('\nendstream'); });
  });
  const count = 3 + pages.length * 3, xref = size;
  put(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (let n = 1; n < count; n++) put(`${String(at[n]).padStart(10, '0')} 00000 n \n`);
  put(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  const out = new Uint8Array(size);
  let o = 0;
  for (const b of parts) { out.set(b, o); o += b.length; }
  return out;
}

/** A page's size in points: A4 frames on A4 paper, the rest as they are on screen. */
export const pageOf = (a: Area) => {
  if (a.ratio === 'A4') return { w: 595.28, h: 841.89 };
  if (a.ratio === 'A4L') return { w: 841.89, h: 595.28 };
  const k = Math.min(0.75, 14_000 / Math.max(a.rect.w, a.rect.h)); // a PDF's page can't be bigger than that
  return { w: a.rect.w * k, h: a.rect.h * k };
};
export const clean = (n: string) => n.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Canvas';

/** Saves these areas: as a PNG (the first one), or as a PDF with a page for each. */
export async function exportAreas(areas: Area[], as: 'png' | 'pdf', name = areas[0]?.name ?? 'Canvas') {
  if (!areas.length) return;
  const say = (toast: string | null) => useStore.setState({ toast });
  say(as === 'pdf' && areas.length > 1 ? `Making ${areas.length} pages…` : 'Exporting…');
  try {
    let bytes: Uint8Array;
    if (as === 'png') bytes = await bytesOf(await draw(areas[0], areas[0].ratio === 'custom' ? 1 : 2), 'image/png');
    else {
      const pages = [];
      for (const a of areas) {
        const c = await draw(a, 2), pg = pageOf(a);
        pages.push({ jpeg: await bytesOf(c, 'image/jpeg', 0.92), px: c.width, py: c.height, w: pg.w, h: pg.h });
      }
      bytes = pdfOf(pages);
    }
    const where = await backend.saveExport(`${clean(name)}.${as}`, as, bytes);
    say(where ? `Saved ${as === 'pdf' ? 'the PDF' : 'the picture'}` : null);
  } catch {
    say("That couldn't be exported.");
  }
}

/** Every frame in this space, top to bottom, left to right: the pages of a PDF. */
export function allFrames(doc: Doc, space: string) {
  return Object.values(doc.els).filter((e) => e.kind === 'frame' && e.space === space).sort((a, b) => a.y - b.y || a.x - b.x).map((f) => frameArea(doc, f.id));
}
