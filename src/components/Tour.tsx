/** A welcome the first time Silo opens, and the short tutorial it offers, which points at each part of the window in turn. Can be skipped at any moment. */
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import logo from '../assets/logo.png';
import { endTour, startTour, useStore } from '../store';
import { calmDown, guided, showStudio, useStudio } from '../studio/state';
import type { Mode, Rect } from '../types';
import { mod, useSize } from './bits';
import { TourArt, type Art } from './TourArt';

/** `part`: the half of Silo it's about; `canvas`: shown on the canvas, otherwise in the library */
export interface Step { title: string; text: string; at?: string; mode?: Mode; part?: string; canvas?: boolean;
  /** it's as wide as the side panel: the light stays inside the panel's edges */
  inside?: boolean;
  /** with the library's boards open beside its rail */
  boards?: boolean;
  /** two things to tell apart: a picture and a few words for each, side by side */
  pair?: { art: Art; name: string; text: string }[] }
const C = { part: 'The Canvas', canvas: true }, L = { part: 'The Library', mode: 'grid' as Mode };
export const TOUR: Step[] = [
  // first the two halves, then one, then the other
  { title: 'Canvas and Library', text: `Flip between the two halves of Silo up here, or with ${mod}1 and ${mod}2.`, pair: [
    { art: 'canvas', name: 'Canvas', text: 'Where you lay out your ideas: notes, pictures, grids, lists and documents.' },
    { art: 'library', name: 'Library', text: 'Where everything you collect is kept, sorted and easy to find again.' }], at: '[data-hud="switcher"]', canvas: true },
  { ...C, title: 'Add things', text: 'Pick a tool, then click where you want it. Everything can be moved, changed or deleted.', at: '[data-guide="tools"]' },
  { ...C, title: 'Bring in your images', text: 'Open your library at the side and drag pictures onto the canvas.', at: '[data-guide="library"]' },
  { ...C, title: 'Share it', text: 'In the menu under the workspace’s name: as a PDF, a picture, a web page anyone can open, or a board they can edit in Silo.', at: '[data-guide="workspace"]' },
  { ...L, title: 'Add images', text: 'Everything you collect lives here. Drop images, videos or PDFs anywhere in the window, from your computer or a web page. You can paste them too, or press +.', at: '[data-hud="sidebar"] [title="Add"]' },
  { ...L, title: 'Open one', text: 'Click an image to see it full size, and click again to go back. Right-click it for tags, favourites and more.', at: '[data-hud="grid"] [data-id]' },
  { ...L, title: 'Two ways to look', text: `Switch up here, or with ${mod}3 and ${mod}4.`, pair: [
    { art: 'grid', name: 'Grid', text: 'Everything neatly lined up, to sort and find things.' },
    { art: 'infinity', name: 'Wall', text: 'All of it on one endless wall to wander along, for new ideas.' }], at: '[data-hud="look"]' },
  { ...L, title: 'Make boards', text: 'Press New for a board, then drag images onto it. Boards can go inside other boards.', at: '[data-panel="boards"]', inside: true, boards: true },
  { ...L, title: 'Find things', text: 'Search by name or tag, filter what you see, and read an image’s details up here.', at: '[data-hud="actions"]' },
  { ...L, title: 'Change how it looks', text: 'In this corner you make images bigger or smaller, line them up in rows, columns or squares, and sort them.', at: '[data-hud="tools"]' },
  { title: 'Make it yours', text: 'Settings is in this menu, and in the one under a workspace’s name. Go light or dark, pick a colour, switch libraries, and see every keyboard shortcut.', at: '[data-library]', mode: 'grid' },
];

/** The tutorial, on the canvas and then in the library; after it you're back where you were. */
export function Tour() {
  const n = useStore((s) => s.tour), filled = useStudio((s) => s.filled), on = n !== null && n >= 0;
  useEffect(() => {
    if (!on) return;
    const was = useStudio.getState().open;
    calmDown();
    return () => { showStudio(was); guided(); };
  }, [on]);
  // the first time Silo opens, by itself: after a moment to see the canvas, and never over something that's being asked
  useEffect(() => {
    if (!filled) return;
    const wait = setInterval(() => {
      const s = useStore.getState();
      if (s.info?.mode !== 'normal') return clearInterval(wait);
      if (!s.ready || s.confirm || s.configuring || s.menu || s.managing || s.tour !== null) return;
      clearInterval(wait);
      startTour();
    }, 900);
    return () => clearInterval(wait);
  }, [filled]);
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

const SLIM = 330, BROAD = 472, GAP = 18, EDGE = 16;

/** The light round something: the same room on every side, less near the window's edge, and corners that go round its own. */
function lightOn(el: Element, inside = false): (Rect & { r: number }) | null {
  const b = el.getBoundingClientRect();
  if (!b.width || b.right <= 0 || b.left >= innerWidth || b.top >= innerHeight) return null;
  // part of the switch: close round it, so it doesn't run over its neighbours
  const part = !!el.parentElement?.closest('[data-hud="switcher"]');
  const room = Math.max(2, Math.min(inside || part ? 3 : 7, b.left - 3, b.top - 3, innerWidth - b.right - 3, innerHeight - b.bottom - 3)), half = Math.min(b.width, b.height) / 2, side = inside ? -5 : room;
  // a strip of round buttons has no corners of its own, but looks as if it has
  const own = parseFloat(getComputedStyle(el).borderTopLeftRadius) || (half <= 22 ? half : 12);
  return { x: b.x - side, y: b.y - room, w: b.width + side * 2, h: b.height + room * 2, r: Math.min(own, half) + room };
}

/** One pointer of a tutorial: a light on the part it's about, and a card beside it. */
export function Coach({ steps, n, to: turn, end }: { steps: Step[]; n: number; to: (n: number) => void; end: () => void }) {
  const step = steps[n], last = n === steps.length - 1;
  const size = useSize();
  const card = useRef<HTMLDivElement>(null), next = useRef<HTMLButtonElement>(null);
  const [spot, setSpot] = useState<ReturnType<typeof lightOn>>(null);
  const [high, setHigh] = useState(190);
  const go = (to: number) => (to >= steps.length ? end() : turn(Math.max(0, to)));

  useLayoutEffect(() => {
    if (useStudio.getState().open !== !!step.canvas) showStudio(!!step.canvas);
    if (step.mode) useStore.setState({ mode: step.mode, tool: 'select' });
    useStore.setState({ panel: step.boards ? 'boards' : null });
    const look = () => {
      const el = step.at ? document.querySelector(step.at) : null;
      setSpot(el && lightOn(el, step.inside));
      if (card.current) setHigh(card.current.offsetHeight);
    };
    look();
    // once the view has changed, and the sidebar has slid in
    const timers = [60, 360, 700].map((ms) => setTimeout(look, ms));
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
  const CARD = Math.min(step.pair ? BROAD : SLIM, size.w - EDGE * 2);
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
      <div className="pointer-events-none absolute transition-all duration-300 ease-out" style={spot
        ? { borderRadius: spot.r, left: spot.x, top: spot.y, width: spot.w, height: spot.h, boxShadow: '0 0 0 2px var(--ring), 0 0 0 9999px rgb(0 0 0 / .6)' }
        : { left: size.w / 2, top: size.h / 2, width: 0, height: 0, boxShadow: '0 0 0 9999px rgb(0 0 0 / .6)' }} />
      <div ref={card} role="dialog" aria-label="Tutorial" className="pop absolute rounded-panel bg-(--s-panel) p-5 shadow-(--s-window) transition-[left,top,width] duration-300 ease-out" style={{ left: x, top: y, width: CARD }}>
        {step.part && <p data-part className="mb-1 text-small font-medium text-muted">{step.part}</p>}
        <h2 className="text-head font-semibold">{step.title}</h2>
        {step.pair && (
          <div className="mt-3.5 grid grid-cols-2 gap-4">
            {step.pair.map((p) => (
              <div key={p.name}>
                <TourArt of={p.art} />
                <p data-told className="mt-3 text-title leading-[19px] text-fg/75"><b className="mb-1 block text-head font-bold text-accent">{p.name}</b>{' '}{p.text}</p>
              </div>
            ))}
          </div>
        )}
        <p data-told className={step.pair ? 'mt-6 text-body leading-[18px] text-muted' : 'mt-1.5 text-title leading-[19px] text-fg/75'}>{step.text.split(/\b(Grid|Canvas|Wall|Library)\b/).map((t, i) => (i % 2 ? <b key={i} className="font-bold text-accent">{t}</b> : t))}</p>
        <div className="mt-5 flex items-center gap-2 text-body">
          <span className="flex min-w-0 flex-1 items-center gap-[5px]" aria-label={`${n + 1} of ${steps.length}`}>
            {steps.map((t, i) => <Fragment key={t.title}>{i > 0 && t.part !== steps[i - 1].part && <i data-section className="mx-0.5 h-3 w-px shrink-0 bg-fg/25" />}<i className={`h-[5px] shrink-0 rounded-full transition-all duration-300 ${i === n ? 'w-3.5 bg-accent' : 'w-[5px] bg-fg/20'}`} /></Fragment>)}
          </span>
          {!last && <button onClick={end} className="h-8 shrink-0 rounded-full px-3 text-muted hover:text-fg">Skip</button>}
          <button ref={next} onClick={() => go(n + 1)} className="h-8 shrink-0 rounded-full bg-accent px-4 font-medium text-(--on-accent) hover:brightness-110">{last ? 'Done' : 'Next'}</button>
        </div>
      </div>
    </div>
  );
}
