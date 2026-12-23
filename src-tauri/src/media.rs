//! Files on disk: finding images, copying them into assets/, making thumbnails and colour palettes.
use crate::db::Item;
use image::{DynamicImage, ImageDecoder, ImageEncoder, ImageReader};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

pub const THUMB_MAX: u32 = 512;
pub const EXTS: &[&str] = &["png", "jpg", "jpeg", "webp", "gif", "svg", "bmp", "pdf", "mp4", "m4v", "mov", "webm"];
/// Kinds that show a picture of a page or a moment, which the interface makes: it's the one that can open them.
pub fn needs_poster(ext: &str) -> bool {
    ["pdf", "mp4", "m4v", "mov", "webm"].contains(&ext)
}

pub fn now_ms() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0)
}

pub fn new_id() -> String {
    static N: AtomicUsize = AtomicUsize::new(0);
    let t = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
    format!("{:x}{:x}", t, N.fetch_add(1, Ordering::Relaxed))
}

pub fn ext_of(p: &Path) -> String {
    p.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default()
}

pub fn is_image(p: &Path) -> bool {
    EXTS.contains(&ext_of(p).as_str())
}

/// Every image below the given files and folders, hidden files left out.
pub fn find_images(paths: &[PathBuf]) -> Vec<PathBuf> {
    fn walk(p: &Path, depth: usize, out: &mut Vec<PathBuf>) {
        if p.is_dir() {
            if depth > 12 {
                return;
            }
            let Ok(rd) = fs::read_dir(p) else { return };
            let mut kids: Vec<_> = rd.flatten().map(|e| e.path()).collect();
            kids.sort();
            for k in kids {
                if !k.file_name().map(|n| n.to_string_lossy().starts_with('.')).unwrap_or(true) {
                    walk(&k, depth + 1, out);
                }
            }
        } else if is_image(p) {
            out.push(p.to_path_buf());
        }
    }
    let mut out = vec![];
    for p in paths {
        walk(p, 0, &mut out);
    }
    out
}

/// A free file name in `dir`, based on the wanted one.
pub fn free_name(dir: &Path, wanted: &str) -> PathBuf {
    let clean: String = wanted.chars().map(|c| if "/\\:*?\"<>|".contains(c) || c.is_control() { '-' } else { c }).collect();
    let clean = clean.trim().trim_start_matches('.');
    let clean = if clean.is_empty() { "image.png" } else { clean };
    let p = Path::new(clean);
    let stem = p.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_else(|| "image".into());
    let ext = ext_of(p);
    let mut n = 1;
    loop {
        let name = if n == 1 { format!("{stem}.{ext}") } else { format!("{stem}-{n}.{ext}") };
        let full = dir.join(name);
        if !full.exists() {
            return full;
        }
        n += 1;
    }
}

/// A web page rather than a picture.
pub fn is_page(bytes: &[u8]) -> bool {
    let head = String::from_utf8_lossy(&bytes[..bytes.len().min(1024)]).to_lowercase();
    head.contains("<html") || head.contains("<!doctype html") || head.contains("<head")
}

/// A picture made no wider or taller than `most`, as a small file: JPEG, or PNG when you can see through it.
pub fn small(img: image::DynamicImage, most: u32) -> Option<(u32, u32, Vec<u8>, &'static str)> {
    let img = if img.width().max(img.height()) > most { img.resize(most, most, image::imageops::FilterType::CatmullRom) } else { img };
    let clear = img.color().has_alpha() && img.to_rgba8().pixels().any(|p| p[3] < 250);
    let mut out = std::io::Cursor::new(vec![]);
    if clear {
        img.to_rgba8().write_to(&mut out, image::ImageFormat::Png).ok()?;
    } else {
        image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, 84).encode_image(&img.to_rgb8()).ok()?;
    }
    Some((img.width(), img.height(), out.into_inner(), if clear { "png" } else { "jpg" }))
}
/// A short name for these bytes: the same ones always get the same.
pub fn print_of(bytes: &[u8]) -> String {
    use std::hash::{DefaultHasher, Hash, Hasher};
    let mut h = DefaultHasher::new();
    bytes.hash(&mut h);
    format!("{:016x}", h.finish())
}

/// Newer kinds of picture that this computer can turn into one the app reads.
pub fn convertible(b: &[u8]) -> bool {
    cfg!(target_os = "macos")
        && ((b.len() > 12 && &b[4..8] == b"ftyp" && [b"avif", b"avis", b"heic", b"heix", b"mif1"].iter().any(|k| &b[8..12] == *k)) || b.starts_with(b"II*\0") || b.starts_with(b"MM\0*"))
}
pub fn convert(b: &[u8]) -> Option<Vec<u8>> {
    if !convertible(b) {
        return None;
    }
    let from = std::env::temp_dir().join(format!("silo-{}", new_id()));
    let to = from.with_extension("png");
    fs::write(&from, b).ok()?;
    let _ = std::process::Command::new("/usr/bin/sips").args(["-s", "format", "png"]).arg(&from).arg("--out").arg(&to).output();
    let png = fs::read(&to).ok();
    let _ = fs::remove_file(&from);
    let _ = fs::remove_file(&to);
    png.filter(|p| sniff(p) == Some("png"))
}

/// The right extension for some image bytes, or None when they aren't an image.
pub fn sniff(bytes: &[u8]) -> Option<&'static str> {
    use image::ImageFormat as F;
    match image::guess_format(bytes) {
        Ok(F::Png) => Some("png"),
        Ok(F::Jpeg) => Some("jpg"),
        Ok(F::WebP) => Some("webp"),
        Ok(F::Gif) => Some("gif"),
        Ok(F::Bmp) => Some("bmp"),
        _ => {
            let first = &bytes[..bytes.len().min(1024)];
            if first.windows(5).any(|w| w == b"%PDF-") && !is_page(bytes) {
                return Some("pdf");
            }
            if bytes.len() > 12 {
                let brand = &bytes[8..12];
                match &bytes[4..8] {
                    // pictures and sound come in the same wrapping
                    b"ftyp" if [b"avif", b"avis", b"heic", b"heix", b"hevc", b"mif1", b"msf1", b"M4A ", b"M4B "].iter().any(|k| brand == *k) => return None,
                    b"ftyp" => return Some(if brand == b"qt  " { "mov" } else { "mp4" }),
                    b"moov" | b"mdat" | b"wide" => return Some("mov"),
                    _ => {}
                }
            }
            if bytes.starts_with(&[0x1a, 0x45, 0xdf, 0xa3]) {
                return first.windows(4).any(|w| w == b"webm").then_some("webm");
            }
            let head = String::from_utf8_lossy(first).to_lowercase();
            (head.contains("<svg") && !is_page(bytes)).then_some("svg")
        }
    }
}

pub fn mime(ext: &str) -> &'static str {
    match ext {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "svg" => "image/svg+xml",
        "bmp" => "image/bmp",
        "pdf" => "application/pdf",
        "mp4" | "m4v" => "video/mp4",
        "mov" => "video/quicktime",
        "webm" => "video/webm",
        _ => "application/octet-stream",
    }
}

fn svg_info(text: &str) -> (u32, u32, Vec<String>) {
    let tag = text.find("<svg").map(|i| &text[i..]).unwrap_or(text);
    let tag = &tag[..tag.find('>').unwrap_or(tag.len())];
    let attr = |name: &str| -> Option<String> {
        let i = tag.find(&format!(" {name}="))? + name.len() + 2;
        let q = tag[i..].chars().next()?;
        let rest = &tag[i + 1..];
        Some(rest[..rest.find(q)?].to_string())
    };
    let num = |s: String| s.trim_end_matches("px").parse::<f64>().ok().filter(|v| *v > 0.0);
    let vb = attr("viewBox").map(|v| v.split([' ', ',']).filter_map(|n| n.parse::<f64>().ok()).collect::<Vec<_>>()).filter(|v| v.len() == 4);
    let (vw, vh) = vb.map(|v| (v[2], v[3])).unwrap_or((512.0, 512.0));
    let w = attr("width").and_then(num).unwrap_or(vw);
    let h = attr("height").and_then(num).unwrap_or(w * vh / vw.max(1.0));
    let mut colors: Vec<String> = vec![];
    for part in text.split('#').skip(1) {
        let hex: String = part.chars().take_while(|c| c.is_ascii_hexdigit()).collect();
        let full = match hex.len() {
            6 => hex,
            3 => hex.chars().flat_map(|c| [c, c]).collect(),
            _ => continue,
        };
        let c = format!("#{}", full.to_lowercase());
        if !colors.contains(&c) && colors.len() < 5 {
            colors.push(c);
        }
    }
    (w.round().max(1.0) as u32, h.round().max(1.0) as u32, colors)
}

/// The five main colours: k-means over a small copy of the picture.
pub fn palette(img: &DynamicImage) -> Vec<String> {
    let small = img.thumbnail(48, 48).to_rgba8();
    let px: Vec<[f32; 3]> = small.pixels().filter(|p| p[3] > 40).map(|p| [p[0] as f32, p[1] as f32, p[2] as f32]).collect();
    if px.is_empty() {
        return vec![];
    }
    let dist = |a: &[f32; 3], b: &[f32; 3]| (0..3).map(|i| (a[i] - b[i]).powi(2)).sum::<f32>();
    // start from the colour furthest from the ones already picked
    let mut cs: Vec<[f32; 3]> = vec![px[px.len() / 2]];
    while cs.len() < 5 {
        let far = px.iter().max_by(|a, b| {
            let d = |p: &[f32; 3]| cs.iter().map(|c| dist(p, c)).fold(f32::MAX, f32::min);
            d(a).total_cmp(&d(b))
        });
        cs.push(*far.unwrap());
    }
    let mut count = [0usize; 5];
    for _ in 0..10 {
        let mut sum = [[0f32; 3]; 5];
        count = [0; 5];
        for p in &px {
            let k = (0..5).min_by(|&a, &b| dist(p, &cs[a]).total_cmp(&dist(p, &cs[b]))).unwrap();
            count[k] += 1;
            for i in 0..3 {
                sum[k][i] += p[i];
            }
        }
        for k in 0..5 {
            if count[k] > 0 {
                cs[k] = sum[k].map(|v| v / count[k] as f32);
            }
        }
    }
    let mut order: Vec<usize> = (0..5).filter(|&k| count[k] > 0).collect();
    order.sort_by_key(|&k| std::cmp::Reverse(count[k]));
    let mut out: Vec<String> = vec![];
    for k in order {
        let c = cs[k];
        let hex = format!("#{:02x}{:02x}{:02x}", c[0] as u8, c[1] as u8, c[2] as u8);
        if !out.contains(&hex) {
            out.push(hex);
        }
    }
    out
}

/// A picture the right way up, and its colour profile.
fn read(path: &Path) -> Option<(DynamicImage, Option<Vec<u8>>)> {
    let mut dec = ImageReader::open(path).ok()?.with_guessed_format().ok()?.into_decoder().ok()?;
    let turn = dec.orientation().ok();
    let profile = dec.icc_profile().ok().flatten();
    let mut img = DynamicImage::from_decoder(dec).ok()?;
    if let Some(t) = turn {
        img.apply_orientation(t);
    }
    Some((img, profile))
}

/// Writes a thumbnail; returns where it is and the picture's main colours.
fn write_thumb(img: &DynamicImage, thumbs: &Path, stem: &str) -> Option<(String, Vec<String>)> {
    let t = if img.width().max(img.height()) > THUMB_MAX { img.thumbnail(THUMB_MAX, THUMB_MAX) } else { img.clone() };
    let alpha = t.color().has_alpha() && t.to_rgba8().pixels().any(|p| p[3] < 255);
    let file = thumbs.join(format!("{stem}.{}", if alpha { "webp" } else { "jpg" }));
    if alpha {
        DynamicImage::ImageRgba8(t.to_rgba8()).save(&file).ok()?;
    } else {
        let out = fs::File::create(&file).ok()?;
        let enc = image::codecs::jpeg::JpegEncoder::new_with_quality(std::io::BufWriter::new(out), 85);
        t.to_rgb8().write_with_encoder(enc).ok()?;
    }
    Some((file.to_string_lossy().to_string(), palette(&t)))
}

/// The same picture with only part of it kept ("x,y,w,h", as shares of the original), or all of it again ("").
/// The original file is only read.
pub fn crop(item: &Item, crop: &str, crops: &Path, thumbs: &Path) -> Option<Item> {
    let (mut img, profile) = read(Path::new(&item.path))?;
    let mut out = Item { crop: String::new(), cropped: String::new(), size: fs::metadata(&item.path).ok()?.len(), ..item.clone() };
    let stem = format!("{}-{}", item.id, new_id());
    let parts: Vec<f64> = crop.split(',').filter_map(|n| n.parse().ok()).collect();
    if let [x, y, w, h] = parts[..] {
        let at = |v: f64, of: u32| (v.clamp(0.0, 1.0) * of as f64).round() as u32;
        let (iw, ih) = (img.width(), img.height());
        let (l, t) = (at(x, iw).min(iw - 1), at(y, ih).min(ih - 1));
        let (r, b) = (at(x + w, iw).clamp(l + 1, iw), at(y + h, ih).clamp(t + 1, ih));
        img = img.crop_imm(l, t, r - l, b - t);
        let jpg = matches!(item.ext.as_str(), "jpg" | "jpeg");
        let file = crops.join(format!("{stem}.{}", if jpg { "jpg" } else { "png" }));
        let to = std::io::BufWriter::new(fs::File::create(&file).ok()?);
        // colours stay as they were
        let profile = profile.filter(|p| p.get(16..20) == Some(&b"RGB "[..]) && img.color().has_color());
        if jpg {
            let mut enc = image::codecs::jpeg::JpegEncoder::new_with_quality(to, 95);
            profile.map(|p| enc.set_icc_profile(p));
            img.to_rgb8().write_with_encoder(enc).ok()?;
        } else {
            let mut enc = image::codecs::png::PngEncoder::new(to);
            profile.map(|p| enc.set_icc_profile(p));
            img.write_with_encoder(enc).ok()?;
        }
        out.size = fs::metadata(&file).ok()?.len();
        out.crop = crop.into();
        out.cropped = file.to_string_lossy().to_string();
    }
    (out.w, out.h) = (img.width(), img.height());
    (out.thumb, out.colors) = write_thumb(&img, thumbs, &stem)?;
    Some(out)
}

/// What's in a picture, in words, the surest first. The Mac works it out by itself: nothing leaves the computer.
#[cfg(target_os = "macos")]
pub fn recognise(file: &Path) -> Option<Vec<String>> {
    use objc2::{rc::autoreleasepool, AnyThread};
    use objc2_foundation::{NSArray, NSDictionary, NSString, NSURL};
    use objc2_vision::{VNClassifyImageRequest, VNImageRequestHandler, VNRequest};
    const MOST: usize = 6;
    // true of nearly anything
    const DULL: &[&str] = &["structure", "material", "other", "conveyance", "consumer electronics", "machine", "container", "liquid", "adult", "raw metal", "raw glass", "printed page"];
    autoreleasepool(|_| {
        let url = NSURL::fileURLWithPath(&NSString::from_str(&file.to_string_lossy()));
        let mut found: Vec<(f32, String)> = unsafe {
            let handler = VNImageRequestHandler::initWithURL_options(VNImageRequestHandler::alloc(), &url, &NSDictionary::new());
            let ask = VNClassifyImageRequest::new();
            let one: &VNRequest = &ask;
            handler.performRequests_error(&NSArray::from_slice(&[one])).ok()?;
            let all = ask.results()?;
            all.iter().filter(|o| o.confidence() >= 0.3 || o.hasMinimumRecall_forPrecision(0.01, 0.9)).map(|o| (o.confidence(), o.identifier().to_string().replace('_', " "))).collect()
        };
        found.retain(|(sure, word)| *sure >= 0.15 && !DULL.contains(&word.as_str()));
        found.sort_by(|a, b| b.0.total_cmp(&a.0));
        Some(found.into_iter().map(|(_, word)| word).take(MOST).collect())
    })
}
#[cfg(not(target_os = "macos"))]
pub fn recognise(_: &Path) -> Option<Vec<String>> {
    None
}

/// The words written in a picture, a line at a time. The computer reads them by itself: nothing leaves it.
/// None where there's nothing built in that can.
#[cfg(target_os = "macos")]
pub fn read_words(file: &Path) -> Option<String> {
    use objc2::{rc::autoreleasepool, AnyThread};
    use objc2_foundation::{NSArray, NSDictionary, NSString, NSURL};
    use objc2_vision::{VNImageRequestHandler, VNRecognizeTextRequest, VNRequest, VNRequestTextRecognitionLevel};
    autoreleasepool(|_| {
        let url = NSURL::fileURLWithPath(&NSString::from_str(&file.to_string_lossy()));
        unsafe {
            let handler = VNImageRequestHandler::initWithURL_options(VNImageRequestHandler::alloc(), &url, &NSDictionary::new());
            let ask = VNRecognizeTextRequest::new();
            ask.setRecognitionLevel(VNRequestTextRecognitionLevel::Accurate);
            ask.setAutomaticallyDetectsLanguage(true);
            let one: &VNRequest = &ask;
            handler.performRequests_error(&NSArray::from_slice(&[one])).ok()?;
            let lines: Vec<String> = ask.results()?.iter().filter_map(|o| o.topCandidates(1).firstObject().filter(|t| t.confidence() >= 0.3).map(|t| t.string().to_string())).collect();
            Some(lines.join("\n"))
        }
    })
}
#[cfg(windows)]
pub fn read_words(file: &Path) -> Option<String> {
    use windows::{Graphics::Imaging::{BitmapPixelFormat, SoftwareBitmap}, Media::Ocr::OcrEngine, Security::Cryptography::CryptographicBuffer};
    let engine = OcrEngine::TryCreateFromUserProfileLanguages().ok()?;
    let most = OcrEngine::MaxImageDimension().ok()?.min(3200);
    let mut img = image::open(file).ok()?;
    if img.width().max(img.height()) > most {
        img = img.thumbnail(most, most);
    }
    let (w, h) = (img.width(), img.height());
    let mut dots = img.to_rgba8().into_raw();
    dots.chunks_exact_mut(4).for_each(|p| p.swap(0, 2)); // Windows wants blue first
    let bytes = CryptographicBuffer::CreateFromByteArray(&dots).ok()?;
    let picture = SoftwareBitmap::CreateCopyFromBuffer(&bytes, BitmapPixelFormat::Bgra8, w as i32, h as i32).ok()?;
    let lines = engine.RecognizeAsync(&picture).ok()?.get().ok()?.Lines().ok()?;
    let lines: Vec<String> = lines.into_iter().filter_map(|l| l.Text().ok()).map(|t| t.to_string()).collect();
    Some(lines.join("\n"))
}
#[cfg(not(any(target_os = "macos", windows)))]
pub fn read_words(_: &Path) -> Option<String> {
    None
}
/// Kept online by iCloud and the like, so reading it would download it.
#[cfg(target_os = "macos")]
pub fn online_only(file: &Path) -> bool {
    use std::os::macos::fs::MetadataExt;
    fs::metadata(file).is_ok_and(|m| m.st_flags() & 0x4000_0000 != 0)
}
#[cfg(windows)]
pub fn online_only(file: &Path) -> bool {
    use std::os::windows::fs::MetadataExt;
    fs::metadata(file).is_ok_and(|m| m.file_attributes() & 0x0040_0000 != 0)
}
#[cfg(not(any(target_os = "macos", windows)))]
pub fn online_only(_: &Path) -> bool {
    false
}

/// What a PDF or video shows: `bytes` is a picture of one page, or of one moment.
pub fn poster(item: &Item, bytes: &[u8], page: u32, pages: u32, duration: f64, posters: &Path, thumbs: &Path) -> Option<Item> {
    let img = image::load_from_memory(bytes).ok()?;
    let stem = format!("{}-{}", item.id, new_id());
    let file = posters.join(format!("{stem}.jpg"));
    let enc = image::codecs::jpeg::JpegEncoder::new_with_quality(std::io::BufWriter::new(fs::File::create(&file).ok()?), 92);
    img.to_rgb8().write_with_encoder(enc).ok()?;
    let (thumb, colors) = write_thumb(&img, thumbs, &stem)?;
    Some(Item { thumb, colors, cropped: file.to_string_lossy().to_string(), w: img.width(), h: img.height(), page: page.max(1), pages: pages.max(1), duration: if duration.is_finite() { duration } else { 0.0 }, ..item.clone() })
}

/// Reads one picture, writes its thumbnail and describes it. None when it isn't readable.
pub fn describe(path: &Path, thumbs: &Path, storage: &str, folder: Option<&str>) -> Option<Item> {
    let id = new_id();
    let ext = ext_of(path);
    let size = fs::metadata(path).ok()?.len();
    let (w, h, colors, thumb);
    if ext == "svg" {
        let text = fs::read_to_string(path).ok()?;
        if !text.contains("<svg") {
            return None;
        }
        (w, h, colors) = svg_info(&text);
        thumb = String::new(); // drawings stay sharp at any size: shown as they are
    } else if needs_poster(&ext) {
        use std::io::Read;
        let mut head = vec![];
        fs::File::open(path).ok()?.take(1024).read_to_end(&mut head).ok()?;
        sniff(&head).filter(|k| needs_poster(k))?;
        (w, h) = if ext == "pdf" { (1273, 1800) } else { (1280, 720) }; // until it's been opened
        (thumb, colors) = (String::new(), vec![]);
    } else {
        let (img, _) = read(path)?;
        (w, h) = (img.width(), img.height());
        (thumb, colors) = write_thumb(&img, thumbs, &id)?;
    }
    Some(Item {
        id,
        name: path.file_name()?.to_string_lossy().to_string(),
        path: path.to_string_lossy().to_string(),
        thumb,
        ext,
        w,
        h,
        size,
        storage: storage.into(),
        folder_id: folder.map(Into::into),
        favorite: false,
        trashed: false,
        notes: String::new(),
        tags: vec![],
        colors,
        added_at: now_ms(),
        source_url: String::new(),
        crop: String::new(),
        cropped: String::new(),
        missing: false,
        page: 1,
        pages: 0,
        duration: 0.0,
        embed: String::new(),
        author: String::new(),
        location: String::new(),
        context: String::new(),
        words: None,
    })
}

/// Describes many pictures on all cores, keeping their order.
pub fn describe_all(paths: &[PathBuf], thumbs: &Path, storage: &str, folder: Option<&str>, progress: impl Fn(usize) + Sync) -> Vec<Item> {
    let next = AtomicUsize::new(0);
    let done = AtomicUsize::new(0);
    let out: Mutex<HashMap<usize, Item>> = Mutex::new(HashMap::new());
    let n = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(4).min(paths.len().max(1));
    std::thread::scope(|s| {
        for _ in 0..n {
            s.spawn(|| loop {
                let i = next.fetch_add(1, Ordering::Relaxed);
                let Some(p) = paths.get(i) else { break };
                // a broken file must not take the import down with it
                let item = std::panic::catch_unwind(|| describe(p, thumbs, storage, folder)).ok().flatten();
                if let Some(it) = item {
                    out.lock().unwrap().insert(i, it);
                }
                progress(done.fetch_add(1, Ordering::Relaxed) + 1);
            });
        }
    });
    let mut v: Vec<_> = out.into_inner().unwrap().into_iter().collect();
    v.sort_by_key(|(i, _)| *i);
    v.into_iter().map(|(_, it)| it).collect()
}
