/** Search: what's typed filters at once. Tab keeps it, as a tag or as words, and makes room for the next. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { EyeOff, Search, Tag, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { tagCounts, toggleTag, useStore } from '../store';
import { mod } from './bits';
import { cleanTag, Marked, suggest } from './tags';
import { COLOUR } from '../colours';

const pill = 'glass flex h-9 items-center rounded-full';

export function SearchBox() {
  const s = useStore(useShallow((s) => ({ query: s.query, tags: s.tags, without: s.without, terms: s.terms, any: s.anyTag, items: s.items })));
  const [focus, setFocus] = useState(false);
  const [at, setAt] = useState<number | null>(null); // where the arrow keys have gone
  const ref = useRef<HTMLInputElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const counts = useMemo(() => tagCounts(s.items), [s.items]);
  useEffect(() => {
    const f = () => { setFocus(true); setTimeout(() => ref.current?.focus(), 0); };
    addEventListener('mb-search', f);
    return () => removeEventListener('mb-search', f);
  }, []);
  const n = s.tags.length + s.without.length + s.terms.length;
  useEffect(() => { strip.current?.scrollTo(99999, 0); }, [n]);

  if (!focus && !s.query && !n) return <button title={`Search (${mod}F)`} className={`${pill} w-9 justify-center hover:brightness-125`} onClick={() => dispatchEvent(new Event('mb-search'))}><Search size={17} strokeWidth={2} /></button>;

  // -tag: images with it are left out
  const out = /^\s*[-@]/.test(s.query), typed = cleanTag(s.query.replace(/^\s*[-@]/, ''));
  const found = typed ? suggest(counts, typed, [...s.tags, ...s.without], 6) : [];
  // the last choice is the words just as they are
  const last = found.length, on = Math.min(at ?? (found[0]?.[0].toLowerCase().startsWith(typed) ? 0 : last), last);
  const write = (query: string) => { setAt(null); useStore.setState({ query }); };
  const take = (i: number) => {
    if (i < last) toggleTag(found[i][0], out);
    else { const w = s.query.trim().replace(/^@/, '-'); if (!s.terms.includes(w)) useStore.setState({ terms: [...s.terms, w] }); }
    write('');
    ref.current?.focus();
  };
  const dropTerm = (t: string) => useStore.setState({ terms: s.terms.filter((x) => x !== t) });
  const key = (e: React.KeyboardEvent<HTMLInputElement>) => {
    e.stopPropagation();
    if (e.key === 'Tab' && !e.shiftKey && typed) { e.preventDefault(); take(on); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (typed) setAt((on + (e.key === 'ArrowDown' ? 1 : last)) % (last + 1)); }
    if (e.key === 'Enter') { if (typed && at !== null) take(on); else e.currentTarget.blur(); }
    if (e.key === 'Backspace' && !s.query && n) { if (s.terms.length) dropTerm(s.terms.at(-1)!); else if (s.without.length) toggleTag(s.without.at(-1)!, true); else toggleTag(s.tags.at(-1)!); }
    if (e.key === 'Escape') { useStore.setState({ query: '', tags: [], without: [], terms: [] }); e.currentTarget.blur(); }
  };
  const chip = (t: string, isTag: boolean, off: () => void, hide = false) => (
    <span key={`${isTag}${hide}${t}`} data-chip={t} data-out={hide || undefined} className={`flex h-5 shrink-0 items-center gap-1 rounded-full pl-2 pr-1 text-[11px] ${hide ? 'bg-[var(--pill-on)] text-fg/60' : isTag ? 'bg-accent text-white' : 'bg-[var(--pill-on)]'}`}>
      <span className={`max-w-24 truncate ${hide ? 'line-through' : ''}`}>{t.startsWith(COLOUR) ? t.slice(COLOUR.length) : t}</span>
      <button title={hide ? `Stop leaving out ${t}` : `Stop searching for ${t}`} onMouseDown={(e) => e.preventDefault()} onClick={off}><X size={11} /></button>
    </span>
  );
  const row = (i: number, body: React.ReactNode) => (
    <button key={i} role="option" aria-selected={i === on} data-found={i < last ? found[i][0] : ''} onMouseDown={(e) => e.preventDefault()} onClick={() => take(i)}
      className={`flex h-7 w-full items-center gap-2 rounded-md px-2 text-left hover:bg-[var(--pill-on)] ${i === on ? 'bg-[var(--pill-on)]' : ''}`}>
      {body}
      {i === on ? <kbd className="rounded border border-[var(--line)] px-1 font-sans text-[10px] font-semibold text-[var(--faint)]">Tab</kbd> : i < last && <span className="text-[11px] text-[var(--faint)]">{found[i][1]}</span>}
    </button>
  );
  return (
    <div className="relative">
      <div className={`${pill} ${n ? 'w-80' : 'w-60'} gap-1.5 px-3`}>
        <Search size={15} className="shrink-0 text-muted" />
        {n > 0 && (
          <div ref={strip} className="flex max-w-[150px] shrink-0 gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {s.tags.map((t) => chip(t, true, () => toggleTag(t)))}
            {s.without.map((t) => chip(t, true, () => toggleTag(t, true), true))}
            {s.terms.map((t) => chip(t, false, () => dropTerm(t)))}
          </div>
        )}
        <input ref={ref} data-search value={s.query} placeholder={n ? 'And…' : 'Search, or @tag to leave out'} spellCheck={false} autoComplete="off" onFocus={() => setFocus(true)} onBlur={() => { setFocus(false); setAt(null); }} onChange={(e) => write(e.target.value)} onKeyDown={key}
          className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-muted" />
        {n > 1 && <button title={s.any ? 'Images that match any of these' : 'Images that match all of these'} onMouseDown={(e) => e.preventDefault()} onClick={() => useStore.setState({ anyTag: !s.any })} className="shrink-0 rounded-full bg-[var(--pill)] px-1.5 text-[11px] leading-[18px] text-muted hover:text-fg">{s.any ? 'Any' : 'All'}</button>}
        {s.query && <button title="Clear" onMouseDown={(e) => e.preventDefault()} onClick={() => write('')}><X size={14} className="text-muted" /></button>}
      </div>
      {focus && typed && (
        <div data-searching role="listbox" className="glass !bg-[color-mix(in_srgb,var(--side-solid)_88%,var(--fg))] absolute right-0 top-full mt-2 w-64 rounded-xl p-1.5 text-[13px]">
          {found.length > 0 && <div className="px-2 pb-1 pt-0.5 text-[11px] font-semibold uppercase text-[var(--faint)]">{out ? 'Leave out images tagged' : 'Tags'}</div>}
          {found.map(([t], i) => row(i, <>{out ? <EyeOff size={13} className="shrink-0 opacity-60" /> : <Tag size={13} className="shrink-0 opacity-60" />}<Marked tag={t} typed={typed} /></>))}
          {found.length > 0 && <div className="mx-2 my-1 h-px bg-[var(--line)]" />}
          {row(last, <><Search size={13} className="shrink-0 opacity-60" /><span className="min-w-0 flex-1 truncate">{out ? <>Without “{s.query.trim().slice(1).trim()}” anywhere</> : <>“{s.query.trim()}” anywhere</>}</span></>)}
        </div>
      )}
    </div>
  );
}
