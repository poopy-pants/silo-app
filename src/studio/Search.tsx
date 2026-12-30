/**
 * ⌘F, or the magnifier at the top: a search bar at the bottom, like Silo's. Typing suggests tags (Studio's own, and
 * pictures' tags in Silo) that loosely match; Tab keeps one as a chip and goes on, Enter keeps it and is done, @ or - first
 * leaves it out. Words that aren't tags look everywhere: notes, documents, to-dos, names, captions. Whatever doesn't fit
 * fades on the canvas while you look; what fits in other spaces is listed, a click away. Esc puts it away; the filter stays
 * until it's cleared.
 */
import { EyeOff, Search as Glass, Tag, X } from '../icons';
import { useEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import { colourName } from '../colours';
import { shownAs } from './codes';
import { cleanTag, fuzzy } from '../components/tags';
import { useStore } from '../store';
import type { Item } from '../types';
import { fit } from './Canvas';
import { seenAt, type El, type Topic } from './model';
import { enter, select, useStudio } from './state';

type Kind = 'all' | 'note' | 'doc' | 'todo' | 'image' | 'swatch' | 'folder' | 'text';
const KINDS: [Kind, string][] = [['all', 'All'], ['note', 'Notes'], ['doc', 'Documents'], ['todo', 'To-dos'], ['image', 'Pictures'], ['swatch', 'Colours'], ['folder', 'Folders'], ['text', 'Text']];
const NAME: Record<string, string> = { note: 'Note', text: 'Text', folder: 'Folder', image: 'Picture', grid: 'Grid', swatch: 'Colour', todo: 'To-do list', doc: 'Document', link: 'Link', quote: 'Quote', table: 'Table', frame: 'Frame', mind: 'Mind map', stack: 'Stack' };

interface Find { open: boolean; query: string; tags: string[]; without: string[]; terms: string[]; kind: Kind }
export const useFind = create<Find>(() => ({ open: false, query: '', tags: [], without: [], terms: [], kind: 'all' }));
const setF = useFind.setState;
export const filtering = (f: Find) => f.tags.length + f.without.length + f.terms.length > 0 || f.kind !== 'all' || hasWords(f.query);
export const clearFind = () => setF({ query: '', tags: [], without: [], terms: [], kind: 'all' });

/** A thing's tags: its own, or a picture's in Silo. */
export const tagsOf = (e: El, items: Record<string, Item>) => (e.kind === 'image' && e.item ? items[e.item]?.tags ?? [] : e.tags ?? []).map((t) => t.toLowerCase());

const topicsOf = (t: Topic): string[] => [t.text, ...t.kids.flatMap(topicsOf)];
/** What it's called, and all its words. */
export function wordsOf(e: El, items: Record<string, Item>) {
  const item = e.item ? items[e.item] : undefined;
  const label = e.kind === 'image' ? (e.caption || item?.name || 'Picture')
    : e.kind === 'swatch' ? `${e.text || colourName(e.color ?? '#000')} ${(e.color ?? '').toUpperCase()}${e.code && e.code !== 'hex' ? ` ${shownAs(e.color ?? '', e.code)}` : ''}`
    : e.kind === 'todo' ? (e.title || 'To-do list') : e.kind === 'grid' ? (e.title || 'Grid')
    : e.kind === 'mind' ? (e.node?.text || 'Mind map') : e.kind === 'table' ? (e.rows?.[0]?.filter(Boolean).join(' · ') || 'Table')
    : (e.text || e.title || NAME[e.kind] || '').split('\n')[0].replace(/^#+\s*/, '');
  const all = [label, e.text, e.title, e.caption, (e.html ?? '').replace(/<[^>]+>/g, ' '), ...(e.tasks ?? []).map((t) => t.text), ...(e.rows ?? []).flat(), ...(e.node ? topicsOf(e.node) : []), e.url, e.site?.title, ...(e.tags ?? []), item?.name, ...(item?.tags ?? []), item?.notes, item?.words].filter(Boolean).join(' ').toLowerCase();
  return { label, all };
}

/** Whether a thing fits what's being looked for. */
export function fits(e: El, f: Find, items: Record<string, Item>) {
  if (e.kind === 'arrow' || e.kind === 'grid' || e.kind === 'ink' || (e.kind === 'stack' && !e.text)) return false;
  if (f.kind !== 'all' && e.kind !== f.kind) return false;
  const tags = tagsOf(e, items), { all } = wordsOf(e, items);
  const words = [...f.terms, ...(f.query.trim() && !/^\s*[-@]/.test(f.query) ? [f.query.trim()] : [])];
  return f.tags.every((t) => tags.includes(t)) && !f.without.some((t) => tags.includes(t))
    && words.every((w) => (w.startsWith('-') ? !all.includes(w.slice(1).toLowerCase()) : all.includes(w.toLowerCase())));
}

/** The things in this space that fit, when something's being looked for; null when nothing is. */
export function useFits(space: string): Set<string> | null {
  const f = useFind(), els = useStudio((s) => s.doc.els), items = useStore((s) => s.items);
  return useMemo(() => {
    if (!filtering(f)) return null;
    const ok = new Set<string>();
    for (const e of Object.values(els)) if (e.space === space && fits(e, f, items)) { ok.add(e.id); if (e.in) ok.add(e.in); }
    return ok;
  }, [f, els, items, space]);
}

/** Whether there are words in what's typed: a space, or only the - or @ that leaves something out, isn't anything to look for. */
export const hasWords = (q: string) => !!cleanTag(q.replace(/^\s*[-@]/, ''));
/** Puts the search away. Words still being typed become part of the filter, so the chips at the top say all of it; nothing is just nothing. */
function putAway() {
  const f = useFind.getState(), w = f.query.trim().replace(/^@/, '-');
  setF({ open: false, query: '', ...(hasWords(f.query) && !f.terms.includes(w) ? { terms: [...f.terms, w] } : {}) });
}

export function Search() {
  const f = useFind(), doc = useStudio((s) => s.doc), space = useStudio((s) => s.space), items = useStore((s) => s.items);
  const [at, setAt] = useState(0);
  const [others, setOthers] = useState(false);
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'f' && useStudio.getState().open) { e.preventDefault(); e.stopImmediatePropagation(); if (useFind.getState().open) putAway(); else setF({ open: true }); }
      else if (e.key === 'Escape' && useFind.getState().open) { e.preventDefault(); e.stopImmediatePropagation(); putAway(); }
    };
    const ask = () => setF({ open: true });
    // a click anywhere else puts it away; what's chosen stays, as chips at the top
    const away = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (!useFind.getState().open || !t?.closest || t.closest('[data-studio-find], [aria-label^="Find anything"], [data-find-chips]')) return;
      putAway();
    };
    addEventListener('keydown', key, true); addEventListener('studio-search', ask); addEventListener('pointerdown', away, true);
    return () => { removeEventListener('keydown', key, true); removeEventListener('studio-search', ask); removeEventListener('pointerdown', away, true); };
  }, []);
  // every tag there is, most used first
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of Object.values(doc.els)) for (const t of new Set(tagsOf(e, items))) m.set(t, (m.get(t) ?? 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [doc.els, items]);
  const matches = useMemo(() => (filtering(f) ? Object.values(doc.els).filter((e) => fits(e, f, items)) : []), [f, doc.els, items]);
  if (!f.open) return null;

  const out = /^\s*[-@]/.test(f.query), typed = cleanTag(f.query.replace(/^\s*[-@]/, ''));
  const chosen = new Set([...f.tags, ...f.without]);
  const found = typed ? counts.filter(([t]) => !chosen.has(t) && fuzzy(typed, t)).sort((a, b) => +b[0].startsWith(typed) - +a[0].startsWith(typed)).slice(0, 7) : [];
  const last = found.length, pick = Math.min(at, last);
  const here = matches.filter((e) => e.space === space), away = matches.filter((e) => e.space !== space);
  const toggle = (t: string, leave: boolean) => {
    const s = useFind.getState();
    if (leave) setF({ without: s.without.includes(t) ? s.without.filter((x) => x !== t) : [...s.without, t], tags: s.tags.filter((x) => x !== t) });
    else setF({ tags: s.tags.includes(t) ? s.tags.filter((x) => x !== t) : [...s.tags, t], without: s.without.filter((x) => x !== t) });
  };
  const take = (i: number) => {
    if (i < last) toggle(found[i][0], out);
    else if (hasWords(f.query)) { const w = f.query.trim().replace(/^@/, '-'); if (!f.terms.includes(w)) setF({ terms: [...f.terms, w] }); }
    setF({ query: '' }); setAt(0); box.current?.focus();
  };
  const go = (e: El) => {
    const at = seenAt(useStudio.getState().doc.els, e.id);
    enter(e.space); select([at]); setOthers(false);
    requestAnimationFrame(() => fit(document.querySelector('[data-studio-stage]')?.getBoundingClientRect() ?? null, [at === e.id ? e.in ?? e.id : at]));
  };
  const keys = (e: React.KeyboardEvent<HTMLInputElement>) => {
    e.stopPropagation();
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); return putAway(); }
    if (e.key === 'Escape') { e.preventDefault(); return putAway(); }
    if (e.key === 'Tab' && typed) { e.preventDefault(); return take(pick); }
    if (e.key === 'Enter') { e.preventDefault(); if (typed) take(pick); return putAway(); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (typed) setAt((pick + (e.key === 'ArrowUp' ? 1 : last)) % (last + 1)); }
    if (e.key === 'Backspace' && !f.query) {
      if (f.terms.length) setF({ terms: f.terms.slice(0, -1) });
      else if (f.without.length) setF({ without: f.without.slice(0, -1) });
      else if (f.tags.length) setF({ tags: f.tags.slice(0, -1) });
    }
  };
  const chip = (t: string, leave: boolean) => (
    <span key={`${leave}${t}`} className={`flex h-6 shrink-0 items-center gap-1.5 rounded-full pl-2.5 pr-1.5 text-body ${leave ? 'bg-(--s-shade)/[0.08] text-(--s-muted)' : 'bg-(--s-select) text-(--on-accent)'}`}>
      <span className={leave ? 'line-through' : ''}>{t}</span>
      <button aria-label={`Stop using ${t}`} onClick={() => toggle(t, leave)} className="opacity-70 hover:opacity-100"><X size={12} /></button>
    </span>
  );
  const pill = (on: boolean) => `h-7 rounded-full px-3 text-body font-medium ${on ? 'bg-(--s-on) text-(--s-on-ink)' : 'text-(--s-muted) hover:text-(--s-ink)'}`;
  const row = 'flex h-8 w-full shrink-0 items-center gap-2.5 rounded-item px-2.5 text-left';
  const cloud = counts.filter(([t]) => !chosen.has(t)).slice(0, 36);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[60px] z-[45] flex justify-center px-24">
      <div data-studio-find className="pointer-events-auto flex max-h-[min(460px,62vh)] w-full max-w-[720px] flex-col overflow-hidden rounded-dialog bg-(--s-panel) text-(--s-ink) shadow-(--s-window)" onPointerDown={(e) => e.stopPropagation()}>
        {typed ? (
          <div role="listbox" className="flex flex-col-reverse border-b border-(--s-shade)/10 p-2 text-title">
            {found.map(([t, n], i) => (
              <button key={t} role="option" aria-selected={i === pick} onMouseDown={(e) => e.preventDefault()} onClick={() => take(i)} className={`${row} ${i === pick ? 'bg-(--s-shade)/[0.07]' : 'hover:bg-(--s-shade)/[0.08]'}`}>
                {out ? <EyeOff size={13} className="opacity-60" /> : <Tag size={13} className="opacity-60" />}
                <span className="min-w-0 flex-1 truncate">{t}</span>
                <span className="text-small tabular-nums text-(--s-muted)">{n}</span>
                {i === pick ? <kbd className="rounded-[4px] border border-(--s-shade)/15 px-1 font-sans text-small font-medium text-(--s-muted)">↵</kbd> : null}
              </button>
            ))}
            <div className="order-last px-2.5 pb-1 pt-0.5 text-small font-medium text-(--s-muted)">{out ? 'Leave out things tagged' : 'Tags'}</div>
            <button role="option" aria-selected={pick === last} onMouseDown={(e) => e.preventDefault()} onClick={() => take(last)} className={`order-first ${row} ${pick === last ? 'bg-(--s-shade)/[0.07]' : 'hover:bg-(--s-shade)/[0.08]'}`}>
              <Glass size={13} className="opacity-60" />
              <span className="min-w-0 flex-1 truncate">{out ? <>Without “{f.query.trim().slice(1).trim()}” anywhere</> : <>“{f.query.trim()}” anywhere: notes, documents, to-dos, names and tags</>}</span>
            </button>
          </div>
        ) : (
          <div data-scroll className="overflow-y-auto border-b border-(--s-shade)/10">
            {others && away.length ? (
              <div className="border-b border-(--s-shade)/10 p-2">
                <div className="px-2.5 pb-1 text-small font-medium text-(--s-muted)">In other spaces</div>
                {away.slice(0, 30).map((e) => (
                  <button key={e.id} onClick={() => go(e)} className={`${row} hover:bg-(--s-shade)/[0.08]`}>
                    <span className="w-20 shrink-0 text-label text-(--s-muted)">{NAME[e.kind]}</span>
                    <span className="min-w-0 flex-1 truncate text-title">{wordsOf(e, items).label}</span>
                    <span className="shrink-0 text-label text-(--s-muted)">{doc.spaces[e.space]?.name}</span>
                  </button>
                ))}
              </div>
            ) : null}
            {cloud.length ? (
              <div className="border-b border-(--s-shade)/10 px-4 py-3">
                <div className="mb-2 text-small font-medium text-(--s-muted)">Tags <span className="font-normal">· click to add, Option-click to leave out</span></div>
                <div className="flex max-h-[92px] flex-wrap gap-1.5 overflow-y-auto">
                  {cloud.map(([t, n]) => (
                    <button key={t} title={`${n} ${n === 1 ? 'thing' : 'things'}`} onClick={(e) => toggle(t, e.altKey)} onContextMenu={(e) => { e.preventDefault(); toggle(t, true); }}
                      className="flex h-6 items-center rounded-full bg-(--s-shade)/[0.06] px-2.5 text-small text-(--s-body) hover:text-(--s-ink)">{t}</button>
                  ))}
                </div>
              </div>
            ) : <p className="px-4 py-3 text-small text-(--s-muted)">No tags yet. Add some from the Tags button over anything you choose.</p>}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5">
              <div className="flex flex-wrap gap-0.5">{KINDS.map(([k, name]) => <button key={k} onClick={() => setF({ kind: k })} className={pill(f.kind === k)}>{name}</button>)}</div>
              {filtering(f) ? <button onClick={clearFind} className="ml-auto h-7 rounded-full px-2 text-small text-(--s-muted) hover:text-(--s-ink)">Clear</button> : null}
            </div>
          </div>
        )}
        <div className="flex min-h-[56px] flex-wrap items-center gap-1.5 px-4 py-2.5">
          <Glass size={18} className="mr-1 shrink-0 text-(--s-muted)" />
          {f.tags.map((t) => chip(t, false))}
          {f.without.map((t) => chip(t, true))}
          {f.terms.map((t) => (
            <span key={t} className="flex h-6 items-center gap-1 rounded-full bg-(--s-shade)/[0.08] pl-2.5 pr-1.5 text-body">“{t}”<button aria-label={`Stop looking for ${t}`} onClick={() => setF({ terms: f.terms.filter((x) => x !== t) })} className="opacity-70 hover:opacity-100"><X size={12} /></button></span>
          ))}
          <input ref={box} autoFocus value={f.query} spellCheck={false} autoComplete="off" aria-label="Search"
            placeholder={chosen.size || f.terms.length ? 'And…' : 'Search, or type a tag. @ leaves one out'}
            onChange={(e) => { setF({ query: e.target.value }); setAt(0); }} onKeyDown={keys}
            className="h-8 min-w-[160px] flex-1 bg-transparent text-head outline-none placeholder:text-(--s-muted)" />
          {filtering(f) ? (
            <span className="flex shrink-0 items-center gap-2 text-small tabular-nums text-(--s-muted)">
              {here.length} here
              {away.length ? <button onClick={() => setOthers(!others)} className="rounded-full px-2 py-0.5 hover:bg-(--s-shade)/[0.08] hover:text-(--s-ink)">· {away.length} in other spaces</button> : null}
            </span>
          ) : null}
          <button onClick={() => putAway()} title="Done (esc). The filter stays." className="ml-1 h-7 shrink-0 rounded-full bg-(--s-select) px-3 text-body font-medium text-(--on-accent) hover:brightness-110">Done</button>
        </div>
      </div>
    </div>
  );
}

/** At the top while a filter's on and the bar's put away: what it is, to open it again or clear it. */
export function FindChips() {
  const f = useFind();
  if (f.open || !filtering(f)) return null;
  return (
    <span className="flex items-center gap-1 rounded-full bg-(--s-select)/10 py-0.5 pl-2.5 pr-1 text-small text-(--s-select)">
      <button onClick={() => setF({ open: true })} className="max-w-60 truncate">{[...f.tags, ...f.without.map((t) => `−${t}`), ...f.terms.map((t) => `“${t}”`), ...(f.kind !== 'all' ? [KINDS.find((k) => k[0] === f.kind)![1]] : [])].join(' · ')}</button>
      <button title="Clear the filter" onClick={clearFind} className="grid size-5 place-items-center rounded-full hover:bg-(--s-select)/15"><X size={12} /></button>
    </span>
  );
}
