/**
 * Tick boxes in a document. The Mac's own editing makes a muddle of them (a new line without a box, or beside the
 * last one), so their lines are made, split and ended here; and put right after anything else that changes them.
 */
const bare = (t: string | null) => (t ?? '').replace(/[\u200b\u00a0\s]/g, '');
const isTick = (n: Node | null): n is HTMLElement => n instanceof HTMLElement && n.classList.contains('tick');
const isList = (n: Node | null) => n instanceof Element && (n.tagName === 'UL' || n.tagName === 'OL');
const BLOCK = /^(P|DIV|H[1-6]|UL|OL|PRE|BLOCKQUOTE|TABLE|HR)$/;

const makeTick = () => { const t = document.createElement('span'); t.className = 'tick'; t.contentEditable = 'false'; return t; };
function makeLine(...inside: Node[]) {
  const li = document.createElement('li');
  li.dataset.done = 'false';
  li.append(makeTick(), ...inside);
  return li;
}
const makeList = (...lines: Node[]) => { const u = document.createElement('ul'); u.className = 'ticks'; u.append(...lines); return u; };
/** A line's own writing: not its box, nor a list indented under it. */
const own = (li: Element) => [...li.childNodes].filter((n) => !isTick(n) && !isList(n));
const empty = (li: Element) => !bare(own(li).map((n) => n.textContent).join(''));
/** Something for the caret to stand on when there's nothing else. */
const fill = (li: Element) => { if (empty(li) && !own(li).some((n) => n instanceof Element && n.querySelector?.('img') || (n as Element).tagName === 'BR')) { own(li).forEach((n) => n.remove()); if (isTick(li.firstChild)) li.firstChild.after(document.createElement('br')); else li.prepend(document.createElement('br')); } };

export function caretAt(node: Node, at: number) {
  const r = document.createRange(); r.setStart(node, at); r.collapse(true);
  const s = getSelection(); s?.removeAllRanges(); s?.addRange(r);
}
const atStart = (li: Element) => caretAt(li, isTick(li.firstChild) ? 1 : 0);

/** The tick box line the caret is on. */
export function tickLine(page: HTMLElement): HTMLLIElement | null {
  const n = getSelection()?.anchorNode, li = (n instanceof Element ? n : n?.parentElement)?.closest('li');
  return li && page.contains(li) && li.parentElement?.classList.contains('ticks') ? li : null;
}

/** Puts the tick lists right: every line its one box, and one line never holding two. */
export function mendTicks(page: HTMLElement) {
  if (!page.querySelector('ul.ticks, .tick')) return;
  // a list never sits inside a paragraph
  page.querySelectorAll('p > ul, p > ol').forEach((l) => { const p = l.parentElement; if (p?.tagName === 'P' && p.isConnected) p.replaceWith(...p.childNodes); });
  page.querySelectorAll('ul.ticks ul:not(.ticks)').forEach((u) => { if (u.querySelector(':scope > li[data-done]')) u.className = 'ticks'; });
  page.querySelectorAll<HTMLLIElement>('ul.ticks > li').forEach((li) => {
    let after: Element = li;
    for (const b of [...li.children]) {
      if (b.tagName !== 'DIV' && b.tagName !== 'P') continue;
      // the only writing on the line: just that. Under other writing: a line of its own
      if (!bare(own(li).filter((n) => n !== b).map((n) => n.textContent).join(''))) { b.replaceWith(...b.childNodes); continue; }
      const next = makeLine(...b.childNodes);
      b.remove(); after.after(next); after = next;
    }
  });
  page.querySelectorAll<HTMLLIElement>('ul.ticks > li').forEach((li) => {
    if (!li.dataset.done) li.dataset.done = 'false';
    const mine = [...li.querySelectorAll<HTMLElement>('.tick')].filter((t) => t.closest('li') === li), first = mine[0] ?? makeTick();
    if (li.firstChild !== first) li.prepend(first);
    mine.slice(1).forEach((t) => t.remove());
    if (first.contentEditable !== 'false') first.contentEditable = 'false';
    if (first.childNodes.length) first.after(...first.childNodes); // typed into the box itself
  });
  page.querySelectorAll('.tick').forEach((t) => { if (!t.closest('ul.ticks')) t.remove(); });
  // the caret is never before the box, or in it
  const s = getSelection(), li = s?.isCollapsed ? tickLine(page) : null, n = s?.anchorNode;
  if (li && n && ((n === li && s!.anchorOffset === 0) || li.firstChild!.contains(n))) atStart(li);
}

/** This line is ordinary writing again, and the list goes on after it; an indented one moves out a step first. */
function offList(li: HTMLLIElement) {
  const list = li.parentElement!, rest = [...list.children].slice([...list.children].indexOf(li) + 1), up = list.parentElement?.closest('li');
  if (up) {
    if (rest.length) li.append(makeList(...rest));
    up.after(li);
    if (!list.children.length) list.remove();
    return atStart(li);
  }
  const p = document.createElement('p'), under = [...li.childNodes].filter(isList);
  p.append(...own(li));
  if (!bare(p.textContent) && !p.querySelector('br, img')) p.replaceChildren(document.createElement('br'));
  list.after(p, ...under, ...(rest.length ? [makeList(...rest)] : []));
  li.remove();
  if (!list.children.length) list.remove();
  caretAt(p, 0);
}

/** Enter on a tick box line: another one under it, with what came after the caret; on an empty one, the list is done. True when it was one. */
export function tickEnter(page: HTMLElement): boolean {
  let li = tickLine(page);
  const s = getSelection();
  if (!li || !s?.rangeCount) return false;
  if (!s.isCollapsed) { s.getRangeAt(0).deleteContents(); mendTicks(page); li = tickLine(page) ?? li; }
  if (empty(li)) { offList(li); return true; }
  const r = s.getRangeAt(0).cloneRange(), under = [...li.childNodes].find(isList);
  if (under) r.setEndBefore(under); else r.setEnd(li, li.childNodes.length);
  const next = makeLine(r.extractContents());
  next.querySelectorAll('.tick').forEach((t, i) => i && t.remove());
  li.after(next);
  fill(li); fill(next);
  atStart(next);
  next.scrollIntoView({ block: 'nearest' });
  return true;
}
/** Backspace at the very start of one takes its box away. True when it did. */
export function tickBack(page: HTMLElement): boolean {
  const li = tickLine(page), s = getSelection();
  if (!li || !s?.isCollapsed) return false;
  const r = document.createRange(); r.setStart(li, 0); r.setEnd(s.anchorNode!, s.anchorOffset);
  if (bare(r.toString())) return false;
  offList(li);
  return true;
}
/** Tab puts a line a step under the one above it, ⇧Tab brings it back. True when it was a tick box line. */
export function tickTab(page: HTMLElement, back: boolean): boolean {
  const li = tickLine(page), s = getSelection();
  if (!li || !s?.anchorNode) return false;
  const n = s.anchorNode, at = s.anchorOffset, above = li.previousElementSibling;
  if (back) { if (li.parentElement!.parentElement?.closest('li')) { offList(li); caretAt(n, at); } return true; }
  if (above) { const u = above.querySelector(':scope > ul.ticks'); if (u) u.append(li); else above.append(makeList(li)); caretAt(n, at); }
  return true;
}

/** The button, and "[] ": the lines that are chosen become a tick list, or ordinary lines again. */
export function toggleTicks(page: HTMLElement) {
  const on = tickLine(page);
  if (on) return offList(on);
  // writing that isn't in a paragraph yet
  let p: HTMLElement | null = null;
  const s = getSelection(), was = s?.rangeCount && page.contains(s.anchorNode) ? s.getRangeAt(0).cloneRange() : null;
  for (const n of [...page.childNodes]) {
    if (n instanceof Element && BLOCK.test(n.tagName)) { p = null; continue; }
    if (!p) { p = document.createElement('p'); n.before(p); }
    p.append(n);
  }
  if (!bare(page.textContent) && !page.querySelector('img, table, hr')) page.replaceChildren(); // nothing written yet
  let blocks = [...page.children].filter((b) => was?.intersectsNode(b));
  if (!blocks.length && was?.startContainer === page && page.children.length) blocks = [page.children[Math.min(was.startOffset, page.children.length - 1)]];
  const lines: HTMLLIElement[] = [];
  let spot: Element | null = null;
  for (const b of blocks) {
    spot ??= b;
    if (isList(b)) lines.push(...[...b.children].map((li) => makeLine(...li.childNodes))); else lines.push(makeLine(...b.childNodes));
  }
  if (!lines.length) lines.push(makeLine());
  const list = makeList(...lines);
  if (spot) spot.before(list); else page.append(list);
  blocks.forEach((b) => b.remove());
  lines.forEach(fill);
  // one list with the tick lists right before and after it
  for (const near of [list.previousElementSibling, list.nextElementSibling]) if (near?.matches('ul.ticks')) { if (near === list.previousElementSibling) list.prepend(...near.children); else list.append(...near.children); near.remove(); }
  const last = lines[lines.length - 1];
  caretAt(last, last.childNodes.length - (last.lastChild?.nodeName === 'BR' ? 1 : 0));
}

// ---------------------------------------------------------------- undo

interface Step { html: string; caret: number[] | null }
/** Where the caret is, counted down from the page; writing that's in pieces counts as one. */
function spotOf(page: HTMLElement): number[] | null {
  const s = getSelection();
  let n = s?.anchorNode, at = s?.anchorOffset ?? 0;
  if (!n || !page.contains(n)) return null;
  if (n.nodeType === 3) for (let q = n.previousSibling; q?.nodeType === 3; q = q.previousSibling) at += q.textContent!.length;
  const path = [at];
  for (; n && n !== page; n = n.parentNode) { let i = 0; for (let q = n.previousSibling; q; q = q.previousSibling) if (!(q.nodeType === 3 && q.nextSibling?.nodeType === 3)) i++; path.unshift(i); }
  return path;
}
function goTo(page: HTMLElement, path: number[] | null) {
  if (!path) return;
  let n: Node = page;
  for (const i of path.slice(0, -1)) n = n.childNodes[Math.min(i, n.childNodes.length - 1)] ?? n;
  caretAt(n, Math.min(path[path.length - 1], n.nodeType === 3 ? n.textContent!.length : n.childNodes.length));
}
/** A document's own Undo: how it was after each change, with typing in one go taken as one. */
export class History {
  private steps: Step[] = [];
  private now = 0;
  private last = 0;
  start(page: HTMLElement) { this.steps = [{ html: page.innerHTML, caret: null }]; this.now = 0; this.last = 0; }
  /** `whole`: a change to be taken back by itself, not along with the typing before it. */
  note(page: HTMLElement, whole = false) {
    const html = page.innerHTML, t = Date.now();
    if (html === this.steps[this.now]?.html) return;
    const step = { html, caret: spotOf(page) };
    if (!whole && this.now > 0 && t - this.last < 700) this.steps.splice(this.now, Infinity, step);
    else { this.steps.splice(this.now + 1, Infinity, step); this.now = this.steps.length - 1; if (this.steps.length > 300) { this.steps.shift(); this.now--; } }
    this.last = whole ? 0 : t;
  }
  go(page: HTMLElement, by: 1 | -1): boolean {
    const step = this.steps[this.now + by];
    if (!step) return false;
    this.now += by; this.last = 0;
    page.innerHTML = step.html;
    goTo(page, step.caret);
    return true;
  }
}
