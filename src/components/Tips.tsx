/**
 * Tooltips that show almost at once. The system's own wait about a second and can't be hurried, so every button's
 * title is shown here instead, in the app's own look, and the system's is kept from showing as well.
 */
import { useEffect, useState } from 'react';

const WAIT = 160; // ms under the mouse before it shows; moving to the next button shows it straight away

export function Tips() {
  const [tip, setTip] = useState<{ text: string; x: number; y: number; up: boolean; side?: boolean } | null>(null);
  useEffect(() => {
    let timer = 0, warm = 0, on: Element | null = null;
    const hide = () => { clearTimeout(timer); on = null; setTip(null); };
    const over = (e: PointerEvent) => {
      const el = (e.target as Element | null)?.closest?.('[title], [data-tip]');
      if (el === on || e.buttons) return; // nor while something's being dragged
      if (!el || el.closest('input, textarea, [contenteditable="true"], [contenteditable="plaintext-only"]')) return hide();
      // keep the system's own tooltip away: the words move to data-tip
      const t = el.getAttribute('title');
      if (t) { el.setAttribute('data-tip', t); el.removeAttribute('title'); }
      const text = el.getAttribute('data-tip');
      if (!text) return hide();
      on = el;
      clearTimeout(timer);
      const show = () => {
        if (on !== el || !el.isConnected) return;
        const r = el.getBoundingClientRect();
        // in a rail of buttons one above the other: beside it, not over the next one
        if (el.closest('[data-rail]')) { setTip({ text, x: r.right + 12, y: r.top + r.height / 2, up: false, side: true }); warm = Date.now(); return; }
        const up = r.bottom + 40 > innerHeight;
        setTip({ text, x: r.left + r.width / 2, y: up ? r.top - 8 : r.bottom + 8, up });
        warm = Date.now();
      };
      // just after one, the next shows at once
      if (Date.now() - warm < 600) show(); else timer = window.setTimeout(show, WAIT);
    };
    const out = (e: PointerEvent) => { if (!(e.relatedTarget as Element | null)?.closest?.('[title], [data-tip]')) { if (on) warm = Date.now(); hide(); } };
    addEventListener('pointerover', over, true);
    addEventListener('pointerout', out, true);
    addEventListener('pointerdown', hide, true);
    addEventListener('wheel', hide, { capture: true, passive: true });
    addEventListener('keydown', hide, true);
    addEventListener('blur', hide);
    return () => {
      removeEventListener('pointerover', over, true); removeEventListener('pointerout', out, true);
      removeEventListener('pointerdown', hide, true); removeEventListener('wheel', hide, true); removeEventListener('keydown', hide, true); removeEventListener('blur', hide);
    };
  }, []);
  if (!tip) return null;
  const half = Math.min(138, tip.text.length * 3.4 + 14), left = Math.min(Math.max(tip.x, half), innerWidth - half);
  return (
    <div role="tooltip" key={`${tip.text}${tip.x}`} className={`tip pointer-events-none fixed z-[9999] w-max max-w-[260px] ${tip.side ? '-translate-y-1/2' : '-translate-x-1/2'} rounded-tile bg-(--s-card) px-2.5 py-1.5 text-center text-small leading-snug text-(--s-soft) shadow-(--s-float)`}
      style={{ left: tip.side ? tip.x : left, ...(tip.up ? { bottom: innerHeight - tip.y, ['--from' as string]: '2px' } : { top: tip.y }) }}>
      {tip.text}
    </div>
  );
}
