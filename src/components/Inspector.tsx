/** The details panel: one image's name, size, colours, boards, tags and what's written about it; or, for several, what they share. */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, Copy, PencilLine, Pipette, Plus, Sparkles, X } from '../icons';
import { addPickedColour } from '../eyedropper';
import { useShallow } from 'zustand/react/shallow';
import { backend, native } from '../backend';
import { caps, comboFor } from '../keys';
import { clock, isGif, isPdf, isVideo, tubeOf } from '../poster';
import { INSPECTOR } from '../rules';
import { autoTag, canAutoTag, oops, patchItems, say, setView, takeOffBoard, useStore } from '../store';
import { showStudio, useStudio } from '../studio/state';
import { putSwatches } from '../studio/Viewer';
import type { Item } from '../types';
import { isMac, useLinger } from './bits';
import { openBoardsMenu } from './menus';
import { TagField } from './TagField';

/** Keeps typing local and saves it shortly after the last key, on blur, and on the way out. */
function useDraft(value: string, save: (v: string) => void) {
  const [v, setV] = useState(value);
  const latest = useRef({ v: value, saved: value, save });
  latest.current.save = save;
  const flush = () => {
    const l = latest.current;
    if (l.v !== l.saved) { l.saved = l.v; l.save(l.v); }
  };
  const timer = useRef(0);
  useEffect(() => () => { clearTimeout(timer.current); flush(); }, []);
  return {
    value: v,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      setV(e.target.value);
      latest.current.v = e.target.value;
      clearTimeout(timer.current);
      timer.current = window.setTimeout(flush, 500);
    },
    onBlur: flush,
    onKeyDown: (e: React.KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === 'Escape' || (e.key === 'Enter' && e.currentTarget.tagName === 'INPUT')) (e.currentTarget as HTMLElement).blur();
    },
  };
}

const field = 'w-full rounded-item bg-[var(--field)] px-2.5 py-1.5 text-body outline-none placeholder:text-muted focus:ring-1 focus:ring-ring';
const line = <div className="my-5 h-px bg-[var(--line)]" />;
const square = 'grid size-[26px] place-items-center rounded-full bg-[var(--pill)] text-muted hover:bg-[var(--pill-on)] hover:text-fg';

/** A heading, small and quiet; `act` shows the keys that go straight to it. */
function Label({ children, act, className = '' }: { children: ReactNode; act?: string; className?: string }) {
  const away = useStudio((s) => !!s.viewing); // those keys are the library's
  const keys = useStore((s) => (act && !away ? comboFor(act, s.settings.keys) : ''));
  return (
    <div className={`mb-2 flex items-center gap-2 text-small font-medium text-(--s-muted) ${className}`}>
      {children}
      {keys && <span data-keys className="rounded-[4px] border border-current px-[3px] text-[10px] leading-[13px] opacity-80">{caps(keys).join(isMac ? '' : '+')}</span>}
    </div>
  );
}

/** Enough Markdown for notes: headings, lists, bold, italic, code, links shown as text. */
function inline(s: string): ReactNode[] {
  return s.split(/(\*\*[^*]+\*\*|\*[^*]+\*|_[^_]+_|`[^`]+`|\[[^\]]+\]\([^)]+\))/g).map((p, i) => {
    if (p.startsWith('**')) return <b key={i}>{p.slice(2, -2)}</b>;
    if (/^[*_].+[*_]$/.test(p)) return <i key={i}>{p.slice(1, -1)}</i>;
    if (p.startsWith('`')) return <code key={i} className="rounded-[4px] bg-[var(--pill-on)] px-1 text-small">{p.slice(1, -1)}</code>;
    const link = p.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    return link ? <span key={i} title={link[2]} className="underline">{link[1]}</span> : p;
  });
}
function Markdown({ text }: { text: string }) {
  return (
    <>
      {text.split('\n').map((l, i) => {
        const h = l.match(/^(#{1,3})\s+(.*)/);
        if (h) return <div key={i} className={`font-semibold ${h[1].length === 1 ? 'text-head' : 'text-title'}`}>{inline(h[2])}</div>;
        const li = l.match(/^\s*[-*]\s+(.*)/);
        if (li) return <div key={i} className="flex gap-2"><span>•</span><span>{inline(li[1])}</span></div>;
        return <div key={i}>{l ? inline(l) : ' '}</div>;
      })}
    </>
  );
}

type Words = 'notes' | 'author' | 'location' | 'context';
/** Something written about the images: a + until there is, then the words, which a click edits. For several, it's what all of them get. */
function Writing({ ids, k, many, label, act, hint }: { ids: string[]; k: Words; many?: boolean; label: string; act?: string; hint: string }) {
  const values = useStore(useShallow((s) => ids.map((id) => s.items[id]?.[k] ?? '')));
  const same = values.every((v) => v === values[0]), value = same ? values[0] : '';
  const [editing, setEditing] = useState(false);
  return (
    <section data-writing={k} className="mb-5">
      <Label act={act}>{label}</Label>
      {editing ? <WritingField ids={ids} k={k} value={value} many={many} hint={hint} done={() => setEditing(false)} />
        : value || !same ? (
          <div data-field={k} onClick={() => setEditing(true)} className={`cursor-text break-words text-body leading-[1.5] ${same ? '' : 'italic text-muted'}`}>
            {!same ? 'Different for each' : k === 'notes' ? <Markdown text={value} /> : value}
          </div>
        ) : <button data-field={k} data-add={k} aria-label={`Add ${label.toLowerCase()}`} onClick={() => setEditing(true)} className={square}><Plus size={15} /></button>}
    </section>
  );
}
function WritingField({ ids, k, value, many, hint, done }: { ids: string[]; k: Words; value: string; many?: boolean; hint: string; done: () => void }) {
  const draft = useDraft(value, (v) => patchItems(ids, { [k]: many ? v : v.trim() }));
  const props = { 'data-field': k, placeholder: hint, ...draft, autoFocus: true, onBlur: () => { draft.onBlur(); done(); }, className: `${field} leading-[1.5]` };
  return many ? <textarea rows={4} {...props} className={`${props.className} resize-none`} /> : <input {...props} />;
}

const copy = (hex: string) => navigator.clipboard.writeText(hex).then(() => say(`Copied ${hex}`), () => say(hex));

/** The colours in it: click one to copy it, right-click to take it away; the pipette picks another off the screen. */
function Palette({ item, onCanvas }: { item: Item; onCanvas?: boolean }) {
  const put = (colors: string[]) => patchItems([item.id], { colors });
  const menu = (e: React.MouseEvent, c: string) => {
    e.preventDefault();
    useStore.setState({ menu: { x: e.clientX, y: e.clientY, entries: [
      { label: `Copy ${c}`, icon: Copy, run: () => void copy(c) },
      { label: 'Remove from colours', icon: X, danger: true, run: () => put(item.colors.filter((x) => x !== c)) },
    ] } });
  };
  return (
    <section data-palette className="mb-5">
      <Label>Colours</Label>
      <div className="flex flex-wrap gap-2.5">
        {item.colors.map((c) => <span key={c} className="group relative size-[26px]"><button data-colour={c} title={`Copy ${c}`} aria-label={`Copy ${c}`} onClick={() => void copy(c)} onContextMenu={(e) => menu(e, c)} className="size-[26px] rounded-full shadow-[inset_0_0_0_1px_rgb(255_255_255/0.08)] transition-transform hover:scale-110" style={{ background: c }} />
          {onCanvas && <button title="Put this colour on the canvas" aria-label={`Put ${c} on the canvas`} onClick={() => putSwatches(item.id, [c])} className="absolute -right-1.5 -top-1.5 hidden size-[18px] place-items-center rounded-full bg-(--s-on) text-(--s-on-ink) shadow-(--s-float) group-hover:grid"><Plus size={11} /></button>}</span>)}
        <button data-add-colour title="Pick a colour from the screen" aria-label="Pick a colour from the screen" onClick={() => void addPickedColour(item.id)} className="grid size-[26px] place-items-center rounded-full text-muted ring-1 ring-inset ring-[var(--line)] hover:text-fg"><Pipette size={14} /></button>
      </div>
      {onCanvas && item.colors.length > 0 && <button data-add-swatches title="Put these colours on the canvas, as swatches under the picture" onClick={() => putSwatches(item.id, item.colors)} className="mt-3 flex h-[26px] items-center gap-1.5 rounded-full bg-[var(--pill)] pl-2 pr-3 text-small text-(--s-ink) hover:bg-[var(--pill-on)]"><Plus size={13} />Add to canvas</button>}
    </section>
  );
}

/** A web address opens in the browser; the pencil changes it. */
function Source({ item }: { item: Item }) {
  const [editing, setEditing] = useState(false);
  const url = /^https?:\/\/\S+$/i.test(item.sourceUrl.trim()) ? item.sourceUrl.trim() : '';
  let body: ReactNode;
  if (editing || (!url && item.sourceUrl)) body = <SourceField item={item} done={() => setEditing(false)} />;
  else if (url) {
    body = (
      <div data-field="source-link" className="flex h-[31px] items-center gap-1 rounded-full bg-[var(--field)] pl-2.5 pr-1">
        <button title={`Open in your browser: ${url}`} onClick={() => void backend.openWeb(url).catch(oops)} className="min-w-0 flex-1 truncate text-left text-body text-[var(--here)] hover:underline">{url.replace(/^https?:\/\/(www\.)?/i, '')}</button>
        <button data-edit-source data-field="source" title="Edit" aria-label="Edit source URL" onClick={() => setEditing(true)} className="grid size-6 shrink-0 place-items-center rounded-full text-muted hover:bg-[var(--pill-on)] hover:text-fg"><PencilLine size={13} /></button>
      </div>
    );
  } else body = <button data-field="source" data-add="source" aria-label="Add a web address" onClick={() => setEditing(true)} className={square}><Plus size={15} /></button>;
  return <section className="mb-5"><Label act="url">URL</Label>{body}</section>;
}
function SourceField({ item, done }: { item: Item; done: () => void }) {
  const source = useDraft(item.sourceUrl, (sourceUrl) => patchItems([item.id], { sourceUrl: sourceUrl.trim() }));
  return <input data-field="source" placeholder="https://" {...source} autoFocus onBlur={() => { source.onBlur(); done(); }} className={field} />;
}

/** The boards they're on, to go to or take them off, and + to put them on another. */
function Boards({ ids }: { ids: string[] }) {
  const boards = useStore(useShallow((s) => s.boards.filter((b) => ids.some((id) => s.members[b.id]?.includes(id)))));
  return (
    <section data-collections className="mb-5">
      <Label act="boards">Boards</Label>
      <div className="flex flex-wrap gap-2">
        {boards.map((b) => (
          <span key={b.id} className="group flex h-[26px] items-center rounded-full bg-[var(--pill)] text-small text-(--s-ink)">
            <button title={`Go to ${b.name}`} onClick={() => { useStore.setState({ preview: null }); if (useStudio.getState().open) { useStudio.setState({ viewing: null, stack: null }); showStudio(false); } setView(`board:${b.id}`); }} className="max-w-[180px] truncate pl-2.5 pr-2.5 group-hover:pr-1">{b.name}</button>
            <button aria-label={`Take off ${b.name}`} title={`Take off ${b.name}`} onClick={() => takeOffBoard(ids, b.id)} className="hidden pr-1.5 text-muted hover:text-fg group-hover:block"><X size={12} /></button>
          </span>
        ))}
        <button data-add="boards" aria-label="Put on a board" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); openBoardsMenu(ids, { x: r.left, y: r.bottom + 6 }); }} className={square}><Plus size={15} /></button>
      </div>
    </section>
  );
}

function Tags({ ids }: { ids: string[] }) {
  return (
    <section className="mb-5">
      <Label act="tags">Tags</Label>
      <TagField ids={ids} more={canAutoTag() ? <button data-autotag aria-label="Tag automatically" title="Tag automatically: your Mac looks at the image and adds a few tags. Nothing leaves your computer." onClick={() => void autoTag(ids)} className={square}><Sparkles size={14} /></button> : null} />
    </section>
  );
}

const bytes = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(n < 10485760 ? 1 : 0)} MB`);
const kindOf = (i: Item) => (tubeOf(i) ? 'YouTube' : isPdf(i) ? 'PDF' : isVideo(i) ? 'Video' : isGif(i) ? 'GIF' : i.ext === 'svg' ? 'Drawing' : 'Image');
const Fact = ({ label, children }: { label: string; children: ReactNode }) => <div className="min-w-0"><Label className="!mb-1">{label}</Label><div className="truncate text-head tabular-nums">{children}</div></div>;

/** The title, as big as the panel allows, on as many lines as it needs. */
function Title({ item }: { item: Item }) {
  const title = useDraft(item.name, (name) => name.trim() && patchItems([item.id], { name: name.trim() }));
  const box = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => { const t = box.current; if (t) { t.style.height = '0'; t.style.height = `${t.scrollHeight}px`; } }, [title.value]);
  return <textarea ref={box} data-field="title" rows={1} spellCheck={false} aria-label="Title" {...title}
    onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); title.onKeyDown(e); if (e.key === 'Enter') e.currentTarget.blur(); }}
    className="-mx-1 w-[calc(100%+8px)] resize-none overflow-hidden rounded-item bg-transparent px-1 text-big leading-[25px] outline-none focus:bg-[var(--field)]" />;
}

function One({ item, onCanvas }: { item: Item; onCanvas?: boolean }) {
  const added = new Date(item.addedAt), file = item.path.split(/[\\/]/).pop() ?? item.name;
  return (
    <>
      <Title item={item} />
      {line}
      {isPdf(item) ? <Fact label="Pages">{item.pages || '…'}</Fact> : (
        <div><Label className="!mb-1">Dimensions</Label><div data-dimensions className="text-display font-light leading-8 tabular-nums">{item.w}<span className="mx-1 text-big text-muted">×</span>{item.h}</div></div>
      )}
      <div className="mt-4 grid grid-cols-3 gap-3">
        <Fact label="Size">{bytes(item.size)}</Fact>
        {isVideo(item) && item.duration ? <Fact label="Length">{clock(item.duration)}</Fact> : <Fact label="Type">{kindOf(item)}</Fact>}
        <div><Label className="!mb-1">Format</Label><span className="inline-block rounded-full bg-[var(--pill)] px-2 text-small font-medium leading-[22px]">{(item.ext === 'jpeg' ? 'jpg' : item.ext).toUpperCase()}</span></div>
      </div>
      {line}
      <Palette item={item} onCanvas={onCanvas} />
      <Boards ids={[item.id]} />
      <Tags ids={[item.id]} />
      <Source item={item} />
      <Writing ids={[item.id]} k="notes" many label="Note" act="note" hint="Write a note. Markdown works." />
      {line}
      <Label className="!mb-1">Added</Label>
      <div className="text-body text-(--s-ink)">{added.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })} at {added.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</div>
      <Label className="!mb-1 mt-4">File</Label>
      <div data-file className="flex items-center gap-1.5 text-body text-(--s-ink)">
        <span title={item.path} className="min-w-0 truncate">{item.missing ? `${file} (missing)` : file}</span>
        {native && !item.missing && <button title={isMac ? 'Show in Finder' : 'Show in its folder'} aria-label="Show the file" onClick={() => void backend.reveal(item.id).catch(oops)} className="grid size-[17px] shrink-0 place-items-center rounded-full bg-fg/70 text-[var(--side-solid)] hover:bg-fg"><ArrowRight size={12} strokeWidth={2.6} /></button>}
      </div>
    </>
  );
}

function Several({ ids }: { ids: string[] }) {
  const size = useStore((s) => ids.reduce((a, id) => a + (s.items[id]?.size ?? 0), 0));
  return (
    <>
      <Label className="!mb-0">Items selected</Label>
      <div data-count className="text-[57px] font-light leading-[64px] tabular-nums">{ids.length}</div>
      {line}
      <Fact label="Size">{bytes(size)}</Fact>
      {line}
      <Boards ids={ids} />
      <Tags ids={ids} />
      <Writing ids={ids} k="notes" many label="Note" act="note" hint="A note for all of them" />
    </>
  );
}

/** `canvas`: over the canvas, for the picture that's open large there; its colours can go on the canvas as well. */
export function Inspector({ canvas }: { canvas?: boolean }) {
  const viewing = useStudio((s) => (canvas ? s.viewing : null));
  const open = useStore((s) => s.inspector && (canvas ? !!s.preview || !!viewing : !s.settings.infoOnlyOpen || !!s.preview));
  const items = useStore((s) => s.items);
  const selection = useStore((s) => s.selection);
  const last = useStore((s) => s.lastOpened);
  const preview = useStore((s) => (s.preview && s.items[s.preview] ? s.preview : viewing && s.items[viewing] ? viewing : null));
  const [there, leaving] = useLinger(open);
  if (!there || (canvas && !preview)) return null;
  const chosen = preview ? [preview] : selection.filter((id) => items[id]);
  // nothing chosen: the picture that was last opened full screen
  const picked = !chosen.length && last && items[last] ? [last] : chosen;
  return (
    <aside data-hud="inspector" className={`${leaving ? 'slide-out' : 'slide'} scroll absolute bottom-3 right-3 rounded-panel bg-(--s-panel) shadow-(--s-float) ${preview ? 'z-[46]' : 'z-[19]'} top-[60px] overflow-y-auto px-5 pt-4 pb-8`} style={{ width: INSPECTOR - 12 }}>
      {picked.length === 1 ? <One key={picked[0]} item={items[picked[0]]} onCanvas={!!viewing && picked[0] === viewing} />
        : picked.length ? <Several key={picked.join()} ids={picked} />
        : <p className="mt-24 text-center text-body text-muted">Open an image to see its details here.</p>}
    </aside>
  );
}
