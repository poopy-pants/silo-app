/** The app's colour, taken from a picture. */
import { useEffect, useRef, useState } from 'react';
import { FolderOpen, Image, Search, X } from '../icons';
import { backend } from '../backend';
import { alike, liveliest, paletteOf, standout } from '../colours';
import type { Accent } from '../look';
import { say, setAccent, setting, useStore } from '../store';
import type { Item } from '../types';
import { below } from './bits';

/** Colours the app to match a picture: in the colour that stands out in it, with its other ones kept at hand in Settings. */
async function match(src: string, known: string[]) {
  try {
    const main = known.length ? known : await paletteOf(src), star = await standout(src).catch(() => undefined);
    const palette = [...(star ? [star] : []), ...main].map((c) => c.toLowerCase()).filter((c, n, l) => /^#[0-9a-f]{6}$/.test(c) && !l.slice(0, n).some((o) => alike(o, c))).slice(0, 5), best = star ?? liveliest(palette);
    if (!best) throw 0;
    setting({ palette });
    setAccent(best.toLowerCase() as Accent);
  } catch { say("That picture's colours couldn't be read."); }
}
export async function themeFrom(from: Item | File) {
  if (!(from instanceof File)) return match(backend.url(from.id, 'thumb'), from.colors ?? []);
  const src = URL.createObjectURL(from);
  await match(src, []);
  URL.revokeObjectURL(src);
}

/** Settings › Appearance: the colours of the picture it came from, and choosing another. */
export function FromImage() {
  const palette = useStore((s) => s.settings.palette), accent = useStore((s) => s.accent);
  return (
    <span className="flex items-center gap-2">
      {palette.map((c) => <button key={c} title={c.toUpperCase()} aria-label={`Colour the app in ${c}`} aria-pressed={accent === c} onClick={() => setAccent(c as Accent)} className="size-5 shrink-0 rounded-full ring-1 ring-inset ring-(--s-shade)/15" style={{ background: c, boxShadow: accent === c ? 'var(--picked)' : undefined }} />)}
      <button data-from-image aria-haspopup="dialog" onClick={(e) => useStore.setState({ menu: { ...below(e, true), entries: [], panel: () => <Pictures /> } })} className="ml-1 h-8 shrink-0 rounded-full bg-(--s-shade)/[0.08] px-4 text-body font-medium text-(--s-ink) hover:bg-(--s-shade)/[0.14]">Choose…</button>
    </span>
  );
}

/** The library's pictures, newest first: one click tries a picture's colours, and another click another's. */
function Pictures() {
  const items = useStore((s) => s.items), file = useRef<HTMLInputElement>(null), [q, setQ] = useState(''), box = useRef<HTMLInputElement>(null);
  // once the menu has taken its place
  useEffect(() => { const t = setTimeout(() => box.current?.focus({ preventScroll: true }), 60); return () => clearTimeout(t); }, []);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean), all = Object.values(items).filter((i) => !i.trashed && !i.missing);
  const some = all.filter((i) => { const hay = `${i.name} ${i.tags.join(' ')} ${i.notes ?? ''} ${i.words ?? ''}`.toLowerCase(); return words.every((w) => hay.includes(w)); }).sort((a, b) => b.addedAt - a.addedAt).slice(0, words.length ? 200 : 60);
  return (
    <div data-pictures className="w-[288px]">
      {all.length > 0 && (
        <label className="mx-1 mb-1.5 mt-1 flex h-8 items-center gap-1.5 rounded-full bg-[var(--field)] px-2.5 text-body ring-1 ring-[var(--line)] focus-within:ring-ring">
          <Search size={14} className="shrink-0 text-muted" />
          <input ref={box} value={q} placeholder="Search names and tags" spellCheck={false} autoComplete="off" aria-label="Search pictures" onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => { if (e.key !== 'Escape') e.stopPropagation(); }} className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted" />
          {q && <button aria-label="Clear" title="Clear" onClick={() => setQ('')} className="text-muted hover:text-fg"><X size={13} /></button>}
        </label>
      )}
      {some.length ? (
        // rows of a set height: left to work it out, a scrolling grid squeezes them into each other
        <div className="scroll grid max-h-[278px] auto-rows-[64px] grid-cols-4 gap-1.5 overflow-y-auto p-1">
          {some.map((i) => (
            <button key={i.id} title={i.name} aria-label={`Match ${i.name}`} onClick={() => void themeFrom(i)} className="h-full min-w-0 overflow-hidden rounded-tile bg-(--s-shade)/[0.06] outline-offset-1 outline-ring hover:outline hover:outline-2">
              <img src={backend.url(i.id, 'thumb')} alt="" loading="lazy" draggable={false} className="size-full object-cover" />
            </button>
          ))}
        </div>
      ) : <p className="grid place-items-center gap-2 px-4 py-6 text-center text-small text-muted"><Image size={20} strokeWidth={1.6} />{all.length ? `Nothing called “${q.trim()}”` : 'Your library has no pictures yet.'}</p>}
      <div className="mx-2 my-1.5 h-px bg-[var(--line)]" />
      <button onClick={() => file.current?.click()} className="flex h-9 w-full items-center gap-2.5 rounded-item px-2.5 text-left hover:bg-[var(--pill-on)]"><FolderOpen size={15} className="shrink-0 opacity-80" />From your computer…</button>
      <input ref={file} type="file" accept="image/*" aria-label="A picture from your computer" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void themeFrom(f); }} />
    </div>
  );
}
