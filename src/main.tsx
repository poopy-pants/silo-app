import { createRoot } from 'react-dom/client';
import { App } from './App';
import { backend, native } from './backend';
import { keepCameras } from './camera';
import { keepHandsOff, runScreenshot, runSelfTest, runWebCheck } from './checks';
import { applyAccent } from './look';
import { RULES } from './rules';
import { Safely } from './components/Safely';
import { addSamples, tidySamples } from './samples';
import { applySettings, DEFAULTS } from './settings';
import { absorb, checkMissing, configure, flushSaves, loadLibrary, refreshItems, startSomewhere, takeBrowserSends, startWhereLeft, useStore } from './store';
import './index.css';
import { flushStudio } from './studio/state';
import { takeOpened } from './studio/sharing';
import { loadClips } from './studio/clips';
import { keepReading } from './words';

async function start() {
  applySettings(useStore.getState().settings); // light or dark, before anything shows
  const info = await backend.init();
  if (info.mode !== 'normal') {
    keepHandsOff();
    useStore.setState({ sidebar: true, autohide: false, closed: [], accent: 'blue', gridSize: RULES.gridRow, settings: { ...DEFAULTS, duplicates: 'both' } }); // whatever the person chose for themselves
  }
  applyAccent(useStore.getState().accent);
  applySettings(useStore.getState().settings);
  loadLibrary(info);
  if (info.fresh) await addSamples();
  else if (info.mode === 'normal') await tidySamples();
  startSomewhere();
  if (info.mode === 'normal') startWhereLeft();
  useStore.subscribe((s, was) => { if (s.info?.libraryPath !== was.info?.libraryPath) void tidySamples(); });
  // Studio opens on its own canvas: Silo's welcome tour isn't shown by itself
  createRoot(document.getElementById('root')!).render(<Safely><App /></Safely>);
  backend.onProgress((done, total) => useStore.setState({ toast: done < total ? `Importing ${done} of ${total}…` : null }));
  backend.onChanged(() => void refreshItems());
  // images from the browser extension: the one that opened Silo, and any after
  if (info.mode === 'normal' && backend.onBrowserSend) {
    backend.onBrowserSend(() => void takeBrowserSends());
    void takeBrowserSends();
  }
  // boards someone sent, opened from the desktop
  if (info.mode === 'normal' && backend.onOpened) {
    backend.onOpened(() => void takeOpened());
    void takeOpened();
  }
  // what the web clipper sent: waiting at the side of the canvas until it's used
  if (info.mode === 'normal' && backend.onClip) {
    backend.onClip(() => void loadClips(true));
    void loadClips(false);
  }
  backend.onOutside(() => void absorb());
  if (info.mode === 'normal') keepReading();
  if (info.mode === 'normal') {
    let soon = 0;
    backend.onFiles(() => { clearTimeout(soon); soon = window.setTimeout(() => void checkMissing(), 500); });
    addEventListener('focus', () => void checkMissing());
  }
  backend.onSettings(() => configure('general'));
  addEventListener('visibilitychange', () => { if (document.hidden) { keepCameras(); void flushSaves(); void flushStudio(); } });
  addEventListener('pagehide', () => { keepCameras(); void flushSaves(); void flushStudio(); });
  if (info.mode === 'screenshot') await runScreenshot(info);
  if (info.mode === 'selftest') await (native ? runSelfTest() : runWebCheck());
  if (info.mode === 'normal' && info.view && ['grid', 'canvas', 'infinity'].includes(info.view)) useStore.setState({ mode: info.view as 'grid' });
}

start().catch((e) => {
  document.body.textContent = `Silo couldn't open its library: ${e instanceof Error ? e.message : String(e)}`;
});
