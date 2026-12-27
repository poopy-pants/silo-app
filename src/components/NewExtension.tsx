/** Says once that there's a browser extension, when both stores have it. */
import { useEffect, useState } from 'react';
import { Globe, X } from '../icons';
import { backend } from '../backend';
import { inStores, STORES } from '../extension';
import { oops, useStore } from '../store';
import { useStudio } from '../studio/state';

const KEY = 'silo.extension-told';
const told = () => { try { return !!localStorage.getItem(KEY) || !!localStorage.getItem('silo.clips'); } catch { return true; } };
const get = (url: string) => void backend.openWeb(url).catch(oops);
const button = 'h-8 rounded-full px-4 text-body font-medium';

/** The two ways to get it, here and in Settings. */
export const StoreButtons = ({ then }: { then?: () => void }) => (
  <div className="flex flex-wrap gap-2">
    <button onClick={() => { get(STORES.chrome); then?.(); }} className={`${button} bg-accent text-(--on-accent)`}>Get it for Chrome</button>
    <button onClick={() => { get(STORES.firefox); then?.(); }} className={`${button} bg-[var(--pill-on)] hover:brightness-110`}>Get it for Firefox</button>
  </div>
);

export function NewExtension() {
  const [open, setOpen] = useState(false);
  const free = useStore((s) => s.ready && s.info?.mode === 'normal' && !s.confirm && !s.configuring && !s.managing && s.tour === null && !s.fromBrowser && !s.zen && !s.preview), clips = useStudio((s) => s.clips || !!s.viewing || !!s.stack || !!s.writing); // nor over a picture, a stack or a document
  const calm = free && !clips;
  useEffect(() => {
    if (!inStores() || told() || !calm || open) return;
    const t = setTimeout(() => setOpen(true), 4000); // after you've settled in
    return () => clearTimeout(t);
  }, [calm, open]);
  if (!open || !calm) return null;
  const close = () => { setOpen(false); try { localStorage.setItem(KEY, '1'); } catch { /* private window */ } };
  return (
    <div data-new-extension role="dialog" aria-label="Silo in your browser" className="glass pop fixed left-1/2 top-16 z-50 w-[440px] max-w-[calc(100vw-32px)] -translate-x-1/2 rounded-dialog p-5">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[var(--pill-on)]"><Globe size={20} /></span>
        <div className="min-w-0 flex-1">
          <p className="text-title font-semibold">Silo now works in your browser</p>
          <p className="mb-4 mt-1 text-body text-muted">Clip colours, text, images and fonts from any website, then drag them onto your canvas.</p>
          <StoreButtons then={close} />
        </div>
        <button aria-label="Close" title="Not now (it’s in Settings › Importing)" onClick={close} className="grid size-7 shrink-0 place-items-center rounded-full text-muted hover:bg-[var(--pill-on)]"><X size={15} /></button>
      </div>
    </div>
  );
}
