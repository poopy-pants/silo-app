// The little window: what you've clipped so far, and the ways to clip more. It's kept until it's sent, on whatever page you are.
import { ICONS } from './icons.js';

const $ = (id) => document.getElementById(id);
const icon = (name, size = 18) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path'); s.setAttribute('viewBox', '0 -960 960 960'); s.setAttribute('width', size); s.setAttribute('height', size); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', ICONS[name]); s.append(p); return s; };
/** An element with its parts: words are always put in as words, never as HTML. */
const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) { if (k === 'style') Object.assign(e.style, v); else if (k in e) e[k] = v; else e.setAttribute(k, v); } e.append(...kids.filter((k) => k != null && k !== false)); return e; };
document.querySelectorAll('[data-icon]').forEach((e) => e.append(icon(e.dataset.icon)));

// Firefox lets a window inside a page talk only to the extension's background, so what's for the page goes by there
const tab = await chrome.runtime.sendMessage({ to: 'silo', do: 'tab' }).catch(() => null);
const page = async (m) => { const r = await chrome.runtime.sendMessage({ to: 'silo', do: 'page', m }); if (!r || r.lost) throw new Error('the page is gone'); return r.v; };
// a website could put this window in a frame of its own: without our own part on the page, it does nothing
if (!tab || !(await page({ do: 'page' }).catch(() => null))) { document.body.replaceChildren(); throw new Error('not opened by the clipper'); }

let clip = (await chrome.storage.local.get('clip')).clip ?? [], mode = null, busy = false;
let last = Promise.resolve();
/** One change after another, each from what's kept, so two tabs don't undo each other. */
const change = (f) => (last = last.then(async () => { const now = (await chrome.storage.local.get('clip')).clip ?? []; clip = f(now); await chrome.storage.local.set({ clip }); draw(); }).catch(() => say('That couldn’t be kept.')));
chrome.storage.onChanged.addListener((c) => { if (c.clip) { clip = c.clip.newValue ?? []; draw(); } });

const LONG = 20000, MOST = 300;
function keep(things) {
  const made = [things].flat().map((t) => ({ ...t, id: crypto.randomUUID() }));
  const same = (a, b) => a.kind === b.kind && (a.kind === 'colour' ? a.hex === b.hex : a.kind === 'text' ? a.text === b.text : a.kind === 'link' ? a.page === b.page : a.kind === 'font' ? a.family === b.family && a.weight === b.weight && a.size === b.size && a.style === b.style : !!a.url && a.url === b.url);
  void change((now) => { const add = made.filter((t) => !now.some((o) => same(o, t))); if (!add.length) say('You already have that.', 1400); return [...now, ...add].slice(0, MOST); }).then(() => { $('tray').scrollTop = 1e6; });
}

let timer = 0;
function say(text, ms = 4000) { clearTimeout(timer); $('note').textContent = text; $('note').hidden = !text; if (text && ms) timer = setTimeout(() => ($('note').hidden = true), ms); }

// ------------------------------------------------------------ the clip
const pretty = (url) => { try { const u = new URL(url); return u.hostname.replace(/^www\./, ''); } catch { return ''; } };
function thing(t) {
  const off = el('button', { className: 'off', title: 'Remove', ariaLabel: 'Remove' }, icon('x', 14));
  off.onclick = () => void change((now) => now.filter((o) => o.id !== t.id));
  const says = (a, b) => el('div', { className: 'says' }, a && el('b', {}, a), b ?? '');
  const inside = {
    colour: () => [el('div', { className: 'paint', style: { background: t.hex } }), says(t.hex.toUpperCase(), t.site)],
    text: () => [el('div', { className: 'words' }, t.text)],
    image: () => [el('img', { src: t.data || t.url, alt: t.name || 'Image', draggable: false }), says(null, t.w ? `${t.w} × ${t.h}` : t.site)],
    font: () => [el('img', { src: t.data, alt: `${t.family}`, draggable: false }), says(t.family, t.says)],
    link: () => [says(t.title, pretty(t.page))],
  }[t.kind];
  return inside ? el('div', { className: 'thing', title: t.site ? `From ${t.site}` : '' }, ...inside(), off) : null;
}
/** Two columns, each new thing in the shorter one. */
function columns(things, tall) {
  const cols = [el('div'), el('div')], high = [0, 0];
  for (const [e, t] of things) { const n = high[0] <= high[1] ? 0 : 1; cols[n].append(e); high[n] += tall(t); }
  return el('div', { className: 'cols' }, ...cols);
}
const tallness = (t) => ({ colour: 100, link: 56, font: 150, text: 30 + Math.min(7, (t.text?.length ?? 0) / 24) * 17, image: 34 + Math.min(200, 150 * ((t.h || 1) / (t.w || 1))) })[t.kind] ?? 80;
function draw() {
  const top = $('tray').scrollTop;
  if (clip.length) $('tray').replaceChildren(columns(clip.map((t) => [thing(t), t]).filter(([e]) => e), tallness));
  else {
    const e = el('div', { className: 'empty' }, el('b', {}, 'Your clip is empty'), 'Pick something above. It stays here while you move between pages, until you send it.');
    void chrome.storage.local.get('last').then(({ last: sent }) => {
      if (!sent?.length || clip.length) return;
      const b = el('button', { className: 'quiet outline' }, icon('undo', 16), 'Bring back the last one');
      b.onclick = () => void change(() => sent); e.append(b);
    });
    $('tray').replaceChildren(e);
  }
  $('tray').scrollTop = top;
  $('clear').style.visibility = clip.length ? '' : 'hidden';
  $('send').disabled = !clip.length || busy;
  $('sendWords').textContent = busy ? 'Sending…' : clip.length ? `Send ${clip.length} to Silo` : 'Send to Silo';
}

// ------------------------------------------------------------ the tools
const TOOLS = [['colour', 'Colour'], ['text', 'Text'], ['images', 'Images'], ['font', 'Font'], ['snap', 'Snapshot'], ['link', 'Page']];
for (const [id, name] of TOOLS) {
  const b = el('button', { ariaPressed: 'false', title: { colour: 'Pick colours from the page', text: 'Clip words from the page, or paste your own', images: 'See every image on the page', font: 'Find out which font something uses', snap: 'Drag over part of the page to take a picture of it', link: 'Keep a link to this page' }[id] }, el('span', {}, icon(id, 20)), name);
  b.dataset.tool = id;
  b.onclick = () => pick(id);
  $('tools').append(b);
}
async function pick(id) {
  if (id === 'images') { void page({ do: 'mode', mode: null }).catch(() => {}); return openPicker(await page({ do: 'images' }).catch(() => []), false); }
  if (id === 'link') { const p = await page({ do: 'page' }); return keep({ kind: 'link', page: p.page, site: p.site, title: p.title }); }
  void page({ do: 'mode', mode: mode === id ? null : id }).catch(() => {});
}
let found = null;
async function offer() {
  const box = $('offer');
  document.querySelectorAll('nav button').forEach((b) => (b.ariaPressed = String(b.dataset.tool === mode)));
  if (!['colour', 'text', 'font', 'snap', 'spot'].includes(mode)) { box.hidden = true; return; }
  const what = mode, words = { colour: 'Click a colour on the page. Scroll to move, Esc when you’re done.', text: 'Drag over words, or click a whole paragraph.', font: 'Click any words to keep their font.', snap: 'Drag over the part you want.', spot: 'Click a spot to see the images there, even covered ones.' }[mode];
  box.replaceChildren(el('p', {}, words)); box.hidden = false;
  if (what === 'text') {
    const t = el('textarea', { rows: 2, placeholder: 'Or paste or type here, then press Enter', maxLength: LONG });
    t.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (t.value.trim()) keep({ kind: 'text', text: t.value.trim() }); t.value = ''; } };
    box.append(t);
  }
  if (what === 'colour' || what === 'font') {
    found ??= await page({ do: 'survey' }).catch(() => null);
    if (mode !== what || !found) return;
    const from = { page: found.page, site: found.site, title: found.title };
    if (what === 'colour' && found.colours.length) box.append(el('h2', {}, 'Used on this page'), el('div', { className: 'chips' }, ...found.colours.map((hex) => { const b = el('button', { className: 'dot', style: { background: hex }, title: hex.toUpperCase(), ariaLabel: hex }); b.onclick = () => keep({ kind: 'colour', hex, ...from }); return b; })));
    if (what === 'font' && found.fonts.length) box.append(el('h2', {}, 'Used on this page'), el('div', { className: 'fonts' }, ...found.fonts.map((f) => { const b = el('button', { title: f.sample }, el('b', {}, f.family), el('small', {}, f.says)); b.onclick = () => void page({ do: 'font', font: f }).catch(() => {}); return b; })));
  }
}

// ------------------------------------------------------------ the images
let picks = new Map();
function openPicker(images, spot) {
  picks = new Map();
  const box = $('picker'), list = el('div', { className: 'all' }), small = el('input', { type: 'checkbox' }), go = el('button', { className: 'main', disabled: true }, icon('plus'), el('span', {}, 'Add'));
  const back = el('button', { className: 'round', title: 'Back', ariaLabel: 'Back' }, icon('back', 20)), look = el('button', { className: 'quiet outline', title: 'Click a spot on the page to see the images behind it' }, icon('spot', 16), 'Behind a spot'), all = el('button', { className: 'quiet' }, 'Select all');
  const big = images.filter((i) => Math.min(i.w, i.h) >= 60), hidden = images.length - big.length;
  small.checked = spot || !big.length;
  let now = [];
  const count = () => { go.disabled = !picks.size; go.lastChild.textContent = picks.size ? `Add ${picks.size} ${picks.size === 1 ? 'image' : 'images'}` : 'Add'; all.textContent = now.length && now.every((i) => picks.has(i.url)) ? 'Select none' : 'Select all'; };
  const show = () => {
    now = small.checked ? images : big;
    for (const u of [...picks.keys()]) if (!now.some((i) => i.url === u)) picks.delete(u);
    const cards = now.map((i) => {
      const size = el('small', {}, i.w && i.h ? `${i.w} × ${i.h}` : ''), img = el('img', { alt: i.name || 'Image', loading: 'lazy', draggable: false }), b = el('button', { className: 'pic', ariaPressed: String(picks.has(i.url)), title: i.name || '' }, img, size, el('i', {}, icon('check', 14)));
      img.onerror = async () => { if (img.dataset.again) return b.remove(); img.dataset.again = '1'; const d = await page({ do: 'bytes', url: i.url }).catch(() => ''); if (d) img.src = i.data = d; else b.remove(); };
      img.onload = () => { if (img.naturalWidth * img.naturalHeight > i.w * i.h || i.kind === 'preview') { i.w = img.naturalWidth; i.h = img.naturalHeight; size.textContent = `${i.w} × ${i.h}`; } };
      img.src = i.url;
      b.onclick = () => { if (picks.has(i.url)) picks.delete(i.url); else picks.set(i.url, i); b.ariaPressed = String(picks.has(i.url)); count(); };
      return [b, i];
    });
    list.replaceChildren(cards.length ? columns(cards, (i) => 8 + Math.min(220, 150 * ((i.h || 1) / (i.w || 1)))) : el('div', { className: 'empty' }, el('b', {}, spot ? 'No images there' : 'No images on this page'), spot ? 'Try another spot, or see every image on the page.' : 'You can still take a snapshot of it.'));
    count();
  };
  small.onchange = show;
  back.onclick = () => { box.hidden = true; box.replaceChildren(); };
  look.onclick = async () => { if (spot) return openPicker(await page({ do: 'images' }).catch(() => []), false); back.onclick(); void page({ do: 'mode', mode: 'spot' }).catch(() => {}); };
  if (spot) look.replaceChildren(icon('images', 16), 'Whole page');
  all.onclick = () => { const none = now.every((i) => picks.has(i.url)); picks = new Map(none ? [] : now.map((i) => [i.url, i])); list.querySelectorAll('.pic').forEach((b) => (b.ariaPressed = String(!none))); count(); };
  go.onclick = async () => {
    go.disabled = true; go.lastChild.textContent = 'Adding…';
    const p = await page({ do: 'page' }), made = [];
    for (const i of [...picks.values()].slice(0, MOST)) {
      const data = i.data || (await page({ do: 'bytes', url: i.url }).catch(() => ''));
      if (data || /^https?:/.test(i.url)) made.push({ kind: 'image', url: /^https?:/.test(i.url) ? i.url : '', w: i.w, h: i.h, name: i.name || '', page: p.page, site: p.site, title: p.title, data });
    }
    keep(made); back.onclick();
  };
  box.replaceChildren(el('div', { className: 'top' }, back, el('h2', {}, spot ? 'Images there' : 'Images'), look), el('div', { className: 'how' }, el('label', {}, small, hidden ? `Small ones too (${hidden})` : 'Small ones too'), all), list, el('footer', {}, el('span'), go));
  if (!hidden || spot) box.querySelector('label').style.visibility = 'hidden';
  box.hidden = false; show(); back.focus({ preventScroll: true });
}

// ------------------------------------------------------------ the rest
chrome.runtime.onMessage.addListener((m) => {
  if (m?.to !== 'panel') return;
  if ('mode' in m) { mode = m.mode; void offer(); }
  if (m.add) keep(m.add);
  if (m.images) openPicker(m.images, true);
  if (m.note) say(m.note, 0);
});
$('clear').onclick = () => { void chrome.storage.local.set({ last: clip }); void change(() => []); };
$('close').onclick = () => void page({ do: 'close' }).catch(() => {});
$('send').onclick = async () => {
  busy = true; draw(); say('');
  void page({ do: 'mode', mode: null }).catch(() => {});
  await last;
  const r = await chrome.runtime.sendMessage({ to: 'silo', do: 'send' }).catch(() => null);
  busy = false; draw();
  say(r?.ok ? 'Sent. It’s waiting at the side of your canvas.' : r?.why ?? 'That didn’t go through. Your clip is still here.', r?.ok ? 5000 : 0);
};
addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (!$('picker').hidden) { $('picker').hidden = true; $('picker').replaceChildren(); } else if (mode) void page({ do: 'mode', mode: null }).catch(() => {}); else void page({ do: 'close' }); } });
// pasting anywhere in the window: words, or a picture
addEventListener('paste', (e) => {
  if (e.target.closest?.('textarea')) return;
  const file = [...e.clipboardData.files].find((f) => f.type.startsWith('image/')), text = e.clipboardData.getData('text/plain').trim();
  if (file) { const r = new FileReader(); r.onload = () => { const i = new Image(); i.onload = () => keep({ kind: 'image', url: '', name: 'Pasted image', w: i.naturalWidth, h: i.naturalHeight, data: r.result }); i.src = r.result; }; r.readAsDataURL(file); }
  else if (/^#?[0-9a-f]{6}$/i.test(text)) keep({ kind: 'colour', hex: `#${text.replace('#', '').toLowerCase()}` });
  else if (text) keep({ kind: 'text', text: text.slice(0, LONG) });
});
// moving the window by its top; the frame moves with it, so it's measured on the screen
$('bar').onpointerdown = (e) => {
  if (e.target.closest('button')) return;
  $('bar').setPointerCapture(e.pointerId);
  let x = e.screenX, y = e.screenY;
  $('bar').onpointermove = (m) => { void page({ do: 'move', x: m.screenX - x, y: m.screenY - y }).catch(() => {}); x = m.screenX; y = m.screenY; };
  $('bar').onpointerup = () => { $('bar').onpointermove = null; };
};
draw();
void page({ do: 'ready' }).catch(() => {});
