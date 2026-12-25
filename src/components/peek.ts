/** Something at an edge of the window that hides by itself: whether it's out, from when the mouse gets to that edge until it's clear of it. */
import { useEffect, useState } from 'react';
import { MENU_CORNER, MENU_EDGE, SIDEBAR_EDGE, SIDEBAR_LINGER } from '../rules';
import { useStore } from '../store';
import { wholeScreen } from '../zen';

/** `auto` is whether it hides at all. `reach`: how far in it goes, with what's open beside it. */
export function usePeek(auto: boolean, side: 'left' | 'top' | 'bottom', reach: () => number = () => 60) {
  const [peek, setPeek] = useState(false);
  useEffect(() => {
    if (!auto) { setPeek(false); return; }
    let timer = 0;
    const from = (e: MouseEvent) => (side === 'top' ? e.clientY : side === 'bottom' ? innerHeight - 1 - e.clientY : e.clientX);
    const rim = side === 'left' ? SIDEBAR_EDGE : MENU_EDGE, bar = side === 'left' ? '[data-rail]' : `[data-edge="${side}"]`;
    // the menu at the bottom is in the corner, so going to where it was is enough
    const there = (e: MouseEvent) => from(e) <= rim || (side === 'bottom' && from(e) <= MENU_CORNER.h && innerWidth - e.clientX <= MENU_CORNER.w);
    const stay = () => { clearTimeout(timer); timer = 0; };
    const hide = (ms: number) => {
      if (timer) return;
      timer = window.setTimeout(() => {
        timer = 0;
        const s = useStore.getState();
        // not while something that came out of it is still open
        if (s.menu || s.renaming || s.confirm || s.managing || s.configuring) hide(ms);
        else setPeek(false);
      }, ms);
    };
    const edge = () => { const s = useStore.getState(); if (s.preview || s.confirm || s.managing || s.configuring || s.tour !== null) return; stay(); setPeek(true); };
    const move = (e: PointerEvent) => {
      if (there(e)) edge();
      else if (from(e) <= reach() || (e.target as Element | null)?.closest?.(bar)) stay();
      else hide(SIDEBAR_LINGER);
    };
    // out of the window, perhaps too quickly to have been seen at the edge
    const out = (e: MouseEvent) => {
      if (e.relatedTarget) return;
      if (from(e) <= 20) edge();
      if (side !== 'left' && from(e) <= 2 && wholeScreen()) return; // on the Mac's own menu bar or Dock: ours waits
      hide(SIDEBAR_LINGER * 4);
    };
    addEventListener('pointermove', move);
    document.addEventListener('mouseout', out);
    return () => { stay(); removeEventListener('pointermove', move); document.removeEventListener('mouseout', out); };
  }, [auto, side]); // eslint-disable-line react-hooks/exhaustive-deps
  return auto && peek;
}
