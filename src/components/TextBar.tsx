import { Bold, Italic, Minus, Plus } from 'lucide-react';
import { useCam, type Camera } from '../camera';
import { clamp, textRect } from '../geometry';
import { ink } from '../look';
import { RULES, SWATCHES } from '../rules';
import { patchText, useStore } from '../store';
import type { TextNode } from '../types';

/** Floats above the chosen text: Heading / Body, size, bold, italic, colour. */
export function TextBar({ cam, docKeyName, node }: { cam: Camera; docKeyName: string; node: TextNode }) {
  useCam(cam);
  const editing = useStore((s) => s.editing);
  const r = textRect(node);
  const left = clamp(node.x * cam.k + cam.x, 260, innerWidth - 520);
  const above = node.y * cam.k + cam.y - 54;
  const top = above > 66 ? above : (node.y + r.h) * cam.k + cam.y + 14;
  const set = (p: Partial<TextNode>) => patchText(docKeyName, node.id, p, editing !== node.id);
  const size = (n: number) => set({ size: clamp(Math.round(n), RULES.fontMin, RULES.fontMax) });
  const presets = [['H1', 'Heading 1', RULES.h1, true], ['H2', 'Heading 2', RULES.h2, true], ['Body', 'Body', RULES.body, false]] as const;
  const b = (on: boolean) => `grid h-7 min-w-7 place-items-center rounded-full px-2 text-[12px] font-medium ${on ? 'bg-[var(--pill-on)] text-fg' : 'text-muted hover:text-fg'}`;
  return (
    <div data-textbar className="glass absolute z-20 flex items-center gap-0.5 rounded-full px-1 py-1" style={{ left, top }} onMouseDown={(e) => e.preventDefault()} onPointerDown={(e) => e.stopPropagation()}>
      {presets.map(([l, title, s, bold]) => <button key={l} title={title} className={b(node.size === s)} onClick={() => set({ size: s, bold })}>{l}</button>)}
      <i className="mx-1 h-4 w-px bg-[var(--line)]" />
      <button title="Smaller" className={b(false)} onClick={() => size(node.size - 2)}><Minus size={13} /></button>
      <span className="w-6 text-center text-[12px] tabular-nums">{node.size}</span>
      <button title="Larger" className={b(false)} onClick={() => size(node.size + 2)}><Plus size={13} /></button>
      <i className="mx-1 h-4 w-px bg-[var(--line)]" />
      <button title="Bold" className={b(node.bold)} onClick={() => set({ bold: !node.bold })}><Bold size={14} /></button>
      <button title="Italic" className={b(node.italic)} onClick={() => set({ italic: !node.italic })}><Italic size={14} /></button>
      <i className="mx-1 h-4 w-px bg-[var(--line)]" />
      <div className="flex gap-1 px-1">
        {SWATCHES.map((c) => (
          <button key={c} title={c} onClick={() => set({ color: c })} className="size-4 rounded-full border border-[var(--line)]"
            style={{ background: ink(c), outline: node.color === c ? '2px solid var(--ring)' : 'none', outlineOffset: 1 }} />
        ))}
      </div>
    </div>
  );
}
