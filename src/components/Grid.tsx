/** Grid view: only the pictures near the window are in the page, so thousands stay quick. */
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { FileText, Film as FilmIcon, Heart } from '../icons';
import { useShallow } from 'zustand/react/shallow';
import { backend } from '../backend';
import { stage, wheelZoom, zooms } from '../camera';
import { Carry } from '../carry';
import { aloft, around, type Near } from '../flight';
import { clamp, gridRects } from '../geometry';
import { chase, frames, resting, sway, upright, type Moving, type Sway } from '../motion';
import { hasPoster, isGif, isPdf, isVideo, lively } from '../poster';
import { ringAt } from '../paint';
import { INSPECTOR, RULES } from '../rules';
import { dropOn, openImage, reorder, select, shownItems, toggle, useStore } from '../store';
import type { Settings } from '../settings';
import type { Item, Rect } from '../types';
import { Ghost, useSize, type Carried } from './bits';
import { Badge, Film, Paging } from './Media';
import { openItemMenu, openTrashMenu } from './menus';

/** Room for the menus at the top and the bottom. */
const TOP = 64, BOTTOM = 76;
/** How far down each place was scrolled. */
const scrolls = new Map<string, number>();

const clear = new Set(['png', 'webp', 'gif', 'svg']); // what can be see-through
const Tile = memo(function Tile({ item, r, picked, held, square, round, set }: { item: Item; r: Rect; picked: boolean; held: boolean; square: boolean; round: number; set: Settings }) {
  const [over, setOver] = useState(false);
  const gif = isGif(item), moves = !item.missing && (gif || isVideo(item)), plays = moves && !held && (set.gifs === 'always' || (set.gifs === 'hover' && over));
  const ring = ringAt(r.h / 130), gap = Math.max(1.5, ring * 0.67);
  const fit = `size-full transition-transform duration-200 ease-out group-hover:scale-[1.024] ${square ? 'object-cover' : 'object-fill'}`;
  const words = r.w >= 84 && r.h >= 56 ? [set.names && item.name, set.sizes && `${item.w} × ${item.h}`].filter(Boolean) : [];
  return (
    <div data-id={item.id} data-held={held || undefined} onPointerEnter={lively(item) ? () => setOver(true) : undefined} onPointerLeave={lively(item) ? () => setOver(false) : undefined} className="group absolute" style={{ borderRadius: round, left: r.x, top: r.y, width: r.w, height: r.h, opacity: held ? 0.35 : undefined, background: set.backdrop || !clear.has(item.ext) ? item.colors[0] ?? '#333' : undefined, boxShadow: picked ? `0 0 0 ${gap}px var(--bg), 0 0 0 ${gap + ring}px var(--ring)` : undefined }}>
      {hasPoster(item) && !item.pages ? <div className="grid size-full place-items-center bg-[var(--field)] text-muted">{isPdf(item) ? <FileText size={22} /> : <FilmIcon size={22} />}</div>
        : plays && !gif ? <Film item={item} className={fit} style={{ borderRadius: round }} />
        : <img src={backend.url(item.id, plays || (r.w > 520 && !gif) ? 'full' : 'thumb')} alt={item.name} draggable={false} decoding="async" style={{ borderRadius: round }} className={fit} />}
      {r.w >= (item.missing ? 28 : 56) && <Badge item={item} />}
      {isPdf(item) && !item.missing && over && !held && <Paging item={item} wide={r.w >= 76} />}
      {words.length > 0 && (
        <div data-caption className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-2 pb-1.5 pt-6 text-label leading-[14px] text-white transition-transform duration-200 ease-out group-hover:scale-[1.024]" style={{ borderRadius: `0 0 ${round}px ${round}px`, paddingRight: item.favorite && set.likes ? 24 : undefined }}>
          {words.map((w, n) => <div key={n} className={`truncate ${n || !set.names ? 'opacity-75' : 'font-medium'}`}>{w}</div>)}
        </div>
      )}
      {item.favorite && set.likes && <Heart size={13} fill="#fff" color="#fff" className="absolute bottom-1.5 right-1.5 drop-shadow" />}
    </div>
  );
});

export function Grid() {
  const shown = useStore(shownItems);
  // while some are being moved: the order as it would be if they were let go now
  const [trial, setTrial] = useState<string[] | null>(null);
  const [held, setHeld] = useState<Set<string> | null>(null);
  const items = useMemo(() => {
    if (!trial) return shown;
    const at = new Map(trial.map((id, n) => [id, n]));
    return [...shown].sort((a, b) => (at.get(a.id) ?? trial.length) - (at.get(b.id) ?? trial.length));
  }, [shown, trial]);
  const s = useStore(useShallow((s) => ({ inspector: s.inspector && !s.settings.infoOnlyOpen, size: s.gridSize, set: s.settings, place: `${s.info?.libraryPath}|${s.view}`, layout: s.gridLayout, selection: s.selection, view: s.view, zen: s.zen })));
  const win = useSize();
  const ref = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(0);
  const anchor = useRef<string | null>(null);
  const [ghost, setGhost] = useState<Carried | null>(null);

  const left = 14; // as at the right; the bar at the side lies over them
  const head = s.zen ? left : TOP, foot = s.zen ? Math.max(0, left - s.set.gap) : BOTTOM; // (there's a gap under the last ones already)
  // with the menus hidden, all of the window is for the pictures
  const width = Math.max(160, win.w - left - 14 - (s.inspector ? INSPECTOR + 4 : 0));
  const { rects, height } = useMemo(() => gridRects(items, width, s.size, s.layout), [items, width, s.size, s.layout, s.set.gap]);
  const picked = useMemo(() => new Set(s.selection), [s.selection]);

  useLayoutEffect(() => {
    ref.current!.scrollTop = (s.set.keepScroll && scrolls.get(s.place)) || 0;
    setTop(ref.current!.scrollTop);
  }, [s.place]);

  // Cmd/Ctrl with the wheel, or a pinch: bigger and smaller, around the picture under the cursor
  const anchorAt = useRef<{ id: string; part: number; y: number } | null>(null);
  useEffect(() => {
    const el = ref.current!;
    let from = 0;
    const to = (size: number, x: number, y: number) => {
      size = clamp(size, RULES.gridMin, RULES.gridMax);
      if (size === useStore.getState().gridSize) return;
      const tile = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-id]');
      const r = tile?.getBoundingClientRect();
      if (tile && r) anchorAt.current = { id: tile.dataset.id!, part: (y - r.top) / r.height, y };
      useStore.setState({ gridSize: size });
    };
    const wheel = (e: WheelEvent) => {
      if (!zooms(e)) return;
      e.preventDefault();
      to(useStore.getState().gridSize * wheelZoom(e), e.clientX, e.clientY);
    };
    const start = (e: Event) => { e.preventDefault(); from = useStore.getState().gridSize; };
    const pinch = (e: Event) => {
      e.preventDefault();
      const p = e as Event & { scale: number; clientX: number; clientY: number };
      to(from * p.scale, p.clientX, p.clientY);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    el.addEventListener('gesturestart', start);
    el.addEventListener('gesturechange', pinch);
    return () => {
      el.removeEventListener('wheel', wheel);
      el.removeEventListener('gesturestart', start);
      el.removeEventListener('gesturechange', pinch);
    };
  }, []);

  // whatever changes the layout, the pictures on screen glide from where they were to where they belong
  const was = useRef<{ items: Item[]; rects: Rect[]; left: number; head: number } | null>(null);
  const scrolled = useRef(0);
  const gliding = useRef(new Map<string, Moving & Sway & { to: Rect }>());
  const place = () => {
    ref.current?.querySelectorAll<HTMLElement>('[data-id]').forEach((el) => {
      const g = gliding.current.get(el.dataset.id!);
      el.style.transformOrigin = '0 0';
      // it tilts around its middle
      el.style.transform = g ? `translate(${g.x - g.to.x + g.w / 2}px, ${g.y - g.to.y + g.h / 2}px) rotate(${g.tilt}rad) translate(${-g.w / 2}px, ${-g.h / 2}px) scale(${g.w / g.to.w}, ${g.h / g.to.h})` : '';
    });
  };
  const motion = useMemo(() => frames((dt) => {
    for (const [id, g] of gliding.current) {
      const x0 = g.x, y0 = g.y, going = chase(g, g.to, RULES.gridSpring, dt, 0.3);
      const swaying = sway(g, (g.x - x0 + (g.y - y0) * 0.6) / dt, Math.max(g.w, g.h), RULES.wiggleGrid, dt);
      if (!going && !swaying) gliding.current.delete(id);
    }
    place();
    return gliding.current.size > 0;
  }), []);
  useEffect(() => () => motion.stop(), [motion]);
  useLayoutEffect(() => {
    const a = anchorAt.current, el = ref.current!;
    anchorAt.current = null;
    const r = a && rects[items.findIndex((i) => i.id === a.id)];
    if (a && r) el.scrollTop = r.y + head + a.part * r.h - a.y;
    // the menus went or came back: what's being looked at stays where it is, and only at the very top does it all move up or down
    else if (was.current && was.current.head !== head && scrolled.current > 0) el.scrollTop = Math.max(0, scrolled.current + head - was.current.head);

    const old = was.current, before = scrolled.current, after = el.scrollTop;
    const map = gliding.current, from = new Map<string, Moving>();
    old?.items.forEach((i, n) => {
      const g = map.get(i.id) ?? old.rects[n];
      if (g.y + old.head < before + win.h + 200 && g.y + g.h + old.head > before - 200) from.set(i.id, map.get(i.id) ?? resting(g));
    });
    map.clear();
    if (old && from.size <= 500) {
      items.forEach((i, n) => {
        const g = from.get(i.id);
        if (g) map.set(i.id, { ...upright(), ...g, x: g.x + old.left - left, y: g.y + after - before + old.head - head, to: rects[n] });
      });
    }
    was.current = { items, rects, left, head };
    scrolled.current = after;
    setTop(after);
    motion.wake();
  }, [rects, left, head]);
  // a tile that was only just put in the page starts from where its picture was
  useLayoutEffect(() => { if (gliding.current.size) place(); });

  // arrows walk through the pictures
  useEffect(() => {
    const f = (e: Event) => {
      const st = useStore.getState();
      const list = shownItems(st);
      const at = list.findIndex((i) => i.id === st.selection.at(-1));
      const next = list[Math.max(0, Math.min(list.length - 1, at + (e as CustomEvent<number>).detail))];
      if (!next) return;
      select([next.id]);
      anchor.current = next.id;
      const r = rects[list.indexOf(next)], el = ref.current;
      if (r && el) {
        if (r.y + head < el.scrollTop + 70) el.scrollTo(0, r.y + head - 80);
        else if (r.y + r.h + head > el.scrollTop + win.h - 70) el.scrollTo(0, r.y + r.h + head - win.h + 80);
      }
    };
    addEventListener('mb-step', f);
    return () => removeEventListener('mb-step', f);
  }, [rects, win.h, head]);

  const tiles = () => ref.current?.querySelectorAll<HTMLElement>('[data-id]') ?? [];
  const boxOf = (el: Element): Rect => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; };
  const where = (id: string) => { const el = ref.current?.querySelector(`[data-id="${CSS.escape(id)}"]`); return el ? boxOf(el) : null; };
  const hideAloft = () => tiles().forEach((el) => { el.style.visibility = aloft.has(el.dataset.id!) ? 'hidden' : ''; });

  const down = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    (document.activeElement as HTMLElement | null)?.blur();
    const id = (e.target as HTMLElement).closest<HTMLElement>('[data-id]')?.dataset.id;
    if (!id) { if (!e.shiftKey && !e.metaKey && !e.ctrlKey && (e.target !== ref.current || e.clientX < ref.current.getBoundingClientRect().left + ref.current.clientWidth)) select([]); return; }
    const ids = s.selection.includes(id) ? s.selection : [id];
    const sx = e.clientX, sy = e.clientY;
    let dragging = false;
    const carry = new Carry();

    // moving them around in here: the others make room where they'd land
    const ours = items.filter((i) => ids.includes(i.id)), rest = items.filter((i) => !ids.includes(i.id));
    const lead = ours.findIndex((i) => i.id === id), first = items.findIndex((i) => ids.includes(i.id));
    const home = items.slice(0, first).length, base = gridRects(rest, width, s.size, s.layout).rects;
    const movable = s.view !== 'trash' && rest.length > 0, together = ours.every((_, n) => ids.includes(items[first + n]?.id));
    const put = (n: number) => [...rest.slice(0, n), ...ours, ...rest.slice(n)];
    let slot: number | null = null, px = sx, py = sy, aside = false, stale = false, raf = 0;
    const settle = () => {
      const el = ref.current;
      if (!el) return;
      if (aside) { if (slot !== null) { slot = null; setTrial(null); } return; }
      const x = px - left, y = py + el.scrollTop - head;
      const off = (r: Rect) => Math.hypot(Math.max(r.x - x, 0, x - r.x - r.w), Math.max(r.y - y, 0, y - r.y - r.h));
      let near = 0;
      base.forEach((r, n) => { if (off(r) < off(base[near])) near = n; });
      // of the places around there, the one where what's held would be nearest the hand
      let best = slot ?? home, least = Infinity;
      for (let n = Math.max(0, near - 6); n <= Math.min(rest.length, near + 7); n++) {
        const r = gridRects(put(n), width, s.size, s.layout).rects[n + lead];
        const far = Math.hypot(r.x + r.w / 2 - x, (r.y + r.h / 2 - y) * 1.4) - (n === (slot ?? home) ? 14 : 0); // it doesn't change its mind lightly
        if (far < least) { least = far; best = n; }
      }
      if (best === slot || (slot === null && best === home && together)) return;
      slot = best;
      setTrial(put(best).map((i) => i.id));
    };
    const tick = () => {
      const el = ref.current;
      if (el && !aside) {
        // near the top or the bottom, the rest comes into view
        const by = py < 96 ? py - 96 : py > innerHeight - 84 ? py - innerHeight + 84 : 0, was = el.scrollTop;
        if (by) { el.scrollTop += Math.max(-24, Math.min(24, by * 0.25)); stale ||= el.scrollTop !== was; }
      }
      if (stale) { stale = false; settle(); }
      raf = requestAnimationFrame(tick);
    };
    const move = (m: PointerEvent) => {
      if (!dragging && Math.hypot(m.clientX - sx, m.clientY - sy) < 6) return;
      if (!dragging) {
        dragging = true;
        stage.gestureActive = true;
        select(ids);
        setHeld(new Set(ids));
        if (movable) raf = requestAnimationFrame(tick);
      }
      px = m.clientX; py = m.clientY;
      setGhost({ x: px, y: py, n: ids.length, id });
      aside = carry.move(px, py);
      stale = true;
    };
    const finish = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('keydown', esc, true);
      cancelAnimationFrame(raf);
      stage.gestureActive = false;
      setGhost(null);
      setHeld(null);
      return carry.end();
    };
    const esc = (k: KeyboardEvent) => {
      if (k.key !== 'Escape' || !dragging) return;
      k.stopPropagation();
      finish();
      setTrial(null);
    };
    const up = (u: PointerEvent) => {
      if (dragging && movable && stale && !aside) { stale = false; settle(); }
      const place = finish();
      if (dragging) {
        if (place) dropOn(place, ids, u.altKey);
        else if (slot !== null && !aside) reorder(put(slot).map((i) => i.id));
        setTrial(null);
        return;
      }
      if (u.shiftKey && anchor.current) {
        const a = items.findIndex((i) => i.id === anchor.current), b = items.findIndex((i) => i.id === id);
        if (a >= 0 && b >= 0) return select(items.slice(Math.min(a, b), Math.max(a, b) + 1).map((i) => i.id));
      }
      anchor.current = id;
      if (u.metaKey || u.ctrlKey || u.shiftKey) toggle(id);
      else if (!s.set.oneClick) select([id]);
      else open(id);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('keydown', esc, true);
  };
  const open = (id: string) => {
        const from = where(id);
        if (!from) return openImage(id);
        const all: Near[] = [...tiles()].map((el) => ({ key: el.dataset.id!, id: el.dataset.id!, box: boxOf(el) }));
        openImage(id, from, { key: id, near: around(id, from, all), where, redraw: hideAloft });
  };
  const idAt = (e: React.MouseEvent) => (e.target as HTMLElement).closest<HTMLElement>('[data-id]')?.dataset.id;

  return (
    <div ref={ref} data-hud="grid" className="fade scroll absolute inset-0 overflow-y-auto" onScroll={(e) => { scrolled.current = e.currentTarget.scrollTop; scrolls.set(s.place, scrolled.current); setTop(scrolled.current); }} onPointerDown={down} onDoubleClick={(e) => { const id = idAt(e); if (id && !s.set.oneClick) open(id); }}
      onContextMenu={(e) => { e.preventDefault(); const id = idAt(e); if (!id) { if (s.view === 'trash') openTrashMenu(e.clientX, e.clientY); return; } if (!picked.has(id)) select([id]); openItemMenu(e.clientX, e.clientY); }}>
      <div className="relative" style={{ marginLeft: left, marginTop: head, marginBottom: foot, width, height, minHeight: win.h - head - foot }}>
        {items.map((i, n) => {
          const r = rects[n];
          const y = r.y + head;
          if (y > top + win.h + 500 || y + r.h < top - 500) return null;
          return <Tile key={i.id} item={i} r={r} picked={picked.has(i.id)} held={!!held?.has(i.id)} set={s.set} square={s.layout === 'square'} round={Math.round(Math.min(s.size * 0.06 * (RULES.gridCorner / 7), RULES.gridCorner * (RULES.gridRow / s.size) ** RULES.cornerEase) * 10) / 10} />;
        })}
      </div>
      {ghost && <Ghost {...ghost} />}
    </div>
  );
}
