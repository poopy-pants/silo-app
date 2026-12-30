/** Settings for the canvas: how it starts, what new things look like, the workspaces, and its keys. */
import { useEffect, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useStore } from '../store';
import { NOTE_COLORS, GG } from '../studio/model';
import { askNewWorkspace } from '../studio/NewWorkspace';
import { dotOf, CANVAS_DEFAULTS, enter, newWorkspace, removeWorkspace, renameWorkspace, rootOf, setCanvas, showStudio, toggleDocked, toggleDrawer, toggleMagnet, useStudio, workspaces } from '../studio/state';
import { goBackTo, keepAtMost, lookForVersions, useVersions, when } from '../studio/versions';
import { Card, Choice, Push, Row, Slider, Toggle, type RowDef } from './Settings';
import { isMac } from './bits';

const mod = isMac ? '⌘' : 'Ctrl+';

/** The rows of Settings › Canvas, as cards. */
export function useCanvasCards(): { title?: string; note?: string; rows: RowDef[] }[] {
  const s = useStudio(useShallow((x) => ({ c: x.canvas, magnet: x.magnet, drawer: x.drawer, docked: x.docked })));
  const c = s.c;
  const back = <K extends keyof typeof c>(k: K) => (c[k] !== CANVAS_DEFAULTS[k] ? () => setCanvas({ [k]: CANVAS_DEFAULTS[k] }) : undefined);
  return [
    { title: 'Opening Silo', rows: [
      { label: 'Opens on', words: 'start canvas library', reset: back('opensOn'), control: <Choice label="Opens on" value={c.opensOn} set={(opensOn) => setCanvas({ opensOn })} options={[['last', 'Where I left off'], ['canvas', 'The canvas'], ['library', 'The library']]} /> },
      { label: 'Library at the side of the canvas', hint: `To drag pictures from. Press I on the canvas to show or hide it.`, control: <Toggle label="Library at the side" on={s.drawer} set={(on) => toggleDrawer(on)} /> },
    ] },
    { title: 'Working', rows: [
      { label: 'Magnet', hint: `Things line up with each other as you move them. M or ${mod}U turns it on or off.`, words: 'snap align', control: <Toggle label="Magnet" on={s.magnet} set={(on) => { if (on !== s.magnet) toggleMagnet(); }} /> },
      { label: 'Clusters on by default', hint: 'Things close together hold together: pull one out and the rest close up. The button beside the magnet, or ⇧M, switches it any time.', words: 'cluster magnetic piles group blob settle start', reset: back('startClusters'), control: <Toggle label="Clusters on by default" on={c.startClusters} set={(startClusters) => { setCanvas({ startClusters }); useStudio.setState({ clusters: startClusters }); }} /> },
      { label: 'Write documents at the side', hint: 'Off: a document opens in the middle, over the canvas.', words: 'docked panel', control: <Toggle label="Write documents at the side" on={s.docked} set={(on) => toggleDocked(on)} /> },
    ] },
    { title: 'Look', rows: [
      { label: 'Corners', hint: 'Notes, cards, pictures, grids and frames. All the way left is square.', words: 'radius rounded square round sharp', reset: back('corners'), control: <Slider label="Corners" value={c.corners} most={24} set={(corners) => setCanvas({ corners })} /> },
    ], note: 'A grid can have corners of its own, from its Layout button.' },
    { title: 'New things', rows: [
      { label: 'Colour of new notes', words: 'sticky note', reset: back('noteColor'), control: (
        <span className="flex gap-2">
          {NOTE_COLORS.map((n, i) => <button key={n} title={n} aria-label={`Notes in ${n}`} aria-pressed={c.noteColor === n} onClick={() => setCanvas({ noteColor: n })} className="size-5 rounded-full" style={{ background: `var(--s-note-${i})`, boxShadow: c.noteColor === n ? '0 0 0 2px var(--card), 0 0 0 4px var(--ring)' : 'inset 0 0 0 1px rgb(0 0 0 / .15)' }} />)}
        </span>
      ) },
      { label: 'Pictures on link cards', hint: 'A new link shows the picture and title its website offers. Silo visits the page to get them.', words: 'link thumbnail website preview image card', reset: back('linkPics'), control: <Toggle label="Pictures on link cards" on={c.linkPics} set={(linkPics) => setCanvas({ linkPics })} /> },
      { label: 'Spacing in new grids', words: 'gap grid', reset: back('gridGap'), control: <Slider label="Spacing in new grids" value={c.gridGap} most={24} set={(gridGap) => setCanvas({ gridGap })} /> },
    ], note: `A grid you already have keeps its own spacing; change that on the grid itself. New grids start at ${GG} pt spacing.` },
  ];
}

/** Settings › Workspaces: each one, to open, rename or delete. */
export function Workspaces() {
  const doc = useStudio((x) => x.doc), space = useStudio((x) => x.space);
  const all = workspaces(doc), here = rootOf(doc, space);
  const count = (id: string) => Object.values(doc.els).filter((e) => e.kind !== 'arrow' && rootOf(doc, e.space) === id).length;
  const ask = (title: string, input: string, action: string, run: (t: string) => void, body = '') => useStore.setState({ confirm: { title, body, action, input, run: (t) => run(t ?? '') } });
  return (
    <>
      <Card note="Each workspace is a canvas of its own, with its own folders. Switch between them from the name at the top left of the canvas.">
        {all.map((w) => (
          <div key={w.id} data-workspace={w.name} className="mx-4 flex min-h-[52px] items-center gap-2 border-t border-fg/[0.07] first:border-t-0">
            <span className="ml-1 mr-2.5 size-2.5 shrink-0 rounded-full" style={{ background: dotOf(doc, w.id) }} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-title font-medium">{w.name}{w.id === here && <span className="ml-2 text-small font-normal text-muted">open now</span>}</div>
              <div className="text-small leading-4 text-muted">{count(w.id)} {count(w.id) === 1 ? 'thing' : 'things'} on it</div>
            </div>
            <Push onClick={() => { if (w.id !== here) enter(w.id); useStore.setState({ configuring: null, preview: null }); showStudio(true); }}>Open</Push>
            <Push onClick={() => ask('Rename workspace', w.name, 'Rename', (t) => renameWorkspace(w.id, t))}>Rename…</Push>
            {all.length > 1 && <Push red onClick={() => useStore.setState({ confirm: { title: `Delete “${w.name}”?`, body: 'Everything on it goes too, with its folders. Pictures stay in your library. You can undo this on the canvas.', action: 'Delete', run: () => removeWorkspace(w.id) } })}>Delete…</Push>}
          </div>
        ))}
      </Card>
      <Push onClick={() => askNewWorkspace()}>New workspace…</Push>
      <Versions />
    </>
  );
}

/** What the canvas was like before, to go back to. */
function Versions() {
  const list = useVersions((s) => s.list), most = useStudio((s) => s.canvas.versions), [all, setAll] = useState(false);
  const bytes = (list ?? []).reduce((n, v) => n + v.size, 0), big = bytes > 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1000))} KB`;
  useEffect(() => { void lookForVersions(); }, []);
  const shown = (list ?? []).slice(0, all ? 200 : 5);
  return (
    <div className="mt-6" data-versions>
      <Card title="Earlier versions" note="Silo keeps a copy of your canvas about once an hour while you work: plenty from today, fewer the further back you go, and none older than a month. When it’s full, older ones make room. They’re in the library’s own folder.">
        <Row r={{ label: 'Keep at most', hint: list?.length ? `${list.length} now, ${big} in all.` : undefined, control: <Choice label="Keep at most" value={most} set={keepAtMost} options={[10, 20, 30, 50].map((n) => [n, `${n} versions`] as [number, string])} /> }} />
        {!shown.length && <p className="px-5 py-4 text-body text-muted">{list ? 'None yet. The first one is kept after a while of working.' : 'Looking…'}</p>}
        {shown.map((v) => (
          <div key={v.at} className="mx-4 flex min-h-[46px] items-center gap-2 border-t border-fg/[0.07] first:border-t-0">
            <span className="flex-1 text-title font-medium">{when(v.at)}</span>
            <Push onClick={() => void goBackTo(v.at)}>Go back…</Push>
          </div>
        ))}
      </Card>
      {!all && (list?.length ?? 0) > 5 && <Push onClick={() => setAll(true)}>Show all {list!.length}</Push>}
    </div>
  );
}

/** The canvas's own keys, which stay as they are. */
const CANVAS_KEYS: [string, string][] = [
  ['V', 'Select'], ['N', 'Note'], ['T', 'Text'], ['F', 'Folder'], ['D', 'Document'], ['G', 'Grid'], ['L', 'To-do list'], ['C', 'Arrow'], ['B', 'Pen, highlighter and eraser'], ['A', 'Frame'], ['Q', 'Quote'], ['K', 'Link (or paste a web address)'], ['S', 'Colour swatch (or paste a hex code)'],
  ['P', 'Pictures from your computer'], ['I', 'Library at the side'], [`M or ${mod}U`, 'Magnet on or off'], ['⇧M', 'Clusters on or off'], [isMac ? '⌥ drag' : 'Alt-drag', 'Drag a copy, and leave the thing where it is'], [isMac ? '⌘ drag' : 'Ctrl-drag', 'With Clusters on: move the whole cluster'], [isMac ? '⌘ while dragging' : 'Ctrl while dragging', 'Put it down just there, on top of others too'], ['Enter', 'Open or edit what’s chosen'], ['U', 'Up out of a folder'], ['O', 'Everything in the workspace, side by side'],
  [`${mod}X`, 'Cut'], [`${mod}C`, 'Copy'], [`${mod}V`, 'Paste'], [`${mod}D`, 'Duplicate'], [`${mod}G`, 'Group what’s chosen'], [`⇧${mod}G`, 'Ungroup'], [`${mod}A`, 'Choose everything'], [`${mod}F`, 'Find'], [`${mod}0`, 'Fit everything on screen'], ['Arrows', 'Nudge (with ⇧, further)'], ['Esc', 'Put the tool down, or choose nothing'],
];
export function CanvasKeys() {
  return (
    <Card title="On the canvas" note="These keys belong to the canvas and can't be changed.">
      {CANVAS_KEYS.map(([k, label]) => <Row key={k + label} r={{ label, control: <span className="grid h-7 min-w-[64px] place-items-center rounded-full border border-fg/10 bg-[var(--key)] px-2 text-body text-muted">{k}</span> }} />)}
    </Card>
  );
}
