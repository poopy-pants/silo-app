/** Making a workspace: its name, and a choice of two cards: an empty canvas, or one with examples on it. */
import { useEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import { X } from 'lucide-react';
import { useStore } from '../store';
import { welcomePicks } from './starter';
import { addWelcome, newWorkspace, useStudio, workspaces } from './state';

const useAsk = create<{ open: boolean }>(() => ({ open: false }));
export const askNewWorkspace = () => useAsk.setState({ open: true });

/** A small drawing of an empty canvas: a dotted frame. */
function BlankArt() {
  return (
    <svg viewBox="0 0 120 76" className="h-[76px] w-[120px]" aria-hidden>
      <rect x="6" y="6" width="108" height="64" rx="8" fill="none" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.5" strokeDasharray="4 4" />
      <path d="M60 30v16M52 38h16" stroke="currentColor" strokeOpacity="0.6" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
/** A small drawing of a canvas with things on it: a picture, a list, a note, swatches. */
function ExamplesArt() {
  return (
    <svg viewBox="0 0 120 76" className="h-[76px] w-[120px]" aria-hidden>
      <rect x="6" y="6" width="108" height="64" rx="8" fill="none" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.5" />
      <rect x="14" y="14" width="24" height="30" rx="2.5" fill="currentColor" fillOpacity="0.85" />
      {[18, 24, 30].map((y) => <rect key={y} x="18" y={y} width="16" height="2" rx="1" fill="var(--s-panel)" />)}
      <rect x="44" y="14" width="34" height="42" rx="2.5" fill="#d6a08f" />
      <circle cx="68" cy="24" r="5" fill="#f0705c" />
      <path d="M44 46l10-8 8 6 8-5 8 7v10H44z" fill="#95b4d6" />
      <rect x="84" y="14" width="22" height="16" rx="2.5" fill="#d6c37f" />
      {[84, 92, 100].map((x, i) => <rect key={x} x={x} y="36" width="6" height="8" rx="1.5" fill={['#e9e1d4', '#7c8796', '#3d4450'][i]} />)}
      <rect x="14" y="50" width="24" height="12" rx="2.5" fill="currentColor" fillOpacity="0.5" />
      <path d="M38 56c14 0 20-2 40 4" stroke="currentColor" strokeOpacity="0.6" strokeWidth="1.3" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export function NewWorkspace() {
  const open = useAsk((s) => s.open);
  const count = useStudio((s) => workspaces(s.doc).length);
  const [name, setName] = useState('');
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!open) return;
    setName(`Workspace ${count + 1}`);
    setTimeout(() => field.current?.select(), 0);
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); useAsk.setState({ open: false }); } };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null;
  const close = () => useAsk.setState({ open: false });
  const make = (examples: boolean) => {
    close();
    useStore.setState({ configuring: null });
    if (examples) addWelcome(welcomePicks(useStore.getState().items), name);
    else newWorkspace(name);
  };
  const card = 'group flex flex-1 flex-col items-center gap-3 rounded-[16px] border border-(--s-shade)/10 bg-(--s-shade)/[0.03] px-4 pb-4 pt-5 text-(--s-soft) transition-colors hover:border-(--s-select) hover:bg-(--s-select)/[0.08] hover:text-(--s-ink) focus-visible:border-(--s-select) focus-visible:outline-none';
  return (
    <div className="fixed inset-0 z-[70] grid place-items-center bg-black/45" onPointerDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div role="dialog" aria-label="New workspace" className="pop relative w-[440px] rounded-[20px] bg-(--s-panel) p-6 text-(--s-ink) shadow-(--s-float)">
        <button aria-label="Close" title="Close (Esc)" onClick={close} className="absolute right-4 top-4 grid size-7 place-items-center rounded-full text-(--s-muted) hover:bg-(--s-shade)/[0.06] hover:text-(--s-ink)"><X size={15} strokeWidth={1.8} /></button>
        <h2 className="text-[18px] font-semibold">New workspace</h2>
        <input ref={field} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') make(false); }}
          className="mt-4 h-10 w-full rounded-[10px] bg-(--s-shade)/[0.05] px-3 text-[14px] outline-none ring-1 ring-(--s-shade)/10 focus:ring-(--s-select)" />
        <div className="mt-4 flex gap-3">
          <button className={card} onClick={() => make(false)}>
            <BlankArt />
            <span className="text-center"><span className="block text-[14px] font-medium text-(--s-ink)">Blank</span><span className="mt-0.5 block text-[12px] text-(--s-muted)">An empty canvas</span></span>
          </button>
          <button className={card} onClick={() => make(true)}>
            <ExamplesArt />
            <span className="text-center"><span className="block text-[14px] font-medium text-(--s-ink)">With examples</span><span className="mt-0.5 block text-[12px] text-(--s-muted)">One of everything, to learn from</span></span>
          </button>
        </div>
      </div>
    </div>
  );
}
