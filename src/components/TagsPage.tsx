/** Settings › Tags: every tag in the library, to rename or delete everywhere at once. */
import { useMemo, useState } from 'react';
import { GalleryVerticalEnd, PencilLine, Tag, Trash2 } from 'lucide-react';
import { deleteTags, renameTag, tagCounts, useStore } from '../store';
import { Card, Choice, Field, images } from './Settings';
import { cleanTag, useBoardTags } from './tags';

export function TagsPage() {
  const boardTags = useBoardTags();
  const items = useStore((s) => s.items);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<'name' | 'most' | 'least'>('name');
  const [editing, setEditing] = useState<string | null>(null);
  const [marked, setMarked] = useState<string[]>([]);
  const counts = useMemo(() => tagCounts(items), [items]);
  const typed = cleanTag(query);
  const shown = [...counts].filter(([t]) => t.toLowerCase().includes(typed))
    .sort((a, b) => (sort === 'most' ? b[1] - a[1] : sort === 'least' ? a[1] - b[1] : 0) || a[0].localeCompare(b[0], undefined, { numeric: true }));
  const chosen = marked.filter((t) => counts.has(t)), all = shown.length > 0 && shown.every(([t]) => chosen.includes(t));

  const ask = (tags: string[]) => {
    const on = Object.values(items).filter((i) => !i.trashed && i.tags.some((t) => tags.includes(t))).length;
    useStore.setState({ confirm: {
      title: tags.length === 1 ? `Delete the tag “${tags[0]}”?` : `Delete ${tags.length} tags?`,
      body: `${tags.length === 1 ? 'It comes' : 'They come'} off ${images(on)}. The images themselves stay in your library.`, action: 'Delete',
      run: () => { deleteTags(tags); setMarked([]); },
    } });
  };
  const rename = (from: string, text: string) => {
    setEditing(null);
    const to = cleanTag(text);
    if (!to || to === from) return;
    if (!counts.has(to)) return renameTag(from, to);
    useStore.setState({ confirm: { title: `Combine with “${to}”?`, body: `You already have that tag. Everything tagged “${from}” will be tagged “${to}” instead.`, action: 'Combine', gentle: true, run: () => renameTag(from, to) } });
  };

  if (!counts.size) return <Card><p className="px-6 py-8 text-center text-[13px] text-muted">No tags yet. Right-click an image and choose “Add tag” to make one.</p></Card>;
  return (
    <>
      <p className="mb-4 text-[13px] leading-[18px] text-muted">Renaming or deleting a tag here changes it on every image that has it.</p>
      <div className="mb-3 flex items-center gap-3">
        <Field label="Search tags" value={query} set={setQuery} className="h-9 flex-1" />
        <Choice label="Sort" value={sort} set={setSort} options={[['name', 'By name'], ['most', 'Most used first'], ['least', 'Least used first']]} />
      </div>
      {shown.length > 0 && (
        <div className="mb-2 flex h-7 items-center gap-3 pl-4 pr-1 text-[12.5px] text-muted">
          <label className="flex items-center gap-3">
            <input type="checkbox" aria-label="Choose all" checked={all} onChange={() => setMarked(all ? [] : shown.map(([t]) => t))} className="size-3.5 accent-[var(--color-accent)]" />
            {chosen.length ? `${chosen.length} chosen` : `${shown.length} ${shown.length === 1 ? 'tag' : 'tags'}`}
          </label>
          {chosen.length > 0 && <button data-delete-chosen onClick={() => ask(chosen)} className="ml-auto h-7 rounded-full border border-danger/35 px-3 font-medium text-danger hover:bg-danger/10">Delete {chosen.length === 1 ? 'tag' : `${chosen.length} tags`}…</button>}
        </div>
      )}
      <Card>
        {shown.map(([t, n]) => (
          <div key={t} data-tag-row={t} className="mx-4 flex min-h-[45px] items-center gap-3 border-t border-fg/[0.07] first:border-t-0">
            <input type="checkbox" aria-label={`Choose ${t}`} checked={chosen.includes(t)} onChange={() => setMarked(chosen.includes(t) ? chosen.filter((x) => x !== t) : [...chosen, t])} className="size-3.5 shrink-0 accent-[var(--color-accent)]" />
            {boardTags.has(t) ? <GalleryVerticalEnd size={15} strokeWidth={1.7} aria-label="Board tag" className="shrink-0 opacity-70" /> : <Tag size={15} strokeWidth={1.7} className="shrink-0 opacity-70" />}
            {editing === t ? (
              <input autoFocus aria-label="New name" defaultValue={t} maxLength={60} spellCheck={false} onFocus={(e) => e.target.select()}
                onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = t; e.currentTarget.blur(); } }}
                onBlur={(e) => rename(t, e.target.value)}
                className="h-7 min-w-0 flex-1 rounded-lg bg-[var(--field)] px-2 text-[13.5px] outline-none ring-1 ring-ring" />
            ) : (
              <button title="Rename" onClick={() => setEditing(t)} className="min-w-0 flex-1 truncate text-left text-[13.5px] font-medium">{t}</button>
            )}
            <span className="shrink-0 text-[12px] tabular-nums text-muted">{images(n)}</span>
            <span className="flex shrink-0">
              <button data-rename title="Rename" aria-label={`Rename ${t}`} onClick={() => setEditing(t)} className="grid size-7 place-items-center rounded-full text-muted hover:bg-fg/10 hover:text-fg"><PencilLine size={14} /></button>
              <button data-delete title="Delete" aria-label={`Delete ${t}`} onClick={() => ask([t])} className="grid size-7 place-items-center rounded-full text-muted hover:bg-danger/10 hover:text-danger"><Trash2 size={14} /></button>
            </span>
          </div>
        ))}
        {!shown.length && <p className="py-6 text-center text-[13px] text-muted">No tag like that.</p>}
      </Card>
    </>
  );
}
