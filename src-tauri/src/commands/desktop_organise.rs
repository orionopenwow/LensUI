//! Desktop Organise: moves desktop items into folders the person approved, and keeps a journal so
//! every run can be undone.
//!
//! Nothing here runs by itself. The Desktop drawer shows a preview of every move (by file type, by
//! date, or folders Lens Magic suggested), the person ticks what they want and presses the button,
//! and only then is that exact list sent here. Each item is checked again on this side:
//!
//! - it must sit directly on the person's own Desktop (never the shared Public Desktop),
//! - it goes into a folder on the Desktop, or into Documents / Pictures / Videos / Music /
//!   Downloads, never anywhere else,
//! - nothing is ever overwritten (a name already taken becomes "name (2).ext"),
//! - nothing is deleted. Undo moves every item back and removes only folders it made that are
//!   empty again.

use serde::{Deserialize, Serialize};
use std::path::{Component, Path, PathBuf};

/// One move the person approved: an item on the Desktop and the folder it goes into.
#[derive(Debug, Clone, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct OrganiseMove {
    /// Full path of the item on the Desktop.
    pub from: String,
    /// "Images" or "Work/Invoices" (inside the Desktop), or "lib:pictures/Screenshots" (inside a
    /// known folder: documents, pictures, videos, music, downloads).
    pub folder: String,
}

#[derive(Debug, Clone, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MovedItem {
    pub from: String,
    pub to: String,
}

#[derive(Debug, Clone, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SkippedItem {
    pub path: String,
    /// A plain sentence for the person.
    pub reason: String,
}

/// One approved run, as kept in the journal.
#[derive(Debug, Clone, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct OrganiseRun {
    pub id: String,
    /// "Sorted by file type", "Lens Magic suggestion", …
    pub label: String,
    /// ms since 1970.
    pub at: u64,
    pub moves: Vec<MovedItem>,
    /// Folders this run made, outermost first. Undo removes them again if they are empty.
    #[serde(default)]
    pub created: Vec<String>,
    #[serde(default)]
    pub undone: bool,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct OrganiseOutcome {
    /// None when nothing moved.
    pub run: Option<OrganiseRun>,
    pub skipped: Vec<SkippedItem>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct UndoOutcome {
    pub restored: u32,
    pub skipped: Vec<SkippedItem>,
}

/// Most moves one run takes (a desktop with more than this needs a few passes).
pub const MAX_MOVES: usize = 2000;
/// Runs kept in the journal.
pub const MAX_RUNS: usize = 30;
const LIBRARIES: [&str; 5] = ["documents", "pictures", "videos", "music", "downloads"];

// ----- checks (pure) ---------------------------------------------------------------------------

/// A folder name Windows accepts and that stays where it is put: no separators, no `..`, no
/// reserved device names, no trailing dot or space.
pub fn valid_segment(seg: &str) -> bool {
    if seg.is_empty() || seg.len() > 80 || seg != seg.trim() || seg.ends_with('.') {
        return false;
    }
    if seg.chars().any(|c| c < ' ' || "\\/:*?\"<>|".contains(c)) {
        return false;
    }
    if seg.chars().all(|c| c == '.') {
        return false;
    }
    let stem = seg.split('.').next().unwrap_or("").to_ascii_uppercase();
    let reserved = ["CON", "PRN", "AUX", "NUL"];
    if reserved.contains(&stem.as_str()) {
        return false;
    }
    if (stem.starts_with("COM") || stem.starts_with("LPT")) && stem.len() == 4 && stem.as_bytes()[3].is_ascii_digit() {
        return false;
    }
    true
}

/// Where a `folder` string points, given the Desktop and a way to find known folders. At most two
/// levels below the root, each a valid name.
pub fn resolve_folder(folder: &str, desktop: &Path, library: &dyn Fn(&str) -> Option<PathBuf>) -> Result<PathBuf, String> {
    let (root, rest) = match folder.strip_prefix("lib:") {
        Some(r) => {
            let mut parts = r.splitn(2, '/');
            let lib = parts.next().unwrap_or("").to_ascii_lowercase();
            if !LIBRARIES.contains(&lib.as_str()) {
                return Err("That folder isn't one Lens can sort into.".into());
            }
            let root = library(&lib).ok_or_else(|| "Windows didn't say where that folder is.".to_string())?;
            (root, parts.next().unwrap_or("").to_string())
        }
        None => (desktop.to_path_buf(), folder.to_string()),
    };
    let segs: Vec<&str> = rest.split('/').filter(|s| !s.is_empty()).collect();
    if segs.is_empty() && !folder.starts_with("lib:") {
        return Err("Give the folder a name.".into());
    }
    if segs.len() > 2 {
        return Err("Folders can be at most two levels deep.".into());
    }
    if let Some(bad) = segs.iter().find(|s| !valid_segment(s)) {
        return Err(format!("\"{bad}\" can't be a folder name."));
    }
    Ok(segs.iter().fold(root, |p, s| p.join(s)))
}

fn same_path(a: &Path, b: &Path) -> bool {
    let n = |p: &Path| p.to_string_lossy().replace('/', "\\").trim_end_matches('\\').to_lowercase();
    n(a) == n(b)
}

/// True when `p` is `root` or inside it (no `..` tricks: components are compared, not strings).
pub fn inside(p: &Path, root: &Path) -> bool {
    if p.components().any(|c| matches!(c, Component::ParentDir)) {
        return false;
    }
    let lc = |p: &Path| p.components().map(|c| c.as_os_str().to_string_lossy().to_lowercase()).collect::<Vec<_>>();
    let (a, b) = (lc(p), lc(root));
    a.len() >= b.len() && a[..b.len()] == b[..]
}

/// The first free name for `name` in `dir`: "Report.pdf", then "Report (2).pdf", "Report (3).pdf"…
pub fn free_name(dir: &Path, name: &str, taken: &dyn Fn(&Path) -> bool) -> Option<PathBuf> {
    let first = dir.join(name);
    if !taken(&first) {
        return Some(first);
    }
    let (stem, ext) = match name.rfind('.') {
        Some(i) if i > 0 => (&name[..i], &name[i..]),
        _ => (name, ""),
    };
    (2..1000).map(|n| dir.join(format!("{stem} ({n}){ext}"))).find(|p| !taken(p))
}

fn plain_io(e: &std::io::Error) -> String {
    // ERROR_NOT_SAME_DEVICE (17) on Windows, EXDEV (18) elsewhere.
    let other_drive = if cfg!(windows) { e.raw_os_error() == Some(17) } else { e.raw_os_error() == Some(18) };
    if other_drive {
        return "That folder is on another drive, so Lens left it where it is.".into();
    }
    match e.kind() {
        std::io::ErrorKind::PermissionDenied => "Windows wouldn't let Lens move it. It may be open in another app.".into(),
        std::io::ErrorKind::NotFound => "It's no longer on the Desktop.".into(),
        _ => "Windows couldn't move it.".into(),
    }
}

// ----- apply and undo (filesystem, roots passed in so tests use a scratch folder) ---------------

/// Moves each approved item. Returns the run (None if nothing moved) and what was left alone.
pub fn apply_in(
    desktop: &Path,
    library: &dyn Fn(&str) -> Option<PathBuf>,
    moves: &[OrganiseMove],
    label: &str,
    now_ms: u64,
) -> OrganiseOutcome {
    let mut done: Vec<MovedItem> = Vec::new();
    let mut created: Vec<String> = Vec::new();
    let mut skipped: Vec<SkippedItem> = Vec::new();
    let skip = |skipped: &mut Vec<SkippedItem>, path: &str, why: &str| skipped.push(SkippedItem { path: path.to_string(), reason: why.to_string() });
    let desk_real = std::fs::canonicalize(desktop).unwrap_or_else(|_| desktop.to_path_buf());
    let mut seen: Vec<String> = Vec::new();

    for (i, m) in moves.iter().enumerate() {
        if i >= MAX_MOVES {
            skip(&mut skipped, &m.from, "Too many items for one go. Run Organise again for the rest.");
            continue;
        }
        let from = PathBuf::from(&m.from);
        let key = m.from.to_lowercase();
        if seen.contains(&key) {
            continue;
        }
        seen.push(key);
        let Some(name) = from.file_name().map(|n| n.to_string_lossy().to_string()) else {
            skip(&mut skipped, &m.from, "That isn't a desktop item.");
            continue;
        };
        if from.components().any(|c| matches!(c, Component::ParentDir)) {
            skip(&mut skipped, &m.from, "That isn't a desktop item.");
            continue;
        }
        // Directly on the person's own Desktop, checked on the real (resolved) parent folder.
        let parent_ok = from
            .parent()
            .and_then(|p| std::fs::canonicalize(p).ok())
            .map(|p| same_path(&p, &desk_real))
            .unwrap_or(false);
        if !parent_ok {
            skip(&mut skipped, &m.from, "It isn't on your own Desktop, so Lens left it alone.");
            continue;
        }
        if name.eq_ignore_ascii_case("desktop.ini") {
            skip(&mut skipped, &m.from, "Windows needs that file where it is.");
            continue;
        }
        if std::fs::symlink_metadata(&from).is_err() {
            skip(&mut skipped, &m.from, "It's no longer on the Desktop.");
            continue;
        }
        let dest = match resolve_folder(&m.folder, desktop, library) {
            Ok(d) => d,
            Err(why) => {
                skip(&mut skipped, &m.from, &why);
                continue;
            }
        };
        if inside(&dest, &from) {
            skip(&mut skipped, &m.from, "A folder can't go inside itself.");
            continue;
        }
        // Make the folder (and remember each level Lens made, for undo).
        let mut missing: Vec<PathBuf> = dest.ancestors().take_while(|a| !a.exists()).map(Path::to_path_buf).collect();
        missing.reverse();
        if !missing.is_empty() {
            if let Err(e) = std::fs::create_dir_all(&dest) {
                skip(&mut skipped, &m.from, &plain_io(&e));
                continue;
            }
            created.extend(missing.iter().map(|p| p.to_string_lossy().to_string()));
        } else if !dest.is_dir() {
            skip(&mut skipped, &m.from, "Something that isn't a folder already has that name.");
            continue;
        }
        let Some(to) = free_name(&dest, &name, &|p| std::fs::symlink_metadata(p).is_ok()) else {
            skip(&mut skipped, &m.from, "That folder already holds too many items with this name.");
            continue;
        };
        match std::fs::rename(&from, &to) {
            Ok(()) => done.push(MovedItem { from: m.from.clone(), to: to.to_string_lossy().to_string() }),
            Err(e) => skip(&mut skipped, &m.from, &plain_io(&e)),
        }
    }

    // Folders made for items that then couldn't move are removed again (only if still empty).
    let used: Vec<&str> = done.iter().map(|d| d.to.as_str()).collect();
    created.retain(|c| {
        let keep = used.iter().any(|u| inside(Path::new(u), Path::new(c)));
        if !keep {
            let _ = std::fs::remove_dir(c);
        }
        keep
    });

    let run = (!done.is_empty()).then(|| OrganiseRun {
        id: format!("run-{now_ms:x}"),
        label: label.chars().take(80).collect(),
        at: now_ms,
        moves: done,
        created,
        undone: false,
    });
    OrganiseOutcome { run, skipped }
}

/// Puts every item of `run` back where it was. Never overwrites: an item whose old place is taken
/// again, or that was moved on since, is left where it is and reported.
pub fn undo_in(run: &OrganiseRun) -> UndoOutcome {
    let mut restored = 0;
    let mut skipped = Vec::new();
    for m in run.moves.iter().rev() {
        let (from, to) = (Path::new(&m.from), Path::new(&m.to));
        if std::fs::symlink_metadata(to).is_err() {
            skipped.push(SkippedItem { path: m.from.clone(), reason: "It's no longer where Lens put it.".into() });
            continue;
        }
        if std::fs::symlink_metadata(from).is_ok() {
            skipped.push(SkippedItem { path: m.from.clone(), reason: "Something new has its old name on the Desktop.".into() });
            continue;
        }
        match std::fs::rename(to, from) {
            Ok(()) => restored += 1,
            Err(e) => skipped.push(SkippedItem { path: m.from.clone(), reason: plain_io(&e) }),
        }
    }
    // Innermost first; remove_dir only ever removes an empty folder.
    for c in run.created.iter().rev() {
        let _ = std::fs::remove_dir(c);
    }
    UndoOutcome { restored, skipped }
}

// ----- journal -----------------------------------------------------------------------------------

fn journal_path() -> PathBuf {
    crate::config::config_dir().join("desktop_organise.json")
}

pub fn load_runs_from(path: &Path) -> Vec<OrganiseRun> {
    std::fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str::<Vec<OrganiseRun>>(&s).ok())
        .unwrap_or_default()
}

pub fn save_runs_to(path: &Path, runs: &[OrganiseRun]) -> Result<(), String> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let start = runs.len().saturating_sub(MAX_RUNS);
    let body = serde_json::to_string_pretty(&runs[start..]).map_err(|e| e.to_string())?;
    let tmp = path.with_extension("json.tmp");
    std::fs::write(&tmp, body).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, path).map_err(|e| e.to_string())
}

static JOURNAL: std::sync::Mutex<()> = std::sync::Mutex::new(());

fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn desktop() -> Result<PathBuf, String> {
    crate::desktop_shortcut::desktop_dir()
        .filter(|d| d.is_dir())
        .ok_or_else(|| "Windows didn't say where your Desktop is.".to_string())
}

// ----- commands ------------------------------------------------------------------------------

/// Moves exactly the items the person approved in the preview. Every run lands in the journal.
#[tauri::command]
pub(crate) async fn desktop_organise_apply(moves: Vec<OrganiseMove>, label: String) -> Result<OrganiseOutcome, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let desk = desktop()?;
        let _g = JOURNAL.lock().unwrap_or_else(|e| e.into_inner());
        let out = apply_in(&desk, &crate::desktop_shortcut::known_folder, &moves, &label, now_ms());
        if let Some(run) = &out.run {
            let mut runs = load_runs_from(&journal_path());
            runs.push(run.clone());
            // The files have already moved: a journal that can't be written is reported, so the
            // person knows undo won't be offered after a restart.
            save_runs_to(&journal_path(), &runs).map_err(|_| "Moved, but Lens couldn't save the undo history.".to_string())?;
        }
        Ok(out)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Recent runs, newest first.
#[tauri::command]
pub(crate) fn desktop_organise_history() -> Vec<OrganiseRun> {
    let mut runs = load_runs_from(&journal_path());
    runs.reverse();
    runs
}

/// Undoes one run from the journal.
#[tauri::command]
pub(crate) async fn desktop_organise_undo(id: String) -> Result<UndoOutcome, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let _g = JOURNAL.lock().unwrap_or_else(|e| e.into_inner());
        let mut runs = load_runs_from(&journal_path());
        let run = runs.iter_mut().find(|r| r.id == id).ok_or_else(|| "That change isn't in the history any more.".to_string())?;
        if run.undone {
            return Err("That change was already undone.".into());
        }
        let out = undo_in(run);
        run.undone = true;
        save_runs_to(&journal_path(), &runs)?;
        Ok(out)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Shows a desktop item (or a folder Organise made) selected in File Explorer. Only paths on the
/// Desktop or in the known folders Organise sorts into.
#[tauri::command]
pub(crate) fn desktop_reveal_cmd(path: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    let mut roots: Vec<PathBuf> = Vec::new();
    roots.extend(crate::desktop_shortcut::desktop_dir());
    if let Ok(public) = std::env::var("PUBLIC") {
        roots.push(PathBuf::from(public).join("Desktop"));
    }
    roots.extend(LIBRARIES.iter().filter_map(|l| crate::desktop_shortcut::known_folder(l)));
    if !roots.iter().any(|r| inside(&p, r)) {
        return Err("Lens only shows desktop items here.".into());
    }
    crate::win_windows::launch_path_advanced(&path, "reveal")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch(tag: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("lens-organise-{}-{tag}-{}", std::process::id(), now_ms()));
        std::fs::create_dir_all(d.join("Desktop")).unwrap();
        std::fs::create_dir_all(d.join("Pictures")).unwrap();
        d
    }
    fn touch(p: &Path) {
        std::fs::write(p, b"x").unwrap();
    }
    fn mv(from: &Path, folder: &str) -> OrganiseMove {
        OrganiseMove { from: from.to_string_lossy().to_string(), folder: folder.into() }
    }

    #[test]
    fn folder_names_windows_accepts() {
        for ok in ["Images", "Work stuff", "2026-11", "a.b", "Ünïcödé"] {
            assert!(valid_segment(ok), "{ok}");
        }
        for bad in ["", " lead", "trail ", "dot.", "..", ".", "a/b", "a\\b", "c:", "CON", "con.txt", "COM1", "lpt9", "q?", "x".repeat(81).as_str()] {
            assert!(!valid_segment(bad), "{bad}");
        }
        assert!(valid_segment("COMMON"));
    }

    #[test]
    fn folders_resolve_inside_the_desktop_or_a_known_folder_only() {
        let desk = Path::new("/u/Desktop");
        let lib = |n: &str| (n == "pictures").then(|| PathBuf::from("/u/Pictures"));
        assert_eq!(resolve_folder("Images", desk, &lib).unwrap(), PathBuf::from("/u/Desktop/Images"));
        assert_eq!(resolve_folder("Work/Invoices", desk, &lib).unwrap(), PathBuf::from("/u/Desktop/Work/Invoices"));
        assert_eq!(resolve_folder("lib:pictures/Shots", desk, &lib).unwrap(), PathBuf::from("/u/Pictures/Shots"));
        assert_eq!(resolve_folder("lib:pictures", desk, &lib).unwrap(), PathBuf::from("/u/Pictures"));
        assert!(resolve_folder("../Windows", desk, &lib).is_err());
        assert!(resolve_folder("a/b/c", desk, &lib).is_err());
        assert!(resolve_folder("lib:system32", desk, &lib).is_err());
        assert!(resolve_folder("lib:videos", desk, &lib).is_err()); // not known here
        assert!(resolve_folder("", desk, &lib).is_err());
        assert!(resolve_folder("C:\\Windows", desk, &lib).is_err());
    }

    #[test]
    fn free_names_never_overwrite() {
        let taken = |p: &Path| {
            let n = p.file_name().unwrap().to_string_lossy().to_string();
            n == "a.pdf" || n == "a (2).pdf" || n == "notes"
        };
        assert_eq!(free_name(Path::new("/d"), "b.pdf", &taken).unwrap(), PathBuf::from("/d/b.pdf"));
        assert_eq!(free_name(Path::new("/d"), "a.pdf", &taken).unwrap(), PathBuf::from("/d/a (3).pdf"));
        assert_eq!(free_name(Path::new("/d"), "notes", &taken).unwrap(), PathBuf::from("/d/notes (2)"));
        assert_eq!(free_name(Path::new("/d"), ".env", &|p: &Path| p.ends_with(".env")).unwrap(), PathBuf::from("/d/.env (2)"));
    }

    #[test]
    fn inside_compares_components() {
        assert!(inside(Path::new("/u/Desktop/a"), Path::new("/u/Desktop")));
        assert!(inside(Path::new("/U/desktop/A"), Path::new("/u/Desktop")));
        assert!(!inside(Path::new("/u/Desktop2/a"), Path::new("/u/Desktop")));
        assert!(!inside(Path::new("/u/Desktop/../Windows"), Path::new("/u/Desktop")));
    }

    #[test]
    fn apply_moves_approved_items_and_undo_puts_them_back() {
        let root = scratch("roundtrip");
        let desk = root.join("Desktop");
        let lib = |n: &str| (n == "pictures").then(|| root.join("Pictures"));
        touch(&desk.join("photo.png"));
        touch(&desk.join("report.pdf"));
        std::fs::create_dir_all(desk.join("Documents")).unwrap();
        touch(&desk.join("Documents").join("report.pdf")); // already taken in the destination
        std::fs::create_dir_all(desk.join("project")).unwrap();

        let out = apply_in(
            &desk,
            &lib,
            &[
                mv(&desk.join("photo.png"), "lib:pictures/From Desktop"),
                mv(&desk.join("report.pdf"), "Documents"),
                mv(&desk.join("project"), "project/inner"), // into itself
                mv(&root.join("elsewhere.txt"), "Docs"),    // not on the Desktop
                mv(&desk.join("gone.txt"), "Docs"),         // not there
            ],
            "Sorted by file type",
            1,
        );
        let run = out.run.clone().expect("a run");
        assert_eq!(run.moves.len(), 2);
        assert_eq!(out.skipped.len(), 3, "{:?}", out.skipped);
        assert!(root.join("Pictures/From Desktop/photo.png").exists());
        assert!(desk.join("Documents/report (2).pdf").exists(), "never overwrites");
        assert!(desk.join("Documents/report.pdf").exists());
        assert!(!desk.join("Docs").exists(), "no empty folders left for skipped items");
        assert!(!desk.join("project/inner").exists());
        assert_eq!(run.created, vec![root.join("Pictures").join("From Desktop").to_string_lossy().to_string()]);

        let undo = undo_in(&run);
        assert_eq!(undo.restored, 2);
        assert!(desk.join("photo.png").exists());
        assert!(desk.join("report.pdf").exists());
        assert!(desk.join("Documents/report.pdf").exists(), "the file that was already there stays");
        assert!(!root.join("Pictures/From Desktop").exists(), "folders Lens made are removed when empty");
        assert!(desk.join("Documents").exists(), "folders Lens didn't make stay");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn undo_never_overwrites_a_new_item_with_the_old_name() {
        let root = scratch("clash");
        let desk = root.join("Desktop");
        touch(&desk.join("a.txt"));
        let run = apply_in(&desk, &|_: &str| None, &[mv(&desk.join("a.txt"), "Text")], "t", 2).run.unwrap();
        std::fs::write(desk.join("a.txt"), b"new").unwrap();
        let undo = undo_in(&run);
        assert_eq!(undo.restored, 0);
        assert_eq!(undo.skipped.len(), 1);
        assert_eq!(std::fs::read(desk.join("a.txt")).unwrap(), b"new");
        assert!(desk.join("Text/a.txt").exists(), "and the folder with an item in it stays");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn the_journal_keeps_the_latest_runs() {
        let root = scratch("journal");
        let path = root.join("j.json");
        let runs: Vec<OrganiseRun> = (0..(MAX_RUNS + 5) as u64)
            .map(|i| OrganiseRun { id: format!("r{i}"), label: "x".into(), at: i, moves: vec![], created: vec![], undone: false })
            .collect();
        save_runs_to(&path, &runs).unwrap();
        let back = load_runs_from(&path);
        assert_eq!(back.len(), MAX_RUNS);
        assert_eq!(back.last().unwrap().id, format!("r{}", MAX_RUNS + 4));
        assert!(load_runs_from(&root.join("missing.json")).is_empty());
        let _ = std::fs::remove_dir_all(&root);
    }
}
