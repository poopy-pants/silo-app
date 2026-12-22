import { useEffect, useRef } from 'react';
import { LocateFixed } from '../icons';
import { stage, useCam, type Camera } from '../camera';
import { docBounds, union } from '../geometry';
import { look } from '../look';
import type { Doc } from '../types';
import { mod } from './bits';

const W = 148, H = 92;

/** Where you are on the endless board. Click or drag to travel. */
export function Minimap({ cam, doc, shown }: { cam: Camera; doc: Doc; shown: Set<string> }) {
  useCam(cam);
  const ref = useRef<HTMLCanvasElement>(null);
  const view = cam.view();
  const b = union([view, docBounds(doc, shown) ?? view])!;
  const k = Math.min((W - 12) / b.w, (H - 12) / b.h);
  const ox = (W - b.w * k) / 2 - b.x * k, oy = (H - b.h * k) / 2 - b.y * k;

  useEffect(() => {
    const c = ref.current!, d = devicePixelRatio || 1;
    c.width = W * d;
    c.height = H * d;
    const g = c.getContext('2d')!;
    g.setTransform(d, 0, 0, d, 0, 0);
    g.fillStyle = 'rgba(255,255,255,.35)';
    for (const p of Object.values(doc.items)) if (shown.has(p.itemId)) g.fillRect(p.x * k + ox, p.y * k + oy, Math.max(1.5, p.w * k), Math.max(1.5, p.h * k));
    g.strokeStyle = look.ring;
    g.lineWidth = 1.5;
    g.strokeRect(view.x * k + ox, view.y * k + oy, view.w * k, view.h * k);
  });

  const go = (e: React.PointerEvent) => {
    if (!e.buttons) return;
    const r = ref.current!.getBoundingClientRect();
    const x = (e.clientX - r.left - ox) / k, y = (e.clientY - r.top - oy) / k;
    cam.stop();
    cam.set(innerWidth / 2 - x * cam.k, innerHeight / 2 - y * cam.k);
  };
  return (
    <div className="glass absolute bottom-3 left-[calc(var(--left)+18px)] z-20 overflow-hidden rounded-panel">
      <canvas ref={ref} style={{ width: W, height: H }} className="block cursor-crosshair" onPointerDown={go} onPointerMove={go} />
      <button title={`Back to the start (${mod}0)`} onClick={() => stage.reset()} className="absolute right-1 top-1 grid size-6 place-items-center rounded-full text-muted hover:text-fg">
        <LocateFixed size={13} />
      </button>
    </div>
  );
}
