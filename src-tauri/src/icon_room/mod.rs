//! Keep desktop icons clear of the Dock and Top Bar (Settings › Dock & Bar › "Keep desktop icons
//! clear"). On by default; DESIGN.md §6 and docs/features/icon-room.md.
//!
//! Windows lays the desktop's icons out over the whole screen once the taskbar is hidden, so the
//! Dock and the Top Bar sit on top of the first and last rows. Lens moves only the icons a bar
//! really covers to the nearest free spot on their own display, writes every move down, and puts
//! them back where they were when the bar moves away, when the setting is turned off, and when
//! Lens quits. The rules are in `plan.rs`; the Explorer calls in `win.rs`.
//!
//! One thread owns it all (COM needs one apartment): it looks at the bars every `TICK`, and plans
//! when they changed and held still for a tick, when the setting changed, and every `RECHECK`
//! while on (new icons). Nothing runs on the main thread, and nothing runs before the Dock and Top
//! Bar are ready (DESIGN.md §9.1).

pub mod plan;
pub mod win;

use plan::{Display, Journal, Rect};
use serde::Serialize;
use std::collections::HashMap;
use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};

const TICK: Duration = Duration::from_millis(1500);
const RECHECK: Duration = Duration::from_secs(30);

/// What the Settings row shows.
#[derive(Debug, Clone, Default, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct IconRoomStatus {
    pub on: bool,
    /// Icons Lens has moved out from under a bar right now.
    pub moved: usize,
    /// Icons under a bar with no free spot on their display.
    pub stuck: usize,
    /// Windows' "Auto arrange icons" is on: Explorer places every icon itself.
    pub auto_arrange: bool,
    /// A plain sentence when the desktop could not be read, else empty.
    pub problem: String,
}

static STATUS: Mutex<Option<IconRoomStatus>> = Mutex::new(None);
/// The bars the last look found (for the end-to-end probe).
static LAST_BLOCKS: Mutex<Vec<Rect>> = Mutex::new(Vec::new());

fn set_status(s: IconRoomStatus) {
    *STATUS.lock().unwrap_or_else(|e| e.into_inner()) = Some(s);
}

pub fn status() -> IconRoomStatus {
    STATUS.lock().unwrap_or_else(|e| e.into_inner()).clone().unwrap_or_default()
}

enum Ask {
    /// Put every icon back now, then reply (exit).
    PutBack(Sender<usize>),
}

static ASK: OnceLock<Mutex<Sender<Ask>>> = OnceLock::new();

fn journal_path() -> std::path::PathBuf {
    crate::config::config_dir().join("icon_room.json")
}

fn load_journal() -> Journal {
    std::fs::read_to_string(journal_path()).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default()
}

fn save_journal(j: &Journal) {
    let path = journal_path();
    if j.moved.is_empty() && j.left_alone.is_empty() {
        let _ = std::fs::remove_file(&path);
        return;
    }
    if let Ok(s) = serde_json::to_string_pretty(j) {
        let tmp = path.with_extension("json.tmp");
        if std::fs::write(&tmp, s).is_ok() {
            let _ = std::fs::rename(&tmp, &path);
        }
    }
}

/// The bars on screen, physical px, by window label. A bar's last place while it was shown is
/// kept while it is hidden (an auto-hiding Dock comes back right over the same icons).
#[derive(Default)]
struct Bars {
    seen: HashMap<String, Rect>,
}

fn monitor_rects(app: &AppHandle) -> Vec<(Rect, Rect, f64)> {
    app.available_monitors()
        .unwrap_or_default()
        .iter()
        .map(|m| {
            let (p, s, w) = (m.position(), m.size(), m.work_area());
            (
                (p.x, p.y, s.width as i32, s.height as i32),
                (w.position.x, w.position.y, w.size.width as i32, w.size.height as i32),
                m.scale_factor(),
            )
        })
        .collect()
}

/// Pure: a rect counts only when it lies on a monitor (a Dock slid off its edge does not).
pub(crate) fn on_a_monitor(r: Rect, monitors: &[Rect]) -> bool {
    r.2 > 0 && r.3 > 0 && monitors.iter().any(|m| r.0 >= m.0 - 2 && r.1 >= m.1 - 2 && r.0 + r.2 <= m.0 + m.2 + 2 && r.1 + r.3 <= m.1 + m.3 + 2)
}

impl Bars {
    fn update(&mut self, app: &AppHandle, top_bar_on: bool, monitors: &[Rect]) -> Vec<Rect> {
        let windows = app.webview_windows();
        self.seen.retain(|label, _| windows.contains_key(label));
        for (label, w) in &windows {
            let is_dock = label == "dock" || crate::app::extra_docks::is_extra(label);
            let is_bar = label == "topbar" || label.starts_with("topbar-");
            if !is_dock && !is_bar {
                continue;
            }
            if (is_bar && !top_bar_on) || !crate::app::loadguard::may_show(if is_dock { "dock" } else { "topbar" }) {
                self.seen.remove(label);
                continue;
            }
            if !w.is_visible().unwrap_or(false) {
                continue; // keep its last shown place
            }
            let Ok(p) = w.outer_position() else { continue };
            let rect = if is_dock {
                let pill = if label == "dock" { crate::win_previews::pill_rect_css() } else { crate::app::extra_docks::reports(label).pill };
                let s = w.scale_factor().unwrap_or(1.0);
                let f = |v: i32| (v as f64 * s).round() as i32;
                (p.x + f(pill.0), p.y + f(pill.1), f(pill.2), f(pill.3))
            } else {
                let Ok(sz) = w.outer_size() else { continue };
                (p.x, p.y, sz.width as i32, sz.height as i32)
            };
            if on_a_monitor(rect, monitors) {
                self.seen.insert(label.clone(), rect);
            }
        }
        let mut v: Vec<Rect> = self.seen.values().copied().collect();
        v.sort();
        v
    }
}

fn wanted(app: &AppHandle) -> (bool, bool) {
    let st = app.state::<crate::AppState>();
    let cfg = st.config.lock().unwrap_or_else(|e| e.into_inner());
    (cfg.func.icons_clear_of_bars, cfg.top_bar.enabled)
}

/// Reads the desktop, plans and moves. Returns the new journal.
fn pass(displays_raw: &[(Rect, Rect, f64)], blocks: &[Rect], journal: &Journal, on: bool) -> Journal {
    let desk = match win::read() {
        Ok(d) => d,
        Err(problem) => {
            set_status(IconRoomStatus { on, moved: journal.moved.len(), problem: "Lens could not read the desktop icons just now.".into(), ..Default::default() });
            crate::tester::log("warn", "icon-room", &problem);
            return journal.clone();
        }
    };
    if desk.auto_arrange && on {
        // Explorer places every icon itself; moving one would be undone at once.
        set_status(IconRoomStatus { on, auto_arrange: true, ..Default::default() });
        return journal.clone();
    }
    let primary_scale = displays_raw.iter().find(|d| d.0 .0 == 0 && d.0 .1 == 0).map(|d| d.2).unwrap_or(1.0);
    let displays: Vec<Display> = displays_raw
        .iter()
        .map(|(_, work, scale)| {
            let k = if primary_scale > 0.0 { scale / primary_scale } else { 1.0 };
            let sp = |v: i32| ((if v > 0 { v } else { 76 }) as f64 * k).round() as i32;
            Display { area: *work, pitch: (sp(desk.spacing.0), sp(desk.spacing.1)) }
        })
        .collect();
    let p = plan::plan(&displays, blocks, &desk.icons, journal, on);
    let moved = if p.moves.is_empty() { 0 } else { desk.place(&p.moves) };
    if moved > 0 {
        crate::tester::log("info", "icon-room", &format!("moved {moved} desktop icons ({} back home, {} stuck)", p.put_back, p.stuck.len()));
    }
    set_status(IconRoomStatus { on, moved: p.journal.moved.len(), stuck: p.stuck.len(), auto_arrange: false, problem: String::new() });
    p.journal
}

fn run(app: AppHandle, asks: Receiver<Ask>) {
    win::com_thread_init();
    let mut journal = load_journal();
    let mut bars = Bars::default();
    let mut displays: Vec<(Rect, Rect, f64)> = Vec::new();
    let mut last: Option<(bool, Vec<Rect>, Vec<Rect>)> = None;
    let mut pending: Option<(bool, Vec<Rect>, Vec<Rect>)> = None;
    let mut last_pass = Instant::now() - RECHECK;
    loop {
        let ask = asks.recv_timeout(TICK);
        // Exiting: put everything back with what is already known (no window calls, which could
        // wait on a main thread that is busy quitting), then stop.
        let exit_reply = match ask {
            Ok(Ask::PutBack(reply)) => Some(Some(reply)),
            Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => Some(None),
            Err(_) => None,
        };
        if exit_reply.is_some() || crate::win_taskbar::exiting() {
            // Swapping into an updated Lens: the icons stay, and the new Lens takes the journal over.
            if !journal.moved.is_empty() && !displays.is_empty() && !crate::win_taskbar::held_for_update() {
                journal = pass(&displays, &[], &journal, false);
                save_journal(&journal);
            }
            if let Some(Some(reply)) = exit_reply {
                let _ = reply.send(0);
            }
            return;
        }
        // Wait for the Dock and Top Bar before the first look (start-up budget, §9.3).
        if !crate::app::loadguard::may_show("dock") && !crate::app::loadguard::may_show("topbar") {
            continue;
        }
        displays = monitor_rects(&app);
        // Icons Lens has hidden (Condense, a plain desktop) are not in anyone's way.
        if displays.is_empty() || crate::win_taskbar::is_desktop_icons_hidden() {
            continue;
        }
        let (on, top_bar_on) = wanted(&app);
        let monitors: Vec<Rect> = displays.iter().map(|d| d.0).collect();
        let blocks = if on { bars.update(&app, top_bar_on, &monitors) } else { Vec::new() };
        *LAST_BLOCKS.lock().unwrap_or_else(|e| e.into_inner()) = blocks.clone();
        let work: Vec<Rect> = displays.iter().map(|d| d.1).collect();
        let now = (on, blocks.clone(), work);
        let changed = last.as_ref() != Some(&now);
        if changed {
            // A move must hold still for one tick (a Dock magnifying or sliding is not a move).
            // The setting itself changing is acted on at once.
            let setting_changed = last.as_ref().map(|l| l.0 != on).unwrap_or(true);
            if !setting_changed && pending.as_ref() != Some(&now) {
                pending = Some(now);
                continue;
            }
        }
        let due = on && last_pass.elapsed() >= RECHECK;
        if (changed || due) && (on || !journal.moved.is_empty()) {
            journal = pass(&displays, &blocks, &journal, on);
            save_journal(&journal);
            last_pass = Instant::now();
        } else if !on && changed {
            set_status(IconRoomStatus { on, ..Default::default() });
        }
        last = Some(now);
        pending = None;
    }
}

/// Starts the owner thread (once). Called from setup; does nothing until the bars are ready.
pub fn start(app: &AppHandle) {
    let (tx, rx) = channel();
    if ASK.set(Mutex::new(tx)).is_err() {
        return;
    }
    let app = app.clone();
    let _ = std::thread::Builder::new().name("icon-room".into()).spawn(move || run(app, rx));
}

/// Every exit path: put the icons back where the person had them, waiting at most `wait`.
/// Swapping into an updated Lens keeps them where they are (the new Lens takes the journal over).
pub fn put_back_for_exit(wait: Duration) {
    if crate::win_taskbar::held_for_update() {
        return;
    }
    let Some(tx) = ASK.get() else { return };
    let (reply_tx, reply_rx) = channel();
    if tx.lock().unwrap_or_else(|e| e.into_inner()).send(Ask::PutBack(reply_tx)).is_ok() {
        let _ = reply_rx.recv_timeout(wait);
    }
}

#[tauri::command]
pub(crate) fn icon_room_status() -> IconRoomStatus {
    status()
}

/// What the end-to-end test sees: every icon, the bars, the status. Debug builds only.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IconRoomProbe {
    pub icons: Vec<(String, plan::Pt)>,
    pub blocks: Vec<Rect>,
    pub auto_arrange: bool,
    pub status: IconRoomStatus,
}

fn on_own_com_thread<T: Send + 'static>(f: impl FnOnce() -> T + Send + 'static) -> Result<T, String> {
    std::thread::spawn(move || {
        win::com_thread_init();
        f()
    })
    .join()
    .map_err(|_| "The desktop could not be read.".to_string())
}

#[tauri::command]
pub(crate) async fn icon_room_probe() -> Result<IconRoomProbe, String> {
    if !cfg!(debug_assertions) {
        return Err("Only in test builds.".into());
    }
    let blocks = LAST_BLOCKS.lock().unwrap_or_else(|e| e.into_inner()).clone();
    on_own_com_thread(move || {
        let d = win::read()?;
        Ok(IconRoomProbe { icons: d.icons.iter().map(|i| (i.key.clone(), i.at)).collect(), blocks, auto_arrange: d.auto_arrange, status: status() })
    })?
}

/// Moves one icon, as a drag would (the test puts an icon under the Dock). Debug builds only.
#[tauri::command]
pub(crate) async fn icon_room_test_move(key: String, x: i32, y: i32) -> Result<usize, String> {
    if !cfg!(debug_assertions) {
        return Err("Only in test builds.".into());
    }
    on_own_com_thread(move || win::read().map(|d| d.place(&[(key, (x, y))])))?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_dock_slid_off_the_screen_is_not_a_bar() {
        let mons = [(0, 0, 1920, 1080), (1920, 0, 2880, 1620)];
        assert!(on_a_monitor((600, 1010, 720, 64), &mons));
        assert!(!on_a_monitor((600, 1070, 720, 64), &mons), "half below the bottom edge");
        assert!(on_a_monitor((2820, 1515, 1080, 96), &mons));
        assert!(!on_a_monitor((0, 0, 0, 30), &mons));
    }

    #[test]
    fn every_exit_path_puts_the_icons_back() {
        let me = include_str!("../win_taskbar.rs");
        let f = &me[me.find("pub fn restore_taskbar_for_exit()").unwrap()..];
        assert!(f[..f.find("\n}").unwrap()].contains("icon_room::put_back_for_exit"));
    }

    #[test]
    fn it_never_runs_on_the_main_thread() {
        let me = include_str!("mod.rs");
        assert!(me.contains(".name(\"icon-room\".into()).spawn"));
    }
}
