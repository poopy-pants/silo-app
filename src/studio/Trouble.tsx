/** Instead of the canvas, when its file is there but can't be read: nothing is saved over it, and there are ways on. */
import { useEffect, useState } from 'react';
import { TriangleAlert } from '../icons';
import { useStore } from '../store';
import { PlaceSwitch } from '../components/PlaceSwitch';
import { loadStudio, useStudio } from './state';
import { lookForVersions, mend, useVersions, when } from './versions';

const WHY: Record<string, [string, string]> = {
  cloud: ['Your canvas is still downloading', 'It’s in the cloud, and this computer doesn’t have it yet. It opens by itself once it’s here.'],
  gone: ['Your canvas’s file is missing', 'If the library is in a cloud folder, it may still be on its way. Otherwise, choose an earlier version.'],
  damaged: ['Your canvas couldn’t be read', 'Its file is damaged. Silo hasn’t changed it. Choose an earlier version to carry on from there.'],
};

export function Trouble() {
  const why = useStudio((s) => s.trouble), library = useStudio((s) => s.loaded), list = useVersions((s) => s.list);
  const [all, setAll] = useState(false), [busy, setBusy] = useState(false);
  const again = async () => { if (library) { setBusy(true); await loadStudio(library); setBusy(false); } };
  useEffect(() => { void lookForVersions(); }, [why]);
  // one that's on its way opens by itself when it arrives
  useEffect(() => {
    if (why !== 'cloud' && why !== 'gone') return;
    const t = setInterval(() => { if (library && !useStore.getState().confirm) void loadStudio(library); }, 4000);
    return () => clearInterval(t);
  }, [why, library]);
  if (!why) return null;
  const [title, text] = WHY[why] ?? ['Your canvas couldn’t be opened', 'Something kept Silo from reading its file. Silo hasn’t changed it.'];
  const shown = (list ?? []).slice(0, all ? 100 : 4);
  const fresh = () => useStore.setState({ confirm: { title: 'Start with an empty canvas?', body: 'The file that couldn’t be read stays in the library’s “studio” folder, in case it can be rescued.', action: 'Start empty', run: () => void mend(null) } });
  return (
    <div data-trouble={why} className="fixed inset-0 z-[41] grid place-items-center bg-(--s-paper) text-(--s-ink)">
      <div data-tauri-drag-region className="absolute inset-x-0 top-0 h-12" />
      <PlaceSwitch on="canvas" />
      <div role="alert" className="w-[400px] max-w-[calc(100vw-40px)]">
        <span className="grid size-11 place-items-center rounded-full bg-(--s-shade)/[0.07] text-(--s-soft)"><TriangleAlert size={20} /></span>
        <h1 className="mt-4 text-big font-semibold">{title}</h1>
        <p className="mt-1.5 text-title leading-[20px] text-(--s-soft)">{text}</p>
        {shown.length > 0 && (
          <div className="mt-5">
            <h2 className="mb-1.5 text-body font-medium text-(--s-muted)">Earlier versions</h2>
            <div className="max-h-[38vh] overflow-y-auto rounded-card bg-(--s-panel) p-1 shadow-(--s-edge)">
              {shown.map((v) => <button key={v.at} onClick={() => void mend(v.at)} className="flex h-10 w-full items-center justify-between rounded-item px-3 text-left text-title hover:bg-(--s-shade)/[0.07]"><span>{when(v.at)}</span><span className="text-body text-(--s-muted)">Use this one</span></button>)}
            </div>
            {!all && (list?.length ?? 0) > 4 && <button onClick={() => setAll(true)} className="mt-1.5 h-8 rounded-full px-3 text-body font-medium text-(--s-soft) hover:bg-(--s-shade)/[0.08]">Show all {list!.length}</button>}
          </div>
        )}
        <div className="mt-5 flex items-center gap-2">
          <button disabled={busy} onClick={() => void again()} className="h-9 rounded-full bg-(--s-on) px-5 text-title font-medium text-(--s-on-ink) hover:brightness-105 disabled:opacity-60">Try again</button>
          <button onClick={fresh} className="h-9 rounded-full px-4 text-title text-(--s-soft) hover:bg-(--s-shade)/[0.08]">Start with an empty canvas</button>
        </div>
      </div>
    </div>
  );
}
