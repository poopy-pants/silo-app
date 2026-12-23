//! SQLite storage: one `library.db` per library folder. Tables are created on first launch.
use rusqlite::{params, Connection, OptionalExtension, Result};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::path::Path;

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Item {
    pub id: String,
    pub name: String,
    pub path: String,
    #[serde(skip_serializing, default)]
    pub thumb: String,
    pub ext: String,
    pub w: u32,
    pub h: u32,
    pub size: u64,
    /// "copied" (lives in assets/) or "linked" (indexed in place)
    pub storage: String,
    pub folder_id: Option<String>,
    pub favorite: bool,
    pub trashed: bool,
    pub notes: String,
    pub tags: Vec<String>,
    pub colors: Vec<String>,
    pub added_at: i64,
    #[serde(default)]
    pub source_url: String,
    /// the part of the original that's kept, as shares of it: "x,y,w,h"; empty for all of it
    #[serde(default)]
    pub crop: String,
    /// the file with just that part
    #[serde(skip_serializing, default)]
    pub cropped: String,
    /// its file can't be found right now
    #[serde(default)]
    pub missing: bool,
    /// of a PDF, the page that shows
    #[serde(default)]
    pub page: u32,
    /// how many it has; 0 until a PDF or video has been given a picture to show
    #[serde(default)]
    pub pages: u32,
    /// of a video, in seconds
    #[serde(default)]
    pub duration: f64,
    /// a video that plays from the web: "youtube:<its id>"; the file is a picture of it
    #[serde(default)]
    pub embed: String,
    /// who made it, where it's from, and what it's for: written by the person
    #[serde(default)]
    pub author: String,
    #[serde(default)]
    pub location: String,
    #[serde(default)]
    pub context: String,
    /// the words written in it; none until it's been read
    #[serde(default)]
    pub words: Option<String>,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Board {
    pub id: String,
    pub parent_id: Option<String>,
    pub name: String,
    pub sort: f64,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct BoardItem {
    #[serde(default)]
    pub board_id: String,
    pub item_id: String,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    pub z: i64,
    pub group_id: Option<String>,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Group {
    #[serde(default)]
    pub board_id: String,
    pub id: String,
    pub title: String,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct TextNode {
    #[serde(default)]
    pub board_id: String,
    pub id: String,
    pub group_id: Option<String>,
    pub x: f64,
    pub y: f64,
    pub text: String,
    pub size: f64,
    pub bold: bool,
    pub italic: bool,
    pub color: String,
    pub z: i64,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Folder {
    pub id: String,
    pub path: String,
    pub name: String,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct Smart {
    pub id: String,
    pub name: String,
    pub filter: Value,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Data {
    pub items: Vec<Item>,
    pub boards: Vec<Board>,
    pub board_items: Vec<BoardItem>,
    pub groups: Vec<Group>,
    pub texts: Vec<TextNode>,
    pub folders: Vec<Folder>,
    pub smart: Vec<Smart>,
    /// the person's own order in Grid, for each place that has one
    pub orders: HashMap<String, Vec<String>>,
}

const SCHEMA: &str = r#"
CREATE TABLE IF NOT EXISTS boards (
  id TEXT PRIMARY KEY, parent_id TEXT, name TEXT NOT NULL, sort REAL NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, path TEXT NOT NULL UNIQUE, thumb TEXT NOT NULL DEFAULT '',
  ext TEXT NOT NULL, width INTEGER NOT NULL, height INTEGER NOT NULL, size INTEGER NOT NULL,
  storage TEXT NOT NULL, folder_id TEXT, favorite INTEGER NOT NULL DEFAULT 0,
  trashed INTEGER NOT NULL DEFAULT 0, annotation TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '[]', colors TEXT NOT NULL DEFAULT '[]', added_at INTEGER NOT NULL,
  source_url TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS board_items (
  board_id TEXT NOT NULL, item_id TEXT NOT NULL, x REAL NOT NULL, y REAL NOT NULL,
  width REAL NOT NULL, height REAL NOT NULL, z_index INTEGER NOT NULL DEFAULT 0, group_id TEXT,
  PRIMARY KEY (board_id, item_id));
CREATE TABLE IF NOT EXISTS "groups" (
  id TEXT PRIMARY KEY, board_id TEXT NOT NULL, title TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS text_nodes (
  id TEXT PRIMARY KEY, board_id TEXT NOT NULL, group_id TEXT, x REAL NOT NULL, y REAL NOT NULL,
  text TEXT NOT NULL, font_size REAL NOT NULL, bold INTEGER NOT NULL DEFAULT 0,
  italic INTEGER NOT NULL DEFAULT 0, color TEXT NOT NULL, z_index INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS linked_folders (
  id TEXT PRIMARY KEY, path TEXT NOT NULL UNIQUE, name TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS smart_folders (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, filter TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS orders (
  place TEXT PRIMARY KEY, ids TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_board_items_item ON board_items(item_id);
"#;

pub fn open(path: &Path) -> Result<Connection> {
    let db = Connection::open(path)?;
    db.pragma_update(None, "journal_mode", "WAL")?;
    db.execute_batch(SCHEMA)?;
    // libraries from before cropping
    for column in ["crop", "cropped"] {
        if db.prepare(&format!("SELECT {column} FROM items LIMIT 0")).is_err() {
            db.execute_batch(&format!("ALTER TABLE items ADD COLUMN {column} TEXT NOT NULL DEFAULT ''"))?;
        }
    }
    // and from before the Trash could empty itself
    if db.prepare("SELECT trashed_at FROM items LIMIT 0").is_err() {
        db.execute_batch("ALTER TABLE items ADD COLUMN trashed_at INTEGER NOT NULL DEFAULT 0")?;
    }
    // and from before authors, places and context
    for column in ["author", "location", "context"] {
        if db.prepare(&format!("SELECT {column} FROM items LIMIT 0")).is_err() {
            db.execute_batch(&format!("ALTER TABLE items ADD COLUMN {column} TEXT NOT NULL DEFAULT ''"))?;
        }
    }
    // and from before the words in pictures were read
    if db.prepare("SELECT words FROM items LIMIT 0").is_err() {
        db.execute_batch("ALTER TABLE items ADD COLUMN words TEXT")?;
    }
    // and from before YouTube
    if db.prepare("SELECT embed FROM items LIMIT 0").is_err() {
        db.execute_batch("ALTER TABLE items ADD COLUMN embed TEXT NOT NULL DEFAULT ''")?;
    }
    // and from before PDFs and videos
    for (column, kind) in [("page", "INTEGER NOT NULL DEFAULT 1"), ("pages", "INTEGER NOT NULL DEFAULT 0"), ("duration", "REAL NOT NULL DEFAULT 0")] {
        if db.prepare(&format!("SELECT {column} FROM items LIMIT 0")).is_err() {
            db.execute_batch(&format!("ALTER TABLE items ADD COLUMN {column} {kind}"))?;
        }
    }
    Ok(db)
}

/// Pictures copied into the library that have been in the Trash longer than `days`. Those it's not known of count from now.
pub fn old_trash(db: &Connection, days: u32) -> Result<Vec<String>> {
    db.execute("UPDATE items SET trashed_at=unixepoch() WHERE trashed AND trashed_at=0", [])?;
    let mut q = db.prepare("SELECT id FROM items WHERE trashed AND storage='copied' AND trashed_at < unixepoch() - ?1 * 86400")?;
    let ids = q.query_map([days], |r| r.get(0))?.collect();
    ids
}

fn rows<T>(db: &Connection, sql: &str, f: impl Fn(&rusqlite::Row) -> Result<T>) -> Result<Vec<T>> {
    let mut st = db.prepare(sql)?;
    let out = st.query_map([], |r| f(r))?.collect();
    out
}

pub fn items(db: &Connection) -> Result<Vec<Item>> {
    rows(db, "SELECT id,name,path,thumb,ext,width,height,size,storage,folder_id,favorite,trashed,annotation,tags,colors,added_at,source_url,crop,cropped,page,pages,duration,embed,author,location,context,words FROM items ORDER BY added_at, rowid", |r| {
        let path: String = r.get(2)?;
        let storage: String = r.get(8)?;
        let list = |s: String| serde_json::from_str(&s).unwrap_or_default();
        Ok(Item {
            id: r.get(0)?,
            name: r.get(1)?,
            missing: !Path::new(&path).exists(),
            path,
            thumb: r.get(3)?,
            ext: r.get(4)?,
            w: r.get(5)?,
            h: r.get(6)?,
            size: r.get::<_, i64>(7)? as u64,
            storage,
            folder_id: r.get(9)?,
            favorite: r.get(10)?,
            trashed: r.get(11)?,
            notes: r.get(12)?,
            tags: list(r.get(13)?),
            colors: list(r.get(14)?),
            added_at: r.get(15)?,
            source_url: r.get(16)?,
            crop: r.get(17)?,
            cropped: r.get(18)?,
            page: r.get(19)?,
            pages: r.get(20)?,
            duration: r.get(21)?,
            embed: r.get(22)?,
            author: r.get(23)?,
            location: r.get(24)?,
            context: r.get(25)?,
            words: r.get(26)?,
        })
    })
}

pub fn load(db: &Connection) -> Result<Data> {
    Ok(Data {
        items: items(db)?,
        boards: rows(db, "SELECT id,parent_id,name,sort FROM boards ORDER BY sort", |r| {
            Ok(Board { id: r.get(0)?, parent_id: r.get(1)?, name: r.get(2)?, sort: r.get(3)? })
        })?,
        board_items: rows(db, "SELECT board_id,item_id,x,y,width,height,z_index,group_id FROM board_items", |r| {
            Ok(BoardItem { board_id: r.get(0)?, item_id: r.get(1)?, x: r.get(2)?, y: r.get(3)?, w: r.get(4)?, h: r.get(5)?, z: r.get(6)?, group_id: r.get(7)? })
        })?,
        groups: rows(db, "SELECT board_id,id,title FROM \"groups\"", |r| {
            Ok(Group { board_id: r.get(0)?, id: r.get(1)?, title: r.get(2)? })
        })?,
        texts: rows(db, "SELECT board_id,id,group_id,x,y,text,font_size,bold,italic,color,z_index FROM text_nodes", |r| {
            Ok(TextNode { board_id: r.get(0)?, id: r.get(1)?, group_id: r.get(2)?, x: r.get(3)?, y: r.get(4)?, text: r.get(5)?, size: r.get(6)?, bold: r.get(7)?, italic: r.get(8)?, color: r.get(9)?, z: r.get(10)? })
        })?,
        folders: rows(db, "SELECT id,path,name FROM linked_folders ORDER BY name", |r| {
            Ok(Folder { id: r.get(0)?, path: r.get(1)?, name: r.get(2)? })
        })?,
        smart: rows(db, "SELECT id,name,filter FROM smart_folders ORDER BY rowid", |r| {
            Ok(Smart { id: r.get(0)?, name: r.get(1)?, filter: serde_json::from_str(&r.get::<_, String>(2)?).unwrap_or(Value::Null) })
        })?,
        orders: rows(db, "SELECT place,ids FROM orders", |r| Ok((r.get::<_, String>(0)?, serde_json::from_str(&r.get::<_, String>(1)?).unwrap_or_default())))?.into_iter().collect(),
    })
}

pub fn insert_items(db: &mut Connection, items: &[Item]) -> Result<()> {
    let tx = db.transaction()?;
    for i in items {
        tx.execute(
            "INSERT OR IGNORE INTO items (id,name,path,thumb,ext,width,height,size,storage,folder_id,favorite,trashed,annotation,tags,colors,added_at,source_url,embed) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,0,0,'','[]',?11,?12,?13,?14)",
            params![i.id, i.name, i.path, i.thumb, i.ext, i.w, i.h, i.size as i64, i.storage, i.folder_id, serde_json::to_string(&i.colors).unwrap(), i.added_at, i.source_url, i.embed],
        )?;
    }
    tx.commit()
}

/// The order of one place in Grid; none at all puts it back to how it was.
pub fn save_order(db: &Connection, place: &str, ids: &[String]) -> Result<()> {
    if ids.is_empty() {
        db.execute("DELETE FROM orders WHERE place=?1", [place])?;
    } else {
        db.execute("INSERT OR REPLACE INTO orders (place,ids) VALUES (?1,?2)", params![place, serde_json::to_string(ids).unwrap()])?;
    }
    Ok(())
}

/// The words written in a picture, once it's been read; '' when there are none.
pub fn set_words(db: &Connection, id: &str, words: &str) -> Result<()> {
    db.execute("UPDATE items SET words=?2 WHERE id=?1", params![id, words])?;
    Ok(())
}

/// What cropping, or choosing another page, changes: its words are read again after.
pub fn set_picture(db: &Connection, i: &Item) -> Result<()> {
    db.execute("UPDATE items SET crop=?2,cropped=?3,thumb=?4,width=?5,height=?6,size=?7,colors=?8,page=?9,pages=?10,duration=?11,words=NULL WHERE id=?1",
        params![i.id, i.crop, i.cropped, i.thumb, i.w, i.h, i.size as i64, serde_json::to_string(&i.colors).unwrap(), i.page, i.pages, i.duration])?;
    Ok(())
}

/// The cropped file, when there is one.
pub fn cropped(db: &Connection, id: &str) -> Option<String> {
    db.query_row("SELECT cropped FROM items WHERE id=?1", [id], |r| r.get::<_, String>(0)).ok().filter(|p| Path::new(p).is_file())
}

pub fn path_known(db: &Connection, path: &str) -> Result<bool> {
    Ok(db.query_row("SELECT 1 FROM items WHERE path=?1", [path], |_| Ok(())).optional()?.is_some())
}

/// The library's folder was moved or renamed: its pictures are found where they are now.
pub fn rehome(db: &mut Connection, assets: &Path, thumbs: &Path, crops: &Path) -> Result<()> {
    let moved = |path: &str, dir: &Path| {
        let to = dir.join(Path::new(path).file_name()?);
        (!Path::new(path).starts_with(dir) && to.exists()).then(|| to.to_string_lossy().to_string())
    };
    let all = rows(db, "SELECT id,path,thumb,storage,cropped FROM items", |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?, r.get::<_, String>(3)?, r.get::<_, String>(4)?)))?;
    let tx = db.transaction()?;
    for (id, path, thumb, storage, cropped) in all {
        if let Some(to) = moved(&path, assets).filter(|_| storage == "copied") {
            tx.execute("UPDATE OR IGNORE items SET path=?2 WHERE id=?1", params![id, to])?;
        }
        if let Some(to) = moved(&thumb, thumbs) {
            tx.execute("UPDATE items SET thumb=?2 WHERE id=?1", params![id, to])?;
        }
        if let Some(to) = moved(&cropped, crops) {
            tx.execute("UPDATE items SET cropped=?2 WHERE id=?1", params![id, to])?;
        }
    }
    tx.commit()
}

/// The pictures whose files can't be found.
pub fn missing(db: &Connection) -> Result<Vec<String>> {
    let all = rows(db, "SELECT id,path FROM items", |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
    Ok(all.into_iter().filter(|(_, path)| !Path::new(path).exists()).map(|(id, _)| id).collect())
}

/// The file of a picture is somewhere else now.
pub fn set_file(db: &Connection, i: &Item) -> Result<()> {
    db.execute("UPDATE items SET path=?2,ext=?3,storage=?4,folder_id=?5 WHERE id=?1", params![i.id, i.path, i.ext, i.storage, i.folder_id])?;
    set_picture(db, i)
}

/// (path, thumb, ext, storage)
pub fn item_files(db: &Connection, id: &str) -> Result<Option<(String, String, String, String)>> {
    db.query_row("SELECT path,thumb,ext,storage FROM items WHERE id=?1", [id], |r| {
        Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?))
    })
    .optional()
}

pub fn patch_item(db: &Connection, id: &str, patch: &Value) -> Result<()> {
    if let Some(v) = patch.get("favorite").and_then(Value::as_bool) {
        db.execute("UPDATE items SET favorite=?2 WHERE id=?1", params![id, v])?;
    }
    if let Some(v) = patch.get("trashed").and_then(Value::as_bool) {
        db.execute("UPDATE items SET trashed=?2, trashed_at=CASE WHEN ?2 THEN unixepoch() ELSE 0 END WHERE id=?1", params![id, v])?;
    }
    if let Some(v) = patch.get("notes").and_then(Value::as_str) {
        db.execute("UPDATE items SET annotation=?2 WHERE id=?1", params![id, v])?;
    }
    for (key, column) in [("name", "name"), ("sourceUrl", "source_url"), ("embed", "embed"), ("author", "author"), ("location", "location"), ("context", "context")] {
        if let Some(v) = patch.get(key).and_then(Value::as_str) {
            db.execute(&format!("UPDATE items SET {column}=?2 WHERE id=?1"), params![id, v])?;
        }
    }
    for column in ["tags", "colors"] {
        if let Some(v) = patch.get(column).filter(|v| v.is_array()) {
            db.execute(&format!("UPDATE items SET {column}=?2 WHERE id=?1"), params![id, v.to_string()])?;
        }
    }
    Ok(())
}

pub fn remove_item(db: &Connection, id: &str) -> Result<()> {
    db.execute("DELETE FROM board_items WHERE item_id=?1", [id])?;
    db.execute("DELETE FROM items WHERE id=?1", [id])?;
    Ok(())
}

/// Replaces everything placed on one board in a single transaction.
pub fn save_board(db: &mut Connection, board: &str, items: &[BoardItem], groups: &[Group], texts: &[TextNode]) -> Result<()> {
    let tx = db.transaction()?;
    tx.execute("DELETE FROM board_items WHERE board_id=?1", [board])?;
    tx.execute("DELETE FROM \"groups\" WHERE board_id=?1", [board])?;
    tx.execute("DELETE FROM text_nodes WHERE board_id=?1", [board])?;
    for i in items {
        tx.execute("INSERT OR REPLACE INTO board_items (board_id,item_id,x,y,width,height,z_index,group_id) VALUES (?1,?2,?3,?4,?5,?6,?7,?8)",
            params![board, i.item_id, i.x, i.y, i.w, i.h, i.z, i.group_id])?;
    }
    for g in groups {
        tx.execute("INSERT OR REPLACE INTO \"groups\" (id,board_id,title) VALUES (?1,?2,?3)", params![g.id, board, g.title])?;
    }
    for t in texts {
        tx.execute("INSERT OR REPLACE INTO text_nodes (id,board_id,group_id,x,y,text,font_size,bold,italic,color,z_index) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11)",
            params![t.id, board, t.group_id, t.x, t.y, t.text, t.size, t.bold, t.italic, t.color, t.z])?;
    }
    tx.commit()
}

pub fn upsert_board(db: &Connection, b: &Board) -> Result<()> {
    db.execute("INSERT INTO boards (id,parent_id,name,sort) VALUES (?1,?2,?3,?4) ON CONFLICT(id) DO UPDATE SET parent_id=?2,name=?3,sort=?4",
        params![b.id, b.parent_id, b.name, b.sort])?;
    Ok(())
}

pub fn delete_board(db: &mut Connection, id: &str) -> Result<()> {
    let tx = db.transaction()?;
    for sql in ["DELETE FROM boards WHERE id=?1", "DELETE FROM board_items WHERE board_id=?1", "DELETE FROM \"groups\" WHERE board_id=?1", "DELETE FROM text_nodes WHERE board_id=?1", "DELETE FROM orders WHERE place=?1"] {
        tx.execute(sql, [id])?;
    }
    tx.commit()
}
