//! Picks what the "Recent files and windows" lists show. Pure: the caller gathers signals (Windows
//! Recent shortcuts, already resolved to their targets, and the newest entries in the user's own
//! folders) and this module filters out noise, merges repeats and ranks what is left.
//!
//! Read only. Nothing here touches the user's Recent items or files.

use std::collections::HashMap;

/// Where a signal came from.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SignalSource {
    /// A shortcut in `%APPDATA%\Microsoft\Windows\Recent`: the user opened this.
    RecentShortcut,
    /// A top-level entry in Desktop, Downloads, Documents, Pictures or Screenshots, by mtime.
    FolderScan,
}

/// One piece of evidence that the user touched a path recently.
#[derive(Debug, Clone)]
pub struct Signal {
    /// The real file or folder (a shortcut's target, never the shortcut itself).
    pub path: String,
    pub is_dir: bool,
    pub age_secs: u64,
    pub source: SignalSource,
}

/// One row the lists show, best first.
#[derive(Debug, Clone, PartialEq)]
pub struct Ranked {
    pub path: String,
    pub is_dir: bool,
    pub age_secs: u64,
    /// How many signals pointed here (opens, plus files folded into a folder row).
    pub hits: u32,
    pub score: f64,
}

/// A file older than this only shows if there is nothing better.
const STALE_SECS: u64 = 60 * 86_400;
/// Recency halves every this many hours.
const HALF_LIFE_HOURS: f64 = 30.0;
/// More files than this from one folder fold into a row for the folder.
const PER_FOLDER_FILES: usize = 2;

/// Folder names that are worth a row on their own (compared lowercased).
const MEANINGFUL_FOLDERS: &[&str] = &[
    "screenshots",
    "screen recordings",
    "captures",
    "downloads",
    "desktop",
    "documents",
    "pictures",
    "videos",
    "music",
    "camera roll",
    "onedrive",
    "dropbox",
    "projects",
    "repos",
    "source",
    "src",
    "github",
    "dev",
    "code",
    "work",
];

/// File extensions that are never something the user meant to open.
const NOISE_EXTS: &[&str] = &[
    "tmp", "temp", "crdownload", "part", "partial", "download", "opdownload", "lnk", "url", "ini",
    "dat", "db", "sys", "dll", "etl", "blf", "regtrans-ms", "lock", "lck", "bak", "old",
];

/// File names that are Windows housekeeping (compared lowercased).
const NOISE_NAMES: &[&str] = &["desktop.ini", "thumbs.db", "ntuser.dat", ".ds_store", "$recycle.bin"];

/// Path pieces that mark system, app-data or temporary locations (lowercased, backslashes).
const NOISE_SEGMENTS: &[&str] = &[
    "\\windows\\",
    "\\program files\\",
    "\\program files (x86)\\",
    "\\programdata\\",
    "\\$recycle.bin\\",
    "\\system volume information\\",
    "\\appdata\\",
    "\\temp\\",
    "\\tmp\\",
    "\\node_modules\\",
    "\\.git\\",
    "\\windowsapps\\",
];

/// Lowercase, backslashes, no trailing slash: two spellings of one path compare equal.
pub fn path_key(path: &str) -> String {
    let mut k = path.trim().replace('/', "\\").to_lowercase();
    while k.len() > 3 && k.ends_with('\\') {
        k.pop();
    }
    k
}

/// The last path component, as written.
pub fn file_name(path: &str) -> &str {
    let trimmed = path.trim_end_matches(['\\', '/']);
    trimmed.rsplit(['\\', '/']).next().unwrap_or(trimmed)
}

/// The parent folder, as written (`None` for a drive root or a bare name).
pub fn parent_path(path: &str) -> Option<&str> {
    let trimmed = path.trim_end_matches(['\\', '/']);
    let idx = trimmed.rfind(['\\', '/'])?;
    let parent = &trimmed[..idx];
    if parent.is_empty() || parent.ends_with(':') {
        // "C:\file" lives in "C:\" - keep the slash so it is still a path.
        return if parent.ends_with(':') { Some(&trimmed[..idx + 1]) } else { None };
    }
    Some(parent)
}

fn ext_of(name: &str) -> String {
    match name.rsplit_once('.') {
        Some((stem, ext)) if !stem.is_empty() => ext.to_lowercase(),
        _ => String::new(),
    }
}

/// Windows names copies "foo (2)", "foo (428)". Drops that counter.
pub fn strip_copy_counter(stem: &str) -> &str {
    let t = stem.trim_end();
    if let Some(open) = t.rfind(" (") {
        let inner = &t[open + 2..];
        if let Some(num) = inner.strip_suffix(')') {
            if !num.is_empty() && num.chars().all(|c| c.is_ascii_digit()) {
                return &t[..open];
            }
        }
    }
    t
}

/// Whether a Recent shortcut's name shows it points at a protocol link or a shell page rather than
/// a file: `ms-screenclip:?source=PrintScreen` is saved as "ms-screenclip---source=PrintScreen",
/// `ms-gamingoverlay://...` as "ms-gamingoverlay---", `steam://rungameid/1` as "steam---rungameid-1".
pub fn is_protocol_shortcut_name(stem: &str) -> bool {
    let s = strip_copy_counter(stem).trim().to_lowercase();
    if s.is_empty() {
        return true;
    }
    if s.starts_with("ms-") || s.starts_with("microsoft.") || s.starts_with("shell-") {
        return true;
    }
    if s.contains("::{") || s.starts_with('{') {
        return true;
    }
    // "<scheme>--" where the colon (and maybe "?" or "//") became dashes.
    if let Some(idx) = s.find("--") {
        let scheme = &s[..idx];
        let is_scheme = !scheme.is_empty()
            && scheme.len() <= 32
            && scheme.chars().next().is_some_and(|c| c.is_ascii_alphabetic())
            && scheme
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '.' || c == '+');
        if is_scheme && (s[idx..].contains('=') || s[idx..].starts_with("---") || s.ends_with("--")) {
            return true;
        }
    }
    // Query strings never appear in a file name the user saved.
    s.contains('=') && (s.contains("pid") || s.contains("source") || s.contains("windowid") || s.contains('&'))
}

/// Whether a path is a real local or network file-system path (not a URI or shell page).
fn is_fs_path(path: &str) -> bool {
    let b = path.as_bytes();
    let drive = b.len() >= 3 && b[0].is_ascii_alphabetic() && b[1] == b':' && (b[2] == b'\\' || b[2] == b'/');
    let unc = path.starts_with("\\\\") && !path.starts_with("\\\\?\\") && !path.starts_with("\\\\.\\");
    drive || unc
}

/// Whether a resolved path is something nobody wants in a recent list: system and program folders,
/// app data, temp and download leftovers, Office lock files, hidden and housekeeping files.
pub fn is_noise_path(path: &str, is_dir: bool) -> bool {
    if !is_fs_path(path) {
        return true;
    }
    let key = path_key(path);
    if key.len() <= 3 {
        // A drive root.
        return true;
    }
    let probe = format!("{key}\\");
    if NOISE_SEGMENTS.iter().any(|seg| probe.contains(seg)) {
        return true;
    }
    let name = file_name(&key);
    if name.starts_with('.') || name.starts_with("~$") || (name.starts_with('~') && name.ends_with(".tmp")) {
        return true;
    }
    if NOISE_NAMES.contains(&name) {
        return true;
    }
    if !is_dir {
        let ext = ext_of(name);
        if NOISE_EXTS.contains(&ext.as_str()) {
            return true;
        }
    }
    false
}

/// How much a row of this kind is worth before recency and frequency.
fn kind_weight(path: &str, is_dir: bool, is_project: &dyn Fn(&str) -> bool) -> f64 {
    if !is_dir {
        return 1.0;
    }
    let name = file_name(path).to_lowercase();
    if MEANINGFUL_FOLDERS.contains(&name.as_str()) || is_project(path) {
        0.9
    } else {
        0.65
    }
}

fn recency(age_secs: u64) -> f64 {
    let hours = age_secs as f64 / 3600.0;
    0.5_f64.powf(hours / HALF_LIFE_HOURS)
}

fn score(age_secs: u64, hits: u32, weight: f64) -> f64 {
    let freq = (1.0 + hits.saturating_sub(1) as f64).ln() * 0.25;
    let stale = if age_secs > STALE_SECS { 0.25 } else { 1.0 };
    weight * (recency(age_secs) + freq) * stale
}

struct Entry {
    path: String,
    is_dir: bool,
    age_secs: u64,
    hits: u32,
    opened: bool,
}

/// Turns raw signals into at most `limit` rows, best first.
///
/// - drops noise (see [`is_noise_path`]) and anything under `exclude` exactly (the Quick folders card
///   already shows those);
/// - merges every signal for one path: newest age wins, each one adds a hit;
/// - when one folder holds more than a couple of the candidates (a Screenshots folder after a
///   burst of captures), keeps its newest files and folds the rest into a row for the folder;
/// - ranks by recency (half-life ~30 h) plus frequency, favouring files the user opened over
///   folders and named folders (Screenshots, Downloads, project folders) over anonymous ones.
pub fn rank(
    signals: Vec<Signal>,
    exclude: &[String],
    is_project: &dyn Fn(&str) -> bool,
    limit: usize,
) -> Vec<Ranked> {
    let excluded: Vec<String> = exclude.iter().map(|p| path_key(p)).collect();
    let mut by_key: HashMap<String, Entry> = HashMap::new();
    for s in signals {
        if is_noise_path(&s.path, s.is_dir) {
            continue;
        }
        let key = path_key(&s.path);
        let opened = s.source == SignalSource::RecentShortcut;
        by_key
            .entry(key)
            .and_modify(|e| {
                e.hits += 1;
                e.opened |= opened;
                if s.age_secs < e.age_secs {
                    e.age_secs = s.age_secs;
                }
            })
            .or_insert(Entry {
                path: s.path.trim().to_string(),
                is_dir: s.is_dir,
                age_secs: s.age_secs,
                hits: 1,
                opened,
            });
    }

    // A file the user opened is also a visit to its folder: if that folder is a row of its own,
    // count it (Windows drops a shortcut for the folder too, but only keeps one per name).
    let opened_parents: Vec<String> = by_key
        .values()
        .filter(|e| !e.is_dir && e.opened)
        .filter_map(|e| parent_path(&e.path).map(path_key))
        .collect();
    for parent in opened_parents {
        if let Some(folder) = by_key.get_mut(&parent) {
            if folder.is_dir {
                folder.hits += 1;
            }
        }
    }

    // Fold bursts of files from one folder into the folder.
    let mut files_by_parent: HashMap<String, Vec<String>> = HashMap::new();
    for (key, e) in &by_key {
        if e.is_dir {
            continue;
        }
        if let Some(parent) = parent_path(&e.path) {
            files_by_parent.entry(path_key(parent)).or_default().push(key.clone());
        }
    }
    for (parent_key, mut keys) in files_by_parent {
        if keys.len() <= PER_FOLDER_FILES {
            continue;
        }
        keys.sort_by_key(|k| by_key[k].age_secs);
        let folded: Vec<String> = keys.split_off(PER_FOLDER_FILES);
        let newest_folded = folded.iter().map(|k| by_key[k].age_secs).min().unwrap_or(u64::MAX);
        let parent_path_str = by_key
            .get(&folded[0])
            .and_then(|e| parent_path(&e.path))
            .map(str::to_string)
            .unwrap_or_default();
        for k in &folded {
            by_key.remove(k);
        }
        if excluded.contains(&parent_key) || is_noise_path(&parent_path_str, true) {
            continue;
        }
        let n = folded.len() as u32;
        by_key
            .entry(parent_key)
            .and_modify(|e| {
                e.hits += n;
                e.age_secs = e.age_secs.min(newest_folded);
            })
            .or_insert(Entry {
                path: parent_path_str,
                is_dir: true,
                age_secs: newest_folded,
                hits: n,
                opened: false,
            });
    }

    let mut out: Vec<Ranked> = by_key
        .into_iter()
        .filter(|(k, _)| !excluded.contains(k))
        .map(|(_, e)| {
            let mut w = kind_weight(&e.path, e.is_dir, is_project);
            if e.opened {
                // The user actually opened it, not just something that changed on disk.
                w *= 1.15;
            }
            Ranked {
                score: score(e.age_secs, e.hits, w),
                path: e.path,
                is_dir: e.is_dir,
                age_secs: e.age_secs,
                hits: e.hits,
            }
        })
        .collect();
    out.sort_by(|a, b| {
        b.score
            .partial_cmp(&a.score)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then(a.age_secs.cmp(&b.age_secs))
            .then_with(|| a.path.cmp(&b.path))
    });
    out.truncate(limit);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    const H: u64 = 3600;

    fn sig(path: &str, is_dir: bool, age: u64, source: SignalSource) -> Signal {
        Signal { path: path.into(), is_dir, age_secs: age, source }
    }
    fn opened(path: &str, age: u64) -> Signal {
        sig(path, false, age, SignalSource::RecentShortcut)
    }
    fn scanned(path: &str, is_dir: bool, age: u64) -> Signal {
        sig(path, is_dir, age, SignalSource::FolderScan)
    }
    fn no_projects(_: &str) -> bool {
        false
    }
    fn paths(r: &[Ranked]) -> Vec<&str> {
        r.iter().map(|x| x.path.as_str()).collect()
    }

    #[test]
    fn protocol_shortcut_names_are_spotted() {
        for junk in [
            "ms-screenclip---source=PrintScreen (428)",
            "ms-screenclip---source=PrintScreen",
            "ms-gamingoverlay--startuptips-pid=34976&WindowId=1967808",
            "ms-gamingoverlay--- (39)",
            "ms-settings--display",
            "steam---rungameid-570",
            "discord---",
            "::{20D04FE0-3AEA-1069-A2D8-08002B30309D}",
        ] {
            assert!(is_protocol_shortcut_name(junk), "{junk}");
        }
        for real in [
            "Quarterly report.docx",
            "Screenshots",
            "LensUI",
            "my--notes.txt",
            "Invoice (2).pdf",
            "a=b maths.txt",
        ] {
            assert!(!is_protocol_shortcut_name(real), "{real}");
        }
    }

    #[test]
    fn copy_counter_is_stripped() {
        assert_eq!(strip_copy_counter("ms-gamingoverlay--- (39)"), "ms-gamingoverlay---");
        assert_eq!(strip_copy_counter("Invoice (2)"), "Invoice");
        assert_eq!(strip_copy_counter("Notes (draft)"), "Notes (draft)");
        assert_eq!(strip_copy_counter("Plain"), "Plain");
    }

    #[test]
    fn system_temp_and_housekeeping_paths_are_noise() {
        for (p, d) in [
            ("C:\\Windows\\System32\\notepad.exe", false),
            ("C:\\Program Files\\App\\readme.txt", false),
            ("C:\\Users\\c\\AppData\\Local\\Temp\\x.txt", false),
            ("C:\\Users\\c\\AppData\\Roaming\\Microsoft\\Windows\\Recent", true),
            ("C:\\Users\\c\\Downloads\\setup.exe.crdownload", false),
            ("C:\\Users\\c\\Documents\\~$report.docx", false),
            ("C:\\Users\\c\\Desktop\\desktop.ini", false),
            ("C:\\Users\\c\\Desktop\\Chrome.lnk", false),
            ("C:\\Users\\c\\code\\app\\node_modules\\x\\index.js", false),
            ("C:\\", true),
            ("ms-screenclip:?source=PrintScreen", false),
            ("shell:::{20D04FE0}", true),
            ("https://example.com/a.pdf", false),
        ] {
            assert!(is_noise_path(p, d), "{p}");
        }
        for (p, d) in [
            ("C:\\Users\\c\\Pictures\\Screenshots", true),
            ("C:\\Users\\c\\Downloads\\invoice.pdf", false),
            ("D:\\Projects\\LensUI", true),
            ("\\\\nas\\share\\photo.jpg", false),
            ("C:\\Users\\c\\Documents\\notes.temperature.csv", false),
        ] {
            assert!(!is_noise_path(p, d), "{p}");
        }
    }

    #[test]
    fn paths_split_cleanly() {
        assert_eq!(file_name("C:\\a\\b.txt"), "b.txt");
        assert_eq!(file_name("C:\\a\\dir\\"), "dir");
        assert_eq!(parent_path("C:\\a\\b.txt"), Some("C:\\a"));
        assert_eq!(parent_path("C:\\b.txt"), Some("C:\\"));
        assert_eq!(parent_path("b.txt"), None);
        assert_eq!(path_key("C:/Users/C/Docs/"), "c:\\users\\c\\docs");
    }

    #[test]
    fn duplicates_merge_into_one_row_with_more_hits() {
        let r = rank(
            vec![
                opened("C:\\Users\\c\\Documents\\plan.md", 5 * H),
                opened("c:\\users\\c\\documents\\PLAN.md", 2 * H),
                scanned("C:\\Users\\c\\Documents\\plan.md", false, 2 * H),
            ],
            &[],
            &no_projects,
            10,
        );
        assert_eq!(r.len(), 1);
        assert_eq!(r[0].hits, 3);
        assert_eq!(r[0].age_secs, 2 * H);
    }

    #[test]
    fn screenshot_bursts_fold_into_the_screenshots_folder() {
        let dir = "C:\\Users\\c\\Pictures\\Screenshots";
        let mut s: Vec<Signal> = (0..12)
            .map(|i| scanned(&format!("{dir}\\Screenshot {i}.png"), false, (i + 1) * 60))
            .collect();
        s.push(opened("C:\\Users\\c\\Documents\\plan.md", 3 * H));
        let r = rank(s, &[], &no_projects, 10);
        let p = paths(&r);
        assert!(p.contains(&dir), "{p:?}");
        let shots = p.iter().filter(|x| x.contains("Screenshot ")).count();
        assert_eq!(shots, PER_FOLDER_FILES, "{p:?}");
        assert!(p.contains(&"C:\\Users\\c\\Documents\\plan.md"));
        let folder = r.iter().find(|x| x.path == dir).unwrap();
        assert!(folder.is_dir);
        assert_eq!(folder.hits, 10);
    }

    #[test]
    fn quick_folder_roots_are_left_to_their_own_card() {
        let downloads = "C:\\Users\\c\\Downloads".to_string();
        let mut s: Vec<Signal> = (0..6)
            .map(|i| scanned(&format!("{downloads}\\file{i}.zip"), false, (i + 1) * 60))
            .collect();
        s.push(sig(&downloads, true, 30, SignalSource::RecentShortcut));
        let r = rank(s, std::slice::from_ref(&downloads), &no_projects, 10);
        assert!(!paths(&r).contains(&downloads.as_str()));
        assert_eq!(r.len(), PER_FOLDER_FILES);
    }

    #[test]
    fn frequency_lifts_a_folder_opened_often() {
        let mut s = vec![scanned("C:\\Users\\c\\Desktop\\new.txt", false, 4 * H)];
        for i in 0..6 {
            s.push(sig("D:\\Work\\Client", true, 5 * H + i * 60, SignalSource::RecentShortcut));
        }
        let r = rank(s, &[], &no_projects, 10);
        assert_eq!(r[0].path, "D:\\Work\\Client");
    }

    #[test]
    fn opening_files_in_a_folder_counts_toward_the_folder() {
        let r = rank(
            vec![
                sig("D:\\Projects\\Site", true, 6 * H, SignalSource::RecentShortcut),
                opened("D:\\Projects\\Site\\index.html", 6 * H),
                opened("D:\\Projects\\Site\\style.css", 7 * H),
            ],
            &[],
            &no_projects,
            10,
        );
        let folder = r.iter().find(|x| x.path == "D:\\Projects\\Site").unwrap();
        assert_eq!(folder.hits, 3);
    }

    #[test]
    fn recency_still_wins_between_equals() {
        let r = rank(
            vec![opened("C:\\a\\old.pdf", 50 * H), opened("C:\\b\\new.pdf", H)],
            &[],
            &no_projects,
            10,
        );
        assert_eq!(paths(&r), vec!["C:\\b\\new.pdf", "C:\\a\\old.pdf"]);
    }

    #[test]
    fn named_and_project_folders_beat_anonymous_ones() {
        let is_proj = |p: &str| p.ends_with("LensUI");
        let r = rank(
            vec![
                scanned("C:\\Users\\c\\Desktop\\New folder", true, H),
                scanned("C:\\Users\\c\\Desktop\\LensUI", true, H),
                scanned("C:\\Users\\c\\Pictures\\Screenshots", true, H),
            ],
            &[],
            &is_proj,
            10,
        );
        assert_eq!(r[2].path, "C:\\Users\\c\\Desktop\\New folder");
    }

    #[test]
    fn stale_files_sink_below_fresh_folders() {
        let r = rank(
            vec![
                scanned("C:\\Users\\c\\Documents\\2019 taxes.pdf", false, 400 * 86_400),
                scanned("C:\\Users\\c\\Desktop\\Some folder", true, 2 * H),
            ],
            &[],
            &no_projects,
            10,
        );
        assert_eq!(r[0].path, "C:\\Users\\c\\Desktop\\Some folder");
    }

    #[test]
    fn noise_never_reaches_the_list_and_limit_holds() {
        let mut s = vec![
            opened("C:\\Windows\\notepad.exe", 1),
            opened("C:\\Users\\c\\AppData\\Local\\Temp\\a.txt", 1),
        ];
        for i in 0..40 {
            s.push(opened(&format!("C:\\d{i}\\f.txt"), i * 60));
        }
        let r = rank(s, &[], &no_projects, 12);
        assert_eq!(r.len(), 12);
        assert!(r.iter().all(|x| !x.path.contains("Windows") && !x.path.contains("Temp")));
    }
}
