/** Drawing over an image in full screen, for pointing something out. Nothing is kept: stopping, another image or
 *  leaving full screen wipes it. Lines are held as fractions of the image, so they zoom and pan with it. */
import { useEffect, useRef, useState, type RefObject } from 'react';
import { Eraser, Pencil } from '../icons';
import { own } from './Media';

export type Line = { ink: string; pts: number[] }; // x, y, x, y… as fractions of the image
export const INKS = ['#ff453a', '#ffd60a', '#32d74b', '#0a84ff', '#ffffff', '#000000'];
const NAMES: Record<string, string> = { '#ff453a': 'Red', '#ffd60a': 'Yellow', '#32d74b': 'Green', '#0a84ff': 'Blue', '#ffffff': 'White', '#000000': 'Black' };

/** Whether it's drawing, what's drawn and with what; all forgotten for the next image. */
export function useSketch(id: string) {
  const [drawing, setDrawing] = useState(false);
  const [lines, setLines] = useState<Line[]>([]);
  const [ink, setInk] = useState(INKS[0]);
  const stop = () => { setDrawing(false); setLines([]); };
  useEffect(stop, [id]);
  useEffect(() => {
    if (!drawing) return;
    // Escape stops drawing before it does anything else
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); stop(); } };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  }, [drawing]);
  return { drawing, lines, ink, setInk, setLines, toggle: () => (drawing ? stop() : setDrawing(true)), clear: () => setLines([]) };
}
export type Sketch = ReturnType<typeof useSketch>;

const path = (p: number[]) => (p.length < 2 ? '' : `M${p[0]} ${p[1]}${p.length === 2 ? `L${p[0]} ${p[1]}` : ''}${p.slice(2).map((v, n) => (n % 2 ? ` ${v}` : `L${v}`)).join('')}`);

/** The lines, inside the image's own box. */
export function SketchLines({ lines }: { lines: Line[] }) {
  if (!lines.length) return null;
  return (
    <svg data-sketch className="pointer-events-none absolute inset-0 z-[1] size-full overflow-visible" viewBox="0 0 1 1" preserveAspectRatio="none">
      {lines.map((l, n) => <path key={n} d={path(l.pts)} fill="none" stroke={l.ink} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />)}
    </svg>
  );
}

/** Over the whole view while drawing: takes the pointer, so nothing zooms, pans or closes. */
export function SketchPad({ sketch, under }: { sketch: Sketch; under: RefObject<HTMLElement | null> }) {
  const down = useRef(false);
  const at = (e: React.PointerEvent) => {
    const r = under.current!.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
  };
  return (
    <div data-sketch-pad className="absolute inset-0 z-[1] cursor-crosshair touch-none" {...own}
      onPointerDown={(e) => {
        e.stopPropagation();
        if (e.button !== 0 || !under.current) return;
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* still draws while over it */ }
        down.current = true;
        sketch.setLines((ls) => [...ls, { ink: sketch.ink, pts: at(e) }]);
      }}
      onPointerMove={(e) => {
        if (!down.current || !under.current) return;
        const p = at(e);
        sketch.setLines((ls) => (ls.length ? [...ls.slice(0, -1), { ...ls[ls.length - 1], pts: [...ls[ls.length - 1].pts, ...p] }] : ls));
      }}
      onPointerUp={() => { down.current = false; }} onPointerCancel={() => { down.current = false; }} />
  );
}

/** Bottom right: the pencil, and while drawing, the inks and clearing it all. */
export function SketchTools({ sketch }: { sketch: Sketch }) {
  return (
    <>
      {sketch.drawing && (
        <div data-sketch-tools {...own} className="glass flex h-9 cursor-default items-center gap-2 rounded-full pl-3 pr-1.5">
          {INKS.map((c) => (
            <button key={c} data-ink={c} title={NAMES[c]} aria-label={NAMES[c]} aria-pressed={sketch.ink === c} onClick={() => sketch.setInk(c)}
              className="size-[18px] rounded-full transition-transform hover:scale-110"
              style={{ background: c, boxShadow: sketch.ink === c ? '0 0 0 2px rgb(0 0 0 / 0.55), 0 0 0 3.5px #fff' : (c === '#000000' ? 'inset 0 0 0 1px rgb(255 255 255 / 0.4)' : 'inset 0 0 0 1px rgb(255 255 255 / 0.15)') }} />
          ))}
          <span className="h-4 w-px bg-fg/20" />
          <button data-clear title="Clear all" aria-label="Clear all" disabled={!sketch.lines.length} onClick={sketch.clear}
            className="grid size-7 place-items-center rounded-full hover:bg-[var(--pill-on)] disabled:opacity-40 disabled:hover:bg-transparent"><Eraser size={15} strokeWidth={1.9} /></button>
        </div>
      )}
      <button data-draw {...own} aria-pressed={sketch.drawing} aria-label={sketch.drawing ? 'Stop drawing' : 'Draw'} onClick={(e) => { e.stopPropagation(); sketch.toggle(); }}
        className={`group glass flex h-9 cursor-default items-center whitespace-nowrap rounded-full px-[10.5px] text-body font-medium ${sketch.drawing ? '!bg-accent text-(--on-accent)' : ''}`}>
        <Pencil size={15} strokeWidth={1.9} />
        {/* the words only under the mouse */}
        <span className="max-w-0 overflow-hidden opacity-0 transition-[max-width,opacity,margin] duration-200 ease-out group-hover:ml-2 group-hover:max-w-[160px] group-hover:opacity-100">{sketch.drawing ? 'Stop and wipe' : 'Draw'}</span>
      </button>
    </>
  );
}
