//! What the web clipper in the browser sends. It talks to Silo straight on this computer: a small door that only answers
//! on 127.0.0.1, and only to our own extension (in Firefox, to extensions). A browser always says who is asking, and a website can't pretend to be it.
use std::collections::HashMap;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::time::{Duration, Instant};

/// The first of these that's free; the extension tries them in the same order.
pub const PORTS: [u16; 3] = [47180, 47181, 47182];
/// Our extension: loaded from the web-clipper folder (its id comes from the key in manifest.json), and from the Chrome Web Store.
const CLIPPERS: [&str; 2] = ["chrome-extension://jfbgpgknigjcpakcccgnlbnfhgimbkmb", "chrome-extension://imclcbgbkgofhdpfkmboolghhkjdchch"];
/// Firefox gives an extension a new id on every computer, so there it can only be told that it's an extension and no website.
fn ours(origin: &str) -> bool {
    CLIPPERS.contains(&origin) || origin.strip_prefix("moz-extension://").is_some_and(|id| id.len() == 36 && id.chars().all(|c| c.is_ascii_hexdigit() || c == '-'))
}
const MOST: usize = 300 * 1024 * 1024;

pub fn listen() -> Option<(TcpListener, u16)> {
    PORTS.iter().find_map(|p| TcpListener::bind(("127.0.0.1", *p)).ok().map(|l| (l, *p)))
}

/// Answers one request. `keep` puts a clip away, and says whether it could.
pub fn answer(mut s: TcpStream, port: u16, keep: impl Fn(&[u8]) -> bool) {
    let _ = s.set_read_timeout(Some(Duration::from_secs(10)));
    let _ = s.set_write_timeout(Some(Duration::from_secs(10)));
    let (code, body, origin) = match read(&mut s, port) {
        Ok((method, path, origin, body)) => {
            let (code, text) = match (method.as_str(), path.as_str()) {
                ("OPTIONS", _) => (204, String::new()),
                ("POST", "/hello") => (200, format!(r#"{{"silo":"{}"}}"#, env!("CARGO_PKG_VERSION"))),
                // a clip is a zip
                ("POST", "/clip") if body.starts_with(b"PK\x03\x04") && keep(&body) => (200, r#"{"ok":true}"#.into()),
                ("POST", "/clip") => (400, r#"{"ok":false}"#.into()),
                _ => (404, String::new()),
            };
            (code, text, origin)
        }
        Err(code) => (code, String::new(), String::new()),
    };
    let allow = if origin.is_empty() { String::new() } else { format!("Access-Control-Allow-Origin: {origin}\r\nAccess-Control-Allow-Headers: content-type, x-silo-clipper\r\nAccess-Control-Allow-Methods: POST\r\nAccess-Control-Allow-Private-Network: true\r\nVary: Origin\r\n") };
    let _ = write!(s, "HTTP/1.1 {code} -\r\n{allow}Content-Type: application/json\r\nCache-Control: no-store\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
}

/// The request, or the number of what's wrong with it. Nothing past the first lines is read unless it's from our extension.
fn read(s: &mut TcpStream, port: u16) -> Result<(String, String, String, Vec<u8>), u16> {
    let (mut got, mut part, until) = (vec![], [0u8; 65536], Instant::now() + Duration::from_secs(120));
    let end = loop {
        if let Some(i) = got.windows(4).position(|w| w == b"\r\n\r\n") {
            break i;
        }
        let n = s.read(&mut part).map_err(|_| 408u16)?;
        if n == 0 || got.len() > 32 * 1024 {
            return Err(400);
        }
        got.extend_from_slice(&part[..n]);
    };
    let head = String::from_utf8_lossy(&got[..end]).to_string();
    let mut lines = head.split("\r\n");
    let mut first = lines.next().unwrap_or("").split(' ');
    let (method, path) = (first.next().unwrap_or("").to_string(), first.next().unwrap_or("").to_string());
    let heads: HashMap<String, String> = lines.filter_map(|l| l.split_once(':')).map(|(k, v)| (k.trim().to_ascii_lowercase(), v.trim().to_string())).collect();
    let of = |k: &str| heads.get(k).cloned().unwrap_or_default();
    let origin = of("origin");
    // the address asked for has to be this one: another name for it means a website is behind it
    if of("host") != format!("127.0.0.1:{port}") || !ours(&origin) {
        return Err(403);
    }
    let long: usize = of("content-length").parse().unwrap_or(0);
    if long > MOST {
        return Err(413);
    }
    let mut body = got.split_off(end + 4);
    while body.len() < long {
        let n = s.read(&mut part).map_err(|_| 408u16)?;
        if n == 0 || Instant::now() > until {
            return Err(400);
        }
        body.extend_from_slice(&part[..n]);
    }
    body.truncate(long);
    Ok((method, path, origin, body))
}

#[cfg(test)]
pub const OURS: &str = CLIPPERS[0];
#[cfg(test)]
pub const STORE: &str = CLIPPERS[1];
