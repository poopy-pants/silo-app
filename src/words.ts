/**
 * The words written in pictures, read quietly in the background so a search finds them.
 * The computer does it by itself (a Mac or Windows); each picture is read once, and what it says is kept with it.
 */
import { create } from 'zustand';
import { backend } from './backend';
import { hasPoster } from './poster';
import { useStore } from './store';
import type { Item } from './types';

export const useWords = create<{ left: number }>(() => ({ left: 0 }));
export const canRead = () => !!backend.readWords && ['macos', 'windows'].includes(useStore.getState().info?.platform ?? '');

const BATCH = 12, REST = 150;
const failed = new Set<string>(); // ones that wouldn't be read, until Silo opens again
// a PDF or video is read once it has a picture to show
const waiting = (s = useStore.getState()): Item[] => Object.values(s.items).filter((i) => i.words == null && !i.trashed && !i.missing && !failed.has(i.id) && !(hasPoster(i) && !i.pages));

let reading = false;
async function read() {
  if (reading) return;
  reading = true;
  const library = useStore.getState().info?.libraryPath;
  const here = () => useStore.getState().info?.libraryPath === library && useStore.getState().settings.readWords;
  let got: Record<string, [string, Item]> = {};
  // a few at a time, so the library isn't drawn again for each
  const put = () => {
    const now = got; got = {};
    if (Object.keys(now).length && useStore.getState().info?.libraryPath === library) useStore.setState((s) => ({ items: { ...s.items, ...Object.fromEntries(Object.entries(now).flatMap(([id, [words, was]]) => { const i = s.items[id]; return i && (i.crop ?? '') === (was.crop ?? '') && i.page === was.page ? [[id, { ...i, words }]] : []; })) } }));
  };
  try {
    // the newest first: that's what will be looked for
    for (let list = waiting().sort((a, b) => a.addedAt - b.addedAt); list.length && here(); list = waiting().filter((i) => !got[i.id]).sort((a, b) => a.addedAt - b.addedAt)) {
      const i = list[list.length - 1];
      useWords.setState({ left: list.length });
      try { got[i.id] = [await backend.readWords!(i.id), i]; } catch { failed.add(i.id); }
      if (Object.keys(got).length >= BATCH) put();
      await new Promise((r) => setTimeout(r, REST));
    }
  } finally { put(); reading = false; useWords.setState({ left: 0 }); }
}

let soon = 0;
/** Starts reading, and goes on with whatever comes in later. */
export function keepReading() {
  const look = () => { clearTimeout(soon); soon = window.setTimeout(() => { if (canRead() && useStore.getState().settings.readWords && waiting().length) void read(); }, 2500); };
  useStore.subscribe((s, was) => { if (s.items !== was.items || s.settings.readWords !== was.settings.readWords) look(); });
  look();
}
