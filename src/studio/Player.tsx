/** A video playing where it lies on the canvas: pressed by its play mark, one at a time, and never by itself. */
import { useEffect, useRef, useState } from 'react';
import { backend, native } from '../backend';
import { Pause, PlayFull, Volume, VolumeOff, X } from '../icons';
import { clock, tubeOf } from '../poster';
import { useStore } from '../store';
import type { Item } from '../types';
import type { El, Rect } from './model';
import { useStudio } from './state';

/** Where a YouTube video plays from: in the app, a page on this computer, as YouTube only plays for a web address. `plain`: with none of YouTube's own buttons. */
export const tubeAt = (tube: string, player?: number, plain?: boolean) => (native ? `http://127.0.0.1:${player}/youtube/${tube}${plain ? '/plain' : ''}`
  : `https://www.youtube-nocookie.com/embed/${tube}?autoplay=1&rel=0${plain ? `&controls=0&disablekb=1&fs=0&iv_load_policy=3&playsinline=1&enablejsapi=1&widgetid=1&origin=${encodeURIComponent(location.origin)}` : ''}`);

export const play = (id: string) => useStudio.setState({ playing: id, selection: [id], editing: null });
export const stopPlaying = () => { if (useStudio.getState().playing) useStudio.setState({ playing: null }); };

// it stops when it's out of sight: gone, in another folder, or under something that fills the window
useStudio.subscribe((s, was) => {
  if (s.playing && (!s.open || s.space !== was.space || !s.doc.els[s.playing] || s.overview || s.viewing || s.stack || s.cropping === s.playing)) stopPlaying();
});
useStore.subscribe((s) => { if (s.preview) stopPlaying(); });

/** YouTube is drawn at least this wide and made smaller to fit, so what it still writes over a video stays small. */
const LEAST = 1280;

/** How far it is, as its bar shows it. `on`: what it's doing is known, so Silo's own buttons can work it. */
interface Now { on: boolean; going: boolean; at: number; long: number; quiet: boolean }
/** What can be told to either kind of video. */
interface Deck { go: (on: boolean) => void; seek: (at: number, last: boolean) => void; quiet: (on: boolean) => void }

export function Player({ e, r, item }: { e: El; r: Rect; item: Item }) {
  const port = useStore((s) => s.info?.player), muted = useStore((s) => s.info?.mode !== 'normal');
  const k = useStudio((s) => s.cam.k), ready = useStudio((s) => s.tool === 'select'), mine = useStudio((s) => s.tool === 'select' && s.selection.length === 1 && s.selection[0] === e.id);
  const [pressed, setPressed] = useState(false), [fresh, setFresh] = useState(true), [there, setThere] = useState(false);
  const [now, setNow] = useState<Now>({ on: false, going: true, at: 0, long: item.duration ?? 0, quiet: muted });
  const frame = useRef<HTMLIFrameElement>(null), film = useRef<HTMLVideoElement>(null), seeking = useRef(0), from = useRef({ x: 0, y: 0 });
  const tube = tubeOf(item), w = tube ? Math.max(r.w, LEAST) : r.w, s = r.w / w;
  // a press on it is Silo's own. Only while YouTube's showing something else, like an advert to skip or its own play button, does it get them itself
  const live = !!tube && mine && !pressed && !fresh && !now.on;

  useEffect(() => {
    // long enough for a double-click on the play mark to still open it full screen
    const t = setTimeout(() => setFresh(false), 450);
    const down = () => setPressed(true), up = () => setPressed(false);
    const move = (ev: PointerEvent) => {
      if (!ev.buttons) setPressed(false);
      // the mouse is off it: the keys are the canvas's again
      const on = document.activeElement;
      if (on instanceof HTMLIFrameElement && on.closest('[data-playing]')) { on.blur(); window.focus(); }
    };
    const ups = ['pointerup', 'pointercancel', 'dragend', 'drop', 'blur'];
    addEventListener('pointerdown', down, true); addEventListener('dragenter', down, true); addEventListener('pointermove', move, true);
    ups.forEach((n) => addEventListener(n, up, true));
    return () => {
      clearTimeout(t);
      removeEventListener('pointerdown', down, true); removeEventListener('dragenter', down, true); removeEventListener('pointermove', move, true);
      ups.forEach((n) => removeEventListener(n, up, true));
    };
  }, []);

  // YouTube's player says what it's doing, and does what it's told, in messages
  const say = (m: object) => frame.current?.contentWindow?.postMessage(JSON.stringify({ ...m, id: 1, channel: 'widget' }), '*');
  const tell = (func: string, ...args: unknown[]) => say({ event: 'command', func, args });
  useEffect(() => {
    if (!tube) return;
    let heard = false, begun = false;
    const hello = window.setInterval(() => { if (heard) clearInterval(hello); else say({ event: 'listening' }); }, 250);
    const hear = (ev: MessageEvent) => {
      if (!frame.current || ev.source !== frame.current.contentWindow || typeof ev.data !== 'string') return;
      let m: { event?: string; info?: { playerState?: number; currentTime?: number; duration?: number; muted?: boolean } | null };
      try { m = JSON.parse(ev.data); } catch { return; }
      if (!m || (m.event !== 'initialDelivery' && m.event !== 'infoDelivery') || !m.info || typeof m.info !== 'object') return;
      heard = true;
      const { playerState: st, currentTime: at, duration: long, muted: quiet } = m.info;
      if (st === 0 && begun) return stopPlaying(); // over: its picture again, not YouTube's choice of what's next
      if (st === 1 && !begun) {
        begun = true;
        if (muted) tell('mute');
        tell('setOption', 'captions', 'track', {}); tell('unloadModule', 'captions'); // subtitles are for full screen
      }
      setNow((n) => ({
        on: st === undefined ? n.on : [1, 2, 3].includes(st), going: st === undefined || st === 3 ? n.going : st === 1,
        at: typeof at === 'number' && Date.now() > seeking.current ? at : n.at, long: typeof long === 'number' && long > 0 ? long : n.long, quiet: typeof quiet === 'boolean' ? quiet : n.quiet,
      }));
    };
    addEventListener('message', hear);
    return () => { clearInterval(hello); removeEventListener('message', hear); };
  }, [tube]);

  const deck: Deck = tube ? {
    go: (on) => { tell(on ? 'playVideo' : 'pauseVideo'); setNow((n) => ({ ...n, going: on })); },
    seek: (at, last) => { seeking.current = Date.now() + 800; tell('seekTo', at, last); setNow((n) => ({ ...n, at })); },
    quiet: (on) => { tell(on ? 'mute' : 'unMute'); setNow((n) => ({ ...n, quiet: on })); },
  } : {
    go: (on) => { if (on) void film.current?.play().catch(() => {}); else film.current?.pause(); },
    seek: (at) => { if (film.current) film.current.currentTime = at; setNow((n) => ({ ...n, at })); },
    quiet: (on) => { if (film.current) film.current.muted = on; },
  };
  const see = () => { const v = film.current; if (v) setNow({ on: true, going: !v.paused, at: v.currentTime, long: Number.isFinite(v.duration) ? v.duration : item.duration ?? 0, quiet: v.muted }); };
  const look = `pointer-events-none absolute inset-0 size-full border-0 bg-black transition-opacity duration-300 ${there ? 'opacity-100' : 'opacity-0'}`;
  const wide = r.w * k, seen = `transition-opacity duration-200 group-hover:opacity-100 ${now.on && !now.going ? 'opacity-100' : 'opacity-0'}`;
  return (
    <div data-playing={e.id} data-chrome className={`absolute inset-0 overflow-hidden transition-colors duration-300 ${there ? 'bg-black' : ''}`} style={{ borderRadius: 'inherit' }}
      onPointerDown={(ev) => { from.current = { x: ev.clientX, y: ev.clientY }; }}
      onClick={(ev) => { if (ready && !fresh && now.on && !ev.shiftKey && !ev.metaKey && !ev.ctrlKey && !ev.altKey && Math.hypot(ev.clientX - from.current.x, ev.clientY - from.current.y) < 4) deck.go(!now.going); }}>
      {/* a pixel over the edges, so nothing of the picture under it shows along them */}
      <div className="absolute -left-px -top-px origin-top-left" style={{ width: w + 2 / s, height: (r.h + 2) / s, transform: s < 1 ? `scale(${s})` : undefined }}>
        {tube ? (native && !port ? null : (
          <iframe ref={frame} aria-label={item.name} src={tubeAt(tube, port, true)} allow="autoplay; encrypted-media; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin"
            onLoad={() => setThere(true)} className={look} style={{ pointerEvents: live ? 'auto' : undefined }} />
        )) : (
          <video ref={film} src={backend.url(item.id, 'file')} poster={backend.url(item.id, 'full')} autoPlay playsInline disablePictureInPicture muted={muted} className={look}
            onLoadedData={() => { setThere(true); see(); }} onPlay={see} onPause={see} onTimeUpdate={see} onVolumeChange={see} onEnded={stopPlaying} />
        )}
      </div>
      {/* as big on screen however far it's zoomed: all there is over the video, and only while the mouse is on it or it's paused */}
      {wide > 90 ? (
        <button {...own} aria-label="Stop" title="Stop" onClick={(ev) => { ev.stopPropagation(); stopPlaying(); }} className={`absolute right-0 top-0 grid size-6 origin-top-right place-items-center rounded-full bg-[rgb(12_12_13/.6)] text-white hover:bg-[rgb(12_12_13/.85)] ${seen}`} style={{ transform: `scale(${1 / k}) translate(-8px, 8px)` }}><X size={14} /></button>
      ) : null}
      {wide > 90 && now.on ? <Strip now={now} deck={deck} wide={wide} k={k} className={seen} /> : null}
    </div>
  );
}

/** A press on one of the buttons isn't one on the card. */
const own = { onPointerDown: (e: React.SyntheticEvent) => e.stopPropagation(), onDoubleClick: (e: React.SyntheticEvent) => e.stopPropagation() };

/** Along the bottom: play or pause, how far it is, and the sound. */
function Strip({ now, deck, wide, k, className }: { now: Now; deck: Deck; wide: number; k: number; className: string }) {
  const line = useRef<HTMLDivElement>(null), held = useRef(false), part = now.long ? Math.min(1, now.at / now.long) : 0;
  const to = (ev: React.PointerEvent, last: boolean) => { const b = line.current!.getBoundingClientRect(); deck.seek(Math.max(0, Math.min(1, (ev.clientX - b.left) / b.width)) * now.long, last); };
  const button = 'pointer-events-auto grid size-7 shrink-0 place-items-center rounded-full hover:bg-white/20';
  return (
    <div data-strip {...own} onClick={(e) => e.stopPropagation()} className={`pointer-events-none absolute bottom-0 left-0 flex origin-bottom-left items-center gap-2 px-1.5 pb-1 pt-5 text-white ${className}`}
      style={{ width: wide, transform: `scale(${1 / k})`, background: 'linear-gradient(to top, rgb(0 0 0 / .62), transparent)' }}>
      <button aria-label={now.going ? 'Pause' : 'Play'} onClick={() => deck.go(!now.going)} className={button}>{now.going ? <Pause size={17} /> : <PlayFull size={17} />}</button>
      <div ref={line} role="slider" aria-label="How far it is" aria-valuemin={0} aria-valuemax={Math.round(now.long)} aria-valuenow={Math.round(now.at)} className="group/line pointer-events-auto flex h-7 min-w-0 flex-1 cursor-pointer touch-none items-center"
        onPointerDown={(ev) => { if (ev.button || !now.long) return; held.current = true; ev.currentTarget.setPointerCapture(ev.pointerId); to(ev, false); }}
        onPointerMove={(ev) => { if (held.current) to(ev, false); }}
        onPointerUp={(ev) => { if (held.current) { held.current = false; to(ev, true); } }} onPointerCancel={() => { held.current = false; }}>
        <span className="relative block h-[3px] w-full rounded-full bg-white/35 transition-[height] group-hover/line:h-[5px]">
          <span className="absolute inset-y-0 left-0 rounded-full bg-white" style={{ width: `${part * 100}%` }} />
          <span className="absolute top-1/2 size-[11px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/.4)] transition-[scale] group-hover/line:scale-[1.2]" style={{ left: `${part * 100}%` }} />
        </span>
      </div>
      {wide > 230 && now.long ? <span className="shrink-0 text-label tabular-nums text-white/90">{clock(now.at)}</span> : null}
      {wide > 150 ? <button aria-label={now.quiet ? 'Sound on' : 'Sound off'} onClick={() => deck.quiet(!now.quiet)} className={button}>{now.quiet ? <VolumeOff size={16} /> : <Volume size={16} />}</button> : null}
    </div>
  );
}

/** What a video shows over its picture: press it and it plays here. A press that turns into a drag just moves it. */
export function PlayMark({ e, r }: { e: El; r: Rect }) {
  const ready = useStudio((s) => s.tool === 'select'), size = Math.min(56, r.w / 3);
  const [at, setAt] = useState({ x: 0, y: 0 });
  return (
    <button aria-label="Play" title="Play it here. Double-click the picture for full screen" tabIndex={-1} onPointerDown={(ev) => setAt({ x: ev.clientX, y: ev.clientY })}
      onClick={(ev) => { if (!ev.shiftKey && !ev.metaKey && !ev.ctrlKey && !ev.altKey && Math.hypot(ev.clientX - at.x, ev.clientY - at.y) < 4) play(e.id); }}
      className={`grid place-items-center rounded-full bg-black/45 text-white transition-[background-color,scale] hover:scale-105 hover:bg-black/65 ${ready ? 'pointer-events-auto cursor-pointer' : ''}`} style={{ width: size, height: size }}>
      <svg viewBox="0 0 24 24" width="45%" height="45%" aria-hidden><path d="M8 5.5v13l11-6.5z" fill="currentColor" /></svg>
    </button>
  );
}
