/**
 * A small Markdown reader for notes and documents: headings, bold, italic, strikethrough, code, links,
 * lists, tick boxes, quotes and lines. Everything typed is escaped first, so nothing in it runs.
 */
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Bold, italic, code and links within a line. */
export function inline(text: string): string {
  const codes: string[] = [];
  let s = esc(text).replace(/`([^`]+)`/g, (_, c) => `\u0000${codes.push(c) - 1}\u0000`);
  s = s
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>')
    .replace(/\*\*([^*]+)\*\*|__([^_]+)__/g, (_, a, b) => `<strong>${a ?? b}</strong>`)
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
    .replace(/(^|[^_\w])_([^_\s][^_]*)_(?!\w)/g, '$1<em>$2</em>')
    .replace(/~~([^~]+)~~/g, '<s>$1</s>');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[+i]}</code>`);
}

/** Markdown to HTML. */
export function mdToHtml(md: string): string {
  const out: string[] = [], lines = md.replace(/\r\n?/g, '\n').split('\n');
  let list: 'ul' | 'ol' | null = null, para: string[] = [], code: string[] | null = null;
  const flush = () => { if (para.length) { out.push(`<p>${para.map(inline).join('<br>')}</p>`); para = []; } };
  const close = () => { if (list) { out.push(`</${list}>`); list = null; } };
  for (const line of lines) {
    if (code) { if (/^```/.test(line)) { out.push(`<pre><code>${esc(code.join('\n'))}</code></pre>`); code = null; } else code.push(line); continue; }
    if (/^```/.test(line)) { flush(); close(); code = []; continue; }
    let m: RegExpMatchArray | null;
    if ((m = line.match(/^(#{1,3})\s+(.*)$/))) { flush(); close(); out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`); continue; }
    if (/^\s*(---|\*\*\*)\s*$/.test(line)) { flush(); close(); out.push('<hr>'); continue; }
    if ((m = line.match(/^>\s?(.*)$/))) { flush(); close(); out.push(`<blockquote>${inline(m[1])}</blockquote>`); continue; }
    // lists: two spaces or a tab in front indents a line one step
    const indent = (lead: string) => { const n = Math.min(4, Math.floor(lead.replace(/\t/g, '  ').length / 2)); return n ? ` style="margin-left:${n * 1.2}em"` : ''; };
    if ((m = line.match(/^(\s*)[-*+]\s+\[([ xX])\]\s+(.*)$/))) {
      flush(); if (list !== 'ul') { close(); out.push('<ul class="ticks">'); list = 'ul'; }
      out.push(`<li data-done="${m[2] !== ' '}"${indent(m[1])}><span class="tick"></span>${inline(m[3])}</li>`); continue;
    }
    if ((m = line.match(/^(\s*)[-*+]\s+(.*)$/))) { flush(); if (list !== 'ul') { close(); out.push('<ul>'); list = 'ul'; } out.push(`<li${indent(m[1])}>${inline(m[2])}</li>`); continue; }
    if ((m = line.match(/^(\s*)\d+[.)]\s+(.*)$/))) { flush(); if (list !== 'ol') { close(); out.push('<ol>'); list = 'ol'; } out.push(`<li${indent(m[1])}>${inline(m[2])}</li>`); continue; }
    if (!line.trim()) { flush(); close(); continue; }
    close(); para.push(line);
  }
  if (code) out.push(`<pre><code>${esc(code.join('\n'))}</code></pre>`);
  flush(); close();
  return out.join('');
}

/** Whether pasted text looks like Markdown, rather than plain words. */
export const looksLikeMd = (t: string) => /(^|\n)(#{1,3}\s|[-*+]\s|\d+[.)]\s|>\s|```)|\*\*[^*]+\*\*|\[[^\]]+\]\(https?:/.test(t);

/** A document's HTML back to Markdown, for copying out. */
export function htmlToMd(html: string): string {
  const box = document.createElement('div');
  box.innerHTML = html;
  const walk = (n: Node): string => {
    if (n.nodeType === 3) return (n.textContent ?? '').replace(/\u00a0/g, ' ');
    if (!(n instanceof HTMLElement)) return '';
    const kids = () => [...n.childNodes].map(walk).join('');
    switch (n.tagName) {
      case 'H1': return `# ${kids()}\n\n`;
      case 'H2': return `## ${kids()}\n\n`;
      case 'H3': return `### ${kids()}\n\n`;
      case 'P': case 'DIV': return `${kids()}\n\n`;
      case 'BR': return '\n';
      case 'B': case 'STRONG': return `**${kids()}**`;
      case 'I': case 'EM': return `*${kids()}*`;
      case 'S': case 'STRIKE': case 'DEL': return `~~${kids()}~~`;
      case 'U': return kids();
      case 'CODE': return n.parentElement?.tagName === 'PRE' ? kids() : `\`${kids()}\``;
      case 'PRE': return `\`\`\`\n${kids()}\n\`\`\`\n\n`;
      case 'A': return `[${kids()}](${n.getAttribute('href') ?? ''})`;
      case 'BLOCKQUOTE': return `> ${kids().trim()}\n\n`;
      case 'HR': return '---\n\n';
      case 'UL': return [...n.children].map((li) => `- ${li.getAttribute('data-done') ? `[${li.getAttribute('data-done') === 'true' ? 'x' : ' '}] ` : ''}${walk(li).trim()}`).join('\n') + '\n\n';
      case 'OL': return [...n.children].map((li, i) => `${i + 1}. ${walk(li).trim()}`).join('\n') + '\n\n';
      case 'LI': return kids();
      default: return kids();
    }
  };
  return walk(box).replace(/\n{3,}/g, '\n\n').trim() + '\n';
}
