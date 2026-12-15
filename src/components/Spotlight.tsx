/** ⌘T: a search window in the middle of the screen, like Spotlight, for narrowing the library down with tags.
 *  Typing suggests tags (yours, colours and boards) that loosely match; Enter or Tab keeps one as a chip, @ or - first
 *  leaves it out. The type, how many tags must fit and the order are a click away, and the images that fit show as
 *  it changes. ⌘Enter, or the button, shows them all in Grid. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import { EyeOff, Search, Tag, X } from 'lucide-react';
import { backend } from '../backend';
import { COLOUR, colourCounts, SWATCH } from '../colours';
import { matching, openImage, setMode, setView, tagCounts, useStore } from '../store';
import type { Kind, Sort } from '../types';
import { mod } from './bits';
import { BoardMark, cleanTag, fuzzy, useBoardTags } from './tags';

export const useSpot = create<{ open: boolean }>(() => ({ open: false }));
export const openSpotlight = () => useSpot.setState({ open: true });

type Draft = { query: string; tags: string[]; without: string[]; terms: string[]; kind: Kind; anyTag: boolean; sort: Sort };
const KINDS: [Kind, string][] = [['all', 'All'], ['images', 'Images'], ['gifs', 'GIFs'], ['videos', 'Videos'], ['pdfs', 'PDFs'], ['liked', 'Favourites'], ['untagged', 'Untagged']];
const SORTS: [Sort, string][] = [['manual', 'Your order'], ['newest', 'Newest'], ['added', 'Oldest'], ['name', 'Name'], ['size', 'Size']];
const label = (t: string) => (t.startsWith(COLOUR) ? t.slice(COLOUR.length) : t);

export function Spotlight() {
  const open = useSpot((s) => s.open);
  if (!open) return null;
  return <Window />;
}

function Window() {
  const s = useStore(useShallow((s) => ({ items: s.items, query: s.query, tags: s.tags, without: s.without, terms: s.terms, kind: s.kind, anyTag: s.anyTag, sort: s.sort })));
  // it carries on from what's being searched for already
  const [d, setD] = useState<Draft>(() => ({ query: '', tags: s.tags, without: s.without, terms: s.query.trim() ? [...s.terms, s.query.trim()] : s.terms, kind: s.kind, anyTag: s.anyTag, sort: s.sort === 'shuffle' ? 'manual' : s.sort }));
  const [at, setAt] = useState(0);
  const [start] = useState(d);
  const box = useRef<HTMLInputElement>(null);
  const boardTags = useBoardTags();
  const close = () => useSpot.setState({ open: false });
  const put = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));

  const counts = useMemo(() => tagCounts(s.items), [s.items]);
  const colours = useMemo(() => colourCounts(s.items), [s.items]);
  const out = /^\s*[-@]/.test(d.query), typed = cleanTag(d.query.replace(/^\s*[-@]/, ''));
  const chosen = new Set([...d.tags, ...d.without]);
  // every tag there is, with how many have it: yours and board tags by use, then colours
  const every: [string, number][] = useMemo(() => [...[...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])), ...colours.map(([c, n]) => [COLOUR + c, n] as [string, number])], [counts, colours]);
  const found = typed ? every.filter(([t]) => !chosen.has(t) && fuzzy(typed, label(t))).sort((a, b) => +label(b[0]).startsWith(typed) - +label(a[0]).startsWith(typed)).slice(0, 7) : [];
  const last = found.length; // the last choice is the words as they are
  const pick = Math.min(at, last);

  const results = useMemo(() => matching(useStore.getState(), d), [d, s.items]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (t: string, leave = false) => setD((x) => {
    const list = leave ? x.without : x.tags, next = list.includes(t) ? list.filter((y) => y !== t) : [...list, t];
    return leave ? { ...x, without: next, tags: x.tags.filter((y) => y !== t) } : { ...x, tags: next, without: x.without.filter((y) => y !== t) };
  });
  const take = (i: number) => {
    if (i < last) toggle(found[i][0], out);
    else if (d.query.trim()) { const w = d.query.trim().replace(/^@/, '-'); if (!d.terms.includes(w)) put({ terms: [...d.terms, w] }); }
    put({ query: '' });
    setAt(0);
    box.current?.focus();
  };
  const show = (then?: string) => {
    // the order only changes when it was changed here
    useStore.setState({ query: '', tags: d.tags, without: d.without, terms: d.terms, kind: d.kind, anyTag: d.anyTag, ...(d.sort !== start.sort ? { sort: d.sort } : {}) });
    if (useStore.getState().view !== 'all') setView('all');
    if (useStore.getState().mode !== 'grid') setMode('grid');
    close();
    if (then) setTimeout(() => openImage(then), 60);
  };
  const clear = () => setD((x) => ({ ...x, query: '', tags: [], without: [], terms: [], kind: 'all' }));

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); } };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  }, []);
  const keys = (e: React.KeyboardEvent<HTMLInputElement>) => {
    e.stopPropagation();
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); return show(); }
    if ((e.key === 'Enter' || e.key === 'Tab') && typed) { e.preventDefault(); return take(pick); }
    if (e.key === 'Enter' && !typed) { e.preventDefault(); return show(); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (typed) setAt((pick + (e.key === 'ArrowDown' ? 1 : last)) % (last + 1)); }
    if (e.key === 'Backspace' && !d.query) {
      if (d.terms.length) put({ terms: d.terms.slice(0, -1) });
      else if (d.without.length) put({ without: d.without.slice(0, -1) });
      else if (d.tags.length) put({ tags: d.tags.slice(0, -1) });
    }
  };

  const mark = (t: string, size = 12) => (t.startsWith(COLOUR) ? <span className="size-2.5 shrink-0 rounded-full ring-1 ring-fg/20" style={{ background: SWATCH[label(t)] }} />
    : boardTags.has(t) ? <BoardMark size={size} /> : <Tag size={size} className="shrink-0 opacity-60" />);
  const chip = (t: string, leave: boolean) => (
    <span key={`${leave}${t}`} data-spot-chip={t} data-out={leave || undefined} className={`flex h-6 shrink-0 items-center gap-1.5 rounded-full pl-2.5 pr-1.5 text-[12.5px] ${leave ? 'bg-[var(--pill-on)] text-fg/60' : 'bg-accent text-white'}`}>
      {t.startsWith(COLOUR) && <span className="size-2 rounded-full ring-1 ring-white/40" style={{ background: SWATCH[label(t)] }} />}
      <span className={leave ? 'line-through' : ''}>{label(t)}</span>
      <button aria-label={`Stop using ${label(t)}`} onClick={() => toggle(t, leave)} className="opacity-70 hover:opacity-100"><X size={12} /></button>
    </span>
  );
  const pill = (on: boolean) => `h-7 rounded-full px-3 text-[12.5px] font-medium ${on ? 'bg-fg/15 text-fg' : 'text-muted hover:text-fg'}`;
  const cloud = every.filter(([t]) => !chosen.has(t)).slice(0, 36);

  return (
    <div data-spotlight className="fixed inset-0 z-[70] bg-black/45" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div className="glass pop mx-auto mt-[11vh] flex max-h-[76vh] w-[min(720px,calc(100vw-48px))] flex-col overflow-hidden rounded-2xl !bg-[var(--side-solid)] shadow-[0_24px_80px_rgb(0_0_0/0.5)]">
        {/* what's looked for */}
        <div className="flex min-h-[60px] flex-wrap items-center gap-1.5 border-b border-fg/10 px-4 py-3">
          <Search size={19} className="mr-1 shrink-0 text-muted" />
          {d.tags.map((t) => chip(t, false))}
          {d.without.map((t) => chip(t, true))}
          {d.terms.map((t) => (
            <span key={t} data-spot-term={t} className="flex h-6 items-center gap-1 rounded-full bg-[var(--pill-on)] pl-2.5 pr-1.5 text-[12.5px]">“{t}”<button aria-label={`Stop looking for ${t}`} onClick={() => put({ terms: d.terms.filter((x) => x !== t) })} className="opacity-70 hover:opacity-100"><X size={12} /></button></span>
          ))}
          <input ref={box} data-spot-input autoFocus value={d.query} spellCheck={false} autoComplete="off" aria-label="Search"
            placeholder={chosen.size || d.terms.length ? 'And…' : 'Search, or type a tag. @ leaves one out'}
            onChange={(e) => { put({ query: e.target.value }); setAt(0); }} onKeyDown={keys}
            className="h-8 min-w-[160px] flex-1 bg-transparent text-[17px] outline-none placeholder:text-muted" />
          <span data-spot-count className="shrink-0 text-[12px] tabular-nums text-muted">{results.length} {results.length === 1 ? 'item' : 'items'}</span>
        </div>

        {typed ? (
          // tags that loosely match, then the words as they are
          <div role="listbox" className="p-2 text-[13.5px]">
            <div className="px-2.5 pb-1 pt-0.5 text-[11px] font-semibold uppercase text-[var(--faint)]">{out ? 'Leave out images tagged' : 'Tags'}</div>
            {found.map(([t, n], i) => (
              <button key={t} role="option" aria-selected={i === pick} data-spot-found={t} onMouseDown={(e) => e.preventDefault()} onClick={() => take(i)}
                className={`flex h-8 w-full items-center gap-2.5 rounded-lg px-2.5 text-left ${i === pick ? 'bg-[var(--pill-on)]' : 'hover:bg-[var(--pill-on)]'}`}>
                {out ? <EyeOff size={13} className="shrink-0 opacity-60" /> : mark(t, 13)}
                <span className="min-w-0 flex-1 truncate">{label(t)}</span>
                <span className="text-[11.5px] tabular-nums text-[var(--faint)]">{n}</span>
                {i === pick && <kbd className="rounded border border-[var(--line)] px-1 font-sans text-[10px] font-semibold text-[var(--faint)]">↵</kbd>}
              </button>
            ))}
            <button role="option" aria-selected={pick === last} onMouseDown={(e) => e.preventDefault()} onClick={() => take(last)}
              className={`flex h-8 w-full items-center gap-2.5 rounded-lg px-2.5 text-left ${pick === last ? 'bg-[var(--pill-on)]' : 'hover:bg-[var(--pill-on)]'}`}>
              <Search size={13} className="shrink-0 opacity-60" />
              <span className="min-w-0 flex-1 truncate">{out ? <>Without “{d.query.trim().slice(1).trim()}” anywhere</> : <>“{d.query.trim()}” anywhere: names, notes and tags</>}</span>
            </button>
          </div>
        ) : (
          <div className="scroll flex-1 overflow-y-auto">
            {/* what kind, how they match, in what order */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-fg/10 px-4 py-2.5">
              <div role="radiogroup" aria-label="Type" className="flex flex-wrap gap-0.5">
                {KINDS.map(([k, name]) => <button key={k} role="radio" aria-checked={d.kind === k} data-spot-kind={k} onClick={() => put({ kind: k })} className={pill(d.kind === k)}>{name}</button>)}
              </div>
              <span className="ml-auto flex items-center gap-1.5 text-[12px] text-muted">
                {d.tags.length > 1 && <button data-spot-match onClick={() => put({ anyTag: !d.anyTag })} className="h-7 rounded-full bg-[var(--pill)] px-2.5 font-medium hover:text-fg">Match {d.anyTag ? 'any' : 'all'}</button>}
                <select data-spot-sort aria-label="Order" value={d.sort} onChange={(e) => put({ sort: e.target.value as Sort })} className="h-7 rounded-full bg-[var(--pill)] px-2.5 font-medium text-fg outline-none">
                  {SORTS.map(([k, name]) => <option key={k} value={k}>{name}</option>)}
                </select>
                {(chosen.size > 0 || d.terms.length > 0 || d.kind !== 'all') && <button onClick={clear} className="h-7 rounded-full px-2 hover:text-fg">Clear</button>}
              </span>
            </div>
            {/* tags to add with a click; Option-click or right-click leaves one out */}
            {cloud.length > 0 && (
              <div className="border-b border-fg/10 px-4 py-3">
                <div className="mb-2 text-[11px] font-semibold uppercase text-[var(--faint)]">Tags <span className="font-normal normal-case">· click to add, Option-click to leave out</span></div>
                <div className="flex max-h-[92px] flex-wrap gap-1.5 overflow-y-auto">
                  {cloud.map(([t, n]) => (
                    <button key={t} data-spot-tag={t} title={`${n} ${n === 1 ? 'item' : 'items'}`} onClick={(e) => toggle(t, e.altKey)} onContextMenu={(e) => { e.preventDefault(); toggle(t, true); }}
                      className="flex h-6 items-center gap-1.5 rounded-full bg-[var(--pill)] px-2.5 text-[12px] text-fg/80 hover:text-fg">{(t.startsWith(COLOUR) || boardTags.has(t)) && mark(t, 11)}{label(t)}</button>
                  ))}
                </div>
              </div>
            )}
            {/* what fits */}
            {results.length ? (
              <div data-spot-results className="grid grid-cols-6 gap-2 p-4">
                {results.slice(0, 36).map((i) => (
                  <button key={i.id} data-spot-item={i.id} title={i.name} onClick={() => show(i.id)} className="group relative aspect-square overflow-hidden rounded-lg bg-fg/5">
                    <img src={backend.url(i.id, 'thumb')} alt={i.name} draggable={false} className="size-full object-cover transition-transform duration-200 group-hover:scale-105" />
                  </button>
                ))}
              </div>
            ) : <p className="px-4 py-8 text-center text-[13px] text-muted">Nothing fits all of that. Take something away.</p>}
          </div>
        )}

        {/* how to work it */}
        <div className="flex items-center gap-3 border-t border-fg/10 px-4 py-2.5 text-[11.5px] text-muted">
          <span><kbd className="font-sans">↵</kbd> add</span>
          <span><kbd className="font-sans">@</kbd> leave out</span>
          <span><kbd className="font-sans">⌫</kbd> take back</span>
          <span><kbd className="font-sans">esc</kbd> close</span>
          {results.length > 36 && <span>{results.length - 36} more in Grid</span>}
          <button data-spot-apply onClick={() => show()} className="ml-auto flex h-7 items-center gap-2 rounded-full bg-accent px-3 text-[12.5px] font-medium text-white hover:brightness-110">
            Show {results.length} in Grid <span className="opacity-70">{mod}↵</span>
          </button>
        </div>
      </div>
    </div>
  );
}

