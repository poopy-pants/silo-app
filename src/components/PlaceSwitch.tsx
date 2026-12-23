/** The one switch between the two halves of Silo: the canvas you lay work out on, and the library it comes from. */
import { useLayoutEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { ChevronDown, Image, LayoutGrid, Pencil, Infinity as Endless } from '../icons';
import { showStudio, useStudio } from '../studio/state';
import { setMode, useStore } from '../store';
import { isMac } from './bits';

const mod = isMac ? '⌘' : 'Ctrl+';
const OFF = 'text-(--s-soft) hover:text-(--s-ink)';

/** The frosted ground of a bar: goes in first, behind everything on it. */
export const Frost = () => <span aria-hidden className="frost" />;

type Look = 'words' | 'both' | 'icons' | 'dots';
/** How the two halves are named, and half the width of the switch on the canvas, which is where its middle stays. */
const HALF: Record<Look, { seg: string; mid: number }> = {
  words: { seg: 'w-[73px]', mid: 77 }, both: { seg: 'w-[96px]', mid: 100 }, icons: { seg: 'w-11', mid: 48 }, dots: { seg: 'w-10', mid: 44 },
};
const Dot = ({ move }: { move?: string }) => <i data-move={move} className="block size-[6px] rounded-full bg-current" />;
const EASE = 'cubic-bezier(0.3, 0.7, 0.2, 1)', TIME = 280;
/** How the switch stood the last time it was drawn: the two halves each draw their own, so the move between them starts from here. */
let was: { look: Look; studio: boolean; left: number; width: number; pill: number } | null = null;

/** In the middle of the top bar. The two halves stay exactly there; in the library the pill grows to the right, with its two ways to look inside Library. */
export function PlaceSwitch({ on }: { on: 'canvas' | 'library' }) {
  const studio = on === 'canvas', mode = useStore((s) => s.mode);
  const look: Look = useStore((s) => (s.settings.switchLook === 'words' && s.settings.switchIcons ? 'icons' : s.settings.switchLook));
  const pill = useRef<HTMLDivElement>(null), lit = useRef<HTMLElement>(null), thumb = useRef<HTMLSpanElement>(null);
  const go = (canvas: boolean) => {
    if (canvas === useStudio.getState().open) return;
    if (canvas) useStore.setState({ preview: null });
    showStudio(canvas);
  };
  // the light behind what's on slides over from where it was, and the pill grows or shrinks with it
  useLayoutEffect(() => {
    const p = pill.current, l = lit.current, t = thumb.current;
    if (!p || !l) return;
    const now = { look, studio, left: l.offsetLeft, width: l.offsetWidth, pill: p.offsetWidth }, from = was;
    was = now;
    if (t) Object.assign(t.style, { left: `${now.left}px`, width: `${now.width}px` });
    if (!from || from.look !== look || from.studio === studio || document.documentElement.dataset.calm === 'true') return;
    const how = { duration: TIME, easing: EASE };
    p.animate([{ width: `${from.pill}px` }, { width: `${now.pill}px` }], how);
    t?.animate([{ left: `${from.left}px`, width: `${from.width}px` }, { left: `${now.left}px`, width: `${now.width}px` }], how);
    // as dots: the library's two move apart, or come back together
    const by = studio ? 10 : -10;
    p.querySelectorAll<HTMLElement>('[data-move]').forEach((d) => d.animate([{ transform: `translateX(${(d.dataset.move === 'a' ? -1 : 1) * by}px)` }, { transform: 'none' }], how));
  }, [studio, look]);

  const dots = look === 'dots', dim = dots ? 'text-(--s-ink)/30 hover:text-(--s-ink)/70' : OFF, lift = dots ? 'text-(--s-ink)' : 'text-(--s-on-ink)';
  const half = `relative flex h-7 items-center justify-center gap-1.5 rounded-full text-title font-medium transition-colors duration-200 ${HALF[look].seg}`;
  const name = (Icon: typeof Pencil, word: string, n: number) => (dots ? <span className="flex gap-[3px]">{n === 2 ? <><Dot move="a" /><Dot move="b" /></> : <Dot />}</span>
    : <>{look !== 'words' && <Icon size={look === 'both' ? 15 : 16} strokeWidth={1.9} />}{look !== 'icons' && word}</>);
  const view = (m: 'grid' | 'infinity', title: string, Icon: typeof LayoutGrid) => (
    <button title={title} aria-label={title} aria-pressed={mode === m} onClick={() => setMode(m)}
      className={`relative grid h-[22px] w-7 place-items-center rounded-full transition-[color,opacity] duration-200 ${dots ? (mode === m ? 'text-(--s-ink)' : 'text-(--s-ink)/45 hover:text-(--s-ink)/80') : mode === m ? '' : 'opacity-60 hover:opacity-100'}`}>
      {dots ? <Dot move={m === 'grid' ? 'a' : 'b'} /> : <Icon size={14} strokeWidth={1.9} />}
    </button>
  );
  const views = (
    <span data-hud="look" className="relative flex gap-px rounded-full">
      {/* the light behind the one that's on slides to the other */}
      {!dots && <span aria-hidden className="absolute left-0 top-0 h-[22px] w-7 rounded-full bg-(--s-on-ink)/[0.16] transition-transform duration-200 ease-out" style={{ transform: mode === 'infinity' ? 'translateX(29px)' : 'none' }} />}
      {view('grid', `Grid (${mod}3)`, LayoutGrid)}{view('infinity', `Infinity (${mod}4)`, Endless)}
    </span>
  );
  return (
    <div className="absolute top-[6px]" style={{ left: `calc(50% - ${HALF[look].mid}px)` }}>
      {/* as dots there's nothing round them: only the dots, and which are lit */}
      <div ref={pill} data-hud="switcher" data-look={look} className={`pointer-events-auto relative flex h-9 items-center overflow-hidden rounded-full p-1 ${dots ? '' : 'well'}`} onPointerDown={(e) => e.stopPropagation()}>
        {!dots && <span ref={thumb} aria-hidden className="absolute top-1 h-7 rounded-full bg-(--s-on)" />}
        <button ref={studio ? (lit as React.RefObject<HTMLButtonElement>) : undefined} title={`Canvas (${mod}1)`} onClick={() => go(true)} aria-label="Canvas" className={`${half} ${studio ? lift : dim}`}>{name(Pencil, 'Canvas', 1)}</button>
        {studio ? <button title={`Library (${mod}2)`} onClick={() => go(false)} aria-label="Library" className={`${half} ${dim}`}>{name(Image, 'Library', 2)}</button>
          // the library's two ways to look are part of it. As dots, its two dots move apart and are the two ways: Grid, then Infinity
          : dots ? <div ref={lit as React.RefObject<HTMLDivElement>} className="relative flex h-7 items-center rounded-full px-[3px]">{views}</div> : (
            <div ref={lit as React.RefObject<HTMLDivElement>} className={`relative flex h-7 items-center rounded-full ${look === 'icons' ? 'pl-3.5' : 'pl-3'} pr-[3px] ${lift}`}>
              <span title={`Library (${mod}2)`} className="flex items-center gap-1.5 text-title font-medium">{name(Image, 'Library', 2)}</span>
              <span className="ml-2.5 mr-1.5 h-3.5 w-px bg-(--s-on-ink)/25" />
              {views}
            </div>
          )}
      </div>
    </div>
  );
}

/** Where a bar's name starts: clear of a Mac's window buttons. */
export const BAR_START = isMac ? 102 : 14;
/** At the top left of both halves, in the same place: what's open, and under it the menu with the settings. */
export function PlaceName({ mark, name, ...rest }: { mark: ReactNode; name: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button aria-haspopup="menu" {...rest} className="group flex h-8 min-w-16 max-w-[200px] shrink-[0.15] items-center gap-2 rounded-full pl-2 pr-1.5 text-title font-medium text-(--s-ink) hover:bg-(--s-shade)/[0.08]">
      {mark}<span className="truncate">{name}</span>
      <ChevronDown size={14} className="shrink-0 text-(--s-muted) group-hover:text-(--s-ink)" />
    </button>
  );
}
export const BarLine = () => <span className="h-5 w-px shrink-0 bg-(--s-shade)/[0.12]" />;
