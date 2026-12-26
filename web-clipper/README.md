# Silo Web Clipper

A little window over any website. Gather things from as many pages as you like, send them, and they wait at the side of your Silo canvas for you to drag into place.

- **Colour**: pick any colour with a magnifier, or take one the page uses.
- **Text**: drag over words, click a whole paragraph, or paste and type your own.
- **Images**: click any image to keep it, or see every image on the page, backgrounds and logos too. Where several lie on top of each other, you choose which.
- **Font**: click any words to see which font they use, and keep a sample sheet of it. Regular and bold are kept apart; the size doesn't matter.
- **Snapshot**: drag over part of the page to take a picture of it.
- **Link**: click any link to keep where it goes, without going there. Or paste one, or add the page you're on. Right-clicking a link works too.

Is it in the way? Drag it by the top, or press the two arrows to send it to the other side of the page.

## Install

**Chrome, Arc, Brave, Edge:** [get it from the Chrome Web Store](https://chromewebstore.google.com/detail/silo-web-clipper/imclcbgbkgofhdpfkmboolghhkjdchch).

**Firefox, Zen:** [get it from Firefox Add-ons](https://addons.mozilla.org/firefox/addon/silo-web-clipper/).

To run it from this folder instead:

### Chrome, Arc, Brave, Edge

1. Open `chrome://extensions` and turn on **Developer mode**, top right.
2. Choose **Load unpacked** and pick this `web-clipper` folder.
3. Pin it from the puzzle-piece menu. Click it on any page, or press Alt+Shift+S (Option+Shift+S on a Mac).

### Firefox and Zen

1. Open `about:debugging#/runtime/this-firefox`.
2. Choose **Load Temporary Add-on…** and pick `manifest.json` in this folder.

Firefox and Zen drop temporary add-ons when they quit. The signed one from the add-ons store stays.

Silo has to be 0.22.7 or newer.

## How it reaches Silo

Silo listens on this computer only (`127.0.0.1`, port 47180 to 47182) and answers no website. In Chrome it only answers this extension, which it knows by its id. Firefox gives an extension a different id on every computer, so there Silo can only check that it's an extension asking, not which one; the most another one could do is leave something in the clip window. The Chrome id comes from the `key` in `manifest.json`, so don't change that. The one from the Chrome Web Store has an id of its own. Silo knows both, in `CLIPPERS` in `src-tauri/src/clip.rs`.

The extension can only see a page when you open it there, and nothing leaves your computer.
