// The part that lives on the page: it holds the little window, and does the picking (colours, text, images, fonts, snapshots).
// The window itself is a page of the extension in a frame, so the website can't see into it, and its own keys don't get in the way.
(() => {
  if (window.__siloClipper) return;
  const W = 340, HIGH = 760;
  const host = document.createElement('silo-clipper');
  const root = host.attachShadow({ mode: 'closed' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`
    .ring, .tag, .loupe, .cut { z-index: 2; } .cover { z-index: 1; }
    :host { all: initial; position: fixed; inset: 0; width: auto; height: auto; margin: 0; padding: 0; border: 0; background: none; pointer-events: none; z-index: 2147483647; overflow: visible; }
    iframe { position: fixed; z-index: 3; border: 0; border-radius: 20px; background: transparent; color-scheme: normal; pointer-events: auto; box-shadow: 0 0 0 1px rgb(255 255 255 / .08), 0 18px 50px rgb(0 0 0 / .4); transition: opacity .15s; }
    .ring { position: fixed; border-radius: 6px; outline: 2px solid #5b8cff; outline-offset: 2px; background: rgb(91 140 255 / .12); pointer-events: none; }
    .tag { position: fixed; max-width: 320px; padding: 5px 10px; border-radius: 99px; background: #21252c; color: #e9ebef; font: 500 12px/1.3 -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; pointer-events: none; box-shadow: 0 4px 14px rgb(0 0 0 / .3); }
    .cover { position: fixed; inset: 0; pointer-events: auto; cursor: crosshair; }
    .cover canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
    .loupe { position: fixed; width: 116px; height: 116px; border-radius: 50%; overflow: hidden; pointer-events: none; box-shadow: 0 0 0 3px #fff, 0 0 0 4px rgb(0 0 0 / .3), 0 8px 24px rgb(0 0 0 / .35); }
    .loupe canvas { position: static; width: 116px; height: 116px; image-rendering: pixelated; }
    .loupe::after { content: ''; position: absolute; left: 53px; top: 53px; width: 8px; height: 8px; outline: 1.5px solid #fff; box-shadow: 0 0 0 2.5px rgb(0 0 0 / .5); }
    .cut { position: fixed; outline: 2px solid #fff; box-shadow: 0 0 0 9999px rgb(0 0 0 / .4); pointer-events: none; border-radius: 2px; }`);
  root.adoptedStyleSheets = [sheet];
  const frame = document.createElement('iframe');
  frame.title = 'Silo Web Clipper';
  let at = { x: innerWidth - W - 16, y: 16 };
  // the side it was left on, for the next page
  const onLeft = () => at.x + W / 2 < innerWidth / 2;
  const remember = () => void chrome.storage.local.set({ side: onLeft() ? 'left' : 'right' }).catch(() => {});
  let settled = false;
  /** Over to the other side, out of the way of what's under it. */
  function cross() {
    const from = at.x;
    at.x = onLeft() ? innerWidth - W - 16 : 16; place(); remember();
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) frame.animate([{ transform: `translateX(${from - at.x}px)` }, { transform: 'none' }], { duration: 280, easing: 'cubic-bezier(.2, 0, 0, 1)' });
  }
  const place = () => {
    const h = Math.min(HIGH, innerHeight - 32);
    at.x = Math.max(8 - W + 80, Math.min(at.x, innerWidth - 80)); at.y = Math.max(8, Math.min(at.y, innerHeight - 60));
    Object.assign(frame.style, { left: `${at.x}px`, top: `${at.y}px`, width: `${W}px`, height: `${h}px` });
  };
  const tell = (m) => { try { chrome.runtime.sendMessage({ to: 'silo', do: 'tell', m }).catch(() => {}); } catch { close(); } };
  const make = (cls, parent = root) => { const e = document.createElement('div'); e.className = cls; parent.append(e); return e; };

  let mode = null, stop = () => {}, shown = false, ready = false, waiting = [];
  /** Once the window's up and listening. */
  const then = (f) => (ready ? f() : waiting.push(f));
  function open() {
    if (!shown) {
      shown = true;
      frame.src = chrome.runtime.getURL('panel.html');
      root.append(frame);
      document.documentElement.append(host);
      // above everything, dialogs of the page's own included
      try { host.popover = 'manual'; host.showPopover(); } catch { /* the highest z-index will do */ }
      place();
      if (!settled) { settled = true; chrome.storage.local.get('side').then(({ side }) => { if (side === 'left') { at.x = 16; place(); } }, () => {}); }
    }
  }
  function close() { setMode(null); shown = ready = false; waiting = []; frame.remove(); host.remove(); }
  // a smaller browser window doesn't leave it hanging off the edge
  addEventListener('resize', () => { if (!shown) return; at.x = Math.min(at.x, Math.max(8, innerWidth - W - 16)); place(); });

  // ------------------------------------------------------------ what's on the page
  const mine = (e) => e === host || host.contains(e);
  /** Every element, inside open shadow roots too. */
  function* all(from = document) {
    const walk = document.createTreeWalker(from, NodeFilter.SHOW_ELEMENT);
    for (let e = walk.nextNode(); e; e = walk.nextNode()) { if (mine(e)) continue; yield e; if (e.shadowRoot) yield* all(e.shadowRoot); }
  }
  const whole = (u) => { try { return new URL(u, document.baseURI).href; } catch { return ''; } };
  /** The biggest of the sizes an image comes in. */
  function biggest(set) {
    return [...(set ?? '').matchAll(/\s*(\S*[^\s,])(?:\s+([\d.]+)([wx]))?\s*(?:,|$)/g)].map((m) => ({ u: m[1], n: +(m[2] ?? 1) * (m[3] === 'x' ? 1000 : 1) })).sort((a, b) => b.n - a.n)[0]?.u;
  }
  function svgOf(e) {
    const c = e.cloneNode(true), r = e.getBoundingClientRect(), from = [e, ...e.querySelectorAll('*')], to = [c, ...c.querySelectorAll('*')];
    from.forEach((f, i) => { const s = getComputedStyle(f), t = to[i]; for (const k of ['fill', 'stroke', 'stroke-width', 'opacity', 'color', 'stop-color']) { const v = s.getPropertyValue(k); if (v) t.style.setProperty(k, v); } t.removeAttribute('class'); });
    c.querySelectorAll('script, foreignObject').forEach((x) => x.remove());
    for (const x of to) for (const a of [...x.attributes]) if (/^on/i.test(a.name)) x.removeAttribute(a.name);
    c.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); c.setAttribute('width', Math.round(r.width)); c.setAttribute('height', Math.round(r.height));
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(c))}`;
  }
  /** The images an element shows or hides: its own, the ones behind it, and a video's still. */
  function imagesOf(e) {
    const out = [], r = e.getBoundingClientRect(), add = (u, w, h, kind, name = '') => { const url = u && whole(u); if (url && /^(https?|data:image|blob)/i.test(url)) out.push({ url, w: Math.round(w), h: Math.round(h), kind, name }); };
    const tag = e.localName;
    if (tag === 'img') {
      const set = [e.srcset, ...(e.parentElement?.localName === 'picture' ? [...e.parentElement.querySelectorAll('source')].map((s) => s.srcset) : [])].map(biggest).find(Boolean);
      const lazy = ['data-src', 'data-original', 'data-lazy-src', 'data-full'].map((k) => e.getAttribute(k)).find((u) => u && !/^data:/.test(u));
      add(set || (e.naturalWidth > 2 ? e.currentSrc || e.src : lazy || e.currentSrc || e.src), e.naturalWidth || r.width, e.naturalHeight || r.height, 'image', e.alt || e.title);
    } else if (tag === 'image' && e.namespaceURI?.includes('svg')) add(e.href?.baseVal, r.width, r.height, 'image');
    else if (tag === 'video') add(e.poster, r.width, r.height, 'video');
    else if (tag === 'svg' && !e.ownerSVGElement && r.width >= 12 && r.height >= 12 && e.childElementCount) { try { add(svgOf(e), r.width, r.height, 'drawing', e.getAttribute('aria-label') || e.querySelector('title')?.textContent || ''); } catch { /* not this one */ } }
    else if (tag === 'canvas' && r.width > 20) { try { add(e.toDataURL('image/png'), e.width, e.height, 'image'); } catch { /* it's locked */ } }
    for (const part of [null, '::before', '::after']) {
      const s = getComputedStyle(e, part);
      for (const v of [s.backgroundImage, s.maskImage, part ? s.content : '', s.listStyleImage]) if (v && v !== 'none') for (const m of v.matchAll(/url\((?:"([^"]*)"|'([^']*)'|([^)]*))\)/g)) add(m[1] ?? m[2] ?? m[3], r.width, r.height, 'background');
    }
    return out;
  }
  const once = (list) => { const seen = new Map(); for (const i of list) { const had = seen.get(i.url); if (!had || i.w * i.h > had.w * had.h) seen.set(i.url, { ...i, name: i.name || had?.name || '' }); } return [...seen.values()].slice(0, 600); };
  function allImages() {
    const out = [];
    let n = 0;
    for (const e of all()) { if (++n > 25000) break; out.push(...imagesOf(e)); }
    for (const m of document.querySelectorAll('meta[property="og:image"], meta[name="twitter:image"]')) out.push({ url: whole(m.content), w: 1200, h: 630, kind: 'preview', name: 'Preview picture' });
    return once(out.filter((i) => i.url)).sort((a, b) => b.w * b.h - a.w * a.h);
  }
  /** Can it be seen? A slider keeps its other pictures in the same place, see-through. */
  const seen = (e) => e.checkVisibility?.({ opacityProperty: true, visibilityProperty: true, checkOpacity: true, checkVisibilityCSS: true }) ?? true;
  /** The pictures at a point, the top one first, each with what shows it: covered ones too, and ones the mouse goes straight through. */
  function picturesAt(x, y) {
    const stack = deep(x, y), top = stack[0], found = new Set(stack);
    // what the mouse goes through is looked for near the top one: inside it, and beside it in the same small box
    let box = top;
    for (let up = top?.parentElement, n = 0; up && n < 3; up = up.parentElement, n++) { const r = up.getBoundingClientRect(); if (r.width * r.height > innerWidth * innerHeight * 0.6) break; box = up; }
    if (box && box !== document.body && box !== document.documentElement) {
      let n = 0;
      for (const e of all(box)) { if (++n > 400) break; const r = e.getBoundingClientRect(); if (r.width && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) found.add(e); }
    }
    let out = [];
    for (const e of found) if (e !== document.body && e !== document.documentElement) { const r = e.getBoundingClientRect(); for (const i of imagesOf(e)) out.push({ ...i, e, r }); }
    const visible = out.filter((i) => seen(i.e));
    if (visible.length) out = visible;
    // the backdrop of the whole page is only meant when there's nothing else
    const front = out.filter((i) => !(i.kind === 'background' && i.r.left <= 0 && i.r.top <= 0 && i.r.right >= innerWidth - 20 && i.r.bottom >= innerHeight - 20));
    if (front.length) out = front;
    if (!out.length) for (const e of [document.body, document.documentElement]) { const r = e.getBoundingClientRect(); for (const i of imagesOf(e)) out.push({ ...i, e, r }); }
    // the blurry stand-in that shows while a picture loads isn't a picture of its own
    out = out.filter((i) => !out.some((o) => o !== i && Math.abs(o.r.width - i.r.width) < 4 && Math.abs(o.r.height - i.r.height) < 4 && Math.max(i.w, i.h) <= 64 && i.r.width > 80 && o.w * o.h > i.w * i.h * 9));
    const had = new Map();
    for (const i of out) { const o = had.get(i.url); if (!o) had.set(i.url, i); else if (!o.name) o.name = i.name; }
    return [...had.values()];
  }
  function deep(x, y, from = document) {
    return from.elementsFromPoint(x, y).filter((e) => !mine(e)).flatMap((e) => (e.shadowRoot && from !== e.shadowRoot ? [...deep(x, y, e.shadowRoot).filter((i) => i !== e && i.getRootNode() === e.shadowRoot), e] : [e]));
  }

  // colours as the browser works them out, in whatever way they're written
  const dot = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
  function hex(css) {
    dot.clearRect(0, 0, 1, 1); dot.fillStyle = '#000'; dot.fillStyle = css; dot.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = dot.getImageData(0, 0, 1, 1).data;
    return a < 200 ? '' : `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  }
  const pen = new OffscreenCanvas(10, 10).getContext('2d');
  const plain = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-sans-serif', 'ui-serif', 'ui-monospace', 'ui-rounded', '-apple-system', 'BlinkMacSystemFont', 'math', 'emoji']);
  /** The font of a list that's really being used: the first one this computer has. */
  function realFont(list) {
    const names = (list.match(/"[^"]+"|'[^']+'|[^,]+/g) ?? []).map((n) => n.trim().replace(/^["']|["']$/g, '')).filter(Boolean), wide = (f) => { pen.font = `72px ${f}`; return pen.measureText('mmMwWQlij10@').width; };
    return names.find((n) => plain.has(n) || ['monospace', 'serif', 'sans-serif'].some((g) => wide(`"${n}", ${g}`) !== wide(g))) ?? names[0] ?? 'sans-serif';
  }
  const WEIGHTS = { 100: 'Thin', 200: 'Extra light', 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold', 800: 'Extra bold', 900: 'Black' };
  function fontOf(e) {
    const s = getComputedStyle(e), family = realFont(s.fontFamily), size = parseFloat(s.fontSize), line = parseFloat(s.lineHeight);
    return { family, weight: +s.fontWeight || 400, style: s.fontStyle.startsWith('italic') || s.fontStyle.startsWith('oblique') ? 'italic' : 'normal', size: Math.round(size * 10) / 10, line: Number.isFinite(line) ? Math.round(line * 10) / 10 : 0, spacing: Math.round((parseFloat(s.letterSpacing) || 0) * 100) / 100, colour: hex(s.color), sample: (e.innerText ?? '').trim().replace(/\s+/g, ' ').slice(0, 80) };
  }
  const css = (n) => (plain.has(n) ? n : `"${n.replace(/"/g, '')}"`);
  /** A little sheet showing the font, drawn with the font the page has loaded: the font itself isn't copied. */
  function specimen(f) {
    const c = new OffscreenCanvas(960, 480), g = c.getContext('2d'), font = (px, w = f.weight) => `${f.style} ${w} ${px}px ${css(f.family)}, sans-serif`, ink = '#23262c';
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 960, 480); g.fillStyle = ink; g.textBaseline = 'alphabetic';
    g.font = font(230); g.fillText('Aa', 56, 268);
    const lines = ['ABCDEFGHIJKLM', 'NOPQRSTUVWXYZ', 'abcdefghijklmn', 'opqrstuvwxyz', '0123456789 &?!'];
    let px = 44; g.font = font(px); while (px > 20 && Math.max(...lines.map((l) => g.measureText(l).width)) > 470) g.font = font(--px);
    lines.forEach((l, i) => g.fillText(l, 440, 100 + i * 46));
    g.globalAlpha = 0.12; g.fillRect(56, 350, 848, 2); g.globalAlpha = 1;
    px = 58; g.font = font(px); while (px > 24 && g.measureText(f.family).width > 848) g.font = font(--px); g.fillText(f.family, 56, 436, 848);
    return c.convertToBlob({ type: 'image/png' }).then(read);
  }
  const NAMED = /\b(thin|hairline|(?:extra|ultra)[ -]?light|light|regular|roman|book|medium|(?:semi|demi)[ -]?bold|(?:extra|ultra)[ -]?bold|bold|black|heavy)(?:[ -]?(?:italic|oblique))?$/i;
  /** The cut of the font: "Regular", "Italic", "Bold Italic". Some sites give each cut a name of its own ("Fabric Serif Bold"): then that's the one it is. */
  function says(f) {
    const own = f.family.match(NAMED)?.[1], weight = own && !(f.weight >= 600 && !/bold|black|heavy/i.test(own)) ? own[0].toUpperCase() + own.slice(1).toLowerCase() : WEIGHTS[Math.min(900, Math.max(100, Math.round(f.weight / 100) * 100))];
    return f.style === 'italic' ? (weight === 'Regular' ? 'Italic' : `${weight} Italic`) : weight;
  }
  const read = (blob) => new Promise((done, fail) => { const r = new FileReader(); r.onload = () => done(r.result); r.onerror = fail; r.readAsDataURL(blob); });

  /** The colours and fonts most used on the page, to offer straight away. */
  function survey() {
    const colours = new Map(), fonts = new Map(), here = innerWidth * innerHeight;
    let n = 0;
    for (const e of all()) {
      if (++n > 9000) break;
      const r = e.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const s = getComputedStyle(e), put = (c, w) => { const h = hex(c); if (h) colours.set(h, (colours.get(h) ?? 0) + w); };
      put(s.backgroundColor, Math.min(r.width * r.height, here) ** 0.5);
      if ([...e.childNodes].some((x) => x.nodeType === 3 && x.data.trim())) {
        const long = Math.min(400, e.textContent.length);
        put(s.color, long ** 0.8);
        const f = fontOf(e), key = `${f.family}|${says(f)}`, had = fonts.get(key) ?? { ...f, n: 0 };
        had.n += long; fonts.set(key, had);
      }
    }
    const near = (a, b) => [1, 3, 5].every((i) => Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)) < 14), pal = [];
    for (const [c] of [...colours].sort((a, b) => b[1] - a[1])) { if (!pal.some((p) => near(p, c))) pal.push(c); if (pal.length === 14) break; }
    return { colours: pal, fonts: [...fonts.values()].sort((a, b) => b.n - a.n).slice(0, 10).map(({ n: _n, ...f }) => ({ ...f, says: says(f) })) };
  }
  const about = () => ({ page: location.href.slice(0, 4000), site: location.hostname.replace(/^www\./, ''), title: (document.title || location.hostname).slice(0, 300) });

  /** The picture itself, when the page may read it; otherwise Silo fetches it from its address. */
  async function bytes(url) {
    if (/^data:/.test(url)) return url;
    try {
      const r = await fetch(url, { credentials: new URL(url).origin === location.origin || url.startsWith('blob:') ? 'include' : 'omit' });
      const b = await r.blob();
      return r.ok && /^image\//.test(b.type) && b.size < 30e6 ? await read(b) : '';
    } catch { return ''; }
  }

  // ------------------------------------------------------------ picking
  const add = (t) => tell({ add: { ...about(), ...t } });
  function setMode(m) {
    stop(); stop = () => {}; mode = m;
    if (m) stop = { colour: pickColour, text: pickText, images: pickImage, link: pickLink, font: pickFont, snap: pickArea }[m]?.() ?? (() => {});
    tell({ mode });
  }
  /** Follows the mouse with a ring round what `want` says; `take` gets what's clicked, and the page doesn't. */
  function hunt(want, name, take, { select = false } = {}) {
    const ring = make('ring'), tag = make('tag');
    ring.hidden = tag.hidden = true;
    const over = (ev) => {
      const e = want(ev);
      ring.style.display = tag.style.display = e ? '' : 'none';
      if (!e) return;
      ring.hidden = tag.hidden = false;
      const r = e.getBoundingClientRect(), t = name(e);
      Object.assign(ring.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.width}px`, height: `${r.height}px` });
      tag.textContent = t; tag.style.display = t ? '' : 'none';
      // to the right of the mouse, or to its left when the window or the clipper is in the way
      const w = tag.offsetWidth, y = Math.min(ev.clientY + 18, innerHeight - 40), c = frame.getBoundingClientRect();
      const blocked = (x) => x + w > innerWidth - 8 || (x + w > c.left - 4 && x < c.right && y + 30 > c.top && y < c.bottom);
      const right = ev.clientX + 14, left = ev.clientX - 14 - w;
      Object.assign(tag.style, { left: `${blocked(right) && left >= 8 ? left : Math.max(8, Math.min(right, innerWidth - w - 8))}px`, top: `${y}px` });
    };
    const eat = (ev) => { if (ev.composedPath().includes(frame)) return; ev.preventDefault(); ev.stopImmediatePropagation(); };
    const click = (ev) => { if (ev.composedPath().includes(frame)) return; eat(ev); take(want(ev), ev); };
    const key = (ev) => { if (ev.key === 'Escape') { eat(ev); setMode(null); } };
    const quiet = select ? [] : ['pointerdown', 'mousedown', 'pointerup', 'mouseup'];
    const away = () => { ring.style.display = tag.style.display = 'none'; }; // until the mouse is over something again
    const evs = [['mousemove', over], ['scroll', away], ['click', click], ['auxclick', eat], ['keydown', key], ...quiet.map((q) => [q, eat])];
    for (const [t, f] of evs) addEventListener(t, f, true);
    return () => { for (const [t, f] of evs) removeEventListener(t, f, true); ring.remove(); tag.remove(); };
  }
  const flash = (e) => { const r = e.getBoundingClientRect(), f = make('ring'); Object.assign(f.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.width}px`, height: `${r.height}px`, background: 'rgb(91 140 255 / .35)' }); f.animate([{ opacity: 1 }, { opacity: 0 }], 450).onfinish = () => f.remove(); };

  const wordy = (ev) => { let e = deep(ev.clientX, ev.clientY)[0]; while (e && e !== document.body && !((e.innerText ?? '').trim() && getComputedStyle(e).display !== 'inline')) e = e.parentElement ?? e.getRootNode().host; return e && e !== document.body && (e.innerText ?? '').length < 8000 ? e : null; };
  function pickText() {
    // drag to choose exactly what you want, or click for the whole of it
    let sel = '';
    const up = (ev) => { if (ev.composedPath().includes(frame)) return; sel = String(getSelection()).trim(); if (sel) { add({ kind: 'text', text: sel.slice(0, 20000) }); getSelection().removeAllRanges(); } };
    addEventListener('mouseup', up, true);
    const end = hunt(wordy, () => 'Click for all of this, or drag over words', (e) => { if (sel) { sel = ''; return; } if (e) { flash(e); add({ kind: 'text', text: e.innerText.trim().slice(0, 20000) }); } }, { select: true });
    return () => { removeEventListener('mouseup', up, true); end(); };
  }
  /** Click a picture to keep it. Where there are several on top of each other, they're shown to choose from. */
  function pickImage() {
    let here = [];
    const size = (i) => (i.w > 1 && i.h > 1 ? `${i.w} × ${i.h} · ` : '');
    return hunt((ev) => { here = picturesAt(ev.clientX, ev.clientY); return here[0]?.e ?? null; },
      () => (here.length > 1 ? `${here.length} images here · click to choose` : `${size(here[0])}click to add`),
      async (e) => {
        if (!e) return;
        flash(e);
        const plain = here.map(({ url, w, h, kind, name }) => ({ url, w, h, kind, name }));
        if (plain.length > 1) { setMode(null); return tell({ images: plain }); }
        const [i] = plain, data = await bytes(i.url), web = /^https?:/.test(i.url);
        if (data || web) add({ kind: 'image', url: web ? i.url : '', w: i.w, h: i.h, name: i.name, data }); else tell({ note: 'That one can’t be taken from the page. A snapshot of it will work.' });
      });
  }
  const WRAPPED = [[/(^|\.)google\.[a-z.]+$/, '/url', ['q', 'url']], [/^lm?\.(facebook|instagram)\.com$/, '/l.php', ['u']], [/^l\.instagram\.com$/, '/', ['u']], [/(^|\.)youtube\.com$/, '/redirect', ['q']], [/(^|\.)duckduckgo\.com$/, '/l/', ['uddg']]];
  /** Where a link goes, or '' when it goes nowhere. Some sites send you by way of a counter of their own: that's left out. */
  function goes(a) {
    const raw = typeof a === 'string' ? a : a.getAttribute('href') ?? a.getAttributeNS('http://www.w3.org/1999/xlink', 'href') ?? '';
    if (!raw.trim() || raw.trim() === '#') return '';
    try {
      const u = new URL(raw, document.baseURI);
      if (!/^https?:$/.test(u.protocol)) return '';
      const by = WRAPPED.find(([host, path]) => host.test(u.hostname) && u.pathname === path), to = by?.[2].map((k) => u.searchParams.get(k)).find((v) => /^https?:\/\//.test(v ?? ''));
      return to ? new URL(to).href : u.href;
    } catch { return ''; }
  }
  /** What a link is called: its heading when it's a whole card, or else its words, or the name of its picture. */
  function called(a) {
    const words = (t) => (t ?? '').trim().replace(/\s+/g, ' '), head = a.querySelector?.('h1, h2, h3, h4, h5, h6');
    return [head?.innerText, a.innerText, a.getAttribute('aria-label'), a.getAttribute('title'), a.querySelector?.('img[alt]:not([alt=""])')?.alt, a.querySelector?.('title')?.textContent].map(words).find(Boolean)?.slice(0, 200) ?? '';
  }
  const short = (url) => { const u = new URL(url); return u.hostname.replace(/^www\./, '') + (u.pathname === '/' ? '' : u.pathname) + u.search; };
  const linked = (url, title) => ({ kind: 'link', page: url, site: new URL(url).hostname.replace(/^www\./, ''), title });
  /** The link at a point, in whatever it's wrapped round or lies over. */
  function linkAt(x, y) {
    for (const e of deep(x, y)) for (let up = e; up; up = up.parentElement ?? up.getRootNode().host) if (/^(a|area)$/i.test(up.localName) && goes(up)) return up;
    return null;
  }
  /** A link round a picture is often only as high as a line of words: then its ring goes round what's in it. */
  const round = (a) => ({ getBoundingClientRect: () => {
    const b = a.getBoundingClientRect(), all = [b, ...[...a.children].map((c) => c.getBoundingClientRect())].filter((r) => r.width && r.height);
    if (!all.length) return b;
    const x = Math.min(...all.map((r) => r.left)), y = Math.min(...all.map((r) => r.top));
    return new DOMRect(x, y, Math.max(...all.map((r) => r.right)) - x, Math.max(...all.map((r) => r.bottom)) - y);
  } });
  /** Click a link to keep where it goes, without going there. */
  function pickLink() {
    let a = null;
    return hunt((ev) => { a = linkAt(ev.clientX, ev.clientY); return a && round(a); }, () => short(goes(a)), (r) => { if (r) { flash(r); const url = goes(a); add(linked(url, called(a))); } });
  }
  const lettered = (ev) => deep(ev.clientX, ev.clientY).find((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim())) ?? null;
  function pickFont() {
    return hunt(lettered, (e) => { const f = fontOf(e); return `${f.family} · ${says(f)}`; }, (e) => { if (e) { flash(e); void addFont(fontOf(e)); } });
  }
  const addFont = async (f) => add({ kind: 'font', ...f, says: says(f), data: await specimen(f) });

  /** A picture of the page as it is now, without the little window on it. */
  async function photo() {
    host.style.opacity = '0'; host.style.visibility = 'hidden';
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 30))));
    let url;
    try { url = await chrome.runtime.sendMessage({ to: 'silo', do: 'picture' }); } finally { host.style.opacity = ''; host.style.visibility = ''; }
    if (typeof url !== 'string') { tell({ note: 'Click the Silo button in the toolbar again, then pick.' }); return null; }
    const img = new Image(); img.src = url; await img.decode();
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
    return { c, g, k: img.naturalWidth / innerWidth };
  }
  /** The page held still under a cover, with `on` told about the mouse. Scrolling moves the page and takes it again. */
  function still(on) {
    const cover = make('cover');
    root.insertBefore(cover, frame);
    let pic = null, over = false, timer = 0;
    const take = async () => { pic = null; cover.replaceChildren(); on.away?.(); const p = await photo(); if (over) return; if (!p) return setMode(null); cover.append(p.c); pic = p; };
    void take();
    const key = (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopImmediatePropagation(); setMode(null); } };
    addEventListener('keydown', key, true);
    cover.onwheel = (ev) => { ev.preventDefault(); if (pic) { pic = null; cover.replaceChildren(); on.away?.(); } scrollBy(ev.deltaX, ev.deltaY); clearTimeout(timer); timer = setTimeout(take, 550); };
    cover.onpointermove = (ev) => pic && on.move?.(ev, pic);
    cover.onpointerdown = (ev) => { if (pic && ev.button === 0) { cover.setPointerCapture(ev.pointerId); on.down?.(ev, pic); } };
    cover.onpointerup = (ev) => pic && on.up?.(ev, pic);
    return () => { over = true; clearTimeout(timer); removeEventListener('keydown', key, true); cover.remove(); on.end?.(); };
  }
  function pickColour() {
    const loupe = make('loupe'), z = document.createElement('canvas'), g = z.getContext('2d'), tag = make('tag');
    z.width = z.height = 116; loupe.append(z); loupe.style.display = tag.style.display = 'none';
    const at = (ev, p) => { const [r, gr, b] = p.g.getImageData(Math.min(p.c.width - 1, Math.floor(ev.clientX * p.k)), Math.min(p.c.height - 1, Math.floor(ev.clientY * p.k)), 1, 1).data; return `#${[r, gr, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`; };
    return still({
      away: () => { loupe.style.display = tag.style.display = 'none'; },
      move: (ev, p) => {
        g.imageSmoothingEnabled = false; g.fillStyle = '#888'; g.fillRect(0, 0, 116, 116);
        g.drawImage(p.c, Math.floor(ev.clientX * p.k) - 7, Math.floor(ev.clientY * p.k) - 7, 14.5, 14.5, 0, 0, 116, 116);
        loupe.style.display = tag.style.display = '';
        const x = ev.clientX + 24 + 116 > innerWidth ? ev.clientX - 140 : ev.clientX + 24, y = ev.clientY + 24 + 150 > innerHeight ? ev.clientY - 160 : ev.clientY + 24;
        Object.assign(loupe.style, { left: `${x}px`, top: `${y}px` });
        tag.textContent = at(ev, p).toUpperCase(); Object.assign(tag.style, { left: `${x + 24}px`, top: `${y + 124}px` });
      },
      down: (ev, p) => { add({ kind: 'colour', hex: at(ev, p) }); loupe.animate([{ transform: 'scale(1)' }, { transform: 'scale(.88)' }, { transform: 'scale(1)' }], 180); },
      end: () => { loupe.remove(); tag.remove(); },
    });
  }
  function pickArea() {
    const cut = make('cut'); cut.style.display = 'none';
    let a = null;
    const box = (ev) => ({ x: Math.max(0, Math.min(a.x, ev.clientX)), y: Math.max(0, Math.min(a.y, ev.clientY)), w: Math.abs(ev.clientX - a.x), h: Math.abs(ev.clientY - a.y) });
    return still({
      down: (ev) => { a = { x: ev.clientX, y: ev.clientY }; },
      move: (ev) => { if (!a) return; const b = box(ev); Object.assign(cut.style, { display: '', left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px` }); },
      up: (ev, p) => {
        if (!a) return;
        const b = box(ev); a = null; cut.style.display = 'none';
        if (b.w < 8 || b.h < 8) return;
        const c = document.createElement('canvas'); c.width = Math.round(b.w * p.k); c.height = Math.round(b.h * p.k);
        // by its dots: Firefox won't give back a picture drawn from another one
        c.getContext('2d').putImageData(p.g.getImageData(Math.round(b.x * p.k), Math.round(b.y * p.k), c.width, c.height), 0, 0);
        setMode(null);
        add({ kind: 'image', name: `Snapshot of ${about().site}`, w: c.width, h: c.height, data: c.toDataURL('image/png') });
      },
      end: () => cut.remove(),
    });
  }

  // ------------------------------------------------------------ what the window asks for
  chrome.runtime.onMessage.addListener((m, _from, reply) => {
    if (m?.to !== 'page') return;
    if (m.do === 'toggle') { if (shown) close(); else open(); }
    if (m.do === 'open') {
      open();
      if (m.link) { const url = goes(m.link), hit = url && [...all()].find((e) => e.localName === 'a' && goes(e) === url && called(e)); then(() => (url ? add(linked(url, hit ? called(hit) : '')) : tell({ note: 'That link doesn’t go to a page.' }))); }
      if (m.text) then(() => add({ kind: 'text', text: m.text }));
      if (m.image) { const hit = [...document.images].find((i) => i.currentSrc === m.image || i.src === m.image), i = hit ? imagesOf(hit)[0] : { url: m.image, w: 0, h: 0, name: '' }; then(async () => add({ kind: 'image', url: i.url, w: i.w, h: i.h, name: i.name, data: await bytes(i.url) })); }
    }
    if (m.do === 'ready') { ready = true; waiting.splice(0).forEach((f) => f()); }
    if (m.do === 'close') close();
    if (m.do === 'mode') setMode(m.mode);
    if (m.do === 'side') cross();
    if (m.do === 'moved') remember();
    if (m.do === 'move') { at = { x: at.x + m.x, y: at.y + m.y }; place(); }
    if (m.do === 'images') reply(allImages());
    if (m.do === 'survey') reply({ ...survey(), ...about() });
    if (m.do === 'page') reply({ ...about(), description: (document.querySelector('meta[name="description"], meta[property="og:description"]')?.content ?? '').slice(0, 500), picture: whole(document.querySelector('meta[property="og:image"]')?.content || '') });
    if (m.do === 'font') { void addFont(m.font); }
    if (m.do === 'bytes') { bytes(m.url).then(reply); return true; }
  });
  window.__siloClipper = true;
})();
