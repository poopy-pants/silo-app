# Silo

A fast, local-first visual reference library and infinite moodboard for macOS, Windows, and Linux.

Organise design inspiration, screenshots, and visual assets directly from your local folders—with zero cloud lock-in or subscriptions.

## Features

- **100% Local-First:** Connects directly to folders on your machine. Your images stay on your drive, indexed locally with fast SQLite metadata and thumbnails.
- **Infinite Canvas & Spatial Groups:** Pan and zoom smoothly across large collections, arrange visual references freely, add floating text notes, and group related items into spatial frames.
- **Smart Inspector & Tagging:** View image dimensions, file size, and dominant color palettes, and organize references with custom tags, titles, notes, and source URLs.
- **Cross-Platform Native Performance:** Built with Tauri v2 and Rust for a lightweight footprint and instant startup across macOS, Windows, and Linux.

## Download & Install

Grab the latest installer for your operating system from the [**Releases Page**](https://github.com/poopy-pants/silo-app/releases):

- **macOS:** Download the `.dmg` file (Universal for Apple Silicon & Intel).
- **Windows:** Download the `.msi` or `.exe` installer.
- **Linux:** Download the `.AppImage` or `.deb` package.

> **First-Launch Note (Unsigned Builds):**  
> Because early releases are not yet signed with paid Apple/Microsoft developer certificates, your OS may show a security prompt on first launch:
> - **macOS:** Right-click (or Control-click) **Silo** in Applications and choose **Open**.
> - **Windows:** Click **More info** → **Run anyway** on the Windows SmartScreen prompt.

## Tech Stack

- **Desktop Shell:** Tauri v2 (Rust)
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS
- **Infinite Canvas:** Konva (`react-konva`)
- **Local Storage & Watching:** SQLite (`rusqlite`) & native filesystem watchers (`notify`)

## Local Development

```bash
# Install dependencies
npm install

# Run the desktop app in development mode
npm run tauri dev

# Build a production bundle for your current OS
npm run tauri build
