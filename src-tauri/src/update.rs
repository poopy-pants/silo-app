//! New versions: asks the GitHub repository for its releases, picks the file for this computer, and puts it
//! in place with one click: the Mac app swaps itself and opens again, Windows runs the installer, a Linux AppImage
//! swaps itself; a .deb opens in the system's installer.
use serde::Serialize;
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::time::Duration;
use tauri::{AppHandle, Emitter};

const RELEASES: &str = "https://api.github.com/repos/poopy-pants/silo-app/releases?per_page=15";
const AGENT: &str = "Silo-updater";

#[derive(Serialize, Clone, Debug)]
pub struct Update {
    pub version: String,
    pub name: String,
    pub url: String,
    pub size: u64,
    pub page: String,
}

/// "v0.18.5" → (0, 18, 5).
pub fn parse(v: &str) -> Option<(u64, u64, u64)> {
    let mut it = v.trim().trim_start_matches('v').split(['.', '-', '+']).map(|p| p.parse::<u64>().ok());
    Some((it.next()??, it.next()??, it.next().flatten().unwrap_or(0)))
}
pub fn newer(latest: &str, current: &str) -> bool {
    matches!((parse(latest), parse(current)), (Some(a), Some(b)) if a > b)
}

/// Which of a release's files is for this computer, best first.
pub fn pick<'a>(names: &[&'a str], os: &str, appimage: bool) -> Option<&'a str> {
    let ends: &[&str] = match os {
        "macos" => &[".app.tar.gz", ".dmg"],
        "windows" => &["-setup.exe", ".msi"],
        _ if appimage => &[".AppImage"],
        _ => &[".deb", ".AppImage"],
    };
    // on Macs and Windows PCs, a file for the other kind of processor won't do
    let wrong = |n: &str| match (os, std::env::consts::ARCH) {
        ("macos", _) => !(n.contains("universal") || n.contains(if std::env::consts::ARCH == "aarch64" { "aarch64" } else { "x64" })),
        ("windows", "aarch64") => !n.contains("arm64"),
        ("windows", _) => n.contains("arm64"),
        _ => false,
    };
    ends.iter().find_map(|e| names.iter().find(|n| n.ends_with(e) && !wrong(n)).copied())
}

fn agent() -> ureq::Agent {
    ureq::Agent::config_builder().timeout_connect(Some(Duration::from_secs(10))).build().into()
}

/// The newest release that's newer than this one and has a file for this computer. A release is on GitHub from the moment
/// its first file is built, so the very newest may not have this computer's yet, or ever, if its build was stopped: then
/// it's the one before it. When there's something newer but nothing for this computer, it says so.
pub fn choose(releases: &serde_json::Value, current: &str, os: &str, appimage: bool) -> Result<Option<Update>, String> {
    let mut all: Vec<(&serde_json::Value, String)> = releases.as_array().into_iter().flatten()
        .filter(|r| !r["draft"].as_bool().unwrap_or(false) && !r["prerelease"].as_bool().unwrap_or(false))
        .map(|r| (r, r["tag_name"].as_str().unwrap_or_default().trim_start_matches('v').to_string()))
        .filter(|(_, v)| newer(v, current))
        .collect();
    all.sort_by_key(|(_, v)| std::cmp::Reverse(parse(v)));
    for (r, version) in &all {
        let assets = r["assets"].as_array().map(Vec::as_slice).unwrap_or_default();
        let names: Vec<&str> = assets.iter().filter_map(|a| a["name"].as_str()).collect();
        let Some(name) = pick(&names, os, appimage) else { continue };
        let Some(a) = assets.iter().find(|a| a["name"].as_str() == Some(name)) else { continue };
        return Ok(Some(Update {
            version: version.clone(),
            name: name.to_string(),
            url: a["browser_download_url"].as_str().unwrap_or_default().to_string(),
            size: a["size"].as_u64().unwrap_or(0),
            page: r["html_url"].as_str().unwrap_or_default().to_string(),
        }));
    }
    match all.first() {
        Some((_, v)) => Err(format!("Silo {v} is out, but the file for this computer isn't ready yet. Try again a little later.")),
        None => Ok(None),
    }
}

/// Asks GitHub what's out.
pub fn check(current: &str) -> Result<Option<Update>, String> {
    let mut resp = agent()
        .get(RELEASES)
        .header("User-Agent", AGENT)
        .header("Accept", "application/vnd.github+json")
        .config()
        .timeout_global(Some(Duration::from_secs(20)))
        .build()
        .call()
        .map_err(|e| match e {
            ureq::Error::StatusCode(404) => "There's no release on GitHub yet.".to_string(),
            ureq::Error::StatusCode(403 | 429) => "GitHub asked Silo to wait a while before asking again.".to_string(),
            _ => "GitHub couldn't be reached. Are you online?".to_string(),
        })?;
    let text = resp.body_mut().with_config().limit(5 << 20).read_to_string().map_err(|_| "GitHub's answer didn't arrive.".to_string())?;
    let v: serde_json::Value = serde_json::from_str(&text).map_err(|_| "GitHub's answer didn't make sense.".to_string())?;
    choose(&v, current, std::env::consts::OS, std::env::var_os("APPIMAGE").is_some())
}

/// Downloads the file, telling the window how far it's got.
fn download(handle: &AppHandle, u: &Update, to: &Path) -> Result<(), String> {
    if !u.url.starts_with("https://github.com/") && !u.url.starts_with("https://objects.githubusercontent.com/") {
        return Err("That download isn't from GitHub.".into());
    }
    let mut resp = agent().get(&u.url).header("User-Agent", AGENT).call().map_err(|_| "The new version couldn't be downloaded.".to_string())?;
    let total = resp.body().content_length().unwrap_or(u.size);
    let mut body = resp.body_mut().with_config().limit(1 << 31).reader();
    let mut out = fs::File::create(to).map_err(|e| e.to_string())?;
    let (mut done, mut told, mut buf) = (0u64, 0u64, vec![0u8; 1 << 16]);
    loop {
        let n = body.read(&mut buf).map_err(|_| "The download stopped half-way.".to_string())?;
        if n == 0 {
            break;
        }
        out.write_all(&buf[..n]).map_err(|e| e.to_string())?;
        done += n as u64;
        if done - told > 256 * 1024 {
            told = done;
            let _ = handle.emit("update-progress", (done, total));
        }
    }
    let _ = handle.emit("update-progress", (done, total));
    if u.size > 0 && done != u.size {
        return Err("The download came out the wrong size.".into());
    }
    Ok(())
}

/// Downloads it and puts it in place; the app then closes, and opens again where it can.
pub fn install(handle: &AppHandle, u: &Update) -> Result<(), String> {
    let dir = std::env::temp_dir().join(format!("silo-update-{}", u.version));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let file = dir.join(&u.name);
    download(handle, u, &file)?;
    put_in_place(handle, &dir, &file)
}

#[cfg(target_os = "macos")]
fn put_in_place(handle: &AppHandle, dir: &Path, file: &Path) -> Result<(), String> {
    use std::process::Command;
    let here = std::env::current_exe().map_err(|e| e.to_string())?;
    let bundle: PathBuf = here.ancestors().find(|p| p.extension().is_some_and(|e| e == "app")).ok_or("This copy of Silo isn't an installed app, so it can't update itself.")?.to_path_buf();
    let fresh = if file.to_string_lossy().ends_with(".dmg") {
        // the disk image: open it, copy the app out, put it away
        let mount = dir.join("disk");
        let ok = Command::new("hdiutil").args(["attach", "-nobrowse", "-readonly", "-mountpoint"]).arg(&mount).arg(file).status().map_err(|e| e.to_string())?.success();
        if !ok {
            return Err("The new version's disk image wouldn't open.".into());
        }
        let app = fs::read_dir(&mount).map_err(|e| e.to_string())?.flatten().map(|e| e.path()).find(|p| p.extension().is_some_and(|e| e == "app"));
        let copy = dir.join("Silo.app");
        let copied = app.map(|a| Command::new("ditto").arg(a).arg(&copy).status().is_ok_and(|s| s.success())).unwrap_or(false);
        let _ = Command::new("hdiutil").args(["detach", "-quiet"]).arg(&mount).status();
        if !copied {
            return Err("The new version wasn't in its disk image.".into());
        }
        copy
    } else {
        let ok = Command::new("tar").arg("-xzf").arg(file).arg("-C").arg(dir).status().map_err(|e| e.to_string())?.success();
        let app = fs::read_dir(dir).map_err(|e| e.to_string())?.flatten().map(|e| e.path()).find(|p| p.extension().is_some_and(|e| e == "app"));
        match app {
            Some(a) if ok => a,
            _ => return Err("The new version couldn't be unpacked.".into()),
        }
    };
    // next to the old one first, so the swap is two renames on the same disk
    let parent = bundle.parent().ok_or("Silo's folder couldn't be found.")?;
    let (next, old) = (parent.join(".Silo-update.app"), parent.join(".Silo-old.app"));
    let _ = fs::remove_dir_all(&next);
    let _ = fs::remove_dir_all(&old);
    let copied = Command::new("ditto").arg(&fresh).arg(&next).status().is_ok_and(|s| s.success());
    if !copied {
        let _ = fs::remove_dir_all(&next);
        return Err(format!("Silo isn't allowed to change {}. Move Silo into your Applications folder, or install this version by hand.", parent.display()));
    }
    let _ = Command::new("xattr").args(["-dr", "com.apple.quarantine"]).arg(&next).status();
    fs::rename(&bundle, &old).map_err(|e| format!("The old version couldn't be moved aside: {e}"))?;
    if let Err(e) = fs::rename(&next, &bundle) {
        let _ = fs::rename(&old, &bundle);
        return Err(format!("The new version couldn't be put in place: {e}"));
    }
    let _ = fs::remove_dir_all(&old);
    let _ = fs::remove_dir_all(dir);
    // opens the new one a moment after this one has closed
    let _ = Command::new("/bin/sh").arg("-c").arg("sleep 1; open -n \"$0\"").arg(&bundle).spawn();
    handle.exit(0);
    Ok(())
}

#[cfg(target_os = "windows")]
fn put_in_place(handle: &AppHandle, _dir: &Path, file: &Path) -> Result<(), String> {
    use std::process::Command;
    let started = if file.to_string_lossy().ends_with(".msi") {
        Command::new("msiexec").arg("/i").arg(file).arg("/passive").spawn()
    } else {
        // passive: only a progress bar; then Silo opens again
        Command::new(file).args(["/P", "/R"]).spawn()
    };
    started.map_err(|e| format!("The installer wouldn't start: {e}"))?;
    handle.exit(0);
    Ok(())
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
fn put_in_place(handle: &AppHandle, dir: &Path, file: &Path) -> Result<(), String> {
    use std::os::unix::fs::PermissionsExt;
    use std::process::Command;
    if let Some(image) = std::env::var_os("APPIMAGE").map(PathBuf::from).filter(|_| file.to_string_lossy().ends_with(".AppImage")) {
        let next = image.with_extension("update");
        fs::copy(file, &next).map_err(|e| format!("Silo isn't allowed to change its own file: {e}"))?;
        fs::set_permissions(&next, fs::Permissions::from_mode(0o755)).map_err(|e| e.to_string())?;
        fs::rename(&next, &image).map_err(|e| e.to_string())?;
        let _ = fs::remove_dir_all(dir);
        let _ = Command::new(&image).spawn();
        handle.exit(0);
        return Ok(());
    }
    // a package: the system's installer takes it from here
    Command::new("xdg-open").arg(file).spawn().map_err(|e| format!("The installer wouldn't open: {e}"))?;
    Ok(())
}
