/** Small pictures for the tutorial: what each half of Silo is like, and the two ways to look at the library. */
import type { ReactNode } from 'react';

export type Art = 'canvas' | 'library' | 'grid' | 'infinity';
const W = 200, H = 118;
const RED = '#e4572e', SAND = '#f0b866', TEAL = '#5b9ea6', NAVY = '#1f3b4d', CREAM = '#f3ebdf', GREEN = '#7ea172', PLUM = '#7a5c86', ICE = '#c9dfe0';

/** A tiny made-up picture, one of a few. */
function Pic({ x, y, w, h, n }: { x: number; y: number; w: number; h: number; n: number }) {
  const id = `ta-${n}-${x}-${y}-${w}`.replace(/\./g, '_'), k = n % 8, m = Math.min(w, h);
  const [ground, on]: [string, ReactNode] = [
    [SAND, <><circle cx={w * 0.66} cy={h * 0.38} r={m * 0.19} fill={RED} /><path d={`M0 ${h * 0.66}Q${w * 0.3} ${h * 0.48} ${w * 0.55} ${h * 0.68}T${w} ${h * 0.6}V${h}H0Z`} fill={TEAL} /></>],
    [NAVY, <><circle cx={w / 2} cy={h / 2} r={m * 0.3} fill={CREAM} /><circle cx={w / 2} cy={h / 2} r={m * 0.12} fill={RED} /></>],
    [TEAL, <><path d={`M0 0H${w / 2}V${h}H0Z`} fill={ICE} /><circle cx={w / 2} cy={h / 2} r={m * 0.24} fill={NAVY} /></>],
    [CREAM, <path d={`M${w * 0.25} ${h}V${h * 0.55}A${w * 0.25} ${w * 0.25} 0 0 1 ${w * 0.75} ${h * 0.55}V${h}Z`} fill={RED} />],
    [RED, <path d={`M0 ${h}L${w} 0V${h}Z`} fill={SAND} />],
    [GREEN, <><ellipse cx={w * 0.38} cy={h * 0.55} rx={m * 0.13} ry={m * 0.32} fill={CREAM} /><ellipse cx={w * 0.64} cy={h * 0.45} rx={m * 0.13} ry={m * 0.32} fill={NAVY} /></>],
    [PLUM, <path d={`M${w * 0.5} ${h * 0.2}L${w * 0.82} ${h * 0.8}H${w * 0.18}Z`} fill={SAND} />],
    [ICE, <><path d={`M0 ${h * 0.7}H${w}V${h}H0Z`} fill={NAVY} /><circle cx={w * 0.3} cy={h * 0.4} r={m * 0.16} fill={SAND} /></>],
  ][k] as [string, ReactNode];
  return (
    <g transform={`translate(${x} ${y})`}>
      <clipPath id={id}><rect width={w} height={h} rx="3" /></clipPath>
      <g clipPath={`url(#${id})`}><rect width={w} height={h} fill={ground} />{on}</g>
    </g>
  );
}
const lines = (x: number, y: number, ws: number[], fill = '#1d1d1f', o = 0.55) => ws.map((w, i) => <rect key={i} x={x} y={y + i * 6} width={w} height="2.4" rx="1.2" fill={fill} opacity={i ? o * 0.6 : o} />);

function Canvas() {
  return (
    <>
      <Pic x={72} y={14} w={56} h={44} n={0} />
      <rect x="16" y="22" width="44" height="34" rx="4" fill="#e3cd80" />{lines(22, 30, [24, 32, 18])}
      <rect x="140" y="18" width="46" height="46" rx="4" fill={CREAM} />
      {[0, 1, 2].map((i) => <g key={i}><rect x="146" y={26 + i * 11} width="6" height="6" rx="1.8" fill={i ? 'none' : RED} stroke={i ? '#1d1d1f' : RED} strokeOpacity={i ? 0.45 : 1} strokeWidth="1.1" />{lines(156, 28 + i * 11, [[18, 24, 14][i]])}</g>)}
      <path d="M38 62C40 78 52 86 72 86" fill="none" stroke="var(--s-ink)" strokeWidth="1.6" strokeLinecap="round" opacity=".75" /><path d="M67 81.500L73 86L67 90.500" fill="none" stroke="var(--s-ink)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" opacity=".75" />
      {[RED, SAND, TEAL].map((c, i) => <g key={c}><rect x={80 + i * 21} y="72" width="17" height="28" rx="3" fill={CREAM} /><path d={`M${80 + i * 21} 90V75a3 3 0 0 1 3-3h11a3 3 0 0 1 3 3V90Z`} fill={c} /></g>)}
      <Pic x={150} y={74} w={36} h={30} n={2} />
      <rect x="18" y="98" width="38" height="4" rx="2" fill="var(--s-ink)" opacity=".7" />
    </>
  );
}
function Library() {
  // lined up under each other in columns, whatever their shape
  const cols = [[30, 24, 36], [22, 38, 30], [40, 20, 30], [26, 34, 30]];
  let n = 0;
  return <>{cols.map((c, x) => { let y = 0; return c.map((h) => { const at = y; y += h + 4; return <Pic key={n} x={14 + x * 44} y={10 + at} w={40} h={h} n={n++ * 3 + x} />; }); })}</>;
}
function Grid() {
  return <>{Array.from({ length: 15 }, (_, i) => <Pic key={i} x={15 + (i % 5) * 35} y={8 + Math.floor(i / 5) * 35} w={31} h={31} n={[0, 3, 1, 4, 2, 5, 7, 6, 3, 0, 1, 2, 4, 5, 7][i]} />)}</>;
}
/** Off every edge, and slowly on its way: the same pattern again after 176 across and 128 down. */
const WALL = [[46, 30, 40], [28, 52, 36], [54, 24, 38], [34, 42, 40]].map((hs, x) => ({ hs, x: x * 44, off: [-20, 6, -34, -8][x] }));
function Infinity() {
  return (
    <g className="tour-drift">
      {[-1, 0, 1, 2].flatMap((cx) => [-1, 0, 1].map((cy) => WALL.map((c, k) => { let y = cy * 128 + c.off; return c.hs.map((h, t) => { const at = y; y += h + 4; return <Pic key={`${cx}${cy}${k}${t}`} x={cx * 176 + c.x} y={at} w={40} h={h} n={[0, 5, 3, 2, 6, 1, 4, 7, 0, 1, 3, 5][k * 3 + t]} />; }); })))}
    </g>
  );
}

export function TourArt({ of }: { of: Art }) {
  const Draw = { canvas: Canvas, library: Library, grid: Grid, infinity: Infinity }[of];
  return (
    <svg data-art={of} viewBox={`0 0 ${W} ${H}`} aria-hidden className="block w-full overflow-hidden rounded-item bg-(--s-paper)">
      {/* quieter than real pictures, so the words lead */}
      <g style={{ filter: 'saturate(.42)', opacity: 0.82 }}><Draw /></g>
    </svg>
  );
}
