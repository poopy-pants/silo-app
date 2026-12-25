/**
 * Writing a document. Markdown works as you type: "# " makes a heading, "- " a list, "1. " a numbered one,
 * "[ ] " a tick box, "> " a quote, and **bold**, *italic*, `code` turn into what they say. Pasted Markdown comes in formatted.
 */
import { Bold, Code, Copy, Italic, Maximize2, PanelRight, Link, List, ListChecks, ListOrdered, Quote, Redo2, RemoveFormatting, Strikethrough, Underline, Undo2, X } from '../icons';
import { useEffect, useRef, useState } from 'react';
import { useStore } from '../store';
import { htmlToMd, inline, looksLikeMd, mdToHtml } from './markdown';
import { wordsIn } from './model';
import { History, mendTicks, tickBack, tickEnter, tickTab, toggleTicks } from './ticks';
import { patch, quiet, rename, toggleDocked, useStudio } from './state';

const run = (cmd: string, value?: string) => document.execCommand(cmd, false, value);

/** The block the caret is in, inside the page. */
function blockAt(page: HTMLElement): HTMLElement | null {
  let n = getSelection()?.anchorNode ?? null;
  while (n && n.parentNode !== page) n = n.parentNode;
  return n instanceof HTMLElement ? n : n ? (n as Node).parentElement : null;
}

export function DocEditor() {
  const id = useStudio((s) => s.writing);
  const el = useStudio((s) => (s.writing ? s.doc.els[s.writing] : undefined));
  const page = useRef<HTMLDivElement>(null);
  const [words, setWords] = useState(0);
  const [title, setTitle] = useState('');
  const started = useRef<string | null>(null);
  const timer = useRef(0);
  const [history] = useState(() => new History());

  const docked = useStudio((s) => s.docked);
  const was = useRef<string | null>(null);
  useEffect(() => {
    // another document opened while one was open at the side: the first one keeps what was written
    if (was.current && was.current !== id && page.current) { clearTimeout(timer.current); quiet(was.current, { html: page.current.innerHTML }); }
    was.current = id;
    if (!id || !el || !page.current) return;
    started.current = el.html ?? '';
    page.current.innerHTML = el.html ?? '';
    mendTicks(page.current);
    history.start(page.current);
    setTitle(el.text ?? '');
    setWords(wordsIn(el.html));
    page.current.focus({ preventScroll: true }); // it may still be sliding in from the side
    document.execCommand('defaultParagraphSeparator', false, 'p');
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Undo and Redo in the Mac's Edit menu are these too
  const back = useRef<(by: 1 | -1) => void>(() => {});
  useEffect(() => {
    const p = page.current, f = (e: InputEvent) => { if (e.inputType === 'historyUndo' || e.inputType === 'historyRedo') { e.preventDefault(); back.current(e.inputType === 'historyUndo' ? -1 : 1); } };
    p?.addEventListener('beforeinput', f);
    return () => p?.removeEventListener('beforeinput', f);
  }, [id]);
  // In the middle, Esc closes it wherever the typing is, a button just pressed included.
  const shut = useRef(() => {});
  useEffect(() => {
    if (docked || !id) return;
    const onKey = (e: KeyboardEvent) => { if (e.key !== 'Escape' || e.defaultPrevented) return; e.preventDefault(); e.stopPropagation(); shut.current(); };
    addEventListener('keydown', onKey, true);
    return () => removeEventListener('keydown', onKey, true);
  }, [docked, id]);

  if (!id || !el) return null;

  const keep = (whole?: unknown) => {
    if (page.current) { mendTicks(page.current); history.note(page.current, whole === true); }
    const html = page.current?.innerHTML ?? '';
    setWords(wordsIn(html));
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => quiet(id, { html }), 400);
  };
  const step = (by: 1 | -1) => { if (page.current) history.go(page.current, by); keep(); };
  back.current = step;
  const close = () => {
    clearTimeout(timer.current);
    const html = page.current?.innerHTML ?? '';
    // one step Undo can take back: from how it was when opened
    if (html !== started.current) { quiet(id, { html: started.current ?? '' }); patch([id], { html }); }
    if (title.trim() !== (el.text ?? '')) rename(id, title.trim() || 'Untitled');
    was.current = null;
    useStudio.setState({ writing: null });
  };

  shut.current = close;

  /** **bold**, *italic*, `code`, ~~struck~~ just before the caret become what they say. */
  const inlineNow = () => {
    const sel = getSelection(), n = sel?.anchorNode;
    if (!n || n.nodeType !== 3) return;
    const text = (n.textContent ?? '').slice(0, sel!.anchorOffset);
    const m = text.match(/(\*\*[^*]+\*\*|__[^_]+__|~~[^~]+~~|`[^`]+`|(?<![*\w])\*[^*\s][^*]*\*|(?<![_\w])_[^_\s][^_]*_)$/);
    if (!m) return;
    const r = document.createRange(); r.setStart(n, text.length - m[0].length); r.setEnd(n, text.length);
    sel!.removeAllRanges(); sel!.addRange(r);
    run('insertHTML', `${inline(m[0])}&#8203;`);
    keep();
  };

  /** Markdown as you type: after a space at the start of a line, or the closing mark of **bold** and the like. */
  const shortcuts = (ev: React.KeyboardEvent) => {
    const box = page.current!;
    if ((ev.metaKey || ev.ctrlKey) && !ev.altKey && ['z', 'y'].includes(ev.key.toLowerCase())) { ev.preventDefault(); return step(ev.shiftKey || ev.key.toLowerCase() === 'y' ? 1 : -1); }
    if (ev.key === ' ') {
      const b = blockAt(box), sel = getSelection();
      const before = b && sel?.anchorNode ? (sel.anchorNode.textContent ?? '').slice(0, sel.anchorOffset) : '';
      const rules: [RegExp, () => void][] = [
        [/^#$/, () => run('formatBlock', 'h1')], [/^##$/, () => run('formatBlock', 'h2')], [/^###$/, () => run('formatBlock', 'h3')],
        [/^[-*+]$/, () => run('insertUnorderedList')], [/^1[.)]$/, () => run('insertOrderedList')],
        [/^>$/, () => run('formatBlock', 'blockquote')],
        [/^\[ ?\]$/, () => toggleTicks(box)],
      ];
      if (b && sel?.anchorNode && b.textContent === before) {
        for (const [re, act] of rules) {
          if (!re.test(before)) continue;
          ev.preventDefault();
          // take away the marks typed, then format
          const r = document.createRange(); r.setStart(sel.anchorNode, 0); r.setEnd(sel.anchorNode, sel.anchorOffset);
          sel.removeAllRanges(); sel.addRange(r); run('delete');
          act(); keep();
          return;
        }
      }
    }
    if (ev.key === '*' || ev.key === '`' || ev.key === '~' || ev.key === '_') setTimeout(inlineNow);
    if (ev.key === ' ' || ev.key === 'Enter') inlineNow();
    if (ev.key === 'Enter' && !ev.shiftKey && tickEnter(box)) { ev.preventDefault(); keep(true); return; }
    if (ev.key === 'Backspace' && !ev.metaKey && !ev.altKey && tickBack(box)) { ev.preventDefault(); keep(true); return; }
    if (ev.key === 'Tab') { ev.preventDefault(); if (!tickTab(box, ev.shiftKey)) run(ev.shiftKey ? 'outdent' : 'indent'); keep(true); }
    if (ev.key === 'Escape') { ev.preventDefault(); close(); }
  };

  const onPaste = (ev: React.ClipboardEvent) => {
    const text = ev.clipboardData.getData('text/plain');
    if (!ev.clipboardData.getData('text/html') && looksLikeMd(text)) { ev.preventDefault(); run('insertHTML', mdToHtml(text)); keep(); }
  };
  const onClick = (ev: React.MouseEvent) => {
    const tick = (ev.target as HTMLElement).closest('.tick');
    const li = tick?.closest('li');
    if (li) { li.setAttribute('data-done', li.getAttribute('data-done') === 'true' ? 'false' : 'true'); keep(true); }
  };

  const T = ({ title: t, on, children }: { title: string; on: () => void; children: React.ReactNode }) => (
    <button title={t} onMouseDown={(e) => e.preventDefault()} onClick={() => { on(); if (!t.startsWith('Undo') && !t.startsWith('Redo')) keep(true); page.current?.focus(); }} className="grid size-8 place-items-center rounded-full text-(--s-soft) hover:bg-(--s-shade)/[0.08] hover:text-(--s-ink)">{children}</button>
  );
  const S = 16;
  return (
    <div className={docked ? 'pointer-events-none fixed bottom-3 right-3 top-[60px] z-[21] flex w-[460px]' : 'fixed inset-0 z-[44] grid place-items-center bg-(--s-veil) p-8 backdrop-blur-[2px]'} onPointerDown={(e) => { if (!docked && e.target === e.currentTarget) close(); }}>
      <div className={`pointer-events-auto flex h-full w-full flex-col overflow-hidden bg-(--s-panel) shadow-(--s-float) ${docked ? 'slide rounded-panel' : 'pop rounded-dialog'} ${docked ? '' : 'max-w-[820px]'}`}>
        <div className="flex items-center gap-2 px-6 pb-2 pt-5">
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Untitled" onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') page.current?.focus(); }}
            className="min-w-0 flex-1 bg-transparent text-big font-medium text-(--s-ink) outline-none placeholder:text-(--s-muted)" />
          <button title="Copy as Markdown" onClick={() => { void navigator.clipboard.writeText(htmlToMd(page.current?.innerHTML ?? '')).catch(() => {}); useStore.setState({ toast: 'Copied as Markdown' }); }} className="grid size-8 place-items-center rounded-full text-(--s-soft) hover:bg-(--s-shade)/[0.08]"><Copy size={16} /></button>
          <button title={docked ? 'Open it in the middle' : 'Keep it at the side, so you can work on the board while you write'} onClick={() => toggleDocked()} className="grid size-8 place-items-center rounded-full text-(--s-soft) hover:bg-(--s-shade)/[0.08]">{docked ? <Maximize2 size={15} /> : <PanelRight size={16} />}</button>
          <button title="Close (Esc)" onClick={close} className="grid size-8 place-items-center rounded-full text-(--s-soft) hover:bg-(--s-shade)/[0.08]"><X size={18} /></button>
        </div>
        <div className="mx-5 flex flex-wrap items-center gap-0.5 rounded-panel bg-(--s-shade)/[0.05] px-2 py-1">
          <select title="Text style" onMouseDown={(e) => e.stopPropagation()} onChange={(e) => { run('formatBlock', e.target.value); e.target.value = ''; keep(); page.current?.focus(); }} value="" className="h-8 rounded-full bg-transparent px-1.5 text-body text-(--s-soft) outline-none">
            <option value="" disabled>Style</option><option value="h1">Heading</option><option value="h2">Subheading</option><option value="p">Text</option><option value="pre">Code</option>
          </select>
          <span className="mx-1 h-5 w-px bg-(--s-shade)/10" />
          <T title="Bold (⌘B)" on={() => run('bold')}><Bold size={S} /></T>
          <T title="Italic (⌘I)" on={() => run('italic')}><Italic size={S} /></T>
          <T title="Underline (⌘U)" on={() => run('underline')}><Underline size={S} /></T>
          <T title="Strikethrough" on={() => run('strikeThrough')}><Strikethrough size={S} /></T>
          <T title="Code" on={() => { const s = getSelection()?.toString() ?? ''; if (s) run('insertHTML', `<code>${s.replace(/</g, '&lt;')}</code>&#8203;`); }}><Code size={S} /></T>
          <span className="mx-1 h-5 w-px bg-(--s-shade)/10" />
          <T title="List" on={() => run('insertUnorderedList')}><List size={S} /></T>
          <T title="Numbered list" on={() => run('insertOrderedList')}><ListOrdered size={S} /></T>
          <T title="Tick boxes" on={() => page.current && toggleTicks(page.current)}><ListChecks size={S} /></T>
          <T title="Quote" on={() => run('formatBlock', 'blockquote')}><Quote size={S} /></T>
          <T title="Link" on={() => { const u = prompt('Link to'); if (u) run('createLink', /^https?:/.test(u) ? u : `https://${u}`); }}><Link size={S} /></T>
          <T title="Clear formatting" on={() => { run('removeFormat'); run('formatBlock', 'p'); }}><RemoveFormatting size={S} /></T>
          <span className="mx-1 h-5 w-px bg-(--s-shade)/10" />
          <T title="Undo (⌘Z)" on={() => step(-1)}><Undo2 size={S} /></T>
          <T title="Redo (⇧⌘Z)" on={() => step(1)}><Redo2 size={S} /></T>
          <span className="ml-auto pr-2 text-small tabular-nums text-(--s-muted)">{words} {words === 1 ? 'word' : 'words'}</span>
        </div>
        <div className={`min-h-0 flex-1 cursor-text overflow-y-auto pb-10 pt-5 ${docked ? 'px-6' : 'px-8'}`} data-scroll onMouseDown={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); page.current?.focus(); const s = getSelection(); if (s && page.current) { s.selectAllChildren(page.current); s.collapseToEnd(); } } }}>
          <div ref={page} contentEditable suppressContentEditableWarning spellCheck className="doc-write select-text text-(--s-ink)"
            onInput={keep} onKeyDown={(e) => { e.stopPropagation(); shortcuts(e); }} onPaste={onPaste} onClick={onClick} />
        </div>
      </div>
    </div>
  );
}
