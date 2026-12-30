/** Everything in a workspace side by side: what's in its grids and folders too, like the library's Wall. Click something to go to it. */
import { FileText, Folder, Link2, ListTodo, Network, Table } from '../icons';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { backend } from '../backend';
import { useStore } from '../store';
import { fit } from './Canvas';
import { FONTS, linkTitle, NOTE_COLORS, seenAt, within, wordsIn, type Doc, type El } from './model';
import { pictureOf } from './links';
import { shownAs } from './codes';
import { dotOf, enter, rootOf, select, useStudio } from './state';

type Show = 'all' | 'pictures' | 'words' | 'colours' | 'links';
const KINDS: Record<Exclude<Show, 'all'>, El['kind'][]> = { pictures: ['image'], words: ['note', 'text', 'quote', 'todo', 'doc', 'table', 'mind'], colours: ['swatch'], links: ['link'] };
const NAMES: Record<Show, string> = { all: 'Everything', pictures: 'Pictures', words: 'Text', colours: 'Colours', links: 'Links' };
const SHOWN = new Set(Object.values(KINDS).flat());

const overviewShape = (p: { w: number; h: number }) => Math.min(2.6, Math.max(1.25, p.w / Math.max(1, p.h)));

/** Goes to a thing, wherever it is, and chooses it. */
function goTo(id: string) {
  const e = useStudio.getState().doc.els[id];
  if (!e) return;
  id = seenAt(useStudio.getState().doc.els, id);
  if (e.space !== useStudio.getState().space) enter(e.space);
  useStudio.setState({ overview: false });
  fit(document.querySelector('[data-studio-stage]')?.getBoundingClientRect() ?? null, [id]);
  select([id]);
}

const blankOnes = (e: El) => (e.kind === 'note' || e.kind === 'text' || e.kind === 'quote') && !e.text?.trim() && !e.title?.trim();

function Tile({ e, doc }: { e: El; doc: Doc }) {
  const item = useStore((s) => (e.item ? s.items[e.item] : undefined));
  if (e.kind === 'image' && (!item || item.trashed)) return null;
  const box = 'block w-full shrink-0 overflow-hidden rounded-(--s-corner) text-left shadow-(--s-edge) transition-[outline-color] outline outline-2 outline-offset-2 outline-transparent hover:outline-(--s-select)/60 focus-visible:outline-(--s-select)';
  const folder = doc.spaces[e.space]?.parent ? doc.spaces[e.space].name : '';
  const from = folder ? <span className="mt-2 flex items-center gap-1 text-label text-(--s-lift-muted)"><Folder size={11} />{folder}</span> : null;
  const card = `${box} bg-(--s-lift) p-3.5 text-body leading-[1.45] text-(--s-lift-body)`;
  const props = { onClick: () => goTo(e.id), 'data-tile': e.kind };
  const label = (Icon: typeof Folder, t: string) => <span className="flex items-center gap-2 font-medium text-(--s-lift-ink)"><Icon size={15} strokeWidth={1.7} className="shrink-0" /><span className="truncate">{t}</span></span>;
  switch (e.kind) {
    case 'image': return (
      <button {...props} title={item!.name} className={`${box} group relative bg-(--s-hole)`} style={{ aspectRatio: `${item!.w || 1} / ${item!.h || 1}` }}>
        <img src={backend.url(item!.id, 'thumb')} alt={item!.name} draggable={false} loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
        {folder ? <span className="absolute bottom-2 left-2 flex items-center gap-1 rounded-full bg-black/55 px-1.5 py-0.5 text-label text-white opacity-0 group-hover:opacity-100"><Folder size={11} />{folder}</span> : null}
      </button>
    );
    case 'swatch': return <button {...props} className={`${box} bg-(--s-lift)`}><span className="block h-20" style={{ background: e.color }} /><span className="block px-3 py-2 text-small tabular-nums text-(--s-lift-body)">{shownAs(e.color ?? '', e.code)}</span></button>;
    case 'note': { const i = NOTE_COLORS.indexOf(e.color ?? NOTE_COLORS[0]); return <button {...props} className={card} style={i ? { background: i < 0 ? e.color : `var(--s-note-${i})`, color: '#2b2a29' } : undefined}>{e.title ? <span className="mb-1 block font-semibold">{e.title}</span> : null}<span className="line-clamp-[10] whitespace-pre-wrap">{e.text}</span></button>; }
    case 'text': return <button {...props} className={card}><span className="line-clamp-5 whitespace-pre-wrap text-head text-(--s-lift-ink)" style={{ fontFamily: FONTS[e.font ?? 'sans'] }}>{e.text}</span>{from}</button>;
    case 'quote': return <button {...props} className={card}><span className="block text-head italic text-(--s-lift-ink)" style={{ fontFamily: FONTS.serif }}>{e.text}</span>{e.title ? <span className="mt-1.5 block text-small text-(--s-lift-muted)">— {e.title}</span> : null}{from}</button>;
    case 'link': {
      const pic = pictureOf(e), name = e.text || (e.site?.url === e.url && e.site?.title) || linkTitle(e.url ?? '');
      return <button {...props} className={pic ? `${box} bg-(--s-lift) text-body text-(--s-lift-body)` : card}>{pic ? <><img src={backend.linkPic(pic.pic)} alt="" draggable={false} loading="lazy" className="block w-full object-cover" style={{ aspectRatio: overviewShape(pic) }} /><span className="block p-3.5">{label(Link2, name)}{from}</span></> : <>{label(Link2, name)}{from}</>}</button>;
    }
    case 'doc': return <button {...props} className={card}>{label(FileText, e.text || 'Untitled')}<span className="mt-1 block text-small text-(--s-lift-muted)">{wordsIn(e.html)} words</span>{from}</button>;
    case 'todo': { const t = e.tasks ?? [], left = t.filter((x) => !x.done); return <button {...props} className={card}>{label(ListTodo, e.title || 'To-do list')}<span className="mt-1.5 block whitespace-pre-wrap">{left.slice(0, 5).map((x) => `•  ${x.text}`).join('\n')}</span><span className="mt-1 block text-small text-(--s-lift-muted)">{t.length - left.length} of {t.length} done</span>{from}</button>; }
    case 'table': return <button {...props} className={card}>{label(Table, e.rows?.[0]?.filter(Boolean).join(' · ') || 'Table')}<span className="mt-1 block text-small text-(--s-lift-muted)">{e.rows?.length ?? 0} rows</span>{from}</button>;
    case 'mind': return <button {...props} className={card}>{label(Network, e.node?.text || 'Mind map')}<span className="mt-1.5 block text-(--s-lift-body)">{e.node?.kids.slice(0, 6).map((k) => k.text).filter(Boolean).join(' · ')}</span>{from}</button>;
    default: return null;
  }
}

/** Roughly how tall a thing is in a column this wide, to keep the columns about even. */
function tallness(e: El, w: number, ratio: number) {
  const lines = (t = '', per = w / 7) => t.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / per)), 0);
  switch (e.kind) {
    case 'image': return w * ratio;
    case 'swatch': return 114;
    case 'note': return 28 + (e.title ? 23 : 0) + 19 * Math.min(10, lines(e.text));
    case 'text': case 'quote': return 28 + 25 * Math.min(5, lines(e.text, w / 9)) + (e.title ? 24 : 0);
    case 'todo': return 74 + (e.tasks ?? []).filter((t) => !t.done).slice(0, 5).reduce((n, t) => n + 19 * lines(t.text), 0);
    case 'link': { const p = pictureOf(e); return 66 + (p ? w / overviewShape(p) : 0); }
    default: return 66;
  }
}
/**
 * The tiles in columns of their own, each going where there's most room. (The browser's own columns cut a tile's
 * outline in two on the Mac, and showed half of it at the foot of the column before.)
 */
function Columns({ list, doc }: { list: El[]; doc: Doc }) {
  const box = useRef<HTMLDivElement>(null), [wide, setWide] = useState(0);
  const items = useStore((s) => s.items);
  useLayoutEffect(() => {
    const el = box.current!, see = () => setWide(el.clientWidth - 48);
    see();
    const ro = new ResizeObserver(see);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const cols = useMemo(() => {
    const n = Math.max(1, Math.floor((wide + 12) / 232)), w = (wide - 12 * (n - 1)) / n;
    const out = Array.from({ length: n }, () => ({ h: 0, els: [] as El[] }));
    for (const e of wide > 0 ? list : []) {
      const it = e.item ? items[e.item] : undefined, to = out.reduce((a, b) => (b.h < a.h - 1 ? b : a));
      to.els.push(e); to.h += tallness(e, w, (it?.h || 1) / (it?.w || 1)) + 12;
    }
    return out;
  }, [list, wide, items]);
  return (
    <div ref={box} className="flex items-start gap-3 px-6 pb-10 pt-1.5">
      {cols.map((c, i) => <div key={i} className="flex min-w-0 flex-1 flex-col gap-3">{c.els.map((e) => <Tile key={e.id} e={e} doc={doc} />)}</div>)}
    </div>
  );
}

export function Overview() {
  const open = useStudio((s) => s.overview), doc = useStudio((s) => s.doc), space = useStudio((s) => s.space);
  const items = useStore((s) => s.items);
  const [show, setShow] = useState<Show>('all');
  const root = rootOf(doc, space);
  const all = useMemo(() => {
    if (!open) return [];
    return within(doc, root).els.map((id) => doc.els[id]).filter((e) => SHOWN.has(e.kind) && !blankOnes(e) && (e.kind !== 'image' || (e.item && items[e.item] && !items[e.item].trashed)));
  }, [open, doc, root, items]);
  if (!open) return null;
  const count = (k: Show) => (k === 'all' ? all.length : all.filter((e) => KINDS[k].includes(e.kind)).length);
  const seen = show !== 'all' && count(show) ? show : 'all';
  const list = seen === 'all' ? all : all.filter((e) => KINDS[seen].includes(e.kind));
  return (
    <div data-overview className="absolute inset-x-0 bottom-0 top-12 z-[31] overflow-y-auto bg-(--s-paper) [transform:translateZ(0)]" onPointerDown={(e) => e.stopPropagation()}>
      <div className="sticky top-0 z-10 flex items-center gap-1 bg-(--s-paper)/90 px-6 py-3.5">
        <span className="mr-3 flex items-center gap-2 text-head font-semibold"><span className="size-2.5 rounded-full" style={{ background: dotOf(doc, root) }} />{doc.spaces[root]?.name}</span>
        {(Object.keys(NAMES) as Show[]).filter((k) => k === 'all' || count(k)).map((k) => (
          <button key={k} aria-pressed={seen === k} onClick={() => setShow(k)} className={`h-8 rounded-full px-3 text-body ${seen === k ? 'bg-(--s-on) text-(--s-on-ink)' : 'text-(--s-soft) hover:bg-(--s-shade)/[0.08]'}`}>{NAMES[k]} <span className="tabular-nums text-(--s-muted)">{count(k)}</span></button>
        ))}
        <span className="flex-1" />
        <button onClick={() => useStudio.setState({ overview: false })} className="h-8 rounded-full px-3 text-body text-(--s-soft) hover:bg-(--s-shade)/[0.08] hover:text-(--s-ink)">Back to the canvas</button>
      </div>
      {list.length ? <Columns list={list} doc={doc} />
        : <p className="mt-32 text-center text-title text-(--s-muted)">Nothing in this workspace yet.</p>}
    </div>
  );
}
