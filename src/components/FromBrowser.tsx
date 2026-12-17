/** The card that comes up when an image arrives from the browser extension: which boards it goes on, and tags. */
import { useEffect, useMemo, useState } from 'react';
import { Check, Globe, X } from 'lucide-react';
import { backend } from '../backend';
import { addToBoard, recentBrowserBoards, rememberBrowserBoards, say, useStore } from '../store';
import { TagField } from './TagField';

export function FromBrowser() {
  const card = useStore((s) => s.fromBrowser);
  const boards = useStore((s) => s.boards);
  const archived = useStore((s) => s.settings.archived);
  const [picked, setPicked] = useState<string[]>([]);

  // recent picks first, then the rest in sidebar order
  const list = useMemo(() => {
    const live = boards.filter((b) => !archived.includes(b.id));
    const recent = recentBrowserBoards().map((id) => live.find((b) => b.id === id)).filter((b) => !!b);
    const rest = live.filter((b) => !recent.includes(b)).sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
    return [...recent, ...rest];
  }, [boards, archived, card]);

  const close = () => {
    setPicked([]);
    useStore.setState({ fromBrowser: null });
  };
  const done = () => {
    if (!card) return;
    if (picked.length) {
      for (const b of picked) addToBoard(card.ids, b);
      rememberBrowserBoards(picked);
      const names = picked.map((id) => boards.find((b) => b.id === id)?.name).filter(Boolean);
      say(names.length === 1 ? `Saved to ${names[0]}` : `Saved to ${names.length} boards`);
    } else say(`Saved from ${card.site || 'the browser'}`);
    close();
  };

  useEffect(() => {
    if (!card) return;
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.closest?.('input, textarea');
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(); }
      else if (e.key === 'Enter' && !typing) { e.preventDefault(); e.stopPropagation(); done(); }
    };
    addEventListener('keydown', onKey, true);
    return () => removeEventListener('keydown', onKey, true);
  });

  if (!card) return null;
  const n = card.ids.length;
  return (
    <div className="glass pop fixed left-1/2 top-16 z-50 w-[440px] max-w-[calc(100vw-32px)] -translate-x-1/2 rounded-2xl p-4" data-from-browser>
      <div className="flex items-start gap-3">
        <div className="relative shrink-0">
          <img src={backend.url(card.ids[0], 'thumb')} alt="" className="h-20 w-20 rounded-lg object-cover" />
          {n > 1 && <span className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1 text-[11px] font-semibold text-white">{n}</span>}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-semibold">{n === 1 ? 'Saved to your library' : `${n} images saved`}</p>
          <p className="mt-0.5 flex items-center gap-1 truncate text-[12.5px] text-muted"><Globe size={12} className="shrink-0" />From {card.site || 'the browser'}</p>
          <p className="mt-1.5 text-[12.5px] text-muted">Add to a board too?</p>
        </div>
        <button aria-label="Close" title="Just keep it in the library (Esc)" onClick={done} className="grid size-7 shrink-0 place-items-center rounded-lg text-muted hover:bg-[var(--pill-on)]"><X size={15} /></button>
      </div>

      {list.length > 0 ? (
        <div className="mt-3 flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
          {list.map((b) => {
            const on = picked.includes(b.id);
            return (
              <button key={b.id} onClick={() => setPicked((p) => (on ? p.filter((x) => x !== b.id) : [...p, b.id]))} aria-pressed={on}
                className={`flex h-7 items-center gap-1 rounded-full px-3 text-[12.5px] font-medium transition ${on ? 'bg-accent text-white' : 'bg-[var(--pill-on)] hover:brightness-110'}`}>
                {on && <Check size={12} />}{b.name}
              </button>
            );
          })}
        </div>
      ) : <p className="mt-3 text-[12.5px] text-muted">No boards yet. It’s in your library.</p>}

      <div className="mt-3 flex items-start gap-2"><span className="mt-1.5 shrink-0 text-[12px] text-muted">Tags</span><div className="min-w-0 flex-1"><TagField ids={card.ids} /></div></div>

      <div className="mt-4 flex items-center justify-between gap-2">
        <span className="text-[11.5px] text-muted">Default board: Settings › Importing</span>
        <button onClick={done} className="h-8 rounded-lg bg-accent px-4 text-[13px] font-medium text-white">{picked.length ? `Add to ${picked.length === 1 ? 'board' : `${picked.length} boards`}` : 'Done'}</button>
      </div>
    </div>
  );
}
