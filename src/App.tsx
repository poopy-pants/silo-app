import { Edge } from './components/Edge';
import { Hidden } from './components/Hidden';
import { usePeek } from './components/peek';
import { useEffect, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { stage } from './camera';
import { Board } from './components/Board';
import { BottomBar, TopBar, TopRight } from './components/Bars';
import { Confirm, MenuHost, Toast } from './components/bits';
import { Grid } from './components/Grid';
import { Preview } from './components/Preview';
import { Inspector } from './components/Inspector';
import { Libraries } from './components/Libraries';
import { SettingsWindow } from './components/Settings';
import { FromBrowser } from './components/FromBrowser';
import { Export } from './components/Export';
import { Lookalikes } from './components/Lookalikes';
import { NewExtension } from './components/NewExtension';
import { Sidebar } from './components/Sidebar';
import { Tour } from './components/Tour';
import { Wall } from './components/Wall';
import { INSPECTOR } from './rules';
import { bringIn, unload } from './incoming';
import { isWall, say, searching, shownItems, useStore } from './store';
import { useShortcuts } from './shortcuts';
import { checkSoon, UpdateBar } from './components/Update';
import { Spotlight } from './components/Spotlight';
import { Sampler } from './eyedropper';
import { Tips } from './components/Tips';
import { NewWorkspace } from './studio/NewWorkspace';
import { Studio } from './studio/Studio';
import { BackToStudio, Working } from './studio/Bars';
import { isBoardFile, openBoardFile } from './studio/sharing';
import { useStudio } from './studio/state';

/** Silo's cards, faint: what's above the words in an empty place. */
function Mark() {
  return (
    <svg data-mark viewBox="0 0 737 737" className="mb-5 size-[72px] opacity-[0.16]" aria-hidden>
      <g fill="var(--fg)">
        <rect x="225" y="0" width="512" height="230" rx="34" />
        <rect x="0" y="250" width="488" height="235" rx="34" />
        <rect x="0" y="508" width="235" height="229" rx="34" />
        <rect x="258" y="508" width="232" height="229" rx="34" />
      </g>
      <rect x="512" y="250" width="225" height="235" rx="34" fill="var(--accent)" />
    </svg>
  );
}

function Empty() {
  const n = useStore((s) => shownItems(s).length);
  const s = useStore(useShallow((s) => ({ view: s.view, searching: searching(s) || s.ownOnly, texts: s.view.startsWith('board:') ? Object.keys(s.docs[s.view.slice(6)]?.texts ?? {}).length : 0, mode: s.mode })));
  if (n || (s.texts && s.mode !== 'grid')) return null;
  const msg = s.searching ? ['Nothing matches', 'Try another word, or clear the filter.']
    : s.view === 'trash' ? ['The Bin is empty', '']
    : s.view === 'linked' ? ['No linked folders yet', 'Open Linked folders at the side and press Link. The files stay where they are.']
    : s.view === 'favorites' ? ['No favourites yet', 'Right-click an image to add it here.']
    : ['Drop images here', 'From your computer or a web page. Or paste one, or its address, or press + at the side.'];
  return (
    <div className="pointer-events-none absolute inset-y-0 right-0 z-10 grid place-items-center text-center" style={{ left: 'var(--left)' }}>
      <div className="flex flex-col items-center"><Mark /><p className="text-head font-semibold text-fg/80">{msg[0]}</p><p className="mt-1.5 max-w-72 text-body text-muted">{msg[1]}</p></div>
    </div>
  );
}

/** Files, folders and web pictures dropped anywhere on the window. */
function useDrops() {
  const [over, setOver] = useState(false);
  useEffect(() => {
    let depth = 0;
    const foreign = (e: DragEvent) => !useStudio.getState().open && !!e.dataTransfer && [...e.dataTransfer.types].some((t) => ['Files', 'text/uri-list', 'text/html', 'text/plain'].includes(t)) && !(e.target as Element | null)?.closest?.('input, textarea');
    const enter = (e: DragEvent) => { if (foreign(e)) { depth++; setOver(true); } };
    const leave = (e: DragEvent) => { if (foreign(e) && --depth <= 0) { depth = 0; setOver(false); } };
    const hover = (e: DragEvent) => { if (foreign(e)) { e.preventDefault(); e.dataTransfer!.dropEffect = 'copy'; } };
    const drop = async (e: DragEvent) => {
      if (!foreign(e)) return;
      e.preventDefault();
      depth = 0;
      setOver(false);
      if (!e.dataTransfer) return;
      const board = [...e.dataTransfer.files].find(isBoardFile);
      if (board) return void openBoardFile(board);
      const load = unload(e.dataTransfer, true);
      const s = useStore.getState();
      const at = s.mode !== 'grid' && stage.cam && !isWall(s) ? stage.cam.toWorld(e.clientX, e.clientY) : undefined;
      if (!(await bringIn(load, at))) say("There's no image in that.");
    };
    addEventListener('dragenter', enter);
    addEventListener('dragleave', leave);
    addEventListener('dragover', hover);
    addEventListener('drop', drop);
    return () => {
      removeEventListener('dragenter', enter);
      removeEventListener('dragleave', leave);
      removeEventListener('dragover', hover);
      removeEventListener('drop', drop);
    };
  }, []);
  return over;
}

/** The tutorial goes from one half to the other, so it's above both. */
export function App() { return <><Window /><Tour /></>; }

function Window() {
  useEffect(checkSoon, []);
  const s = useStore(useShallow((s) => ({ ready: s.ready, mode: s.mode, wall: isWall(s), large: !!s.preview, inspector: s.inspector && !s.settings.infoOnlyOpen, zen: s.zen })));
  const view = useStore((x) => `${x.info?.libraryPath}|${x.view}`);
  const over = useDrops();
  const hints = useShortcuts();
  const studio = useStudio((x) => x.open);
  const top = usePeek(s.zen, 'top'), low = usePeek(s.zen, 'bottom');
  if (!s.ready) return null;
  if (studio) {
    return (
      <div className="fixed inset-0 overflow-hidden bg-bg">
        <Studio />
        <Preview />
        <Inspector canvas />
        <Libraries />
        <SettingsWindow />
        <Lookalikes />
        <Export />
        <Confirm />
        <FromBrowser />
        <NewExtension />
        <Toast />
        <Hidden />
      <Working />
        <UpdateBar />
        <Sampler />
        <MenuHost />
        <Tips />
        <NewWorkspace />
      </div>
    );
  }
  // the bar at the left lies over the images, so they start at the window's edge
  const vars = { '--left': '0px', '--right': `${s.inspector ? INSPECTOR : 0}px` } as React.CSSProperties;
  return (
    <div className="fixed inset-0 overflow-hidden bg-bg" data-wall={s.wall} style={vars}>
      {s.mode === 'grid' ? <Grid key={view} /> : s.wall ? <Wall key={view} /> : <Board key={view} />}
      <Empty />
      <Edge at="top" hides={s.zen} out={top}><TopBar /></Edge>
      <Edge at="bottom" hides={s.zen} out={low} z={20}><BottomBar key={`${view}${s.mode}${s.wall}`} /></Edge>
      <Inspector />
      <Sidebar hints={hints} />
      {over && <div className="pointer-events-none fixed inset-2 z-50 rounded-dialog border-2 border-accent bg-accent/5" />}
      <Preview />
      <BackToStudio />
      <Edge at="top" hides={s.zen} out={top} z={31} off={s.large}><TopRight /></Edge>
      <Libraries />
      <SettingsWindow />
      <Lookalikes />
      <Export />
      <Confirm />
      <FromBrowser />
      <NewExtension />
      <Toast />
      <Hidden />
      <Working />
      <UpdateBar />
      <Spotlight />
      <Sampler />
      <MenuHost />
      <Tips />
      <NewWorkspace />
    </div>
  );
}
