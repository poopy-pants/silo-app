/** A stack that's open: its pictures side by side over the whole window. Click one to see it large. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BringFront, TakeOut, Unstack, X } from '../icons';
import { backend } from '../backend';
import { feel } from '../motion';
import { clock, isGif, isPdf, isVideo } from '../poster';
import { useStore } from '../store';
import { openPicture } from './Canvas';
import { stackPics } from './cards';
import { BAR_START } from '../components/PlaceSwitch';
import { offStack, patch, topOfStack, unstack, useStudio } from './state';

const GAP = 12, TOP = 76, SIDE = 32;
const round = 'grid size-8 place-items-center rounded-full text-(--s-soft) hover:bg-(--s-shade)/[0.08] hover:text-(--s-ink)';

/** Rows of pictures that fill the width, each as tall as the others in its row. A row that's not full isn't stretched, and lies in the middle. */
function rows(shapes: number[], wide: number, want: number) {
  const out: { x: number; y: number; w: number; h: number }[] = [];
  let y = 0;
  for (let i = 0; i < shapes.length; ) {
    let n = 0, sum = 0;
    while (i + n < shapes.length && (n === 0 || sum * want + GAP * (n - 1) < wide)) sum += 1 / shapes[i + n++];
    const full = sum * want + GAP * (n - 1) >= wide * 0.92, h = full ? (wide - GAP * (n - 1)) / sum : want;
    let x = full ? 0 : Math.max(0, (wide - sum * h - GAP * (n - 1)) / 2);
    for (let j = i; j < i + n; j++) { const w = h / shapes[j]; out.push({ x, y, w, h }); x += w + GAP; }
    y += h + GAP; i += n;
  }
  return { at: out, tall: Math.max(0, y - GAP) };
}

export function StackView() {
  const id = useStudio((s) => s.stack), els = useStudio((s) => s.doc.els), items = useStore((s) => s.items), e = id ? els[id] : undefined;
  const box = useRef<HTMLDivElement>(null), [size, setSize] = useState({ w: 0, h: 0 }), [leaving, setLeaving] = useState(false);
  const [name, setName] = useState('');
  const pics = useMemo(() => (e?.kind === 'stack' ? stackPics(e, els, items) : []), [e, els, items]);
  const open = !!e && e.kind === 'stack';
  useLayoutEffect(() => {
    const el = box.current;
    setLeaving(false);
    if (!el) return;
    const see = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    see();
    const ro = new ResizeObserver(see);
    ro.observe(el);
    return () => ro.disconnect();
  }, [id, open]);
  useEffect(() => setName(e?.text ?? ''), [id, e?.text]);
  // as big as they can be with all of them in the window; when that would make them too small, it scrolls
  const l = useMemo(() => {
    const shapes = pics.map(({ item }) => Math.max(0.25, Math.min(4, (item.h || 1) / (item.w || 1)))), wide = Math.max(200, size.w - SIDE * 2), room = size.h - TOP - SIDE;
    for (let want = Math.min(460, room); want > 170; want -= 10) { const r = rows(shapes, wide, want); if (r.tall <= room) return r; }
    return rows(shapes, wide, 200);
  }, [pics, size]);
  const ready = size.w > 0;

  /** The pictures fly out of the stack, and back into it. */
  const fly = (back: boolean) => {
    const from = id ? document.querySelector(`[data-el="${id}"]`)?.getBoundingClientRect() : null;
    if (!from || feel.calm) return 0;
    const cx = from.x + from.width / 2, cy = from.y + from.height / 2;
    box.current?.querySelectorAll<HTMLElement>('[data-stack-tile]').forEach((t, i) => {
      const r = t.getBoundingClientRect(), s = Math.min(from.width / r.width, from.height / r.height) * 0.88, tilt = [-1, 4, -5, 7, -8][i % 5];
      const there = { transform: `translate(${cx - r.x - r.width / 2}px, ${cy - r.y - r.height / 2}px) scale(${s}) rotate(${tilt}deg)`, opacity: i < 5 ? 1 : 0 }, here = { transform: 'none', opacity: 1 };
      t.animate(back ? [here, there] : [there, here], { duration: back ? 240 : 420, delay: back ? 0 : Math.min(i * 14, 170), easing: back ? 'cubic-bezier(0.5, 0, 0.8, 0.4)' : 'cubic-bezier(0.22, 0.8, 0.2, 1)', fill: back ? 'both' : 'backwards' });
    });
    return back ? 230 : 0;
  };
  useLayoutEffect(() => { if (open && ready) fly(false); }, [id, open, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  const close = () => {
    if (leaving) return;
    setLeaving(true);
    setTimeout(() => useStudio.setState((s) => (s.stack === id ? { stack: null } : {})), fly(true));
  };
  useEffect(() => {
    if (!open) return;
    const key = (ev: KeyboardEvent) => {
      if (useStudio.getState().viewing || useStore.getState().preview || (ev.target as HTMLElement | null)?.closest?.('input, textarea')) return;
      if (ev.key === 'Escape' || ev.key === ' ') { ev.preventDefault(); ev.stopImmediatePropagation(); close(); }
    };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  });
  if (!open || !e) return null;
  const rename = () => { if (name.trim() !== (e.text ?? '')) patch([e.id], { text: name.trim() || undefined }); };
  return (
    <div data-stack-view role="dialog" aria-label={e.text || 'Stack'} className={`fixed inset-0 z-[43] bg-(--s-paper) text-(--s-ink) ${leaving ? 'pointer-events-none opacity-0 transition-opacity duration-200' : 'fade'}`}>
      <div ref={box} data-scroll className="scroll absolute inset-0 overflow-y-auto" onClick={(ev) => { if (!(ev.target as HTMLElement).closest('[data-stack-tile]')) close(); }}>
        {/* in the middle of the window while there's room round them */}
        <div className="relative" style={{ margin: `${Math.max(TOP, (size.h - l.tall) / 2)}px ${SIDE}px ${SIDE}px`, height: l.tall }}>
          {ready ? pics.map(({ el, item }, i) => {
            const r = l.at[i], b = 'grid size-7 place-items-center rounded-full bg-black/60 text-white hover:bg-black/80';
            return (
              <div key={el.id} data-stack-tile={el.id} className="group absolute" style={{ left: r.x, top: r.y, width: r.w, height: r.h, zIndex: pics.length - i, transition: 'left 240ms ease, top 240ms ease, width 240ms ease, height 240ms ease' }}>
                <button aria-label={el.caption || item.name} onClick={() => openPicture(item.id)} className="block h-full w-full overflow-hidden rounded-(--s-corner) bg-(--s-hole) shadow-(--s-drop) outline-none!">
                  <img draggable={false} src={backend.url(item.id, isGif(item) ? 'full' : 'thumb')} alt={item.name} className="h-full w-full object-cover" />
                </button>
                {isVideo(item) || item.embed ? <span className="pointer-events-none absolute left-1/2 top-1/2 grid size-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-black/50 text-white"><svg viewBox="0 0 24 24" width="45%" height="45%" aria-hidden><path d="M8 5.5v13l11-6.5z" fill="currentColor" /></svg></span> : null}
                {item.duration || isPdf(item) ? <span className="pointer-events-none absolute bottom-2 right-2 rounded-full bg-black/55 px-1.5 py-0.5 text-label tabular-nums text-white">{item.duration ? clock(item.duration) : 'PDF'}</span> : null}
                {el.caption ? <span className="pointer-events-none absolute bottom-2 left-2 max-w-[calc(100%-16px)] truncate rounded-full bg-black/55 px-2 py-0.5 text-small text-white">{el.caption}</span> : null}
                <div className="absolute right-2 top-2 flex gap-1 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
                  {i ? <button title="Put it on top of the stack" aria-label="Put on top" className={b} onClick={() => topOfStack(el.id)}><BringFront size={14} /></button> : null}
                  <button title="Take it out of the stack, back onto the canvas" aria-label="Take out" className={b} onClick={() => offStack(el.id)}><TakeOut size={14} /></button>
                </div>
              </div>
            );
          }) : null}
        </div>
      </div>
      {/* clear of the window's own buttons, and level with them */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex h-12 items-center gap-3 bg-(--s-paper)/90 pr-4" style={{ paddingLeft: Math.max(32, BAR_START) }}>
        <input value={name} onChange={(ev) => setName(ev.target.value)} onBlur={rename} onKeyDown={(ev) => { ev.stopPropagation(); if (ev.key === 'Enter' || ev.key === 'Escape') ev.currentTarget.blur(); }} placeholder="Name this stack" aria-label="Name" size={Math.max(16, name.length + 1)}
          className="pointer-events-auto max-w-[50vw] rounded-item bg-transparent py-1 text-head font-medium outline-none placeholder:text-(--s-muted) focus:bg-(--s-shade)/[0.06] focus:px-2" />
        <span className="text-body text-(--s-muted)">{pics.length} {pics.length === 1 ? 'picture' : 'pictures'}</span>
        <span className="flex-1" />
        <button title="Put them all side by side on the canvas again" onClick={() => unstack([e.id])} className="pointer-events-auto flex h-8 items-center gap-1.5 rounded-full px-3 text-body text-(--s-soft) hover:bg-(--s-shade)/[0.08] hover:text-(--s-ink)"><Unstack size={16} />Unstack</button>
        <button title="Close (Esc)" aria-label="Close" onClick={close} className={`pointer-events-auto ${round}`}><X size={16} /></button>
      </div>
    </div>
  );
}
