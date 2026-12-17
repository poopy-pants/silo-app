// Send to Silo: right-click an image (or a link to one, or a video) and choose "Send to Silo".
// The extension hands Silo a silo:// link; Silo fetches the image itself and asks which boards it goes on.
// Works in Chrome, Arc, Brave, Edge, Firefox and Zen.
const api = globalThis.browser ?? globalThis.chrome;

const IMAGE_LINKS = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif', 'bmp', 'svg'].flatMap((x) => [`*://*/*.${x}`, `*://*/*.${x}?*`, `*://*/*.${x.toUpperCase()}`]);

function makeMenus() {
  api.contextMenus.removeAll(() => {
    api.contextMenus.create({ id: 'silo-image', title: 'Send to Silo', contexts: ['image'] });
    api.contextMenus.create({ id: 'silo-video', title: 'Send to Silo', contexts: ['video'] });
    api.contextMenus.create({ id: 'silo-link', title: 'Send linked image to Silo', contexts: ['link'], targetUrlPatterns: IMAGE_LINKS });
    api.contextMenus.create({ id: 'silo-youtube', title: 'Send video to Silo', contexts: ['link'], targetUrlPatterns: ['*://*.youtube.com/watch*', '*://youtu.be/*'] });
  });
}
api.runtime.onInstalled.addListener(makeMenus);
api.runtime.onStartup?.addListener(makeMenus);

const isWeb = (u) => typeof u === 'string' && /^https?:\/\//i.test(u);

/** The silo:// link for what was clicked. Exported for checks. */
function siloLink(info, tab) {
  const page = info.pageUrl || tab?.url || '';
  let url = '';
  if (info.menuItemId === 'silo-link' || info.menuItemId === 'silo-youtube') url = info.linkUrl;
  else if (info.menuItemId === 'silo-video') url = isWeb(info.srcUrl) ? info.srcUrl : page; // YouTube's player is a blob: Silo takes the page and uses its picture
  else url = info.srcUrl;
  // pictures held only inside the page (data: or blob:) can't be fetched from outside it
  if (!isWeb(url)) url = page;
  return `silo://add?url=${encodeURIComponent(url)}&page=${encodeURIComponent(page)}`;
}
globalThis.siloLink = siloLink;

/** Opening the link from the page itself, like clicking a mailto: link, lets the browser ask "Open Silo?". */
async function openInTab(tabId, link) {
  try {
    await api.scripting.executeScript({ target: { tabId }, func: (l) => { location.href = l; }, args: [link] });
  } catch {
    await api.tabs.update(tabId, { url: link });
  }
}

api.contextMenus.onClicked.addListener((info, tab) => {
  if (!String(info.menuItemId).startsWith('silo-') || !tab?.id) return;
  void openInTab(tab.id, siloLink(info, tab));
});
