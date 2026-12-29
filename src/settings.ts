/** Everything the Settings window can change, and what each choice does to how the app looks and feels. */
import { backend } from './backend';
import { applyAccent, look } from './look';
import { feel } from './motion';
import { RULES } from './rules';

export interface Settings {
  /** `oled`: black, which those screens don't light up at all */
  theme: 'dark' | 'light' | 'oled';
  /** Silo's own icon in the Dock or the taskbar, while it's open */
  icon: 'midnight' | 'daylight' | 'black' | 'white';
  /** the backgrounds take a tint of the app's colour too, not only the highlights */
  tint: boolean;
  /** the colours of the picture the app's colour was last taken from */
  palette: string[];
  /** one click opens an image; otherwise a click chooses it and two open it */
  oneClick: boolean;
  openAt: 'fit' | 'shrink' | 'actual';
  wiggle: boolean;
  calm: boolean;
  /** the same view (Grid, Canvas, Infinity) everywhere, rather than each place remembering its own */
  keepMode: boolean;
  keepScroll: boolean;
  scrollZoom: boolean;
  /** details only beside an image that's open */
  infoOnlyOpen: boolean;
  corner: number;
  gap: number;
  roundFull: boolean;
  backdrop: boolean;
  likes: boolean;
  names: boolean;
  sizes: boolean;
  bar: 'blur' | 'gradient' | 'none';
  gifs: 'never' | 'hover' | 'always';
  /** parts of the sidebar that don't show */
  hidden: string[];
  /** boards that don't show in it */
  archived: string[];
  duplicates: 'ask' | 'mine' | 'both';
  /** days until what's in the Trash is deleted; 0: never */
  purge: number;
  askTrash: boolean;
  /** deleting an image on a board only takes it off that board */
  offBoard: boolean;
  /** the words written in pictures are read, so a search finds them */
  readWords: boolean;
  /** how the switch at the top names the two halves: words, icons, both, or just dots. `switchIcons` is how 0.22.10 kept it */
  switchLook: 'words' | 'both' | 'icons' | 'dots';
  switchIcons: boolean;
  /** deleting for good from the Bin sends originals in linked folders to the computer's Bin too */
  binOriginals: boolean;
  /** asks GitHub for new versions by itself */
  updates: boolean;
  /** images sent from the browser extension: 'ask' shows a card to pick boards, 'none' only adds them, or a board's id */
  browserBoard: string;
  /** shortcuts that aren't the usual ones; '' is none at all */
  keys: Record<string, string>;
}

export const DEFAULTS: Settings = {
  theme: 'dark', icon: 'midnight', tint: true, palette: [],
  oneClick: true, openAt: 'fit', wiggle: true, calm: false, keepMode: true, keepScroll: false, scrollZoom: true, infoOnlyOpen: false,
  corner: 7, gap: 8, roundFull: true, backdrop: true, likes: true, names: false, sizes: false, bar: 'blur', gifs: 'hover',
  hidden: [], archived: [], duplicates: 'ask', purge: 0, askTrash: false, offBoard: true, readWords: true, switchLook: 'words', switchIcons: false, binOriginals: true, updates: true, browserBoard: 'ask', keys: {},
};

let worn: Settings['icon'] = 'midnight'; // the one it comes with needs no changing
export function applySettings(s: Settings) {
  feel.calm = s.calm;
  feel.wiggle = s.wiggle;
  const f = s.corner / DEFAULTS.corner;
  Object.assign(RULES, {
    gridCorner: s.corner, corner: s.corner && s.corner + 1, wallCorner: Math.max(0, s.corner - 1), cornerMost: 0.05 * f, cornerMicro: 0.045 * f,
    fullCorner: s.roundFull ? 10 : 0, gridGap: s.gap, wallGap: s.gap,
  });
  Object.assign(document.documentElement.dataset, { calm: String(s.calm), bar: s.bar, theme: s.theme });
  look.light = s.theme === 'light';
  look.black = s.theme === 'oled';
  look.tint = s.tint;
  applyAccent();
  backend.setTheme(s.theme === 'light' ? 'light' : 'dark');
  if (s.icon !== worn) backend.setIcon((worn = s.icon));
}
