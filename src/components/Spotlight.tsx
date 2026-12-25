/** ⌘F, or the search top right: a search bar at the bottom of the window, like Spotlight, for narrowing what's showing down with tags. Every
 *  change filters the view behind it at once, so the images stay in sight. Typing suggests tags (yours, colours and
 *  boards) that loosely match; Tab keeps one as a chip and goes on, Enter keeps it and is done, @ or - first leaves it out. The type, how many tags
 *  must fit and the order are a click away. Escape, ⌘F or Done puts it away and the filter stays, as chips in the search top right. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import { EyeOff, Search, Tag, X } from '../icons';
import { COLOUR, colourCounts, SWATCH } from '../colours';
import { shownItems, tagCounts, toggleTag, useStore } from '../store';
import type { Kind, Sort } from '../types';
import { mod } from './bits';
import { BoardMark, cleanTag, fuzzy, useBoardTags } from './tags';

export const useSpot = create<{ open: boolean }>(() => ({ open: false }));
export const openSpotlight = () => useSpot.setState((s) => ({ open: !s.open }));

const KINDS: [Kind, string][] = [['all', 'All'], ['images', 'Images'], ['gifs', 'GIFs'], ['videos', 'Videos'], ['pdfs', 'PDFs'], ['liked', 'Favourites'], ['untagged', 'Untagged']];
const SORTS: [Sort, string][] = [['manual', 'Your order'], ['newest', 'Newest'], ['added', 'Oldest'], ['name', 'Name'], ['size', 'Size']];
const label = (t: string) => (t.startsWith(COLOUR) ? t.slice(COLOUR.length) : t);

export function Spotlight() {
  const open = useSpot((s) => s.open);
  if (!open) return null;
  return <Bar />;
}

function Bar() {
  const s = useStore(useShallow((s) => ({ items: s.items, query: s.query, tags: s.tags, without: s.without, terms: s.terms, kind: s.kind, anyTag: s.anyTag, sort: s.sort, count: shownItems(s).length })));
  const [at, setAt] = useState(0);
  const box = useRef<HTMLInputElement>(null);
  const boardTags = useBoardTags();
  const set = useStore.setState;
  // only a space, or the - or @ that leaves something out, isn't a search
  const close = () => { if (!cleanTag(useStore.getState().query.replace(/^\s*[-@]/, ''))) set({ query: '' }); useSpot.setState({ open: false }); };

  const counts = useMemo(() => tagCounts(s.items), [s.items]);
  const colours = useMemo(() => colourCounts(s.items), [s.items]);
  const out = /^\s*[-@]/.test(s.query), typed = cleanTag(s.query.replace(/^\s*[-@]/, ''));
  const chosen = new Set([...s.tags, ...s.without]);
  // every tag there is, with how many have it: yours and board tags by use, then colours
  const every: [string, number][] = useMemo(() => [...[...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])), ...colours.map(([c, n]) => [COLOUR + c, n] as [string, number])], [counts, colours]);
  const found = typed ? every.filter(([t]) => !chosen.has(t) && fuzzy(typed, label(t))).sort((a, b) => +label(b[0]).startsWith(typed) - +label(a[0]).startsWith(typed)).slice(0, 7) : [];
  const last = found.length; // the last choice is the words as they are
  const pick = Math.min(at, last);

  const take = (i: number) => {
    if (i < last) toggleTag(found[i][0], out);
    else if (typed) { const w = s.query.trim().replace(/^@/, '-'); if (!s.terms.includes(w)) set({ terms: [...s.terms, w] }); }
    set({ query: '' });
    setAt(0);
    box.current?.focus();
  };
  const clear = () => set({ query: '', tags: [], without: [], terms: [], kind: 'all' });

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); } };
    // a click anywhere else puts it away too (the filter stays); not a click on its own button, or in a menu it opened
    const away = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (!t?.closest || t.closest('[data-spotlight], [data-search-open], [data-search], [role="menu"]') || useStore.getState().menu) return;
      close();
    };
    addEventListener('keydown', key, true);
    addEventListener('pointerdown', away, true);
    return () => { removeEventListener('keydown', key, true); removeEventListener('pointerdown', away, true); };
  }, []);
  const keys = (e: React.KeyboardEvent<HTMLInputElement>) => {
    e.stopPropagation();
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); return close(); }
    if (e.key === 'Tab' && typed) { e.preventDefault(); return take(pick); }
    if (e.key === 'Enter' && typed) { e.preventDefault(); take(pick); return close(); }
    if (e.key === 'Enter' && !typed) { e.preventDefault(); return close(); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (typed) setAt((pick + (e.key === 'ArrowUp' ? 1 : last)) % (last + 1)); }
    if (e.key === 'Backspace' && !s.query) {
      if (s.terms.length) set({ terms: s.terms.slice(0, -1) });
      else if (s.without.length) set({ without: s.without.slice(0, -1) });
      else if (s.tags.length) set({ tags: s.tags.slice(0, -1) });
    }
  };

  const mark = (t: string, size = 12) => (t.startsWith(COLOUR) ? <span className="size-2.5 shrink-0 rounded-full ring-1 ring-fg/20" style={{ background: SWATCH[label(t)] }} />
    : boardTags.has(t) ? <BoardMark size={size} /> : <Tag size={size} className="shrink-0 opacity-60" />);
  const chip = (t: string, leave: boolean) => (
    <span key={`${leave}${t}`} data-spot-chip={t} data-out={leave || undefined} className={`flex h-6 shrink-0 items-center gap-1.5 rounded-full pl-2.5 pr-1.5 text-body ${leave ? 'bg-[var(--pill-on)] text-fg/60' : 'bg-accent text-(--on-accent)'}`}>
      {t.startsWith(COLOUR) && <span className="size-2 rounded-full ring-1 ring-white/40" style={{ background: SWATCH[label(t)] }} />}
      <span className={leave ? 'line-through' : ''}>{label(t)}</span>
      <button aria-label={`Stop using ${label(t)}`} onClick={() => toggleTag(t, leave)} className="opacity-70 hover:opacity-100"><X size={12} /></button>
    </span>
  );
  const pill = (on: boolean) => `h-7 rounded-full px-3 text-body font-medium ${on ? 'bg-fg/15 text-fg' : 'text-muted hover:text-fg'}`;
  const cloud = every.filter(([t]) => !chosen.has(t)).slice(0, 36);

  return (
    // over the images, centred under them, and only as tall as it needs
    <div className="pointer-events-none fixed bottom-[60px] z-[70] flex justify-center px-20" style={{ left: 'var(--left)', right: 'var(--right)' }}>
      <div data-spotlight className="glass pop pointer-events-auto flex max-h-[min(440px,60vh)] w-full max-w-[720px] flex-col overflow-hidden rounded-dialog !bg-[var(--side-solid)] shadow-(--s-window)">
        {typed ? (
          // tags that loosely match, then the words as they are; nearest the box first
          <div role="listbox" className="flex flex-col-reverse border-b border-fg/10 p-2 text-title">
            {found.map(([t, n], i) => (
              <button key={t} role="option" aria-selected={i === pick} data-spot-found={t} onMouseDown={(e) => e.preventDefault()} onClick={() => take(i)}
                className={`flex h-8 w-full shrink-0 items-center gap-2.5 rounded-item px-2.5 text-left ${i === pick ? 'bg-[var(--pill-on)]' : 'hover:bg-[var(--pill-on)]'}`}>
                {out ? <EyeOff size={13} className="shrink-0 opacity-60" /> : mark(t, 13)}
                <span className="min-w-0 flex-1 truncate">{label(t)}</span>
                <span className="text-small tabular-nums text-[var(--faint)]">{n}</span>
                {i === pick && <kbd className="rounded-[4px] border border-[var(--line)] px-1 font-sans text-small font-medium text-[var(--faint)]">↵</kbd>}
              </button>
            ))}
            <div className="order-last px-2.5 pb-1 pt-0.5 text-small font-medium text-[var(--faint)]">{out ? 'Leave out images tagged' : 'Tags'}</div>
            <button role="option" aria-selected={pick === last} onMouseDown={(e) => e.preventDefault()} onClick={() => take(last)}
              className={`order-first flex h-8 w-full shrink-0 items-center gap-2.5 rounded-item px-2.5 text-left ${pick === last ? 'bg-[var(--pill-on)]' : 'hover:bg-[var(--pill-on)]'}`}>
              <Search size={13} className="shrink-0 opacity-60" />
              <span className="min-w-0 flex-1 truncate">{out ? <>Without “{s.query.trim().slice(1).trim()}” anywhere</> : <>“{s.query.trim()}” anywhere: names, notes and tags</>}</span>
            </button>
          </div>
        ) : (
          <div className="scroll overflow-y-auto border-b border-fg/10">
            {/* tags to add with a click; Option-click or right-click leaves one out */}
            {cloud.length > 0 && (
              <div className="border-b border-fg/10 px-4 py-3">
                <div className="mb-2 text-small font-medium text-[var(--faint)]">Tags <span className="font-normal">· click to add, Option-click to leave out</span></div>
                <div className="flex max-h-[92px] flex-wrap gap-1.5 overflow-y-auto">
                  {cloud.map(([t, n]) => (
                    <button key={t} data-spot-tag={t} title={`${n} ${n === 1 ? 'item' : 'items'}`} onClick={(e) => toggleTag(t, e.altKey)} onContextMenu={(e) => { e.preventDefault(); toggleTag(t, true); }}
                      className="flex h-6 items-center gap-1.5 rounded-full bg-[var(--pill)] px-2.5 text-small text-fg/80 hover:text-fg">{(t.startsWith(COLOUR) || boardTags.has(t)) && mark(t, 11)}{label(t)}</button>
                  ))}
                </div>
              </div>
            )}
            {/* what kind, how they match, in what order */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5">
              <div role="radiogroup" aria-label="Type" className="flex flex-wrap gap-0.5">
                {KINDS.map(([k, name]) => <button key={k} role="radio" aria-checked={s.kind === k} data-spot-kind={k} onClick={() => set({ kind: k })} className={pill(s.kind === k)}>{name}</button>)}
              </div>
              <span className="ml-auto flex items-center gap-1.5 text-small text-muted">
                {s.tags.length > 1 && <button data-spot-match onClick={() => set({ anyTag: !s.anyTag })} className="h-7 rounded-full bg-[var(--pill)] px-2.5 font-medium hover:text-fg">Match {s.anyTag ? 'any' : 'all'}</button>}
                <select data-spot-sort aria-label="Order" value={s.sort === 'shuffle' ? 'manual' : s.sort} onChange={(e) => set({ sort: e.target.value as Sort })} className="h-7 rounded-full bg-[var(--pill)] px-2.5 font-medium text-fg outline-none">
                  {SORTS.map(([k, name]) => <option key={k} value={k}>{name}</option>)}
                </select>
                {(chosen.size > 0 || s.terms.length > 0 || s.kind !== 'all' || s.query) && <button data-spot-clear onClick={clear} className="h-7 rounded-full px-2 hover:text-fg">Clear</button>}
              </span>
            </div>
          </div>
        )}

        {/* what's looked for: filtering the view as it changes */}
        <div className="flex min-h-[56px] flex-wrap items-center gap-1.5 px-4 py-2.5">
          <Search size={18} className="mr-1 shrink-0 text-muted" />
          {s.tags.map((t) => chip(t, false))}
          {s.without.map((t) => chip(t, true))}
          {s.terms.map((t) => (
            <span key={t} data-spot-term={t} className="flex h-6 items-center gap-1 rounded-full bg-[var(--pill-on)] pl-2.5 pr-1.5 text-body">“{t}”<button aria-label={`Stop looking for ${t}`} onClick={() => set({ terms: s.terms.filter((x) => x !== t) })} className="opacity-70 hover:opacity-100"><X size={12} /></button></span>
          ))}
          <input ref={box} data-spot-input autoFocus value={s.query} spellCheck={false} autoComplete="off" aria-label="Search"
            placeholder={chosen.size || s.terms.length ? 'And…' : 'Search, or type a tag. @ leaves one out'}
            onChange={(e) => { set({ query: e.target.value }); setAt(0); }} onKeyDown={keys}
            className="h-8 min-w-[160px] flex-1 bg-transparent text-head outline-none placeholder:text-muted" />
          <span data-spot-count className="shrink-0 text-small tabular-nums text-muted">{s.count} {s.count === 1 ? 'item' : 'items'}</span>
          <button data-spot-done onClick={close} title={`Done (esc or ${mod}F). The filter stays.`} className="ml-1 h-7 shrink-0 rounded-full bg-accent px-3 text-body font-medium text-(--on-accent) hover:brightness-110">Done</button>
        </div>
      </div>
    </div>
  );
}
