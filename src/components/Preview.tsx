/** One picture, full screen, on the same background as the view it came from. Click anywhere to go back. */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Maximize, Scan } from '../icons';
import { backend, native } from '../backend';
import { listenWheel } from '../camera';
import { land, setAloft } from '../flight';
import { clamp } from '../geometry';
import { isPdf, isVideo, pageSize, tubeOf } from '../poster';
import { getImage } from '../images';
import { frames } from '../motion';
import { INSPECTOR, RULES } from '../rules';
import { closeImage, useStore } from '../store';
import type { Item } from '../types';
import { useSize } from './bits';
import { MissingNote, own, PageBar, Sheet } from './Media';
import { SketchLines, SketchPad, SketchTools, useSketch } from './Sketch';

export function Preview() {
  const item = useStore((s) => (s.preview ? s.items[s.preview] : undefined));
  // stays a moment longer than it's open, to fly back to where it came from
  const [last, setLast] = useState<Item | undefined>();
  if (item && item !== last) setLast(item);
  const show = item ?? last;
  return show ? <Full item={show} closing={!item} gone={() => { if (useStore.getState().preview) return; setLast(undefined); useStore.setState({ flight: null }); }} /> : null;
}

const SOFT = 'cubic-bezier(.22,.75,.2,1)';

/** A picture at once, from what the views already have in memory. */
function Copy({ id, small }: { id: string; small?: boolean }) {
  const [img] = useState(() => getImage(id, small ? 'micro' : 'thumb'));
  if (!img) return <img src={backend.url(id, 'thumb')} alt="" className="size-full object-cover" />;
  return <canvas className="size-full object-cover" ref={(c) => {
    if (!c) return;
    c.width = img.width; c.height = img.height;
    try { c.getContext('2d')!.drawImage(img, 0, 0); } catch { /* let go of meanwhile */ }
  }} />;
}

/** The other images fly out and back behind the bar at the side, as they lie under it: all of the window but the bar. */
function behindRail() {
  const r = document.querySelector('[data-hud="sidebar"] [data-rail]')?.getBoundingClientRect();
  if (!r || r.right <= 0) return undefined;
  const c = Math.min(r.width, r.height) / 2, arc = (x: number, y: number) => `A${c} ${c} 0 0 1 ${x} ${y}`;
  return `path(evenodd, "M0 0H${innerWidth}V${innerHeight}H0Z M${r.left} ${r.top + c}${arc(r.right, r.top + c)}V${r.bottom - c}${arc(r.left, r.bottom - c)}Z")`;
}

function Full({ item, closing, gone }: { item: Item; closing: boolean; gone: () => void }) {
  const size = useSize();
  const details = useStore((s) => s.inspector);
  const cropping = useStore((s) => !!s.crop);
  const { openAt, calm } = useStore((s) => s.settings);
  const flight = useStore((s) => s.flight);
  const [shownFull, setShownFull] = useState('');
  const others = useRef<HTMLDivElement>(null);
  const turns = isPdf(item) && !item.missing && (item.pages ?? 1) > 1;
  const win = { w: size.w - (details ? INSPECTOR : 0), h: size.h - (turns || isVideo(item) ? 52 : 0) }; // the details panel stays in sight, and so does what turns the pages
  const box = useRef<HTMLDivElement>(null), back = useRef<HTMLDivElement>(null), fly = useRef<HTMLDivElement>(null), img = useRef<HTMLElement>(null);
  // where the zoom is, and where it's heading
  const now = useRef({ k: 1, x: 0, y: 0 }), aim = useRef({ k: 1, x: 0, y: 0 });
  const opened = useRef(0);
  const moved = useRef(false);

  // a PDF's page, which needn't be the one that shows elsewhere
  const paper = isPdf(item) && !item.missing, film = isVideo(item) && !item.missing, tube = tubeOf(item);
  const player = useStore((s) => s.info?.player);
  const [playing, setPlaying] = useState('');
  const [sheet, setSheet] = useState({ id: '', n: 1, w: 1, h: 1 });
  const sketch = useSketch(item.id);
  const page = paper && sheet.id === item.id ? sheet : { id: item.id, n: item.page ?? 1, w: item.w, h: item.h };
  const [sharp, setSharp] = useState(1);
  const sharpen = useRef(0);
  const wanted = useRef(page.n);
  if (sheet.id !== item.id) wanted.current = page.n;
  const turn = async (n: number) => {
    wanted.current = n = clamp(n, 1, item.pages ?? 1);
    if (n === page.n) return;
    try {
      const size = await pageSize(backend.url(item.id, 'file'), n);
      if (wanted.current === n) setSheet({ id: item.id, n, ...size });
    } catch { /* it stays at this page */ }
  };

  const fills = Math.min((win.w * RULES.previewFill) / page.w, (win.h * RULES.previewFill) / page.h, 2);
  const fit = Math.min(fills, openAt === 'fit' ? 2 : 1);
  // the zoom at which it fills the window, and at which it's its own size; and which of the two it's at
  const whole = fills / fit, actual = 1 / fit, least = Math.min(1, actual), most = Math.max(RULES.previewZoomMax, actual);
  const [real, setReal] = useState(false);
  const isReal = (k: number) => Math.abs(k / actual - 1) < 0.02;
  const w = page.w * fit, h = page.h * fit, left = (win.w - w) / 2, top = (win.h - h) / 2;

  const paint = () => {
    const n = now.current;
    if (!img.current) return;
    img.current.style.transform = n.k === 1 ? '' : `translate(${n.x}px, ${n.y}px) scale(${n.k})`;
    img.current.style.cursor = aim.current.k > 1 ? 'grab' : '';
    img.current.style.borderRadius = `${RULES.fullCorner / n.k ** (1 + RULES.cornerEase)}px`; // a little squarer close by, never sharp
  };
  const go = (k: number, x: number, y: number, atOnce = false) => {
    k = useStore.getState().crop || tube ? 1 : clamp(k, least, most);
    setReal(isReal(k));
    const mx = Math.max(0, (w * k - win.w * RULES.previewFill) / 2), my = Math.max(0, (h * k - win.h * RULES.previewFill) / 2);
    const to = { k, x: clamp(x, -mx, mx), y: clamp(y, -my, my) };
    if (atOnce) {
      now.current.x += to.x - aim.current.x;
      now.current.y += to.y - aim.current.y;
    }
    aim.current = to;
    if (paper) { clearTimeout(sharpen.current); sharpen.current = window.setTimeout(() => setSharp(Math.ceil(aim.current.k)), 250); }
    loop.wake();
  };
  /** Zooms so that what's under the cursor stays under it. */
  const zoom = (px: number, py: number, to: number) => {
    const v = aim.current, k = clamp(to, least, most);
    const cx = px - win.w / 2, cy = py - win.h / 2;
    go(k, cx - ((cx - v.x) / v.k) * k, cy - ((cy - v.y) / v.k) * k);
  };
  // the wheel turns the pages of a PDF that isn't zoomed in on, one for every push
  const wheel = useRef({ sum: 0, last: 0, done: 0 });
  const pan = (dx: number, dy: number) => {
    if (!paper || aim.current.k > 1.01) return go(aim.current.k, aim.current.x + dx, aim.current.y + dy);
    const v = wheel.current, t = performance.now();
    if (t - v.last > 160) v.sum = v.done = 0;
    v.last = t;
    v.sum -= Math.abs(dy) > Math.abs(dx) ? dy : dx;
    if (Math.abs(v.sum) < 50 || (v.done && t - v.done < 650)) return;
    v.done = t;
    void turn(wanted.current + Math.sign(v.sum));
    v.sum = 0;
  };
  const hand = useRef({ go, zoom, paint, pan, turn });
  hand.current = { go, zoom, paint, pan, turn };
  const [loop] = useState(() => frames((dt) => {
    const n = now.current, a = aim.current, f = 1 - Math.exp((-dt * 1000) / RULES.zoomMs);
    n.k += (a.k - n.k) * f; n.x += (a.x - n.x) * f; n.y += (a.y - n.y) * f;
    const more = Math.abs(a.k - n.k) > 0.0005 || Math.abs(a.x - n.x) + Math.abs(a.y - n.y) > 0.2;
    if (!more) now.current = { ...a };
    hand.current.paint();
    return more;
  }));

  useLayoutEffect(() => {
    now.current = { k: 1, x: 0, y: 0 };
    aim.current = { k: 1, x: 0, y: 0 };
    hand.current.paint();
    setReal(isReal(1));
    if (openAt === 'actual' && !closing && fit < 1) hand.current.go(1 / fit, 0, 0);
  }, [item.id, item.crop, page.n]);
  useEffect(() => { setSharp(1); }, [item.id, page.n]);
  useEffect(() => {
    if (!paper || closing) return;
    const f = (e: Event) => {
      const by = (e as CustomEvent<number>).detail, n = wanted.current, to = clamp(n + by, 1, item.pages ?? 1);
      if (to === n && Math.abs(by) === 1) return; // past its ends
      e.preventDefault();
      void hand.current.turn(to);
    };
    addEventListener('mb-page', f);
    return () => removeEventListener('mb-page', f);
  }, [paper, closing, item.id, item.pages]);
  useEffect(() => { if (closing && img.current instanceof HTMLVideoElement) img.current.pause(); }, [closing]);

  useEffect(() => { if (cropping) hand.current.go(1, 0, 0); }, [cropping]);

  // out of its place in the view when it opens, and back there when it closes
  useLayoutEffect(() => {
    const f = useStore.getState().flight;
    const from = calm ? null : (closing && f?.where(f.key)) || useStore.getState().previewFrom;
    const small = from ? `translate(${from.x - left}px, ${from.y - top}px) scale(${from.w / w}, ${from.h / h})` : 'none';
    const tight = from ? `${RULES.wallCorner / (from.w / w)}px` : '', round = `${RULES.fullCorner}px`;
    const ms = from ? RULES.previewMs * (closing ? 0.85 : 1) : 180;
    const all: Animation[] = [];
    const run = (el: Element | null | undefined, frames: PropertyIndexedKeyframes, easing: string, duration = ms) => {
      const a = el!.animate(frames, { duration, easing, fill: 'both' });
      all.push(a);
      return a;
    };
    const turn = (away: string, home: string) => (closing ? [away, home] : [home, away]);

    // all the other pictures move off, straight away from its middle; everything but the picture itself is gone by half-way
    f?.near.forEach((n, i) => {
      const el = others.current?.children[i];
      const to = closing ? f.where(n.key) : n.box;
      if (!el || !to || !from) return land(n.key);
      const dx = n.box.x + n.box.w / 2 - from.x - from.w / 2, dy = n.box.y + n.box.h / 2 - from.y - from.h / 2;
      const far = (Math.max(innerWidth, innerHeight) * RULES.flyFar) / (Math.hypot(dx, dy) || 1);
      run(el, { transform: turn(`translate(${dx * far}px, ${dy * far}px)`, `translate(${to.x - n.box.x}px, ${to.y - n.box.y}px)`) }, SOFT);
      run(el, { opacity: closing ? [0, 0, 1] : [1, 0, 0] }, 'linear');
    });
    run(back.current, { opacity: closing ? [1, 1, 0] : [0, 1, 1] }, 'linear');
    if (from) run(img.current, { borderRadius: closing ? [round, tight] : [tight, round] }, SOFT).onfinish = (e) => { if (!closing) (e.target as Animation).cancel(); };
    const main = run(fly.current, from ? { transform: closing ? ['none', small] : [small, 'none'] } : { opacity: closing ? [1, 0] : [0, 1] }, from ? SOFT : 'ease-out');
    if (!closing) opened.current = performance.now();
    else {
      hand.current.go(1, 0, 0);
      // the view draws its own again first, then the copies go
      const last = all.reduce((a, b) => (Number(b.effect!.getComputedTiming().endTime) > Number(a.effect!.getComputedTiming().endTime) ? b : a), main);
      last.onfinish = () => { setAloft(null); requestAnimationFrame(() => requestAnimationFrame(gone)); };
    }
    return () => all.forEach((a) => { a.onfinish = null; a.cancel(); });
  }, [closing]);

  useEffect(() => {
    const off = listenWheel(box.current!, () => ({
      get k() { return aim.current.k; },
      zoomBy: (x, y, f) => hand.current.zoom(x, y, aim.current.k * f),
      zoomTo: (x, y, k) => hand.current.zoom(x, y, k),
      panBy: (dx, dy) => hand.current.pan(dx, dy),
    }));
    const keys = (e: Event) => {
      const f = (e as CustomEvent<number>).detail;
      hand.current.zoom(innerWidth / 2, innerHeight / 2, f ? aim.current.k * f : 1);
    };
    addEventListener('mb-zoom', keys);
    return () => { off(); removeEventListener('mb-zoom', keys); loop.stop(); };
  }, [loop]);

  const down = (e: React.PointerEvent) => {
    if (e.button !== 0 || cropping) return;
    let { clientX: x, clientY: y } = e, far = 0;
    moved.current = false;
    const move = (m: PointerEvent) => {
      far += Math.hypot(m.clientX - x, m.clientY - y);
      if (far > 4) moved.current = true;
      if (moved.current && aim.current.k > 1) hand.current.go(aim.current.k, aim.current.x + m.clientX - x, aim.current.y + m.clientY - y, true);
      x = m.clientX; y = m.clientY;
    };
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  };
  const click = () => {
    // the second half of a double-click shouldn't close what the first half opened
    if (cropping || moved.current || performance.now() - opened.current < 300) return;
    closeImage();
  };

  return (
    <div ref={box} data-preview className={`fixed inset-0 z-[45] overflow-hidden ${closing ? 'pointer-events-none' : ''}`} onPointerDown={down} onMouseDown={(e) => e.preventDefault()} onClick={click}>
      <div ref={back} className="absolute inset-0 bg-bg" />
      <div ref={others} className="pointer-events-none absolute inset-0" style={{ clipPath: flight ? behindRail() : undefined }}>
        {flight?.near.map((n) => (
          <div key={n.key} className="absolute overflow-hidden will-change-transform" style={{ left: n.box.x, top: n.box.y, width: n.box.w, height: n.box.h, borderRadius: RULES.wallCorner }}><Copy id={n.id} small={Math.max(n.box.w, n.box.h) * devicePixelRatio < 250} /></div>
        ))}
      </div>
      <div ref={fly} key={`${item.id}|${item.crop ?? ''}`} className="absolute transition-[left,top,width,height] duration-300 ease-out will-change-transform" style={{ left, top, width: w, height: h, transformOrigin: '0 0' }}>
        {shownFull !== `${item.id}|${item.crop ?? ''}` && <div className="absolute inset-0 overflow-hidden" style={{ borderRadius: RULES.fullCorner }}><Copy id={item.id} /></div>}
        {film ? (
          <video
            ref={img as React.RefObject<HTMLVideoElement>}
            src={backend.url(item.id, 'file')}
            poster={backend.url(item.id, 'full')}
            controls autoPlay loop playsInline
            muted={useStore.getState().info?.mode !== 'normal'}
            onLoadedData={() => setShownFull(`${item.id}|${item.crop ?? ''}`)}
            onPointerDown={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className="relative size-full max-w-none bg-black"
          />
        ) : paper ? (
          <div ref={img as React.RefObject<HTMLDivElement>} className="relative size-full overflow-hidden bg-white">
            <img src={backend.url(item.id, 'full')} alt={item.name} draggable={false} onLoad={() => setShownFull(`${item.id}|${item.crop ?? ''}`)} className={`size-full max-w-none ${page.n === item.page ? '' : 'invisible'}`} />
            <Sheet key={item.id} id={item.id} n={page.n} w={w} h={h} zoom={sharp} />
          </div>
        ) : <img
          ref={img as React.RefObject<HTMLImageElement>}
          src={backend.url(item.id, 'full')}
          alt={item.name}
          draggable={false}
          decoding="async"
          onLoad={(e) => { const now = `${item.id}|${item.crop ?? ''}`; void e.currentTarget.decode().catch(() => {}).then(() => setShownFull(now)); }}
          className="relative size-full max-w-none"
        />}
        {tube && !closing && (native ? !!player : true) && (
          <iframe data-tube={tube} title={item.name} src={native ? `http://127.0.0.1:${player}/youtube/${tube}` : `https://www.youtube-nocookie.com/embed/${tube}?autoplay=1&rel=0`}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" onLoad={() => setPlaying(tube)}
            onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}
            className={`absolute inset-0 size-full bg-black transition-opacity duration-300 ${playing === tube ? 'opacity-100' : 'opacity-0'}`} style={{ borderRadius: RULES.fullCorner }} />
        )}
        {cropping && !closing && <CropFrame w={w} h={h} />}
        {!closing && <SketchLines lines={sketch.lines} />}
      </div>
      {sketch.drawing && !closing && <SketchPad sketch={sketch} under={fly} />}
      {!closing && !cropping && !tube && (
      <div className="absolute bottom-4 z-[2] flex items-center gap-2" style={{ right: (details ? INSPECTOR : 0) + 16 }}>
        {!film && <SketchTools sketch={sketch} />}
        {Math.abs(whole / actual - 1) > 0.02 && (
        <button data-fit {...own} aria-label={real ? 'Fit to screen' : 'Actual size'} onClick={(e) => { e.stopPropagation(); go(real ? whole : actual, 0, 0); }}
          className="group glass flex h-9 cursor-default items-center whitespace-nowrap rounded-full px-[10.5px] text-body font-medium">
          {real ? <Maximize size={15} strokeWidth={1.9} /> : <Scan size={15} strokeWidth={1.9} />}
          {/* the words only under the mouse */}
          <span className="max-w-0 overflow-hidden opacity-0 transition-[max-width,opacity,margin] duration-200 ease-out group-hover:ml-2 group-hover:max-w-[120px] group-hover:opacity-100">{real ? 'Fit to screen' : 'Actual size'}</span>
        </button>
        )}
      </div>
      )}
      {item.missing && !closing && <div className={`absolute z-[2] -translate-x-1/2 ${win.w < 980 ? 'bottom-16' : 'bottom-4'}`} style={{ left: win.w / 2 }}><MissingNote item={item} /></div>}
      {turns && !closing && <PageBar item={item} n={page.n} go={(n) => void turn(n)} x={win.w / 2} />}
    </div>
  );
}

/** The frame that chooses what's kept. Drag an edge, a corner, or the whole frame. */
function CropFrame({ w, h }: { w: number; h: number }) {
  const crop = useStore((s) => s.crop)!;
  const grab = (e: React.PointerEvent, mx: number, my: number) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const x0 = e.clientX, y0 = e.clientY, a = crop;
    const move = (m: PointerEvent) => {
      const dx = (m.clientX - x0) / w, dy = (m.clientY - y0) / h;
      let l = a.x, t = a.y, r = a.x + a.w, b = a.y + a.h;
      if (!mx && !my) {
        l = clamp(l + dx, 0, 1 - a.w); r = l + a.w;
        t = clamp(t + dy, 0, 1 - a.h); b = t + a.h;
      }
      const least = { x: Math.min(a.w, 24 / w), y: Math.min(a.h, 24 / h) };
      if (mx < 0) l = clamp(l + dx, 0, r - least.x);
      if (mx > 0) r = clamp(r + dx, l + least.x, 1);
      if (my < 0) t = clamp(t + dy, 0, b - least.y);
      if (my > 0) b = clamp(b + dy, t + least.y, 1);
      if (useStore.getState().crop) useStore.setState({ crop: { x: l, y: t, w: r - l, h: b - t } });
    };
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  };
  const ways: [number, number, string][] = [[0, -1, 'ns-resize'], [0, 1, 'ns-resize'], [-1, 0, 'ew-resize'], [1, 0, 'ew-resize'], [-1, -1, 'nwse-resize'], [1, 1, 'nwse-resize'], [1, -1, 'nesw-resize'], [-1, 1, 'nesw-resize']];
  const along = (m: number) => (m < 0 ? { a: -11, b: undefined, n: 22 } : m > 0 ? { a: undefined, b: -11, n: 22 } : { a: 11, b: 11, n: undefined });
  return (
    <div data-crop className="absolute cursor-move" style={{ left: crop.x * w, top: crop.y * h, width: crop.w * w, height: crop.h * h, boxShadow: '0 0 0 1px rgb(255 255 255 / .9), 0 0 0 9999px rgb(0 0 0 / .6)' }} onPointerDown={(e) => grab(e, 0, 0)}>
      {[1, 2].map((n) => <i key={n} className="pointer-events-none absolute inset-y-0 w-px bg-white/25" style={{ left: `${(n * 100) / 3}%` }} />)}
      {[1, 2].map((n) => <i key={n} className="pointer-events-none absolute inset-x-0 h-px bg-white/25" style={{ top: `${(n * 100) / 3}%` }} />)}
      {ways.map(([mx, my, cursor]) => {
        const x = along(mx), y = along(my);
        return (
          <div key={`${mx}|${my}`} className="absolute" style={{ left: x.a, right: x.b, width: x.n, top: y.a, bottom: y.b, height: y.n, cursor }} onPointerDown={(e) => grab(e, mx, my)}>
            {mx !== 0 && my !== 0 && <i className="pointer-events-none absolute size-4 border-white" style={{ [mx < 0 ? 'left' : 'right']: 8, [my < 0 ? 'top' : 'bottom']: 8, [mx < 0 ? 'borderLeftWidth' : 'borderRightWidth']: 3, [my < 0 ? 'borderTopWidth' : 'borderBottomWidth']: 3 }} />}
          </div>
        );
      })}
    </div>
  );
}
