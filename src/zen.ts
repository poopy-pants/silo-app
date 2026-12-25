/** Zen mode: the window fills the screen and only the work is left. What's hidden comes out at the edge it's at; Esc is the way back. */
import { backend } from './backend';
import { useStore } from './store';
import { toggleDrawer, useStudio } from './studio/state';

/** How things were, to put back after: whether the window filled the screen already, and the panels at the right. */
let before = { full: false, drawer: false, inspector: false };
/** The window has got there: from then on, leaving full screen any other way ends it too. */
let there = false;
/** Only the menus are hidden (Tab): the window stays the size it is. */
let small = false;
export const wholeScreen = () => useStore.getState().zen && !small;

/** Whether the card's been understood: put away by hand, or the menus brought back while it was there. */
const knows = (): Record<string, boolean> => { try { return JSON.parse(localStorage.getItem('silo.knowsHidden') ?? '{}'); } catch { return {}; } };
export function understood() {
  const { hid } = useStore.getState();
  if (!hid) return;
  try { localStorage.setItem('silo.knowsHidden', JSON.stringify({ ...knows(), [hid.wide ? 'zen' : 'tab']: true })); } catch { /* it's said again, then */ }
  useStore.setState({ hid: null });
}

/** `wide`: over the whole screen, or only the menus away. From menus away, asking for zen mode makes it fill the screen. */
export async function zen(on?: boolean, wide = true) {
  const s = useStore.getState();
  if (on === undefined) on = !s.zen || (wide && small);
  if (on && s.zen) { if (wide && small) { small = false; before.full = await backend.fullscreen(true); } return; }
  if (on === s.zen) return;
  if (on) {
    before = { full: false, drawer: useStudio.getState().drawer, inspector: s.inspector };
    there = false;
    small = !wide;
    if (before.drawer) toggleDrawer(false);
    useStore.setState({ zen: true, inspector: false, panel: null, menu: null });
    // the first time each way, it's said what happened; from then on nothing's in the way of the work
    useStore.setState({ hid: knows()[wide ? 'zen' : 'tab'] ? null : { wide }, toast: null });
    if (small) { before.full = true; return; } // however the window is, it stays
    before.full = await backend.fullscreen(true);
  } else {
    understood();
    useStore.setState({ zen: false, inspector: before.inspector, panel: null });
    if (before.drawer) toggleDrawer(true);
    if (!before.full) await backend.fullscreen(false);
  }
}
backend.onFullscreen((full) => {
  if (!useStore.getState().zen || small) return;
  if (full) there = true; else if (there) void zen(false);
});
