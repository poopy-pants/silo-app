//! `--screenshot <file.png>`: saves the window's own picture, without any screen-recording permission.
use std::path::PathBuf;
use tauri::{AppHandle, WebviewWindow};

#[cfg(target_os = "macos")]
pub fn snapshot(window: &WebviewWindow, file: PathBuf, app: AppHandle) -> Result<(), String> {
    use block2::RcBlock;
    use objc2::AnyThread;
    use objc2_app_kit::{NSBitmapImageFileType, NSBitmapImageRep, NSImage};
    use objc2_foundation::{NSDictionary, NSError};
    use objc2_web_kit::WKWebView;

    window
        .with_webview(move |wv| unsafe {
            let view: &WKWebView = &*wv.inner().cast();
            let done = RcBlock::new(move |img: *mut NSImage, _err: *mut NSError| {
                let saved = img.as_ref().and_then(|img| {
                    let tiff = img.TIFFRepresentation()?;
                    let rep = NSBitmapImageRep::initWithData(NSBitmapImageRep::alloc(), &tiff)?;
                    let png = rep.representationUsingType_properties(NSBitmapImageFileType::PNG, &NSDictionary::new())?;
                    std::fs::write(&file, png.to_vec()).ok()
                });
                app.exit(if saved.is_some() { 0 } else { 3 });
            });
            view.takeSnapshotWithConfiguration_completionHandler(None, &done);
        })
        .map_err(|e| e.to_string())
}

#[cfg(not(target_os = "macos"))]
pub fn snapshot(_window: &WebviewWindow, file: PathBuf, app: AppHandle) -> Result<(), String> {
    let me = std::process::id();
    for w in xcap::Window::all().map_err(|e| e.to_string())? {
        if w.pid().ok() == Some(me) {
            let pic = w.capture_image().map_err(|e| e.to_string())?;
            pic.save(&file).map_err(|e| e.to_string())?;
            app.exit(0);
            return Ok(());
        }
    }
    Err("window not found".into())
}

/// A website with a few pictures, only reachable from this computer: `/pic.png`, `/fussy.png` (wants to be asked
/// nicely), `/page` (a page about a picture), `/empty` (a page without one). Anything else isn't there.
pub fn site() -> std::io::Result<u16> {
    use std::io::{Read, Write};
    let door = std::net::TcpListener::bind("127.0.0.1:0")?;
    let port = door.local_addr()?.port();
    let mut pic = std::io::Cursor::new(vec![]);
    let _ = image::RgbaImage::from_fn(90, 60, |x, y| image::Rgba([x as u8 * 2, y as u8 * 4, 160, 255])).write_to(&mut pic, image::ImageFormat::Png);
    let pic = pic.into_inner();
    std::thread::spawn(move || {
        for mut s in door.incoming().flatten() {
            let mut ask = vec![];
            let mut part = [0; 1024];
            while !ask.windows(4).any(|w| w == b"\r\n\r\n") && ask.len() < 16_384 {
                match s.read(&mut part) {
                    Ok(n) if n > 0 => ask.extend_from_slice(&part[..n]),
                    _ => break,
                }
            }
            let ask = String::from_utf8_lossy(&ask).to_lowercase();
            let nice = ask.contains(&format!("referer: http://127.0.0.1:{port}/")) && ask.contains("mozilla") && ask.contains("image/png");
            let page = |head: &str| format!("<!DOCTYPE html><html><head>{head}</head><body><svg></svg></body></html>").into_bytes();
            let (code, kind, body) = match ask.split_whitespace().nth(1).unwrap_or("").split('?').next().unwrap_or("") {
                "/pic.png" => (200, "image/png", pic.clone()),
                "/fussy.png" if nice => (200, "image/png", pic.clone()),
                "/fussy.png" => (403, "text/plain", vec![]),
                "/page" => (200, "text/html", page("<title>Not this</title><meta content='/pic.png?a=1&amp;b=2' property=\"og:image\"><meta property=\"og:title\" content=\"Tea &amp; caf&#233;\">")),
                "/empty" => (200, "text/html", page("<title>\n Just   words </title>")),
                _ => (404, "text/plain", vec![]),
            };
            let _ = write!(s, "HTTP/1.1 {code} -\r\nContent-Type: {kind}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len());
            let _ = s.write_all(&body);
        }
    });
    Ok(port)
}
