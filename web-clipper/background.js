// Silo Web Clipper: opens the little window on a page, takes pictures of the page for it, and hands the finished clip to Silo.
// Nothing leaves this computer: Silo listens on 127.0.0.1, and only answers this extension.
import { zip } from './zip.js';

const PORTS = [47180, 47181, 47182];
const bin = (dataUrl) => { const [head, body] = dataUrl.split(','), s = /;base64/.test(head) ? atob(body) : decodeURIComponent(body); return Uint8Array.from(s, (c) => c.charCodeAt(0)); };

/** Opens the window on this page, or with `also` tells it something once it's there. Pages of the browser's own can't be clipped. */
async function open(tab, also) {
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['page.js'] });
    await chrome.tabs.sendMessage(tab.id, also ?? { to: 'page', do: 'toggle' });
  } catch {
    await chrome.action.setBadgeText({ tabId: tab.id, text: '×' });
    await chrome.action.setTitle({ tabId: tab.id, title: 'This page can’t be clipped. Try it on a website.' });
  }
}
chrome.action.onClicked.addListener((tab) => void open(tab));

chrome.runtime.onInstalled.addListener(() => chrome.contextMenus.removeAll(() => {
  chrome.contextMenus.create({ id: 'image', title: 'Add image to your Silo clip', contexts: ['image'] });
  chrome.contextMenus.create({ id: 'link', title: 'Add link to your Silo clip', contexts: ['link'] });
  chrome.contextMenus.create({ id: 'text', title: 'Add text to your Silo clip', contexts: ['selection'] });
}));
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab?.id) return;
  void open(tab, info.menuItemId === 'image' ? { to: 'page', do: 'open', image: info.srcUrl } : info.menuItemId === 'link' ? { to: 'page', do: 'open', link: info.linkUrl } : { to: 'page', do: 'open', text: info.selectionText });
});

const post = (port, path, body) => fetch(`http://127.0.0.1:${port}${path}`, { method: 'POST', headers: { 'x-silo-clipper': '1' }, body, cache: 'no-store' });
/** The door Silo is behind, if it's open. */
async function findSilo() {
  for (const port of PORTS) {
    try { const r = await post(port, '/hello'); if (r.ok && (await r.json()).silo) return port; } catch { /* the next one */ }
  }
  return 0;
}
/** Something for the window on this page. */
const tell = (tabId, m) => chrome.tabs.sendMessage(tabId, { to: 'panel', ...m }).catch(() => {});
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

async function send(tabId) {
  const { clip = [] } = await chrome.storage.local.get('clip');
  if (!clip.length) return { ok: false, why: 'There’s nothing to send yet.' };
  let port = await findSilo();
  if (!port) {
    // Silo isn't running: the page opens it, the way a mail link opens the mail program
    void tell(tabId, { note: 'Opening Silo…' });
    await chrome.scripting.executeScript({ target: { tabId }, func: () => { location.href = 'silo://open'; } }).catch(() => {});
    for (let t = 0; t < 40 && !port; t++) { await wait(700); port = await findSilo(); }
  }
  if (!port) return { ok: false, why: 'Silo didn’t answer. Open Silo (0.22.7 or newer) and try again. Your clip is still here.' };
  const files = [], things = clip.map((t) => {
    const { data, id, ...rest } = t;
    if (!data) return rest;
    const file = `files/${files.length + 1}`;
    files.push({ name: file, bytes: bin(data) });
    return { ...rest, file };
  });
  const about = { clip: 1, at: new Date().toISOString(), things };
  try {
    const r = await post(port, '/clip', new Blob([zip([{ name: 'clip.json', bytes: new TextEncoder().encode(JSON.stringify(about)) }, ...files])]));
    if (!r.ok) throw new Error(String(r.status));
  } catch { return { ok: false, why: 'Silo couldn’t take it. Your clip is still here; try again.' }; }
  await chrome.storage.local.set({ clip: [], last: clip });
  return { ok: true, n: clip.length };
}

chrome.runtime.onMessage.addListener((m, from, reply) => {
  if (m?.to !== 'silo') return;
  const tabId = from.tab?.id;
  (async () => {
    if (m.do === 'tab') return tabId;
    if (m.do === 'page') return chrome.tabs.sendMessage(tabId, { to: 'page', ...m.m }, { frameId: 0 }).then((v) => ({ v }), () => ({ lost: true }));
    if (m.do === 'tell') return tell(tabId, m.m);
    if (m.do === 'send') return send(tabId);
    if (m.do === 'picture') return chrome.tabs.captureVisibleTab(from.tab.windowId, { format: 'png' });
  })().then(reply, (e) => reply({ ok: false, why: String(e?.message ?? e) }));
  return true;
});
// how much is waiting, on the button
chrome.storage.onChanged.addListener((c) => { if (c.clip) { const n = c.clip.newValue?.length ?? 0; void chrome.action.setBadgeBackgroundColor({ color: '#434a56' }); void chrome.action.setBadgeText({ text: n ? String(n) : '' }); } });
