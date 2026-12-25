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
/** A font is the same one at any size. (Clips from before 1.1 have the size in their words.) */
const cut = (f) => String(f.says ?? '').split(' · ').filter((w) => !/\dpx/.test(w)).join(' ').replace(/^Regular Italic$/, 'Italic');
const face = (f) => `${f.family}|${cut(f)}`;
/** Shows where the one you already have is. */
function point(id) {
  const card = document.querySelector(`[data-id="${id}"]`);
  card?.scrollIntoView({ block: 'nearest' });
  card?.animate([{ boxShadow: '0 0 0 3px #5b8cff' }, { boxShadow: '0 0 0 3px #5b8cff', offset: 0.7 }, { boxShadow: '0 0 0 3px transparent' }], { duration: 1600 });
}
function keep(things) {
  const made = [things].flat().map((t) => ({ ...t, id: crypto.randomUUID() }));
  const same = (a, b) => a.kind === b.kind && (a.kind === 'colour' ? a.hex === b.hex : a.kind === 'text' ? a.text === b.text : a.kind === 'link' ? a.page === b.page : a.kind === 'font' ? face(a) === face(b) : !!a.url && a.url === b.url);
  let had = null;
  void change((now) => {
    const add = made.filter((t) => !now.some((o) => same(o, t)));
    had = add.length ? null : now.find((o) => made.some((t) => same(o, t)));
    if (had) say(had.kind === 'font' ? `${had.family}${had.family.toLowerCase().endsWith(cut(had).toLowerCase()) ? '' : ` ${cut(had)}`} is already in your clip.` : 'You already have that.', 2400);
    return [...now, ...add].slice(0, MOST);
  }).then(() => { if (had) point(had.id); else $('tray').scrollTop = 1e6; });
}

let timer = 0;
function say(text, ms = 4000) { clearTimeout(timer); $('note').textContent = text; $('note').hidden = !text; if (text && ms) timer = setTimeout(() => ($('note').hidden = true), ms); }

// ------------------------------------------------------------ the clip
/** Copies words. The older way, since a website may forbid the newer one to everything inside it. */
function copied(words) {
  const hand = (e) => { e.preventDefault(); e.stopImmediatePropagation(); e.clipboardData.setData('text/plain', words); };
  addEventListener('copy', hand, true);
  try { return document.execCommand('copy'); } finally { removeEventListener('copy', hand, true); }
}
/** A web address, if that's what these words are. `loose`: without https:// in front will do. */
const address = (words, loose) => { const t = words.trim(); if (/\s/.test(t) || !(/^https?:\/\//i.test(t) || (loose && /^[^/@:]+\.[a-z]{2,}(:\d+)?([/?#]|$)/i.test(t)))) return ''; try { return new URL(/^https?:/i.test(t) ? t : `https://${t}`).href; } catch { return ''; } };
const linked = (url) => ({ kind: 'link', page: url, site: pretty(url), title: '' });
const path = (url) => { try { const u = new URL(url); return pretty(url) + (u.pathname === '/' ? '' : u.pathname) + u.search; } catch { return ''; } };
const pretty = (url) => { try { const u = new URL(url); return u.hostname.replace(/^www\./, ''); } catch { return ''; } };
function thing(t) {
  const off = el('button', { className: 'off', title: 'Remove', ariaLabel: 'Remove' }, icon('x', 14));
  off.onclick = () => void change((now) => now.filter((o) => o.id !== t.id));
  const says = (a, b) => el('div', { className: 'says' }, a && el('b', {}, a), b ?? '');
  const inside = {
    colour: () => [el('div', { className: 'paint', style: { background: t.hex } }), says(t.hex.toUpperCase(), t.site)],
    text: () => [el('div', { className: 'words' }, t.text)],
    image: () => [el('img', { src: t.data || t.url, alt: t.name || 'Image', draggable: false }), says(null, t.w ? `${t.w} × ${t.h}` : t.site)],
    font: () => [el('img', { src: t.data, alt: `${t.family}`, draggable: false }), says(t.family, cut(t))],
    link: () => [says(t.title || pretty(t.page), path(t.page))],
  }[t.kind];
  let copy = null;
  if (t.kind === 'link') {
    copy = el('button', { className: 'off copy', title: 'Copy link', ariaLabel: 'Copy link' }, icon('copy', 13));
    copy.onclick = () => say(copied(t.page) ? 'Link copied.' : 'That couldn’t be copied.', 1400);
  }
  return inside ? el('div', { className: 'thing', 'data-id': t.id, title: t.kind === 'link' ? t.page : t.site ? `From ${t.site}` : '' }, ...inside(), ...(copy ? [copy] : []), off) : null;
}
/** Two columns, each new thing in the shorter one. */
function columns(things, tall) {
  const cols = [el('div'), el('div')], high = [0, 0];
  for (const [e, t] of things) { const n = high[0] <= high[1] ? 0 : 1; cols[n].append(e); high[n] += tall(t); }
  return el('div', { className: 'cols' }, ...cols);
}
const tallness = (t) => ({ colour: 100, link: 56, font: 150, text: 30 + Math.min(7, (t.text?.length ?? 0) / 24) * 17, image: 34 + Math.min(200, 150 * ((t.h || 1) / (t.w || 1))) })[t.kind] ?? 80;
/** In the list of the page's fonts, a tick by the ones in the clip. */
const tick = () => { const has = new Set(clip.filter((t) => t.kind === 'font').map(face)); document.querySelectorAll('.fonts button').forEach((b) => { const on = has.has(b.dataset.face); b.classList.toggle('had', on); b.title = on ? 'Already in your clip' : 'Add to your clip'; }); };
function draw() {
  tick();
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
const TOOLS = [['colour', 'Colour'], ['text', 'Text'], ['images', 'Images'], ['font', 'Font'], ['snap', 'Snapshot'], ['link', 'Link']];
for (const [id, name] of TOOLS) {
  const b = el('button', { ariaPressed: 'false', title: { colour: 'Pick colours from the page', text: 'Clip words from the page, or paste your own', images: 'Click images on the page to keep them, or see them all', font: 'Find out which font something uses', snap: 'Drag over part of the page to take a picture of it', link: 'Click links on the page to keep where they go, or add this page' }[id] }, el('span', {}, icon(id, 20)), name);
  b.dataset.tool = id;
  b.onclick = () => pick(id);
  $('tools').append(b);
}
function pick(id) {
  void page({ do: 'mode', mode: mode === id ? null : id }).catch(() => {});
}
let found = null;
async function offer() {
  const box = $('offer');
  document.querySelectorAll('nav button').forEach((b) => (b.ariaPressed = String(b.dataset.tool === mode)));
  if (!['colour', 'text', 'images', 'font', 'snap', 'link'].includes(mode)) { box.hidden = true; return; }
  const what = mode, words = { colour: 'Click a colour on the page. Scroll to move, Esc when you’re done.', text: 'Drag over words, or click a whole paragraph.', font: 'Click any words to keep their font.', snap: 'Drag over the part you want.', images: 'Click any image to add it. Esc when you’re done.', link: 'Click any link to keep where it goes. Esc when you’re done.' }[mode];
  box.replaceChildren(el('p', {}, words)); box.hidden = false;
  if (what === 'text') {
    const t = el('textarea', { rows: 2, placeholder: 'Or paste or type here, then press Enter', maxLength: LONG });
    t.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (t.value.trim()) keep({ kind: 'text', text: t.value.trim() }); t.value = ''; } };
    box.append(t);
  }
  if (what === 'link') {
    const t = el('input', { type: 'text', inputMode: 'url', spellcheck: false, autocomplete: 'off', placeholder: 'Or paste a link, then press Enter', ariaLabel: 'Paste a link', maxLength: 4000 }), b = el('button', { className: 'quiet outline' }, icon('plus', 16), 'Add this page');
    t.onkeydown = (e) => {
      if (e.key !== 'Enter' || e.isComposing || !t.value.trim()) return;
      const url = address(t.value, true);
      if (!url) return say('That doesn’t look like a link.');
      keep(linked(url)); t.value = '';
    };
    b.onclick = async () => { const p = await page({ do: 'page' }); keep({ kind: 'link', page: p.page, site: p.site, title: p.title }); };
    box.append(t, b);
  }
  if (what === 'images') {
    const b = el('button', { className: 'quiet outline' }, icon('images', 16), 'See all images');
    b.onclick = () => void seeAll(); box.append(b);
  }
  if (what === 'colour' || what === 'font') {
    found ??= await page({ do: 'survey' }).catch(() => null);
    if (mode !== what || !found) return;
    const from = { page: found.page, site: found.site, title: found.title };
    if (what === 'colour' && found.colours.length) box.append(el('h2', {}, 'Used on this page'), el('div', { className: 'chips' }, ...found.colours.map((hex) => { const b = el('button', { className: 'dot', style: { background: hex }, title: hex.toUpperCase(), ariaLabel: hex }); b.onclick = () => keep({ kind: 'colour', hex, ...from }); return b; })));
    if (what === 'font' && found.fonts.length) box.append(el('h2', {}, 'Used on this page'), el('div', { className: 'fonts' }, ...found.fonts.map((f) => { const b = el('button', { 'data-face': face(f) }, el('b', {}, f.family), el('small', {}, f.says), icon('check', 16)); b.onclick = () => void page({ do: 'font', font: f }).catch(() => {}); return b; })));
    tick();
  }
}

// ------------------------------------------------------------ the images
const picking = (on) => void page({ do: 'mode', mode: on ? 'images' : null }).catch(() => {});
async function seeAll() { picking(false); openPicker(await page({ do: 'images' }).catch(() => []), false); }
const closePicker = () => { $('picker').hidden = true; $('picker').replaceChildren(); };
let picks = new Map();
/** Pictures to choose from: every one on the page, or (`spot`) the few that lie on top of each other where you clicked. */
function openPicker(images, spot) {
  picks = new Map();
  const box = $('picker'), list = el('div', { className: 'all' }), small = el('input', { type: 'checkbox' }), go = el('button', { className: 'main', disabled: true }, icon('plus'), el('span', {}, 'Add'));
  const back = el('button', { className: 'round', title: 'Back', ariaLabel: 'Back' }, icon('back', 20)), whole = el('button', { className: 'quiet outline' }, icon('images', 16), 'See all'), all = el('button', { className: 'quiet' }, 'Select all');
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
    list.replaceChildren(cards.length ? columns(cards, (i) => 8 + Math.min(220, 150 * ((i.h || 1) / (i.w || 1)))) : el('div', { className: 'empty' }, el('b', {}, 'No images on this page'), 'You can still take a snapshot of it.'));
    count();
  };
  small.onchange = show;
  // back to picking on the page
  back.onclick = () => { closePicker(); picking(true); };
  whole.onclick = () => void seeAll();
  all.onclick = () => { const none = now.every((i) => picks.has(i.url)); picks = new Map(none ? [] : now.map((i) => [i.url, i])); list.querySelectorAll('.pic').forEach((b) => (b.ariaPressed = String(!none))); count(); };
  go.onclick = async () => {
    go.disabled = true; go.lastChild.textContent = 'Adding…';
    const p = await page({ do: 'page' }), made = [];
    for (const i of [...picks.values()].slice(0, MOST)) {
      const data = i.data || (await page({ do: 'bytes', url: i.url }).catch(() => ''));
      if (data || /^https?:/.test(i.url)) made.push({ kind: 'image', url: /^https?:/.test(i.url) ? i.url : '', w: i.w, h: i.h, name: i.name || '', page: p.page, site: p.site, title: p.title, data });
    }
    keep(made); closePicker(); if (spot) picking(true);
  };
  box.replaceChildren(el('div', { className: 'top' }, back, el('h2', {}, spot ? `${images.length} images there` : 'All images'), spot ? whole : ''), el('div', { className: 'how' }, el('label', {}, small, hidden ? `Small ones too (${hidden})` : 'Small ones too'), all), list, el('footer', {}, el('span'), go));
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
addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (!$('picker').hidden) { closePicker(); picking(true); } else if (mode) void page({ do: 'mode', mode: null }).catch(() => {}); else void page({ do: 'close' }); } });
// pasting anywhere in the window: words, or a picture
addEventListener('paste', (e) => {
  if (e.target.closest?.('textarea, input')) return;
  const file = [...e.clipboardData.files].find((f) => f.type.startsWith('image/')), text = e.clipboardData.getData('text/plain').trim();
  if (file) { const r = new FileReader(); r.onload = () => { const i = new Image(); i.onload = () => keep({ kind: 'image', url: '', name: 'Pasted image', w: i.naturalWidth, h: i.naturalHeight, data: r.result }); i.src = r.result; }; r.readAsDataURL(file); }
  else if (/^#?[0-9a-f]{6}$/i.test(text)) keep({ kind: 'colour', hex: `#${text.replace('#', '').toLowerCase()}` });
  else if (address(text)) keep(linked(address(text)));
  else if (text) keep({ kind: 'text', text: text.slice(0, LONG) });
});
$('side').onclick = () => void page({ do: 'side' }).catch(() => {});
// moving the window by its top; the frame moves with it, so it's measured on the screen
$('bar').onpointerdown = (e) => {
  if (e.target.closest('button')) return;
  $('bar').setPointerCapture(e.pointerId);
  let x = e.screenX, y = e.screenY;
  $('bar').onpointermove = (m) => { void page({ do: 'move', x: m.screenX - x, y: m.screenY - y }).catch(() => {}); x = m.screenX; y = m.screenY; };
  $('bar').onpointerup = $('bar').onpointercancel = () => { $('bar').onpointermove = $('bar').onpointerup = $('bar').onpointercancel = null; void page({ do: 'moved' }).catch(() => {}); };
};
draw();
void page({ do: 'ready' }).catch(() => {});
