<p align="center">
  <img src="docs/icon.png" alt="Silo icon" width="128" height="128" />
</p>

<h1 align="center">Silo</h1>

<p align="center">
  <b>A fast, calm home for your visual references.</b><br/>
  Collect images, screenshots, PDFs and videos in your library, lay out your work on an endless canvas, and find anything in seconds.<br/>
  Everything stays in folders on your own computer. No accounts, no cloud, no subscriptions.
</p>

<p align="center">
  <a href="https://github.com/poopy-pants/silo-app/releases/latest"><b>⬇ Download for macOS, Windows or Linux</b></a>
</p>

<p align="center">
  <img src="docs/screenshots/views.gif" alt="Switching between Grid, Canvas and Infinity in Silo" width="900" />
</p>

## Why Silo?

- **Canvas and Library, one switch apart.** The **Library** keeps everything you collect, as a tidy **Grid** or one endless **Infinity** wall. The **Canvas** is where you lay the work out: notes, text, pictures, grids, to-do lists, documents, swatches, arrows and folders, in as many **workspaces** as you like. Flip between them with Cmd/Ctrl+1 and 2.
- **Write on the canvas.** Notes and documents understand Markdown, to-do lists take due dates, and pictures can be cropped, captioned and turned into colour swatches.
- **Drop anything in.** Drag files or whole folders in, drag images straight from your browser, or paste an image or its link. Silo keeps its own copy and remembers where it came from, YouTube links included.
- **Boards inside boards.** Organise with collections, nest them, and drag images between them in the sidebar.
- **Find it fast.** Search by name, note or tag, combine tags, or leave some out with `-tag`.
- **Tags that do the work.** Your Mac can suggest tags for you, and an AI assistant can tag a whole library your way (see below).
- **Your files, your folders.** Link folders you already have and Silo watches them for changes. Nothing is uploaded anywhere.
- **Feels good to use.** Images gather into magnetic piles on the canvas, glide into place and give a little wiggle as they settle.

## A quick look

| Grid | Canvas |
| --- | --- |
| <img src="docs/screenshots/grid.png" alt="Grid view" /> | <img src="docs/screenshots/canvas.png" alt="Canvas view" /> |

| Infinity | Full screen |
| --- | --- |
| <img src="docs/screenshots/infinity.png" alt="Infinity view" /> | <img src="docs/screenshots/fullscreen.png" alt="An image full screen" /> |

| Details: size, colours, boards and tags | Filter by tag, type or anything you remember |
| --- | --- |
| <img src="docs/screenshots/details.png" alt="Details panel" /> | <img src="docs/screenshots/filter.png" alt="The filter island" /> |

### Find anything in seconds

Press **Cmd/Ctrl+T** for the filter island: pick tags, narrow it to images, GIFs, videos or PDFs, or just start typing. Press **I** to see everything about an image.

<p align="center">
  <img src="docs/screenshots/find.gif" alt="Filtering by a tag, then opening the details panel" width="720" />
</p>

## Install

1. Go to the [latest release](https://github.com/poopy-pants/silo-app/releases/latest).
2. Download the file for your computer:
   - **Mac:** the `.dmg` file (works on Apple Silicon and Intel)
   - **Windows:** the `.msi` or `.exe` file
   - **Linux:** the `.AppImage` or `.deb` file
3. Open it and follow the usual install steps.

> **The first time you open it:** early versions aren't signed with paid Apple or Microsoft certificates, so your computer may warn you once.
> - **Mac:** right-click **Silo** in Applications and choose **Open**.
> - **Windows:** click **More info**, then **Run anyway**.

Silo checks for new versions when it opens and offers to update itself.

## Getting started in a minute

1. Open Silo. A short welcome tour shows you around (you can skip it, and find it again in Settings).
2. Drag some images in, or press **Cmd/Ctrl+O** to import files.
3. Press **Shift+Cmd/Ctrl+N** to make a board, then drag images onto it in the sidebar.
4. Switch between **Grid**, **Canvas** and **Infinity** at the top. Click any image to see it full screen.
5. Press **I** to open the details panel for tags, notes, colours and the source link.

## Tagging with an AI assistant (optional)

Silo can let an AI assistant such as Claude work with your library over **MCP**: find and look at images and, if you allow it, tag them and put them on boards. It's **off** until you switch it on, it can **never delete**, and it only ever sees the library you have open.

Turn it on in **Settings → MCP**, and pick how you want things tagged: **Graphic design**, **Photography**, **Interiors** or **Illustration**, or write your own instructions. Then ask your assistant something like *"tag my new images in Silo"*.

The **Tag automatically** button inside Silo is different: it uses your Mac's own image recognition, which names what's *in* a picture (like "building" or "cat") and doesn't follow your tagging style. Nothing leaves your computer.

## Keyboard shortcuts

| Keys | Action |
| --- | --- |
| Cmd/Ctrl+O | Import files |
| Option+Cmd/Ctrl+O | Link a folder |
| Shift+Cmd/Ctrl+N | New board |
| Cmd/Ctrl+T | Filter island |
| Cmd/Ctrl+F | Search |
| Cmd/Ctrl+1 / 2 | Canvas, Library |
| Cmd/Ctrl+3 / 4 | Library as a Grid, as Infinity |
| I | Show or hide the details |
| L | Like or unlike |
| C | Put on a board |
| N | Write a note |
| Shift+Cmd/Ctrl+T | Add tags |
| Option+Cmd/Ctrl+T | Tag automatically (Mac) |
| Option+Cmd/Ctrl+C | Crop |
| V, N, T, F, D, G, L, C | On the canvas: select, note, text, folder, document, grid, to-do list, arrow |
| I | On the canvas: the library at the side |
| Space+drag | Pan |
| Cmd/Ctrl+scroll, Cmd/Ctrl+= / - | Zoom |
| Cmd/Ctrl+0 | Normal size |
| Shift+1 | Fit everything on screen |
| Cmd/Ctrl+S | Let the sidebar hide by itself |
| Cmd/Ctrl+Z, Shift+Cmd/Ctrl+Z | Undo / redo |
| Cmd/Ctrl+, | Settings (all shortcuts are listed there too) |

---

## For developers

Silo is built with [Tauri v2](https://tauri.app) and Rust, with a React 19 + TypeScript front end.

- **Desktop shell:** Tauri v2 (Rust)
- **Front end:** React 19, TypeScript, Vite, Tailwind CSS
- **Infinite canvas:** Konva (`react-konva`)
- **Storage and watching:** SQLite (`rusqlite`) and native file watchers (`notify`)

Libraries live in `~/SiloLibrary` (more libraries go in `~/SiloLibraries`, one folder each). `MECHANICS.md` lists the numbers behind how Silo feels: zoom ranges, pile distances, animation timings and so on.

```bash
npm install          # install dependencies
npm run tauri dev    # run the desktop app in development
npm run tauri build  # build an installer for your current OS
```

## Send to Silo from your browser

Right-click any image on the web and choose **Send to Silo**. It lands in your library with the page it came from, and Silo asks which boards it goes on. Works in Chrome, Arc, Brave, Edge, Firefox and Zen. See [browser-extension](browser-extension/README.md) to install it.

## License

MIT. Free to use, change and share. See [LICENSE](LICENSE).
