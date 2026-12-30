/** The numbers that shape how the app feels; Settings changes a few of them.
 * MECHANICS.md lists where each one comes from. */
export const RULES = {
  snapDistance: 24, // px on screen: closer than this, a pile draws an image in
  detachDistance: 60, // px on screen: further than this, it lets go
  fastPull: 1.8, // px per ms: a quick tug lets go sooner
  magnet: 0.3, // how far a held image leans towards its slot in the pile…
  magnetMax: 36, // …but never more px on screen than this
  pileWait: 45, // ms a pile waits before it makes room, so passing over one doesn't stir it
  pileStick: 24, // px a new slot has to be nearer before the pile swaps to it
  glideSpring: 24, // images on the canvas gliding to their places: there in about a quarter of a second
  gridSpring: 10, // the same in Grid, gentler
  handSpring: 28, // a held image leaning, lifting and settling
  wigglePer: 0.000016, // what's moving leans this much (radians) per px a second…
  wiggleMost: 0.012, // …but never more than this…
  wiggleGrid: 0.008, // …or this in Grid…
  wiggleEdge: 2.5, // …or than moves its ends by this many px
  wiggleSpring: 19, // how quickly it sways: about three times a second
  wiggleFade: 0.32, // and how soon that dies out: after a sway or two
  zoomMs: 80, // how softly zooming follows the wheel
  previewMs: 300, // an image flying out to full screen
  flyMost: 160, // at most this many of the others fly out of its way…
  flyFar: 0.4, // …this share of the window's longer side
  pileWidth: 570, // a small pile's rows are at least this wide
  zoomMin: 0.1,
  zoomMax: 4,
  originalAbove: 1.2, // zoom past which the full-size picture is drawn
  glideMs: 150, // ease-out glide when a pan is let go
  itemHeight: 156,
  itemGap: 14,
  itemMaxWidth: 720,
  corner: 8, // px on screen an image's corners are rounded at 100%…
  wallCorner: 6, // …on the endless wall…
  fullCorner: 10, // …and in full screen
  cornerEase: 0.15, // zooming in makes them only a little smaller: about 6.5 px at 4x
  cornerMost: 0.05, // never more than this share of the image
  cornerMicro: 0.045, // …and the share of the smallest copies, seen from far away
  hoverGrow: 0.012, // an image under the mouse: this much bigger on every side, and nothing else
  // clusters on the canvas: loose enough to swing past their place and settle
  clusterSpring: 15, // what's left behind, or makes room: there in about a quarter of a second, still in half
  clusterFade: 0.6, // …going about a tenth too far first
  clusterHand: 19, // what's held, sliding together in the hand
  clusterHandFade: 0.68,
  clusterTilt: 0.022, // the most any of them leans as it goes, in radians
  clusterShape: 1.25, // the shape a cluster is best in: its width against its height
  tear: 34, // pulled this many px, a thing comes loose from its cluster
  tearRest: 130, // …and doesn't go back into it until the hand has slowed down for this long, in ms, or been away
  strain: 0.24, // before it tears loose, the rest gives this much of the way with the hand…
  strainMax: 13, // …and at most this many px
  strainReach: 170, // …less the further away, about half of it at this distance
  kick: 420, // how hard what's left recoils, px a second
  kickReach: 420,
  hoverSpring: 22,
  wallRow: 198,
  wallGap: 14,
  gridGap: 14,
  gridCorner: 7, // px an image's corners are rounded at in Grid
  wallZoomMin: 1, // as far out as the endless wall goes
  gridRow: 103,
  gridMin: 40,
  gridMax: 480,
  previewFill: 0.92, // share of the window a full-screen image fills
  previewZoomMax: 8,
  fontMin: 12,
  fontMax: 72,
  h1: 40,
  h2: 28,
  body: 16,
  canvasKeepVisible: 160, // px of the board that always stay reachable in Canvas
  undoSteps: 100,
};

/** The library's side: a rail of buttons, and the panel one of them opens beside it. Both with the room round them. */
export const RAIL = 80;
export const PANEL = 264;
/** Both float over the images, which start at the window's edge. Only what's fitted into the window keeps clear of the rail. */
export const sideOf = (s: { sidebar: boolean }) => (s.sidebar ? RAIL : 0);
export const SIDEBAR_EDGE = 6; // px from the window's edge where a hidden sidebar comes out
export const MENU_EDGE = 16; // px from the top, or the bottom, where the menus come out in zen mode: a little before the Mac's own menu bar and Dock do
export const MENU_CORNER = { w: 260, h: 64 }; // and the bottom right corner, where that menu is
export const SIDEBAR_LINGER = 300; // ms it stays once the mouse is clear of it
export const INSPECTOR = 280;

export const SWATCHES = ['#ffffff', '#9a9ca3', '#3a3b40', '#ff5a52', '#ff9330', '#f5c84c', '#4cc38a', '#3bb8c4', '#4d8dff', '#a779f2'];
