/** The app's colour. `ring` is the brighter one, around what's chosen. Neutral is the ink of the theme itself. */
export const ACCENTS = {
  neutral: { name: 'Neutral', accent: '#dfe2e7', ring: '#dfe2e7' },
  blue: { name: 'Blue', accent: '#3b82f6', ring: '#5b9bff' },
  teal: { name: 'Teal', accent: '#0fa396', ring: '#2ccfbd' },
  purple: { name: 'Purple', accent: '#8b5cf6', ring: '#a684ff' },
  pink: { name: 'Pink', accent: '#ec4899', ring: '#f573b5' },
  orange: { name: 'Orange', accent: '#ff7f44', ring: '#fe9330' },
} as const;
/** One of those, or any colour at all. */
export type Accent = keyof typeof ACCENTS | `#${string}`;
export const isOwn = (a: Accent): a is `#${string}` => /^#[0-9a-f]{6}$/i.test(a);

/** The same colour for what's drawn on a canvas. */
export const look: { ring: string; light: boolean; black: boolean; tint: boolean } = { ring: ACCENTS.neutral.ring, light: false, black: false, tint: true };
/** White words turn dark in light mode, where they couldn't be read. */
export const ink = (color: string) => (look.light && color === '#ffffff' ? '#1d1d1f' : color);

// ---------------------------------------------------------------- colours by how light, how strong and which hue (OKLCH): equal steps look equal in any of them

type Lch = [l: number, c: number, h: number];
const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const gam = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const rgbOf = (hex: string) => [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255));

export function toLch(hex: string): Lch {
  const [r, g, b] = rgbOf(hex);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(A, B), Math.atan2(B, A)];
}
/** Back to a colour a screen can show: less strong, where it would be too strong. */
export function toHex([L, C, h]: Lch): string {
  for (let c = C; ; c -= 0.004) {
    const a = Math.max(0, c) * Math.cos(h), b = Math.max(0, c) * Math.sin(h);
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
    if (c > 0 && rgb.some((v) => v < -0.0005 || v > 1.0005)) continue;
    return `#${rgb.map((v) => Math.round(gam(Math.min(1, Math.max(0, v))) * 255).toString(16).padStart(2, '0')).join('')}`;
  }
}
const shine = (hex: string) => { const [r, g, b] = rgbOf(hex); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a: string, b: string) => { const [x, y] = [shine(a), shine(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

/** The highlight in a colour someone picked: still theirs, but never too dark or too pale to see on the theme. */
function own(hex: string, light: boolean) {
  const [l, c, h] = toLch(hex), at = light ? Math.min(0.66, Math.max(0.36, l)) : Math.min(0.88, Math.max(0.6, l));
  return { accent: at === l ? hex.toLowerCase() : toHex([at, c, h]), ring: toHex([Math.min(0.92, at + 0.07), c, h]) };
}
const onto = (accent: string) => (contrast(accent, '#ffffff') >= 2.9 ? '#fff' : '#23262c');

/** How light and how strongly coloured each part of the app is. The lightness is that of the neutral look, so everything reads just as well. */
const DARK = {
  '--s-paper': [0.25, 0.028], '--s-panel': [0.293, 0.032], '--s-card': [0.322, 0.034], '--s-hole': [0.352, 0.036], '--s-on': [0.42, 0.078], '--s-on-ink': [0.965, 0.016],
  '--s-ink': [0.942, 0.012], '--s-body': [0.838, 0.018], '--s-soft': [0.765, 0.024], '--s-muted': [0.655, 0.03],
  '--s-lift': [0.942, 0.018], '--s-lift-ink': [0.265, 0.03], '--s-lift-body': [0.378, 0.034], '--s-lift-muted': [0.515, 0.038], '--s-doc': [0.942, 0.018], '--s-doc-ink': [0.265, 0.03], '--s-note-0': [0.942, 0.018], '--s-lift-accent': [0.47, 0.16],
} as const;
const BLACK = { '--s-panel': [0.195, 0.022], '--s-card': [0.225, 0.025], '--s-hole': [0.255, 0.028], '--s-on': [0.34, 0.07] } as const;
const LIGHT = {
  '--s-paper': [0.962, 0.016], '--s-panel': [0.99, 0.006], '--s-card': [0.99, 0.006], '--s-hole': [0.922, 0.024], '--s-on': [0.875, 0.052], '--s-on-ink': [0.28, 0.05],
  '--s-ink': [0.283, 0.02], '--s-body': [0.402, 0.028], '--s-soft': [0.464, 0.032], '--s-muted': [0.545, 0.034],
  '--s-lift': [0.302, 0.034], '--s-lift-ink': [0.962, 0.01], '--s-lift-body': [0.866, 0.018], '--s-lift-muted': [0.71, 0.026], '--s-doc': [0.302, 0.034], '--s-doc-ink': [0.962, 0.01], '--s-note-0': [0.302, 0.034], '--s-lift-accent': [0.8, 0.13],
} as const;
/** In light mode what's on the canvas is light too: nearly white, on paper that has more of the colour. */
const PALE = {
  '--s-lift': [0.992, 0.005], '--s-lift-ink': [0.283, 0.02], '--s-lift-body': [0.402, 0.028], '--s-lift-muted': [0.545, 0.034], '--s-doc': [0.992, 0.005], '--s-doc-ink': [0.283, 0.02], '--s-note-0': [0.992, 0.005], '--s-lift-accent': [0.47, 0.16],
} as const;

/** The whole app in shades of one colour, for dark and for light: what lies on a dark or a light frame takes its own from these too. */
export function shades(seed: string, light: boolean, black = false, pale = false): Record<string, string> {
  const [, c, h] = toLch(seed), strong = Math.min(1, c / 0.13); // a greyish colour gives a greyish app
  const parts: Record<string, readonly [number, number]> = light ? LIGHT : black ? { ...DARK, ...BLACK } : DARK;
  const out = Object.fromEntries(Object.entries(pale ? { ...parts, ...PALE } : parts).map(([k, [l, much]]) => [k, toHex([l, much * strong, h])]));
  out['--s-frame'] = toHex(light ? [0.922, 0.03 * strong, h] : [0.942, 0.018 * strong, h]);
  if (black && !light) out['--s-paper'] = '#000000';
  return out;
}
const words = (o: Record<string, string>) => Object.entries(o).map(([k, v]) => `${k}:${v}`).join(';');
const sheet = new CSSStyleSheet();
document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];

let now: Accent = 'neutral';
/** Without a colour given: the same one again, for when the theme has changed under it. */
export function applyAccent(a: Accent = now) {
  now = a in ACCENTS || isOwn(a) ? a : 'neutral';
  const plain = now === 'neutral', dark = plain && look.light;
  const { accent, ring } = dark ? { accent: '#3a3937', ring: '#3a3937' } : isOwn(now) ? own(now, look.light) : ACCENTS[now];
  look.ring = ring;
  const root = document.documentElement, put = (k: string, v: string) => root.style.setProperty(k, v);
  put('--accent', accent);
  put('--ring', ring);
  root.toggleAttribute('data-plain', plain);
  put('--on-accent', plain && !dark ? '#23262c' : plain ? '#fff' : onto(accent));
  const tinted = !plain && look.tint, seed = isOwn(now) ? now : ACCENTS[now].accent;
  root.toggleAttribute('data-tint', tinted);
  sheet.replaceSync(tinted ? `:root[data-tint]{${words(shades(seed, look.light, look.black, look.light))}} :root[data-tint] [data-on='dark']{${words(shades(seed, false))}} :root[data-tint] [data-on='light']{${words(shades(seed, true, false, look.light))}}` : '');
}
