/** A colour's code, in whichever way of writing it somebody works with. Kept as hex; everything else is worked out from that. */
import { asHex } from './model';

export type Code = 'hex' | 'rgb' | 'cmyk' | 'hsl' | 'hsb' | 'oklch';
export const CODES: { id: Code; name: string; what: string }[] = [
  { id: 'hex', name: 'HEX', what: 'Screens and websites' },
  { id: 'rgb', name: 'RGB', what: 'Red, green and blue, 0 to 255: screens' },
  { id: 'cmyk', name: 'CMYK', what: 'Inks, in per cent: print. Close, but a printer’s own profile decides' },
  { id: 'hsl', name: 'HSL', what: 'Hue, saturation, lightness: websites' },
  { id: 'hsb', name: 'HSB', what: 'Hue, saturation, brightness: Photoshop, Figma and other design apps' },
  { id: 'oklch', name: 'OKLCH', what: 'Lightness, colourfulness, hue, as the eye sees them: newer websites' },
];

const clip = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
type Three = [number, number, number];
const parts = (hex: string): Three => { const h = asHex(hex) ?? '#000000'; return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as Three; };
const toHex = (rgb: number[]) => `#${rgb.map((v) => Math.round(clip(v) * 255).toString(16).padStart(2, '0')).join('')}`;

/** Hue in degrees, the highest and the lowest of the three. */
function hue([r, g, b]: Three) {
  const hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo;
  const h = !d ? 0 : hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, hi, lo };
}
const round = (v: number) => Math.round(v), turn = (h: number) => Math.round(h) % 360;
const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), unlin = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

/** The numbers a colour comes to: [r, g, b], [c, m, y, k]… as they're written. */
function numbers(hex: string, code: Exclude<Code, 'hex'>): number[] {
  const rgb = parts(hex), { h, hi, lo } = hue(rgb), d = hi - lo;
  switch (code) {
    case 'rgb': return rgb.map((v) => round(v * 255));
    case 'cmyk': return hi === 0 ? [0, 0, 0, 100] : [...rgb.map((v) => round(((hi - v) / hi) * 100)), round((1 - hi) * 100)];
    case 'hsl': { const l = (hi + lo) / 2; return [turn(h), round((d ? d / (1 - Math.abs(2 * l - 1)) : 0) * 100), round(l * 100)]; }
    case 'hsb': return [turn(h), round((hi ? d / hi : 0) * 100), round(hi * 100)];
    case 'oklch': {
      const [r, g, b] = rgb.map(lin), l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
      const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s, C = Math.hypot(A, B);
      return [round(L * 1000) / 10, round(C * 1000) / 1000, C < 0.0005 ? 0 : (Math.round((Math.atan2(B, A) * 1800) / Math.PI + 3600) % 3600) / 10];
    }
  }
}

/** As it's shown on a swatch: short, without what goes without saying. */
export function shownAs(hex: string, code: Code = 'hex'): string {
  if (code === 'hex') return (asHex(hex) ?? hex).toUpperCase();
  const n = numbers(hex, code);
  return code === 'hsl' || code === 'hsb' ? `${n[0]}° ${n[1]}% ${n[2]}%` : code === 'oklch' ? `${n[0]}% ${n[1]} ${n[2]}°` : n.join(' ');
}
/** As it's copied: the way other apps and stylesheets take it. */
export function copiedAs(hex: string, code: Code = 'hex'): string {
  if (code === 'hex') return shownAs(hex);
  const n = numbers(hex, code);
  switch (code) {
    case 'rgb': return `rgb(${n.join(', ')})`;
    case 'cmyk': return `cmyk(${n.map((v) => `${v}%`).join(', ')})`;
    case 'hsl': return `hsl(${n[0]}, ${n[1]}%, ${n[2]}%)`;
    case 'hsb': return `hsb(${n[0]}, ${n[1]}%, ${n[2]}%)`;
    case 'oklch': return `oklch(${n[0]}% ${n[1]} ${n[2]})`;
  }
}

/** A colour written in any of these ways, as hex. Bare numbers are read as `code`; null when it isn't a colour. */
export function readColour(text: string, code?: Code): string | null {
  const t = text.trim().toLowerCase().replace(/;$/, ''), hex = asHex(t);
  const m = t.match(/^(rgba?|cmyk|hsla?|hsb|hsv|oklch)?[\s:(]*([^()a-z]*)\)?$/i);
  const how = m?.[1]?.replace(/a$/, '').replace('hsv', 'hsb') as Code | undefined ?? (hex ? undefined : code);
  if (hex && !how) return hex;
  if (!m || !how || how === 'hex' || !/^[\d\s.,%°/+-]+$/.test(m[2])) return null;
  const n = (m[2].match(/-?\d*\.?\d+/g) ?? []).map(Number), want = how === 'cmyk' ? 4 : 3;
  if (n.length < want || n.length > want + (how === 'cmyk' ? 0 : 1) || n.some((v) => !Number.isFinite(v))) return null;
  const [a, b, c] = n, pct = (v: number) => clip(v / 100), h = ((a % 360) + 360) % 360;
  const around = (f: (k: number) => number, ks: number[]) => toHex(ks.map(f));
  switch (how) {
    case 'rgb': return n.slice(0, 3).some((v) => v < 0 || v > 255) ? null : toHex(n.slice(0, 3).map((v) => v / 255));
    case 'cmyk': return n.some((v) => v < 0 || v > 100) ? null : toHex([a, b, c].map((v) => (1 - pct(v)) * (1 - pct(n[3]))));
    case 'hsl': { const s = pct(b), l = pct(c), w = s * Math.min(l, 1 - l); return around((k) => { const q = (k + h / 30) % 12; return l - w * Math.max(-1, Math.min(q - 3, 9 - q, 1)); }, [0, 8, 4]); }
    case 'hsb': { const s = pct(b), v = pct(c); return around((k) => { const q = (k + h / 60) % 6; return v - v * s * Math.max(0, Math.min(q, 4 - q, 1)); }, [5, 3, 1]); }
    case 'oklch': {
      const L = a > 1 || /^\s*[\d.]+\s*%/.test(m[2]) ? a / 100 : a, r = (c * Math.PI) / 180, A = b * Math.cos(r), B = b * Math.sin(r);
      const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3, q = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3, s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
      return toHex([4.0767416621 * l - 3.3077115913 * q + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * q - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * q + 1.707614701 * s].map((v) => unlin(clip(v))));
    }
  }
  return null;
}
