import { moreLike } from '../alike';
import { Settings, Images, Eye, FolderInput, FolderOpen, FolderPlus, FolderSearch, FolderSymlink, GalleryHorizontal, GalleryVerticalEnd, Globe, Heart, HeartOff, ImagePlus, Palette, PencilLine, Plus, Sparkles, Tag, Trash2, Undo2, X } from '../icons';
import { backend, native } from '../backend';
import { addToBoard, autoTag, boardIdOf, canAutoTag, configure, createLibrary, createLibraryIn, deleteForever, emptyTrash, findFile, findLibrary, importing, importWeb, inView, linkFolder, newBoard, openImage, removeSelected, say, setFavorite, setView, switchLibrary, takeOffBoard, trash, useStore, type MenuEntry, type MenuState } from '../store';
import { addresses } from '../incoming';
import { isMac } from './bits';
import { themeFrom } from './Theme';
import { BoardMenu, TagMenu } from './tags';

const open = (menu: MenuState) => useStore.setState({ menu });
export const revealLabel = isMac ? 'Reveal in Finder' : /Win/.test(navigator.userAgent) ? 'Reveal in Explorer' : 'Show in file manager';

function trashEntries(): MenuEntry[] {
  const n = inView(useStore.getState(), 'trash').length;
  return [
    ...(n ? [{ label: 'Put everything back', icon: Undo2, run: () => trash(inView(useStore.getState(), 'trash').map((i) => i.id), false) }] : []),
    { label: n ? 'Empty Bin…' : 'The Bin is empty', icon: Trash2, danger: n > 0, disabled: !n, run: emptyTrash },
  ];
}
export const openTrashMenu = (x: number, y: number) => open({ x, y, entries: trashEntries() });
/** The box for tagging these, in the middle of the window. */
export const openTags = (ids: string[]) => open({ x: innerWidth / 2 - 118, y: innerHeight * 0.3, entries: [], panel: () => <TagMenu ids={ids} /> });

/** For the selected pictures, or for the ones named. */
export function openItemMenu(x: number, y: number, chosen = useStore.getState().selection) {
  const s = useStore.getState();
  const ids = chosen.filter((id) => s.items[id]);
  const board = boardIdOf(s.view);
  if (!ids.length) return open({ x, y, entries: [{ label: 'Delete', icon: Trash2, danger: true, run: () => removeSelected() }] });
  if (s.view === 'trash') {
    return open({ x, y, entries: [
      { label: 'Put back', icon: Undo2, run: () => trash(ids, false) },
      { label: 'Delete for good…', icon: Trash2, danger: true, run: () => deleteForever(ids) },
      { sep: true },
      ...trashEntries(),
    ] });
  }
  const liked = ids.every((id) => s.items[id].favorite);
  const lost = ids.length === 1 && s.items[ids[0]].missing;
  const entries: MenuEntry[] = [
    ...(lost ? [{ label: 'Find missing file…', icon: FolderSearch, run: () => void findFile(ids[0]) }, { sep: true }] : []),
    { label: 'Open full screen', icon: Eye, run: () => openImage(ids[0]) },
    { label: liked ? 'Remove from favourites' : 'Add to favourites', icon: liked ? HeartOff : Heart, run: () => setFavorite(ids, !liked) },
    ...(ids.length === 1 && !lost ? [{ label: 'More like this', icon: Images, run: () => void moreLike(ids[0]) }] : []),
    { label: 'Add tag', icon: Tag, panel: () => <TagMenu ids={ids} /> },
    ...(canAutoTag() ? [{ label: 'Tag automatically', icon: Sparkles, run: () => void autoTag(ids) }] : []),
    ...(ids.length === 1 && !lost ? [{ label: 'Colour Silo to match', icon: Palette, run: () => void themeFrom(s.items[ids[0]]) }] : []),
    ...(native && ids.length === 1 && !lost ? [{ label: revealLabel, icon: FolderOpen, run: () => void backend.reveal(ids[0]) }] : []),
    { sep: true },
    ...boardEntries(ids, board),
    { label: 'Add to new board', icon: Plus, run: () => { const b = newBoard(); addToBoard(ids, b.id); useStore.setState({ renaming: `board:${b.id}` }); } },
  ];
  entries.push({ sep: true });
  if (board) entries.push({ label: 'Remove from board', icon: X, run: () => removeSelected(ids, true) });
  entries.push({ label: 'Move to Bin', icon: Trash2, danger: true, run: () => trash(ids) });
  open({ x, y, entries: entries.filter((e, n, l) => !(e.sep && l[n + 1]?.sep)) });
}

/** Up to five boards: each one, those they're on first. More: one that opens a box to find them in. */
function boardEntries(ids: string[], board: string | null): MenuEntry[] {
  const s = useStore.getState(), shelf = s.boards.filter((b) => !s.settings.archived.includes(b.id));
  if (shelf.length > 5) return [{ label: 'Add to board', icon: GalleryVerticalEnd, panel: () => <BoardMenu ids={ids} /> }];
  const on = (b: string) => ids.every((id) => s.members[b]?.includes(id));
  return shelf.filter((b) => b.id !== board).sort((a, b) => +on(b.id) - +on(a.id))
    .map((b) => (on(b.id) ? { label: `Take off ${b.name}`, icon: X, run: () => takeOffBoard(ids, b.id) } : { label: `Add to ${b.name}`, icon: GalleryVerticalEnd, run: () => addToBoard(ids, b.id) }));
}

/** The boards these could go on, and a new one. */
export function openBoardsMenu(ids: string[], at: { x: number; y: number }) {
  const s = useStore.getState();
  if (s.boards.filter((b) => !s.settings.archived.includes(b.id)).length > 5) return open({ ...at, entries: [], panel: () => <BoardMenu ids={ids} /> });
  open({ ...at, entries: [
    ...s.boards.filter((b) => !s.settings.archived.includes(b.id) && !ids.every((id) => s.members[b.id]?.includes(id))).map((b) => ({ label: b.name, icon: GalleryVerticalEnd, run: () => addToBoard(ids, b.id) })),
    { sep: true },
    { label: 'New board', icon: Plus, run: () => { const b = newBoard(); addToBoard(ids, b.id); useStore.setState({ renaming: `board:${b.id}` }); } },
  ].filter((e, n) => !('sep' in e && !n)) as MenuEntry[] });
}

export function importEntries(): MenuEntry[] {
  return [
    { label: 'Import files…', icon: ImagePlus, run: () => void importing(backend.pickImages()) },
    { label: 'From a web address…', icon: Globe, run: askAddress },
    { label: 'Copy in a folder…', icon: FolderInput, run: () => void importing(backend.pickFolder()) },
    ...(native ? [{ label: 'Link a folder…', icon: FolderSymlink, run: () => void linkFolder() }] : []),
  ];
}
export function openAddMenu(at: Omit<MenuState, 'entries'>) {
  open({ ...at, entries: [
    ...importEntries(),
    { sep: true },
    { label: 'New board', icon: GalleryVerticalEnd, run: () => { const b = newBoard(); setView(`board:${b.id}`); useStore.setState({ renaming: `board:${b.id}` }); } },
  ] });
}

export const askNewLibrary = () => useStore.setState({ confirm: {
  title: 'New library',
  body: 'It starts empty, with its own images, boards and canvas. Keep it with your other libraries, or choose a folder, like iCloud Drive or Dropbox, to have it on every computer you use.',
  action: 'Create', input: '', hint: 'Name', cancel: 'Choose a folder…', close: true,
  run: (v) => { if (v?.trim()) void createLibrary(v); },
  no: (v) => { if (v?.trim()) void createLibraryIn(v); else say('Give the library a name first.'); },
} });
const askAddress = () => useStore.setState({ confirm: {
  title: 'Add from the web', body: 'Paste the address of an image, or of a page about one.', action: 'Add', input: '', hint: 'https://',
  run: (v) => {
    const { groups } = addresses({ html: '', uri: '', text: v ?? '' });
    if (groups.length) void importWeb(groups); else say("That isn't a web address.");
  },
} });

export function openLibraryMenu(at: Omit<MenuState, 'entries'>) {
  const { info } = useStore.getState();
  const libs = info?.libraries ?? [];
  open({ ...at, entries: [
    ...libs.map((l) => ({
      label: l.missing ? `${l.name} (can't be found)` : l.name, icon: GalleryHorizontal, checked: l.path === info!.libraryPath, disabled: l.missing,
      run: () => { if (l.path !== info!.libraryPath) void switchLibrary(l.path); },
    })),
    { sep: true },
    { label: 'New library…', icon: FolderPlus, run: askNewLibrary },
    { label: 'Import a library…', icon: FolderInput, run: () => void findLibrary() },
    { label: 'Edit libraries…', icon: PencilLine, run: () => useStore.setState({ managing: true }) },
    { sep: true },
    { label: 'Settings', icon: Settings, run: () => configure('general') },
  ] });
}
