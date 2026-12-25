/** The menus at the top and the bottom. In zen mode they slide out of the window, to the edge they're at, and back in when the mouse goes there. */
import type { ReactNode } from 'react';

/** `off`: what's in here belongs to something else for now, and stays where that puts it. */
export function Edge({ at, hides, out, z = 30, off, children }: { at: 'top' | 'bottom'; hides: boolean; out: boolean; z?: number; off?: boolean; children: ReactNode }) {
  if (off) return <div className="contents">{children}</div>;
  const away = hides && !out;
  return <div data-edge={hides ? at : undefined} data-out={hides ? out : undefined} aria-hidden={away || undefined} inert={away} className={`absolute inset-x-0 h-0 transition-transform duration-300 ease-out ${at === 'top' ? 'top-0' : 'bottom-0'}`} style={{ zIndex: z, transform: away ? `translateY(${at === 'top' ? -72 : 72}px)` : 'none' }}>{children}</div>;
}
