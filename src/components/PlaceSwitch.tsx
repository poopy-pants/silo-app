/** The one switch between the two halves of Silo: the canvas you lay work out on, and the library it comes from. */
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { ChevronDown, Image, LayoutGrid, Pencil, Infinity as Endless } from '../icons';
import { showStudio, useStudio } from '../studio/state';
import { setMode, useStore } from '../store';
import { isMac } from './bits';

const mod = isMac ? '⌘' : 'Ctrl+';
const ON = 'bg-(--s-on) text-(--s-on-ink)', OFF = 'text-(--s-soft) hover:text-(--s-ink)';

/** The frosted ground of a bar: goes in first, behind everything on it. */
export const Frost = () => <span aria-hidden className="frost" />;

/** In the middle of the top bar. The two halves stay exactly there; in the library the pill grows to the right, with its two ways to look inside Library. */
export function PlaceSwitch({ on }: { on: 'canvas' | 'library' }) {
  const studio = on === 'canvas', mode = useStore((s) => s.mode), icons = useStore((s) => s.settings.switchIcons);
  const go = (canvas: boolean) => {
    if (canvas === useStudio.getState().open) return;
    if (canvas) useStore.setState({ preview: null });
    showStudio(canvas);
  };
  const half = `h-7 rounded-full text-title font-medium ${icons ? 'grid w-11 place-items-center' : 'min-w-[72px] px-3'}`;
  const canvas = icons ? <Pencil size={16} strokeWidth={1.9} /> : 'Canvas', library = icons ? <Image size={16} strokeWidth={1.9} /> : 'Library';
  const look = (m: 'grid' | 'infinity', title: string, Icon: typeof LayoutGrid) => (
    <button title={title} aria-label={title} aria-pressed={mode === m} onClick={() => setMode(m)} className={`grid h-[22px] w-7 place-items-center rounded-full ${mode === m ? 'bg-(--s-on-ink)/[0.16]' : 'opacity-60 hover:opacity-100'}`}>
      <Icon size={14} strokeWidth={1.9} />
    </button>
  );
  return (
    <div className="absolute top-[6px]" style={{ left: `calc(50% - ${icons ? 48 : 77}px)` }}>
      <div data-hud="switcher" className="pointer-events-auto flex h-9 items-center rounded-full p-1 well" onPointerDown={(e) => e.stopPropagation()}>
        <button title={`Canvas (${mod}1)`} onClick={() => go(true)} aria-label="Canvas" className={`${half} ${studio ? ON : OFF}`}>{canvas}</button>
        {studio ? <button title={`Library (${mod}2)`} onClick={() => go(false)} aria-label="Library" className={`${half} ${OFF}`}>{library}</button> : (
          // the library's two ways to look are part of it
          <div className={`flex h-7 items-center rounded-full ${icons ? 'pl-3.5' : 'pl-3'} pr-[3px] ${ON}`}>
            <span title={`Library (${mod}2)`} className="text-title font-medium">{library}</span>
            <span className="ml-2.5 mr-1.5 h-3.5 w-px bg-(--s-on-ink)/25" />
            <span data-hud="look" className="flex gap-px rounded-full">{look('grid', `Grid (${mod}3)`, LayoutGrid)}{look('infinity', `Infinity (${mod}4)`, Endless)}</span>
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
