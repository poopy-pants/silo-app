/** The app's highlight colour. `ring` is the brighter one, around what's chosen. Neutral is the ink of the theme itself. */
export const ACCENTS = {
  neutral: { name: 'Neutral', accent: '#dfe2e7', ring: '#dfe2e7' },
  blue: { name: 'Blue', accent: '#3b82f6', ring: '#5b9bff' },
  teal: { name: 'Teal', accent: '#0fa396', ring: '#2ccfbd' },
  purple: { name: 'Purple', accent: '#8b5cf6', ring: '#a684ff' },
  pink: { name: 'Pink', accent: '#ec4899', ring: '#f573b5' },
  orange: { name: 'Orange', accent: '#ff7f44', ring: '#fe9330' },
} as const;
export type Accent = keyof typeof ACCENTS;

/** The same colour for what's drawn on a canvas. */
export const look: { ring: string; light: boolean } = { ring: ACCENTS.neutral.ring, light: false };
/** White words turn dark in light mode, where they couldn't be read. */
export const ink = (color: string) => (look.light && color === '#ffffff' ? '#1d1d1f' : color);

let now: Accent = 'neutral';
/** Without a colour given: the same one again, for when the theme has changed under it. */
export function applyAccent(a: Accent = now) {
  now = a in ACCENTS ? a : 'neutral';
  const plain = now === 'neutral', dark = plain && look.light;
  const accent = dark ? '#3a3937' : ACCENTS[now].accent, ring = dark ? '#3a3937' : ACCENTS[now].ring;
  look.ring = ring;
  const put = (k: string, v: string) => document.documentElement.style.setProperty(k, v);
  put('--accent', accent);
  put('--ring', ring);
  document.documentElement.toggleAttribute('data-plain', plain);
  put('--on-accent', plain && !dark ? '#23262c' : '#fff');
}
