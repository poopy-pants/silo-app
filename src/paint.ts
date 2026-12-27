/** Drawing shared by the board and the endless wall. */
import { HEART } from './icons';
import { getImage, tierFor } from './images';
import { clock, isPdf, isVideo, tubeOf } from './poster';
import { FONT } from './geometry';
import { look } from './look';
import { RULES } from './rules';
import type { Item } from './types';

type Pen = CanvasRenderingContext2D;

/** How round a picture's corners are, in board units. A little less on screen the closer you zoom in, but never sharp. */
export const cornerAt = (px: number, w: number, h: number, k: number) => Math.min(px / k ** (1 + RULES.cornerEase), Math.min(w, h) * RULES.cornerMost);

/** `r`: how round the corners are. */
export function paintTile(c: Pen, item: Item, x: number, y: number, w: number, h: number, k: number, r = 0) {
  const tier = tierFor(item, w, k), img = getImage(item.id, tier);
  // rounding too small to see isn't worth the work, and the smallest copies come rounded
  const round = r * k >= 1 && tier !== 'micro';
  if (round) {
    c.save();
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    c.clip();
  }
  if (img && img.width) c.drawImage(img, x, y, w, h);
  else {
    c.fillStyle = item.colors[0] ?? '#333';
    c.fillRect(x, y, w, h);
  }
  if (round) c.restore();
  if (item.missing) { if (w * k >= 28 && h * k >= 28) paintLost(c, x, y, k); }
  else if ((isPdf(item) || isVideo(item) || tubeOf(item)) && w * k >= 62 && h * k >= 40) paintBadge(c, item, x, y, k);
}

/** An orange dot: its file isn't there any more. */
function paintLost(c: Pen, x: number, y: number, k: number) {
  c.beginPath();
  c.arc(x + 13 / k, y + 13 / k, 6.5 / k, 0, Math.PI * 2);
  c.fillStyle = 'rgba(12,12,13,.35)';
  c.fill();
  c.beginPath();
  c.arc(x + 13 / k, y + 13 / k, 5 / k, 0, Math.PI * 2);
  c.fillStyle = '#ff8a1f';
  c.fill();
}

let heart: Path2D | null = null;
/** How big a heart's round ground is, and how far from the picture's corner. */
export const HEART_AT = { size: 30, in: 8 };
/** That it's liked, at the top right: always the same size on screen, and in the same place as the button under the mouse. */
export function paintHeart(c: Pen, x: number, y: number, w: number, k: number) {
  if (w * k < 56) return;
  const r = HEART_AT.size / 2;
  c.save();
  c.translate(x + w, y);
  c.scale(1 / k, 1 / k);
  c.translate(-HEART_AT.in - r, HEART_AT.in + r);
  c.fillStyle = 'rgba(0,0,0,.6)';
  c.beginPath();
  c.arc(0, 0, r, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#fff';
  c.scale(18 / 960, 18 / 960);
  c.translate(-480, 480);
  c.fill((heart ??= new Path2D(HEART)));
  c.restore();
}

/** What says that it's a PDF or a video: always the same size on screen. */
function paintBadge(c: Pen, item: Item, x: number, y: number, k: number) {
  const pdf = isPdf(item), text = pdf ? String(item.pages || '') : item.duration ? clock(item.duration) : '';
  c.save();
  c.translate(x, y);
  c.scale(1 / k, 1 / k);
  c.font = `600 10.5px ${FONT}`;
  const tw = text ? c.measureText(text).width : 0, icon = text ? 12 : 8, w = tw + icon + 12;
  c.fillStyle = 'rgba(12,12,13,.66)';
  c.beginPath();
  c.roundRect(6, 6, w, 18, 9);
  c.fill();
  c.fillStyle = '#fff';
  if (pdf) {
    // a sheet with a folded corner and two lines on it
    c.strokeStyle = '#fff';
    c.lineWidth = 1.1;
    c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(17.2, 10.5);
    c.lineTo(13, 10.5);
    c.lineTo(13, 19.5);
    c.lineTo(20, 19.5);
    c.lineTo(20, 13.3);
    c.lineTo(17.2, 10.5);
    c.lineTo(17.2, 13.3);
    c.lineTo(20, 13.3);
    c.moveTo(14.8, 15.4);
    c.lineTo(18.2, 15.4);
    c.moveTo(14.8, 17.4);
    c.lineTo(18.2, 17.4);
    c.stroke();
  } else {
    c.beginPath();
    c.moveTo(13, 11);
    c.lineTo(20, 15);
    c.lineTo(13, 19);
    c.fill();
  }
  c.textBaseline = 'middle';
  c.fillText(text, 12 + icon, 15.5);
  c.restore();
}

/** How thick the line around what's chosen is, in px on screen: 3 close by, thinner the further away (1.5 at the least). */
export const ringAt = (closeness: number) => Math.max(1.5, Math.min(3, 3 * Math.sqrt(closeness)));

export function paintRing(c: Pen, x: number, y: number, w: number, h: number, k: number, r: number) {
  const line = ringAt(k / 1.5), gap = (line / 2 + Math.max(1.5, line * 0.67)) / k;
  c.lineWidth = line / k;
  c.strokeStyle = look.ring;
  c.beginPath();
  c.roundRect(x - gap, y - gap, w + 2 * gap, h + 2 * gap, r + gap);
  c.stroke();
}
