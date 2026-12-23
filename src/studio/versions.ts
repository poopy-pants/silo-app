/** Earlier versions of the canvas, kept beside its file by itself, and going back to one. */
import { create } from 'zustand';
import { backend } from '../backend';
import { say, useStore } from '../store';
import { blank, HOME, type Doc } from './model';
import { commit, flushStudio, loadStudio, setCanvas, showStudio, useStudio, workspaces } from './state';

export interface Version { at: number; size: number }
export const useVersions = create<{ list: Version[] | null }>(() => ({ list: null }));
export async function lookForVersions() {
  try { useVersions.setState({ list: (await backend.studioVersions()).map(([at, size]) => ({ at, size })) }); } catch { useVersions.setState({ list: [] }); }
}

/** How many can be kept. Fewer than there are now: asks first, since the ones over are deleted. */
export function keepAtMost(most: number) {
  const have = useVersions.getState().list?.length ?? 0;
  const go = () => { setCanvas({ versions: most }); void backend.studioThin(most).then(lookForVersions).catch(() => {}); };
  if (have <= most) return go();
  const over = have - most;
  useStore.setState({ confirm: { title: `Keep only ${most} versions?`, body: `There are ${have} now, so ${over} ${over === 1 ? 'goes' : 'go'}. The newest stay, and some from further back.`, action: `Delete ${over}`, run: go } });
}

/** 'Today, 10:42', 'Yesterday, 18:05', 'Monday 21 December, 09:30' */
export function when(at: number, now = Date.now()) {
  const d = new Date(at), day = (t: number) => new Date(t).setHours(0, 0, 0, 0), ago = Math.round((day(now) - day(at)) / 86_400_000);
  const time = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  return `${ago === 0 ? 'Today' : ago === 1 ? 'Yesterday' : d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}, ${time}`;
}
const read = async (at: number): Promise<Doc> => {
  const doc = JSON.parse(await backend.studioVersion(at)) as Doc;
  if (!doc?.spaces?.[HOME] || !doc.els) throw new Error('not a canvas');
  return doc;
};
const inIt = (doc: Doc) => { const w = workspaces(doc).length, n = Object.values(doc.els).filter((e) => e.kind !== 'arrow').length; return `${w} ${w === 1 ? 'workspace' : 'workspaces'} and ${n} ${n === 1 ? 'thing' : 'things'}`; };

/** Asks, saying what's in it, then puts it in place of what's there. Undo brings that back, and it's a version of its own too. */
export async function goBackTo(at: number) {
  let doc: Doc;
  try { doc = await read(at); } catch { return say('That version couldn’t be read.'); }
  const now = useStudio.getState().doc;
  useStore.setState({ confirm: {
    title: `Go back to ${when(at).replace(/^(Today|Yesterday)/, (d) => d.toLowerCase())}?`,
    body: `It has ${inIt(doc)}; now there’s ${inIt(now)}. All your workspaces go back together. What you have now is kept as a version too, so you can change your mind.`,
    action: 'Go back', gentle: true,
    run: () => void (async () => {
      try { await flushStudio(); await backend.studioKeep(useStudio.getState().canvas.versions); } catch { return say('What you have now couldn’t be kept, so nothing was changed.'); }
      const space = useStudio.getState().space, to = doc.spaces[space] ? space : HOME;
      commit(doc, { space: to, cam: doc.spaces[to].cam ?? { x: 120, y: 110, k: 1 }, selection: [], editing: null, writing: null });
      await flushStudio();
      useStore.setState({ configuring: null }); showStudio(true); say(`This is your canvas from ${when(at).replace(/^(Today|Yesterday)/, (d) => d.toLowerCase())}. Undo brings the newer one back`);
      void lookForVersions();
    })(),
  } });
}

/** When the canvas's own file can't be read: one of the earlier versions takes its place, or a new one does. The file itself is kept to one side. */
export async function mend(at: number | null) {
  const library = useStudio.getState().loaded;
  if (!library) return;
  try {
    const text = JSON.stringify(at === null ? blank() : await read(at));
    await backend.studioSetAside();
    await backend.studioWrite(text, useStudio.getState().canvas.versions);
    await loadStudio(library);
  } catch { say(at === null ? 'That didn’t work. Is the library’s folder still there?' : 'That version couldn’t be read. Try another one.'); }
}
