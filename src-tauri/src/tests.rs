//! Runs the file and database layer on real photos (kept outside the project).
use crate::{db, mcp, media, update};
use std::path::{Path, PathBuf};

#[test]
fn photos_go_in_and_come_back() {
    let photos = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../reference");
    let root = std::env::temp_dir().join(format!("silo-test-{}", std::process::id()));
    let thumbs = root.join(".thumbnails");
    std::fs::create_dir_all(&thumbs).unwrap();
    std::fs::write(root.join("broken.png"), b"not a picture").unwrap();

    let mut found = media::find_images(&[photos]);
    assert!(!found.is_empty());
    let good = found.len();
    found.push(root.join("broken.png"));
    let items = media::describe_all(&found, &thumbs, "linked", Some("folder1"), |_| {});
    assert_eq!(items.len(), good, "a broken file is skipped, the rest go in");
    for i in &items {
        assert_eq!(i.colors.len(), 5, "{} has five colours", i.name);
        let t = image::open(&i.thumb).unwrap();
        assert!(t.width().max(t.height()) <= media::THUMB_MAX);
        assert!((t.width() as f64 / t.height() as f64 - i.w as f64 / i.h as f64).abs() < 0.05);
    }

    let file = root.join("library.db");
    let mut lib = db::open(&file).unwrap();
    db::insert_items(&mut lib, &items).unwrap();
    db::insert_items(&mut lib, &items).unwrap(); // linking twice adds nothing
    let a = &items[0].id;
    db::patch_item(&lib, a, &serde_json::json!({ "notes": "warm", "tags": ["red"], "favorite": true, "name": "Title", "sourceUrl": "https://example.com" })).unwrap();
    let placed = db::BoardItem { board_id: String::new(), item_id: a.clone(), x: 1.5, y: -2.0, w: 100.0, h: 50.0, z: 3, group_id: Some("g".into()) };
    let group = db::Group { board_id: String::new(), id: "g".into(), title: "Group 1".into() };
    let text = db::TextNode { board_id: String::new(), id: "t".into(), group_id: None, x: 0.0, y: 0.0, text: "Hi".into(), size: 28.0, bold: true, italic: false, color: "#ffffff".into(), z: 1 };
    db::save_board(&mut lib, "b", &[placed], &[group], &[text]).unwrap();
    drop(lib);

    let d = db::load(&db::open(&file).unwrap()).unwrap();
    assert_eq!(d.items.len(), good);
    let i = d.items.iter().find(|i| &i.id == a).unwrap();
    assert_eq!((i.notes.as_str(), i.name.as_str(), i.source_url.as_str(), i.favorite), ("warm", "Title", "https://example.com", true));
    assert_eq!(i.tags, ["red"]);
    assert!(!i.missing);
    assert_eq!((d.board_items[0].x, d.board_items[0].y), (1.5, -2.0));
    assert_eq!((d.groups[0].title.as_str(), d.texts[0].text.as_str()), ("Group 1", "Hi"));
}

#[test]
fn an_older_library_becomes_silos() {
    let home = std::env::temp_dir().join(format!("silo-move-{}", std::process::id()));
    let (old, support) = (home.join("AtlasLibrary"), home.join("support"));
    let photo = media::find_images(&[Path::new(env!("CARGO_MANIFEST_DIR")).join("../../reference")]).remove(0);
    {
        let mut lib = crate::Library::open(&old).unwrap();
        let copy = media::free_name(&lib.assets(), "photo.jpg");
        std::fs::copy(photo, &copy).unwrap();
        let items = media::describe_all(&[copy], &lib.thumbs(), "copied", None, |_| {});
        db::insert_items(&mut lib.db, &items).unwrap();
    }
    std::fs::create_dir_all(support.join("local.moodboard.desktop")).unwrap();
    std::fs::write(support.join("local.moodboard.desktop/config.json"), "{}").unwrap();

    for _ in 0..2 {
        let root = crate::move_in(&home, &support.join("local.silo.desktop"));
        assert_eq!(root, home.join("SiloLibrary"));
        assert!(!old.exists() && support.join("local.silo.desktop/config.json").exists());
        let lib = crate::Library::open(&root).unwrap();
        assert!(!lib.fresh);
        let items = db::items(&lib.db).unwrap();
        assert_eq!(items.len(), 1);
        assert!(Path::new(&items[0].path).starts_with(&root) && Path::new(&items[0].path).exists());
        assert!(Path::new(&items[0].thumb).starts_with(&root) && Path::new(&items[0].thumb).exists());
    }
}

#[test]
fn youtube_addresses_are_known() {
    use crate::web::{player_page, youtube};
    let id = Some("aqz-KE-bpKQ".to_string());
    for u in ["https://www.youtube.com/watch?v=aqz-KE-bpKQ&t=10s", "https://youtu.be/aqz-KE-bpKQ?si=x", "https://m.youtube.com/shorts/aqz-KE-bpKQ", "https://www.youtube.com/embed/aqz-KE-bpKQ", "https://i.ytimg.com/vi/aqz-KE-bpKQ/hqdefault.jpg"] {
        assert_eq!(youtube(u), id, "{u}");
    }
    for u in ["https://www.youtube.com/", "https://youtube.com/watch?v=short", "https://example.com/watch?v=aqz-KE-bpKQ", "https://www.youtube.com/@someone"] {
        assert_eq!(youtube(u), None, "{u}");
    }
    assert!(player_page("/youtube/aqz-KE-bpKQ").unwrap().contains("youtube-nocookie.com/embed/aqz-KE-bpKQ?"));
    let plain = player_page("/youtube/aqz-KE-bpKQ/plain").unwrap();
    assert!(plain.contains("/embed/aqz-KE-bpKQ?autoplay=1&controls=0") && plain.contains("enablejsapi=1"));
    assert!(player_page("/youtube/<script>xx/plain").is_none() && player_page("/youtube/plain").is_none());
    assert!(player_page("/youtube/<script>xx").is_none() && player_page("/other").is_none());
}

#[test]
fn a_file_that_went_missing_is_found_again() {
    let root = std::env::temp_dir().join(format!("silo-lost-{}", std::process::id()));
    let away = root.join("elsewhere");
    std::fs::create_dir_all(&away).unwrap();
    let mut lib = crate::Library::open(&root.join("lib")).unwrap();
    let files: Vec<PathBuf> = ["one.png", "two.png"].iter().enumerate().map(|(n, name)| {
        let p = lib.assets().join(name);
        image::RgbImage::from_pixel(60 + n as u32, 40, image::Rgb([200, 30, 30])).save(&p).unwrap();
        p
    }).collect();
    let items = media::describe_all(&files, &lib.thumbs(), "copied", None, |_| {});
    db::insert_items(&mut lib.db, &items).unwrap();
    assert!(db::missing(&lib.db).unwrap().is_empty());

    for p in &files {
        std::fs::rename(p, away.join(p.file_name().unwrap())).unwrap();
    }
    assert_eq!(db::missing(&lib.db).unwrap().len(), 2);
    assert!(db::items(&lib.db).unwrap().iter().all(|i| i.missing && Path::new(&i.thumb).exists()), "the small copies stay");

    // finding one finds the other, which is next to it
    let found = lib.found(&items[0].id, &away.join("one.png")).unwrap();
    assert_eq!(found.len(), 2);
    assert!(db::missing(&lib.db).unwrap().is_empty());
    assert!(found.iter().all(|i| Path::new(&i.path).starts_with(lib.assets()) && i.storage == "copied"));
    assert!(away.join("one.png").exists(), "what was found stays where it was too");

    // another picture can take its place, but not just any file
    let path = PathBuf::from(&found[0].path);
    std::fs::rename(&path, root.join("gone.png")).unwrap();
    std::fs::write(away.join("bad.png"), b"nothing").unwrap();
    assert!(lib.found(&items[0].id, &away.join("bad.png")).is_err());
    assert_eq!(std::fs::read_dir(lib.assets()).unwrap().count(), 1, "nothing is left behind");
    image::RgbImage::from_pixel(30, 90, image::Rgb([20, 90, 200])).save(away.join("other.png")).unwrap();
    let other = lib.found(&items[0].id, &away.join("other.png")).unwrap();
    assert_eq!((other[0].w, other[0].h, other[0].missing), (30, 90, false));
    assert!(Path::new(&other[0].thumb).exists() && !Path::new(&items[0].thumb).exists());
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn cropping_keeps_the_original() {
    let root = std::env::temp_dir().join(format!("silo-crop-{}", std::process::id()));
    let mut lib = crate::Library::open(&root).unwrap();
    std::fs::create_dir_all(lib.crops()).unwrap();
    let photo = media::find_images(&[Path::new(env!("CARGO_MANIFEST_DIR")).join("../../reference")]).remove(0);
    let before = std::fs::read(&photo).unwrap();
    let item = media::describe_all(&[photo.clone()], &lib.thumbs(), "linked", None, |_| {}).remove(0);
    db::insert_items(&mut lib.db, &[item.clone()]).unwrap();

    let half = media::crop(&item, "0.25,0,0.5,1", &lib.crops(), &lib.thumbs()).unwrap();
    db::set_picture(&lib.db, &half).unwrap();
    let saved = db::items(&lib.db).unwrap().remove(0);
    assert!((saved.w as i64 - item.w as i64 / 2).abs() <= 1 && saved.h == item.h);
    assert_eq!((saved.crop.as_str(), saved.path.as_str()), ("0.25,0,0.5,1", item.path.as_str()));
    let file = db::cropped(&lib.db, &item.id).unwrap();
    assert_eq!(image::image_dimensions(&file).unwrap(), (saved.w, saved.h));
    assert_eq!(std::fs::read(&photo).unwrap(), before, "the original is untouched");

    let whole = media::crop(&saved, "", &lib.crops(), &lib.thumbs()).unwrap();
    db::set_picture(&lib.db, &whole).unwrap();
    assert_eq!((whole.w, whole.h, whole.crop.as_str()), (item.w, item.h, ""));
    assert!(db::cropped(&lib.db, &item.id).is_none());
}

#[test]
fn libraries_are_remembered() {
    use crate::{new_home, put_on, shelf_from};
    let base = std::env::temp_dir().join(format!("silo-shelf-{}", std::process::id()));
    let (first, second) = (base.join("SiloLibrary"), base.join("Clients"));
    std::fs::create_dir_all(&first).unwrap();
    std::fs::write(first.join("library.db"), b"").unwrap();

    // from before there were several: only the open one was kept, but the usual one is found too
    let mut shelf = shelf_from(&serde_json::json!({ "library": second }), &first, &second);
    assert_eq!(shelf.iter().map(|l| l.name.as_str()).collect::<Vec<_>>(), ["My Library", "Clients"]);
    put_on(&mut shelf, &second, Some("again"));
    assert_eq!(shelf.len(), 2, "never listed twice");

    // there and back through the settings file
    shelf.remove(0);
    let text = serde_json::json!({ "library": second, "libraries": shelf }).to_string();
    assert_eq!(shelf_from(&serde_json::from_str(&text).unwrap(), &first, &second), shelf, "one that was taken off stays off");

    // a name makes a folder of its own, and can't climb out of where libraries live
    assert_eq!(new_home(&base, "SiloLibrary"), base.join("SiloLibrary 2"));
    assert_eq!(new_home(&base, "../a:b").parent(), Some(base.as_path()));
    assert_eq!(new_home(&base, " .. "), base.join("Library"));
    let _ = std::fs::remove_dir_all(&base);
}

/// The canvas's earlier versions: once an hour, how it was left, thinned out with time; and an unreadable file is never taken for an empty one.
#[test]
fn the_canvas_has_earlier_versions() {
    use crate::versions as v;
    use std::fs;
    let dir = std::env::temp_dir().join(format!("silo-versions-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    let (file, start, hour) = (dir.join("spaces.json"), 1_800_000_000_000u64, 3_600_000u64);
    let save = |text: &str, at: u64| {
        v::keep(&file, at, false, 50).unwrap();
        fs::write(&file, text).unwrap();
        fs::File::options().write(true).open(&file).unwrap().set_modified(std::time::UNIX_EPOCH + std::time::Duration::from_millis(at)).unwrap();
    };
    assert_eq!(v::read(&file), Ok(String::new()));
    // three hours of work, saving every minute
    for m in 0..=180 {
        save(&format!("w{m}"), start + m * 60_000);
    }
    let times: Vec<u64> = v::list(&file).iter().map(|x| (x.0 - start) / 60_000).collect();
    assert_eq!(times, [120, 60, 0]);
    // the next morning: how it was left last night is kept
    save("next day", start + 15 * hour);
    assert_eq!(v::list(&file)[0].0, start + 180 * 60_000);
    assert_eq!(fs::read_to_string(v::at(&file, start + 180 * 60_000)).unwrap(), "w180");
    // two months of a few changes a day: one a day is left, for a month
    for d in 1..60 {
        for h in 0..4 {
            save(&format!("d{d}h{h}"), start + (d * 24 + h) * hour);
        }
    }
    let left = v::list(&file);
    assert!((28..=38).contains(&left.len()), "{}", left.len());
    assert!(left.last().unwrap().0 > start + 28 * 24 * hour);
    // unchanged: no second copy, even when asked
    let n = left.len();
    v::keep(&file, start + 60 * 24 * hour, true, 50).unwrap();
    v::keep(&file, start + 60 * 24 * hour, true, 50).unwrap();
    assert!(v::list(&file).len() <= n + 1);
    // never more than asked for, however often it changes: still from today back to weeks ago
    assert_eq!((v::limit(None), v::limit(Some(10)), v::limit(Some(9999)), v::limit(Some(0))), (20, 10, 50, 5));
    let end = start + 61 * 24 * hour;
    for n in 0..300u64 {
        fs::write(&file, format!("busy{n}")).unwrap();
        fs::File::options().write(true).open(&file).unwrap().set_modified(std::time::UNIX_EPOCH + std::time::Duration::from_millis(end + n * 60_000)).unwrap();
        v::keep(&file, end + n * 60_000, true, 20).unwrap();
        assert!(v::list(&file).len() <= 38);
    }
    let kept: Vec<u64> = v::list(&file).iter().map(|x| (end + 299 * 60_000 - x.0) / hour).collect();
    assert_eq!(kept.len(), 20, "{kept:?}");
    assert!(kept[0] == 0 && *kept.last().unwrap() > 20 * 24 && kept.iter().filter(|h| **h >= 24).count() >= 5, "{kept:?}");
    eprintln!("hours ago: {kept:?}");
    v::thin(&file, end + 299 * 60_000, 10);
    assert_eq!(v::list(&file).len(), 10);
    // trouble is said, not mistaken for an empty canvas
    fs::write(&file, [0u8; 40]).unwrap();
    assert_eq!(v::read(&file), Err("damaged".into()));
    fs::write(&file, "").unwrap();
    assert_eq!(v::read(&file), Err("damaged".into()));
    v::set_aside(&file, 7).unwrap();
    assert!(dir.join("spaces.unreadable-7.json").exists());
    assert_eq!(v::read(&file), Err("gone".into()));
    fs::write(dir.join(".spaces.json.icloud"), "x").unwrap();
    assert_eq!(v::read(&file), Err("cloud".into()));
    let _ = fs::remove_dir_all(&dir);
}

/// Only our own extension gets in, by the right name, and only a clip is kept.
#[test]
fn clips_come_from_the_clipper_only() {
    use crate::clip;
    use std::io::{Read, Write};
    use std::sync::{Arc, Mutex};
    let door = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let port = door.local_addr().unwrap().port();
    let kept: Arc<Mutex<Vec<usize>>> = Default::default();
    let mine = kept.clone();
    std::thread::spawn(move || {
        for s in door.incoming().flatten() {
            let mine = mine.clone();
            clip::answer(s, port, |b| { mine.lock().unwrap().push(b.len()); true });
        }
    });
    let ask = |method: &str, path: &str, host: &str, origin: &str, body: &[u8]| {
        let mut s = std::net::TcpStream::connect(("127.0.0.1", port)).unwrap();
        let _ = write!(s, "{method} {path} HTTP/1.1\r\nHost: {host}\r\n{}Content-Length: {}\r\n\r\n", if origin.is_empty() { String::new() } else { format!("Origin: {origin}\r\n") }, body.len());
        let _ = s.write_all(body);
        let mut out = String::new();
        let _ = s.read_to_string(&mut out);
        (out.split(' ').nth(1).unwrap_or("").to_string(), out)
    };
    let (here, zip) = (format!("127.0.0.1:{port}"), [&b"PK\x03\x04"[..], &[7u8; 200_000]].concat());
    assert_eq!(ask("POST", "/hello", &here, clip::OURS, b"").0, "200");
    assert!(ask("OPTIONS", "/clip", &here, clip::OURS, b"").1.contains(&format!("Access-Control-Allow-Origin: {}", clip::OURS)));
    assert_eq!(ask("POST", "/clip", &here, clip::OURS, &zip).0, "200");
    assert_eq!(ask("POST", "/clip", &here, clip::OURS, b"hello").0, "400");
    assert_eq!(ask("POST", "/hello", &here, clip::STORE, b"").0, "200");
    assert_eq!(ask("POST", "/hello", &here, "moz-extension://0f8fad5b-d9cb-469f-a165-70867728950e", b"").0, "200");
    for (host, origin) in [(here.as_str(), "https://evil.com"), (&here, ""), (&here, "null"), (&here, "moz-extension://evil.com"), (&here, "https://moz-extension.com"), (&here, "moz-extension://0f8fad5b-d9cb-469f-a165-70867728950e.evil.com"), (&here, "chrome-extension://abcdefghijklmnopabcdefghijklmnop"), ("evil.com", clip::OURS), (&format!("localhost:{port}"), clip::OURS)] {
        let (code, all) = ask("POST", "/clip", host, origin, &zip[..100]);
        assert!(code == "403" || code.is_empty(), "{host} {origin}: {code}");
        assert!(!all.contains("Access-Control"), "{origin}");
    }
    assert_eq!(*kept.lock().unwrap(), vec![zip.len()]);
}

/// For trying the extension by hand: keeps the door open a while, and what comes in at /tmp/clips.
#[test]
#[ignore]
fn wait_for_clips() {
    let (door, port) = crate::clip::listen().unwrap();
    println!("open on {port}");
    let _ = std::fs::create_dir_all("/tmp/clips");
    std::thread::spawn(move || {
        for (n, s) in door.incoming().flatten().enumerate() {
            crate::clip::answer(s, port, |b| std::fs::write(format!("/tmp/clips/{n}.zip"), b).is_ok());
        }
    });
    std::thread::sleep(std::time::Duration::from_secs(600));
}

#[test]
fn only_boards_are_opened() {
    for (p, yes) in [("/a/My board.silo", true), ("/a/B.SILO", true), ("/a/silo", false), ("/a/x.silo.app", false), ("/etc/hosts", false)] {
        assert_eq!(crate::is_board(Path::new(p)), yes, "{p}");
    }
}

#[test]
fn pictures_come_off_the_web() {
    use crate::{check, web};
    let at = format!("http://127.0.0.1:{}", check::site().unwrap());
    let one = |p: &str| web::fetch(&[format!("{at}{p}")]).map(|f| f.url);
    assert_eq!(one("/pic.png").unwrap(), format!("{at}/pic.png"));
    assert!(one("/fussy.png").is_ok(), "asks the way a browser would");
    assert_eq!(one("/page").unwrap(), format!("{at}/pic.png?a=1&b=2"), "a page gives its main picture");
    assert!(one("/empty").unwrap_err().contains("no image"));
    assert!(one("/gone.png").unwrap_err().contains("any more"));
    assert!(web::fetch(&["file:///etc/hosts".into(), "javascript:1".into()]).is_err(), "only the web");
    // the next address is tried when one doesn't work
    assert_eq!(web::fetch(&[format!("{at}/gone.png"), format!("{at}/pic.png")]).unwrap().url, format!("{at}/pic.png"));

    let best = |u: &str| web::better(&web::address(u).unwrap())[0].to_string();
    assert_eq!(best("https://www.google.com/imgres?q=x&imgurl=https%3A%2F%2Fa.com%2Fb.jpg"), "https://a.com/b.jpg");
    assert_eq!(best("https://i.pinimg.com/236x/aa/bb/c.jpg"), "https://i.pinimg.com/originals/aa/bb/c.jpg");
    assert_eq!(best("https://pbs.twimg.com/media/X?format=jpg&name=small"), "https://pbs.twimg.com/media/X?format=jpg&name=orig");
    assert_eq!(best("https://a.com/_next/image?url=%2Fb.png&w=64"), "https://a.com/b.png");
    assert_eq!(web::name_of("https://a.com/x/My%20photo.jpg?w=2"), "My photo.jpg");
    assert!(!web::name_of("https://a.com/..%2F..%2Fx").is_empty());
    // a link card: the page's title and picture; just the title when it has no picture; the picture when that's the address
    let card = |p: &str| web::preview(&format!("{at}{p}")).map(|c| (c.title, c.picture.map(|i| (i.width(), i.height()))));
    assert_eq!(card("/page").unwrap(), ("Tea & café".into(), Some((90, 60))));
    assert_eq!(card("/empty").unwrap(), ("Just words".into(), None));
    assert_eq!(card("/pic.png").unwrap(), (String::new(), Some((90, 60))));
    assert!(card("/gone").is_err() && web::preview("file:///etc/hosts").is_err());
    assert_eq!(web::title_of("<head><svg><title>x</title>"), "x");
    assert_eq!(web::title_of("<title>a &bogus; b & c &#x1F600;"), "a &bogus; b & c \u{1F600}");
    let (w, h, bytes, ext) = crate::media::small(image::DynamicImage::new_rgb8(3000, 1500), 1000).unwrap();
    assert_eq!((w, h, ext, crate::media::sniff(&bytes)), (1000, 500, "jpg", Some("jpg")));
    assert_eq!(crate::media::small(image::DynamicImage::new_rgba8(50, 50), 1000).unwrap().3, "png");
}

#[cfg(target_os = "macos")]
#[test]
fn a_browsers_drag_can_be_read() {
    use objc2_app_kit::NSPasteboard;
    use objc2_foundation::NSString;
    // one of its own, so nothing the person copied or dragged is touched
    let board = NSPasteboard::pasteboardWithUniqueName();
    board.clearContents();
    for (kind, text) in [("public.html", "<img src='https://a.com/b.jpg'>"), ("public.url", "https://a.com/b.jpg"), ("org.chromium.source-url", "https://a.com/gallery")] {
        board.setString_forType(&NSString::from_str(text), &NSString::from_str(kind));
    }
    let d = crate::web::board::read(&board);
    assert_eq!((d.html.as_str(), d.url.as_str(), d.page.as_str()), ("<img src='https://a.com/b.jpg'>", "https://a.com/b.jpg", "https://a.com/gallery"));
}

#[test]
fn only_a_library_of_its_own_is_deleted() {
    let root = std::env::temp_dir().join(format!("silo-own-{}", std::process::id()));
    std::fs::create_dir_all(root.join("assets")).unwrap();
    std::fs::write(root.join("library.db"), b"").unwrap();
    assert!(crate::only_silos(&root));
    std::fs::write(root.join("holiday.jpg"), b"").unwrap();
    assert!(!crate::only_silos(&root), "a folder with other things in it is left alone");
    assert!(!crate::only_silos(&root.join("nowhere")));
    let _ = std::fs::remove_dir_all(&root);
}

#[cfg(target_os = "macos")]
#[test]
fn newer_kinds_of_picture_are_converted() {
    let mut tiff = std::io::Cursor::new(vec![]);
    // a 2x1 picture by hand: header, pixels, then what they are
    let tags: [(u16, u16, u32, u32); 9] = [(256, 3, 1, 2), (257, 3, 1, 1), (258, 3, 1, 8), (259, 3, 1, 1), (262, 3, 1, 1), (273, 4, 1, 8), (277, 3, 1, 1), (278, 3, 1, 1), (279, 4, 1, 2)];
    use std::io::Write;
    tiff.write_all(b"II*\0").unwrap();
    tiff.write_all(&10u32.to_le_bytes()).unwrap();
    tiff.write_all(&[0, 255]).unwrap();
    tiff.write_all(&(tags.len() as u16).to_le_bytes()).unwrap();
    for (t, k, n, v) in tags {
        tiff.write_all(&t.to_le_bytes()).unwrap();
        tiff.write_all(&k.to_le_bytes()).unwrap();
        tiff.write_all(&n.to_le_bytes()).unwrap();
        tiff.write_all(&v.to_le_bytes()).unwrap();
    }
    tiff.write_all(&0u32.to_le_bytes()).unwrap();
    let png = crate::media::convert(tiff.get_ref()).expect("a TIFF becomes a PNG");
    assert_eq!(crate::media::sniff(&png), Some("png"));
    assert!(crate::media::convert(b"nothing of the kind").is_none());
}

#[test]
fn kinds_of_file_are_told_apart() {
    let sniff = crate::media::sniff;
    assert_eq!(sniff(b"%PDF-1.7\n..."), Some("pdf"));
    assert_eq!(sniff(b"\0\0\0\x20ftypisom\0\0\0\0"), Some("mp4"));
    assert_eq!(sniff(b"\0\0\0\x14ftypqt  \0\0\0\0"), Some("mov"));
    assert_eq!(sniff(b"\0\0\0\x20ftypavif\0\0\0\0"), None, "a picture in the same wrapping");
    assert_eq!(sniff(b"\0\0\0\x20ftypM4A \0\0\0\0"), None, "sound");
    assert_eq!(sniff(b"\x1a\x45\xdf\xa3\0\0\0\0\0\0\0\x42\x82\x84webm"), Some("webm"));
    assert_eq!(sniff(b"\x1a\x45\xdf\xa3\0\0\0\0\0\0\0\x42\x82\x88matroska"), None);
    assert_eq!(sniff(b"<html><body>%PDF-1.7</body></html>"), None);
    assert_eq!(sniff(b"moov"), None);
}

#[test]
fn assistants_only_do_what_is_allowed() {
    use crate::{mcp, Library};
    use serde_json::{json, Value};
    let root = std::env::temp_dir().join(format!("silo-mcp-{}", std::process::id()));
    let lib = {
        let mut lib = Library::open(&root).unwrap();
        let file = lib.assets().join("Blue chair.png");
        image::RgbImage::from_fn(80, 40, |x, _| image::Rgb([20, 40, x as u8])).save(&file).unwrap();
        let items = media::describe_all(&[file], &lib.thumbs(), "copied", None, |_| {});
        db::insert_items(&mut lib.db, &items).unwrap();
        lib
    };
    let id = db::items(&lib.db).unwrap()[0].id.clone();
    let ask = |method: &str, params: Value, change: Option<bool>| {
        let line = json!({ "jsonrpc": "2.0", "id": 7, "method": method, "params": params }).to_string();
        mcp::answer(&line, &|| change.map(|change| mcp::Place { root: root.clone(), change }).ok_or("closed".to_string())).unwrap()
    };
    let call = |name: &str, args: Value, change: Option<bool>| ask("tools/call", json!({ "name": name, "arguments": args }), change)["result"].clone();
    let text = |v: &Value| v["content"][0]["text"].as_str().unwrap_or_default().to_string();
    let (look, all) = (Some(false), Some(true));

    let hello = ask("initialize", json!({ "protocolVersion": "2025-06-18" }), None);
    assert_eq!((hello["id"].as_i64(), hello["result"]["protocolVersion"].as_str()), (Some(7), Some("2025-06-18")));
    assert!(mcp::answer(r#"{"jsonrpc":"2.0","method":"notifications/initialized"}"#, &|| Err("closed".into())).is_none(), "a notice gets no reply");
    assert_eq!(mcp::answer("nonsense", &|| Err("closed".into())).unwrap()["error"]["code"], -32700);
    assert_eq!(ask("resources/list", json!({}), all)["error"]["code"], -32601);

    // closed, then only to look, then to change too
    assert_eq!(call("search_items", json!({}), None)["isError"], true);
    assert_eq!(ask("tools/list", json!({}), look)["result"]["tools"].as_array().unwrap().len(), 9);
    assert!(text(&call("search_items", json!({ "query": "blue CHAIR" }), look)).contains(&id));
    assert!(text(&call("search_items", json!({ "query": "red" }), look)).contains("\"found\": 0"));
    let seen = call("view_item", json!({ "id": id }), look);
    assert_eq!(seen["content"][1]["type"], "image");
    assert_eq!(call("tag_items", json!({ "ids": [id], "add": ["seat"] }), look)["isError"], true);
    assert!(db::items(&lib.db).unwrap()[0].tags.is_empty(), "looking changes nothing");

    call("tag_items", json!({ "ids": [id], "add": ["Seat", "#blue", "Seat"] }), all);
    call("tag_items", json!({ "ids": [id], "add": ["seat"], "remove": ["BLUE"] }), all);
    assert_eq!(db::items(&lib.db).unwrap()[0].tags, ["seat"], "the way Silo writes them");
    assert!(call("create_board", json!({ "name": "Chairs" }), all)["isError"].is_null());
    call("add_to_board", json!({ "board": "chairs", "ids": [id] }), all);
    assert!(text(&call("add_to_board", json!({ "board": "chairs", "ids": [id] }), all)).starts_with("0 added"));
    assert_eq!(db::load(&lib.db).unwrap().board_items.len(), 1);
    assert!(text(&call("search_items", json!({ "board": "Chairs", "tags": ["SEAT"] }), look)).contains(&id));
    call("remove_from_board", json!({ "board": "Chairs", "ids": [id] }), all);
    let d = db::load(&lib.db).unwrap();
    assert_eq!((d.items.len(), d.board_items.len()), (1, 0), "off the board, but still in the library");
    assert_eq!(call("add_to_board", json!({ "board": "Nowhere", "ids": [id] }), all)["isError"], true);
    assert_eq!(ask("tools/call", json!({ "name": "delete_everything" }), all)["error"]["code"], -32602);
    for local in ["http://localhost/x.png", "http://127.0.0.1/x.png", "http://192.168.1.4/x.png", "http://[::1]/x", "http://printer.local/x", "file:///etc/hosts"] {
        assert!(!mcp::public(local), "{local}");
    }
    assert!(mcp::public("https://example.com/chair.png"));

    // the order of a place in Grid
    db::save_order(&lib.db, "@all", &["b".into(), "a".into()]).unwrap();
    assert_eq!(db::load(&lib.db).unwrap().orders["@all"], ["b", "a"]);
    db::save_order(&lib.db, "@all", &[]).unwrap();
    assert!(db::load(&lib.db).unwrap().orders.is_empty());

    // the Claude app's settings keep everything else that's in them
    let file = root.join("claude_desktop_config.json");
    std::fs::write(&file, r#"{"theme":"dark","mcpServers":{"other":{"command":"x"}}}"#).unwrap();
    mcp::connect(&file, Some("/Applications/Silo")).unwrap();
    assert_eq!(mcp::connected(&file).as_deref(), Some("/Applications/Silo"));
    mcp::connect(&file, None).unwrap();
    let v: Value = serde_json::from_str(&std::fs::read_to_string(&file).unwrap()).unwrap();
    assert_eq!(v, json!({ "theme": "dark", "mcpServers": { "other": { "command": "x" } } }));
    std::fs::write(&file, "{ broken").unwrap();
    assert!(mcp::connect(&file, Some("x")).is_err());
    assert_eq!(std::fs::read_to_string(&file).unwrap(), "{ broken");
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn knows_a_newer_version_and_its_file() {
    assert!(update::newer("v0.19.0", "0.18.5"));
    assert!(update::newer("1.0.0", "0.99.9"));
    assert!(!update::newer("v0.18.5", "0.18.5"));
    assert!(!update::newer("0.18.4", "0.18.5"));
    assert!(!update::newer("nonsense", "0.18.5"));
    let names = ["Silo-0.19.0-1.x86_64.rpm", "Silo_0.19.0_amd64.AppImage", "Silo_0.19.0_amd64.deb", "Silo_0.19.0_universal.app.tar.gz", "Silo_0.19.0_universal.dmg", "Silo_0.19.0_x64-setup.exe", "Silo_0.19.0_x64_en-US.msi"];
    assert_eq!(update::pick(&names, "macos", false), Some("Silo_0.19.0_universal.app.tar.gz"));
    assert_eq!(update::pick(&names[4..5], "macos", false), Some("Silo_0.19.0_universal.dmg"));
    assert_eq!(update::pick(&names, "linux", true), Some("Silo_0.19.0_amd64.AppImage"));
    assert_eq!(update::pick(&names, "linux", false), Some("Silo_0.19.0_amd64.deb"));
    if std::env::consts::ARCH != "aarch64" {
        assert_eq!(update::pick(&names, "windows", false), Some("Silo_0.19.0_x64-setup.exe"));
    }
    assert_eq!(update::pick(&names[..1], "macos", false), None);
    // a newest release without this computer's file (still building, or stopped) doesn't hide the one before it
    let out = |tag: &str, files: &[&str]| serde_json::json!({ "tag_name": tag, "assets": files.iter().map(|f| serde_json::json!({ "name": f, "size": 1 })).collect::<Vec<_>>() });
    let mac = "Silo_universal.app.tar.gz";
    let found = |list: Vec<serde_json::Value>| update::choose(&serde_json::Value::Array(list), "0.22.2", "macos", false);
    assert_eq!(found(vec![out("v0.22.4", &["a.deb", "b.AppImage"]), out("v0.22.3", &[mac]), out("v0.22.2", &[mac])]).unwrap().unwrap().version, "0.22.3");
    assert_eq!(found(vec![out("v0.22.3", &[mac]), out("v0.22.10", &[mac])]).unwrap().unwrap().version, "0.22.10");
    assert!(found(vec![out("v0.22.3", &["a.deb"]), out("v0.22.2", &[mac])]).is_err());
    assert!(found(vec![out("v0.22.2", &[mac])]).unwrap().is_none());
}

#[test]
#[ignore]
fn asks_github() {
    // a release still being built may not have this computer's file yet
    let u = update::check("0.0.1");
    println!("{u:?}");
    assert!(u.is_ok());
}

#[test]
fn keeps_the_way_to_tag() {
    let dir = std::env::temp_dir().join(format!("silo-guide-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    mcp::set_guide(&dir, "  layout, typography  ").unwrap();
    mcp::allow(&dir, mcp::Allowed { on: true, change: true }).unwrap();
    assert_eq!(mcp::guide(&dir), "layout, typography");
    assert_eq!(mcp::allowed(&dir), mcp::Allowed { on: true, change: true });
    assert!(mcp::instructions(&mcp::guide(&dir)).ends_with("layout, typography"));
    assert!(!mcp::instructions("").contains("their way"));
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn words_are_kept_and_read_again_after_a_change() {
    let dir = std::env::temp_dir().join(format!("silo-words-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    let file = dir.join("library.db");
    // a library from before, without the column
    let mut lib = db::open(&file).unwrap();
    lib.execute_batch("ALTER TABLE items DROP COLUMN words").unwrap();
    drop(lib);
    lib = db::open(&file).unwrap();
    let pic = dir.join("a.png");
    image::RgbImage::from_pixel(40, 30, image::Rgb([200, 30, 30])).save(&pic).unwrap();
    let i = crate::media::describe(&pic, &dir, "copied", None).unwrap();
    db::insert_items(&mut lib, std::slice::from_ref(&i)).unwrap();
    assert_eq!(db::items(&lib).unwrap()[0].words, None);
    db::set_words(&lib, &i.id, "Point of View").unwrap();
    assert_eq!(db::items(&lib).unwrap()[0].words.as_deref(), Some("Point of View"));
    db::set_picture(&lib, &i).unwrap(); // cropped
    assert_eq!(db::items(&lib).unwrap()[0].words, None);
    let _ = std::fs::remove_dir_all(&dir);
}
