/** Everything that has a keyboard shortcut. Settings › Shortcuts can give each one another. */
import { zen } from './zen';
import { backend, native } from './backend';
import { stage } from './camera';
import { isMac } from './components/bits';
import { askNewLibrary, openBoardsMenu, openTags } from './components/menus';
import { clamp } from './geometry';
import { RULES } from './rules';
import { openSpotlight } from './components/Spotlight';
import { showStudio } from './studio/state';
import { autoTag, boardIdOf, canAutoTag, configure, copyTags, docKey, docOf, findLibrary, importing, isWall, linkFolder, newBoard, oops, pasteTags, redo, select, setFavorite, setMode, setTool, setView, shownItems, showSidebar, startCrop, toggleAutohide, uncrop, undo, useStore } from './store';
import type { Mode } from './types';

type S = ReturnType<typeof useStore.getState>;
export interface Act {
  id: string; label: string; group: string; combo: string; run: () => void;
  /** also works over an image that's open */
  open?: boolean;
  /** goes on while the keys are held */
  repeats?: boolean;
  can?: (s: S) => boolean;
}

const now = useStore.getState;
const pictures = (s: S) => (s.preview ? [s.preview] : s.selection.filter((id) => s.items[id]));
const one = (s: S) => { const l = pictures(s); return l.length === 1 ? l[0] : undefined; };
const some = (s: S) => pictures(s).length > 0;
const single = (s: S) => !!one(s);
const spatial = (s: S) => s.mode !== 'grid';

/** Zooms whatever is on screen: the full-screen picture, the canvas or the grid. 0 goes back to normal. */
function zoom(f: number) {
  const s = now();
  if (s.preview) dispatchEvent(new CustomEvent('mb-zoom', { detail: f }));
  else if (s.mode === 'grid') useStore.setState({ gridSize: f ? clamp(s.gridSize * f, RULES.gridMin, RULES.gridMax) : RULES.gridRow });
  else if (f) stage.cam?.zoomBy(innerWidth / 2, innerHeight / 2, f);
  else stage.reset();
}
const MODES: Mode[] = ['grid', 'infinity'];
const turn = (n: number) => setMode(MODES[(MODES.indexOf(now().mode) + n + 2) % 2]);
/** Opens the details and goes to one of its boxes. */
function write(field: string) {
  useStore.setState({ inspector: true, lastOpened: one(now()) ?? now().lastOpened });
  setTimeout(() => {
    const el = document.querySelector<HTMLElement>(`[data-hud="inspector"] [data-field="${field}"]`);
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) { el.focus(); if (field === 'title') el.select(); } else el?.click();
  }, 60);
}
function selectAll() {
  const s = now();
  select([...shownItems(s).map((i) => i.id), ...(spatial(s) ? Object.keys(docOf(s, docKey(s.view)).texts) : [])]);
}
function board() {
  const b = newBoard();
  setView(`board:${b.id}`);
  useStore.setState({ renaming: `board:${b.id}` });
}
function renameThis() {
  if (!now().sidebar) showSidebar(true);
  useStore.setState({ renaming: now().view });
}
const details = () => useStore.setState((s) => ({ inspector: !s.inspector }));
const PLACES = [['all', 'All Items'], ['inbox', 'Uncategorised'], ['favorites', 'Favourites'], ['linked', 'Linked Folders'], ['trash', 'Bin']];

export const ACTIONS: Act[] = [
  { id: 'settings', group: 'Silo', label: 'Settings', combo: 'mod+,', open: true, run: () => configure('general') },
  { id: 'undo', group: 'Silo', label: 'Undo', combo: 'mod+z', repeats: true, run: undo },
  { id: 'redo', group: 'Silo', label: 'Redo', combo: 'shift+mod+z', repeats: true, run: redo },
  { id: 'find', group: 'Silo', label: 'Search', combo: 'mod+f', run: openSpotlight },

  { id: 'import', group: 'Library', label: 'Import files', combo: 'mod+o', run: () => void importing(backend.pickImages()) },
  ...(native ? [{ id: 'link', group: 'Library', label: 'Link a folder', combo: 'alt+mod+o', run: () => void linkFolder() }] : []),
  { id: 'newLibrary', group: 'Library', label: 'New library', combo: 'alt+mod+n', run: askNewLibrary },
  { id: 'openLibrary', group: 'Library', label: 'Import a library', combo: 'alt+shift+mod+o', run: () => void findLibrary() },
  { id: 'newBoard', group: 'Library', label: 'New board', combo: 'shift+mod+n', run: board },
  { id: 'renameBoard', group: 'Library', label: 'Rename this board', combo: 'mod+r', can: (s) => !!boardIdOf(s.view) || s.view.startsWith('smart:'), run: renameThis },

  { id: 'all', group: 'Images', label: 'Select all', combo: 'mod+a', can: (s) => !isWall(s), run: selectAll },
  { id: 'like', group: 'Images', label: 'Like or unlike', combo: 'l', open: true, can: some, run: () => { const l = pictures(now()); setFavorite(l, !l.every((id) => now().items[id].favorite)); } },
  { id: 'tags', group: 'Images', label: 'Add tags', combo: 'shift+mod+t', open: true, can: some, run: () => openTags(pictures(now())) },
  { id: 'autoTags', group: 'Images', label: 'Tag automatically', combo: 'alt+mod+t', open: true, can: (s) => some(s) && canAutoTag(), run: () => void autoTag(pictures(now())) },
  { id: 'copyTags', group: 'Images', label: 'Copy tags', combo: 'shift+mod+c', open: true, can: some, run: () => copyTags(pictures(now())) },
  { id: 'pasteTags', group: 'Images', label: 'Paste tags', combo: 'shift+mod+v', open: true, can: some, run: () => pasteTags(pictures(now())) },
  { id: 'crop', group: 'Images', label: 'Crop', combo: 'alt+mod+c', open: true, can: single, run: () => startCrop(one(now())!, null) },
  { id: 'uncrop', group: 'Images', label: 'Bring the whole image back', combo: '', open: true, can: (s) => single(s) && !!s.items[one(s)!].crop, run: () => void uncrop(one(now())!) },
  { id: 'name', group: 'Images', label: 'Rename', combo: '', open: true, can: single, run: () => write('title') },
  { id: 'boards', group: 'Images', label: 'Put on a board', combo: 'c', open: true, can: some, run: () => openBoardsMenu(pictures(now()), { x: innerWidth / 2 - 100, y: innerHeight * 0.3 }) },
  { id: 'note', group: 'Images', label: 'Write a note', combo: 'n', open: true, can: some, run: () => write('notes') },
  { id: 'url', group: 'Images', label: 'Edit the web address', combo: 'u', open: true, can: single, run: () => write('source') },
  ...(native ? [{ id: 'reveal', group: 'Images', label: isMac ? 'Show in Finder' : 'Show in its folder', combo: '', open: true, can: single, run: () => void backend.reveal(one(now())!).catch(oops) }] : []),

  ...PLACES.map(([id, label], n) => ({ id: `go:${id}`, group: 'Go to', label, combo: `alt+mod+${n + 1}`, open: true, run: () => setView(id) })),

  { id: 'place:canvas', group: 'View', label: 'Canvas', combo: 'mod+1', open: true, run: () => { useStore.setState({ preview: null }); showStudio(true); } },
  { id: 'place:library', group: 'View', label: 'Library', combo: 'mod+2', run: () => showStudio(false) },
  ...MODES.map((m, n) => ({ id: `mode:${m}`, group: 'View', label: ['Library as a grid', 'Library as a wall'][n], combo: `mod+${n + 3}`, run: () => setMode(m) })),
  { id: 'modeNext', group: 'View', label: 'Next view', combo: 'alt+mod+arrowright', run: () => turn(1) },
  { id: 'modeBack', group: 'View', label: 'Previous view', combo: 'alt+mod+arrowleft', run: () => turn(-1) },
  { id: 'details', group: 'View', label: 'Show or hide the details', combo: 'i', open: true, run: details },
  { id: 'sidebar', group: 'View', label: 'Keep the sidebar in view, or let it hide by itself', combo: 'mod+\\', run: () => showSidebar() },
  { id: 'zen', group: 'View', label: 'Zen mode: only your work, over the whole screen', combo: 'shift+mod+f', open: true, run: () => void zen() },
  { id: 'hide', group: 'View', label: 'Hide or show the menus', combo: 'tab', open: true, run: () => void zen(undefined, false) },
  { id: 'autohide', group: 'View', label: 'Let the sidebar hide by itself', combo: 'mod+s', open: true, run: toggleAutohide },
  { id: 'zoomIn', group: 'View', label: 'Zoom in', combo: 'mod+=', open: true, repeats: true, run: () => zoom(1.25) },
  { id: 'zoomOut', group: 'View', label: 'Zoom out', combo: 'mod+-', open: true, repeats: true, run: () => zoom(0.8) },
  { id: 'zoomNormal', group: 'View', label: 'Normal size', combo: 'mod+0', open: true, run: () => zoom(0) },
  { id: 'fit', group: 'View', label: 'Fit everything on screen', combo: 'shift+1', can: spatial, run: () => stage.fit() },
  { id: 'text', group: 'View', label: 'Text tool', combo: 't', can: (s) => s.mode === 'canvas', run: () => setTool('text') },
  { id: 'select', group: 'View', label: 'Selection tool', combo: 'v', can: spatial, run: () => setTool('select') },
];

// ---------------------------------------------------------------- keys

const CODES: Record<string, string> = { Equal: '=', NumpadAdd: '=', Minus: '-', NumpadSubtract: '-', Backslash: '\\', Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Backquote: '`' };
/** What was pressed, as 'alt+shift+mod+k'. Empty while only Command and the like are down. */
export function comboOf(e: KeyboardEvent): string {
  if (['Meta', 'Control', 'Alt', 'Shift', 'CapsLock', 'Dead', 'Process'].includes(e.key) && !/^(Key|Digit)/.test(e.code)) return '';
  const digit = e.code.match(/^(?:Digit|Numpad)(\d)$/)?.[1], letter = /^[a-z]$/i.test(e.key) ? e.key : e.code.match(/^Key(.)$/)?.[1];
  let k = (digit ?? letter ?? CODES[e.code] ?? e.key).toLowerCase();
  if (k === ' ') k = 'space';
  if (k === '+') k = '=';
  const mod = isMac ? e.metaKey : e.ctrlKey;
  // a plus is on the same key as the equals sign
  return [isMac && e.ctrlKey && 'ctrl', e.altKey && 'alt', e.shiftKey && !(mod && k === '=') && 'shift', mod && 'mod', k].filter(Boolean).join('+');
}

export const comboFor = (id: string, keys = now().settings.keys) => keys[id] ?? ACTIONS.find((a) => a.id === id)?.combo ?? '';
export const actionFor = (combo: string) => (combo ? ACTIONS.find((a) => comboFor(a.id) === combo) : undefined);

const CAPS: Record<string, string> = { mod: isMac ? '⌘' : 'Ctrl', alt: isMac ? '⌥' : 'Alt', shift: isMac ? '⇧' : 'Shift', ctrl: '⌃', arrowleft: '←', arrowright: '→', arrowup: '↑', arrowdown: '↓', pageup: 'Page Up', pagedown: 'Page Down' };
export const caps = (combo: string) => (combo ? combo.split('+').map((k) => CAPS[k] ?? (k.length > 1 ? k[0].toUpperCase() + k.slice(1) : k.toUpperCase())) : []);

const FIXED = ['escape', 'enter', 'tab', 'space', 'backspace', 'delete', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown', ...['v', 'c', 'x', 'q', 'w', 'h', 'm'].map((k) => `mod+${k}`)];
/** Keys that always mean the same thing, in this app or everywhere. */
export const isFixed = (combo: string) => FIXED.includes(combo.startsWith('shift+') && !combo.includes('mod') ? combo.slice(6) : combo);
