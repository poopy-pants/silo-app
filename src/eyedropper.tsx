/** Picking a colour off the screen. In the Mac app it's the Mac's own loupe, which works anywhere on screen;
 *  elsewhere (the web page, Windows, Linux) a loupe of ours over the images in the window. */
import { useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { native } from './backend';
import { isMac } from './components/bits';
import { patchItems, say, useStore } from './store';

let ask: ((done: (c: string | null) => void) => void) | null = null;

/** A colour from wherever the next click is; nothing if it's turned down. */
export function pickColour(ours = !(native && isMac)): Promise<string | null> {
  if (!ours) return invoke<string | null>('sample_colour').catch(() => null);
  return new Promise((done) => (ask ? ask(done) : done(null)));
}

/** Picks a colour and puts it with this image's colours. */
export async function addPickedColour(id: string, ours?: boolean) {
  const c = await pickColour(ours);
  const item = useStore.getState().items[id];
  if (!c || !item) return;
  if (item.colors.includes(c)) return say(`${c} is there already`);
  patchItems([id], { colors: [...item.colors, c] });
  say(`Added ${c}`);
}

const SIDE = 9; // pixels across in the loupe
const BIG = 4000; // pictures bigger than this are looked at smaller

const pictures = new Map<string, Promise<HTMLCanvasElement | null>>();
/** The whole picture, to read its pixels. */
function picture(src: string) {
  let p = pictures.get(src);
  if (!p) {
    p = new Promise((done) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const k = Math.min(1, BIG / Math.max(img.naturalWidth, img.naturalHeight, 1));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.naturalWidth * k));
        c.height = Math.max(1, Math.round(img.naturalHeight * k));
        c.getContext('2d', { willReadFrequently: true })?.drawImage(img, 0, 0, c.width, c.height);
        done(c);
      };
      img.onerror = () => done(null);
      img.src = src;
    });
    pictures.set(src, p);
  }
  return p;
}

/** The pixels around a point in the window: a picture's, a canvas's or a video's. */
async function around(x: number, y: number): Promise<ImageData | null> {
  const under = document.elementsFromPoint(x, y).find((e) => !(e as HTMLElement).closest('[data-sampler]') && (e instanceof HTMLImageElement || e instanceof HTMLCanvasElement || e instanceof HTMLVideoElement));
  if (!under) return null;
  const r = under.getBoundingClientRect();
  let from: HTMLCanvasElement | null = null, sx = 0, sy = 0;
  if (under instanceof HTMLCanvasElement) {
    from = under;
    sx = ((x - r.left) * under.width) / r.width;
    sy = ((y - r.top) * under.height) / r.height;
  } else {
    let w: number, h: number;
    if (under instanceof HTMLImageElement) {
      from = await picture(under.currentSrc || under.src);
      w = under.naturalWidth; h = under.naturalHeight;
    } else {
      const v = under as HTMLVideoElement;
      w = v.videoWidth; h = v.videoHeight;
      from = document.createElement('canvas');
      from.width = w; from.height = h;
      from.getContext("2d")?.drawImage(v, 0, 0);
    }
    if (!from || !w || !h) return null;
    // where in the picture, however it's fitted into its box
    const fit = getComputedStyle(under).objectFit;
    let kx = r.width / w, ky = r.height / h;
    if (fit === 'cover') kx = ky = Math.max(kx, ky);
    else if (fit !== 'fill') kx = ky = Math.min(kx, ky);
    const px = (x - r.left - (r.width - w * kx) / 2) / kx, py = (y - r.top - (r.height - h * ky) / 2) / ky;
    if (px < 0 || py < 0 || px >= w || py >= h) return null;
    sx = (px * from.width) / w;
    sy = (py * from.height) / h;
  }
  try {
    return from.getContext('2d', { willReadFrequently: true })?.getImageData(Math.floor(sx) - (SIDE >> 1), Math.floor(sy) - (SIDE >> 1), SIDE, SIDE) ?? null;
  } catch {
    return null; // a picture that can't be read
  }
}

const hexOf = (d: ImageData) => {
  const n = ((SIDE >> 1) * SIDE + (SIDE >> 1)) * 4;
  return `#${[0, 1, 2].map((k) => d.data[n + k].toString(16).padStart(2, '0')).join('')}`;
};

/** Ours: the cursor becomes a loupe with the pixels under it, and a click takes the one in the middle. */
export function Sampler() {
  const [done, setDone] = useState<((c: string | null) => void) | null>(null);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const [hex, setHex] = useState<string | null>(null);
  const loupe = useRef<HTMLCanvasElement>(null);
  const last = useRef(0);
  useEffect(() => {
    ask = (d) => setDone(() => d);
    return () => { ask = null; };
  }, []);
  const finish = (c: string | null) => {
    done?.(c);
    setDone(null);
    setAt(null);
    setHex(null);
  };
  useEffect(() => {
    if (!done) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(null); } };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  });
  if (!done) return null;

  const look = async (x: number, y: number) => {
    const n = ++last.current;
    const d = await around(x, y);
    if (n !== last.current) return null;
    const c = loupe.current?.getContext('2d');
    if (c) {
      c.clearRect(0, 0, SIDE, SIDE);
      if (d) c.putImageData(d, 0, 0);
    }
    const h = d ? hexOf(d) : null;
    setHex(h);
    return h;
  };
  const SIZE = 117; // 13 px a pixel
  return (
    <div data-sampler className="fixed inset-0 z-[300] cursor-none"
      onPointerMove={(e) => { setAt({ x: e.clientX, y: e.clientY }); void look(e.clientX, e.clientY); }}
      onClick={async (e) => { const h = await look(e.clientX, e.clientY); if (h) finish(h); else say('Point at an image, then click. Escape stops.'); }}
      onContextMenu={(e) => { e.preventDefault(); finish(null); }}>
      {at && (
        <div className="pointer-events-none absolute" style={{ left: at.x - SIZE / 2, top: at.y - SIZE / 2 }}>
          <div className="relative overflow-hidden rounded-full bg-[var(--side-solid)] shadow-[0_6px_24px_rgb(0_0_0/0.45),0_0_0_2px_rgb(255_255_255/0.9)]" style={{ width: SIZE, height: SIZE }}>
            <canvas ref={loupe} width={SIDE} height={SIDE} className="size-full [image-rendering:pixelated]" />
            <div className="absolute left-1/2 top-1/2 size-[13px] -translate-x-1/2 -translate-y-1/2 shadow-[0_0_0_1px_rgb(0_0_0/0.6),inset_0_0_0_1.5px_#fff]" />
          </div>
          <div className="mt-1.5 flex justify-center">
            <span className="rounded-full bg-black/70 px-2 py-0.5 font-mono text-[11px] text-white">{hex ?? 'Point at an image'}</span>
          </div>
        </div>
      )}
    </div>
  );
}
