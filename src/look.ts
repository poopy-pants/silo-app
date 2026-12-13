/** The app's highlight colour. `ring` is the brighter one, around what's chosen. */
export const ACCENTS = {
  blue: { name: 'Blue', accent: '#3b82f6', ring: '#5b9bff' },
  teal: { name: 'Teal', accent: '#0fa396', ring: '#2ccfbd' },
  purple: { name: 'Purple', accent: '#8b5cf6', ring: '#a684ff' },
  pink: { name: 'Pink', accent: '#ec4899', ring: '#f573b5' },
  orange: { name: 'Orange', accent: '#ff7f44', ring: '#fe9330' },
} as const;
export type Accent = keyof typeof ACCENTS;

/** The same colour for what's drawn on a canvas. */
export const look: { ring: string; light: boolean } = { ring: ACCENTS.teal.ring, light: false };
/** White words turn dark in light mode, where they couldn't be read. */
export const ink = (color: string) => (look.light && color === '#ffffff' ? '#1d1d1f' : color);

export function applyAccent(a: Accent) {
  const { accent, ring } = ACCENTS[a] ?? ACCENTS.blue;
  look.ring = ring;
  document.documentElement.style.setProperty('--accent', accent);
  document.documentElement.style.setProperty('--ring', ring);
}
