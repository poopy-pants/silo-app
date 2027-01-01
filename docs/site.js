/* Silo's website. No libraries: everything that moves here is a few springs and some measuring. */
{
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const make = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };
document.documentElement.classList.add('js');

// w, h: the picture's shape. tags: what it's found by. pal: its own colours
const PHOTOS = {
  armchair: { w: 1200, h: 1059, tags: ["chair", "interior", "yellow", "living"], pal: ["#513214", "#7F624A", "#BE8A20", "#977F69", "#EBC348"] },
  curve: { w: 1200, h: 1531, tags: ["building", "blue", "architecture", "tower"], pal: ["#1A1D32", "#27416C", "#436A99", "#5B84AE", "#6CB9E0"] },
  cactus: { w: 1200, h: 1470, tags: ["plant", "cactus", "pink", "pot"], pal: ["#30524D", "#C55928", "#FBA15D", "#E6B597", "#F0E1E2"] },
  sofa: { w: 1200, h: 800, tags: ["sofa", "interior", "green", "seat"], pal: ["#0D1919", "#213A38", "#486462", "#B39781", "#DBD2D2"] },
  waves: { w: 1200, h: 2136, tags: ["sea", "outdoors", "blue", "water"], pal: ["#023546", "#056A87", "#329CBC", "#5DAECB", "#A3ABA9"] },
  arches: { w: 1200, h: 1600, tags: ["building", "arch", "white", "steps"], pal: ["#CFCFCF", "#E9E9E9"] },
  cups: { w: 1200, h: 800, tags: ["ceramics", "cup", "warm", "stoneware"], pal: ["#3E2517", "#8D6540", "#C98C44", "#9F8C76", "#DDE1E0"] },
  poppies: { w: 1200, h: 800, tags: ["flowers", "outdoors", "yellow", "blue", "plant"], pal: ["#8D6110", "#017AAA", "#CF7D09", "#38A3C0", "#F9A704"] },
  chair: { w: 1200, h: 1500, tags: ["chair", "black", "blue", "design"], pal: ["#110F11", "#663A1E", "#8A5D3F", "#AD896A", "#85A8AC"] },
  lattice: { w: 1200, h: 800, tags: ["building", "pattern", "blue", "facade"], pal: ["#283035", "#425158", "#586B73", "#2F7798", "#6F838B"] },
  marble: { w: 1200, h: 1800, tags: ["texture", "pink", "blue", "paint"], pal: ["#9A91CB", "#D46FB5", "#80B3D8", "#F087C9", "#A4D8EC"] },
  vases: { w: 1200, h: 800, tags: ["ceramics", "vase", "dark", "still"], pal: ["#0E0C0B", "#38393F", "#4C535D", "#7E8A96"] },
  sprig: { w: 1200, h: 901, tags: ["plant", "leaf", "green", "white"], pal: ["#133C15", "#3A7425", "#659453", "#8CAF7C", "#F0F0F1"] },
  block: { w: 1200, h: 1699, tags: ["building", "white", "architecture", "blue"], pal: ["#444B51", "#6E787F", "#8C979F", "#A8AEB3", "#C0D4E2"] },
  lamp: { w: 1200, h: 803, tags: ["lamp", "interior", "green", "wall"], pal: ["#3F3E3A", "#758579", "#A1B0A5", "#D4D7D3", "#EEEFED"] },
  plates: { w: 1200, h: 800, tags: ["ceramics", "plates", "blue", "wood"], pal: ["#1E1F20", "#364F60", "#53768D", "#957664", "#789EB9"] },
  stool: { w: 1200, h: 1799, tags: ["stool", "chair", "blue", "wood"], pal: ["#7993A4", "#99B3C5", "#D7D3D1"] },
  road: { w: 1200, h: 1800, tags: ["road", "outdoors", "desert", "red"], pal: ["#302E2F", "#895344", "#A46A59", "#C08371", "#9A9FAC"] },
  pyramid: { w: 1200, h: 807, tags: ["building", "facade", "white", "balconies"], pal: ["#4E4B4E", "#73706F", "#8F8D8B", "#B6B6B5", "#C6D6DF"] },
  rainbow: { w: 1200, h: 800, tags: ["colour", "pattern", "bright", "tunnel"], pal: ["#A2030C", "#066E7E", "#F85605", "#04A7B9", "#FBC306"] },
  jungle: { w: 1200, h: 800, tags: ["plant", "outdoors", "green", "leaves"], pal: ["#022619", "#146C24", "#2F543A", "#587B59", "#95A684"] },
  mug: { w: 1200, h: 800, tags: ["ceramics", "cup", "white", "still"], pal: ["#99968E", "#C6C5C6", "#E4E4E4"] },
  lake: { w: 1200, h: 800, tags: ["lake", "outdoors", "mountain", "blue"], pal: ["#1A1A15", "#05363F", "#0F5766", "#875B57", "#B97161"] },
  girders: { w: 1200, h: 800, tags: ["building", "pattern", "dark", "steel"], pal: ["#11121F", "#363D4A", "#555E6B", "#798189", "#C1C3B9"] },
  ripple: { w: 1200, h: 1800, tags: ["texture", "white", "pattern", "lines"], pal: ["#A9ADBC", "#D4D8E2", "#EFF1F7"] },
};
const src = (n) => `photos/${n}.webp`;

let quiet;
const toast = (words) => { const t = $('#toast'); t.textContent = words; t.classList.add('on'); clearTimeout(quiet); quiet = setTimeout(() => t.classList.remove('on'), 1800); };

/* ---- light and dark ---- */
$('#theme').onclick = () => {
  const r = document.documentElement, dark = r.dataset.theme ? r.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  r.dataset.theme = dark ? 'light' : 'dark';
  try { localStorage.setItem('silo-site-theme', r.dataset.theme); } catch { /* it just isn't remembered */ }
};

/* ---- the canvas at the top ---- */
{
  const box = $('#pieces'), hero = $('.hero'), line = $('#wire-line'), head = $('#wire-head');
  const chip = (c, name) => `<div class="piece chip" style="--c:${c}"><b></b><span><strong>${name}</strong>${c}</span></div>`;
  const pic = (n) => `<div class="piece"><img src="${src(n)}" alt="" draggable="false"></div>`;
  // at: where it lies when it's a mess, from the middle, as shares of the canvas; size; a tilt. slot: its cells in the tidy grid at its side
  const wide = {
    armchair: { html: pic('armchair'), at: [-.375, -.2], size: [262, 226], r: -3, slot: ['l', 0, 0, 2, 2] },
    cactus: { html: pic('cactus'), at: [-.445, .15], size: [132, 166], r: 4, slot: ['l', 2, 0, 1, 2] },
    note: { html: '<div class="piece note">Start with the yellow chair. Everything else can be quieter.</div>', at: [-.298, .15], size: [190, 100], r: -2, slot: ['l', 0, 2, 2, 1] },
    butter: { html: chip('#EBC348', 'Butter'), at: [-.265, -.37], size: [104, 128], r: 7, slot: ['l', 2, 2, 1, 1] },
    arches: { html: pic('arches'), at: [-.345, .37], size: [150, 186], r: -5, slot: ['l', 0, 3, 1, 2] },
    plates: { html: pic('plates'), at: [-.208, .36], size: [190, 132], r: 3, slot: ['l', 1, 3, 2, 2] },
    sofa: { html: pic('sofa'), at: [.285, -.335], size: [232, 154], r: 3, slot: ['r', 0, 0, 2, 1] },
    blue: { html: chip('#436A99', 'Harbour'), at: [.438, -.3], size: [104, 128], r: -6, slot: ['r', 2, 0, 1, 1] },
    curve: { html: pic('curve'), at: [.412, .01], size: [172, 214], r: 2, slot: ['r', 0, 1, 1, 2] },
    todo: { html: '<div class="piece todo"><strong>This week</strong><label><input type="checkbox" checked><span>Measure the wall</span></label><label><input type="checkbox" checked><span>Order samples</span></label><label><input type="checkbox"><span>Find a lamp</span></label></div>', at: [.282, .1], size: [196, 142], r: -3, slot: ['r', 1, 1, 2, 2] },
    pile: { html: `<div class="piece pile"><img src="${src('waves')}" alt="" draggable="false"><img src="${src('marble')}" alt="" draggable="false"><img src="${src('stool')}" alt="" draggable="false"></div>`, at: [.24, .37], size: [136, 168], r: 0, slot: ['r', 0, 3, 2, 2], inset: .15 },
    poppies: { html: pic('poppies'), at: [.395, .36], size: [216, 146], r: -4, slot: ['r', 2, 3, 1, 2] },
  };
  const narrow = {
    armchair: { at: [-.3, -.335], size: [150, 130], r: -4, slot: ['t', 0, 0, 2, 2] }, cactus: { at: [.34, -.35], size: [92, 116], r: 5, slot: ['t', 2, 0, 1, 2] },
    butter: { at: [.05, -.38], size: [66, 80], r: 6, slot: ['t', 3, 0, 1, 1] }, blue: { at: [.115, -.285], size: [66, 80], r: -5, slot: ['t', 3, 1, 1, 1] },
    curve: { at: [-.35, .3], size: [96, 120], r: 4, slot: ['b', 0, 0, 1, 2] }, sofa: { at: [.27, .235], size: [146, 97], r: 3, slot: ['b', 1, 0, 2, 1] },
    note: { at: [-.03, .335], size: [150, 88], r: -3, slot: ['b', 1, 1, 2, 1] }, poppies: { at: [.35, .35], size: [104, 72], r: -5, slot: ['b', 3, 0, 1, 2] },
  };
  let W = 0, H = 0, K = 1, phone = false, tidy = false, top = 10, held = null, running = false, last = 0;
  const all = new Map();
  // phone: too narrow for pieces at both sides of the words, so they're over and under them. K: how big they are on this screen
  const measure = () => { W = hero.clientWidth; H = hero.clientHeight; phone = W < 1180; K = phone ? clamp(Math.min(W / 390, H / 850), .78, 1.6) : clamp(Math.min(W / 1440, H / 880), .78, 1.5); };
  const place = (p) => {
    const d = phone ? narrow[p.id] : wide[p.id];
    if (!d) { if (!p.extra) p.el.hidden = true; return; }
    p.el.hidden = false;
    if (!tidy) { box.style.setProperty('--f', phone ? '13px' : '15.5px'); p.to = { x: W / 2 + (p.moved?.x ?? d.at[0]) * W, y: H / 2 + (p.moved?.y ?? d.at[1]) * H, w: d.size[0], h: d.size[1], r: d.r }; return; }
    const [side, c, r, cw, ch] = d.slot, gap = phone ? 7 : 9;
    let cell, x0, y0;
    if (phone) { cell = Math.min((W - 32 - gap * 3) / 4, ((H - $('.say').offsetHeight + 54) / 2 - 76 - 24 - gap) / 2, ((H - $('.say').offsetHeight) / 2 - 92 - 20 - gap + 27) / 2); x0 = (W - cell * 4 - gap * 3) / 2; y0 = side === 't' ? 76 : H - 92 - cell * 2 - gap; }
    else { cell = Math.min(118 * K, ((W - $('.say').offsetWidth) / 2 - 16 - 20 - gap * 2) / 3, (H - 120 - 40 - gap * 4) / 5); const wd = cell * 3 + gap * 2; x0 = side === 'l' ? Math.max(16, (W - $('.say').offsetWidth) / 4 - wd / 2) : W - Math.max(16, (W - $('.say').offsetWidth) / 4 - wd / 2) - wd; y0 = (H - cell * 5 - gap * 4) / 2 + 22; }
    box.style.setProperty('--f', `${clamp(cell * .135, 10.5, 17)}px`);
    let w = cw * cell + (cw - 1) * gap, h = ch * cell + (ch - 1) * gap;
    const x = x0 + c * (cell + gap) + w / 2, y = y0 + r * (cell + gap) + h / 2;
    if (wide[p.id].inset) { w *= 1 - wide[p.id].inset * 2; h *= 1 - wide[p.id].inset; }
    p.to = { x, y, w, h, r: 0 };
  };
  const draw = (p) => {
    const a = p.now; p.el.style.transform = `translate3d(${a.x - a.w / 2}px, ${a.y - a.h / 2}px, 0) rotate(${a.r}deg) scale(${a.s})`; p.el.style.opacity = clamp(a.s / K * 2 - .6, 0, 1);
    const w = Math.round(a.w * 2) / 2, h = Math.round(a.h * 2) / 2; if (w !== p.w) p.el.style.width = `${p.w = w}px`; if (h !== p.h) p.el.style.height = `${p.h = h}px`;
  };
  // the arrow goes from the edge of one to the edge of the other, and follows them
  const edge = (p, to) => { const a = p.now, dx = to.x - a.x, dy = to.y - a.y, k = Math.min((a.w * a.s / 2 + 9) / Math.abs(dx || 1), (a.h * a.s / 2 + 9) / Math.abs(dy || 1)); return { x: a.x + dx * k, y: a.y + dy * k }; };
  const wire = () => {
    const a = all.get('note'), b = all.get('armchair'); $('#wire').style.opacity = tidy || phone || a.now.s < K * .9 ? 0 : 1;
    const m = { x: (a.now.x + b.now.x) / 2 + (a.now.y - b.now.y) * .3, y: (a.now.y + b.now.y) / 2 - (a.now.x - b.now.x) * .3 }, s = edge(a, m), e = edge(b, m), t = Math.atan2(e.y - m.y, e.x - m.x);
    line.setAttribute('d', `M${s.x} ${s.y}Q${m.x} ${m.y} ${e.x} ${e.y}`);
    head.setAttribute('d', `M${e.x - 13 * Math.cos(t - .5)} ${e.y - 13 * Math.sin(t - .5)}L${e.x} ${e.y}L${e.x - 13 * Math.cos(t + .5)} ${e.y - 13 * Math.sin(t + .5)}`);
  };
  const step = (time) => {
    const dt = Math.min(.032, (time - last) / 1000 || .016); last = time; let busy = false;
    for (const p of all.values()) {
      if (p.el.hidden) continue;
      if (time < p.wait) { busy = true; continue; }
      const k = p === held ? 620 : 170, c = p === held ? 44 : 19;
      for (const i of ['x', 'y', 'w', 'h', 'r', 's']) {
        const to = i === 's' ? (tidy ? 1 : K) * (p === held ? 1.04 : 1) : p.to[i], v = p.v[i] + ((to - p.now[i]) * k - p.v[i] * c) * dt;
        p.v[i] = v; p.now[i] += v * dt; if (calm) { p.now[i] = to; p.v[i] = 0; }
        if (Math.abs(to - p.now[i]) > .02 || Math.abs(p.v[i]) > .05) busy = true;
      }
      if (p === held) p.to.r = clamp(p.v.x * .006, -9, 9);
      draw(p);
    }
    wire(); running = busy || !!held; if (running) requestAnimationFrame(step);
  };
  const wake = () => { if (!running) { running = true; last = performance.now(); requestAnimationFrame(step); } };
  const add = (id, html, wait = 0, from = { x: W / 2, y: H / 2 }) => {
    const el = make(html), p = { id, el, now: { ...from, w: 120, h: 120, r: 0, s: .3 }, v: { x: 0, y: 0, w: 0, h: 0, r: 0, s: 0 }, to: { ...from, w: 120, h: 120, r: 0 }, wait: performance.now() + wait };
    el.style.zIndex = ++top; el.style.opacity = 0; box.append(el); all.set(id, p);
    el.addEventListener('pointerdown', (e) => {
      if (e.button || e.target.closest('label')) return;
      const dx = e.clientX - p.now.x, dy = e.clientY - p.now.y, at = [e.clientX, e.clientY]; let far = false;
      el.setPointerCapture(e.pointerId); el.style.zIndex = ++top; el.classList.add('held'); held = p; wake();
      const move = (ev) => { if (Math.hypot(ev.clientX - at[0], ev.clientY - at[1]) > 4) far = true; p.to.x = clamp(ev.clientX - dx, 20, W - 20); p.to.y = clamp(ev.clientY - dy, 20, H - 20); wake(); };
      const up = () => {
        el.removeEventListener('pointermove', move); el.classList.remove('held'); held = null; p.to.r = tidy || p.extra ? 0 : (phone ? narrow : wide)[id]?.r ?? 0;
        if (far && !tidy) p.moved = { x: (p.to.x - W / 2) / W, y: (p.to.y - H / 2) / H };
        if (!far && el.matches('.pile')) { el.prepend(el.lastElementChild); }
        wake();
      };
      el.addEventListener('pointermove', move); el.addEventListener('pointerup', up, { once: true }); el.addEventListener('pointercancel', up, { once: true });
    });
    return p;
  };
  const size = () => { if (hero.clientWidth === W && hero.clientHeight === H) return; measure(); for (const p of all.values()) { if (p.extra) { p.to.x = clamp(p.to.x, 30, W - 30); p.to.y = clamp(p.to.y, 30, H - 30); } else place(p); } wake(); };
  measure();
  Object.entries(wide).forEach(([id, d], i) => { const p = add(id, d.html, 260 + i * 55); place(p); p.now.w = p.to.w; p.now.h = p.to.h; });
  new ResizeObserver(size).observe(hero); wake();

  const tidyButton = $('#tidy');
  tidyButton.onclick = () => {
    tidy = !tidy; tidyButton.setAttribute('aria-pressed', tidy); $('span', tidyButton).textContent = tidy ? 'Mess it up' : 'Tidy up';
    let i = 0; for (const p of all.values()) { if (p.extra) { if (tidy) { p.el.remove(); all.delete(p.id); } continue; } p.moved = null; place(p); p.wait = performance.now() + i++ * 26; }
    wake();
  };
  const notes = ['Ask about the floor', 'More like this one', 'Too much? Maybe not.', 'Call the carpenter'], colours = [['#5FE5CA', 'Mint'], ['#C55928', 'Terracotta'], ['#9A91CB', 'Lilac'], ['#2F543A', 'Forest']], pictures = ['rainbow', 'chair', 'lattice', 'vases', 'road', 'sprig']; let n = 0;
  $$('[data-add]').forEach((b) => b.onclick = () => {
    const kind = b.dataset.add, i = n++, r = b.getBoundingClientRect(), o = hero.getBoundingClientRect(), f = pictures[i % pictures.length], ph = PHOTOS[f], big = phone ? 96 : 150;
    const p = add(`x${i}`, kind === 'note' ? `<div class="piece note">${notes[i % notes.length]}</div>` : kind === 'colour' ? chip(...colours[i % colours.length]) : pic(f), 0, { x: r.left + r.width / 2 - o.left, y: r.top - o.top });
    const s = kind === 'note' ? [phone ? 120 : 160, phone ? 62 : 82] : kind === 'colour' ? [phone ? 72 : 100, phone ? 88 : 124] : [big, big * ph.h / ph.w], side = i % 2 ? 1 : -1;
    p.extra = true; p.to = { x: W / 2 + side * W * (phone ? .12 + .07 * (i % 4) : .15 + .045 * (i % 4)), y: H - (phone ? 180 : 150) * K - (i % 3) * 24, w: s[0], h: s[1], r: side * 3 };
    const extra = [...all.values()].filter((q) => q.extra); if (extra.length > 14) { extra[0].el.remove(); all.delete(extra[0].id); }
    wake();
  });
}

/* ---- the words that light up as they're read ---- */
const words = $('#words');
for (const n of [...words.childNodes]) if (n.nodeType === 3) n.replaceWith(...n.textContent.split(/(\s+)/).map((t) => (t.trim() ? make(`<span class="w">${t}</span>`) : t)));
const lit = $$('.w, .in', words), screen = $('#screen');
const scrolled = () => {
  $('.top').classList.toggle('on', scrollY > 60);
  const r = words.getBoundingClientRect(), vh = innerHeight, part = calm ? 1 : (vh * .86 - r.top) / (r.height + vh * .34);
  if (r.bottom > -vh && r.top < vh * 1.2) lit.forEach((el, i) => { const o = clamp(part * (lit.length + 3) - i, 0, 1); el.style.setProperty('--o', el.matches('.in') ? o : .16 + o * .84); el.style.setProperty('--s', .6 + o * .4); });
  const s = screen.getBoundingClientRect(); if (!calm && s.top < vh * 1.1 && s.bottom > 0) screen.style.setProperty('--z', .84 + .16 * clamp((vh - s.top) / (vh * .8), 0, 1));
};
let due = false; addEventListener('scroll', () => { if (!due) { due = true; requestAnimationFrame(() => { due = false; scrolled(); }); } }, { passive: true }); addEventListener('resize', scrolled); scrolled();

/* ---- the library ---- */
{
  const shelf = $('#shelf'), find = $('#find'), names = Object.keys(PHOTOS);
  const figs = names.map((n) => { const f = make(`<figure><img src="${src(n)}" alt="${PHOTOS[n].tags.slice(0, 3).join(', ')}" loading="lazy" width="${PHOTOS[n].w}" height="${PHOTOS[n].h}"><figcaption>${PHOTOS[n].tags.slice(0, 2).join(', ')}</figcaption></figure>`); shelf.append(f); return [n, f]; });
  const picks = ['chair', 'building', 'plant', 'ceramics', 'outdoors', 'blue'];
  const shows = (n) => find.value.toLowerCase().split(/[\s,]+/).filter((q) => q && q !== '-').every((q) => { const no = q[0] === '-', w = no ? q.slice(1) : q; return PHOTOS[n].tags.some((t) => t.startsWith(w) || (w.length > 3 && t.startsWith(w.replace(/s$/, '')))) !== no; });
  const lay = () => {
    const W = shelf.clientWidth, cols = W > 1050 ? 6 : W > 760 ? 5 : W > 520 ? 4 : 3, gap = W > 520 ? 12 : 8; let count = 0;
    const on = figs.filter(([n, f]) => { const s = shows(n); f.classList.toggle('out', !s); f.ariaHidden = !s; count += s; return s; });
    const many = Math.min(cols, Math.max(on.length, W > 760 ? 4 : 2)), w = (W - gap * (many - 1)) / many, tall = Array(many).fill(0);
    const at = on.map(([n, f]) => { const c = tall.indexOf(Math.min(...tall)), h = w * clamp(PHOTOS[n].h / PHOTOS[n].w, .66, 1.45), p = { f, c, y: tall[c], h }; tall[c] += h + gap; return p; });
    // the last of each column gives or takes a little, so they all end together
    if (on.length >= many * 2) { const end = tall.reduce((a, b) => a + b) / many; tall.forEach((t, c) => { const col = at.filter((p) => p.c === c), share = (end - t) / col.length; col.forEach((p, i) => { p.y += share * i; p.h += share; }); tall[c] = end; }); }
    for (const p of at) { p.f.style.width = `${w}px`; p.f.style.height = `${p.h}px`; p.f.style.transform = `translate(${p.c * (w + gap)}px, ${p.y}px)`; }
    shelf.style.height = `${Math.max(...tall, 200) - gap}px`; $('#count').textContent = count === names.length ? `${count} pictures` : count ? `${count} of ${names.length}` : 'Nothing like that here';
    $$('#tags button').forEach((b) => b.setAttribute('aria-pressed', find.value.trim().toLowerCase() === b.textContent.toLowerCase()));
  };
  $('#tags').append(...picks.map((t) => { const b = make(`<button>${t[0].toUpperCase() + t.slice(1)}</button>`); b.onclick = () => { find.value = find.value.trim().toLowerCase() === t ? '' : t; lay(); }; return b; }));
  find.oninput = lay; let was = 0; new ResizeObserver(() => { if (shelf.clientWidth !== was) { was = shelf.clientWidth; lay(); } }).observe(shelf); lay();
}

/* ---- a stack ---- */
{
  const box = $('#stack'), pics = ['block', 'pyramid', 'lattice', 'girders', 'curve'], button = make('<button class="fan" aria-expanded="false" aria-label="Open the stack"></button>'), n = make(`<span class="n">${pics.length}</span>`);
  box.append(button, ...pics.map((p) => make(`<img src="${src(p)}" alt="" loading="lazy">`)), n); const imgs = $$('img', box); let open = false;
  const lay = () => {
    const W = box.clientWidth, H = box.clientHeight, s = Math.min(H * .62, W * .42); button.ariaExpanded = open; button.ariaLabel = open ? 'Close the stack' : 'Open the stack'; n.style.opacity = open ? 0 : 1; n.style.transform = `translate(${s * .2}px, ${s * .44}px)`;
    const few = W < 480 ? 3 : 5, gap = 10, w = Math.min((W - 44 - gap * (few - 1)) / few, 130), h = few === 3 ? Math.min(w * 1.2, (H - 50) / 2) : Math.min(w * 1.7, H - 60);
    imgs.forEach((im, i) => { const top = i === imgs.length - 1, a = [-9, 7, -4, 10, 0][i], row = Math.floor(i / few), inRow = row ? imgs.length - few : Math.min(few, imgs.length), rows = Math.ceil(imgs.length / few);
      im.style.width = `${open ? w : s * (top ? .82 : .76)}px`; im.style.height = `${open ? h : s * (top ? 1 : .92)}px`; im.style.transitionDelay = `${open ? i * 35 : (4 - i) * 20}ms`;
      im.style.transform = open ? `translate(-50%, -50%) translate(${((i % few) - (inRow - 1) / 2) * (w + gap)}px, ${(row - (rows - 1) / 2) * (h + gap)}px)` : `translate(-50%, -50%) translate(${a * s * .012}px, 0) rotate(${a}deg)`; });
  };
  button.onclick = () => { open = !open; lay(); }; new ResizeObserver(lay).observe(box);
}

/* ---- an arrow ---- */
{
  const box = $('#arrow'), dot = $('.dot', box), from = $('.from', box), to = $('.to', box), [hit, line, tip] = $$('path', box); let bend = -58;
  const draw = () => {
    const t = +$('#thick').value, s = { x: from.offsetLeft + from.offsetWidth + 10, y: from.offsetTop + from.offsetHeight * .5 }, e = { x: to.offsetLeft + to.offsetWidth * .5, y: to.offsetTop - 10 }, L = Math.hypot(e.x - s.x, e.y - s.y) || 1, nx = (e.y - s.y) / L, ny = -(e.x - s.x) / L;
    const m = { x: (s.x + e.x) / 2 - nx * bend, y: (s.y + e.y) / 2 - ny * bend }, c = { x: 2 * m.x - (s.x + e.x) / 2, y: 2 * m.y - (s.y + e.y) / 2 }, a = Math.atan2(e.y - c.y, e.x - c.x), h = 8 + t * 2.7, b = { x: e.x - Math.cos(a) * h * .7, y: e.y - Math.sin(a) * h * .7 };
    const d = `M${s.x} ${s.y}Q${c.x} ${c.y} ${b.x} ${b.y}`; hit.setAttribute('d', d); line.setAttribute('d', d); line.style.strokeWidth = t;
    tip.setAttribute('d', `M${e.x} ${e.y}L${e.x - h * Math.cos(a - .5)} ${e.y - h * Math.sin(a - .5)}L${e.x - h * Math.cos(a + .5)} ${e.y - h * Math.sin(a + .5)}Z`); tip.style.strokeWidth = 3; dot.style.transform = `translate(${m.x}px, ${m.y}px)`;
    return { mx: (s.x + e.x) / 2, my: (s.y + e.y) / 2, nx, ny };
  };
  dot.onpointerdown = (ev) => { ev.preventDefault(); dot.setPointerCapture(ev.pointerId); dot.onpointermove = (q) => { const r = box.getBoundingClientRect(), k = draw(), x = clamp(q.clientX - r.left, 16, r.width - 16), y = clamp(q.clientY - r.top, 16, r.height - 16); bend = -((x - k.mx) * k.nx + (y - k.my) * k.ny); draw(); }; };
  dot.onpointerup = dot.onpointercancel = () => { dot.onpointermove = null; }; dot.onkeydown = (ev) => { const d = { ArrowUp: -12, ArrowDown: 12 }[ev.key]; if (d) { ev.preventDefault(); bend = clamp(bend + d, -130, 130); draw(); } };
  $('#thick').oninput = draw; new ResizeObserver(draw).observe(box);
}

/* ---- colours from a picture ---- */
{
  const box = $('#colours'), pics = ['poppies', 'cactus', 'marble', 'jungle'], light = (c) => { const v = parseInt(c.slice(1), 16); return ((v >> 16) * 299 + ((v >> 8) & 255) * 587 + (v & 255) * 114) / 1000 > 150; };
  box.append(make(`<div class="show">${pics.map((p) => `<img src="${src(p)}" alt="" loading="lazy">`).join('')}</div>`), make('<div class="pal"></div>'), make(`<div class="pick">${pics.map((p) => `<button aria-label="The ${p} picture"><img src="${src(p)}" alt="" loading="lazy"></button>`).join('')}</div>`));
  const pal = $('.pal', box); pal.append(...PHOTOS[pics[0]].pal.map(() => document.createElement('button')));
  const pick = (i) => { $$('.show img', box).forEach((im, j) => { im.style.opacity = +(i === j); }); $$('.pick button', box).forEach((b, j) => b.setAttribute('aria-pressed', i === j)); $$('button', pal).forEach((b, j) => { const c = PHOTOS[pics[i]].pal[j]; b.style.setProperty('--c', c); b.style.color = light(c) ? '#172033' : '#fff'; b.textContent = c; b.ariaLabel = `Copy ${c}`; }); };
  pal.onclick = async (e) => { const c = e.target.closest('button')?.textContent; if (!c) return; try { await navigator.clipboard.writeText(c); toast(`${c} copied`); } catch { toast(c); } };
  $$('.pick button', box).forEach((b, i) => { b.onclick = () => pick(i); }); pick(0);
}

/* ---- a grid ---- */
{
  const box = $('#grid'), cells = [['lake', 2, 1], ['stool', 1, 2], ['cups', 2, 1], ['sprig', 1, 1], ['rainbow', 2, 1], ['road', 1, 2], ['mug', 1, 1], ['lamp', 2, 1]], sheet = make('<div class="sheet"></div>'), pull = make('<div class="pull" role="slider" tabindex="0" aria-label="Columns" aria-valuemin="3"></div>'), note = make('<span class="cols"></span>');
  sheet.append(...cells.map(([n]) => make(`<div><img src="${src(n)}" alt="" loading="lazy" draggable="false"></div>`))); box.append(sheet, pull, note); let cols = 5, cell = 90; const gap = 8;
  const pack = (k) => { const full = new Set(), at = []; let rows = 0; for (const [, w, h] of cells) for (let r = 0, done = false; !done; r++) for (let c = 0; c + Math.min(w, k) <= k && !done; c++) { let free = true; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (full.has(`${c + x},${r + y}`)) free = false; if (free) { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) full.add(`${c + x},${r + y}`); at.push([c, r, w, h]); rows = Math.max(rows, r + h); done = true; } } return { at, rows }; };
  const most = () => (box.clientWidth < 480 ? 5 : 7);
  const lay = (x) => {
    cols = clamp(cols, 3, most()); const pad = sheet.offsetLeft, room = box.clientWidth - pad - 50, H = box.clientHeight - pad - 18, { at, rows } = pack(cols); cell = Math.min((room - gap * (most() - 1)) / most() * 1.35, (room - gap * (cols - 1)) / cols, (H - gap * (rows - 1)) / rows);
    [...sheet.children].forEach((d, i) => { const [c, r, w, h] = at[i]; d.style.width = `${w * cell + (w - 1) * gap}px`; d.style.height = `${h * cell + (h - 1) * gap}px`; d.style.transform = `translate(${c * (cell + gap)}px, ${r * (cell + gap)}px)`; });
    const wd = cols * cell + (cols - 1) * gap; pull.style.left = `${pad + (x ?? wd)}px`; pull.style.transition = x === undefined ? 'left .45s var(--out)' : 'none'; pull.style.height = `${rows * cell + (rows - 1) * gap}px`; pull.style.top = `${pad}px`; note.textContent = `${cols} columns`; pull.setAttribute('aria-valuemax', most()); pull.setAttribute('aria-valuenow', cols);
  };
  pull.onpointerdown = (e) => { e.preventDefault(); pull.setPointerCapture(e.pointerId); const x0 = e.clientX, was = cols, w0 = pull.offsetLeft + 12 - sheet.offsetLeft, step = (box.clientWidth - 80) / most() * .62; pull.onpointermove = (m) => { cols = clamp(was + Math.round((m.clientX - x0) / step), 3, most()); lay(clamp(w0 + m.clientX - x0, 90, box.clientWidth - sheet.offsetLeft - 30)); }; };
  pull.onpointerup = pull.onpointercancel = () => { pull.onpointermove = null; lay(); }; pull.onkeydown = (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); cols += d; lay(); } }; new ResizeObserver(() => lay()).observe(box);
}

/* ---- the clipper ---- */
{
  const got = $('#got'), send = $('#send'), took = [];
  $$('[data-clip]').forEach((b) => b.onclick = () => {
    if (b.matches('.took')) return; b.classList.add('took'); took.push(b); $('em', got)?.remove();
    const kind = b.dataset.clip, html = kind === 'image' ? `<img src="${src(b.dataset.name)}" alt="A picture">` : kind === 'font' ? '<i class="f" style="font-style:normal">Aa</i>' : kind === 'text' ? '<i class="x" style="font-style:normal">Cups and bowls thrown by hand</i>' : '', land = () => { const s = make(`<span>${html}</span>`); if (kind === 'colour') s.style.background = b.style.getPropertyValue('--c'); got.append(s); send.disabled = false; };
    if (calm) return land();
    const a = b.getBoundingClientRect(), t = got.getBoundingClientRect(), f = make('<div class="flying"></div>'), c = b.cloneNode(true); c.removeAttribute('class'); c.style.cssText = `width:100%;height:100%;font:${getComputedStyle(b).font};text-align:left;color:#33261c;background:${kind === 'colour' ? b.style.getPropertyValue('--c') : 'none'}`; $('img', c)?.setAttribute('style', 'width:100%;height:100%;object-fit:cover'); f.append(c);
    f.style.cssText = `left:${a.left}px;top:${a.top}px;width:${a.width}px;height:${a.height}px`; document.body.append(f); const x = t.left + 30 + (took.length - 1) * 62 - a.left - a.width / 2, y = t.top + 30 - a.top - a.height / 2, s = Math.min(54 / a.width, 54 / a.height);
    f.animate([{ transform: 'none' }, { transform: `translate(${x * .4}px, ${y * .3 - 50}px) scale(${.5 + s / 2})`, offset: .45 }, { transform: `translate(${x}px, ${y}px) scale(${s})`, opacity: .9 }], { duration: 560, easing: 'cubic-bezier(.5, 0, .2, 1)' }).onfinish = () => { f.remove(); land(); };
  });
  send.onclick = () => { send.disabled = true; got.classList.add('sent'); toast('In Silo, this would be on your canvas now'); setTimeout(() => { got.classList.remove('sent'); got.replaceChildren(make('<em>Sent. Clip some more?</em>')); took.splice(0).forEach((b) => b.classList.remove('took')); }, calm ? 0 : 700); };
}

/* ---- the download that fits this computer ---- */
{
  const ua = navigator.userAgent, touch = /iPhone|iPad|Android/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1), os = touch ? '' : /Mac/.test(ua) ? 'mac' : /Win/.test(ua) ? 'windows' : /Linux|X11/.test(ua) ? 'linux' : '', li = (o) => $(`#systems [data-os=${o}]`), name = { mac: 'Mac', windows: 'Windows', linux: 'Linux' }[os];
  const top = $('[data-download]'); if (touch) top.href = '#download'; if (os) { li(os).classList.add('you'); $('#systems').prepend(li(os)); top.textContent = `Download for ${name}`; }
  // straight to the newest installers, when GitHub answers; otherwise the links go to its page of them
  fetch('https://api.github.com/repos/poopy-pants/silo-app/releases/latest').then((r) => (r.ok ? r.json() : Promise.reject())).then((r) => {
    const file = (...ends) => ends.map((e) => r.assets.find((a) => a.name.toLowerCase().endsWith(e))).find(Boolean), set = (o, f) => { if (f) $('a', li(o)).href = f.browser_download_url; };
    set('mac', file('.dmg')); set('windows', file('.exe', '.msi')); set('linux', file('.appimage', '.deb')); if (os) top.href = $('a', li(os)).href; $('#version').textContent = `Free, for Mac, Windows and Linux. Version ${r.tag_name.replace(/^v/, '')}.`;
  }).catch(() => {});
}

/* ---- things come in as they're reached ---- */
$$('.head, .finder, .tile, .big, .rest dl, .copy, .web, .yours h2, .yours dl').forEach((el) => el.classList.add('up'));
const seen = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('seen'); seen.unobserve(e.target); } }), { threshold: .12 }); $$('.up, #mark').forEach((el) => seen.observe(el));
}
