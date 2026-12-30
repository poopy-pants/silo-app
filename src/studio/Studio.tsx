/** The canvas where the work is laid out, with the library at hand. */
import { useEffect } from 'react';
import { backend } from '../backend';
import { useStore } from '../store';
import { StackView } from './StackView';
import { Viewer } from './Viewer';
import { DocEditor } from './DocEditor';
import { Search } from './Search';
import { Trouble } from './Trouble';
import { Rail, TopBar, ZoomBox } from './Bars';
import { Canvas, fit, placeImage, zoomAt } from './Canvas';
import { closeClips } from './clips';
import { Clips } from './ClipTray';
import { Drawer, importPictures } from './Drawer';
import { Overview } from './Overview';
import { pasteClip, take, uncut } from './move';
import { zen } from '../zen';
import { Edge } from '../components/Edge';
import { usePeek } from '../components/peek';
import { readColour } from './codes';
import { asUrl, groupOf, placed, shifted } from './model';
import { welcomePicks } from './starter';
import { add, commit, duplicate, enter, flushStudio, group, loadStudio, patch, redo, remove, select, setTool, toggleDrawer, toggleClusters, toggleMagnet, undo, ungroup, useStudio } from './state';

const typing = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.('textarea, input, select, [contenteditable="true"], [contenteditable="plaintext-only"]');
const stageBox = () => document.querySelector('[data-studio-stage]')?.getBoundingClientRect() ?? null;

function useKeys() {
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const s = useStudio.getState(), silo = useStore.getState();
      if (!s.open || s.trouble || silo.tour !== null || s.viewing || s.stack || (s.writing && !s.docked) || silo.preview || silo.configuring || silo.confirm || silo.managing || typing(e.target)) return;
      if (silo.fromBrowser && ['Escape', 'Enter'].includes(e.key)) return; // for the card that's up
      if (silo.menu && e.key === 'Escape') return; // for the menu that's open
      const mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase();
      const did = (f: () => void) => { e.preventDefault(); e.stopImmediatePropagation(); f(); };
      if (mod && k === 'z') return did(e.shiftKey ? redo : undo);
      if (mod && k === 'y') return did(redo);
      if (mod && k === 'd') return did(() => duplicate(s.selection));
      // words chosen somewhere are copied as words
      if (mod && !e.shiftKey && !e.altKey && (k === 'x' || k === 'c') && s.selection.length && !s.overview && !String(getSelection() ?? '').trim()) return did(() => take(k === 'x' ? 'cut' : 'copy'));
      if (mod && k === 'g') return did(() => (e.shiftKey ? ungroup() : group()));
      if (mod && k === 'u') return did(toggleMagnet);
      if (mod && k === 'a') return did(() => select(Object.keys(placed(s.doc.els, s.space)).filter((id) => !s.doc.els[id]?.in)));
      if (mod && k === '0') return did(() => fit(stageBox()));
      if (mod && (k === '=' || k === '+')) return did(() => { const b = stageBox()!; zoomAt(s.cam.k * 1.25, b.width / 2, b.height / 2); });
      if (mod && k === '-') return did(() => { const b = stageBox()!; zoomAt(s.cam.k / 1.25, b.width / 2, b.height / 2); });
      if (mod || e.altKey) return; // the rest of ⌘ belongs to the library
      if (k === 'escape' && s.overview) return did(() => useStudio.setState({ overview: false }));
      if (k === 'o') return did(() => useStudio.setState({ overview: !s.overview, selection: [], editing: null }));
      if (s.overview) return;
      if (k === 'escape' && s.cut.length) return did(uncut);
      const inside = groupOf(s.doc.els, s.selection); // out of a group first, then nothing chosen
      if (k === 'escape') return did(() => (s.tool !== 'select' ? setTool('select') : s.selection.length ? select(inside?.how === 'part' ? inside.ids : []) : s.clips ? closeClips() : s.drawer ? toggleDrawer(false) : silo.zen ? void zen(false) : null));
      if (k === 'backspace' || k === 'delete') return did(() => remove(s.selection));
      if (k === 'enter' && s.selection.length === 1) {
        const e1 = s.doc.els[s.selection[0]];
        if (e1?.kind === 'folder' && e1.open) return did(() => enter(e1.open!));
        if (e1?.kind === 'stack') return did(() => useStudio.setState({ stack: e1.id }));
        if (e1?.kind === 'doc') return did(() => useStudio.setState({ writing: e1.id }));
        if (e1?.kind === 'link' && e1.url) return did(() => void backend.openWeb(e1.url!).catch(() => {}));
        if (e1 && ['note', 'text', 'grid', 'todo', 'quote', 'swatch', 'table', 'mind', 'frame'].includes(e1.kind)) return did(() => useStudio.setState({ editing: e1.id }));
      }
      if (k.startsWith('arrow') && s.selection.length) {
        const n = e.shiftKey ? 10 : 1, d = { arrowleft: [-n, 0], arrowright: [n, 0], arrowup: [0, -n], arrowdown: [0, n] }[k] ?? [0, 0];
        return did(() => patch(s.selection.filter((id) => !s.doc.els[id]?.in && !s.doc.els[id]?.locked), (x) => shifted(x, d[0], d[1])));
      }
      const tool = { v: 'select', n: 'note', t: 'text', f: 'folder', g: 'grid', d: 'doc', l: 'todo', c: 'arrow', q: 'quote', k: 'link', s: 'swatch', b: 'ink', a: 'frame' }[k] as Parameters<typeof setTool>[0] | undefined;
      if (tool) return did(() => setTool(tool));
      if (k === 'i') return did(() => toggleDrawer());
      if (k === 'p') return did(() => void importPictures());
      if (k === 'm') return did(e.shiftKey ? toggleClusters : toggleMagnet);
      // up a level, like the path at the top
      if (k === 'u' && s.doc.spaces[s.space]?.parent) return did(() => enter(s.doc.spaces[s.space].parent!));
    };
    // pasting: a colour becomes a swatch, pictures go in the library and onto the canvas, words become a note
    const paste = async (e: ClipboardEvent) => {
      const s = useStudio.getState(), silo = useStore.getState();
      if (!s.open || s.trouble || silo.tour !== null || s.viewing || s.stack || (s.writing && !s.docked) || silo.preview || silo.configuring || typing(e.target) || !e.clipboardData) return;
      e.preventDefault();
      const b = stageBox(), c = s.cam;
      if (!b) return;
      const mid = { x: (b.width / 2 - c.x) / c.k, y: (b.height / 2 - c.y) / c.k };
      const files = [...e.clipboardData.files].filter((f) => f.type.startsWith('image/'));
      const text = e.clipboardData.getData('text/plain');
      if (s.overview) return;
      if (pasteClip(text, files.length > 0)) return;
      const hex = readColour(text);
      if (hex) return void add('swatch', Math.round(mid.x - 75), Math.round(mid.y - 75), { color: hex });
      if (files.length) {
        const got = (await Promise.all(files.map((f) => backend.importFile(f.name || 'Pasted image.png', f).catch(() => [])))).flat();
        if (!got.length) return;
        useStore.setState((x) => ({ items: { ...x.items, ...Object.fromEntries(got.map((i) => [i.id, i])) } }));
        let doc = useStudio.getState().doc;
        const made: string[] = [];
        got.forEach((item, i) => { const r = placeImage(item, { x: mid.x + i * 30, y: mid.y + i * 30 }, doc); doc = r.next; made.push(r.id); });
        return commit(doc, { selection: made });
      }
      // a web address becomes a link card
      const url = asUrl(text);
      if (url && /(youtube\.com\/(watch|shorts|embed)|youtu\.be\/)/i.test(url)) {
        // a YouTube video: as a link card, or as the video itself (kept in the library, played on double-click)
        const asLink = () => { add('link', Math.round(mid.x - 160), Math.round(mid.y - 37), { url }); useStudio.setState({ editing: null }); };
        const asVideo = async () => {
          useStore.setState({ toast: 'Adding the video to your library…' });
          const got = await backend.importWeb([url], url).catch(() => []);
          if (!got.length) { useStore.setState({ toast: "That video couldn't be added, so here it is as a link." }); return asLink(); }
          useStore.setState((x) => ({ toast: null, items: { ...x.items, ...Object.fromEntries(got.map((i) => [i.id, i])) } }));
          const r = placeImage(got[0], mid, useStudio.getState().doc);
          commit(r.next, { selection: [r.id] });
        };
        useStore.setState({ confirm: { title: 'A YouTube video', body: 'Show it as a link, or as the video itself, which you can play here and find in your library?', action: 'Video', cancel: 'Link', gentle: true, close: true, run: () => void asVideo(), no: asLink } });
        return;
      }
      if (url) { add('link', Math.round(mid.x - 160), Math.round(mid.y - 37), { url }); useStudio.setState({ editing: null }); return; }
      if (text.trim()) { add('note', Math.round(mid.x - 110), Math.round(mid.y - 110), { text: text.trim() }); useStudio.setState({ editing: null }); }
    };
    addEventListener('keydown', down, true); // before the library's own keys
    addEventListener('paste', paste, true);
    return () => { removeEventListener('keydown', down, true); removeEventListener('paste', paste, true); };
  }, []);
}

export function Studio() {
  const library = useStore((s) => s.info?.libraryPath || 'here');
  const loaded = useStudio((s) => s.loaded), trouble = useStudio((s) => s.trouble), corners = useStudio((s) => s.canvas.corners), calm = useStore((s) => s.zen), top = usePeek(calm, 'top'), low = usePeek(calm, 'bottom');
  useKeys();
  useEffect(() => {
    if (loaded !== library) void flushStudio().then(() => loadStudio(library, welcomePicks(useStore.getState().items)));
  }, [library, loaded]);
  if (loaded !== library) return null;
  if (trouble) return <Trouble />;
  return (
    <div data-studio style={{ '--s-corner': `${corners}px` } as React.CSSProperties} className="fixed inset-0 z-[40] select-none overflow-clip text-(--s-ink)">
      {/* the canvas runs up behind the top bar, which it shows through */}
      <div className="absolute inset-0 isolate z-0 overflow-hidden bg-(--s-paper) [transform:translateZ(0)]"><Canvas /></div>
      <Overview />
      <Edge at="top" hides={calm} out={top}><TopBar /></Edge>
      <Rail />
      <Edge at="bottom" hides={calm} out={low}><ZoomBox /></Edge>
      <Drawer />
      <Clips />
      <StackView />
      <Viewer />
      <DocEditor />
      <Search />
    </div>
  );
}
