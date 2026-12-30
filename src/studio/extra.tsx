/** The newer kinds: drawings, tables, frames and mind maps. */
import { Plus } from '../icons';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { PENS, RATIOS, uid, type El, type Rect, type Topic } from './model';
import { doneEditing, LIFT, useFit } from './cards';
import { patch, quiet, rename, useStudio } from './state';

const stop = (e: React.SyntheticEvent) => e.stopPropagation();
/** Finishes when the typing has left this box for good, not just moved to the next field in it. */
const leaving = (box: React.RefObject<HTMLElement | null>, done: () => void) => () => setTimeout(() => { if (box.current && !box.current.contains(document.activeElement)) done(); }, 80);

// ---------------------------------------------------------------- drawing

/** A stroke through these points (x, y, x, y…), smoothed, stretched by sx and sy. */
export function inkPath(pts: number[], sx = 1, sy = 1) {
  if (pts.length < 2) return '';
  const X = (i: number) => +(pts[i] * sx).toFixed(1), Y = (i: number) => +(pts[i + 1] * sy).toFixed(1);
  if (pts.length < 4) return `M${X(0)} ${Y(0)}l0.01 0`;
  let d = `M${X(0)} ${Y(0)}`;
  for (let i = 2; i < pts.length - 2; i += 2) d += `Q${X(i)} ${Y(i)} ${((X(i) + X(i + 2)) / 2).toFixed(1)} ${((Y(i) + Y(i + 2)) / 2).toFixed(1)}`;
  return `${d}L${X(pts.length - 2)} ${Y(pts.length - 2)}`;
}
/** The page's own ink reads on dark and light; other colours are themselves. */
export const penInk = (c?: string) => (!c || c === PENS[0] ? 'var(--s-ink)' : c);

export function Ink({ e, r }: { e: El; r: Rect }) {
  const sx = r.w / (e.vw || 1), sy = r.h / (e.vh || 1);
  const d = useMemo(() => inkPath(e.pts ?? [], sx, sy), [e.pts, sx, sy]);
  const w = (e.size ?? 3) * Math.sqrt(sx * sy);
  return (
    <svg width={r.w} height={r.h} className="absolute inset-0 overflow-visible" style={{ pointerEvents: 'none' }}>
      {/* a wider, unseen line to take hold of, so a thin one is easy to pick */}
      <path d={d} fill="none" stroke="transparent" strokeWidth={Math.max(w, 14)} strokeLinecap="round" strokeLinejoin="round" style={{ pointerEvents: 'stroke', cursor: 'pointer' }} />
      <path d={d} fill="none" stroke={penInk(e.color)} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" style={{ opacity: e.marker ? 'var(--s-marker)' : 1 }} />
    </svg>
  );
}

// ---------------------------------------------------------------- tables

/** The cell to start typing in when a table opens. */
let wantCell: [number, number] = [0, 0];

export function Table({ e, editing }: { e: El; editing: boolean }) {
  const ref = useFit(e, true, 0.75);
  const rows = e.rows?.length ? e.rows : [['']];
  const cols = Math.max(...rows.map((x) => x.length));
  const [shape, setShape] = useState({ rows: rows.length, cols });
  // while typing, the cells hold the words; adding a row or column only changes the shape
  useEffect(() => { if (!editing) setShape({ rows: rows.length, cols }); }, [editing, rows.length, cols]);
  const cell = (r: number, c: number) => ref.current?.querySelector<HTMLElement>(`[data-cell="${r}:${c}"]`);
  const read = () => Array.from({ length: shape.rows }, (_, r) => Array.from({ length: shape.cols }, (_, c) => (cell(r, c)?.innerText ?? rows[r]?.[c] ?? '').replace(/\n$/, '')));
  // the words are read as the typing stops: a moment later an added row may already have been put away
  const finish = (next: string[][]) => {
    if (JSON.stringify(next) !== JSON.stringify(rows)) patch([e.id], { rows: next });
    doneEditing();
  };
  const go = (r: number, c: number) => requestAnimationFrame(() => { const x = cell(r, c); if (!x) return; x.focus(); const s = getSelection(); s?.selectAllChildren(x); s?.collapseToEnd(); });
  // opening for typing: into the cell that was clicked
  useEffect(() => { if (editing) { const [r, c] = wantCell; go(Math.min(r, shape.rows - 1), Math.min(c, shape.cols - 1)); } }, [editing]);
  const addRow = (then?: [number, number]) => { setShape((s) => ({ ...s, rows: s.rows + 1 })); if (then) go(...then); };
  const addCol = () => setShape((s) => ({ ...s, cols: s.cols + 1 }));
  const key = (ev: React.KeyboardEvent, r: number, c: number) => {
    ev.stopPropagation();
    if (ev.key === 'Escape') return void (ev.currentTarget as HTMLElement).blur();
    if (ev.key === 'Tab') {
      ev.preventDefault();
      const n = r * shape.cols + c + (ev.shiftKey ? -1 : 1);
      if (n < 0) return;
      if (n >= shape.rows * shape.cols) return addRow([shape.rows, 0]);
      return go(Math.floor(n / shape.cols), n % shape.cols);
    }
    if (ev.key === 'Enter' && !ev.shiftKey) {
      ev.preventDefault();
      if (r + 1 >= shape.rows) return addRow([r + 1, c]);
      return go(r + 1, c);
    }
  };
  const head = e.head !== false;
  return (
    <div ref={ref} className="relative" onPointerDown={editing ? stop : undefined}
      onBlur={editing ? () => { const words = read(); leaving(ref, () => finish(words))(); } : undefined}>
      <div className="grid overflow-hidden" style={{ gridTemplateColumns: `repeat(${shape.cols}, minmax(0, 1fr))`, borderRadius: 'var(--r, var(--s-corner))' }}>
        {Array.from({ length: shape.rows }, (_, r) => Array.from({ length: shape.cols }, (_, c) => (
          <div key={`${r}:${c}`} data-cell={`${r}:${c}`}
            contentEditable={editing ? 'plaintext-only' : false} suppressContentEditableWarning spellCheck={false}
            onKeyDown={editing ? (ev) => key(ev, r, c) : undefined}
            onPointerDown={() => { wantCell = [r, c]; }}
            className={`min-h-[34px] whitespace-pre-wrap break-words px-2.5 py-[7px] text-[13px] leading-[1.45] outline-none
              ${r ? 'border-t border-(--s-shade)/[0.09]' : ''} ${c ? 'border-l border-(--s-shade)/[0.09]' : ''}
              ${head && r === 0 ? 'bg-(--s-shade)/[0.05] font-semibold text-(--s-ink)' : 'text-(--s-body)'}
              ${editing ? 'cursor-text focus:bg-(--s-select)/[0.08]' : ''}`}
          >{rows[r]?.[c] ?? ''}</div>
        )))}
      </div>
      {editing ? (
        <>
          <button title="Add a column" onMouseDown={(ev) => ev.preventDefault()} onClick={addCol}
            className="absolute -right-8 top-0 grid h-full w-6 place-items-center rounded-item text-(--s-muted) hover:bg-(--s-shade)/[0.08] hover:text-(--s-ink)" style={LIFT}><Plus size={14} /></button>
          <button title="Add a row" onMouseDown={(ev) => ev.preventDefault()} onClick={() => addRow()}
            className="absolute -bottom-8 left-0 grid h-6 w-full place-items-center rounded-item text-(--s-muted) hover:bg-(--s-shade)/[0.08] hover:text-(--s-ink)" style={LIFT}><Plus size={14} /></button>
        </>
      ) : null}
    </div>
  );
}

/** A table with a row or column more or fewer, its words kept. */
export function reshape(e: El, dr: number, dc: number): string[][] {
  const rows = e.rows?.length ? e.rows : [['']], cols = Math.max(...rows.map((x) => x.length));
  const R = Math.max(1, rows.length + dr), C = Math.max(1, cols + dc);
  return Array.from({ length: R }, (_, r) => Array.from({ length: C }, (_, c) => rows[r]?.[c] ?? ''));
}

// ---------------------------------------------------------------- frames

export function Frame({ e, editing }: { e: El; editing: boolean }) {
  const k = useStudio((s) => s.cam.k);
  const ratio = RATIOS.find((x) => x.id === (e.ratio ?? 'free'));
  return (
    <>
      <div data-frame-paper className="absolute inset-0" style={{ background: e.color ?? 'var(--s-frame)', boxShadow: 'var(--s-edge), var(--s-drop)', borderRadius: 'var(--s-corner)' }} />
      {/* its name, above it at the same size however far you zoom; it's what you take hold of */}
      <div data-frame-label className="pointer-events-auto absolute bottom-full left-0 flex max-w-full items-baseline gap-2 whitespace-nowrap" style={{ fontSize: 12 / k, paddingBottom: 6 / k, cursor: 'move' }}>
        {editing ? (
          <input autoFocus defaultValue={e.text ?? ''} onPointerDown={stop} onFocus={(ev) => ev.currentTarget.select()}
            onBlur={(ev) => { rename(e.id, ev.currentTarget.value.trim() || 'Frame'); doneEditing(); }}
            onKeyDown={(ev) => { ev.stopPropagation(); if (ev.key === 'Enter' || ev.key === 'Escape') ev.currentTarget.blur(); }}
            className="min-w-0 bg-transparent font-medium text-(--s-ink) outline-none" style={{ width: `${Math.max(6, (e.text ?? '').length + 2)}ch` }} />
        ) : <span className="truncate font-medium text-(--s-soft)">{e.text || 'Frame'}</span>}
        {e.ratio === 'custom' ? <span className="tabular-nums text-(--s-muted)">{Math.round(e.w)} × {Math.round(e.h)}</span> : ratio && ratio.id !== 'free' ? <span className="text-(--s-muted)">{ratio.id === 'A4L' ? 'A4' : ratio.id}</span> : null}
      </div>
    </>
  );
}

// ---------------------------------------------------------------- mind maps

const ROW = 32, ROOT = 44, GAP_Y = 10, GAP_X = 46, PAD = 6;
let ctx: CanvasRenderingContext2D | null = null;
function widthOf(text: string, root: boolean) {
  ctx ??= document.createElement('canvas').getContext('2d');
  if (!ctx) return 120;
  const FONT = getComputedStyle(document.body).fontFamily;
  ctx.font = root ? `600 16px ${FONT}` : `500 13px ${FONT}`;
  const w = ctx.measureText(text || (root ? 'Main idea' : 'Topic')).width + (root ? 44 : 34);
  return Math.round(Math.min(root ? 360 : 300, Math.max(root ? 120 : 70, w)));
}
interface Box { t: Topic; x: number; y: number; w: number; h: number; depth: number; from?: Box }
/** Where each topic goes: the middle one on the left, its branches spreading out to the right. */
export function mindLayout(root: Topic) {
  const tall = new Map<string, number>();
  const measure = (t: Topic, depth: number): number => {
    const own = depth ? ROW : ROOT;
    const kids = t.kids.reduce((n, k) => n + measure(k, depth + 1), 0) + GAP_Y * Math.max(0, t.kids.length - 1);
    const h = Math.max(own, kids);
    tall.set(t.id, h);
    return h;
  };
  const total = measure(root, 0), boxes: Box[] = [];
  const place = (t: Topic, x: number, top: number, depth: number, from?: Box) => {
    const h = depth ? ROW : ROOT, w = widthOf(t.text, !depth), all = tall.get(t.id)!;
    const box: Box = { t, x, y: top + all / 2 - h / 2, w, h, depth, from };
    boxes.push(box);
    const kids = t.kids.reduce((n, k) => n + tall.get(k.id)!, 0) + GAP_Y * Math.max(0, t.kids.length - 1);
    let y = top + (all - kids) / 2;
    t.kids.forEach((k) => { place(k, x + w + GAP_X, y, depth + 1, box); y += tall.get(k.id)! + GAP_Y; });
  };
  place(root, PAD, PAD, 0);
  return { boxes, w: Math.max(...boxes.map((b) => b.x + b.w)) + PAD, h: total + PAD * 2 };
}

const walk = (t: Topic, f: (t: Topic, parent: Topic | null) => void, parent: Topic | null = null) => { f(t, parent); t.kids.forEach((k) => walk(k, f, t)); };
const findIn = (root: Topic, id: string) => { let hit: { t: Topic; parent: Topic | null } | null = null; walk(root, (t, p) => { if (t.id === id) hit = { t, parent: p }; }); return hit as { t: Topic; parent: Topic | null } | null; };
const copy = (t: Topic): Topic => ({ ...t, kids: t.kids.map(copy) });
/** Empty branches with nothing off them go when the typing is done. */
const tidy = (t: Topic): Topic => ({ ...t, kids: t.kids.map(tidy).filter((k) => k.text.trim() || k.kids.length) });

/** The topic to start typing in when a map opens. */
let wantTopic: string | null = null;

export function MindMap({ e, editing }: { e: El; editing: boolean }) {
  const saved = e.node ?? { id: 'root', text: '', kids: [] };
  const [tree, setTree] = useState(saved);
  const [focus, setFocus] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!editing) { setTree(saved); setFocus(null); } else setFocus(wantTopic && findIn(saved, wantTopic) ? wantTopic : saved.id); }, [editing, e.node]);
  // one colour, that of every card on the canvas (a frame underneath changes these; see data-on)
  const fill = 'var(--s-lift)', words = 'var(--s-lift-ink)';
  const shown = editing ? tree : saved;
  const lay = useMemo(() => mindLayout(shown), [shown]);
  // the element is as big as its map; the middle topic stays where it is as branches come and go
  useLayoutEffect(() => {
    const now = useStudio.getState().doc.els[e.id];
    if (now && (Math.abs(now.w - lay.w) > 1 || Math.abs(now.h - lay.h) > 1)) quiet(e.id, { w: lay.w, h: lay.h, y: Math.round(now.y - (lay.h - now.h) / 2) });
  }, [lay.w, lay.h, e.id]);
  useEffect(() => { if (focus) requestAnimationFrame(() => box.current?.querySelector<HTMLInputElement>(`[data-topic="${focus}"]`)?.focus()); }, [focus, editing]);

  const change = (f: (root: Topic) => string | null | void) => { const next = copy(tree); const to = f(next); setTree(next); if (to) setFocus(to); };
  const finish = () => {
    let next = tidy(tree);
    if (!next.text.trim()) next = { ...next, text: 'Main idea' };
    if (JSON.stringify(next) !== JSON.stringify(e.node)) patch([e.id], { node: next });
    doneEditing();
  };
  const addKid = (id: string) => change((root) => { const hit = findIn(root, id); if (!hit) return; const k = { id: uid(), text: '', kids: [] }; hit.t.kids.push(k); return k.id; });
  const key = (ev: React.KeyboardEvent<HTMLInputElement>, id: string) => {
    ev.stopPropagation();
    if (ev.key === 'Escape') return void ev.currentTarget.blur();
    if (ev.key === 'Tab') { ev.preventDefault(); if (ev.shiftKey) { const p = findIn(tree, id)?.parent; if (p) setFocus(p.id); return; } return addKid(id); }
    if (ev.key === 'Enter') {
      ev.preventDefault();
      return change((root) => {
        const hit = findIn(root, id);
        if (!hit) return;
        if (!hit.parent) { const k = { id: uid(), text: '', kids: [] }; hit.t.kids.push(k); return k.id; }
        const k = { id: uid(), text: '', kids: [] };
        hit.parent.kids.splice(hit.parent.kids.indexOf(hit.t) + 1, 0, k);
        return k.id;
      });
    }
    if (ev.key === 'Backspace' && !ev.currentTarget.value) {
      ev.preventDefault();
      return change((root) => {
        const hit = findIn(root, id);
        if (!hit?.parent) return;
        const i = hit.parent.kids.indexOf(hit.t);
        hit.parent.kids.splice(i, 1);
        return (hit.parent.kids[i - 1] ?? hit.parent).id;
      });
    }
    const dir = { ArrowUp: -1, ArrowDown: 1 }[ev.key];
    if (dir) {
      const p = findIn(tree, id)?.parent;
      const sib = p?.kids[p.kids.findIndex((k) => k.id === id) + dir];
      if (sib) { ev.preventDefault(); setFocus(sib.id); }
    }
  };
  return (
    <div ref={box} className="absolute inset-0" onPointerDown={editing ? stop : undefined} onBlur={editing ? leaving(box, finish) : undefined}>
      <svg className="pointer-events-none absolute inset-0 overflow-visible" width={lay.w} height={lay.h}>
        {lay.boxes.filter((b) => b.from).map((b) => {
          const a = b.from!, x1 = a.x + a.w, y1 = a.y + a.h / 2, x2 = b.x, y2 = b.y + b.h / 2, m = (x2 - x1) / 2;
          return <path key={b.t.id} d={`M${x1} ${y1}C${x1 + m} ${y1} ${x2 - m} ${y2} ${x2} ${y2}`} fill="none" stroke="var(--s-ink)" strokeOpacity={0.55} strokeWidth={b.depth === 1 ? 2.25 : 1.75} strokeLinecap="round" />;
        })}
      </svg>
      {lay.boxes.map((b) => {
        const root = !b.depth;
        const look: React.CSSProperties = { left: b.x, top: b.y, width: b.w, height: b.h, background: fill, color: words, boxShadow: 'var(--s-edge), var(--s-drop)' };
        const cls = `absolute flex items-center justify-center rounded-full px-3.5 ${root ? 'text-head font-semibold' : 'text-body font-medium'}`;
        return editing ? (
          <div key={b.t.id} className={cls} style={look}>
            <input data-topic={b.t.id} value={b.t.text} placeholder={root ? 'Main idea' : 'Topic'} spellCheck={false}
              onChange={(ev) => { const v = ev.target.value; change((r) => { const hit = findIn(r, b.t.id); if (hit) hit.t.text = v; }); }}
              onFocus={() => setFocus(b.t.id)} onKeyDown={(ev) => key(ev, b.t.id)}
              className="w-full min-w-0 bg-transparent text-center outline-none placeholder:opacity-45" style={{ color: 'inherit' }} />
            {focus === b.t.id ? (
              <button title="Add a branch (Tab)" onMouseDown={(ev) => ev.preventDefault()} onClick={() => addKid(b.t.id)}
                className="absolute -right-7 top-1/2 grid size-5 -translate-y-1/2 place-items-center rounded-full bg-(--s-select) text-(--on-accent) shadow"><Plus size={13} strokeWidth={2.4} /></button>
            ) : null}
          </div>
        ) : (
          <div key={b.t.id} className={cls} style={look} onPointerDown={() => { wantTopic = b.t.id; }}>
            <span className={`truncate ${b.t.text ? '' : 'opacity-45'}`}>{b.t.text || (root ? 'Main idea' : 'Topic')}</span>
          </div>
        );
      })}
      {editing && focus ? <div className="pointer-events-none absolute left-0 top-full mt-2 whitespace-nowrap text-label text-(--s-muted)">Tab adds a branch · Enter adds one beside it · ⌫ on an empty one takes it away</div> : null}
    </div>
  );
}
