# Send to Silo — browser extension

Right-click any image on the web and choose **Send to Silo**. It lands in your Silo library with the page it came from, and Silo asks which boards it goes on.

Works in Chrome, Arc, Brave, Edge, Firefox and Zen. Silo needs to be installed; it opens by itself if it isn't running.

## What you can send

- **An image:** right-click it › **Send to Silo**
- **A link to an image:** right-click the link › **Send linked image to Silo**
- **A YouTube video:** right-click the video or a link to it › **Send to Silo** (it comes in as its picture and plays in Silo)
- Images that only live inside the page (some sites hide them) come in through the page's own preview picture

The first time, the browser asks to open Silo. Tick **Always allow** so it doesn't ask again.

## Install

### Chrome, Arc, Brave, Edge

1. Go to `chrome://extensions` (Arc: `arc://extensions`, Brave: `brave://extensions`, Edge: `edge://extensions`)
2. Turn on **Developer mode** (top right)
3. Click **Load unpacked** and choose this `browser-extension` folder

### Firefox and Zen

1. Go to `about:debugging#/runtime/this-firefox`
2. Click **Load Temporary Add-on…** and choose `manifest.json` in this folder

Firefox and Zen remove temporary add-ons when they quit. To keep it for good, the extension needs to be signed by Mozilla (free): zip the contents of this folder and upload it as an **unlisted** add-on at [addons.mozilla.org/developers](https://addons.mozilla.org/developers/). You get back a signed `.xpi` to install.

```bash
cd browser-extension && zip -r ../send-to-silo.zip . -x README.md
```

## In Silo

**Settings › Importing › From the browser** chooses what happens:

- **Ask which boards** (default): a small card shows the image with your boards as buttons, recent ones first, plus tags. Esc keeps it in the library only.
- **Only the library:** no questions.
- **A board:** everything from the browser goes straight onto it.

## How it works

The extension doesn't download anything or talk to any server. It opens a `silo://add?url=…&page=…` link, and Silo fetches the image itself.
