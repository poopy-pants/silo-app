import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Check, ChevronRight } from '../icons';
import { backend } from '../backend';
import { useStore, type MenuEntry } from '../store';

export const isMac = /Mac/.test(navigator.userAgent);
export const mod = isMac ? '⌘' : 'Ctrl+';

/** The window's size, kept up to date even while nothing on screen asks for it (say, while the canvas is open). */
let sizeSnap = { w: innerWidth, h: innerHeight };
const fresh = () => { if (sizeSnap.w !== innerWidth || sizeSnap.h !== innerHeight) sizeSnap = { w: innerWidth, h: innerHeight }; };
addEventListener('resize', fresh);
export function useSize() {
  return useSyncExternalStore(
    (cb) => {
      const f = () => { fresh(); cb(); };
      addEventListener('resize', f);
      // coming back after the window changed while this was away
      if (sizeSnap.w !== innerWidth || sizeSnap.h !== innerHeight) queueMicrotask(f);
      return () => removeEventListener('resize', f);
    },
    () => { fresh(); return sizeSnap; },
  );
}

export function IconButton({ title, onClick, on, disabled, children, className = '' }: { title: string; onClick?: (e: React.MouseEvent) => void; on?: boolean; disabled?: boolean; children: ReactNode; className?: string }) {
  return (
    <button title={title} aria-label={title} disabled={disabled} onClick={onClick}
      className={`grid size-7 shrink-0 place-items-center rounded-full text-fg/85 transition-colors hover:bg-[var(--pill-on)] hover:text-fg disabled:opacity-30 ${on ? '!bg-(--s-on) text-(--s-on-ink)' : ''} ${className}`}>
      {children}
    </button>
  );
}

/** What's in a menu. `over`: the mouse has come to one, or pressed it. */
function Rows({ entries, sub, close, over }: { entries: MenuEntry[]; sub?: number; close: () => void; over?: (n: number, el: HTMLElement, pressed: boolean) => void }) {
  const ticks = entries.some((e) => e.checked !== undefined);
  return entries.map((e, n) => {
    if (e.sep) return <div key={n} className="mx-2 my-1.5 h-px bg-[var(--line)]" />;
    const more = !!(e.entries || e.panel);
    return (
      <button key={n} role="menuitem" disabled={e.disabled} aria-haspopup={more || undefined} aria-expanded={more ? sub === n : undefined}
        onPointerEnter={(p) => over?.(n, p.currentTarget, false)}
        onClick={(c) => { if (more) return over?.(n, c.currentTarget, true); close(); e.run?.(); }}
        className={`flex h-9 w-full items-center gap-2.5 rounded-item px-2.5 text-left hover:bg-[var(--pill-on)] disabled:opacity-40 ${sub === n ? 'bg-[var(--pill-on)]' : ''} ${e.danger ? 'text-danger' : ''}`}>
        {ticks && <span className="w-3.5">{e.checked && <Check size={14} />}</span>}
        {e.icon && <e.icon size={15} className="shrink-0 opacity-80" />}
        <span className="min-w-0 flex-1 truncate pr-3">{e.label}</span>
        {more && <ChevronRight size={14} className="-mr-0.5 shrink-0 opacity-60" />}
      </button>
    );
  });
}

/** A menu beside the one it belongs to. */
function SubMenu({ entry, row, box, close, stay }: { entry: MenuEntry; row: DOMRect; box: DOMRect; close: () => void; stay: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    const place = () => {
      const { offsetWidth: w, offsetHeight: h } = el;
      const left = box.right + w - 2 <= innerWidth - 8 ? box.right - 2 : Math.max(8, box.left - w + 2);
      setPos({ left, top: Math.max(8, Math.min(row.top - 6, innerHeight - h - 8)) });
    };
    place();
    const o = new ResizeObserver(place);
    o.observe(el);
    return () => o.disconnect();
  }, [row, box]);
  return (
    <div ref={ref} role="menu" data-submenu onPointerEnter={stay} className="glass pop scroll absolute max-h-[80vh] min-w-44 max-w-80 overflow-y-auto rounded-panel p-1.5 text-body" style={pos ?? { left: 0, top: 0, visibility: 'hidden' }}>
      {entry.panel ? entry.panel() : <Rows entries={entry.entries ?? []} close={close} />}
    </div>
  );
}

/** The one menu used everywhere. */
export function MenuHost() {
  const menu = useStore((s) => s.menu);
  const ref = useRef<HTMLDivElement>(null);
  const timer = useRef(0);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const [sub, setSub] = useState<{ n: number; row: DOMRect; box: DOMRect } | null>(null);
  const close = () => useStore.setState({ menu: null });
  useLayoutEffect(() => {
    clearTimeout(timer.current);
    setSub(null);
    if (!menu || !ref.current) return setPos(null);
    const { offsetWidth: w, offsetHeight: h } = ref.current;
    const left = menu.right ? menu.x - w : menu.x;
    const top = menu.up ? menu.y - h : menu.y;
    setPos({ left: Math.max(8, Math.min(left, innerWidth - w - 8)), top: Math.max(8, Math.min(top, innerHeight - h - 8)) });
  }, [menu]);
  useEffect(() => {
    if (!menu) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); close(); } }; // that's all it does then
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  }, [menu]);
  if (!menu) return null;
  const stay = () => clearTimeout(timer.current);
  const over = (n: number, el: HTMLElement, pressed: boolean) => {
    stay();
    const more = menu.entries[n].entries || menu.entries[n].panel;
    const next = more ? { n, row: el.getBoundingClientRect(), box: ref.current!.getBoundingClientRect() } : null;
    if (next?.n === sub?.n) return;
    // the mouse may only be crossing this one on its way to the menu beside it
    if (pressed || !sub) setSub(next);
    else timer.current = window.setTimeout(() => setSub(next), 220);
  };
  return (
    <div className="fixed inset-0 z-50" onPointerDown={(e) => { if (e.target === e.currentTarget) close(); }} onContextMenu={(e) => { e.preventDefault(); close(); }}>
      <div ref={ref} role="menu" data-plain={menu.plain || undefined} className={`glass ${menu.plain ? '' : 'min-w-44'} pop scroll absolute max-h-[70vh] max-w-80 overflow-y-auto rounded-panel p-1.5 text-body`} style={{ ...(pos ?? { left: 0, top: 0, visibility: 'hidden' }), width: menu.width }}>
        {menu.panel ? menu.panel() : <Rows entries={menu.entries} sub={sub?.n} close={close} over={over} />}
      </div>
      {sub && menu.entries[sub.n] && <SubMenu key={sub.n} entry={menu.entries[sub.n]} row={sub.row} box={sub.box} close={close} stay={stay} />}
    </div>
  );
}

export function Confirm() {
  const c = useStore((s) => s.confirm);
  const field = useRef<HTMLInputElement>(null);
  if (!c) return null;
  const asks = c.input !== undefined;
  const go = () => { const v = field.current?.value; if (asks && !v?.trim()) return field.current?.focus(); close(); c.run(v); };
  const close = () => useStore.setState({ confirm: null });
  const no = () => { const v = field.current?.value; close(); c.no?.(v); };
  const away = c.close ? close : no;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-(--s-veil)" onPointerDown={(e) => e.target === e.currentTarget && away()} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); away(); } }}>
      <div className="glass pop w-[340px] rounded-dialog p-6">
        <p className="text-head font-semibold">{c.title}</p>
        {c.body && <p className="mt-2 break-words text-body text-muted">{c.body}</p>}
        {asks && <input ref={field} autoFocus defaultValue={c.input} placeholder={c.hint} maxLength={c.hint === 'https://' ? 4000 : 60} onFocus={(e) => e.target.select()}
          onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') go(); if (e.key === 'Escape') away(); }}
          className="mt-4 h-9 w-full rounded-item bg-[var(--field)] px-3 text-left outline-none ring-1 ring-ring" />}
        <div className="mt-6 flex justify-end gap-2">
          <button className="h-9 rounded-full px-4 text-title font-medium text-(--s-soft) hover:bg-(--s-shade)/[0.08] hover:text-(--s-ink)" onClick={no}>{c.cancel ?? 'Cancel'}</button>
          <button autoFocus={!asks} className={`h-9 rounded-full px-5 text-title font-medium hover:brightness-110 ${asks || c.gentle ? 'bg-accent text-(--on-accent)' : 'bg-danger text-(--on-danger)'}`} onClick={go}>{c.action}</button>
        </div>
      </div>
    </div>
  );
}

/** A small copy of what's being carried, following the mouse. */
export interface Carried { x: number; y: number; n: number; id: string }
export function Ghost({ x, y, n, id }: Carried) {
  return (
    <div className="pointer-events-none fixed z-50" style={{ left: x + 8, top: y + 8 }}>
      <img src={backend.url(id, 'thumb')} alt="" className="max-h-20 max-w-28 rounded-item opacity-90 shadow-xl" />
      {n > 1 && <span className="absolute -right-2 -top-2 grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1 text-label font-semibold text-(--on-accent)">{n}</span>}
    </div>
  );
}

export function Toast() {
  const t = useStore((s) => s.toast);
  if (!t) return null;
  return <div className="glass pop pointer-events-none fixed bottom-20 left-1/2 z-50 max-w-[80vw] -translate-x-1/2 rounded-full px-4 py-2 text-body">{t}</div>;
}

/** Opens a menu hanging from a button. */
export function below(e: React.MouseEvent, right = false) {
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
  return { x: right ? r.right : r.left, y: r.bottom + 6, right };
}

/** For something that slides away: it stays a moment after it's closed. [whether it's there, whether it's on its way out] */
export function useLinger(open: boolean, ms = 200): readonly [boolean, boolean] {
  const [there, setThere] = useState(open);
  useEffect(() => {
    if (open) return setThere(true);
    const t = setTimeout(() => setThere(false), ms);
    return () => clearTimeout(t);
  }, [open, ms]);
  return [open || there, !open && there];
}
