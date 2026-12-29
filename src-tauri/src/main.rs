#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
//! Thin native layer: file dialogs, copying and watching files, thumbnails and SQLite.
mod check;
mod clip;
mod db;
mod mcp;
mod media;
mod update;
mod versions;
mod web;
#[cfg(test)]
mod tests;

use db::{Board, BoardItem, Data, Folder, Group, Item, Smart, TextNode};
use notify::{RecursiveMode, Watcher};
use percent_encoding::percent_decode_str;
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Mutex};
use std::time::Duration;
use tauri::http::{header, Response};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_deep_link::DeepLinkExt;
use tauri_plugin_opener::OpenerExt;

type Res<T> = Result<T, String>;

fn err<E: std::fmt::Display>(e: E) -> String {
    e.to_string()
}

struct Library {
    root: PathBuf,
    db: Connection,
    fresh: bool,
    watcher: Option<notify::RecommendedWatcher>,
}

impl Library {
    fn open(root: &Path) -> Res<Library> {
        fs::create_dir_all(root.join("assets")).map_err(err)?;
        fs::create_dir_all(root.join(".thumbnails")).map_err(err)?;
        let file = root.join("library.db");
        let fresh = !file.exists();
        let mut db = db::open(&file).map_err(err)?;
        db::rehome(&mut db, &root.join("assets"), &root.join(".thumbnails"), &root.join(".crops")).map_err(err)?;
        Ok(Library { root: root.into(), db, fresh, watcher: None })
    }
    fn assets(&self) -> PathBuf {
        self.root.join("assets")
    }
    fn thumbs(&self) -> PathBuf {
        self.root.join(".thumbnails")
    }
    fn crops(&self) -> PathBuf {
        self.root.join(".crops")
    }
    /// A picture's file went missing, and this is it. One from outside is copied in, like any other that's added.
    fn relink(&self, id: &str, file: &Path) -> Res<Item> {
        let old = db::items(&self.db).map_err(err)?.into_iter().find(|i| i.id == id).ok_or("That image is no longer in the library.")?;
        let wrong = "Silo can't read that file. Choose an image, a video or a PDF.";
        if !file.is_file() || !media::is_image(file) {
            return Err(wrong.into());
        }
        let (assets, thumbs, crops) = (self.assets(), self.thumbs(), self.crops());
        let mut new = Item { path: file.to_string_lossy().to_string(), ext: media::ext_of(file), missing: false, ..old.clone() };
        let mut copied = false;
        if new.path != old.path {
            let taken = db::path_known(&self.db, &new.path).map_err(err)?;
            if file.starts_with(&assets) && !taken {
                (new.storage, new.folder_id) = ("copied".into(), None);
            } else if taken || old.storage != "linked" {
                let to = media::free_name(&assets, &file.file_name().unwrap_or_default().to_string_lossy());
                fs::copy(file, &to).map_err(err)?;
                copied = true;
                (new.path, new.storage, new.folder_id) = (to.to_string_lossy().to_string(), "copied".into(), None);
            }
        }
        let path = PathBuf::from(&new.path);
        let made = if !old.crop.is_empty() {
            fs::create_dir_all(&crops).ok();
            media::crop(&new, &old.crop, &crops, &thumbs)
        } else if new.ext == old.ext && fs::metadata(&path).is_ok_and(|m| m.len() == old.size) {
            Some(new) // the very same file
        } else {
            media::describe(&path, &thumbs, &new.storage, None).map(|d| Item { thumb: d.thumb, colors: d.colors, w: d.w, h: d.h, size: d.size, crop: String::new(), cropped: String::new(), page: 1, pages: 0, duration: 0.0, ..new })
        };
        let kept = made.ok_or(wrong.to_string()).and_then(|i| db::set_file(&self.db, &i).map_err(err).map(|_| i));
        match kept {
            Ok(i) => {
                for (was, now) in [(&old.thumb, &i.thumb), (&old.cropped, &i.cropped)] {
                    if was != now {
                        self.drop_made(was);
                    }
                }
                Ok(i)
            }
            Err(e) => {
                if copied {
                    let _ = fs::remove_file(&path);
                }
                Err(e)
            }
        }
    }
    /// Finds a picture's file again, and any others that went missing and are in the same folder.
    fn found(&self, id: &str, file: &Path) -> Res<Vec<Item>> {
        let mut out = vec![self.relink(id, file)?];
        for i in db::items(&self.db).map_err(err)?.iter().filter(|i| i.missing && i.crop.is_empty()) {
            let Some(beside) = Path::new(&i.path).file_name().map(|n| file.with_file_name(n)) else { continue };
            if fs::metadata(&beside).is_ok_and(|m| m.is_file() && m.len() == i.size) {
                out.extend(self.relink(&i.id, &beside));
            }
        }
        Ok(out)
    }
    /// Deletes a file the library made itself, never an original.
    fn drop_made(&self, file: &str) {
        if Path::new(file).starts_with(self.thumbs()) || Path::new(file).starts_with(self.crops()) {
            let _ = fs::remove_file(file);
        }
    }
}

/// The app had other names before Silo. What it kept under them, pictures and settings, moves over once.
fn move_in(home: &Path, config: &Path) -> PathBuf {
    let (old, new) = (config.with_file_name("local.moodboard.desktop"), config.join("config.json"));
    if !new.exists() && old.join("config.json").exists() && fs::create_dir_all(config).is_ok() {
        let _ = fs::rename(old.join("config.json"), &new);
        let _ = fs::remove_dir(&old); // only goes when nothing else is in it
    }
    let (old, new) = (home.join("AtlasLibrary"), home.join("SiloLibrary"));
    if !new.exists() && old.join("library.db").exists() && fs::rename(&old, &new).is_err() {
        return old;
    }
    new
}

/// One of the libraries the person can switch between.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
struct Shelved {
    path: String,
    name: String,
    /// its folder can't be found right now
    #[serde(default)]
    missing: bool,
}

fn put_on(shelf: &mut Vec<Shelved>, root: &Path, name: Option<&str>) {
    let path = root.to_string_lossy().to_string();
    if shelf.iter().any(|l| l.path == path) {
        return;
    }
    let folder = root.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    let name = name.map(String::from).unwrap_or(if folder == "SiloLibrary" { "My Library".into() } else { folder });
    shelf.push(Shelved { path, name, missing: false });
}

/// The libraries from last time, and always the one that's open.
fn shelf_from(config: &Value, default: &Path, open: &Path) -> Vec<Shelved> {
    let mut shelf: Vec<Shelved> = serde_json::from_value(config["libraries"].clone()).unwrap_or_default();
    if config["libraries"].is_null() && default.join("library.db").exists() {
        put_on(&mut shelf, default, None);
    }
    put_on(&mut shelf, open, None);
    shelf
}

/// A library's name as the name of a new folder, next to the others.
fn new_home(base: &Path, name: &str) -> PathBuf {
    let safe: String = name.chars().map(|c| if c.is_control() || r#"/\:*?"<>|"#.contains(c) { '-' } else { c }).take(80).collect();
    let safe = safe.trim().trim_matches('.').trim();
    let safe = if safe.is_empty() { "Library" } else { safe };
    (1..).map(|n| base.join(if n == 1 { safe.to_string() } else { format!("{safe} {n}") })).find(|p| !p.exists()).unwrap()
}

/// How the program was started.
#[derive(Clone, Default)]
struct Launch {
    screenshot: Option<PathBuf>,
    self_test: Option<PathBuf>,
    library: Option<PathBuf>,
    view: Option<String>,
}

impl Launch {
    fn read() -> Launch {
        let mut l = Launch::default();
        let mut args = std::env::args().skip(1);
        let abs = |s: String| std::path::absolute(&s).unwrap_or_else(|_| s.into());
        while let Some(a) = args.next() {
            match a.as_str() {
                "--screenshot" => l.screenshot = args.next().map(abs),
                "--self-test" => l.self_test = args.next().map(abs),
                "--library" => l.library = args.next().map(abs),
                "--view" => l.view = args.next(),
                _ => {}
            }
        }
        l
    }
    fn checking(&self) -> bool {
        self.screenshot.is_some() || self.self_test.is_some()
    }
    fn mode(&self) -> &'static str {
        match (&self.screenshot, &self.self_test) {
            (Some(_), _) => "screenshot",
            (_, Some(_)) => "selftest",
            _ => "normal",
        }
    }
}

struct App {
    lib: Mutex<Library>,
    shelf: Mutex<Vec<Shelved>>,
    /// where new libraries go
    new_in: PathBuf,
    launch: Launch,
    default_root: bool,
    changes: Mutex<mpsc::Sender<()>>,
    shot_taken: AtomicBool,
    /// where YouTube videos are played from, on this computer
    player: u16,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Init {
    library_path: String,
    library_name: String,
    libraries: Vec<Shelved>,
    platform: &'static str,
    mode: &'static str,
    view: Option<String>,
    /// a brand-new default library: the interface adds its sample pictures
    fresh: bool,
    data: Data,
    player: u16,
}

fn known(app: &App) -> Res<Vec<Shelved>> {
    let shelf = app.shelf.lock().map_err(err)?.clone();
    Ok(shelf.into_iter().map(|l| Shelved { missing: !Path::new(&l.path).join("library.db").exists(), ..l }).collect())
}

/// Where what assistants may do is kept. A check keeps it to itself.
fn assistants_dir(app: &App, handle: &AppHandle) -> Res<PathBuf> {
    if app.launch.checking() || app.launch.library.is_some() {
        return Ok(app.lib.lock().map_err(err)?.root.join("assistants"));
    }
    handle.path().app_config_dir().map_err(err)
}
/// The file where the Claude app keeps what it's connected to.
fn claude_file(app: &App, handle: &AppHandle) -> Res<PathBuf> {
    let dir = if app.launch.checking() { assistants_dir(app, handle)? } else { handle.path().config_dir().map_err(err)? };
    Ok(dir.join("Claude").join("claude_desktop_config.json"))
}

#[derive(Serialize)]
struct Assistants {
    on: bool,
    change: bool,
    /// how the person wants assistants to tag
    guide: String,
    /// whether the Claude app is on this computer: "none", "ready" to be connected, or "connected"
    claude: &'static str,
    /// what an assistant has to start
    program: String,
    /// Silo isn't somewhere an assistant could find it again
    adrift: bool,
}

#[tauri::command(async)]
fn assistants(app: State<App>, handle: AppHandle) -> Res<Assistants> {
    let a = mcp::allowed(&assistants_dir(&app, &handle)?);
    let file = claude_file(&app, &handle)?;
    let program = std::env::current_exe().map_err(err)?.to_string_lossy().to_string();
    let claude = if !file.parent().is_some_and(Path::is_dir) { "none" } else if mcp::connected(&file).is_some_and(|p| p == program) { "connected" } else { "ready" };
    let adrift = program.contains("/AppTranslocation/") || program.starts_with("/Volumes/");
    let guide = mcp::guide(&assistants_dir(&app, &handle)?);
    Ok(Assistants { on: a.on, change: a.change, guide, claude, program, adrift })
}

#[tauri::command(async)]
fn set_tag_guide(app: State<App>, handle: AppHandle, text: String) -> Res<()> {
    mcp::set_guide(&assistants_dir(&app, &handle)?, &text)
}

#[tauri::command(async)]
fn set_assistants(app: State<App>, handle: AppHandle, on: bool, change: bool) -> Res<Assistants> {
    mcp::allow(&assistants_dir(&app, &handle)?, mcp::Allowed { on, change })?;
    assistants(app, handle)
}

#[tauri::command(async)]
fn connect_claude(app: State<App>, handle: AppHandle, on: bool) -> Res<Assistants> {
    let now = assistants(app.clone(), handle.clone())?;
    if on && now.adrift {
        return Err("Move Silo to the Applications folder first, and open it from there.".into());
    }
    if now.claude != "none" {
        mcp::connect(&claude_file(&app, &handle)?, Some(now.program.as_str()).filter(|_| on))?;
    }
    assistants(app, handle)
}

/// The library as it is on disk now: something else changed it.
#[tauri::command(async)]
fn reload(app: State<App>) -> Res<Data> {
    db::load(&app.lib.lock().map_err(err)?.db).map_err(err)
}

/// Keeps the list of libraries, and which one is open, for next time.
fn remember(app: &App, handle: &AppHandle) -> Res<()> {
    if app.launch.checking() || app.launch.library.is_some() {
        return Ok(());
    }
    let open = app.lib.lock().map_err(err)?.root.clone();
    let shelf = app.shelf.lock().map_err(err)?.clone();
    let dir = handle.path().app_config_dir().map_err(err)?;
    fs::create_dir_all(&dir).map_err(err)?;
    let text = serde_json::json!({ "library": open, "libraries": shelf }).to_string();
    // written beside it first, so a crash can't leave half a list
    let (file, draft) = (dir.join("config.json"), dir.join("config.json.new"));
    fs::write(&draft, text).and_then(|_| fs::rename(&draft, &file)).map_err(err)
}

/// Closes the library that's open and opens this one instead.
fn change_to(app: &App, handle: &AppHandle, lib: Library, name: Option<&str>) -> Res<Init> {
    put_on(&mut *app.shelf.lock().map_err(err)?, &lib.root, name);
    *app.lib.lock().map_err(err)? = lib;
    if let Err(e) = remember(app, handle) {
        eprintln!("the list of libraries couldn't be kept: {e}");
    }
    watch(handle);
    describe_library(app, false)
}

fn describe_library(app: &App, fresh: bool) -> Res<Init> {
    let lib = app.lib.lock().map_err(err)?;
    let library_path = lib.root.to_string_lossy().to_string();
    let libraries = known(app)?;
    Ok(Init {
        library_name: libraries.iter().find(|l| l.path == library_path).map(|l| l.name.clone()).unwrap_or_default(),
        libraries,
        library_path,
        platform: std::env::consts::OS,
        mode: app.launch.mode(),
        view: app.launch.view.clone(),
        fresh,
        data: db::load(&lib.db).map_err(err)?,
        player: app.player,
    })
}

#[tauri::command(async)]
fn init(app: State<App>, handle: AppHandle) -> Res<Init> {
    let fresh = {
        let mut lib = app.lib.lock().map_err(err)?;
        std::mem::take(&mut lib.fresh) && app.default_root
    };
    watch(&handle);
    describe_library(&app, fresh)
}

#[tauri::command(async)]
fn list_items(app: State<App>) -> Res<Vec<Item>> {
    db::items(&app.lib.lock().map_err(err)?.db).map_err(err)
}

#[tauri::command(async)]
fn open_library(app: State<App>, handle: AppHandle, path: String) -> Res<Init> {
    let root = Path::new(&path);
    if !root.join("library.db").exists() {
        return Err("That folder isn't a Silo library. To add a folder of images, use + at the top of the sidebar.".into());
    }
    change_to(&app, &handle, Library::open(root)?, None)
}

#[tauri::command(async)]
fn create_library(app: State<App>, handle: AppHandle, name: String) -> Res<Init> {
    let name = name.trim();
    if name.is_empty() {
        return Err("Give the library a name first.".into());
    }
    change_to(&app, &handle, Library::open(&new_home(&app.new_in, name))?, Some(name))
}

/// A new library in a folder of the person's choosing: iCloud Drive, Dropbox, a shared drive.
#[tauri::command(async)]
fn create_library_at(app: State<App>, handle: AppHandle, name: String, dir: String) -> Res<Init> {
    let name = name.trim();
    if name.is_empty() {
        return Err("Give the library a name first.".into());
    }
    let base = Path::new(&dir);
    if !base.is_dir() {
        return Err("That folder can't be found.".into());
    }
    change_to(&app, &handle, Library::open(&new_home(base, name))?, Some(name))
}

/// Only what it's called in Silo; its folder keeps its name.
#[tauri::command(async)]
fn rename_library(app: State<App>, handle: AppHandle, path: String, name: String) -> Res<Vec<Shelved>> {
    if let Some(l) = app.shelf.lock().map_err(err)?.iter_mut().find(|l| l.path == path) {
        l.name = name.trim().into();
    }
    remember(&app, &handle)?;
    known(&app)
}

/// Takes a library off the list. Nothing in its folder is touched.
#[tauri::command(async)]
fn forget_library(app: State<App>, handle: AppHandle, path: String) -> Res<Vec<Shelved>> {
    if app.lib.lock().map_err(err)?.root == Path::new(&path) {
        return Err("That library is open.".into());
    }
    app.shelf.lock().map_err(err)?.retain(|l| l.path != path);
    remember(&app, &handle)?;
    known(&app)
}

/// Whether a library's folder holds only what Silo put there.
fn only_silos(root: &Path) -> bool {
    const OURS: &[&str] = &["assets", "studio", ".thumbnails", ".crops", "library.db", "library.db-wal", "library.db-shm", ".DS_Store", "Thumbs.db", "desktop.ini"];
    fs::read_dir(root).is_ok_and(|mut l| l.all(|e| e.is_ok_and(|e| OURS.contains(&e.file_name().to_string_lossy().as_ref()))))
}

/// To the Trash, where the person can still get it back.
#[cfg(target_os = "macos")]
fn to_trash(folder: &Path) -> Res<()> {
    use objc2_foundation::{NSFileManager, NSString, NSURL};
    let url = NSURL::fileURLWithPath_isDirectory(&NSString::from_str(&folder.to_string_lossy()), true);
    NSFileManager::defaultManager().trashItemAtURL_resultingItemURL_error(&url, None).map_err(|e| e.localizedDescription().to_string())
}
#[cfg(not(target_os = "macos"))]
fn to_trash(folder: &Path) -> Res<()> {
    // no one way to reach the trash here, so it's put aside next to the other libraries
    let aside = folder.parent().ok_or("That folder can't be moved.")?.join("Deleted Silo libraries");
    fs::create_dir_all(&aside).map_err(err)?;
    fs::rename(folder, new_home(&aside, &folder.file_name().unwrap_or_default().to_string_lossy())).map_err(err)
}

/// One file to the computer's own Bin. Where there's no sure way to reach it, the file is left where it is.
#[cfg(target_os = "macos")]
fn to_bin(file: &Path) -> Res<()> {
    use objc2_foundation::{NSFileManager, NSString, NSURL};
    let url = NSURL::fileURLWithPath_isDirectory(&NSString::from_str(&file.to_string_lossy()), false);
    NSFileManager::defaultManager().trashItemAtURL_resultingItemURL_error(&url, None).map_err(|e| e.localizedDescription().to_string())
}
#[cfg(target_os = "windows")]
fn to_bin(file: &Path) -> Res<()> {
    let script = "Add-Type -AssemblyName Microsoft.VisualBasic; [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($args[0], 'OnlyErrorDialogs', 'SendToRecycleBin')";
    let ok = std::process::Command::new("powershell").args(["-NoProfile", "-NonInteractive", "-Command", script]).arg(file).status().map_err(err)?.success();
    if ok && !file.exists() { Ok(()) } else { Err("It couldn't go to the Recycle Bin.".into()) }
}
#[cfg(not(any(target_os = "macos", target_os = "windows")))]
fn to_bin(file: &Path) -> Res<()> {
    let ok = std::process::Command::new("gio").arg("trash").arg(file).status().map_err(err)?.success();
    if ok && !file.exists() { Ok(()) } else { Err("It couldn't go to the Bin.".into()) }
}

/// Deletes a library. Says whether its folder was left alone, because there's more in it than Silo's own files.
#[tauri::command(async)]
fn delete_library(app: State<App>, handle: AppHandle, path: String) -> Res<(Vec<Shelved>, bool)> {
    let root = PathBuf::from(&path);
    if !app.shelf.lock().map_err(err)?.iter().any(|l| l.path == path) {
        return Err("That library isn't on the list.".into());
    }
    if app.lib.lock().map_err(err)?.root.starts_with(&root) {
        return Err("That library is open.".into());
    }
    let there = root.join("library.db").exists();
    let left = there && !only_silos(&root);
    if there && !left {
        if app.launch.checking() {
            // a check tidies up after itself, in the temporary folder only
            if root.starts_with(std::env::temp_dir()) {
                fs::remove_dir_all(&root).map_err(err)?;
            }
        } else {
            to_trash(&root)?;
        }
    }
    app.shelf.lock().map_err(err)?.retain(|l| l.path != path);
    remember(&app, &handle)?;
    Ok((known(&app)?, left))
}

/// How many images are in each library.
#[tauri::command(async)]
fn library_counts(app: State<App>) -> Res<std::collections::HashMap<String, u32>> {
    let count = |path: &str| {
        let db = Connection::open_with_flags(Path::new(path).join("library.db"), rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY).ok()?;
        db.query_row("SELECT count(*) FROM items WHERE trashed=0", [], |r| r.get(0)).ok()
    };
    Ok(known(&app)?.into_iter().filter_map(|l| count(&l.path).map(|n| (l.path, n))).collect())
}

/// Pictures found at these places are copied into assets/ and indexed.
fn copy_in(handle: &AppHandle, found: Vec<PathBuf>) -> Res<Vec<Item>> {
    let app = handle.state::<App>();
    let (assets, thumbs) = {
        let l = app.lib.lock().map_err(err)?;
        (l.assets(), l.thumbs())
    };
    let mut copies = vec![];
    for p in found {
        let dest = media::free_name(&assets, &p.file_name().unwrap_or_default().to_string_lossy());
        if fs::copy(&p, &dest).is_ok() {
            copies.push(dest);
        }
    }
    index(handle, &copies, &thumbs, "copied", None)
}

fn index(handle: &AppHandle, paths: &[PathBuf], thumbs: &Path, storage: &str, folder: Option<&str>) -> Res<Vec<Item>> {
    let total = paths.len();
    let items = media::describe_all(paths, thumbs, storage, folder, |done| {
        if total > 4 {
            let _ = handle.emit("import-progress", (done, total));
        }
    });
    // copies that turned out not to be readable pictures don't stay behind
    if storage == "copied" {
        for p in paths {
            if !items.iter().any(|i| Path::new(&i.path) == p) {
                let _ = fs::remove_file(p);
            }
        }
    }
    let app = handle.state::<App>();
    let mut lib = app.lib.lock().map_err(err)?;
    if lib.thumbs() != thumbs {
        // another library was opened meanwhile: they still go where they were meant to
        let mut db = db::open(&thumbs.with_file_name("library.db")).map_err(err)?;
        db::insert_items(&mut db, &items).map_err(err)?;
        return Ok(vec![]);
    }
    db::insert_items(&mut lib.db, &items).map_err(err)?;
    Ok(items)
}

#[tauri::command(async)]
fn import_paths(handle: AppHandle, paths: Vec<PathBuf>) -> Res<Vec<Item>> {
    copy_in(&handle, media::find_images(&paths))
}

fn save_bytes(handle: &AppHandle, name: &str, bytes: &[u8]) -> Res<Vec<Item>> {
    let converted = if media::sniff(bytes).is_none() { media::convert(bytes) } else { None };
    let bytes = converted.as_deref().unwrap_or(bytes);
    let ext = media::sniff(bytes).ok_or("That isn't a picture this app can read.")?;
    let app = handle.state::<App>();
    let (assets, thumbs) = {
        let l = app.lib.lock().map_err(err)?;
        (l.assets(), l.thumbs())
    };
    let stem = Path::new(name).file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_else(|| "image".into());
    let dest = media::free_name(&assets, &format!("{stem}.{ext}"));
    fs::write(&dest, bytes).map_err(err)?;
    index(handle, &[dest], &thumbs, "copied", None)
}

/// Where a big file is put together while it arrives in parts.
fn upload(id: &str) -> Res<PathBuf> {
    if id.is_empty() || !id.chars().all(|c| c.is_ascii_alphanumeric()) {
        return Err("That file couldn't be read.".into());
    }
    Ok(std::env::temp_dir().join(format!("silo-upload-{id}")))
}

/// The next part of a file that's too big to come in one go. Which file, in the `x-upload` header.
#[tauri::command(async)]
fn import_part(request: tauri::ipc::Request<'_>) -> Res<()> {
    use std::io::Write;
    let id = request.headers().get("x-upload").and_then(|v| v.to_str().ok()).unwrap_or("");
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else { return Err("That file couldn't be read.".into()) };
    fs::OpenOptions::new().create(true).append(true).open(upload(id)?).and_then(|mut f| f.write_all(bytes)).map_err(err)
}

/// All its parts are here. With no name, it isn't wanted after all.
#[tauri::command(async)]
fn import_parts(handle: AppHandle, id: String, name: String) -> Res<Vec<Item>> {
    use std::io::Read;
    let file = upload(&id)?;
    let add = || {
        let mut head = vec![];
        fs::File::open(&file).map_err(err)?.take(4096).read_to_end(&mut head).map_err(err)?;
        let Some(ext) = media::sniff(&head) else { return save_bytes(&handle, &name, &fs::read(&file).map_err(err)?) };
        let (assets, thumbs) = {
            let app = handle.state::<App>();
            let l = app.lib.lock().map_err(err)?;
            (l.assets(), l.thumbs())
        };
        let stem = Path::new(&name).file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_else(|| "file".into());
        let dest = media::free_name(&assets, &format!("{stem}.{ext}"));
        fs::copy(&file, &dest).map_err(err)?;
        index(&handle, &[dest], &thumbs, "copied", None)
    };
    let done = if name.is_empty() { Ok(vec![]) } else { add() };
    let _ = fs::remove_file(&file);
    done
}

/// The picture a PDF or video shows, in the body: one page or one moment of it. The rest is in the headers.
#[tauri::command(async)]
fn set_poster(app: State<App>, request: tauri::ipc::Request<'_>) -> Res<Item> {
    let head = |k: &str| request.headers().get(k).and_then(|v| v.to_str().ok()).unwrap_or("").to_string();
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else { return Err("That page couldn't be read.".into()) };
    let id = head("x-id");
    let (item, posters, thumbs) = {
        let l = app.lib.lock().map_err(err)?;
        let item = db::items(&l.db).map_err(err)?.into_iter().find(|i| i.id == id).ok_or("That file is no longer in the library.")?;
        (item, l.crops(), l.thumbs())
    };
    if !media::needs_poster(&item.ext) {
        return Err("Only PDFs and videos have one.".into());
    }
    fs::create_dir_all(&posters).map_err(err)?;
    let new = media::poster(&item, bytes, head("x-page").parse().unwrap_or(1), head("x-pages").parse().unwrap_or(1), head("x-duration").parse().unwrap_or(0.0), &posters, &thumbs).ok_or("That page couldn't be read.")?;
    let l = app.lib.lock().map_err(err)?;
    if l.thumbs() != thumbs {
        return Err("Another library is open now.".into());
    }
    db::set_picture(&l.db, &new).map_err(err)?;
    l.drop_made(&item.thumb);
    l.drop_made(&item.cropped);
    Ok(new)
}

/// The pictures whose files can't be found.
#[tauri::command(async)]
fn missing(app: State<App>) -> Res<Vec<String>> {
    db::missing(&app.lib.lock().map_err(err)?.db).map_err(err)
}

/// Asks the person where a missing file is. Nothing when they cancel.
#[tauri::command(async)]
fn find_file(app: State<App>, handle: AppHandle, id: String) -> Res<Vec<Item>> {
    let (name, root) = {
        let l = app.lib.lock().map_err(err)?;
        let (path, ..) = db::item_files(&l.db, &id).map_err(err)?.ok_or("That image is no longer in the library.")?;
        (Path::new(&path).file_name().unwrap_or_default().to_string_lossy().to_string(), l.root.clone())
    };
    let picked = handle.dialog().file().set_title(format!("Find “{name}”")).add_filter("Images, videos and PDFs", media::EXTS).blocking_pick_file();
    let Some(file) = picked.and_then(|p| p.into_path().ok()) else { return Ok(vec![]) };
    let l = app.lib.lock().map_err(err)?;
    if l.root != root {
        return Err("Another library is open now.".into());
    }
    l.found(&id, &file)
}

/// A newer version on GitHub for this computer, if there is one.
#[tauri::command(async)]
fn check_update(handle: AppHandle) -> Res<Option<update::Update>> {
    update::check(&handle.package_info().version.to_string())
}

/// Downloads that version and puts it in place; Silo closes and opens again. Looked up again here, so only GitHub's own
/// answer says what gets downloaded.
#[tauri::command(async)]
fn install_update(handle: AppHandle, version: String) -> Res<()> {
    let u = update::check(&handle.package_info().version.to_string())?.filter(|u| u.version == version).ok_or("That version isn't there any more.")?;
    update::install(&handle, &u)
}

/// The Mac's own colour sampler: a magnifying loupe for a cursor, and a click anywhere on screen picks that colour.
/// Nothing when it's turned down with Escape, or on other systems (the interface has its own there).
#[tauri::command(async)]
fn sample_colour(handle: AppHandle) -> Res<Option<String>> {
    #[cfg(target_os = "macos")]
    {
        let (tx, rx) = mpsc::channel::<Option<String>>();
        handle.run_on_main_thread(move || unsafe {
            use objc2_app_kit::{NSColor, NSColorSampler, NSColorSpace};
            let sampler = NSColorSampler::new();
            let keep = sampler.clone();
            let done = block2::RcBlock::new(move |c: *mut NSColor| {
                let _ = &keep; // stays alive until it has answered
                let hex = c.as_ref().and_then(|c| c.colorUsingColorSpace(&NSColorSpace::sRGBColorSpace())).map(|c| {
                    let b = |v: f64| (v.clamp(0.0, 1.0) * 255.0).round() as u8;
                    format!("#{:02x}{:02x}{:02x}", b(c.redComponent()), b(c.greenComponent()), b(c.blueComponent()))
                });
                let _ = tx.send(hex);
            });
            sampler.showSamplerWithSelectionHandler(&done);
        }).map_err(err)?;
        Ok(rx.recv().ok().flatten())
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = handle;
        Ok(None)
    }
}

/// Silo's icon in the Dock or the taskbar while it's open. Any name but these puts back the one it came with.
#[tauri::command]
fn set_icon(handle: AppHandle, icon: String) -> Res<()> {
    let picture: Option<&'static [u8]> = match icon.as_str() {
        "daylight" => Some(include_bytes!("../icons/choices/daylight.png")),
        "black" => Some(include_bytes!("../icons/choices/black.png")),
        "white" => Some(include_bytes!("../icons/choices/white.png")),
        // a test copy isn't a proper app, so it has no icon of its own to go back to: macOS would show a plain block
        #[cfg(debug_assertions)]
        _ => Some(include_bytes!("../icons/source.png")),
        #[cfg(not(debug_assertions))]
        _ => None,
    };
    #[cfg(target_os = "macos")]
    {
        handle.run_on_main_thread(move || {
            use objc2::{AllocAnyThread, MainThreadMarker};
            use objc2_app_kit::{NSApplication, NSImage};
            use objc2_foundation::NSData;
            let Some(main) = MainThreadMarker::new() else { return };
            let image = picture.and_then(|p| NSImage::initWithData(NSImage::alloc(), &NSData::with_bytes(p)));
            unsafe { NSApplication::sharedApplication(main).setApplicationIconImage(image.as_deref()) };
        }).map_err(err)
    }
    #[cfg(not(target_os = "macos"))]
    {
        let image = match picture {
            Some(p) => {
                let i = image::load_from_memory(p).map_err(err)?.into_rgba8();
                let (w, h) = i.dimensions();
                Some(tauri::image::Image::new_owned(i.into_raw(), w, h))
            }
            None => handle.default_window_icon().cloned(),
        };
        if let Some(image) = image {
            for w in handle.webview_windows().values() {
                w.set_icon(image.clone()).map_err(err)?;
            }
        }
        Ok(())
    }
}

/// Words for what's in a picture, of which the interface makes tags.
#[tauri::command(async)]
fn recognise(app: State<App>, id: String) -> Res<Vec<String>> {
    let file = {
        let l = app.lib.lock().map_err(err)?;
        let (path, thumb, ext, _) = db::item_files(&l.db, &id).map_err(err)?.ok_or("That image is no longer in the library.")?;
        match db::cropped(&l.db, &id) {
            Some(f) => f,
            None if ext == "svg" || media::needs_poster(&ext) => return Ok(vec![]),
            None if !Path::new(&path).exists() && !thumb.is_empty() => thumb,
            None => path,
        }
    };
    media::recognise(Path::new(&file)).ok_or("That image couldn't be looked at.".into())
}

/// Reads the words written in a picture, and keeps them with it so a search finds them.
#[tauri::command(async)]
fn read_words(app: State<App>, id: String) -> Res<String> {
    let (file, root, was) = {
        let l = app.lib.lock().map_err(err)?;
        let (path, thumb, ext, _) = db::item_files(&l.db, &id).map_err(err)?.ok_or("That image is no longer in the library.")?;
        let cropped = db::cropped(&l.db, &id);
        // a drawing, or a file that isn't on this computer, has a small picture at most
        let file = match &cropped {
            Some(f) => f.clone(),
            None if ext != "svg" && !media::needs_poster(&ext) && Path::new(&path).exists() && !media::online_only(Path::new(&path)) => path,
            None => thumb,
        };
        (file, l.root.clone(), cropped)
    };
    let words: String = if file.is_empty() { String::new() } else { media::read_words(Path::new(&file)).unwrap_or_default().chars().take(20_000).collect() };
    let l = app.lib.lock().map_err(err)?;
    if l.root != root || db::cropped(&l.db, &id) != was {
        return Err("It changed while it was being read.".into());
    }
    db::set_words(&l.db, &id, &words).map_err(err)?;
    Ok(words)
}

#[tauri::command(async)]
fn save_order(app: State<App>, place: String, ids: Vec<String>) -> Res<()> {
    db::save_order(&app.lib.lock().map_err(err)?.db, &place, &ids).map_err(err)
}

/// The canvas's workspaces, kept with the library they draw from.
fn studio_file(app: &App) -> Res<PathBuf> {
    Ok(app.lib.lock().map_err(err)?.root.join("studio").join("spaces.json"))
}
/// How each canvas file was when it was last read or written here: changed since, and another computer did it.
#[derive(Default)]
struct Known(Mutex<std::collections::HashMap<PathBuf, (u64, u64)>>);
fn stamp(file: &Path) -> Option<(u64, u64)> {
    let m = fs::metadata(file).ok()?;
    Some((versions::millis(m.modified().ok()?), m.len()))
}
fn note_known(known: &Known, file: &Path) {
    if let (Ok(mut all), Some(now)) = (known.0.lock(), stamp(file)) {
        all.insert(file.to_path_buf(), now);
    }
}
fn now_ms() -> u64 {
    versions::millis(std::time::SystemTime::now())
}
/// The canvas, '' when there's never been one, or what's wrong with it: 'cloud', 'gone', 'damaged', or 'other: …'.
#[tauri::command(async)]
fn studio_read(app: State<App>, known: State<Known>) -> Res<String> {
    let file = studio_file(&app)?;
    let text = versions::read(&file)?;
    note_known(&known, &file);
    if !text.is_empty() {
        drop_old_previews(&file.with_file_name("links"), &text);
    }
    Ok(text)
}
/// Earlier versions: when each was saved, and its size.
#[tauri::command(async)]
fn studio_versions(app: State<App>) -> Res<Vec<(u64, u64)>> {
    Ok(versions::list(&studio_file(&app)?))
}
#[tauri::command(async)]
fn studio_version(app: State<App>, at: u64) -> Res<String> {
    fs::read_to_string(versions::at(&studio_file(&app)?, at)).map_err(err)
}
/// Keeps what's there now as a version, before going back to another.
#[tauri::command(async)]
fn studio_keep(app: State<App>, most: Option<u32>) -> Res<()> {
    versions::keep(&studio_file(&app)?, now_ms(), true, versions::limit(most)).map_err(err)
}
/// Fewer are wanted: the ones over go now.
#[tauri::command(async)]
fn studio_thin(app: State<App>, most: Option<u32>) -> Res<()> {
    versions::thin(&studio_file(&app)?, now_ms(), versions::limit(most));
    Ok(())
}
/// Moves a file that can't be read out of the way, so a good one can take its place.
#[tauri::command(async)]
fn studio_set_aside(app: State<App>) -> Res<()> {
    versions::set_aside(&studio_file(&app)?, now_ms()).map_err(err)
}
/// The pictures of links that are no longer on any canvas go, once they're a week old: until then an undo, or another
/// computer that shares this library, may still want them.
fn drop_old_previews(dir: &Path, spaces: &str) {
    let week = std::time::Duration::from_secs(7 * 24 * 3600);
    for e in fs::read_dir(dir).into_iter().flatten().flatten() {
        let old = e.metadata().and_then(|m| m.modified()).ok().and_then(|t| t.elapsed().ok()).is_some_and(|t| t > week);
        if old && !spaces.contains(&*e.file_name().to_string_lossy()) {
            let _ = fs::remove_file(e.path());
        }
    }
}

/// What a link card shows of its page. The picture is kept small, beside the canvas's own file.
#[derive(Serialize)]
struct LinkPreview {
    title: String,
    /// the picture's file name, or nothing when the page has none
    pic: String,
    w: u32,
    h: u32,
}
#[tauri::command(async)]
fn link_preview(app: State<App>, url: String) -> Res<LinkPreview> {
    let dir = studio_file(&app)?.with_file_name("links"); // of the library that's open now, even if it's another by the time this is done
    let found = web::preview(&url)?;
    let Some(img) = found.picture else { return Ok(LinkPreview { title: found.title, pic: String::new(), w: 0, h: 0 }) };
    let (w, h, bytes, ext) = media::small(img, 1000).ok_or("That page's picture couldn't be read.")?;
    let pic = format!("{}.{ext}", media::print_of(&bytes));
    fs::create_dir_all(&dir).map_err(err)?;
    fs::write(dir.join(&pic), bytes).map_err(err)?;
    Ok(LinkPreview { title: found.title, pic, w, h })
}
#[tauri::command(async)]
fn studio_write(app: State<App>, known: State<Known>, text: String, most: Option<u32>) -> Res<()> {
    if text.trim().is_empty() {
        return Err("There's nothing to save.".into());
    }
    let file = studio_file(&app)?;
    fs::create_dir_all(file.parent().ok_or("No folder for the canvas.")?).map_err(err)?;
    // a crash can't leave half a file
    let draft = file.with_extension("new.json");
    fs::write(&draft, text).map_err(err)?;
    // what's there goes in the versions now and then, and always when another computer has changed it since
    let others = known.0.lock().ok().and_then(|all| all.get(&file).copied()).is_some_and(|had| stamp(&file).is_some_and(|now| now != had));
    let _ = versions::keep(&file, now_ms(), others, versions::limit(most));
    fs::rename(&draft, &file).map_err(err)?;
    note_known(&known, &file);
    Ok(())
}

/// Raw bytes in the body, the file name in the `x-name` header.
#[tauri::command(async)]
fn import_bytes(handle: AppHandle, request: tauri::ipc::Request<'_>) -> Res<Vec<Item>> {
    let name = request.headers().get("x-name").and_then(|v| v.to_str().ok()).unwrap_or("image");
    let name = percent_decode_str(name).decode_utf8_lossy().to_string();
    match request.body() {
        tauri::ipc::InvokeBody::Raw(bytes) => save_bytes(&handle, &name, bytes),
        tauri::ipc::InvokeBody::Json(v) => {
            let bytes: Vec<u8> = serde_json::from_value(v.clone()).map_err(err)?;
            save_bytes(&handle, &name, &bytes)
        }
    }
}

/// A picture from the web. `urls`: where it could be, best first. `page`: the page it was on, if that's known.
#[tauri::command(async)]
fn import_web(handle: AppHandle, urls: Vec<String>, page: String) -> Res<Vec<Item>> {
    // a YouTube video comes in as its picture, and plays when it's opened
    if let Some(id) = urls.iter().chain([&page]).find_map(|u| web::youtube(u)) {
        let (bytes, title) = web::youtube_poster(&id)?;
        let mut items = save_bytes(&handle, &format!("{title}.jpg"), &bytes)?;
        let (source, embed) = (format!("https://www.youtube.com/watch?v={id}"), format!("youtube:{id}"));
        let app = handle.state::<App>();
        let lib = app.lib.lock().map_err(err)?;
        for i in &mut items {
            (i.name, i.source_url, i.embed) = (title.clone(), source.clone(), embed.clone());
            db::patch_item(&lib.db, &i.id, &serde_json::json!({ "name": title, "sourceUrl": source, "embed": embed })).map_err(err)?;
        }
        return Ok(items);
    }
    let found = web::fetch(&urls)?;
    let mut items = save_bytes(&handle, &web::name_of(&found.url), &found.bytes)?;
    let source = web::address(&page).map(String::from).unwrap_or(found.url);
    let app = handle.state::<App>();
    let lib = app.lib.lock().map_err(err)?;
    for i in &mut items {
        i.source_url = source.clone();
        db::patch_item(&lib.db, &i.id, &serde_json::json!({ "sourceUrl": source })).map_err(err)?;
    }
    Ok(items)
}

/// What was just dropped, as the browser put it there. Runs on the main thread, where that can be read.
#[tauri::command]
fn dragged_web(app: State<App>) -> web::Dragged {
    // what the person last dragged is no part of a check
    if app.launch.checking() {
        return web::Dragged::default();
    }
    web::board::dragged()
}

/// What's in these pictures' files, boiled down, to tell which are the same file.
#[tauri::command(async)]
fn fingerprints(app: State<App>, ids: Vec<String>) -> Res<std::collections::HashMap<String, String>> {
    use std::hash::{DefaultHasher, Hash, Hasher};
    let files: Vec<_> = {
        let lib = app.lib.lock().map_err(err)?;
        ids.into_iter().filter_map(|id| db::item_files(&lib.db, &id).ok().flatten().map(|(path, ..)| (id, path))).collect()
    };
    let print = |path: String| {
        let bytes = fs::read(path).ok()?;
        let mut h = DefaultHasher::new();
        bytes.hash(&mut h);
        Some(format!("{:016x}{}", h.finish(), bytes.len()))
    };
    Ok(files.into_iter().filter_map(|(id, path)| print(path).map(|p| (id, p))).collect())
}

/// A tiny website on this computer, for the self-test only.
#[tauri::command(async)]
fn check_site(app: State<App>) -> Res<u16> {
    if !app.launch.checking() {
        return Err("Only for checks.".into());
    }
    check::site().map_err(err)
}

#[tauri::command(async)]
fn paste_clipboard(handle: AppHandle) -> Res<Vec<Item>> {
    let mut clip = arboard::Clipboard::new().map_err(err)?;
    if let Ok(files) = clip.get().file_list() {
        let found = media::find_images(&files);
        if !found.is_empty() {
            return copy_in(&handle, found);
        }
    }
    let Ok(pic) = clip.get_image() else {
        // the address of one, or several
        let text = clip.get_text().unwrap_or_default();
        let urls: Vec<String> = text.split_whitespace().take(50).filter_map(web::address).map(String::from).collect();
        let mut all = vec![];
        for url in &urls {
            match import_web(handle.clone(), vec![url.clone()], String::new()) {
                Ok(items) => all.extend(items),
                Err(e) if urls.len() == 1 => return Err(e),
                Err(_) => {}
            }
        }
        return Ok(all);
    };
    let img = image::RgbaImage::from_raw(pic.width as u32, pic.height as u32, pic.bytes.into_owned()).ok_or("Unreadable clipboard picture.")?;
    let mut png = std::io::Cursor::new(vec![]);
    img.write_to(&mut png, image::ImageFormat::Png).map_err(err)?;
    save_bytes(&handle, "Pasted image.png", png.get_ref())
}

fn scan_folder(handle: &AppHandle, f: &Folder) -> Res<Vec<Item>> {
    let app = handle.state::<App>();
    let found = media::find_images(&[PathBuf::from(&f.path)]);
    let (new, thumbs) = {
        let l = app.lib.lock().map_err(err)?;
        let new: Vec<PathBuf> = found.into_iter().filter(|p| !db::path_known(&l.db, &p.to_string_lossy()).unwrap_or(true)).collect();
        (new, l.thumbs())
    };
    if new.is_empty() {
        return Ok(vec![]);
    }
    index(handle, &new, &thumbs, "linked", Some(&f.id))
}

#[tauri::command(async)]
fn link_folder(app: State<App>, handle: AppHandle, path: String) -> Res<(Folder, Vec<Item>)> {
    let p = Path::new(&path);
    let f = {
        let l = app.lib.lock().map_err(err)?;
        if p.starts_with(&l.root) || l.root.starts_with(p) {
            return Err("That folder contains the library itself.".into());
        }
        let mut f = Folder { id: media::new_id(), name: p.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| path.clone()), path: path.clone() };
        l.db.execute("INSERT OR IGNORE INTO linked_folders (id,path,name) VALUES (?1,?2,?3)", (&f.id, &f.path, &f.name)).map_err(err)?;
        f.id = l.db.query_row("SELECT id FROM linked_folders WHERE path=?1", [&f.path], |r| r.get(0)).map_err(err)?;
        f
    };
    let items = scan_folder(&handle, &f)?;
    watch(&handle);
    Ok((f, items))
}

/// Forgets a linked folder. The files themselves are never touched.
#[tauri::command(async)]
fn unlink_folder(app: State<App>, handle: AppHandle, id: String) -> Res<()> {
    {
        let l = app.lib.lock().map_err(err)?;
        for i in db::items(&l.db).map_err(err)?.iter().filter(|i| i.folder_id.as_deref() == Some(&id)) {
            l.drop_made(&i.thumb);
            l.drop_made(&i.cropped);
            db::remove_item(&l.db, &i.id).map_err(err)?;
        }
        l.db.execute("DELETE FROM linked_folders WHERE id=?1", [&id]).map_err(err)?;
    }
    watch(&handle);
    Ok(())
}

#[tauri::command(async)]
fn update_items(app: State<App>, ids: Vec<String>, patch: Value) -> Res<()> {
    let l = app.lib.lock().map_err(err)?;
    for id in &ids {
        db::patch_item(&l.db, id, &patch).map_err(err)?;
    }
    Ok(())
}

/// Keeps only part of a picture ("x,y,w,h", as shares of the original), or brings all of it back ("").
#[tauri::command(async)]
fn crop_item(app: State<App>, id: String, crop: String) -> Res<Item> {
    let (item, crops, thumbs) = {
        let l = app.lib.lock().map_err(err)?;
        let item = db::items(&l.db).map_err(err)?.into_iter().find(|i| i.id == id).ok_or("That picture is no longer in the library.")?;
        (item, l.crops(), l.thumbs())
    };
    if ["svg", "gif"].contains(&item.ext.as_str()) || media::needs_poster(&item.ext) {
        return Err("Only still images can be cropped.".into());
    }
    fs::create_dir_all(&crops).map_err(err)?;
    let new = media::crop(&item, &crop, &crops, &thumbs).ok_or("That picture couldn't be cropped.")?;
    let l = app.lib.lock().map_err(err)?;
    db::set_picture(&l.db, &new).map_err(err)?;
    l.drop_made(&item.thumb);
    l.drop_made(&item.cropped);
    Ok(new)
}

/// Deletes for good. Only copies inside assets/ leave the disk; linked originals stay.
#[tauri::command(async)]
fn delete_items(app: State<App>, ids: Vec<String>, originals: Option<bool>) -> Res<u32> {
    let l = app.lib.lock().map_err(err)?;
    let mut binned = 0;
    for id in &ids {
        if let Some((path, thumb, _, storage)) = db::item_files(&l.db, id).map_err(err)? {
            if storage == "copied" && Path::new(&path).starts_with(l.assets()) {
                let _ = fs::remove_file(&path);
            } else if originals == Some(true) && storage == "linked" && Path::new(&path).is_file() && to_bin(Path::new(&path)).is_ok() {
                // the original in a linked folder: to the computer's own Bin, where it can still be got back
                binned += 1;
            }
            l.drop_made(&thumb);
        }
        if let Some(file) = db::cropped(&l.db, id) {
            l.drop_made(&file);
        }
        db::remove_item(&l.db, id).map_err(err)?;
    }
    Ok(binned)
}

#[tauri::command(async)]
fn old_trash(app: State<App>, days: u32) -> Res<Vec<String>> {
    if days == 0 {
        return Ok(vec![]);
    }
    db::old_trash(&app.lib.lock().map_err(err)?.db, days).map_err(err)
}

#[tauri::command(async)]
fn save_board(app: State<App>, board_id: String, items: Vec<BoardItem>, groups: Vec<Group>, texts: Vec<TextNode>) -> Res<()> {
    let mut l = app.lib.lock().map_err(err)?;
    db::save_board(&mut l.db, &board_id, &items, &groups, &texts).map_err(err)
}

#[tauri::command(async)]
fn upsert_board(app: State<App>, board: Board) -> Res<()> {
    db::upsert_board(&app.lib.lock().map_err(err)?.db, &board).map_err(err)
}

#[tauri::command(async)]
fn delete_board(app: State<App>, id: String) -> Res<()> {
    db::delete_board(&mut app.lib.lock().map_err(err)?.db, &id).map_err(err)
}

#[tauri::command(async)]
fn upsert_smart(app: State<App>, smart: Smart) -> Res<()> {
    let l = app.lib.lock().map_err(err)?;
    l.db.execute("INSERT INTO smart_folders (id,name,filter) VALUES (?1,?2,?3) ON CONFLICT(id) DO UPDATE SET name=?2,filter=?3", (&smart.id, &smart.name, smart.filter.to_string())).map_err(err)?;
    Ok(())
}

#[tauri::command(async)]
fn delete_smart(app: State<App>, id: String) -> Res<()> {
    app.lib.lock().map_err(err)?.db.execute("DELETE FROM smart_folders WHERE id=?1", [id]).map_err(err)?;
    Ok(())
}

#[tauri::command(async)]
fn reveal(app: State<App>, handle: AppHandle, id: String) -> Res<()> {
    let found = db::item_files(&app.lib.lock().map_err(err)?.db, &id).map_err(err)?;
    let (path, ..) = found.ok_or("That picture is no longer in the library.")?;
    handle.opener().reveal_item_in_dir(path).map_err(err)
}

/// A web address, in the person's browser.
#[tauri::command(async)]
fn open_web(handle: AppHandle, url: String) -> Res<()> {
    let u = web::address(&url).ok_or("That isn't a web address.")?;
    handle.opener().open_url(u.as_str(), None::<&str>).map_err(err)
}

/// The open library's folder, in Finder or its like.
#[tauri::command(async)]
fn show_library(app: State<App>, handle: AppHandle) -> Res<()> {
    let root = app.lib.lock().map_err(err)?.root.clone();
    handle.opener().reveal_item_in_dir(root).map_err(err)
}

#[tauri::command(async)]
fn pick_images(handle: AppHandle) -> Vec<PathBuf> {
    let picked = handle.dialog().file().add_filter("Images, videos and PDFs", media::EXTS).blocking_pick_files().unwrap_or_default();
    picked.into_iter().filter_map(|p| p.into_path().ok()).collect()
}

#[tauri::command(async)]
fn pick_folder(handle: AppHandle, title: String) -> Option<PathBuf> {
    handle.dialog().file().set_title(title).blocking_pick_folder().and_then(|p| p.into_path().ok())
}

/// A picture or PDF made from the canvas, in the body, saved where the person picks; None when they cancel.
#[tauri::command(async)]
fn save_export(handle: AppHandle, request: tauri::ipc::Request<'_>) -> Res<Option<String>> {
    let head = |k: &str| request.headers().get(k).and_then(|v| v.to_str().ok()).unwrap_or("").to_string();
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else { return Err("There was nothing to save.".into()) };
    let (name, ext) = (percent_decode_str(&head("x-name")).decode_utf8_lossy().to_string(), head("x-ext"));
    let kind = match ext.as_str() {
        "pdf" => "PDF",
        "silo" => "Silo board",
        "html" => "Web page",
        "png" => "PNG picture",
        _ => return Err("That can't be saved.".into()),
    };
    let Some(picked) = handle.dialog().file().set_title("Export").set_file_name(&name).add_filter(kind, &[ext.as_str()]).blocking_save_file() else { return Ok(None) };
    let path = picked.into_path().map_err(err)?;
    fs::write(&path, bytes).map_err(err)?;
    Ok(Some(path.to_string_lossy().to_string()))
}

/// Copies the chosen pictures to a folder the person picks; None when they cancel.
#[tauri::command(async)]
fn export_items(app: State<App>, handle: AppHandle, ids: Vec<String>) -> Res<Option<usize>> {
    let Some(dir) = pick_folder(handle, "Export to…".into()) else { return Ok(None) };
    let l = app.lib.lock().map_err(err)?;
    let mut n = 0;
    for id in &ids {
        if let Some((path, _, ext, _)) = db::item_files(&l.db, id).map_err(err)? {
            // a cropped picture goes out cropped, under its own name
            let file = db::cropped(&l.db, id).filter(|_| !media::needs_poster(&ext)).unwrap_or_else(|| path.clone());
            if !Path::new(&file).is_file() {
                continue; // it isn't there any more
            }
            let stem = Path::new(&path).file_stem().unwrap_or_default().to_string_lossy().to_string();
            let name = format!("{stem}.{}", media::ext_of(Path::new(&file)));
            fs::copy(&file, media::free_name(&dir, &name)).map_err(err)?;
            n += 1;
        }
    }
    Ok(Some(n))
}

/// The interface has drawn its frames: take the picture.
#[tauri::command]
fn take_screenshot(app: State<App>, handle: AppHandle) -> Res<()> {
    shoot(&app, &handle)
}

fn shoot(app: &App, handle: &AppHandle) -> Res<()> {
    let Some(file) = app.launch.screenshot.clone() else { return Ok(()) };
    if app.shot_taken.swap(true, Ordering::SeqCst) {
        return Ok(());
    }
    let win = handle.get_webview_window("main").ok_or("no window")?;
    if let Err(e) = check::snapshot(&win, file, handle.clone()) {
        eprintln!("screenshot failed: {e}");
        handle.exit(3);
    }
    Ok(())
}

#[tauri::command(async)]
fn finish_self_test(app: State<App>, handle: AppHandle, result: Value) -> Res<()> {
    let Some(file) = &app.launch.self_test else { return Ok(()) };
    fs::write(file, serde_json::to_string_pretty(&result).map_err(err)?).map_err(err)?;
    handle.exit(0);
    Ok(())
}

/// (Re)starts watching the linked folders, and the library's own for files that go.
fn watch(handle: &AppHandle) {
    let app = handle.state::<App>();
    let tx = app.changes.lock().unwrap().clone();
    let Ok(mut lib) = app.lib.lock() else { return };
    let folders = db::load(&lib.db).map(|d| d.folders).unwrap_or_default();
    let own = lib.assets();
    let owns = [own.canonicalize().unwrap_or(own.clone()), own.clone()];
    let teller = handle.clone();
    let mut w = notify::recommended_watcher(move |e: notify::Result<notify::Event>| {
        if e.as_ref().is_ok_and(|e| e.paths.iter().all(|p| owns.iter().any(|o| p.starts_with(o)))) {
            let _ = teller.emit("files-changed", ());
            return;
        }
        if e.map(|e| e.kind.is_create() || e.kind.is_remove() || e.kind.is_modify()).unwrap_or(false) {
            let _ = tx.send(());
        }
    })
    .ok();
    if let Some(w) = &mut w {
        let _ = w.watch(&own, RecursiveMode::NonRecursive);
        for f in &folders {
            let _ = w.watch(Path::new(&f.path), RecursiveMode::Recursive);
        }
    }
    lib.watcher = w;
}

/// Answers one request for the YouTube player page.
fn serve_player(mut s: std::net::TcpStream) {
    use std::io::{Read, Write};
    let _ = s.set_read_timeout(Some(Duration::from_secs(5)));
    let mut head = [0u8; 2048];
    let n = s.read(&mut head).unwrap_or(0);
    let line = String::from_utf8_lossy(&head[..n]).lines().next().unwrap_or("").to_string();
    let path = line.strip_prefix("GET ").and_then(|r| r.split(' ').next()).unwrap_or("");
    let reply = match web::player_page(path) {
        Some(page) => format!("HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nReferrer-Policy: strict-origin-when-cross-origin\r\nCache-Control: no-store\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{page}", page.len()),
        None => "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".into(),
    };
    let _ = s.write_all(reply.as_bytes());
}

/// A file itself, or the part of it that's asked for: videos are read bit by bit.
fn file_response(path: &str, ext: &str, range: Option<&str>) -> Option<Response<Vec<u8>>> {
    use std::io::{Read, Seek, SeekFrom};
    const MOST: u64 = 4 * 1024 * 1024;
    let mut f = fs::File::open(path).ok()?;
    let len = f.metadata().ok()?.len();
    let reply = Response::builder().header(header::CONTENT_TYPE, media::mime(ext)).header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*").header(header::ACCEPT_RANGES, "bytes");
    let Some((from, to)) = range.and_then(|r| r.strip_prefix("bytes=")).and_then(|r| r.split(',').next()).and_then(|r| r.split_once('-')) else {
        let mut all = Vec::with_capacity(len as usize);
        f.read_to_end(&mut all).ok()?;
        return reply.body(all).ok();
    };
    let (start, end) = match (from.trim().parse::<u64>(), to.trim().parse::<u64>()) {
        (Ok(a), b) => (a, b.unwrap_or(u64::MAX)),
        (_, Ok(last)) => (len.saturating_sub(last), u64::MAX),
        _ => (0, u64::MAX),
    };
    if start >= len {
        return reply.status(416).header(header::CONTENT_RANGE, format!("bytes */{len}")).body(vec![]).ok();
    }
    let end = end.min(len - 1).min(start + MOST - 1).max(start);
    f.seek(SeekFrom::Start(start)).ok()?;
    let mut part = Vec::with_capacity((end - start + 1) as usize);
    f.take(end - start + 1).read_to_end(&mut part).ok()?;
    reply.status(206).header(header::CONTENT_RANGE, format!("bytes {start}-{end}/{len}")).body(part).ok()
}

fn media_response(handle: &AppHandle, uri_path: &str, range: Option<&str>) -> Option<Response<Vec<u8>>> {
    let key = percent_decode_str(uri_path.trim_start_matches('/')).decode_utf8_lossy().to_string();
    let (kind, id) = key.split_once('-')?;
    let id = id.split('~').next()?; // what follows only tells one crop from another
    let app = handle.state::<App>();
    if kind == "l" {
        // a link card's picture: only ever a plain name, in its own folder
        if id.contains("..") || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '.') {
            return None;
        }
        let file = studio_file(&app).ok()?.with_file_name("links").join(id);
        return Response::builder()
            .header(header::CONTENT_TYPE, media::mime(&media::ext_of(&file)))
            .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
            .header(header::CACHE_CONTROL, "max-age=31536000, immutable")
            .body(fs::read(&file).ok()?)
            .ok();
    }
    let (path, thumb, ext, cropped) = {
        let l = app.lib.lock().ok()?;
        let (path, thumb, ext, _) = db::item_files(&l.db, id).ok()??;
        (path, thumb, ext, db::cropped(&l.db, id))
    };
    if kind == "o" {
        return file_response(&path, &ext, range);
    }
    if media::needs_poster(&ext) && cropped.is_none() {
        return None; // nothing to show yet
    }
    let file = if kind == "t" && !thumb.is_empty() { thumb.clone() } else { cropped.unwrap_or(path) };
    // when the file isn't there any more, the small copy of it stands in
    let (file, bytes, stays) = match fs::read(&file) {
        Ok(b) => (file, b, "max-age=31536000, immutable"),
        Err(_) if !thumb.is_empty() => (thumb.clone(), fs::read(&thumb).ok()?, "no-store"),
        Err(_) => return None,
    };
    let ext = if file.ends_with(&ext) { ext } else { media::ext_of(Path::new(&file)) };
    Response::builder()
        .header(header::CONTENT_TYPE, media::mime(&ext))
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
        .header(header::CACHE_CONTROL, stays)
        .body(bytes)
        .ok()
}

/// silo:// links from the browser extension that the window hasn't picked up yet.
#[derive(Default)]
struct Sends(Mutex<Vec<String>>);

/// Boards (.silo files) opened from the desktop that the window hasn't picked up yet.
#[derive(Default)]
struct Opened(Mutex<Vec<PathBuf>>);

fn is_board(p: &Path) -> bool {
    media::ext_of(p) == "silo"
}
/// Someone double-clicked a board, or dropped it on Silo's icon: keep it for the window, and tell the window.
fn board_opened(handle: &AppHandle, files: impl Iterator<Item = PathBuf>) {
    let boards: Vec<PathBuf> = files.filter(|p| is_board(p) && p.is_file()).collect();
    if boards.is_empty() {
        return;
    }
    if let Ok(mut list) = handle.state::<Opened>().0.lock() {
        list.extend(boards);
    }
    let _ = handle.emit("board-opened", ());
    if let Some(win) = handle.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    }
}
#[tauri::command]
fn take_opened(opened: State<Opened>) -> Vec<PathBuf> {
    opened.0.lock().map(|mut l| std::mem::take(&mut *l)).unwrap_or_default()
}
/// What's in one of them. Only ever a board, and not one that would fill the memory.
#[tauri::command(async)]
fn read_opened(path: PathBuf) -> Res<tauri::ipc::Response> {
    if !is_board(&path) || fs::metadata(&path).map_err(err)?.len() > 700 * 1024 * 1024 {
        return Err("That file can't be opened.".into());
    }
    Ok(tauri::ipc::Response::new(fs::read(&path).map_err(err)?))
}
/// A link's picture that came with a shared board: read and written again as our own, whatever it was.
#[tauri::command(async)]
fn keep_link_pic(app: State<App>, request: tauri::ipc::Request<'_>) -> Res<String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else { return Err("There was nothing to keep.".into()) };
    let img = image::load_from_memory(bytes).map_err(err)?;
    let (_, _, bytes, ext) = media::small(img, 1000).ok_or("That picture couldn't be read.")?;
    let dir = studio_file(&app)?.with_file_name("links");
    let name = format!("{}.{ext}", media::print_of(&bytes));
    fs::create_dir_all(&dir).map_err(err)?;
    fs::write(dir.join(&name), bytes).map_err(err)?;
    Ok(name)
}

/// Clips from the web clipper, each a file of its own until it's been used up; None while checking.
struct Clips(Option<PathBuf>);
impl Clips {
    fn file(&self, id: &str) -> Res<PathBuf> {
        let ok = !id.is_empty() && id.len() < 40 && id.chars().all(|c| c.is_ascii_alphanumeric());
        Ok(self.0.as_ref().filter(|_| ok).ok_or("There's no such clip.")?.join(format!("{id}.zip")))
    }
}
/// The ones waiting, oldest first.
#[tauri::command(async)]
fn list_clips(clips: State<Clips>) -> Vec<String> {
    let mut all: Vec<(std::time::SystemTime, String)> = clips.0.iter().flat_map(fs::read_dir).flatten().flatten()
        .filter(|e| media::ext_of(&e.path()) == "zip")
        .filter_map(|e| Some((e.metadata().ok()?.modified().ok()?, e.path().file_stem()?.to_string_lossy().to_string()))).collect();
    all.sort();
    all.into_iter().map(|(_, id)| id).collect()
}
#[tauri::command(async)]
fn read_clip(clips: State<Clips>, id: String) -> Res<tauri::ipc::Response> {
    Ok(tauri::ipc::Response::new(fs::read(clips.file(&id)?).map_err(err)?))
}
#[tauri::command(async)]
fn drop_clip(clips: State<Clips>, id: String) -> Res<()> {
    fs::remove_file(clips.file(&id)?).map_err(err)
}
/// A picture from the web, only to look at: it joins the library once it's put to use.
#[tauri::command(async)]
fn fetch_picture(url: String) -> Res<tauri::ipc::Response> {
    let found = web::fetch(&[url])?;
    Ok(tauri::ipc::Response::new(media::convert(&found.bytes).unwrap_or(found.bytes)))
}
/// Opens the door for the web clipper.
fn receive_clips(handle: &AppHandle, dir: PathBuf) {
    let Some((door, port)) = clip::listen() else { return };
    let handle = handle.clone();
    std::thread::spawn(move || {
        for s in door.incoming().flatten() {
            let (handle, dir) = (handle.clone(), dir.clone());
            std::thread::spawn(move || {
                clip::answer(s, port, |bytes| {
                    let kept = fs::create_dir_all(&dir).and_then(|_| fs::write(dir.join(format!("{}.zip", media::new_id())), bytes)).is_ok();
                    if kept {
                        let _ = handle.emit("clip", ());
                        if let Some(win) = handle.get_webview_window("main") {
                            let _ = win.unminimize();
                            let _ = win.show();
                            let _ = win.set_focus();
                        }
                    }
                    kept
                })
            });
        }
    });
}

/// A silo:// link arrived: keep it for the window, tell the window, and bring Silo forward.
fn browser_send(handle: &AppHandle, url: &str) {
    if !url.starts_with("silo://") {
        return;
    }
    if let Ok(mut list) = handle.state::<Sends>().0.lock() {
        list.push(url.to_string());
    }
    let _ = handle.emit("browser-send", ());
    if let Some(win) = handle.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    }
}

/// The silo:// links waiting, oldest first; the window reads them once it's ready and on each nudge.
#[tauri::command]
fn take_browser_sends(sends: State<Sends>) -> Vec<String> {
    sends.0.lock().map(|mut l| std::mem::take(&mut *l)).unwrap_or_default()
}

fn main() {
    // started by an AI assistant rather than by the person
    if std::env::args().any(|a| a == "--mcp") {
        return mcp::run();
    }
    let launch = Launch::read();
    let scratch = launch.checking().then(|| std::env::temp_dir().join(format!("silo-check-{}", std::process::id())));
    let scratch_at_exit = scratch.clone();

    let mut builder = tauri::Builder::default();
    // Windows and Linux: a link opens a second copy, which passes it to this one and quits.
    // Not for checks, which run beside the person's own Silo on purpose.
    #[cfg(not(target_os = "macos"))]
    if !launch.checking() {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
            board_opened(app, args.iter().skip(1).map(|a| Path::new(&cwd).join(a)));
            if let Some(win) = app.get_webview_window("main") {
                let _ = win.unminimize();
                let _ = win.set_focus();
            }
        }));
    }
    let built = builder
        .manage(Sends::default())
        .manage(Known::default())
        .manage(Opened::default())
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .register_asynchronous_uri_scheme_protocol("media", |ctx, req, reply| {
            let handle = ctx.app_handle().clone();
            let path = req.uri().path().to_string();
            let range = req.headers().get(header::RANGE).and_then(|v| v.to_str().ok()).map(String::from);
            tauri::async_runtime::spawn_blocking(move || {
                let r = media_response(&handle, &path, range.as_deref()).unwrap_or_else(|| Response::builder().status(404).body(vec![]).unwrap());
                reply.respond(r);
            });
        })
        .invoke_handler(tauri::generate_handler![
            init, assistants, set_assistants, set_tag_guide, connect_claude, reload, list_items, open_library, create_library, create_library_at, rename_library, forget_library, delete_library, library_counts, import_paths, import_bytes, import_part, import_parts, set_poster, missing, find_file, recognise, read_words, sample_colour, set_icon, check_update, install_update, save_order, import_web, dragged_web, fingerprints, check_site, paste_clipboard, link_folder, unlink_folder,
            update_items, crop_item, delete_items, old_trash, show_library, save_board, upsert_board, delete_board, upsert_smart, delete_smart, reveal, open_web, pick_images,
            pick_folder, export_items, save_export, take_screenshot, finish_self_test, take_browser_sends, studio_read, studio_write, studio_versions, studio_version, studio_keep, studio_thin, studio_set_aside, link_preview, take_opened, read_opened, keep_link_pic, list_clips, read_clip, drop_clip, fetch_picture
        ])
        .setup(move |app| {
            let checking = launch.checking();
            // links from the browser extension: while open, and the one that started Silo
            if !checking {
                let handle = app.handle().clone();
                app.deep_link().on_open_url(move |event| {
                    for url in event.urls() {
                        browser_send(&handle, url.as_str());
                    }
                });
                if let Ok(Some(urls)) = app.deep_link().get_current() {
                    let first: Vec<String> = urls.iter().map(|u| u.to_string()).filter(|u| u.starts_with("silo://")).collect();
                    if let Ok(mut list) = app.state::<Sends>().0.lock() {
                        list.extend(first);
                    };
                }
                // a copy run from the build folder on Windows or Linux still answers silo:// links
                #[cfg(any(windows, target_os = "linux"))]
                let _ = app.deep_link().register_all();
            }
            // a board that started Silo: on Windows and Linux it comes as an argument, on a Mac as an event
            #[cfg(not(target_os = "macos"))]
            if !checking {
                board_opened(app.handle(), std::env::args_os().skip(1).map(PathBuf::from));
            }
            let clips = app.path().app_config_dir().ok().map(|d| d.join("clips")).filter(|_| !checking);
            if let Some(dir) = &clips {
                receive_clips(app.handle(), dir.clone());
            }
            app.manage(Clips(clips));
            // Which library: the one asked for, a throw-away one for checks, the last one opened, or ~/SiloLibrary.
            let home = app.path().home_dir()?;
            let default = if checking || launch.library.is_some() { home.join("SiloLibrary") } else { move_in(&home, &app.path().app_config_dir()?) };
            let config = app.path().app_config_dir().ok().and_then(|d| fs::read_to_string(d.join("config.json")).ok())
                .and_then(|s| serde_json::from_str::<Value>(&s).ok()).unwrap_or_default();
            let last = config["library"].as_str().map(PathBuf::from).filter(|p| p.join("library.db").exists());
            let default_root = checking || launch.library.is_some() || last.is_none();
            let root = scratch.clone().or(launch.library.clone()).or(last).unwrap_or(default.clone());
            let lib = Library::open(&root)?;
            // a check, or a library asked for by hand, stays apart from the person's own
            let apart = checking || launch.library.is_some();
            let mut shelf = if apart { vec![] } else { shelf_from(&config, &default, &root) };
            put_on(&mut shelf, &root, Some("My Library").filter(|_| checking));
            let new_in = if apart { root.join("libraries") } else { home.join("SiloLibraries") };

            // the page YouTube videos play in: only this computer can reach it
            let player = std::net::TcpListener::bind(("127.0.0.1", 0)).ok();
            let port = player.as_ref().and_then(|l| l.local_addr().ok()).map_or(0, |a| a.port());
            if let Some(l) = player {
                std::thread::spawn(move || {
                    for s in l.incoming().flatten() {
                        std::thread::spawn(move || serve_player(s));
                    }
                });
            }

            let (tx, rx) = mpsc::channel::<()>();
            app.manage(App { lib: Mutex::new(lib), shelf: Mutex::new(shelf), new_in, launch: launch.clone(), default_root, changes: Mutex::new(tx), shot_taken: AtomicBool::new(false), player: port });

            // linked folders changed on disk: index what's new, then tell the interface
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                while rx.recv().is_ok() {
                    while rx.recv_timeout(Duration::from_millis(600)).is_ok() {}
                    let folders = {
                        let app = handle.state::<App>();
                        let Ok(l) = app.lib.lock() else { continue };
                        db::load(&l.db).map(|d| d.folders).unwrap_or_default()
                    };
                    for f in &folders {
                        let _ = scan_folder(&handle, f);
                    }
                    let _ = handle.emit("library-changed", ());
                }
            });

            // an assistant changed the library: the interface reads it again
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                let mut last: Option<(PathBuf, i64)> = None;
                loop {
                    std::thread::sleep(Duration::from_millis(1500));
                    let now = {
                        let app = handle.state::<App>();
                        let Ok(l) = app.lib.lock() else { continue };
                        // only goes up for what someone else did
                        l.db.pragma_query_value(None, "data_version", |r| r.get::<_, i64>(0)).ok().map(|v| (l.root.clone(), v))
                    };
                    if let (Some(a), Some(b)) = (&last, &now) {
                        if a.0 == b.0 && a.1 != b.1 {
                            let _ = handle.emit("changed-outside", ());
                        }
                    }
                    last = now;
                }
            });

            #[cfg(target_os = "macos")]
            if checking {
                // a check run must not come to the front or take the keyboard
                app.set_activation_policy(tauri::ActivationPolicy::Accessory);
            }

            // Settings, where a Mac has it: in the menu named after the app
            #[cfg(target_os = "macos")]
            {
                use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
                let handle = app.handle();
                let menu = Menu::default(handle)?;
                if let Some(own) = menu.items()?.first().and_then(|m| m.as_submenu().cloned()) {
                    own.insert_items(&[&PredefinedMenuItem::separator(handle)?, &MenuItem::with_id(handle, "settings", "Settings…", true, None::<&str>)?], 1)?;
                }
                app.set_menu(menu)?;
                app.on_menu_event(|app, e| {
                    if e.id() == "settings" {
                        let _ = app.emit("settings", ());
                    }
                });
            }

            let mut size: (f64, f64) = (1440.0, 984.0);
            if let Ok(Some(m)) = app.primary_monitor() {
                let s = m.size().to_logical::<f64>(m.scale_factor());
                size = (size.0.min(s.width - 40.0), size.1.min(s.height - 90.0));
            }
            // `--view web:…` checks the version that runs as a web page, with nothing kept afterwards
            let web = launch.view.as_deref().filter(|_| checking).and_then(|v| v.strip_prefix("web"));
            let page = match web {
                Some(v) => format!("index.html?web={}&view={}", launch.mode(), v.trim_start_matches(':').replace('+', "%2B")),
                None => "index.html".into(),
            };
            let win = tauri::WebviewWindowBuilder::new(app, "main", tauri::WebviewUrl::App(page.into()))
                .title("Silo")
                .inner_size(size.0, size.1)
                .min_inner_size(860.0, 560.0)
                .center()
                .background_color(tauri::window::Color(30, 30, 30, 255))
                .theme(Some(tauri::Theme::Dark))
                .disable_drag_drop_handler()
                .background_throttling(tauri::utils::config::BackgroundThrottlingPolicy::Disabled)
                .incognito(web.is_some())
                .focused(!checking);
            #[cfg(target_os = "macos")]
            let win = win
                .title_bar_style(tauri::TitleBarStyle::Overlay)
                .hidden_title(true)
                .traffic_light_position(tauri::LogicalPosition::new(24.0, 26.5));
            #[cfg(target_os = "windows")]
            let win = win.always_on_bottom(checking);
            let win = win.build()?;
            if checking {
                // the person's mouse goes straight through to whatever is behind
                let _ = win.set_ignore_cursor_events(true);
            }

            if let Some(report) = &app.state::<App>().launch.self_test {
                let _ = fs::remove_file(report); // an old report never passes for this one
            }
            if checking {
                // never hang: take the picture (or give up) even if the interface stays silent
                let handle = app.handle().clone();
                std::thread::spawn(move || {
                    let app = handle.state::<App>();
                    // the stress run imports over a thousand pictures first
                    let stress = app.launch.view.as_deref() == Some("stress");
                    std::thread::sleep(Duration::from_secs(if stress { 150 } else { 40 }));
                    let _ = shoot(&app, &handle);
                    std::thread::sleep(Duration::from_secs(60));
                    handle.exit(4);
                });
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("could not start");

    built.run(move |_app, event| {
        #[cfg(target_os = "macos")]
        if let tauri::RunEvent::Opened { urls } = &event {
            board_opened(_app, urls.iter().filter(|u| u.scheme() == "file").filter_map(|u| u.to_file_path().ok()));
        }
        if let tauri::RunEvent::Exit = event {
            if let Some(dir) = &scratch_at_exit {
                let _ = fs::remove_dir_all(dir);
            }
        }
    });
}
