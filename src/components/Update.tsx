/** New versions: Silo asks GitHub now and then, and offers the new one; one click downloads it, puts it in place and
 *  opens Silo again. The web page version is always the latest, so it never asks. */
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { Download, X } from 'lucide-react';
import { create } from 'zustand';
import { backend, native } from '../backend';
import { keep, say, useStore } from '../store';
import { version } from '../../package.json';

type Found = { version: string; name: string; size: number; page: string };
export const useUpdate = create<{ found: Found | null; progress: number | null; error: string | null; later: string | null }>(() => ({
  found: null, progress: null, error: null, later: (() => { try { return JSON.parse(localStorage.getItem('silo.later') ?? 'null'); } catch { return null; } })(),
}));

/** Asks GitHub. By hand it always says what it found; by itself it stays quiet unless there's something new. */
export async function checkUpdates(byHand = false) {
  if (!native) { if (byHand) say('This is the web version, which is always the latest.'); return; }
  try {
    const u = await invoke<Found | null>('check_update');
    if (!u) { if (byHand) say(`Silo ${version} is the latest version.`); return; }
    if (!byHand && useUpdate.getState().later === u.version) return;
    useUpdate.setState({ found: u, error: null });
  } catch (e) {
    if (byHand) say(String(e));
  }
}

/** Shortly after opening, if that's allowed and this is a real window rather than a check. */
export function checkSoon() {
  setTimeout(() => {
    const s = useStore.getState();
    if (s.info?.mode === 'normal' && s.settings.updates) void checkUpdates();
  }, 5000);
}

async function install() {
  const u = useUpdate.getState().found;
  if (!u) return;
  useUpdate.setState({ progress: 0, error: null });
  const off = await listen<[number, number]>('update-progress', (e) => useUpdate.setState({ progress: e.payload[1] ? e.payload[0] / e.payload[1] : 0 }));
  try {
    await invoke('install_update', { version: u.version }); // Silo closes and opens again from here
  } catch (e) {
    useUpdate.setState({ progress: null, error: String(e) });
  } finally {
    off();
  }
}

const mb = (n: number) => `${Math.max(1, Math.round(n / 1e6))} MB`;
const button = 'h-7 rounded-full px-3 text-[12.5px] font-medium';

/** The offer, at the bottom of the window. */
export function UpdateBar() {
  const { found, progress, error } = useUpdate();
  if (!found) return null;
  const later = () => { useUpdate.setState({ found: null, later: found.version, error: null }); keep('later', found.version); };
  return (
    <div data-update className="glass fixed bottom-16 left-1/2 z-[60] w-[380px] -translate-x-1/2 rounded-2xl p-3.5 text-[13px] shadow-[0_10px_40px_rgb(0_0_0/0.35)]">
      <div className="flex items-start gap-3">
        <div className="grid size-8 shrink-0 place-items-center rounded-full bg-accent text-white"><Download size={16} strokeWidth={2.2} /></div>
        <div className="min-w-0 flex-1">
          <div className="font-semibold">Silo {found.version} is out</div>
          <div className="text-[12px] text-muted">
            {error ?? (progress === null ? `You have ${version}. It's ${mb(found.size)}, and Silo opens again once it's in.` : progress < 1 ? `Downloading… ${Math.round(progress * 100)}%` : 'Putting it in place…')}
          </div>
          {progress !== null && <div className="mt-2 h-1 overflow-hidden rounded-full bg-fg/10"><div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${Math.round(progress * 100)}%` }} /></div>}
          {progress === null && (
            <div className="mt-2.5 flex gap-2">
              <button data-update-now onClick={() => void install()} className={`${button} bg-accent text-white hover:brightness-110`}>{error ? 'Try again' : 'Update and restart'}</button>
              {error ? <button onClick={() => void backend.openWeb(found.page)} className={`${button} bg-[var(--pill-on)] hover:brightness-125`}>Download page</button>
                : <button data-update-later onClick={later} className={`${button} bg-[var(--pill-on)] hover:brightness-125`}>Later</button>}
            </div>
          )}
        </div>
        {progress === null && <button aria-label="Close" title="Not now" onClick={later} className="text-muted hover:text-fg"><X size={14} /></button>}
      </div>
    </div>
  );
}
