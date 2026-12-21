/** A picture open large, with its colours down the side: click one to copy it, or put it on the canvas. */
import { Check, Plus, X } from 'lucide-react';
import { inkOn } from './cards';
import { useEffect, useState } from 'react';
import { backend } from '../backend';
import { useStore } from '../store';
import { fresh, GAP, placed, type El } from './model';
import { commit, topZ, useStudio } from './state';

/** The main colours of a picture, when the library hasn't worked them out. */
async function paletteOf(src: string): Promise<string[]> {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = src;
  await img.decode();
  const c = document.createElement('canvas'), n = 48;
  c.width = n; c.height = Math.max(1, Math.round((n * img.naturalHeight) / Math.max(1, img.naturalWidth)));
  const g = c.getContext('2d')!;
  g.drawImage(img, 0, 0, c.width, c.height);
  const d = g.getImageData(0, 0, c.width, c.height).data, count = new Map<number, [number, number, number, number]>();
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128) continue;
    const key = ((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4), v = count.get(key) ?? [0, 0, 0, 0];
    v[0] += d[i]; v[1] += d[i + 1]; v[2] += d[i + 2]; v[3]++;
    count.set(key, v);
  }
  const all = [...count.values()].sort((a, b) => b[3] - a[3]).map(([r, gg, b, k]) => [r / k, gg / k, b / k]);
  const out: number[][] = [];
  for (const col of all) {
    if (out.every((o) => Math.hypot(o[0] - col[0], o[1] - col[1], o[2] - col[2]) > 48)) out.push(col);
    if (out.length === 6) break;
  }
  return out.map((o) => '#' + o.map((x) => Math.round(x).toString(16).padStart(2, '0')).join(''));
}

export function Viewer() {
  const id = useStudio((s) => s.viewing);
  const item = useStore((s) => (id ? s.items[id] : undefined));
  const [colors, setColors] = useState<string[]>([]);
  const [copied, setCopied] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  useEffect(() => setPicked([]), [id]);
  useEffect(() => {
    setColors([]);
    if (!item) return;
    if (item.colors?.length) setColors(item.colors);
    else paletteOf(backend.url(item.id, 'thumb')).then(setColors).catch(() => {});
  }, [item]);
  useEffect(() => {
    if (!id) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' || e.key === ' ') { e.preventDefault(); e.stopImmediatePropagation(); useStudio.setState({ viewing: null }); } };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  }, [id]);
  if (!id || !item) return null;
  const close = () => useStudio.setState({ viewing: null });
  const copy = async (c: string) => {
    try { await navigator.clipboard.writeText(c.toUpperCase()); } catch { /* */ }
    setCopied(c);
    setTimeout(() => setCopied((x) => (x === c ? null : x)), 1400);
  };
  /** These colours onto the canvas as a row of swatches: under the picture when it's there, else in the middle. */
  const place = (list: string[]) => {
    const s = useStudio.getState(), cam = s.cam, b = document.querySelector('[data-studio-stage]')!.getBoundingClientRect();
    const rs = placed(s.doc.els, s.space);
    const pic = Object.values(s.doc.els).find((e) => e.space === s.space && e.kind === 'image' && e.item === id && rs[e.id]);
    const at = pic ? { x: rs[pic.id].x, y: rs[pic.id].y + rs[pic.id].h + GAP } : { x: (b.width / 2 - cam.x) / cam.k - (list.length * (120 + GAP)) / 2, y: (b.height / 2 - 60 - cam.y) / cam.k };
    let doc = s.doc, z = topZ(doc, s.space);
    const made: string[] = [];
    list.forEach((c, i) => {
      const e: El = { ...fresh('swatch', s.space, Math.round(at.x + i * (120 + GAP)), Math.round(at.y), z++), w: 120, h: 120, color: c };
      doc = { ...doc, els: { ...doc.els, [e.id]: e } };
      made.push(e.id);
    });
    close();
    commit(doc, { selection: made });
  };
  return (
    <div className="fixed inset-0 z-[44] flex items-center justify-center bg-(--s-paper) p-12" onPointerDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="flex max-h-full max-w-full items-center gap-6">
        {/* the colours, lined up beside the picture */}
        <div className="flex shrink-0 flex-col gap-3">
          {colors.map((c) => (
            <div key={c} className="group relative">
              <button title={`Copy ${c.toUpperCase()}. ⇧-click to pick several.`} onClick={(ev) => (ev.shiftKey ? setPicked((p) => (p.includes(c) ? p.filter((x) => x !== c) : [...p, c])) : void copy(c))}
                className={`grid size-11 place-items-center rounded-full shadow-(--s-edge) transition-transform hover:scale-110 ${picked.includes(c) ? 'outline outline-2 outline-offset-[3px] outline-(--s-select)' : ''}`} style={{ background: c }}>
                {copied === c ? <Check size={16} strokeWidth={2.5} style={{ color: inkOn(c) }} /> : null}
              </button>
              <button title="Put this colour on the canvas" onClick={() => place([c])} className="absolute -right-1.5 -top-1.5 hidden size-5 place-items-center rounded-full bg-(--s-panel) text-(--s-ink) shadow-(--s-float) group-hover:grid"><Plus size={12} /></button>
            </div>
          ))}
          {colors.length ? (
            <button title={picked.length ? 'Put the picked colours on the canvas' : 'Put every colour on the canvas. ⇧-click to pick just some.'} onClick={() => place(picked.length ? colors.filter((c) => picked.includes(c)) : colors)}
              className="mt-1 h-7 rounded-full bg-(--s-ink) px-2 text-[11px] font-medium text-(--s-paper) hover:opacity-90">
              {picked.length ? `Add ${picked.length}` : 'Add all'}
            </button>
          ) : null}
        </div>
        <img src={backend.url(item.id, 'full')} alt={item.name} className="max-h-[calc(100vh-96px)] min-w-0 max-w-[calc(100vw-180px)] rounded-[4px] object-contain shadow-(--s-float)" />
      </div>
      <button title="Close (Esc)" onClick={close} className="absolute right-4 top-4 grid size-8 place-items-center rounded-full bg-(--s-panel) text-(--s-soft) shadow-(--s-float) hover:text-(--s-ink)"><X size={16} /></button>
    </div>
  );
}
