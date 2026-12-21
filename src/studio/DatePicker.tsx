/** A small calendar for a task's due date, in the canvas's own look: a month at a time, Today and Clear. */
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function DatePicker({ value, at, onPick, onClose }: { value?: string; at: DOMRect; onPick: (v: string | undefined) => void; onClose: () => void }) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const chosen = value ? new Date(`${value}T00:00:00`) : null;
  const [month, setMonth] = useState(() => { const d = chosen ?? today; return new Date(d.getFullYear(), d.getMonth(), 1); });
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); onClose(); } };
    addEventListener('pointerdown', away, true); addEventListener('keydown', key, true);
    return () => { removeEventListener('pointerdown', away, true); removeEventListener('keydown', key, true); };
  }, [onClose]);

  // weeks start on Monday
  const first = (month.getDay() + 6) % 7, days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells: (Date | null)[] = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1))];
  const W = 252, left = Math.min(Math.max(8, at.left + at.width / 2 - W / 2), innerWidth - W - 8);
  const below = at.bottom + 340 < innerHeight;
  const pick = (d: Date) => { onPick(iso(d)); onClose(); };
  const nav = 'grid size-7 place-items-center rounded-[8px] text-(--s-soft) hover:bg-(--s-shade)/[0.06] hover:text-(--s-ink)';

  return createPortal(
    <div ref={ref} className="fixed z-[60] rounded-[14px] bg-(--s-panel) p-3 text-(--s-ink) shadow-(--s-float)" style={{ left, width: W, ...(below ? { top: at.bottom + 6 } : { bottom: innerHeight - at.top + 6 }) }}
      onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      <div className="mb-2 flex items-center justify-between">
        <button className={nav} aria-label="Month before" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}><ChevronLeft size={16} /></button>
        <span className="text-[13px] font-medium">{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</span>
        <button className={nav} aria-label="Month after" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}><ChevronRight size={16} /></button>
      </div>
      <div className="grid grid-cols-7 gap-0.5 text-center">
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={i} className="pb-1 text-[11px] font-medium text-(--s-muted)">{d}</span>)}
        {cells.map((d, i) => {
          if (!d) return <span key={i} />;
          const on = chosen && d.getTime() === chosen.getTime(), now = d.getTime() === today.getTime();
          return (
            <button key={i} onClick={() => pick(d)}
              className={`grid h-8 place-items-center rounded-[8px] text-[13px] tabular-nums ${on ? 'bg-(--s-select) font-medium text-white' : now ? 'font-semibold text-(--s-select) hover:bg-(--s-shade)/[0.06]' : 'hover:bg-(--s-shade)/[0.06]'}`}>
              {d.getDate()}
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex items-center justify-between border-t border-(--s-shade)/[0.08] pt-2">
        <button className="h-7 rounded-[8px] px-2 text-[12px] text-(--s-soft) hover:bg-(--s-shade)/[0.06] hover:text-(--s-ink)" onClick={() => pick(today)}>Today</button>
        <button className="h-7 rounded-[8px] px-2 text-[12px] text-(--s-soft) hover:bg-(--s-shade)/[0.06] hover:text-(--s-ink)" onClick={() => pick(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1))}>Tomorrow</button>
        {value ? <button className="h-7 rounded-[8px] px-2 text-[12px] text-(--s-soft) hover:bg-(--s-shade)/[0.06] hover:text-(--s-ink)" onClick={() => { onPick(undefined); onClose(); }}>Clear</button> : <span />}
      </div>
    </div>,
    document.body,
  );
}
