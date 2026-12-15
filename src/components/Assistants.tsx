/** Settings › MCP: whether AI assistants may use the library, and how to connect one. */
import { useEffect, useState } from 'react';
import { Eye, RotateCcw, Sparkles } from 'lucide-react';
import { backend, native, type Assistants } from '../backend';
import { oops, say, useStore } from '../store';
import { isMac } from './bits';
import { Card, Push, Row, Toggle } from './Settings';

const copy = (text: string, what: string) => navigator.clipboard.writeText(text).then(() => say(`Copied ${what}`), () => say('That couldn\'t be copied.'));

/** Ways of tagging to start from; the words can be changed after. */
export const GUIDES: [string, string][] = [
  ['Graphic design', 'Tag for a graphic designer, by design qualities rather than by what objects are in it. Use 4 to 8 short lowercase tags from: layout (grid, columns, white space, hierarchy, asymmetry, alignment), typography (serif, sans serif, script, display type, monospace, lettering, type pairing, big type), colour (palette, monochrome, duotone, complementary, pastel, bold colour, muted), logos and branding (logo, wordmark, monogram, brand identity, packaging, signage, mockup), and style (minimal, brutalist, swiss, retro, editorial, illustration, photography, 3d, texture). Name the kind of piece too: poster, book cover, website, app, social post, magazine spread.'],
  ['Photography', 'Tag for a photographer: light (natural light, golden hour, hard light, low key, high key), composition (rule of thirds, symmetry, leading lines, negative space, close-up, wide), colour and tone (black and white, warm, cool, muted, film look), subject (portrait, landscape, street, still life, architecture) and mood. 4 to 8 short lowercase tags.'],
  ['Interiors', 'Tag for interior design and architecture: room (living room, kitchen, bedroom, bathroom, office), style (scandinavian, mid-century, industrial, japandi, maximalist), materials (wood, concrete, marble, linen, brass), colour palette and lighting. 4 to 8 short lowercase tags.'],
  ['Illustration', 'Tag for an illustrator: medium (pencil, ink, watercolour, gouache, digital, vector, collage), style (flat, line art, painterly, risograph, retro, cartoon), subject, colour palette and mood. 4 to 8 short lowercase tags.'],
];

/** In the person's own words: how assistants should tag. Saved as it's typed, and told to every assistant. */
function TagGuide({ start }: { start: string }) {
  const [text, setText] = useState(start);
  const [saved, setSaved] = useState(start);
  useEffect(() => {
    if (text === saved) return;
    const t = setTimeout(() => void backend.setTagGuide(text).then(() => setSaved(text)).catch(oops), 500);
    return () => clearTimeout(t);
  }, [text, saved]);
  return (
    <Card title="How they tag" note="Told to every assistant that connects, and when it tags. The Mac’s own tagging in Silo doesn’t use it. Leave it empty for tags that say what’s in each image.">
      <div data-setting="How they tag" className="p-4">
        <div className="mb-2.5 flex flex-wrap gap-1.5">
          {GUIDES.map(([name, words]) => (
            <button key={name} data-guide={name} aria-pressed={text === words} onClick={() => setText(words)}
              className={`h-7 rounded-full px-3 text-[12.5px] font-medium ${text === words ? 'bg-accent text-white' : 'bg-[var(--pill-on)] hover:brightness-125'}`}>{name}</button>
          ))}
          {text && <button onClick={() => setText('')} className="h-7 rounded-full px-3 text-[12.5px] text-muted hover:text-fg">Clear</button>}
        </div>
        <textarea data-tag-guide rows={5} value={text} maxLength={4000} spellCheck onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.stopPropagation()}
          placeholder="For example: tag for a graphic designer, by layout, typography, colour palette, logos and branding, rather than what’s in the picture."
          className="w-full resize-none rounded-lg bg-[var(--field)] px-3 py-2 text-[13px] leading-[1.5] outline-none ring-1 ring-[var(--line)] placeholder:text-muted focus:ring-ring" />
        <div className="mt-1 h-4 text-right text-[11px] text-muted">{text === saved ? (text ? 'Saved' : '') : 'Saving…'}</div>
      </div>
    </Card>
  );
}

export function AssistantsPage() {
  const [a, setA] = useState<Assistants | null>(null);
  useEffect(() => { if (native) backend.assistants().then(setA).catch(oops); }, []);
  const change = (work: Promise<Assistants>, done?: string) => void work.then((x) => { setA(x); if (done) say(done); }).catch(oops);

  if (!native) return <Card><p className="p-4 text-[13px] text-muted">This is for the installed Silo app. An assistant can’t reach this preview.</p></Card>;
  if (!a) return <Card><p className="p-4 text-[13px] text-muted">One moment…</p></Card>;
  const set = (on: boolean, may: boolean) => change(backend.setAssistants(on, may));
  const connect = () => {
    const go = (may: boolean) => change(backend.setAssistants(true, may).then(() => backend.connectClaude(true)), 'Connected. Quit Claude and open it again.');
    useStore.setState({ confirm: { title: 'What may Claude do?', body: 'It can look through the library you have open. It can also organise it: add tags and notes, make boards and fill them. It can never delete, and you can change this any time.', action: 'Look and organise', cancel: 'Only look', gentle: true, close: true, run: () => go(true), no: () => go(false) } });
  };
  const server = JSON.stringify({ mcpServers: { silo: { command: a.program, args: ['--mcp'] } } }, null, 2);

  return (
    <>
      <p className="mb-4 text-[13px] leading-[18px] text-muted">MCP lets an AI assistant, such as Claude, work with your library: find and look at your images, and if you like, tag them and put them on boards.</p>
      <Card note="It’s always the library you have open in Silo. Assistants can’t delete anything, and nothing is shared until you ask one for it. What you do share also falls under the privacy rules of whoever makes that assistant.">
        <Row r={{ label: 'Let assistants use your library', control: <Toggle label="Let assistants use your library" on={a.on} set={(on) => set(on, a.change)} />, reset: a.on ? () => set(false, a.change) : undefined }} />
        <div data-setting="What they may do" className="mx-4 border-t border-fg/[0.07] pb-4 pt-3">
          <div className="flex h-6 items-center gap-2 text-[13.5px] font-medium">What they may do
            {a.change && <button data-reset title="Reset “What they may do” to how it was at first" aria-label="Reset What they may do" onClick={() => set(a.on, false)} className="pop grid size-6 place-items-center rounded-full text-muted hover:bg-fg/10 hover:text-fg"><RotateCcw size={13} strokeWidth={2} /></button>}
          </div>
          <div role="radiogroup" aria-label="What they may do" className={`mt-2 grid grid-cols-2 gap-2.5 ${a.on ? '' : 'opacity-60'}`}>
            {([[false, Eye, 'Only look', 'Search your library and look at what’s in it.'], [true, Sparkles, 'Look and organise', 'Also add tags and notes, make boards, sort images onto them, and add images from the web.']] as const).map(([may, Icon, name, what]) => (
              <button key={name} role="radio" aria-checked={a.change === may} onClick={() => set(a.on, may)} className={`flex flex-col rounded-xl border p-3 text-left ${a.change === may ? 'border-accent bg-accent/10' : 'border-fg/10 hover:border-fg/25'}`}>
                <span className="flex items-center gap-2 text-[13px] font-semibold"><Icon size={15} strokeWidth={1.8} className={a.change === may ? 'text-[var(--here)]' : 'opacity-70'} />{name}</span>
                <span className="mt-1 text-[12px] leading-[16px] text-muted">{what}</span>
              </button>
            ))}
          </div>
        </div>
      </Card>
      <TagGuide start={a.guide} />
      {a.adrift ? <Card title="Connect an assistant"><p className="p-4 text-[13px] leading-[18px] text-muted">Move Silo to the Applications folder first, and open it from there. Then an assistant can find it.</p></Card> : (
        <Card title="Connect an assistant" note={a.on ? undefined : 'Turn on “Let assistants use your library” first. Until then an assistant is told it may not come in.'}>
          <Row r={{ label: 'Claude app', hint: a.claude === 'none' ? 'Not found on this computer.' : a.claude === 'connected' ? `Connected. ${!a.on ? 'It’s turned off above, so it can’t come in.' : a.change ? 'It may look and organise.' : 'It may only look.'} If Silo doesn’t show up there, quit Claude and open it again.` : 'Adds Silo to the Claude app’s settings for you.', control: a.claude === 'none' ? null
            : a.claude === 'connected' ? <Push onClick={() => change(backend.connectClaude(false), 'Disconnected from Claude')}>Disconnect</Push>
            : <Push onClick={connect}>Connect</Push> }} />
          <Row r={{ label: 'Claude Code', hint: `Paste this into ${isMac ? 'Terminal' : 'a terminal'} once.`, control: <Push onClick={() => void copy(`claude mcp add --scope user silo -- "${a.program}" --mcp`, 'the line for Claude Code')}>Copy</Push> }} />
          <Row r={{ label: 'Another assistant', hint: 'Paste this where it asks for an MCP server.', control: <Push onClick={() => void copy(server, 'the setup')}>Copy</Push> }} />
        </Card>
      )}
    </>
  );
}
