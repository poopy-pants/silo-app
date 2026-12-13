/** The tags images share, and + for more: a field that suggests the ones already used elsewhere. */
import { useMemo, useState, type ReactNode } from 'react';
import { Plus, Tag, X } from 'lucide-react';
import { tagCounts, tagItems, useStore } from '../store';
import { BoardMark, cleanTag, Marked, suggest, useBoardTags } from './tags';

export function TagField({ ids, more }: { ids: string[]; more?: ReactNode }) {
  const items = useStore((s) => s.items);
  const [text, setText] = useState('');
  const [typing, setTyping] = useState(false);
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(-1); // the suggestion the arrow keys are on

  const shared = useMemo(() => {
    const all = ids.map((id) => items[id]?.tags ?? []);
    return all[0]?.filter((t) => all.every((l) => l.includes(t))) ?? [];
  }, [items, ids]);
  const counts = useMemo(() => tagCounts(items), [items]);
  const boardTags = useBoardTags();
  const typed = cleanTag(text);
  const found = suggest(counts, typed, shared);

  const add = (words: string) => {
    for (const w of new Set(words.split(',').map(cleanTag))) if (w) tagItems(ids, w);
    setText('');
    setAt(-1);
  };
  const pick = (t: string) => { tagItems(ids, t); setText(''); setAt(-1); };
  const key = (e: React.KeyboardEvent<HTMLInputElement>) => {
    e.stopPropagation();
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setOpen(true);
      // one step above the first is the word as it was typed
      if (found.length) setAt((n) => ((n + 1 + (e.key === 'ArrowDown' ? 1 : found.length)) % (found.length + 1)) - 1);
    }
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      if (open && found[at]) pick(found[at][0]); else add(text);
    }
    if (e.key === 'Escape') { if (open && found.length && text) { setText(''); setAt(-1); } else e.currentTarget.blur(); }
  };

  return (
    <div className="relative">
      <div className="flex flex-wrap gap-2">
        {shared.map((t) => (
          <span key={t} title={boardTags.has(t) ? 'A board’s name' : undefined} className="flex h-[26px] items-center gap-1 rounded-[7px] bg-[var(--pill-on)] pl-2.5 pr-1.5 text-[12.5px]">
            {boardTags.has(t) && <BoardMark />}{t}
            <button title={`Remove ${t}`} onClick={() => tagItems(ids, t, false)}><X size={12} className="text-muted hover:text-fg" /></button>
          </span>
        ))}
        {typing ? (
          <input data-field="tag" autoFocus role="combobox" aria-expanded={open && found.length > 0} aria-label="Add a tag" autoComplete="off" spellCheck={false} value={text} placeholder="Type a tag…"
            onChange={(e) => { setText(e.target.value); setAt(-1); setOpen(true); }}
            onFocus={() => setOpen(true)} onBlur={() => { add(text); setOpen(false); setTyping(false); }} onKeyDown={key}
            className="h-[26px] w-32 rounded-[7px] bg-[var(--field)] px-2.5 text-[12.5px] outline-none ring-1 ring-ring placeholder:text-muted" />
        ) : (
          <button data-add="tags" data-field="tag-add" aria-label="Add a tag" onClick={() => setTyping(true)} className="grid size-[26px] place-items-center rounded-[7px] bg-[var(--pill)] text-muted hover:bg-[var(--pill-on)] hover:text-fg"><Plus size={15} /></button>
        )}
        {more}
      </div>
      {typing && open && found.length > 0 && (
        <div data-suggestions role="listbox" className="glass !bg-[color-mix(in_srgb,var(--side-solid)_88%,var(--fg))] absolute inset-x-0 top-full z-10 mt-1.5 rounded-xl p-1.5 text-[13px]">
          <div className="px-2 pb-1 pt-0.5 text-[11px] font-semibold uppercase text-[var(--faint)]">{typed ? 'Matching tags' : 'Your tags'}</div>
          {found.map(([t, n], i) => (
            // the field keeps the cursor, so several can be picked one after another
            <button key={t} role="option" aria-selected={i === at} data-suggest={t} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(t)}
              className={`flex h-7 w-full items-center gap-2 rounded-md px-2 text-left hover:bg-[var(--pill-on)] ${i === at ? 'bg-[var(--pill-on)]' : ''}`}>
              <Tag size={13} className="shrink-0 opacity-60" />
              <Marked tag={t} typed={typed} />
              <span className="text-[11px] text-[var(--faint)]">{n}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
