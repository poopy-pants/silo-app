//! Pictures from the web: fetched when one is dragged out of a browser, or its address is pasted.
use crate::media;
use std::collections::{HashSet, VecDeque};
use std::time::{Duration, Instant};
use tauri::Url;

const LIMIT: u64 = 60 * 1024 * 1024;
const AGENT: &str = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)";
/// Only kinds this app can read; some sites pick a newer one when they're not told.
const ACCEPT: &str = "image/png,image/jpeg,image/webp,image/gif,image/svg+xml,text/html;q=0.8,*/*;q=0.5";

pub struct Found {
    pub bytes: Vec<u8>,
    pub url: String,
}

/// The video a YouTube address is of.
pub fn youtube(s: &str) -> Option<String> {
    let u = address(s)?;
    let host = u.host_str()?.trim_start_matches("www.").trim_start_matches("m.").trim_start_matches("music.");
    let id = match host {
        "youtu.be" => u.path_segments()?.next()?.to_string(),
        "youtube.com" | "youtube-nocookie.com" => match u.path_segments()?.collect::<Vec<_>>()[..] {
            ["watch"] => u.query_pairs().find(|(k, _)| k == "v")?.1.to_string(),
            ["shorts" | "embed" | "live" | "v", id, ..] => id.to_string(),
            _ => return None,
        },
        "i.ytimg.com" | "img.youtube.com" => match u.path_segments()?.collect::<Vec<_>>()[..] {
            ["vi" | "vi_webp", id, ..] => id.to_string(),
            _ => return None,
        },
        _ => return None,
    };
    is_video_id(&id).then_some(id)
}
pub fn is_video_id(id: &str) -> bool {
    id.len() == 11 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

/// A YouTube video's picture, wide like the video, and its title.
pub fn youtube_poster(id: &str) -> Result<(Vec<u8>, String), String> {
    let mut problem = String::new();
    let mut bytes = None;
    for size in ["maxresdefault", "sddefault", "hqdefault"] {
        match get(&Url::parse(&format!("https://i.ytimg.com/vi/{id}/{size}.jpg")).unwrap(), Duration::from_secs(20)) {
            Ok(b) if media::sniff(&b).is_some() => {
                bytes = Some(b);
                break;
            }
            Ok(_) => {}
            Err(e) => problem = e,
        }
    }
    let bytes = bytes.ok_or(if problem.is_empty() { "That video couldn't be found.".to_string() } else { problem })?;
    // the smaller ones are 4:3, with black above and below
    let img = image::load_from_memory(&bytes).map_err(|_| "That video's picture couldn't be read.")?;
    let wide = if img.width() * 3 == img.height() * 4 {
        let h = img.width() * 9 / 16;
        let mut out = std::io::Cursor::new(vec![]);
        img.crop_imm(0, (img.height() - h) / 2, img.width(), h).to_rgb8().write_to(&mut out, image::ImageFormat::Jpeg).map_err(|e| e.to_string())?;
        out.into_inner()
    } else {
        bytes
    };
    let about = Url::parse_with_params("https://www.youtube.com/oembed", &[("url", format!("https://www.youtube.com/watch?v={id}")), ("format", "json".into())]).unwrap();
    let title = get(&about, Duration::from_secs(10)).ok().and_then(|b| serde_json::from_slice::<serde_json::Value>(&b).ok()).and_then(|v| v["title"].as_str().map(String::from));
    let title: String = title.unwrap_or_else(|| "YouTube video".into()).chars().map(|c| if "/\\:*?\"<>|".contains(c) || c.is_control() { ' ' } else { c }).take(90).collect();
    Ok((wide, title.trim().to_string()))
}

/// The page a YouTube video plays in, inside Silo: served from this computer, as YouTube only plays for a web address.
pub fn player_page(path: &str) -> Option<String> {
    let rest = path.strip_prefix("/youtube/")?;
    if let Some(id) = rest.strip_suffix("/plain") {
        return is_video_id(id).then(|| plain_page(id));
    }
    let id = rest;
    is_video_id(id).then(|| format!(r#"<!doctype html><meta charset="utf-8"><meta name="referrer" content="strict-origin-when-cross-origin"><title>Video</title>
<style>html,body{{margin:0;height:100%;background:#000;overflow:hidden}}iframe{{border:0;width:100%;height:100%;display:block}}</style>
<iframe src="https://www.youtube-nocookie.com/embed/{id}?autoplay=1&rel=0&playsinline=1" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>"#))
}

/// The same without any of YouTube's own buttons, for a video on the canvas: Silo has its own, and what they say is passed on to YouTube and back.
fn plain_page(id: &str) -> String {
    format!(r#"<!doctype html><meta charset="utf-8"><meta name="referrer" content="strict-origin-when-cross-origin"><title>Video</title>
<style>html,body{{margin:0;height:100%;background:#000;overflow:hidden}}iframe{{border:0;width:100%;height:100%;display:block}}</style>
<body><script>
const at = 'https://www.youtube-nocookie.com', f = document.createElement('iframe');
f.allow = 'autoplay; encrypted-media; picture-in-picture';
f.referrerPolicy = 'strict-origin-when-cross-origin';
f.src = at + '/embed/{id}?autoplay=1&controls=0&disablekb=1&fs=0&iv_load_policy=3&rel=0&playsinline=1&enablejsapi=1&widgetid=1&origin=' + encodeURIComponent(location.origin);
addEventListener('message', (e) => {{
  if (e.source === f.contentWindow && e.origin === at) parent.postMessage(e.data, '*');
  else if (e.source === parent && typeof e.data === 'string') f.contentWindow.postMessage(e.data, at);
}});
document.body.append(f);
</script>"#)
}

pub fn address(s: &str) -> Option<Url> {
    Url::parse(s.trim()).ok().filter(|u| ["http", "https"].contains(&u.scheme()) && u.has_host())
}

fn get(url: &Url, time: Duration) -> Result<Vec<u8>, String> {
    let call = ureq::get(url.as_str())
        .header("User-Agent", AGENT)
        .header("Accept", ACCEPT)
        // many sites only hand a picture to their own pages
        .header("Referer", &format!("{}/", url.origin().ascii_serialization()))
        .config()
        .timeout_global(Some(time))
        .build()
        .call();
    let mut resp = call.map_err(|e| match e {
        ureq::Error::StatusCode(404 | 410) => "There's nothing at that address any more.".to_string(),
        ureq::Error::StatusCode(401 | 403 | 429) => "That website won't let Silo fetch the image. Try Copy Image there, then paste it here.".to_string(),
        ureq::Error::Timeout(_) => "That website took too long to answer.".to_string(),
        _ => "That address couldn't be reached.".to_string(),
    })?;
    resp.body_mut().with_config().limit(LIMIT).read_to_vec().map_err(|_| "That image couldn't be fetched.".to_string())
}

/// The first of these that turns out to be a picture. An address of a web page gives the page's main picture.
pub fn fetch(urls: &[String]) -> Result<Found, String> {
    let until = Instant::now() + Duration::from_secs(45);
    let mut todo: VecDeque<(Url, bool)> = urls.iter().filter_map(|u| address(u)).flat_map(|u| better(&u)).map(|u| (u, true)).collect();
    let mut seen = HashSet::new();
    let mut problem = None;
    while let Some((url, may_be_page)) = todo.pop_front() {
        let left = until.saturating_duration_since(Instant::now());
        if left.is_zero() || seen.len() >= 16 {
            break;
        }
        if !seen.insert(url.to_string()) {
            continue;
        }
        match get(&url, left.min(Duration::from_secs(20))) {
            Ok(bytes) if media::sniff(&bytes).is_some() || media::convertible(&bytes) => return Ok(Found { bytes, url: url.into() }),
            Ok(bytes) if may_be_page && media::is_page(&bytes) => {
                for u in pictures_in(&String::from_utf8_lossy(&bytes), &url).iter().flat_map(better).collect::<Vec<_>>().into_iter().rev() {
                    todo.push_front((u, false));
                }
                problem.get_or_insert("There's no image at that address.".to_string());
            }
            Ok(_) => {
                problem.get_or_insert("There's no image at that address.".to_string());
            }
            Err(e) => {
                problem.get_or_insert(e);
            }
        }
    }
    Err(problem.unwrap_or_else(|| "That isn't the address of an image.".into()))
}

/// What a link's card shows of the page: its title, and the picture it says stands for it (none, when it has none).
pub struct Preview {
    pub title: String,
    pub picture: Option<image::DynamicImage>,
}
pub fn preview(url: &str) -> Result<Preview, String> {
    let page = address(url).ok_or("That isn't a web address.")?;
    if let Some(id) = youtube(url) {
        let (bytes, title) = youtube_poster(&id)?;
        return Ok(Preview { title, picture: image::load_from_memory(&bytes).ok() });
    }
    let until = Instant::now() + Duration::from_secs(30);
    let read = |b: &[u8]| image::load_from_memory(b).ok().or_else(|| image::load_from_memory(&media::convert(b)?).ok());
    let bytes = get(&page, Duration::from_secs(15))?;
    if !media::is_page(&bytes) {
        return Ok(Preview { title: String::new(), picture: read(&bytes) }); // the address of a picture itself
    }
    let html = String::from_utf8_lossy(&bytes);
    let picture = pictures_in(&html, &page).iter().find_map(|u| {
        let left = until.saturating_duration_since(Instant::now()).min(Duration::from_secs(12));
        if left.is_zero() { None } else { read(&get(u, left).ok()?) }
    });
    Ok(Preview { title: title_of(&html), picture })
}

/// What a page calls itself.
pub fn title_of(html: &str) -> String {
    let mut plain = String::new();
    for (i, _) in html.match_indices('<').take(5000) {
        let rest = &html[i..];
        let tag = &rest[..rest.find('>').unwrap_or(rest.len())];
        let low = tag.to_ascii_lowercase();
        if low.starts_with("<meta") {
            let what = attr(tag, "property").or_else(|| attr(tag, "name")).unwrap_or_default().to_ascii_lowercase();
            if what == "og:title" || what == "twitter:title" {
                let t = tidy(&attr(tag, "content").unwrap_or_default());
                if !t.is_empty() {
                    return t;
                }
            }
        } else if plain.is_empty() && (low == "<title" || low.starts_with("<title ")) {
            let after = &rest[(tag.len() + 1).min(rest.len())..];
            plain = tidy(&after[..after.find('<').unwrap_or(after.len())]);
        }
    }
    plain
}
/// Words out of a page's code: its &amp; and the like written out, on one line, not too long.
fn tidy(s: &str) -> String {
    let mut out = String::new();
    let mut rest = s;
    while let Some(i) = rest.find('&') {
        out.push_str(&rest[..i]);
        rest = &rest[i..];
        let end = rest.char_indices().take(10).find(|(_, c)| *c == ';').map(|(e, _)| e);
        let c = end.and_then(|e| match &rest[1..e] {
            "amp" => Some('&'), "quot" => Some('"'), "apos" => Some('\''), "lt" => Some('<'), "gt" => Some('>'), "nbsp" => Some(' '),
            "ndash" => Some('–'), "mdash" => Some('—'), "lsquo" => Some('‘'), "rsquo" => Some('’'), "ldquo" => Some('“'), "rdquo" => Some('”'), "hellip" => Some('…'), "middot" => Some('·'),
            n => {
                let n = n.strip_prefix('#')?;
                match n.strip_prefix(['x', 'X']) { Some(h) => u32::from_str_radix(h, 16).ok(), None => n.parse().ok() }.and_then(char::from_u32)
            }
        });
        match (c, end) {
            (Some(c), Some(e)) => { out.push(c); rest = &rest[e + 1..]; }
            _ => { out.push('&'); rest = &rest[1..]; }
        }
    }
    out.push_str(rest);
    out.split_whitespace().collect::<Vec<_>>().join(" ").chars().filter(|c| !c.is_control()).take(200).collect()
}

/// Where a bigger copy of the same picture usually is, best first, and then the address itself.
pub fn better(url: &Url) -> Vec<Url> {
    let host = url.host_str().unwrap_or("");
    let query = |name: &str| url.query_pairs().find(|(k, _)| k == name).map(|(_, v)| v.to_string());
    let mut out = vec![];
    if host.contains("google.") && url.path() == "/imgres" {
        out.extend(query("imgurl").and_then(|u| address(&u)));
    } else if host == "i.pinimg.com" {
        let mut parts = url.path().trim_start_matches('/').splitn(2, '/');
        if let (Some(size), Some(rest)) = (parts.next(), parts.next()) {
            if size.ends_with('x') || size.contains("x_") {
                for s in ["originals", "736x"] {
                    let mut u = url.clone();
                    u.set_path(&format!("/{s}/{rest}"));
                    out.push(u);
                }
            }
        }
    } else if host == "pbs.twimg.com" && query("name").is_some() {
        let pairs: Vec<(String, String)> = url.query_pairs().map(|(k, v)| (k.to_string(), if k == "name" { "orig".into() } else { v.to_string() })).collect();
        let mut u = url.clone();
        u.query_pairs_mut().clear().extend_pairs(pairs);
        out.push(u);
    } else if url.path().ends_with("/_next/image") {
        out.extend(query("url").and_then(|u| url.join(&u).ok()).filter(|u| address(u.as_str()).is_some()));
    }
    out.push(url.clone());
    out
}

fn attr(tag: &str, name: &str) -> Option<String> {
    let low = tag.to_ascii_lowercase();
    let mut from = 0;
    while let Some(i) = low[from..].find(name).map(|i| i + from) {
        from = i + name.len();
        let rest = low[from..].trim_start();
        if !low[..i].ends_with(|c: char| c.is_ascii_whitespace()) || !rest.starts_with('=') {
            continue;
        }
        let value = tag[tag.len() - rest.len() + 1..].trim_start();
        let value = match value.chars().next()? {
            q @ ('"' | '\'') => value[1..].split(q).next()?,
            _ => value.split(|c: char| c.is_ascii_whitespace() || c == '>').next()?,
        };
        return Some(value.replace("&amp;", "&").replace("&#38;", "&").replace("&quot;", "\""));
    }
    None
}

/// The pictures a web page says stand for it.
pub fn pictures_in(html: &str, page: &Url) -> Vec<Url> {
    let mut out: Vec<Url> = vec![];
    for (i, _) in html.match_indices('<').take(5000) {
        let tag = &html[i..];
        let tag = &tag[..tag.find('>').unwrap_or(tag.len())];
        let low = tag.to_ascii_lowercase();
        let found = if low.starts_with("<meta") {
            let what = attr(tag, "property").or_else(|| attr(tag, "name")).unwrap_or_default().to_ascii_lowercase();
            ["og:image", "og:image:url", "og:image:secure_url", "twitter:image", "twitter:image:src"].contains(&what.as_str()).then(|| attr(tag, "content")).flatten()
        } else if low.starts_with("<link") && attr(tag, "rel").is_some_and(|r| r.eq_ignore_ascii_case("image_src")) {
            attr(tag, "href")
        } else {
            None
        };
        if let Some(u) = found.and_then(|u| page.join(u.trim()).ok()).filter(|u| address(u.as_str()).is_some()) {
            if !out.contains(&u) {
                out.push(u);
            }
        }
        if out.len() >= 4 {
            break;
        }
    }
    out
}

/// A file name for what's at an address.
pub fn name_of(url: &str) -> String {
    let Some(u) = address(url) else { return "image".into() };
    let last = u.path_segments().and_then(|mut s| s.next_back().map(String::from)).unwrap_or_default();
    let last = percent_encoding::percent_decode_str(&last).decode_utf8_lossy().to_string();
    let name: String = if last.trim().is_empty() { u.host_str().unwrap_or("image").replace('.', " ") } else { last };
    name.chars().take(100).collect()
}

/// What a browser put on the drag, read straight from the system: web views hold some of it back.
#[derive(serde::Serialize, Default, Debug, PartialEq)]
pub struct Dragged {
    pub html: String,
    pub url: String,
    pub text: String,
    /// the page it came from, when the browser tells
    pub page: String,
}

#[cfg(target_os = "macos")]
pub mod board {
    use super::{address, Dragged};
    use objc2_app_kit::{NSPasteboard, NSPasteboardNameDrag};
    use objc2_foundation::NSString;

    pub fn read(board: &NSPasteboard) -> Dragged {
        let get = |kind: &str| board.stringForType(&NSString::from_str(kind)).map(|s| s.to_string()).unwrap_or_default();
        let page = get("org.chromium.source-url");
        Dragged { html: get("public.html"), url: get("public.url"), text: get("public.utf8-plain-text"), page: address(&page).map(String::from).unwrap_or_default() }
    }
    pub fn dragged() -> Dragged {
        read(&NSPasteboard::pasteboardWithName(unsafe { NSPasteboardNameDrag }))
    }
}
#[cfg(not(target_os = "macos"))]
pub mod board {
    pub fn dragged() -> super::Dragged {
        super::Dragged::default()
    }
}
