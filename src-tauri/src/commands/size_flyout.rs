//! Hold to size: the flyout window (docs/plans/window-size-flyout.md, phase 1).
//!
//! The caption engine calls [`request`] when the green dot is held or right-clicked; the
//! `sizeflyout` surface (lazy, 340 × 380) opens next to the pointer on that monitor and applies a
//! choice with [`size_flyout_apply`], which goes through the same window actions the Magic window
//! uses (`magic::win::window_action`).

#![cfg_attr(not(windows), allow(dead_code, unused_imports, unused_variables))]

use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};

use crate::size_flyout::{self as sf, Layout, Target};

pub(crate) const LABEL: &str = "sizeflyout";
pub(crate) const EVT_OPEN: &str = "lens://sizeflyout/open";
/// Logical size of the card.
pub(crate) const CARD_W: f64 = 340.0;
pub(crate) const CARD_H: f64 = 380.0;

static APP: OnceLock<AppHandle> = OnceLock::new();
static SEQ: AtomicU64 = AtomicU64::new(0);
static LAST: Mutex<Option<SizeFlyoutOpen>> = Mutex::new(None);

/// Called once at start-up so the caption engine's thread can open the flyout.
pub fn init(app: &AppHandle) {
    let _ = APP.set(app.clone());
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FlyoutMonitor {
    /// 1-based, as `monitor:N` takes it.
    pub number: usize,
    pub x: i32,
    pub y: i32,
    pub w: i32,
    pub h: i32,
    /// The window is on this one.
    pub current: bool,
}

/// One open of the flyout.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SizeFlyoutOpen {
    pub seq: u64,
    pub hwnd: i64,
    pub title: String,
    pub app: String,
    pub monitors: Vec<FlyoutMonitor>,
    pub layouts: Vec<Layout>,
    pub sizes: Vec<(i32, i32)>,
    /// Work-area aspect ratio (w / h) of the window's monitor, for the miniatures.
    pub aspect: f64,
}

fn payload(hwnd: isize) -> SizeFlyoutOpen {
    let win = crate::win_windows::list_running_windows().into_iter().find(|w| w.hwnd == hwnd);
    let ms = crate::magic::monitors();
    let rect = crate::win_tiler::window_rect(hwnd);
    let (cx, cy) = rect.map(|r| (r.x + r.w / 2, r.y + r.h / 2)).unwrap_or((0, 0));
    let cur = crate::magic::placement::monitor_at(&ms, cx, cy).unwrap_or(0);
    let monitors: Vec<FlyoutMonitor> = ms
        .iter()
        .enumerate()
        .map(|(i, m)| FlyoutMonitor { number: i + 1, x: m.rect.x, y: m.rect.y, w: m.rect.w, h: m.rect.h, current: i == cur })
        .collect();
    let aspect = ms.get(cur).map(|m| m.work.w as f64 / m.work.h.max(1) as f64).unwrap_or(16.0 / 9.0);
    SizeFlyoutOpen {
        seq: SEQ.fetch_add(1, Ordering::SeqCst) + 1,
        hwnd: hwnd as i64,
        title: win.as_ref().map(|w| w.title.chars().take(80).collect()).unwrap_or_default(),
        app: win.map(|w| w.process_name.trim_end_matches(".exe").to_string()).unwrap_or_default(),
        monitors,
        layouts: sf::LAYOUTS.to_vec(),
        sizes: sf::SIZES.to_vec(),
        aspect,
    }
}

fn open(app: &AppHandle, hwnd: isize, x: i32, y: i32) -> Result<(), String> {
    let win = match app.get_webview_window(LABEL) {
        Some(w) => w,
        None => crate::app::setup::build_window_from_config(app, LABEL).ok_or("The size flyout window could not be created.")?,
    };
    let m = app.monitor_from_point(x as f64, y as f64).ok().flatten().or_else(|| app.primary_monitor().ok().flatten());
    let (work, scale) = match m {
        Some(m) => {
            let wa = m.work_area();
            (crate::win_tiler::TileRect { x: wa.position.x, y: wa.position.y, w: wa.size.width as i32, h: wa.size.height as i32 }, m.scale_factor())
        }
        None => (crate::win_tiler::TileRect { x: 0, y: 0, w: 1920, h: 1040 }, 1.0),
    };
    let (cw, ch) = ((CARD_W * scale).round() as i32, (CARD_H * scale).round() as i32);
    let (px, py) = sf::card_position(x, y, cw, ch, work);
    let open = payload(hwnd);
    if let Ok(mut l) = LAST.lock() {
        *l = Some(open.clone());
    }
    crate::app::place::place_window(&win, px, py, cw as u32, ch as u32);
    let _ = app.emit_to(LABEL, EVT_OPEN, &open);
    crate::app::place::show_window(&win);
    let _ = win.set_focus();
    Ok(())
}

/// From the caption engine's thread: open the flyout for `hwnd` at screen point (x, y).
pub fn request(hwnd: isize, x: i32, y: i32) {
    let Some(app) = APP.get().cloned() else { return };
    // Building the webview must not happen on the main thread (it waits for it).
    tauri::async_runtime::spawn_blocking(move || {
        if let Err(e) = open(&app, hwnd, x, y) {
            let _ = crate::tester::log("warn", "sizeflyout", &e);
        }
    });
}

/// The last open, for a surface that loaded after the event was sent.
#[tauri::command]
pub(crate) fn size_flyout_last() -> Option<SizeFlyoutOpen> {
    LAST.lock().ok().and_then(|l| l.clone())
}

#[tauri::command]
pub(crate) fn size_flyout_hide(app: AppHandle) {
    if let Some(w) = app.get_webview_window(LABEL) {
        crate::app::place::hide_window(&w);
    }
}

/// "Size and place…" for the window in front (Dock menu, Command), at the pointer.
#[tauri::command]
pub(crate) async fn size_flyout_open_active(app: AppHandle, hwnd: Option<i64>) -> Result<(), String> {
    let target = match hwnd {
        Some(h) => h as isize,
        None => crate::win_windows::list_running_windows().into_iter().find(|w| w.is_focused).map(|w| w.hwnd).ok_or("There's no window in front to size.")?,
    };
    let p = app.cursor_position().map(|p| (p.x.round() as i32, p.y.round() as i32)).unwrap_or((0, 0));
    tauri::async_runtime::spawn_blocking(move || open(&app, target, p.0, p.1)).await.map_err(|e| e.to_string())?
}

/// Applies one choice: `layout:<slot>`, `size:WxH`, `monitor:N`, `maximize`, `restore`,
/// `minimize` or `windows-snap`. Returns the sentence the flyout shows.
#[tauri::command]
pub(crate) async fn size_flyout_apply(app: AppHandle, hwnd: i64, target: String) -> Result<String, String> {
    let t = sf::parse_target(&target)?;
    size_flyout_hide(app);
    tauri::async_runtime::spawn_blocking(move || apply(hwnd as isize, t)).await.map_err(|e| e.to_string())?
}

#[cfg(windows)]
fn apply(hwnd: isize, t: Target) -> Result<String, String> {
    let action = match t {
        Target::Layout(slot) => format!("snap:{slot}"),
        Target::Size(w, h) => format!("size:{w}x{h}"),
        Target::Monitor(n) => format!("monitor:{n}"),
        Target::Maximize => "maximize".into(),
        Target::Restore => "restore".into(),
        Target::Minimize => "minimize".into(),
        Target::WindowsSnap => {
            crate::win_caption_engine::open_windows_snap(hwnd);
            return Ok("Opened Windows snap layouts.".into());
        }
    };
    crate::magic::win::window_action(hwnd, &action)
}

#[cfg(not(windows))]
fn apply(_hwnd: isize, _t: Target) -> Result<String, String> {
    Err("Sizing windows needs Windows.".into())
}
