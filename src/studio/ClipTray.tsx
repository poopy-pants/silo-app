/** What the web clipper sent, in the same little window it was gathered in: drag each thing where you want it, or click to put it in the middle. */
import { Check, Link2, Loader, Scissors, X } from '../icons';
import { holdOver } from './Canvas';
import { clearClips, closeClips, putAll, putDown, takeOut, useClips, type Clip } from './clips';
import { useStudio } from './state';
import { useLinger } from '../components/bits';

const host = (u?: string) => { try { return new URL(u ?? '').hostname.replace(/^www\./, ''); } catch { return ''; } };
const tall = (t: Clip) => ({ colour: 92, link: 56, font: 142, text: 26 + Math.min(8, (t.text?.length ?? 0) / 22) * 18, image: 8 + Math.min(240, 140 * ((t.h || 1) / (t.w || 1))) })[t.kind];

/** What it looks like in the window, and under the pointer while it's dragged. */
function Face({ t }: { t: Clip }) {
  if (t.kind === 'colour') return <><div className="h-14" style={{ background: t.hex }} /><p className="px-2.5 py-1.5 text-small font-semibold text-(--s-ink)">{t.hex!.toUpperCase()}</p></>;
  if (t.kind === 'text') return <p className="px-3 py-2.5 text-small leading-relaxed text-(--s-body)"><span className="line-clamp-[8] whitespace-pre-line break-words">{t.text}</span></p>;
  if (t.kind === 'link') return (
    <div className="flex items-center gap-2 px-2.5 py-2">
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-(--s-shade)/[0.07] text-(--s-soft)"><Link2 size={14} /></span>
      <span className="min-w-0"><b className="block truncate text-small font-semibold text-(--s-ink)">{t.title || host(t.page)}</b><span className="block truncate text-label text-(--s-muted)">{host(t.page)}</span></span>
    </div>
  );
  if (!t.src) return <div className="grid h-24 place-items-center px-3 text-center text-label text-(--s-muted)">{t.lost ? 'This picture can’t be fetched' : <Loader size={16} className="animate-spin" />}</div>;
  return (
    <>
      <img src={t.src} alt={t.name || 'Clipped picture'} draggable={false} className="block max-h-60 w-full object-contain" />
      {t.kind === 'font' && <p className="px-2.5 py-1.5 text-label text-(--s-muted)"><b className="block truncate text-small font-semibold text-(--s-ink)">{t.name}</b><span className="block truncate">{t.says}</span></p>}
    </>
  );
}

/** The middle of the part of the canvas that isn't under the window. */
const middle = () => { const b = document.querySelector('[data-studio-stage]')!.getBoundingClientRect(), c = useStudio.getState().cam; return { x: ((b.width - 340) / 2 - c.x) / c.k, y: (b.height / 2 - c.y) / c.k }; };

/** Press and drag it out onto the canvas, or just click. */
function pickUp(e: React.PointerEvent<HTMLElement>, t: Clip) {
  if (e.button !== 0) return;
  e.preventDefault();
  const card = e.currentTarget, aside = card.closest('aside')!, sx = e.clientX, sy = e.clientY, b = card.getBoundingClientRect();
  let ghost: HTMLElement | null = null;
  const move = (m: PointerEvent) => {
    if (!ghost) {
      if (Math.hypot(m.clientX - sx, m.clientY - sy) < 5) return;
      ghost = card.cloneNode(true) as HTMLElement;
      Object.assign(ghost.style, { position: 'fixed', left: '0', top: '0', width: `${b.width}px`, pointerEvents: 'none', zIndex: '99', opacity: '0.95' });
      document.querySelector('[data-studio]')!.appendChild(ghost);
    }
    holdOver(m.clientX, m.clientY);
    ghost.style.transform = `translate(${m.clientX - (sx - b.left)}px, ${m.clientY - (sy - b.top)}px) rotate(-2deg)`;
  };
  const end = () => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', end); removeEventListener('keydown', esc, true);
    ghost?.remove();
    holdOver(null);
  };
  const esc = (k: KeyboardEvent) => { if (k.key === 'Escape') { k.stopImmediatePropagation(); k.preventDefault(); end(); } };
  const up = (u: PointerEvent) => {
    const dragged = !!ghost;
    end();
    if (!dragged) return void putDown(t.id, middle());
    const stage = document.querySelector('[data-studio-stage]')!.getBoundingClientRect(), a = aside.getBoundingClientRect(), c = useStudio.getState().cam;
    const over = (r: DOMRect) => u.clientX >= r.left && u.clientX <= r.right && u.clientY >= r.top && u.clientY <= r.bottom;
    if (over(a) || !over(stage)) return; // let go back in the window, or off the canvas: nothing
    void putDown(t.id, { x: (u.clientX - stage.left - c.x) / c.k, y: (u.clientY - stage.top - c.y) / c.k, drop: true });
  };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', end); addEventListener('keydown', esc, true);
}

export function Clips() {
  const open = useStudio((s) => s.clips), { things, busy } = useClips();
  const [there, leaving] = useLinger(open && things.length > 0);
  if (!there) return null;
  const cols: Clip[][] = [[], []], hs = [0, 0], left = things.filter((t) => !t.used).length;
  for (const t of things) { const c = hs[0] <= hs[1] ? 0 : 1; cols[c].push(t); hs[c] += tall(t) + 8; }
  const main = 'h-8 rounded-full bg-(--s-on) px-4 text-body font-medium text-(--s-on-ink) hover:brightness-105 disabled:opacity-50';
  return (
    <aside data-clips aria-label="From the web" className={`${leaving ? 'slide-out' : 'slide'} absolute right-3 top-[60px] z-[32] flex max-h-[min(620px,calc(100%-72px))] w-[320px] flex-col overflow-hidden rounded-panel bg-(--s-panel) shadow-(--s-window)`} onPointerDown={(e) => e.stopPropagation()}>
      <div className="flex items-center gap-2 pl-4 pr-3 pt-3">
        <h2 className="flex-1 text-head font-semibold tracking-[-0.01em] text-(--s-ink)">From the web</h2>
        <button title={left ? 'Close (what you haven’t used is kept)' : 'Close'} aria-label="Close" onClick={closeClips} className="grid size-7 place-items-center rounded-full text-(--s-soft) hover:bg-(--s-shade)/[0.08]"><X size={16} /></button>
      </div>
      <p className="px-4 pb-3 text-small text-(--s-muted)">Drag things onto the canvas, or click to add.</p>
      <div data-scroll className="flex min-h-0 flex-1 gap-2 overflow-y-auto px-3 pb-3 pt-0.5">
        {cols.map((c, n) => (
          <div key={n} className="flex min-w-0 flex-1 flex-col gap-2">
            {c.map((t) => (
              <div key={t.id} className="group relative">
                <div
                  role="button" tabIndex={0} data-clip={t.kind} aria-label={`Add ${t.hex ?? (t.kind === 'text' ? t.text!.slice(0, 60) : t.name || t.title || t.kind)}`} title={t.page ? `From ${host(t.page)}` : undefined}
                  onPointerDown={(e) => pickUp(e, t)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); void putDown(t.id, middle()); } }}
                  className={`cursor-grab overflow-hidden rounded-item bg-(--s-card) shadow-(--s-edge) transition-opacity ${t.used ? 'opacity-45 hover:opacity-80' : ''} ${busy[t.id] ? 'animate-pulse' : ''}`}
                ><Face t={t} /></div>
                {t.used && <span title="On the canvas" className="pointer-events-none absolute right-[7px] top-[7px] grid size-5 place-items-center rounded-full bg-(--s-on) text-(--s-on-ink) group-hover:opacity-0"><Check size={12} /></span>}
                <button aria-label="Remove" title="Remove" onClick={() => takeOut([t.id])} className="absolute right-1.5 top-1.5 grid size-[22px] place-items-center rounded-full bg-black/65 text-white opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100"><X size={12} /></button>
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between gap-2 px-3 pb-3 pt-2">
        <button onClick={clearClips} className="h-8 rounded-full px-3 text-body font-medium text-(--s-soft) hover:bg-(--s-shade)/[0.08]">Clear</button>
        {left > 0
          ? <button onClick={() => void putAll()} disabled={Object.keys(busy).length > 0} className={main}>{left === things.length ? 'Add everything' : left === 1 ? 'Add the last one' : `Add the other ${left}`}</button>
          : <button onClick={closeClips} className={main}>Done</button>}
      </div>
    </aside>
  );
}

/** In the top bar while something's waiting. */
export function ClipsButton() {
  const n = useClips((s) => s.things.filter((t) => !t.used).length), any = useClips((s) => s.things.length > 0), open = useStudio((s) => s.clips);
  if (!any) return null;
  return (
    <button data-clips-button title={`From the web clipper: ${n} to use`} onClick={() => (open ? closeClips() : useStudio.setState({ clips: true, drawer: false }))} className={`flex h-7 items-center gap-1 rounded-full px-1.5 text-small font-medium hover:bg-(--s-shade)/[0.08] ${open ? 'bg-(--s-shade)/[0.09] text-(--s-ink)' : 'text-(--s-soft)'}`}>
      <Scissors size={16} />{n > 0 && n}
    </button>
  );
}
