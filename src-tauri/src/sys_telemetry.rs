use serde::Serialize;
use crate::recent_rank;
use std::fs;
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};
use sysinfo::System;

/// One long-lived `System` shared by every telemetry caller. `System::new_all()` enumerates every
/// process, disk, network interface and sensor; it also cannot report CPU usage, which needs two
/// refreshes of the same instance. Refreshing one instance incrementally fixes both.
struct SharedSys {
    sys: System,
    last: Option<(Instant, SystemTelemetry)>,
}

fn shared_sys() -> &'static Mutex<SharedSys> {
    static SYS: OnceLock<Mutex<SharedSys>> = OnceLock::new();
    SYS.get_or_init(|| {
        let mut sys = System::new();
        sys.refresh_cpu_usage();
        Mutex::new(SharedSys { sys, last: None })
    })
}

/// However many surfaces poll, the system is sampled at most once per this interval.
const TELEMETRY_CACHE: Duration = Duration::from_millis(1000);

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemTelemetry {
    pub cpu_usage: f32,
    pub mem_used_gb: f64,
    pub mem_total_gb: f64,
    pub mem_percent: f32,
    pub uptime_minutes: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledApp {
    pub name: String,
    pub path: String,
    pub category: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentFileItem {
    pub name: String,
    pub path: String,
    pub ext: String,
    pub age_label: String,
    pub size_label: String,
    pub folder_name: String,
    pub is_dir: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QuickFolderItem {
    pub name: String,
    pub path: String,
    pub color: String,
    pub item_count: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LauncherHomeData {
    pub recent_files: Vec<RecentFileItem>,
    pub folders: Vec<QuickFolderItem>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopItem {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub ext: String,
    pub is_shortcut: bool,
    /// Bytes (0 for folders).
    pub size: u64,
    /// Last change, ms since 1970 (0 when Windows didn't say).
    pub modified: u64,
    /// On the shared Public Desktop: every account sees it, and moving it needs an admin.
    pub public: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessEntry {
    pub pid: u32,
    pub name: String,
    pub cpu_usage: f32,
    pub memory_mb: f64,
}

pub fn list_top_processes() -> Vec<ProcessEntry> {
    let mut guard = shared_sys().lock().unwrap_or_else(|e| e.into_inner());
    // Same instance every time, so per-process CPU % is real from the second call on.
    guard.sys.refresh_processes(sysinfo::ProcessesToUpdate::All, true);
    let sys = &guard.sys;
    let self_pid = std::process::id();
    let mut list: Vec<ProcessEntry> = sys
        .processes()
        .iter()
        .filter_map(|(pid, proc_info)| {
            let pid_u32 = pid.as_u32();
            if pid_u32 < 100 || pid_u32 == self_pid {
                return None;
            }
            let name = proc_info.name().to_string_lossy().to_string();
            let mem_mb = (proc_info.memory() as f64 / 1_048_576.0 * 10.0).round() / 10.0;
            if mem_mb < 1.0 && proc_info.cpu_usage() < 0.1 {
                return None;
            }
            Some(ProcessEntry {
                pid: pid_u32,
                name,
                cpu_usage: (proc_info.cpu_usage() * 10.0).round() / 10.0,
                memory_mb: mem_mb,
            })
        })
        .collect();
    list.sort_by(|a, b| {
        b.memory_mb
            .partial_cmp(&a.memory_mb)
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    list.truncate(28);
    list
}

pub fn collect_telemetry() -> SystemTelemetry {
    let mut guard = shared_sys().lock().unwrap_or_else(|e| e.into_inner());
    if let Some((at, cached)) = &guard.last {
        if at.elapsed() < TELEMETRY_CACHE {
            return cached.clone();
        }
    }
    guard.sys.refresh_cpu_usage();
    guard.sys.refresh_memory();
    let sys = &guard.sys;

    let cpu_usage = sys.global_cpu_usage();
    let total = sys.total_memory() as f64;
    let used = sys.used_memory() as f64;
    let mem_total_gb = (total / 1_073_741_824.0 * 10.0).round() / 10.0;
    let mem_used_gb = (used / 1_073_741_824.0 * 10.0).round() / 10.0;
    let mem_percent = if total > 0.0 {
        ((used / total) * 100.0) as f32
    } else {
        0.0
    };
    let uptime_minutes = System::uptime() / 60;

    let out = SystemTelemetry {
        cpu_usage,
        mem_used_gb,
        mem_total_gb,
        mem_percent,
        uptime_minutes,
    };
    guard.last = Some((Instant::now(), out.clone()));
    out
}

fn walk_shortcuts(dir: &PathBuf, out: &mut Vec<InstalledApp>, depth: usize) {
    if depth > 3 {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            walk_shortcuts(&path, out, depth + 1);
        } else if let Some(ext) = path.extension().and_then(|e| e.to_str()) {
            if ext.eq_ignore_ascii_case("lnk") {
                if let Some(stem) = path.file_stem().and_then(|s| s.to_str()) {
                    let lower = stem.to_lowercase();
                    if lower.contains("uninstall") || lower.contains("readme") || lower.contains("help") {
                        continue;
                    }
                    out.push(InstalledApp {
                        name: stem.to_string(),
                        path: path.to_string_lossy().to_string(),
                        category: "App".into(),
                    });
                }
            }
        }
    }
}

pub fn scan_start_menu_apps() -> Vec<InstalledApp> {
    let mut apps = Vec::new();
    let mut roots = Vec::new();
    if let Ok(pd) = std::env::var("ProgramData") {
        roots.push(PathBuf::from(pd).join("Microsoft\\Windows\\Start Menu\\Programs"));
    }
    if let Ok(ad) = std::env::var("APPDATA") {
        roots.push(PathBuf::from(ad).join("Microsoft\\Windows\\Start Menu\\Programs"));
    }
    for root in roots {
        walk_shortcuts(&root, &mut apps, 0);
    }
    apps.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    apps.dedup_by(|a, b| a.name.eq_ignore_ascii_case(&b.name));
    apps
}

fn format_age_secs(secs: u64) -> String {
    if secs < 60 {
        "now".into()
    } else if secs < 3600 {
        format!("{}m", secs / 60)
    } else if secs < 86400 {
        format!("{}h", secs / 3600)
    } else {
        format!("{}d", secs / 86400)
    }
}

fn format_size_bytes(bytes: u64) -> String {
    if bytes < 1024 {
        format!("{} B", bytes)
    } else if bytes < 1024 * 1024 {
        format!("{:.1} KB", bytes as f64 / 1024.0)
    } else if bytes < 1024 * 1024 * 1024 {
        format!("{:.1} MB", bytes as f64 / (1024.0 * 1024.0))
    } else {
        format!("{:.2} GB", bytes as f64 / (1024.0 * 1024.0 * 1024.0))
    }
}

/// How many Recent shortcuts are looked at, newest first. Resolving one costs a COM call.
const RECENT_SHORTCUTS_SCANNED: usize = 200;
/// How many rows the recent lists get.
const RECENT_ROWS: usize = 36;

fn age_of(meta: &fs::Metadata, now: std::time::SystemTime) -> u64 {
    meta.modified()
        .ok()
        .and_then(|t| now.duration_since(t).ok())
        .map(|d| d.as_secs())
        .unwrap_or(999_999_999)
}

/// Whether a folder looks like a code or work project (worth ranking like a named folder).
fn looks_like_project(path: &str) -> bool {
    let p = std::path::Path::new(path);
    [".git", "package.json", "Cargo.toml", "pyproject.toml", "go.mod", "CMakeLists.txt"]
        .iter()
        .any(|m| p.join(m).exists())
}

/// A Recent shortcut's real target, if it points at a file-system path (protocol links and shell
/// pages have none). Read only: the shortcut is loaded, never resolved or rewritten.
#[cfg(windows)]
fn recent_shortcut_target(lnk: &std::path::Path) -> Option<String> {
    crate::win_windows::resolve_lnk_icon_and_target(&lnk.to_string_lossy()).1
}

#[cfg(not(windows))]
fn recent_shortcut_target(_lnk: &std::path::Path) -> Option<String> {
    None
}

/// Every hint of what the user touched lately: the newest entries in their own folders, and
/// Windows Recent shortcuts resolved to the files and folders they point at.
fn gather_recent_signals(base: &std::path::Path, now: std::time::SystemTime) -> Vec<recent_rank::Signal> {
    use recent_rank::{Signal, SignalSource};
    let mut signals = Vec::new();

    let scan_dirs = [
        base.join("Desktop"),
        base.join("Downloads"),
        base.join("Documents"),
        base.join("Pictures"),
        base.join("Pictures").join("Screenshots"),
        base.join("Videos").join("Captures"),
        base.join("OneDrive").join("Desktop"),
        base.join("OneDrive").join("Documents"),
        base.join("OneDrive").join("Pictures").join("Screenshots"),
    ];
    for dir in scan_dirs {
        let Ok(entries) = fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let Ok(meta) = entry.metadata() else {
                continue;
            };
            signals.push(Signal {
                path: entry.path().to_string_lossy().to_string(),
                is_dir: meta.is_dir(),
                age_secs: age_of(&meta, now),
                source: SignalSource::FolderScan,
            });
        }
    }

    if let Ok(appdata) = std::env::var("APPDATA") {
        let recent_dir = PathBuf::from(appdata).join("Microsoft\\Windows\\Recent");
        let mut shortcuts: Vec<(u64, PathBuf)> = fs::read_dir(&recent_dir)
            .map(|rd| {
                rd.flatten()
                    .filter_map(|e| {
                        let path = e.path();
                        let is_lnk = path
                            .extension()
                            .and_then(|x| x.to_str())
                            .is_some_and(|x| x.eq_ignore_ascii_case("lnk"));
                        let stem = path.file_stem()?.to_str()?;
                        if !is_lnk || recent_rank::is_protocol_shortcut_name(stem) {
                            return None;
                        }
                        let meta = e.metadata().ok()?;
                        meta.is_file().then(|| (age_of(&meta, now), path))
                    })
                    .collect()
            })
            .unwrap_or_default();
        shortcuts.sort_by_key(|(age, _)| *age);
        shortcuts.truncate(RECENT_SHORTCUTS_SCANNED);

        #[cfg(windows)]
        let com_init = unsafe {
            use windows::Win32::System::Com::{CoInitializeEx, COINIT_APARTMENTTHREADED};
            CoInitializeEx(None, COINIT_APARTMENTTHREADED).is_ok()
        };
        for (age_secs, lnk) in shortcuts {
            let Some(target) = recent_shortcut_target(&lnk) else {
                continue;
            };
            if recent_rank::is_noise_path(&target, false) && recent_rank::is_noise_path(&target, true) {
                continue;
            }
            // Network paths are not touched (a sleeping NAS would stall the list); a local target
            // that no longer exists is dropped.
            let is_dir = if target.starts_with("\\\\") {
                recent_rank::file_name(&target).rsplit_once('.').is_none()
            } else {
                match fs::metadata(&target) {
                    Ok(m) => m.is_dir(),
                    Err(_) => continue,
                }
            };
            signals.push(Signal { path: target, is_dir, age_secs, source: SignalSource::RecentShortcut });
        }
        #[cfg(windows)]
        if com_init {
            unsafe { windows::Win32::System::Com::CoUninitialize() };
        }
    }
    signals
}

pub fn collect_launcher_home_data() -> LauncherHomeData {
    let now = std::time::SystemTime::now();
    let user_profile = std::env::var("USERPROFILE").unwrap_or_else(|_| "C:\\Users\\Public".into());
    let base = PathBuf::from(&user_profile);

    // The Quick folders card shows these; the recent list shows what is inside them instead.
    let roots: Vec<String> = ["Desktop", "Downloads", "Documents", "Pictures"]
        .iter()
        .map(|n| base.join(n).to_string_lossy().to_string())
        .collect();
    let ranked = recent_rank::rank(
        gather_recent_signals(&base, now),
        &roots,
        &looks_like_project,
        RECENT_ROWS,
    );
    let recent_files: Vec<RecentFileItem> = ranked
        .into_iter()
        .map(|r| {
            let name = recent_rank::file_name(&r.path).to_string();
            let folder_name = recent_rank::parent_path(&r.path)
                .map(|p| recent_rank::file_name(p).to_string())
                .filter(|n| !n.is_empty())
                .unwrap_or_else(|| "Recent".into());
            let (ext, size_label) = if r.is_dir {
                // A folder that gathered several recent items says so ("Folder · 12 recent").
                let label = if r.hits >= 3 { format!("Folder · {} recent", r.hits) } else { "Folder".to_string() };
                ("folder".to_string(), label)
            } else {
                let ext = name
                    .rsplit_once('.')
                    .map(|(_, e)| e.to_lowercase())
                    .unwrap_or_default();
                let size = fs::metadata(&r.path)
                    .ok()
                    .filter(|_| !r.path.starts_with("\\\\"))
                    .map(|m| format_size_bytes(m.len()))
                    .unwrap_or_else(|| if ext.is_empty() { "File".into() } else { ext.to_uppercase() });
                (ext, size)
            };
            RecentFileItem {
                name,
                path: r.path,
                ext,
                age_label: format_age_secs(r.age_secs),
                size_label,
                folder_name,
                is_dir: r.is_dir,
            }
        })
        .collect();

    let count_dir = |p: &PathBuf| -> usize {
        fs::read_dir(p)
            .map(|rd| {
                rd.flatten()
                    .filter(|e| {
                        e.file_name()
                            .to_str()
                            .map(|n| !n.starts_with('.') && !n.eq_ignore_ascii_case("desktop.ini"))
                            .unwrap_or(false)
                    })
                    .count()
            })
            .unwrap_or(0)
    };

    let folders = vec![
        QuickFolderItem {
            name: "Desktop".into(),
            path: base.join("Desktop").to_string_lossy().to_string(),
            color: "cobalt".into(),
            item_count: count_dir(&base.join("Desktop")),
        },
        QuickFolderItem {
            name: "Documents".into(),
            path: base.join("Documents").to_string_lossy().to_string(),
            color: "amber".into(),
            item_count: count_dir(&base.join("Documents")),
        },
        QuickFolderItem {
            name: "Downloads".into(),
            path: base.join("Downloads").to_string_lossy().to_string(),
            color: "emerald".into(),
            item_count: count_dir(&base.join("Downloads")),
        },
        QuickFolderItem {
            name: "Pictures".into(),
            path: base.join("Pictures").to_string_lossy().to_string(),
            color: "minimal".into(),
            item_count: count_dir(&base.join("Pictures")),
        },
    ];

    LauncherHomeData {
        recent_files,
        folders,
    }
}

pub fn list_desktop_items() -> Vec<DesktopItem> {
    let mut items = Vec::new();
    let mut dirs: Vec<(PathBuf, bool)> = Vec::new();
    // Windows' own answer first: a Desktop moved to OneDrive isn't under %USERPROFILE%.
    if let Some(d) = crate::desktop_shortcut::desktop_dir() {
        dirs.push((d, false));
    } else if let Ok(up) = std::env::var("USERPROFILE") {
        dirs.push((PathBuf::from(up).join("Desktop"), false));
    }
    if let Ok(pub_dir) = std::env::var("PUBLIC") {
        dirs.push((PathBuf::from(pub_dir).join("Desktop"), true));
    }

    for (dir, public) in dirs {
        let Ok(entries) = fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            let Some(fname) = path.file_name().and_then(|n| n.to_str()) else {
                continue;
            };
            let lower = fname.to_lowercase();
            if lower == "desktop.ini" || lower.starts_with('.') {
                continue;
            }
            let meta = entry.metadata().ok();
            let is_dir = path.is_dir();
            let size = if is_dir { 0 } else { meta.as_ref().map(|m| m.len()).unwrap_or(0) };
            let modified = meta
                .as_ref()
                .and_then(|m| m.modified().ok())
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0);
            let ext = path
                .extension()
                .and_then(|e| e.to_str())
                .unwrap_or("")
                .to_lowercase();
            let is_shortcut = ext == "lnk" || ext == "url";
            let display_name = if is_shortcut {
                path.file_stem()
                    .and_then(|s| s.to_str())
                    .unwrap_or(fname)
                    .to_string()
            } else {
                fname.to_string()
            };
            items.push(DesktopItem {
                name: display_name,
                path: path.to_string_lossy().to_string(),
                is_dir,
                ext,
                is_shortcut,
                size,
                modified,
                public,
            });
        }
    }

    items.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    items.dedup_by(|a, b| a.path.eq_ignore_ascii_case(&b.path));
    items
}

/// Pure: every pid in the tree rooted at `root` (root included), given (pid, parent) pairs.
pub fn tree_members(pairs: &[(u32, Option<u32>)], root: u32) -> Vec<u32> {
    let mut out = vec![root];
    let mut i = 0;
    while i < out.len() {
        let p = out[i];
        for &(pid, parent) in pairs {
            if parent == Some(p) && pid != p && !out.contains(&pid) {
                out.push(pid);
            }
        }
        i += 1;
    }
    out
}

/// (Lens process bytes, Lens + all child processes bytes, process count). The children are the
/// WebView2 browser/renderer/GPU processes, which hold most of Lens's memory.
pub fn lens_process_tree_memory() -> (u64, u64, usize) {
    let mut guard = shared_sys().lock().unwrap_or_else(|e| e.into_inner());
    guard.sys.refresh_processes(sysinfo::ProcessesToUpdate::All, true);
    let pairs: Vec<(u32, Option<u32>)> = guard
        .sys
        .processes()
        .iter()
        .map(|(pid, p)| (pid.as_u32(), p.parent().map(|pp| pp.as_u32())))
        .collect();
    let me = std::process::id();
    let members = tree_members(&pairs, me);
    let mem_of = |pid: u32| {
        guard
            .sys
            .process(sysinfo::Pid::from_u32(pid))
            .map(|p| p.memory())
            .unwrap_or(0)
    };
    let own = mem_of(me);
    let total = members.iter().map(|&p| mem_of(p)).sum();
    (own, total, members.len())
}
