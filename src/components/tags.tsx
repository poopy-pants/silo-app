/** Tags: suggestions while typing one, and the part of the right-click menu that puts them on images. */
import { useMemo, useState } from 'react';
import { Check, GalleryVerticalEnd, Minus, Plus } from '../icons';
import { useShallow } from 'zustand/react/shallow';
import { addToBoard, newBoard, tagCounts, tagItems, takeOffBoard, useStore } from '../store';

/** Whether a tag has what's typed: its letters in the same order, with anything between (so “mdbrd” finds “moodboard”). */
export function fuzzy(q: string, tag: string) {
  const t = tag.toLowerCase();
  let at = 0;
  for (const ch of q.replace(/\s+/g, '')) {
    at = t.indexOf(ch, at) + 1;
    if (!at) return false;
  }
  return true;
}

/** A tag as it's kept: no #, no capitals. */
export const cleanTag = (s: string) => s.trim().replace(/^#/, '').toLowerCase();

/** The tags something typed could mean: those that start with it first, then the ones used most. */
export function suggest(counts: Map<string, number>, typed: string, except: string[], most = 8): [string, number][] {
  const starts = (t: string) => +t.toLowerCase().startsWith(typed);
  return [...counts]
    .filter(([t]) => !except.includes(t) && t.toLowerCase().includes(typed))
    .sort((a, b) => starts(b[0]) - starts(a[0]) || b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, most);
}

/** Tags that are a board's name, so they can look different. */
export function useBoardTags() {
  const names = useStore(useShallow((s) => s.boards.map((b) => b.name.trim().toLowerCase())));
  return useMemo(() => new Set(names), [names]);
}
/** The mark on a tag that's a board's name. */
export const BoardMark = ({ size = 11 }: { size?: number }) => <GalleryVerticalEnd data-board-mark size={size} strokeWidth={2.2} aria-label="Board tag" className="shrink-0 opacity-70" />;

/** A tag with the part that was typed in bold. */
export function Marked({ tag, typed }: { tag: string; typed: string }) {
  const m = typed ? tag.toLowerCase().indexOf(typed) : -1;
  return <span className="min-w-0 flex-1 truncate">{m < 0 ? tag : <>{tag.slice(0, m)}<b>{tag.slice(m, m + typed.length)}</b>{tag.slice(m + typed.length)}</>}</span>;
}

/** In the right-click menu: puts tags on every image it's for, or takes them off. Stays open for more. */
export function TagMenu({ ids }: { ids: string[] }) {
  const items = useStore((s) => s.items);
  const [text, setText] = useState('');
  const [at, setAt] = useState(-1); // the tag the arrow keys are on; -1: what's typed
  const counts = useMemo(() => tagCounts(items), [items]);
  const images = ids.map((id) => items[id]).filter(Boolean);
  const typed = cleanTag(text);
  // the ones on them when it opened come first, and stay put while clicking
  const [had] = useState(() => new Set(ids.flatMap((id) => useStore.getState().items[id]?.tags ?? [])));
  const boardTags = useBoardTags();
  const found = [...counts.keys()].filter((t) => t.toLowerCase().includes(typed)).sort((a, b) => +had.has(b) - +had.has(a) || a.localeCompare(b));
  const on = (t: string) => images.filter((i) => i.tags.includes(t)).length;
  const toggle = (t: string) => { tagItems(ids, t, on(t) < images.length); setText(''); setAt(-1); };
  const add = () => {
    for (const t of text.split(',').map(cleanTag)) if (t) tagItems(ids, t);
    setText('');
  };
  const key = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setAt(((at + 1 + (e.key === 'ArrowDown' ? 1 : found.length)) % (found.length + 1)) - 1);
    }
    if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); if (found[at]) toggle(found[at]); else add(); }
  };
  const row = 'flex h-9 w-full items-center gap-2.5 rounded-item px-2.5 text-left hover:bg-[var(--pill-on)]';
  return (
    <div data-tagmenu className="w-56">
      <input autoFocus aria-label="Add a tag" spellCheck={false} autoComplete="off" value={text} placeholder={images.length > 1 ? `Tag ${images.length} images…` : 'Type a tag…'}
        onChange={(e) => { setText(e.target.value); setAt(-1); }} onKeyDown={key}
        className="mb-1 h-8 w-full rounded-full bg-[var(--field)] px-2.5 outline-none ring-1 ring-[var(--line)] placeholder:text-muted focus:ring-ring" />
      {typed && !counts.has(typed) && (
        <button onClick={add} className={`${row} ${at < 0 ? 'bg-[var(--pill-on)]' : ''}`}><Plus size={14} className="shrink-0" /><span className="truncate">Add “{typed}”</span></button>
      )}
      <div className="scroll max-h-56 overflow-y-auto">
        {found.map((t, i) => {
          const n = on(t);
          return (
            <button key={t} data-pick={t} role="menuitemcheckbox" aria-checked={n === images.length ? true : n ? 'mixed' : false} title={n ? (n === images.length ? 'Click to take it off' : `On ${n} of ${images.length}. Click to add it to all.`) : 'Click to add it'}
              onMouseDown={(e) => e.preventDefault()} onClick={() => toggle(t)} className={`${row} ${i === at ? 'bg-[var(--pill-on)]' : ''}`}>
              <span className="w-3.5 shrink-0 text-accent">{n === images.length ? <Check size={14} strokeWidth={2.6} /> : n ? <Minus size={14} strokeWidth={2.6} /> : null}</span>
              <Marked tag={t} typed={typed} />
              {boardTags.has(t) && <BoardMark />}
            </button>
          );
        })}
      </div>
      {!found.length && !typed && <p className="px-2 py-1.5 text-small text-muted">No tags yet. Type one and press Enter.</p>}
    </div>
  );
}

/** In the right-click menu, when there are lots of boards: find one by typing, and tick it to put the images on it or take them off. */
export function BoardMenu({ ids }: { ids: string[] }) {
  const { boards, members, archived } = useStore(useShallow((s) => ({ boards: s.boards, members: s.members, archived: s.settings.archived })));
  const [text, setText] = useState('');
  const [at, setAt] = useState(-1);
  const on = (b: string) => ids.filter((id) => members[b]?.includes(id)).length;
  const [had] = useState(() => new Set(boards.filter((b) => on(b.id) > 0).map((b) => b.id)));
  const typed = text.trim().toLowerCase();
  const found = boards.filter((b) => !archived.includes(b.id) && b.name.toLowerCase().includes(typed)).sort((a, b) => +had.has(b.id) - +had.has(a.id));
  const toggle = (b: string) => { if (on(b) === ids.length) takeOffBoard(ids, b); else addToBoard(ids, b); setText(''); setAt(-1); };
  const add = () => { if (!typed) return; const b = newBoard(null, text.trim()); addToBoard(ids, b.id); setText(''); };
  const key = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setAt(((at + 1 + (e.key === 'ArrowDown' ? 1 : found.length)) % (found.length + 1)) - 1);
    }
    if (e.key === 'Enter') { e.preventDefault(); if (found[at]) toggle(found[at].id); else if (found.length === 1 && typed) toggle(found[0].id); else add(); }
  };
  const row = 'flex h-9 w-full items-center gap-2.5 rounded-item px-2.5 text-left hover:bg-[var(--pill-on)]';
  return (
    <div data-boardmenu className="w-56">
      <input autoFocus aria-label="Find a board" spellCheck={false} autoComplete="off" value={text} placeholder="Find a board…"
        onChange={(e) => { setText(e.target.value); setAt(-1); }} onKeyDown={key}
        className="mb-1 h-8 w-full rounded-full bg-[var(--field)] px-2.5 outline-none ring-1 ring-[var(--line)] placeholder:text-muted focus:ring-ring" />
      {typed && !boards.some((b) => b.name.toLowerCase() === typed) && (
        <button data-new-board onClick={add} className={`${row} ${at < 0 && found.length !== 1 ? 'bg-[var(--pill-on)]' : ''}`}><Plus size={14} className="shrink-0" /><span className="truncate">New board “{text.trim()}”</span></button>
      )}
      <div className="scroll max-h-56 overflow-y-auto">
        {found.map((b, i) => {
          const n = on(b.id);
          return (
            <button key={b.id} data-pick-board={b.name} role="menuitemcheckbox" aria-checked={n === ids.length ? true : n ? 'mixed' : false} title={n ? (n === ids.length ? 'Click to take them off' : `On ${n} of ${ids.length}. Click to add the rest.`) : 'Click to add'}
              onMouseDown={(e) => e.preventDefault()} onClick={() => toggle(b.id)} className={`${row} ${i === at ? 'bg-[var(--pill-on)]' : ''}`}>
              <span className="w-3.5 shrink-0 text-accent">{n === ids.length ? <Check size={14} strokeWidth={2.6} /> : n ? <Minus size={14} strokeWidth={2.6} /> : null}</span>
              <Marked tag={b.name} typed={typed} />
            </button>
          );
        })}
      </div>
      {!found.length && !typed && <p className="px-2 py-1.5 text-small text-muted">No boards yet. Type a name and press Enter.</p>}
    </div>
  );
}
