/** A welcome the first time Silo opens, and the short tutorial it offers, which points at each part of the window in turn. Can be skipped at any moment. */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import logo from '../assets/logo.png';
import { endTour, useStore } from '../store';
import type { Mode, Rect } from '../types';
import { mod, useSize } from './bits';

export interface Step { title: string; text: string; at?: string; mode?: Mode }
export const TOUR: Step[] = [
  { title: 'Add images', text: 'Drop images, videos or PDFs anywhere in the window, from your computer or a web page. You can paste them too, or press +.', at: '[data-hud="sidebar"] [title="Add"]', mode: 'grid' },
  { title: 'Open one', text: 'Click an image to see it full size, and click again to go back. Right-click it for tags, favourites and more.', at: '[data-hud="grid"] [data-id]', mode: 'grid' },
  { title: 'Canvas and Library', text: `The Library keeps everything you collect. The Canvas is where you lay out the work: notes, pictures, grids, lists and documents. Flip between them here, or with ${mod}1 and ${mod}2.`, at: '[data-hud="switcher"]', mode: 'grid' },
  { title: 'Two ways to look', text: `Grid keeps everything neatly lined up. Infinity turns it into one endless wall to wander through. Switch here, or with ${mod}3 and ${mod}4.`, at: '[data-hud="look"]', mode: 'grid' },
  { title: 'Make boards', text: 'Press + for a new board, then drag images onto its name. Boards can go inside other boards.', at: '[data-hud="sidebar"] section:has(> header[data-out])', mode: 'grid' },
  { title: 'Find things', text: 'Search by name or tag, filter what you see, and read an image’s details up here.', at: '[data-hud="actions"]', mode: 'grid' },
  { title: 'Change how it looks', text: 'In this corner you make images bigger or smaller, line them up in rows, columns or squares, and sort them.', at: '[data-hud="tools"]', mode: 'grid' },
  { title: 'And the rest', text: 'Switch libraries, change the settings and see every keyboard shortcut from here.', at: '[data-library]', mode: 'grid' },
];

export function Tour() {
  const n = useStore((s) => s.tour);
  if (n === null) return null;
  return n < 0 ? <Welcome /> : <Coach steps={TOUR} n={Math.min(n, TOUR.length - 1)} to={(n) => useStore.setState({ tour: n })} end={endTour} />;
}

const LEAVE = 320;
function Welcome() {
  const [leaving, setLeaving] = useState(false);
  const leave = (then: () => void) => { if (!leaving) { setLeaving(true); setTimeout(then, LEAVE); } };
  const tour = () => leave(() => useStore.setState({ tour: 0 })), skip = () => leave(endTour);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); skip(); } };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  });
  return (
    <div data-welcome role="dialog" aria-label="Welcome" className="fixed inset-0 z-[49] grid place-items-center bg-bg transition-opacity ease-out" style={{ opacity: leaving ? 0 : 1, transitionDuration: `${LEAVE}ms`, backgroundImage: 'radial-gradient(circle at 50% 42%, color-mix(in srgb, var(--accent) 15%, transparent), transparent 46%)' }}>
      <div data-tauri-drag-region className="absolute inset-x-0 top-0 h-16" />
      <div className="welcome flex flex-col items-center px-8 text-center">
        <img src={logo} alt="" draggable={false} className="size-[148px]" />
        <h1 className="mt-5 text-[32px] font-bold tracking-[-0.01em]">Welcome to Silo</h1>
        <p className="mt-2 text-head text-muted">A home for the images that inspire you.</p>
        <button autoFocus onClick={tour} className="mt-9 h-10 w-52 rounded-full bg-accent text-title font-medium text-(--on-accent) hover:brightness-110">Take a tour</button>
        <button onClick={skip} className="mt-2.5 h-10 w-52 rounded-full text-title text-muted hover:bg-[var(--pill)] hover:text-fg">Skip and start</button>
      </div>
    </div>
  );
}

const CARD = 330, GAP = 18, EDGE = 16;

/** One pointer of a tutorial: a light on the part it's about, and a card beside it. */
export function Coach({ steps, n, to: turn, end }: { steps: Step[]; n: number; to: (n: number) => void; end: () => void }) {
  const step = steps[n], last = n === steps.length - 1;
  const size = useSize();
  const card = useRef<HTMLDivElement>(null), next = useRef<HTMLButtonElement>(null);
  const [spot, setSpot] = useState<Rect | null>(null);
  const [high, setHigh] = useState(190);
  const go = (to: number) => (to >= steps.length ? end() : turn(Math.max(0, to)));

  useLayoutEffect(() => {
    if (step.mode) useStore.setState({ mode: step.mode, tool: 'select' });
    const look = () => {
      const r = step.at ? document.querySelector(step.at)?.getBoundingClientRect() : undefined;
      const shown = r && r.width > 0 && r.right > 0 && r.left < innerWidth && r.top < innerHeight;
      setSpot(shown ? { x: r.x - 7, y: Math.max(4, r.y - 7), w: r.width + 14, h: r.height + 14 } : null);
      if (card.current) setHigh(card.current.offsetHeight);
    };
    look();
    // once the view has changed, and the sidebar has slid in
    const timers = [60, 360].map((ms) => setTimeout(look, ms));
    next.current?.focus({ preventScroll: true });
    return () => timers.forEach(clearTimeout);
  }, [n, size.w, size.h]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!['Escape', 'ArrowRight', 'ArrowLeft', 'Enter', ' '].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return;
      if (e.key === 'Escape') return end();
      go(n + (e.key === 'ArrowLeft' ? -1 : 1));
    };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  }, [n]);

  // beside what it's about: right of the sidebar's things, otherwise below them
  let x = (size.w - CARD) / 2, y = (size.h - high) / 2;
  if (spot && spot.x + spot.w < size.w / 3 && spot.y > 20) { x = spot.x + spot.w + GAP; y = spot.y + spot.h / 2 - high / 2; }
  else if (spot) {
    x = spot.x + spot.w / 2 - CARD / 2;
    y = spot.y + spot.h + GAP;
    if (y + high > size.h - EDGE && spot.y - GAP - high > EDGE) y = spot.y - GAP - high; // no room below
  }
  x = Math.max(EDGE, Math.min(x, size.w - CARD - EDGE));
  y = Math.max(EDGE, Math.min(y, size.h - high - EDGE));

  return (
    <div data-tour={n} className="fixed inset-0 z-[49]">
      <div className="pointer-events-none absolute rounded-panel transition-all duration-300 ease-out" style={spot
        ? { left: spot.x, top: spot.y, width: spot.w, height: spot.h, boxShadow: '0 0 0 2px var(--ring), 0 0 0 9999px rgb(0 0 0 / .6)' }
        : { left: size.w / 2, top: size.h / 2, width: 0, height: 0, boxShadow: '0 0 0 9999px rgb(0 0 0 / .6)' }} />
      <div ref={card} role="dialog" aria-label="Tutorial" className="pop absolute rounded-panel bg-(--s-panel) p-5 shadow-(--s-window) transition-[left,top] duration-300 ease-out" style={{ left: x, top: y, width: CARD }}>
        <h2 className="text-head font-semibold">{step.title}</h2>
        <p className="mt-1.5 text-title leading-[19px] text-fg/75">{step.text.split(/\b(Grid|Canvas|Infinity|Library)\b/).map((t, i) => (i % 2 ? <b key={i} className="font-bold text-accent">{t}</b> : t))}</p>
        <div className="mt-5 flex items-center gap-2 text-body">
          <span className="flex flex-1 gap-1.5" aria-label={`${n + 1} of ${steps.length}`}>
            {steps.map((t, i) => <i key={t.title} className={`h-1.5 rounded-full transition-all duration-300 ${i === n ? 'w-4 bg-accent' : 'w-1.5 bg-fg/20'}`} />)}
          </span>
          {!last && <button onClick={end} className="h-8 rounded-full px-3 text-muted hover:text-fg">Skip</button>}
          <button ref={next} onClick={() => go(n + 1)} className="h-8 rounded-full bg-accent px-4 font-medium text-(--on-accent) hover:brightness-110">{last ? 'Done' : 'Next'}</button>
        </div>
      </div>
    </div>
  );
}
