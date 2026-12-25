/** Where the menus went, and how they come back. Only the first time, for Tab and for zen mode each: it stays until it's been read, and never comes again. */
import { useStore } from '../store';
import { Zen } from '../icons';
import { understood, zen } from '../zen';

const Key = ({ children }: { children: string }) => (
  <kbd className="mx-0.5 inline-flex h-6 min-w-8 items-center justify-center rounded-[7px] border border-(--s-shade)/25 border-b-[3px] bg-(--s-shade)/[0.07] px-2 font-sans text-small font-semibold text-(--s-ink)">{children}</kbd>
);

export function Hidden() {
  const hid = useStore((s) => s.hid);
  if (!hid) return null;
  const back = hid.wide ? 'Esc' : 'Tab';
  return (
    <div role="status" data-hidden onPointerDown={(e) => e.stopPropagation()} className="hidden-card fixed bottom-16 left-1/2 z-50 w-[400px] max-w-[calc(100vw-32px)] -translate-x-1/2 rounded-dialog bg-(--s-panel) p-6 text-center text-(--s-ink) shadow-(--s-window)">
      <span className="mx-auto grid size-12 place-items-center rounded-full bg-accent text-(--on-accent)"><Zen size={24} /></span>
      <h2 className="mt-4 text-big font-semibold tracking-[-0.01em]">{hid.wide ? 'You’re in zen mode' : 'Your menus are only hidden'}</h2>
      <p className="mx-auto mt-2 max-w-[300px] text-title leading-[1.75] text-(--s-soft)">Press <Key>{back}</Key> {hid.wide ? 'to leave, or move the mouse to an edge to use a menu.' : 'to bring them back, or move the mouse to an edge to use one.'}</p>
      <div className="mt-5 flex justify-center gap-2">
        <button onClick={understood} className="h-9 rounded-full px-5 text-title font-medium text-(--s-soft) hover:bg-(--s-shade)/[0.08] hover:text-(--s-ink)">Got it</button>
        <button onClick={() => void zen(false)} className="h-9 rounded-full bg-accent px-5 text-title font-medium text-(--on-accent) hover:brightness-110">{hid.wide ? 'Leave zen mode' : 'Show the menus'}</button>
      </div>
    </div>
  );
}
