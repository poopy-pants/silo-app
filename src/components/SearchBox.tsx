/** Search, top right: what's being looked for, as chips that can be taken off one by one. A click opens the search bar
 *  at the bottom (⌘F too), where it's changed; Enter there puts it away and the chips stay up here. */
import { useEffect, useRef, useState } from 'react';
import { Search, X } from '../icons';
import { useShallow } from 'zustand/react/shallow';
import { toggleTag, useStore } from '../store';
import { backend } from '../backend';
import { mod } from './bits';
import { COLOUR } from '../colours';
import { useSpot } from './Spotlight';

const pill = 'glass flex h-9 items-center rounded-full';
const open = () => useSpot.setState({ open: true });

export function SearchBox() {
  const s = useStore(useShallow((s) => ({ query: s.query, tags: s.tags, without: s.without, terms: s.terms, any: s.anyTag, like: s.like ? s.items[s.like.id] : undefined })));
  const spot = useSpot((s) => s.open);
  const strip = useRef<HTMLDivElement>(null);
  // no room for the chips themselves in a narrow window: how many there are, then
  const [tight, setTight] = useState(innerWidth < 1100);
  useEffect(() => { const f = () => setTight(innerWidth < 1100); addEventListener('resize', f); return () => removeEventListener('resize', f); }, []);
  useEffect(() => {
    addEventListener('mb-search', open);
    return () => removeEventListener('mb-search', open);
  }, []);
  const n = s.tags.length + s.without.length + s.terms.length;
  useEffect(() => { strip.current?.scrollTo(99999, 0); }, [n]);

  if (!s.query && !n && !s.like) return <button data-search-open title={`Search (${mod}F)`} aria-pressed={spot} className={`grid size-7 shrink-0 place-items-center rounded-full text-fg/85 hover:bg-[var(--pill-on)] hover:text-fg ${spot ? 'ring-1 ring-accent' : ''}`} onClick={open}><Search size={16} strokeWidth={2} /></button>;

  const dropTerm = (t: string) => useStore.setState({ terms: s.terms.filter((x) => x !== t) });
  const chip = (t: string, isTag: boolean, off: () => void, hide = false) => (
    <span key={`${isTag}${hide}${t}`} data-chip={t} data-out={hide || undefined} className={`flex h-5 shrink-0 items-center gap-1 rounded-full pl-2 pr-1 text-label ${hide ? 'bg-[var(--pill-on)] text-fg/60' : isTag ? 'bg-accent text-(--on-accent)' : 'bg-[var(--pill-on)]'}`}>
      <span className={`max-w-24 truncate ${hide ? 'line-through' : ''}`}>{t.startsWith(COLOUR) ? t.slice(COLOUR.length) : t}</span>
      <button title={hide ? `Stop leaving out ${t}` : `Stop searching for ${t}`} onClick={(e) => { e.stopPropagation(); off(); }}><X size={11} /></button>
    </span>
  );
  return (
    <div data-search role="search" title={`Change the search (${mod}F)`} onClick={open}
      className={`${pill} !h-7 ${n ? 'w-80' : 'w-60'} min-w-0 cursor-text gap-1.5 px-3 ${spot ? 'ring-1 ring-accent' : ''}`}
      /* in a narrow window it's this that gives way, not the buttons beside it: half the bar, less the switches and the buttons */
      style={{ maxWidth: 'calc(50vw - 294px)' }}>
      <Search size={15} className="shrink-0 text-muted" />
      {s.like && <span data-like title={`More like ${s.like.name}`} className="flex h-6 min-w-0 shrink-0 items-center gap-1.5 rounded-full bg-[var(--pill-on)] pl-1 pr-2 text-label"><img src={backend.url(s.like.id, 'thumb')} alt="" className="size-4 rounded-full object-cover" />Like this</span>}
      {n > 0 && tight && <span data-chips={n} title={[...s.tags, ...s.without.map((t) => `not ${t}`), ...s.terms].map((t) => t.replace(COLOUR, '')).join(', ')} className="flex h-5 shrink-0 items-center rounded-full bg-accent px-2 text-label text-(--on-accent)">{n} {s.terms.length ? 'term' : 'tag'}{n === 1 ? '' : 's'}</span>}
      {n > 0 && !tight && (
        <div ref={strip} className="flex min-w-0 max-w-[190px] gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {s.tags.map((t) => chip(t, true, () => toggleTag(t)))}
          {s.without.map((t) => chip(t, true, () => toggleTag(t, true), true))}
          {s.terms.map((t) => chip(t, false, () => dropTerm(t)))}
        </div>
      )}
      <span className={`flex-1 truncate text-body ${n ? 'min-w-5' : 'min-w-0'} ${s.query ? '' : 'text-muted'}`}>{s.query || (s.like && !n ? '' : 'And…')}</span>
      {n > 1 && !tight && <button title={s.any ? 'Images that match any of these' : 'Images that match all of these'} onClick={(e) => { e.stopPropagation(); useStore.setState({ anyTag: !s.any }); }} className="shrink-0 rounded-full bg-[var(--pill)] px-1.5 text-label leading-[18px] text-muted hover:text-fg">{s.any ? 'Any' : 'All'}</button>}
      <button title="Clear the search" className="shrink-0" onClick={(e) => { e.stopPropagation(); useStore.setState({ query: '', tags: [], without: [], terms: [], like: null }); }}><X size={14} className="text-muted hover:text-fg" /></button>
    </div>
  );
}
