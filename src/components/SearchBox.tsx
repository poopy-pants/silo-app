/** Search, top right: what's being looked for, as chips that can be taken off one by one. A click opens the search bar
 *  at the bottom (⌘F too), where it's changed; Enter there puts it away and the chips stay up here. */
import { useEffect, useRef } from 'react';
import { Search, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { toggleTag, useStore } from '../store';
import { mod } from './bits';
import { COLOUR } from '../colours';
import { useSpot } from './Spotlight';

const pill = 'glass flex h-9 items-center rounded-[12px]';
const open = () => useSpot.setState({ open: true });

export function SearchBox() {
  const s = useStore(useShallow((s) => ({ query: s.query, tags: s.tags, without: s.without, terms: s.terms, any: s.anyTag })));
  const spot = useSpot((s) => s.open);
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    addEventListener('mb-search', open);
    return () => removeEventListener('mb-search', open);
  }, []);
  const n = s.tags.length + s.without.length + s.terms.length;
  useEffect(() => { strip.current?.scrollTo(99999, 0); }, [n]);

  if (!s.query && !n) return <button data-search-open title={`Search (${mod}F)`} aria-pressed={spot} className={`${pill} w-9 justify-center hover:brightness-125 ${spot ? 'ring-1 ring-accent' : ''}`} onClick={open}><Search size={17} strokeWidth={2} /></button>;

  const dropTerm = (t: string) => useStore.setState({ terms: s.terms.filter((x) => x !== t) });
  const chip = (t: string, isTag: boolean, off: () => void, hide = false) => (
    <span key={`${isTag}${hide}${t}`} data-chip={t} data-out={hide || undefined} className={`flex h-5 shrink-0 items-center gap-1 rounded-full pl-2 pr-1 text-[11px] ${hide ? 'bg-[var(--pill-on)] text-fg/60' : isTag ? 'bg-accent text-white' : 'bg-[var(--pill-on)]'}`}>
      <span className={`max-w-24 truncate ${hide ? 'line-through' : ''}`}>{t.startsWith(COLOUR) ? t.slice(COLOUR.length) : t}</span>
      <button title={hide ? `Stop leaving out ${t}` : `Stop searching for ${t}`} onClick={(e) => { e.stopPropagation(); off(); }}><X size={11} /></button>
    </span>
  );
  return (
    <div data-search role="search" title={`Change the search (${mod}F)`} onClick={open}
      className={`${pill} ${n ? 'w-80' : 'w-60'} cursor-text gap-1.5 px-3 ${spot ? 'ring-1 ring-accent' : ''}`}>
      <Search size={15} className="shrink-0 text-muted" />
      {n > 0 && (
        <div ref={strip} className="flex max-w-[190px] shrink-0 gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {s.tags.map((t) => chip(t, true, () => toggleTag(t)))}
          {s.without.map((t) => chip(t, true, () => toggleTag(t, true), true))}
          {s.terms.map((t) => chip(t, false, () => dropTerm(t)))}
        </div>
      )}
      <span className={`min-w-0 flex-1 truncate text-[13px] ${s.query ? '' : 'text-muted'}`}>{s.query || 'And…'}</span>
      {n > 1 && <button title={s.any ? 'Images that match any of these' : 'Images that match all of these'} onClick={(e) => { e.stopPropagation(); useStore.setState({ anyTag: !s.any }); }} className="shrink-0 rounded-full bg-[var(--pill)] px-1.5 text-[11px] leading-[18px] text-muted hover:text-fg">{s.any ? 'Any' : 'All'}</button>}
      <button title="Clear the search" onClick={(e) => { e.stopPropagation(); useStore.setState({ query: '', tags: [], without: [], terms: [] }); }}><X size={14} className="text-muted hover:text-fg" /></button>
    </div>
  );
}
