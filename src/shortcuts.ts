import { useEffect, useState } from 'react';
import { backend, native } from './backend';
import { stage } from './camera';
import { isMac } from './components/bits';
import { actionFor, comboOf } from './keys';
import { bringIn, unload } from './incoming';
import { useStudio } from './studio/state';
import { zen } from './zen';
import { applyCrop, arrive, closeImage, commitDoc, configure, docKey, docOf, during, isWall, oops, openImage, redo, removeSelected, say, select, setTool, shownItems, useStore } from './store';

const pointer = { x: innerWidth / 2, y: innerHeight / 2 };
const typing = (e: Event) => {
  const t = e.target as HTMLElement | null;
  return !!t && (t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && (t as HTMLInputElement).type !== 'range'));
};
const cursor = () => {
  const s = useStore.getState();
  return s.mode !== 'grid' && stage.cam && !isWall(s) ? stage.cam.toWorld(pointer.x, pointer.y) : undefined;
};

/** Keyboard shortcuts. Returns whether the sidebar should show its key hints (modifier held). */
export function useShortcuts() {
  const [hints, setHints] = useState(false);
  useEffect(() => {
    let wait = 0, pasting = 0;
    const down = (e: KeyboardEvent) => {
      if (e.key === (isMac ? 'Meta' : 'Control')) { clearTimeout(wait); wait = window.setTimeout(() => setHints(true), 350); }
      const s = useStore.getState();
      const combo = comboOf(e), act = actionFor(combo);
      // Tab is for writing too, and for going through a window's boxes: only when nothing like that's going on does it hide the menus
      if (act?.id === 'hide') {
        const st = useStudio.getState();
        if (typing(e) || (e.target as Element | null)?.closest?.('[contenteditable], select') || s.confirm || s.menu || s.managing || s.configuring || s.tour !== null || s.crop || (st.open && (st.trouble || st.editing || st.viewing || (st.writing && !st.docked))) || document.querySelector('[role="dialog"]:not([data-stack-view])')) return;
        e.preventDefault();
        if (!e.repeat) act.run();
        return;
      }
      // on the canvas, only the library's own windows answer to keys (and the switch back); the canvas has its own
      if (useStudio.getState().open && !s.preview && !s.configuring && !s.managing) {
        if ((act?.id === 'place:library' || act?.id === 'zen') && !typing(e)) { e.preventDefault(); act.run(); }
        if (act?.id !== 'settings') return;
      }
      const spatial = s.mode !== 'grid';
      const k = e.key.toLowerCase();
      const did = (f: () => void) => { e.preventDefault(); f(); };
      // this one works even while typing, as long as it isn't something to type
      if (act?.id === 'autohide' && (!typing(e) || combo.includes('mod'))) return did(() => { if (!e.repeat) act.run(); });
      if (typing(e) || s.confirm || s.menu || s.managing || s.tour !== null) return;
      if (s.configuring) { if (act?.id === 'settings') did(() => configure(null)); return; }
      if (s.crop) {
        if (k === 'escape') did(() => useStore.setState({ crop: null }));
        if (k === 'enter') did(() => void applyCrop());
        return;
      }
      if (act) {
        if ((s.preview && !act.open) || (act.can && !act.can(s))) return;
        return did(() => { if (!e.repeat || act.repeats) act.run(); });
      }
      if (combo === 'mod+i') return did(() => useStore.setState({ inspector: !s.inspector }));
      if (combo === 'mod+y' && !s.preview) return did(redo);
      // the paste itself comes as an event of its own; this is for when it doesn't
      if (combo === 'mod+v' && native && !s.preview) { clearTimeout(pasting); pasting = window.setTimeout(() => void board(), 250); return; }
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (k === 'escape') return did(() => (s.preview ? closeImage() : s.tool === 'text' ? setTool('select') : s.like && !s.selection.length ? useStore.setState({ like: null }) : s.panel && s.zen ? useStore.setState({ panel: null }) : s.zen && !s.selection.length ? void zen(false) : select([])));
      if (s.preview && /^(page(up|down)|home|end|arrow.*)$/.test(k)) {
        // through a PDF's pages first; past its ends, on to the next image
        const by = { arrowleft: -1, arrowup: -1, pageup: -1, home: -Infinity, end: Infinity }[k] ?? 1;
        if (!dispatchEvent(new CustomEvent('mb-page', { detail: by, cancelable: true }))) return e.preventDefault();
      }
      if (s.preview && k !== ' ' && !k.startsWith('arrow')) return;
      // nothing on the endless wall is ever chosen, so there's nothing to remove
      if (isWall(s) && (k === 'backspace' || k === 'delete')) return;
      if (k === 'backspace' || k === 'delete') return did(() => removeSelected());
      if (k === ' ') {
        const film = s.preview && document.querySelector<HTMLVideoElement>('[data-preview] video');
        if (film) return did(() => { if (!e.repeat) { if (film.paused) void film.play().catch(() => {}); else film.pause(); } });
        if (spatial && !s.preview) { stage.space = true; document.body.style.cursor = 'grab'; return did(() => {}); }
        const id = s.preview ?? s.selection.find((x) => s.items[x]);
        if (id && !e.repeat) did(() => (s.preview ? closeImage() : useStore.setState({ preview: id, previewFrom: null, flight: null, lastOpened: id })));
        return;
      }
      if (k.startsWith('arrow')) {
        const d = ({ arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] } as Record<string, number[]>)[k];
        if (!spatial || s.preview) {
          const step = k === 'arrowleft' || k === 'arrowup' ? -1 : 1;
          if (s.preview) {
            const list = shownItems(s);
            const next = list[(list.findIndex((i) => i.id === s.preview) + step + list.length) % list.length];
            return did(() => next && openImage(next.id));
          }
          return did(() => dispatchEvent(new CustomEvent('mb-step', { detail: step })));
        }
        if (!s.selection.length || isWall(s)) return;
        const key = docKey(s.view), doc = docOf(s, key), n = e.shiftKey ? 10 : 1;
        const next = { ...doc, items: { ...doc.items }, texts: { ...doc.texts } };
        for (const id of s.selection) {
          if (next.items[id]) next.items[id] = { ...next.items[id], x: next.items[id].x + d[0] * n, y: next.items[id].y + d[1] * n };
          if (next.texts[id]) next.texts[id] = { ...next.texts[id], x: next.texts[id].x + d[0] * n, y: next.texts[id].y + d[1] * n };
        }
        return did(() => commitDoc(key, next));
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === (isMac ? 'Meta' : 'Control')) { clearTimeout(wait); setHints(false); }
      if (e.key === ' ') { stage.space = false; document.body.style.cursor = ''; }
    };
    const blur = () => { clearTimeout(wait); setHints(false); stage.space = false; document.body.style.cursor = ''; };
    const move = (e: PointerEvent) => { pointer.x = e.clientX; pointer.y = e.clientY; };
    // pasting: what the page is handed, or failing that what's on the clipboard
    const board = async () => {
      clearTimeout(pasting);
      const at = cursor();
      try {
        const got = native ? await during(backend.paste()) : [];
        if (got.length) arrive(got, at); else say('Nothing to paste. Copy an image or its address first.');
      } catch (e) { oops(e); }
    };
    const paste = async (e: ClipboardEvent) => {
      clearTimeout(pasting);
      const s = useStore.getState();
      if (useStudio.getState().open) return;
      if (typing(e) || s.preview || s.confirm || s.managing || s.configuring || s.tour !== null) return;
      e.preventDefault();
      if (!e.clipboardData || !(await bringIn(unload(e.clipboardData, false), cursor()))) await board();
    };
    // the page itself must never zoom
    const noZoom = (e: WheelEvent) => { if (e.ctrlKey || e.metaKey) e.preventDefault(); };
    addEventListener('keydown', down);
    addEventListener('keyup', up);
    addEventListener('blur', blur);
    addEventListener('pointermove', move);
    addEventListener('paste', paste);
    addEventListener('wheel', noZoom, { passive: false });
    const noMenu = (e: Event) => { if (!typing(e)) e.preventDefault(); };
    addEventListener('contextmenu', noMenu);
    return () => {
      removeEventListener('keydown', down);
      removeEventListener('keyup', up);
      removeEventListener('blur', blur);
      removeEventListener('pointermove', move);
      removeEventListener('paste', paste);
      removeEventListener('wheel', noZoom);
      removeEventListener('contextmenu', noMenu);
    };
  }, []);
  return hints;
}
