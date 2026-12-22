/** Edit libraries: open, rename or delete them. */
import { useEffect, useState } from 'react';
import { Check, FolderInput, GalleryHorizontal, ListX, PencilLine, Plus, Trash2 } from '../icons';
import { backend, native } from '../backend';
import { deleteLibrary, findLibrary, forgetLibrary, renameLibrary, switchLibrary, useStore } from '../store';
import type { Shelved } from '../types';
import { IconButton } from './bits';
import { askNewLibrary } from './menus';

const close = () => useStore.setState({ managing: false });

export function Libraries() {
  const open = useStore((s) => s.managing);
  return open ? <Window /> : null;
}

function Window() {
  const info = useStore((s) => s.info)!;
  const asking = useStore((s) => !!s.confirm);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [renaming, setRenaming] = useState<string | null>(null);
  useEffect(() => { void backend.libraryCounts().then(setCounts).catch(() => {}); }, [info]);
  useEffect(() => {
    if (asking) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [asking]);

  const ask = useStore.setState;
  const askDelete = (l: Shelved) => ask({ confirm: {
    title: `Delete “${l.name}”?`,
    body: l.missing ? "Its folder can't be found, so it just comes off the list."
      : native ? 'Its images and boards go to the Bin on your computer, where you can still get them back.'
      : 'Its images and boards are deleted for good. The files on your computer stay.',
    action: 'Delete', run: () => void deleteLibrary(l.path),
  } });
  const askForget = (l: Shelved) => ask({ confirm: {
    title: `Take “${l.name}” off the list?`,
    body: `Nothing is deleted. Its images stay in ${l.path}, and you can import that folder again any time.`,
    action: 'Take off', run: () => void forgetLibrary(l.path),
  } });

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-(--s-veil)" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div data-libraries role="dialog" aria-label="Libraries" className="glass pop flex max-h-[76vh] w-[440px] flex-col rounded-dialog p-5">
        <p className="text-center text-head font-semibold">Libraries</p>
        <div className="scroll -mx-2 mt-4 min-h-0 flex-1 overflow-y-auto">
          {info.libraries.map((l) => {
            const here = l.path === info.libraryPath;
            // there's always one left to be in
            const last = here && !info.libraries.some((o) => o !== l && !o.missing);
            const n = counts[l.path];
            return (
              <div key={l.path} data-row={l.name} className={`flex h-[52px] items-center gap-1 rounded-panel px-3 ${here ? 'bg-[var(--row)]' : 'hover:bg-[var(--row)]'}`}>
                <GalleryHorizontal size={17} strokeWidth={1.6} className="mr-2.5 shrink-0 opacity-80" />
                {renaming === l.path ? (
                  <input autoFocus defaultValue={l.name} maxLength={60} onFocus={(e) => e.target.select()}
                    onBlur={(e) => { setRenaming(null); void renameLibrary(l.path, e.target.value); }}
                    onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = l.name; e.currentTarget.blur(); } }}
                    className="mr-2 h-7 min-w-0 flex-1 rounded-[4px] bg-[var(--field)] px-2 outline-none ring-1 ring-ring" />
                ) : (
                  <button title={native ? l.path : undefined} disabled={l.missing} onClick={() => { if (!here) void switchLibrary(l.path); }} className="min-w-0 flex-1 text-left disabled:opacity-50">
                    <span className="block truncate text-title font-medium leading-[18px]">{l.name}</span>
                    <span className="block truncate text-small leading-4 text-muted">
                      {[l.missing ? "Can't be found" : n === undefined ? '' : `${n} ${n === 1 ? 'image' : 'images'}`, here ? 'open now' : ''].filter(Boolean).join(', ')}
                    </span>
                  </button>
                )}
                {here && <Check size={16} className="mr-1 shrink-0 text-accent" />}
                <IconButton title="Rename" onClick={() => setRenaming(l.path)}><PencilLine size={15} strokeWidth={1.8} /></IconButton>
                {native && <IconButton title={last ? "The only library can't come off the list" : 'Take off the list (keeps its images)'} disabled={last} onClick={() => askForget(l)}><ListX size={16} strokeWidth={1.8} /></IconButton>}
                <IconButton title={last ? "The only library can't be deleted" : 'Delete'} disabled={last} onClick={() => askDelete(l)} className={last ? '' : '!text-danger'}><Trash2 size={15} strokeWidth={1.8} /></IconButton>
              </div>
            );
          })}
        </div>
        <div className="mt-4 flex gap-2 text-body">
          <button onClick={askNewLibrary} className="flex h-9 items-center gap-1.5 rounded-full bg-[var(--pill-on)] px-3 font-medium"><Plus size={14} />New</button>
          <button onClick={() => void findLibrary()} className="flex h-9 items-center gap-1.5 rounded-full bg-[var(--pill-on)] px-3 font-medium"><FolderInput size={14} />Import</button>
          <span className="flex-1" />
          <button onClick={close} className="h-9 rounded-full bg-accent px-5 font-medium text-(--on-accent)">Done</button>
        </div>
      </div>
    </div>
  );
}
