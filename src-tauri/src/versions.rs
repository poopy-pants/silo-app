//! Earlier versions of the canvas: copies of its file, kept beside it in studio/versions, each named by when it was last saved.
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

const MINUTE: u64 = 60_000;
const HOUR: u64 = 60 * MINUTE;
const DAY: u64 = 24 * HOUR;
/// How many there can be: what's asked for, within these. 20 when nothing is.
const LEAST: usize = 5;
const MOST: usize = 50;
pub fn limit(asked: Option<u32>) -> usize {
    asked.map_or(20, |n| n as usize).clamp(LEAST, MOST)
}

pub fn millis(t: SystemTime) -> u64 {
    t.duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}
pub fn dir(file: &Path) -> PathBuf {
    file.with_file_name("versions")
}
/// When each was saved and how big it is, the newest first.
pub fn list(file: &Path) -> Vec<(u64, u64)> {
    let mut all: Vec<_> = fs::read_dir(dir(file)).into_iter().flatten().flatten().filter_map(|e| Some((e.file_name().to_str()?.strip_suffix(".json")?.parse().ok()?, e.metadata().ok()?.len()))).collect();
    all.sort_by(|a, b| b.cmp(a));
    all
}
pub fn at(file: &Path, when: u64) -> PathBuf {
    dir(file).join(format!("{when}.json"))
}

/// Called before the file is written over: keeps it as it is when that's worth it, which is once an hour while you work,
/// and how you left it when you come back after a while. `anyway`: whatever the time.
pub fn keep(file: &Path, now: u64, anyway: bool, most: usize) -> std::io::Result<()> {
    let Ok(meta) = fs::metadata(file) else { return Ok(()) };
    let (saved, newest) = (millis(meta.modified()?), list(file).first().copied());
    let due = newest.is_none_or(|(last, _)| saved >= last + HOUR) || now >= saved + 10 * MINUTE;
    if meta.len() == 0 || !(due || anyway) || newest.is_some_and(|(last, _)| last == saved) {
        return Ok(());
    }
    let bytes = fs::read(file)?;
    // the same as the last one: nothing to keep
    if newest.is_some_and(|(last, size)| size == bytes.len() as u64 && fs::read(at(file, last)).is_ok_and(|b| b == bytes)) {
        return Ok(());
    }
    fs::create_dir_all(dir(file))?;
    let draft = dir(file).join("new");
    fs::write(&draft, bytes)?;
    fs::rename(&draft, at(file, saved))?;
    thin(file, now, most);
    Ok(())
}

/// All of the last day, then the last one of each day for a month, and never more than `most`. The newest few stay however old they are.
pub fn thin(file: &Path, now: u64, most: usize) {
    let mut day = u64::MAX;
    for (n, (when, _)) in list(file).into_iter().enumerate() {
        let first_of_day = std::mem::replace(&mut day, when / DAY) != when / DAY;
        let stays = n < 5 || now < when + DAY || (first_of_day && now < when + 30 * DAY);
        if !stays {
            let _ = fs::remove_file(at(file, when));
        }
    }
    // still too many: one goes from where they lie closest together for how long ago it was, so that a busy day
    // doesn't push out last week. The newest three and the oldest aren't among those.
    let mut left: Vec<u64> = list(file).into_iter().map(|x| x.0).collect();
    while left.len() > most.max(LEAST) {
        let crowded = |i: &usize| (left[i - 1] - left[i + 1]) as f64 / (now.saturating_sub(left[*i]) + HOUR) as f64;
        let Some(n) = (3..left.len() - 1).min_by(|a, b| crowded(a).total_cmp(&crowded(b))) else { break };
        let _ = fs::remove_file(at(file, left.remove(n)));
    }
}

/// What's in the file. Only when there's never been one is it empty; anything else that's wrong is said, so that nobody
/// takes it for an empty canvas and saves over it.
pub fn read(file: &Path) -> Result<String, String> {
    match fs::read(file) {
        Ok(b) if b.iter().all(|c| *c == 0 || c.is_ascii_whitespace()) => Err("damaged".into()),
        Ok(b) => String::from_utf8(b).map_err(|_| "damaged".into()),
        // iCloud leaves a stand-in under this name while the real one is still online
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            let waiting = file.file_name().is_some_and(|n| file.with_file_name(format!(".{}.icloud", n.to_string_lossy())).exists());
            if waiting {
                Err("cloud".into())
            } else if list(file).is_empty() {
                Ok(String::new())
            } else {
                Err("gone".into())
            }
        }
        Err(e) => Err(format!("other: {e}")),
    }
}

/// Puts the file to one side under another name, still there for someone to look at.
pub fn set_aside(file: &Path, now: u64) -> std::io::Result<()> {
    if file.exists() {
        fs::rename(file, file.with_file_name(format!("spaces.unreadable-{now}.json")))?;
    }
    Ok(())
}
