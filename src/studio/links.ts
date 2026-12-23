/** Link cards that show the website: its picture and its own title, fetched once and kept with the canvas. */
import { create } from 'zustand';
import { backend } from '../backend';
import { useStore } from '../store';
import type { El } from './model';
import { patch, quiet, useStudio } from './state';

/** Which addresses are being looked at, and which didn't answer: those are left alone until Silo opens again, or you ask. */
export const useLooking = create<{ busy: Record<string, true>; failed: Record<string, true> }>(() => ({ busy: {}, failed: {} }));
const mark = (k: 'busy' | 'failed', url: string, on: boolean) => useLooking.setState((s) => { const next = { ...s[k] }; if (on) next[url] = true; else delete next[url]; return { [k]: next }; });

/** The picture this card shows now, if any. */
export const pictureOf = (e: El) => (e.pic !== false && e.site?.url === e.url && e.site?.pic ? e.site : null);

/** Looks at a card's website when it should show it and hasn't yet. `asked`: someone pressed the button, so say how it went. */
export async function look(id: string, asked = false) {
  const e = useStudio.getState().doc.els[id], url = e?.url;
  if (!e || !url || e.pic === false) return;
  const say = (toast: string) => { if (asked) useStore.setState({ toast }); };
  if (e.site?.url === url && !asked) return;
  if (e.site?.url === url && e.site.pic) return;
  const { busy, failed } = useLooking.getState();
  if (busy[url] || (failed[url] && !asked)) return;
  mark('busy', url, true); mark('failed', url, false);
  try {
    const got = await backend.linkPreview(url);
    // every card with this address: two of them only ask once
    for (const o of Object.values(useStudio.getState().doc.els)) if (o.kind === 'link' && o.url === url && o.pic !== false) quiet(o.id, { site: { url, ...got } });
    if (!got.pic) say("That website doesn't offer a picture.");
  } catch {
    mark('failed', url, true);
    say("That website's picture couldn't be fetched.");
  } finally {
    mark('busy', url, false);
  }
}

/** Its picture's file is gone: fetched again, but only once. */
const again = new Set<string>();
export function lost(e: El) {
  if (!e.url || !e.site) return;
  const first = !again.has(e.url);
  again.add(e.url);
  quiet(e.id, { site: first ? undefined : { ...e.site, pic: '' } });
}

/** The switch on the card's bar. */
export function showPicture(id: string, on: boolean) {
  patch([id], { pic: on });
  if (on) void look(id, true);
}
