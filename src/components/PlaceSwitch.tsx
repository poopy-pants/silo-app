/** The one switch between the two halves of Silo: the canvas you lay work out on, and the library it comes from. */
import { LayoutGrid, Infinity as Endless } from '../icons';
import { showStudio, useStudio } from '../studio/state';
import { setMode, useStore } from '../store';
import { isMac } from './bits';

const mod = isMac ? '⌘' : 'Ctrl+';
const ON = 'bg-(--s-on) text-(--s-on-ink)', OFF = 'text-(--s-soft) hover:text-(--s-ink)';

/** The frosted ground of a bar: goes in first, behind everything on it. */
export const Frost = () => <span aria-hidden className="frost" />;

export function PlaceSwitch({ on }: { on: 'canvas' | 'library' }) {
  const studio = on === 'canvas';
  const go = (canvas: boolean) => {
    if (canvas === useStudio.getState().open) return;
    if (canvas) useStore.setState({ preview: null });
    showStudio(canvas);
  };
  const shell = 'well', lit = ON, dim = OFF;
  return (
    <div data-hud="switcher" className={`pointer-events-auto flex h-9 items-center rounded-full p-1 ${shell}`} onPointerDown={(e) => e.stopPropagation()}>
      <button title={`Canvas (${mod}1)`} onClick={() => go(true)} className={`h-7 min-w-[72px] rounded-full px-3 text-title font-medium ${studio ? lit : dim}`}>Canvas</button>
      <button title={`Library (${mod}2)`} onClick={() => go(false)} className={`h-7 min-w-[72px] rounded-full px-3 text-title font-medium ${studio ? dim : lit}`}>Library</button>
    </div>
  );
}

/** Inside the library: lined up in a grid, or the endless wall. */
export function LookSwitch() {
  const mode = useStore((s) => s.mode);
  const b = (m: 'grid' | 'infinity', title: string, Icon: typeof LayoutGrid) => (
    <button title={title} onClick={() => setMode(m)} className={`grid h-7 w-8 place-items-center rounded-full ${mode === m ? ON : OFF}`}>
      <Icon size={15} strokeWidth={1.9} />
    </button>
  );
  return (
    <div data-hud="look" className="pointer-events-auto flex h-9 items-center well rounded-full p-1">
      {b('grid', `Grid (${mod}3)`, LayoutGrid)}
      {b('infinity', `Infinity (${mod}4)`, Endless)}
    </div>
  );
}
