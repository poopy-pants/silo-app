/** Pictures that are in the library more than once, in other sizes or qualities: side by side, to choose which one stays. */
import { useEffect } from 'react';
import { Check, X } from '../icons';
import { backend } from '../backend';
import { bestFirst, keepAll, keepOne, useAlike, usedOn } from '../alike';
import { useStore } from '../store';

const close = () => useAlike.setState({ open: false, groups: null });
const size = (b: number) => (b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1000))} KB`);

export function Lookalikes() {
  const { open, groups, done, of } = useAlike(), items = useStore((s) => s.items);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !useStore.getState().confirm) { e.preventDefault(); e.stopImmediatePropagation(); close(); } };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  }, [open]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-(--s-veil)" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div data-lookalikes role="dialog" aria-label="Lookalikes" className="pop flex max-h-[84vh] w-[640px] max-w-[calc(100vw-32px)] flex-col rounded-dialog bg-(--s-panel) shadow-(--s-window)">
        <div className="flex items-start gap-3 px-6 pb-3 pt-5">
          <div className="flex-1">
            <h1 className="text-big font-semibold">Lookalikes</h1>
            <p className="mt-0.5 text-body text-muted">{groups?.length ? 'The same picture, more than once. Click the one to keep: it takes the others’ tags and their places, and they go to the Bin.' : groups ? 'Your library has no picture in it twice.' : 'Looking through your library…'}</p>
          </div>
          <button aria-label="Close" title="Close (Esc)" onClick={close} className="grid size-8 shrink-0 place-items-center rounded-full text-muted hover:bg-[var(--pill-on)] hover:text-fg"><X size={16} /></button>
        </div>
        {!groups && <div className="px-6 pb-7 pt-3"><div className="h-1.5 overflow-hidden rounded-full bg-(--s-shade)/[0.08]"><div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${of ? (done / of) * 100 : 0}%` }} /></div><p className="mt-2 text-small tabular-nums text-muted">{of ? `${done} of ${of}` : ' '}</p></div>}
        {groups && !groups.length && <div className="px-6 pb-6 pt-2"><button onClick={close} className="h-9 rounded-full bg-accent px-5 text-title font-medium text-(--on-accent) hover:brightness-110">Done</button></div>}
        {!!groups?.length && (
          <div data-scroll className="min-h-0 flex-1 space-y-3 overflow-y-auto px-6 pb-6 pt-1">
            {groups.map((g) => {
              const all = g.map((id) => items[id]).filter((i) => i && !i.trashed).sort(bestFirst);
              if (all.length < 2) return null;
              return (
                <section key={g.join()} data-group className="rounded-card bg-(--s-card) p-3 shadow-(--s-edge)">
                  <div className="grid grid-cols-[repeat(auto-fit,minmax(168px,1fr))] gap-3">
                    {all.map((i, n) => (
                      <button key={i.id} title={i.name} onClick={() => keepOne(i.id, g)} className="group min-w-0 rounded-item p-1.5 text-left hover:bg-[var(--pill-on)]">
                        <span className="relative block">
                          <img src={backend.url(i.id, 'thumb')} alt="" draggable={false} className="h-36 w-full rounded-tile bg-(--s-shade)/[0.05] object-contain" />
                          <span className="absolute inset-x-0 bottom-2 mx-auto flex h-7 w-max items-center gap-1 rounded-full bg-accent px-3 text-small font-medium text-(--on-accent) opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"><Check size={13} />Keep this one</span>
                        </span>
                        <span className="mt-1.5 block truncate text-body font-medium">{i.name}</span>
                        <span className="block truncate text-small text-muted">{i.w} × {i.h} · {size(i.size)}{n === 0 && i.w * i.h > all[1].w * all[1].h ? ' · biggest' : ''}</span>
                        <span className="block truncate text-small text-muted">{usedOn(i.id) || ' '}</span>
                      </button>
                    ))}
                  </div>
                  <div className="mt-1 flex justify-end"><button onClick={() => keepAll(g)} className="h-8 rounded-full px-3 text-body font-medium text-muted hover:bg-[var(--pill-on)] hover:text-fg">Keep {all.length === 2 ? 'both' : 'them all'}</button></div>
                </section>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
