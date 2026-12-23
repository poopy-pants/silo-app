export interface Item {
  id: string;
  name: string;
  path: string;
  ext: string;
  w: number;
  h: number;
  size: number;
  storage: 'copied' | 'linked';
  folderId: string | null;
  favorite: boolean;
  trashed: boolean;
  notes: string;
  tags: string[];
  colors: string[];
  addedAt: number;
  sourceUrl: string;
  /** the part of the original that's kept, as shares of it: 'x,y,w,h'. Empty: all of it. */
  crop?: string;
  /** its file can't be found right now */
  missing?: boolean;
  /** of a PDF, the page that shows */
  page?: number;
  /** how many it has; 0 until a PDF or video has been given a picture to show */
  pages?: number;
  /** of a video, in seconds */
  duration?: number;
  /** a video that plays from the web, 'youtube:<its id>'; the file is a picture of it */
  embed?: string;
  /** who made it, where it's from, what it's for: written by the person */
  author?: string;
  location?: string;
  context?: string;
  /** what's written in it; none until it's been read */
  words?: string | null;
}

export interface Board { id: string; parentId: string | null; name: string; sort: number }
export interface Placed { itemId: string; x: number; y: number; w: number; h: number; z: number;
  /** 'sub-board': only here because it's on a board inside this one */
  groupId?: string | null }
export interface TextNode {
  id: string; x: number; y: number; text: string;
  size: number; bold: boolean; italic: boolean; color: string; z: number;
}
export interface Folder { id: string; path: string; name: string }
/** `tag`: how it was while there could be only one */
export interface SmartFilter { query: string; kind: Kind; tag?: string | null; tags?: string[]; terms?: string[]; anyTag?: boolean; without?: string[] }
export interface Smart { id: string; name: string; filter: SmartFilter }

/** Everything placed on one board. */
export interface Doc {
  items: Record<string, Placed>;
  texts: Record<string, TextNode>;
}

export type Mode = 'grid' | 'canvas' | 'infinity';
export type Tool = 'select' | 'text';
export type Kind = 'all' | 'images' | 'gifs' | 'videos' | 'pdfs' | 'square' | 'liked' | 'untagged' | 'missing';
/** `manual`: the person's own order, which without any is the order they were added in */
export type Sort = 'manual' | 'added' | 'newest' | 'name' | 'size' | 'shuffle';
export type GridLayout = 'rows' | 'masonry' | 'square';

export interface Rect { x: number; y: number; w: number; h: number }

type Keyed<T> = T & { boardId: string };
export interface Data {
  items: Item[];
  boards: Board[];
  boardItems: Keyed<Placed>[];
  texts: Keyed<TextNode>[];
  folders: Folder[];
  smart: Smart[];
  /** the person's own order in Grid, for each place that has one */
  orders?: Record<string, string[]>;
}
/** One of the libraries to switch between. */
export interface Shelved { path: string; name: string; missing: boolean }
export interface Init {
  libraryPath: string;
  libraryName: string;
  libraries: Shelved[];
  platform: string;
  mode: 'normal' | 'screenshot' | 'selftest';
  view: string | null;
  fresh: boolean;
  data: Data;
  /** where YouTube videos play from, on this computer */
  player?: number;
}
export interface SelfTest { version: 1; steps: { step: string; passed: boolean; detail: string }[] }
