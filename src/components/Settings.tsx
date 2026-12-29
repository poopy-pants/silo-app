/** The Settings window: pages down the left, cards of choices on the right. Only what really does something is here. */
import { findLookalikes } from '../alike';
import { canRead, useWords } from '../words';
import { inStores } from '../extension';
import { StoreButtons } from './NewExtension';
import { useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { ArrowDownToLine, ChevronDown, LayoutDashboard, PenTool, ChevronsUpDown, GalleryVerticalEnd, Image, Info, Keyboard, Palette, Plug, RotateCcw, Search, SlidersHorizontal, Tag, X } from '../icons';
import { backend, native } from '../backend';
import { ACTIONS, actionFor, caps, comboFor, comboOf, isFixed } from '../keys';
import { ACCENTS, isOwn, type Accent } from '../look';
import { DEFAULTS, type Settings } from '../settings';
import { archive, askRemoveBoard, configure, findLibrary, inView, oops, say, setAccent, setting, startTour, switchLibrary, useStore } from '../store';
import type { Board } from '../types';
import black from '../assets/icons/black.png';
import daylight from '../assets/icons/daylight.png';
import midnight from '../assets/icons/midnight.png';
import white from '../assets/icons/white.png';
import { AssistantsPage } from './Assistants';
import { TagsPage } from './TagsPage';
import { FromImage } from './Theme';
import { below, isMac } from './bits';
import { askNewLibrary } from './menus';
import { version } from '../../package.json';
import { checkUpdates } from './Update';
import { CanvasKeys, useCanvasCards, Workspaces } from './CanvasSettings';

/** `reset`: puts it back to how Silo comes; only there when it's been changed */
export interface RowDef { label: string; hint?: string; control: ReactNode; words?: string; reset?: () => void }
interface CardDef { title?: string; note?: string; rows: RowDef[] }
interface Page { id: string; label: string; icon: ComponentType<{ size?: number; strokeWidth?: number; className?: string }>; group?: string; cards?: CardDef[]; body?: ReactNode }

const APP_ICONS: [Settings['icon'], string, string][] = [['midnight', 'Midnight', midnight], ['daylight', 'Daylight', daylight], ['black', 'Black', black], ['white', 'White', white]];

// ---------------------------------------------------------------- controls

export function Toggle({ label, on, set }: { label: string; on: boolean; set: (on: boolean) => void }) {
  return (
    <button role="switch" aria-checked={on} aria-label={label} onClick={() => set(!on)} className={`relative h-[26px] w-[44px] shrink-0 rounded-full border-2 transition-colors duration-150 ${on ? 'border-accent bg-accent' : 'border-(--s-muted) bg-(--s-shade)/[0.06]'}`}>
      {/* the knob grows and slides over as it comes on */}
      <span className={`absolute top-1/2 -translate-y-1/2 rounded-full transition-all duration-150 ${on ? 'left-[20px] size-[18px] bg-(--on-accent)' : 'left-[5px] size-3 bg-(--s-muted)'}`} />
    </button>
  );
}
export function Choice<T extends string | number>({ label, value, options, set }: { label: string; value: T; options: [T, string][]; set: (v: T) => void }) {
  return (
    <button aria-label={label} aria-haspopup="menu" onClick={(e) => useStore.setState({ menu: { ...below(e, true), entries: options.map(([v, name]) => ({ label: name, checked: v === value, run: () => set(v) })) } })}
      className="flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-(--s-shade)/[0.08] pl-3.5 pr-2 text-body hover:bg-(--s-shade)/[0.14]">
      {options.find((o) => o[0] === value)?.[1] ?? options[0][1]}<ChevronsUpDown size={14} strokeWidth={1.6} className="opacity-70" />
    </button>
  );
}
export function Slider({ label, value, most, set }: { label: string; value: number; most: number; set: (v: number) => void }) {
  return (
    <span className="flex shrink-0 items-center gap-3">
      <input type="range" aria-label={label} min={0} max={most} step={1} value={value} onChange={(e) => set(+e.target.value)} className="bar w-[148px]" style={{ '--part': value / most } as React.CSSProperties} />
      <span className="w-9 text-right text-body tabular-nums text-muted">{value} pt</span>
    </span>
  );
}
export function Push({ children, onClick, red }: { children: ReactNode; onClick: (e: React.MouseEvent) => void; red?: boolean }) {
  return <button onClick={onClick} className={`h-8 shrink-0 rounded-full px-4 text-body font-medium ${red ? 'bg-danger/10 text-danger hover:bg-danger/20' : 'bg-(--s-shade)/[0.08] text-(--s-ink) hover:bg-(--s-shade)/[0.14]'}`}>{children}</button>;
}

export function Row({ r }: { r: RowDef }) {
  return (
    <div data-setting={r.label} className="mx-4 flex min-h-[50px] items-center gap-4 border-t border-(--s-shade)/[0.06] py-2.5 first:border-t-0">
      <div className="min-w-0 flex-1">
        <div className="text-title font-medium">{r.label}</div>
        {r.hint && <div className="mt-0.5 break-words text-small leading-[16px] text-muted">{r.hint}</div>}
      </div>
      <div className="flex shrink-0 items-center gap-2" style={{ maxWidth: '62%' }}>
        {r.reset && <button data-reset title={`Reset “${r.label}” to how it was at first`} aria-label={`Reset ${r.label}`} onClick={r.reset} className="pop grid size-6 shrink-0 place-items-center rounded-full text-muted hover:bg-fg/10 hover:text-fg"><RotateCcw size={13} strokeWidth={1.7} /></button>}
        {r.control}
      </div>
    </div>
  );
}
export function Card({ title, note, children }: { title?: string; note?: string; children: ReactNode }) {
  return (
    <section className="mb-5">
      {title && <h3 className="mb-2 pl-1 text-small font-semibold text-(--s-muted)">{title}</h3>}
      <div className="rounded-card bg-(--s-card) shadow-(--s-edge)">{children}</div>
      {note && <p className="mt-2 pl-1 text-small leading-[16px] text-muted">{note}</p>}
    </section>
  );
}
export function Field({ label, value, set, className = '' }: { label: string; value: string; set: (v: string) => void; className?: string }) {
  return (
    <label className={`flex items-center gap-2 rounded-full bg-(--s-shade)/[0.06] px-3.5 ${className}`}>
      <Search size={14} strokeWidth={1.7} className="shrink-0 text-muted" />
      <input aria-label={label} placeholder={label} value={value} spellCheck={false} onChange={(e) => set(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape' && value) { e.stopPropagation(); set(''); } }}
        className="min-w-0 flex-1 bg-transparent text-body outline-none placeholder:text-muted" />
    </label>
  );
}

// ---------------------------------------------------------------- shortcuts

function give(id: string, combo: string) {
  const next = { ...useStore.getState().settings.keys }, other = combo ? actionFor(combo) : undefined;
  if (other && other.id !== id) { next[other.id] = ''; say(`“${other.label}” had that shortcut, and now has none`); }
  if (ACTIONS.find((a) => a.id === id)!.combo === combo) delete next[id]; else next[id] = combo;
  setting({ keys: next });
}

function Shortcuts({ only }: { only?: string }) {
  const keys = useStore((s) => s.settings.keys);
  const [query, setQuery] = useState('');
  const [taking, setTaking] = useState<string | null>(null);
  useEffect(() => {
    if (!taking) return;
    const put = (combo: string) => { give(taking, combo); setTaking(null); };
    const down = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') return setTaking(null);
      if (e.key === 'Backspace' || e.key === 'Delete') return put('');
      const combo = comboOf(e);
      if (!combo) return;
      if (isFixed(combo)) return say('Those keys always do the same thing. Try others.');
      put(combo);
    };
    const away = (e: PointerEvent) => { if (!(e.target as Element).closest('[data-taking]')) setTaking(null); };
    addEventListener('keydown', down, true);
    addEventListener('pointerdown', away, true);
    return () => { removeEventListener('keydown', down, true); removeEventListener('pointerdown', away, true); };
  }, [taking, keys]);

  const q = (only ?? query).trim().toLowerCase();
  const found = ACTIONS.filter((a) => !q || `${a.label} ${a.group} ${caps(comboFor(a.id, keys)).join('')}`.toLowerCase().includes(q));
  const changed = Object.keys(keys).length > 0;
  return (
    <>
      {only === undefined && (
        <>
          <p className="mb-4 text-body leading-[18px] text-muted">Click a shortcut and press the new keys. Press {isMac ? '⌫' : 'Backspace'} instead to have none, or Esc to leave it.</p>
          <div className="mb-5 flex items-center gap-3">
            <Field label="Search shortcuts" value={query} set={setQuery} className="h-9 flex-1" />
            {changed && <Push red onClick={() => setting({ keys: {} })}>Reset all</Push>}
          </div>
        </>
      )}
      {[...new Set(found.map((a) => a.group))].map((g) => (
        <Card key={g} title={only === undefined ? g : `Shortcuts: ${g}`}>
          {found.filter((a) => a.group === g).map((a) => {
            const combo = comboFor(a.id, keys), on = taking === a.id;
            return <Row key={a.id} r={{ label: a.label, reset: keys[a.id] !== undefined ? () => give(a.id, a.combo) : undefined, control: (
              <button data-shortcut={a.id} data-taking={on || undefined} onClick={() => setTaking(a.id)}
                className={`h-7 w-[136px] shrink-0 rounded-full border bg-[var(--key)] text-body ${on ? 'border-ring text-ring' : combo ? 'border-fg/10 hover:border-fg/25' : 'border-fg/10 text-muted hover:border-fg/25'}`}>
                {on ? 'Press the keys…' : combo ? caps(combo).join(isMac ? ' ' : '+') : 'Record shortcut'}
              </button>
            ) }} />;
          })}
        </Card>
      ))}
      {only === undefined && !found.length && <p className="py-10 text-center text-body text-muted">No shortcut like that.</p>}
    </>
  );
}

// ---------------------------------------------------------------- boards

const bytes = (n: number) => (n < 1048576 ? `${Math.round(n / 1024)} KB` : n < 1073741824 ? `${(n / 1048576).toFixed(1)} MB` : `${(n / 1073741824).toFixed(2)} GB`);
export const images = (n: number) => `${n} ${n === 1 ? 'image' : 'images'}`;

function Boards() {
  const s = useStore();
  const [sort, setSort] = useState<'order' | 'name' | 'items'>('order');
  const [query, setQuery] = useState('');
  const list = useMemo(() => s.boards.map((b) => { const l = inView(s, `board:${b.id}`); return { b, n: l.length, size: l.reduce((a, i) => a + i.size, 0) }; }), [s.boards, s.items, s.members, s.prints]);
  // in the order of the sidebar, each under the one it's in
  const depth = new Map<string, number>(), order: string[] = [];
  const walk = (parent: string | null, d: number) => s.boards.filter((b) => b.parentId === parent).forEach((b: Board) => { if (depth.has(b.id)) return; depth.set(b.id, d); order.push(b.id); walk(b.id, d + 1); });
  walk(null, 0);
  const shown = list.filter((x) => x.b.name.toLowerCase().includes(query.trim().toLowerCase()));
  shown.sort((x, y) => (sort === 'name' ? x.b.name.localeCompare(y.b.name, undefined, { numeric: true }) : sort === 'items' ? y.n - x.n : order.indexOf(x.b.id) - order.indexOf(y.b.id)));
  const away = (id: string) => { for (let b: string | null | undefined = id; b; b = s.boards.find((x) => x.id === b)?.parentId) if (s.settings.archived.includes(b)) return true; return false; };
  if (!list.length) return <p className="rounded-card bg-(--s-card) shadow-(--s-edge) py-8 text-center text-body text-muted">No boards yet.</p>;
  return (
    <>
      <div className="mb-3 flex items-center gap-3">
        <Field label="Search boards" value={query} set={setQuery} className="h-9 flex-1" />
        <Choice label="Sort" value={sort} set={setSort} options={[['order', 'As in the sidebar'], ['name', 'By name'], ['items', 'Most images first']]} />
      </div>
      <Card note="An archived board stays out of the sidebar. Nothing on it is lost, and you can bring it back here.">
        {shown.map(({ b, n, size }) => (
          <div key={b.id} data-board-row={b.name} className="mx-4 flex min-h-[52px] items-center gap-2 border-t border-fg/[0.07] first:border-t-0" style={{ paddingLeft: sort === 'order' ? Math.min(5, depth.get(b.id) ?? 0) * 18 : 0 }}>
            <GalleryVerticalEnd size={17} strokeWidth={1.6} className="mr-2 shrink-0 opacity-80" />
            <div className={`min-w-0 flex-1 ${away(b.id) ? 'opacity-50' : ''}`}>
              <div className="truncate text-title font-medium">{b.name}</div>
              <div className="text-small leading-4 text-muted">{[images(n), n ? bytes(size) : '', away(b.id) ? 'archived' : ''].filter(Boolean).join(' · ')}</div>
            </div>
            <Push onClick={() => archive(b.id, !away(b.id))}>{away(b.id) ? 'Bring back' : 'Archive'}</Push>
            <Push red onClick={() => askRemoveBoard(b.id)}>Delete…</Push>
          </div>
        ))}
        {!shown.length && <p className="py-6 text-center text-body text-muted">No board like that.</p>}
      </Card>
    </>
  );
}

// ---------------------------------------------------------------- the pages

function usePages(): Page[] {
  const reading = useWords((w) => w.left);
  const st = useStore((s) => s.settings);
  const look = st.switchLook === 'words' && st.switchIcons ? 'icons' : st.switchLook;
  const accent = useStore((s) => s.accent);
  const layout = useStore((s) => s.gridLayout);
  const info = useStore((s) => s.info)!;
  const items = useStore((s) => s.items);
  const boards = useStore((s) => s.boards.length);
  const all = Object.values(items);
  const canvas = useCanvasCards();

  /** Back to how Silo comes, for what's been changed from that. */
  const back = (k: keyof Settings) => (st[k] !== DEFAULTS[k] ? () => setting({ [k]: DEFAULTS[k] }) : undefined);
  const flip = (label: string, k: { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings], hint?: string): RowDef =>
    ({ label, hint, control: <Toggle label={label} on={st[k]} set={(on) => setting({ [k]: on })} />, reset: back(k) });
  const shows = (label: string, part: string): RowDef =>
    ({ label, reset: st.hidden.includes(part) ? () => setting({ hidden: st.hidden.filter((x) => x !== part) }) : undefined, control: <Toggle label={label} on={!st.hidden.includes(part)} set={(on) => setting({ hidden: on ? st.hidden.filter((x) => x !== part) : [...st.hidden, part] })} /> });
  const pick = <K extends keyof Settings>(label: string, k: K, options: [Settings[K] & (string | number), string][], hint?: string): RowDef =>
    ({ label, hint, control: <Choice label={label} value={st[k] as Settings[K] & (string | number)} options={options} set={(v) => setting({ [k]: v })} />, reset: back(k) });

  const reset = () => useStore.setState({ confirm: { title: 'Reset every setting?', body: 'Shortcuts and colours too, and archived boards come back. Light or dark stays as it is. Your images and boards stay as they are.', action: 'Reset', run: () => { setting({ ...DEFAULTS, theme: st.theme }); setAccent('neutral'); useStore.setState({ gridLayout: 'masonry' }); } } });

  return [
    { id: 'general', label: 'General', icon: SlidersHorizontal, cards: [
      { title: 'Library', rows: [
        ...(native ? [{ label: 'Library location', hint: info.libraryPath, control: <Push onClick={() => void backend.showLibrary().catch(oops)}>{isMac ? 'Show in Finder' : 'Show folder'}</Push> }] : []),
        { label: 'Open library', hint: info.libraryName, words: 'switch new import', control: (
          <Push onClick={(e) => useStore.setState({ menu: { ...below(e, true), entries: [
            ...info.libraries.map((l) => ({ label: l.name, checked: l.path === info.libraryPath, disabled: l.missing, run: () => { if (l.path !== info.libraryPath) void switchLibrary(l.path); } })),
            { sep: true },
            { label: 'New library…', run: askNewLibrary },
            { label: 'Import a library…', run: () => void findLibrary() },
          ] } })}><span className="flex items-center gap-1">Switch<ChevronDown size={14} /></span></Push>
        ) },
      ] },
      { title: 'Opening images', rows: [
        flip('Open with one click', 'oneClick', 'Off: one click chooses an image, and two open it.'),
        pick('Size when opened', 'openAt', [['fit', 'Fill the window'], ['shrink', 'Fill only if larger'], ['actual', 'Actual size']]),
        flip('Details only when an image is open', 'infoOnlyOpen', 'Keeps the details panel away while you browse.'),
      ] },
      { title: 'Motion', rows: [
        flip('Wiggle', 'wiggle', 'Images sway a little as they move and settle.'),
        flip('Reduce motion', 'calm', 'Images go straight to their place, without gliding or wiggling.'),
      ] },
      { title: 'Library views', rows: [
        flip('Same view everywhere', 'keepMode', 'Off: each board and folder in the library remembers whether it was in Grid or Wall.'),
      ] },
      { rows: [{ label: 'Reset every setting', control: <Push red onClick={reset}>Reset…</Push> }] },
    ] },
    { id: 'appearance', label: 'Appearance', icon: Palette, cards: [
      // dark to start with, but once light is chosen, nothing offers to go back
      { rows: [{ ...pick('Theme', 'theme', [['dark', 'Dark'], ['oled', 'Super dark (OLED)'], ['light', 'Light']], 'Super dark is pure black, for OLED screens.'), reset: undefined }, { label: 'App colour', hint: 'The last one lets you pick any colour.', words: 'accent highlight theme color tint', reset: accent !== 'neutral' ? () => setAccent('neutral') : undefined, control: (
        <span className="flex items-center gap-2">
          {(Object.keys(ACCENTS) as (keyof typeof ACCENTS)[]).map((k) => <button key={k} title={ACCENTS[k].name} aria-label={ACCENTS[k].name} aria-pressed={accent === k} onClick={() => setAccent(k)} className="size-5 rounded-full" style={{ background: k === 'neutral' ? 'var(--s-ink)' : ACCENTS[k].accent, boxShadow: accent === k ? 'var(--picked)' : undefined }} />)}
          <label title="Any colour" className="relative size-5 rounded-full focus-within:outline focus-within:outline-2 focus-within:outline-offset-4 focus-within:outline-ring" style={{ background: isOwn(accent) ? accent : 'conic-gradient(#f25f5c, #f7c548, #6cc56b, #38b6c9, #5a78f0, #c063d8, #f25f5c)', boxShadow: isOwn(accent) ? 'var(--picked)' : undefined }}>
            <input type="color" aria-label="Any colour" value={isOwn(accent) ? accent : accent === 'neutral' ? '#5b7fa6' : ACCENTS[accent].accent} onChange={(e) => setAccent(e.target.value as Accent)} className="absolute inset-0 size-full cursor-pointer opacity-0" />
          </label>
        </span>
      ) }, { label: 'From an image', hint: 'Matches Silo to the colours in a picture.', words: 'theme palette photo match material', reset: st.palette.length ? () => { if (st.palette.includes(accent)) setAccent('neutral'); setting({ palette: [] }); } : undefined, control: <FromImage /> } as RowDef, ...(accent !== 'neutral' ? [flip('Tint the backgrounds', 'tint', 'Off: the colour only shows on highlights, like switches and what’s chosen.')] : []),
        { label: 'App icon', hint: `Shows ${isMac ? 'in the Dock' : 'in the taskbar'} while Silo is open. Closed, it goes back to Midnight.`, words: 'logo dock taskbar light dark midnight daylight black white', reset: back('icon'), control: (
          <span role="group" aria-label="App icon" className="flex items-center gap-2">
            {APP_ICONS.map(([id, name, src]) => <button key={id} data-app-icon={id} title={name} aria-label={name} aria-pressed={st.icon === id} onClick={() => setting({ icon: id })} className="rounded-[12px]" style={{ boxShadow: st.icon === id ? 'var(--picked)' : undefined }}><img src={src} alt="" draggable={false} className="size-11" /></button>)}
          </span>
        ) }] },
      { title: 'Images in the library', note: 'Spacing is for Grid and Wall. Names, sizes and hearts show in Grid.', rows: [
        { label: 'Grid layout', reset: layout !== 'masonry' ? () => useStore.setState({ gridLayout: 'masonry' }) : undefined, control: <Choice label="Grid layout" value={layout} set={(gridLayout) => useStore.setState({ gridLayout })} options={[['rows', 'Rows'], ['masonry', 'Columns'], ['square', 'Squares']]} /> },
        { label: 'Corner radius', words: 'rounded-[4px]', reset: back('corner'), control: <Slider label="Corner radius" value={st.corner} most={24} set={(corner) => setting({ corner })} /> },
        { label: 'Spacing', words: 'gap', reset: back('gap'), control: <Slider label="Spacing" value={st.gap} most={40} set={(gap) => setting({ gap })} /> },
        flip('Rounded corners when opened', 'roundFull'),
        flip('Backdrop behind see-through images', 'backdrop'),
        flip('Show hearts on liked images', 'likes'),
        flip('Show file names', 'names'),
        flip('Show dimensions', 'sizes'),
      ] },
      { title: 'Interface', rows: [
        { label: 'Canvas and Library switch', words: 'icons labels words dots minimal top middle', hint: 'How the switch at the top names the two halves. Minimal is one dot for the canvas and two for the library.', reset: look !== 'words' ? () => setting({ switchLook: 'words', switchIcons: false }) : undefined,
          control: <Choice label="Canvas and Library switch" value={look} set={(switchLook) => setting({ switchLook, switchIcons: false })} options={[['both', 'Icons and labels'], ['words', 'Labels'], ['icons', 'Icons'], ['dots', 'Minimal']]} /> },
        flip(`Zoom with ${isMac ? '⌘' : 'the Windows key'} and scroll`, 'scrollZoom', 'Pinching always zooms.'),
        flip('Remember scroll position', 'keepScroll', 'Coming back to a place in Grid, you are where you left off.'),
      ] },
      { title: 'Sidebar', rows: [shows('Linked folders', 'linked'), shows('Boards', 'collections'), shows('Saved searches', 'smart'), shows('Tags', 'tags'), shows('Colour tags', 'colours')] },
    ] },
    { id: 'shortcuts', label: 'Shortcuts', icon: Keyboard, body: <><Shortcuts /><CanvasKeys /></> },
    { id: 'canvas', label: 'Canvas', icon: PenTool, group: 'Canvas', cards: canvas },
    { id: 'workspaces', label: 'Workspaces', icon: LayoutDashboard, group: 'Canvas', body: <Workspaces /> },
    { id: 'collections', label: 'Boards', icon: GalleryVerticalEnd, group: 'Library', cards: [
      { title: 'Show in the sidebar', rows: [shows('Uncategorised', 'inbox'), shows('Favourites', 'favorites'), shows('Bin', 'trash')] },
    ], body: <><h3 className="mb-2 pl-1 text-body font-medium text-muted">Boards</h3><Boards /></> },
    { id: 'tags', label: 'Tags', icon: Tag, group: 'Library', body: <TagsPage /> },
    { id: 'importing', label: 'Importing', icon: ArrowDownToLine, group: 'Library', cards: [
      { title: 'Adding', rows: [pick('When you already have an image', 'duplicates', [['ask', 'Ask'], ['mine', 'Use the one I have'], ['both', 'Keep both']], 'For adding the very same file twice.'),
        { label: 'Lookalikes', words: 'duplicates same twice similar clean', hint: 'The same picture more than once, in another size or quality.', control: <Push onClick={() => { configure(null); void findLookalikes(); }}>Find…</Push> }] },
      ...(canRead() ? [{ title: 'Searching', rows: [flip('Find pictures by the words in them', 'readWords', reading ? `Reading what’s written in your pictures: ${reading} to go.` : 'Your computer reads them by itself. Nothing leaves it.')] }] : []),
      ...(inStores() ? [{ title: 'Silo Web Clipper', note: 'Clip colours, text, images and fonts from any website onto your canvas.', rows: [{ label: 'Browser extension', control: <StoreButtons /> }] }] : []),
      { title: 'Deleting', rows: [
        flip('Ask before moving to the Bin', 'askTrash'),
        { label: 'Deleting an image on a board', reset: back('offBoard'), control: <Choice label="Deleting an image on a board" value={st.offBoard ? 'off' : 'trash'} options={[['off', 'Takes it off the board'], ['trash', 'Moves it to the Bin']]} set={(v) => setting({ offBoard: v === 'off' })} /> },
        ...(native ? [flip('Deleting for good deletes originals too', 'binOriginals', 'When the Bin is emptied, images from linked folders have their original files moved to your computer’s Bin as well, not only out of Silo.')] : []),
        pick('Empty the Bin by itself', 'purge', [[0, 'Never'], [7, 'After 7 days'], [30, 'After 30 days'], [90, 'After 90 days']], 'Checked each time a library opens. What it deletes is gone for good.'),
      ] },
    ] },
    { id: 'media', label: 'Media', icon: Image, group: 'Library', cards: [
      { title: 'GIFs and videos', note: `In the library's Grid and Wall. Videos play without sound until you open them.${native ? '' : ' In this preview GIFs always play in Grid.'}`, rows: [pick('Play by themselves', 'gifs', [['hover', 'Under the mouse'], ['always', 'Always, in Grid'], ['never', 'Never']])] },
    ] },
    { id: 'mcp', label: 'MCP', icon: Plug, group: 'Silo', body: <AssistantsPage /> },
    { id: 'about', label: 'About', icon: Info, group: 'Silo', cards: [
      { rows: [
        { label: 'Version', words: 'update new latest upgrade', control: <span className="flex items-center gap-2.5"><span className="text-body text-muted">Silo {version}</span>{native && <Push onClick={() => void checkUpdates(true)}>Check for updates</Push>}</span> },
        ...(native ? [flip('Look for new versions automatically', 'updates', 'Asks GitHub when Silo opens, and offers a new version when there is one.')] : []),
        { label: 'Tutorial', words: 'tour help how', hint: 'A quick look at the canvas, then the library.', control: <Push onClick={() => startTour()}>Start</Push> },
        { label: 'Library', control: <span className="truncate text-body text-muted">{info.libraryName}</span> },
        { label: 'In this library', control: <span className="text-body text-muted">{images(all.filter((i) => !i.trashed && !i.missing).length)}, {boards} {boards === 1 ? 'board' : 'boards'}</span> },
        { label: 'Size of its images', control: <span className="text-body text-muted">{bytes(all.reduce((a, i) => a + i.size, 0))}</span> },
      ], note: 'Everything stays on your computer.' },
    ], body: <p data-made className="pt-3 text-center text-body text-muted">Made for the love<span className="text-danger">♥︎</span></p> },
  ];
}

// ---------------------------------------------------------------- the window

export function SettingsWindow() {
  const page = useStore((s) => s.configuring);
  return page && <Window at={page} />;
}

function Window({ at }: { at: string }) {
  const pages = usePages();
  const busy = useStore((s) => !!s.confirm || !!s.menu);
  const [query, setQuery] = useState('');
  const body = useRef<HTMLDivElement>(null);
  const page = pages.find((p) => p.id === at) ?? pages[0];
  useEffect(() => { body.current?.scrollTo(0, 0); }, [at, query]);
  useEffect(() => {
    if (busy) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') configure(null); };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [busy]);

  const q = query.trim().toLowerCase();
  const has = (p: Page, c: CardDef, r: RowDef) => `${r.label} ${r.hint ?? ''} ${r.words ?? ''} ${c.title ?? ''} ${p.label}`.toLowerCase().includes(q);
  const found = q ? pages.flatMap((p) => (p.cards ?? []).map((c) => ({ key: `${p.id}|${c.title}`, title: [p.label, c.title].filter(Boolean).join(': '), rows: c.rows.filter((r) => has(p, c, r)) })).filter((c) => c.rows.length)) : [];
  const keyed = q.length > 1 && ACTIONS.some((a) => `${a.label} ${a.group}`.toLowerCase().includes(q));
  let group: string | undefined;

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-(--s-veil)" onPointerDown={(e) => e.target === e.currentTarget && configure(null)}>
      <div data-settings={page.id} role="dialog" aria-label="Settings" className="pop flex overflow-hidden rounded-dialog shadow-(--s-window)" style={{ width: 'min(860px, 94vw)', height: 'min(720px, 86vh)' }}>
        <nav className="flex w-[190px] shrink-0 flex-col bg-(--s-panel) px-3 pb-3 pt-4">
          <Field label="Search settings" value={query} set={setQuery} className="mb-3 h-9 shrink-0" />
          {pages.map((p) => {
            const head = p.group !== group ? p.group : undefined;
            group = p.group;
            const on = !q && p === page;
            return (
              <div key={p.id}>
                {head && <div className="mb-1 mt-5 px-2.5 text-small font-medium text-(--s-muted)">{head}</div>}
                <button data-page={p.id} aria-current={on || undefined} onClick={() => { setQuery(''); configure(p.id); }} className={`flex h-9 w-full items-center gap-2.5 rounded-full px-2.5 text-title ${on ? 'bg-(--s-on) font-medium text-(--s-on-ink)' : 'text-(--s-soft) hover:bg-(--s-shade)/[0.08] hover:text-(--s-ink)'}`}>
                  <p.icon size={17} strokeWidth={1.6} className="shrink-0" />{p.label}
                </button>
              </div>
            );
          })}
          <button data-hud-version onClick={() => { setQuery(''); configure('about'); }} className="mt-auto self-start px-2.5 pt-3 text-small text-[var(--faint)] hover:text-fg">Silo {version}</button>
        </nav>
        <div className="relative min-w-0 flex-1 bg-(--s-paper)">
          <button title="Close (Esc)" aria-label="Close" onClick={() => configure(null)} className="absolute right-4 top-4 z-10 grid size-8 place-items-center rounded-full text-(--s-muted) hover:bg-(--s-shade)/[0.08] hover:text-(--s-ink)"><X size={16} strokeWidth={1.7} /></button>
          <div ref={body} className="scroll h-full overflow-y-auto px-9 pb-9 pt-8">
            <h2 className="mb-6 text-display font-semibold tracking-[-0.01em]">{q ? 'Results' : page.label}</h2>
            {q ? (
              <>
                {found.map((c) => <Card key={c.key} title={c.title}>{c.rows.map((r) => <Row key={r.label} r={r} />)}</Card>)}
                {keyed && <Shortcuts only={q} />}
                {!found.length && !keyed && <p className="py-10 text-center text-body text-muted">Nothing in Settings matches.</p>}
              </>
            ) : (
              <>
                {page.cards?.map((c, n) => <Card key={n} title={c.title} note={c.note}>{c.rows.map((r) => <Row key={r.label} r={r} />)}</Card>)}
                {page.body}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
