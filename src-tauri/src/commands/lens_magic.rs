//! Lens Magic: the orb button on the Top Bar (it replaced the "?" in 0.6) opens this flyout under
//! the bar. It shows commands for the app the person was just using, an Ask box (handed to Lens
//! Command, so every question goes through the same AI client, safety check and approvals), quick
//! actions and Guide tips. See docs/LENS_MAGIC.md.
//!
//! Nothing here runs until the button is pressed: the window is built on first open, never at
//! start-up, and the only thing read is the front app window's title and program name (on this PC,
//! never sent anywhere unless the person asks Lens about it).
use crate::AppState;
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};

pub(crate) const LABEL: &str = "lensmagic";
/// Sent to the flyout each time it opens, with the `LensMagicContext` captured at that moment.
pub(crate) const EVT_OPEN: &str = "lens://lensmagic-open";
/// Panel size in logical pixels.
pub(crate) const PANEL_W: f64 = 420.0;
pub(crate) const PANEL_H: f64 = 620.0;
/// Gap from the screen edges and below the Top Bar, logical pixels.
pub(crate) const MARGIN: f64 = 8.0;

/// What was on screen when Lens Magic opened.
#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LensMagicContext {
    /// The app window (0 when there was none).
    pub hwnd: i64,
    /// Full program path ("" when unknown).
    pub process: String,
    /// "Code", "msedge" … (the program's file name without .exe).
    pub app_name: String,
    pub title: String,
    /// Same categories as Lens Command (code, explorer, browser, office, notes, terminal, chat, lens, other).
    pub category: String,
    pub fullscreen: bool,
    /// How many displays are connected.
    pub monitors: u32,
}

static LAST: std::sync::Mutex<Option<LensMagicContext>> = std::sync::Mutex::new(None);

/// Where the panel goes (all physical pixels). `screen` is the monitor's (x, y, w, h); `bar_h` the
/// Top Bar's height; `anchor_x` the button's centre on screen, when known. The panel sits just below
/// the bar, centred under the button but kept inside the monitor, and never taller than the space.
pub(crate) fn panel_rect(screen: (i32, i32, u32, u32), bar_h: i32, scale: f64, anchor_x: Option<i32>) -> (i32, i32, u32, u32) {
    let (sx, sy, sw, sh) = screen;
    let scale = if scale.is_finite() && scale > 0.0 { scale } else { 1.0 };
    let m = (MARGIN * scale).round() as i32;
    let w = ((PANEL_W * scale).round() as i32).min(sw as i32 - 2 * m).max(1);
    let top = sy + bar_h.max(0) + m;
    let h = ((PANEL_H * scale).round() as i32).min(sy + sh as i32 - top - m).max(1);
    let right_most = sx + sw as i32 - w - m;
    let x = match anchor_x {
        Some(ax) => (ax - w / 2).clamp(sx + m, right_most.max(sx + m)),
        None => right_most,
    };
    (x, top, w as u32, h as u32)
}

fn capture(app: &AppHandle) -> LensMagicContext {
    let monitors = app.available_monitors().map(|m| m.len() as u32).unwrap_or(1);
    #[cfg(windows)]
    {
        if let Some(f) = crate::clip::uia::front_app_window() {
            return LensMagicContext {
                hwnd: f.hwnd as i64,
                app_name: crate::clip::appctx::file_name(&f.process).trim_end_matches(".exe").to_string(),
                process: f.process,
                title: f.title,
                category: f.category,
                fullscreen: f.fullscreen,
                monitors,
            };
        }
    }
    LensMagicContext { category: "other".into(), monitors, ..Default::default() }
}

static BUILD: std::sync::Mutex<()> = std::sync::Mutex::new(());

fn ensure_window(app: &AppHandle) -> Result<tauri::WebviewWindow, String> {
    if let Some(w) = app.get_webview_window(LABEL) {
        return Ok(w);
    }
    let _one = BUILD.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(w) = app.get_webview_window(LABEL) {
        return Ok(w);
    }
    // From its tauri.conf.json entry (create: false), so it shares every other Lens window's
    // WebView2 settings (a webview built with other browser arguments fails with 0x8007139F).
    crate::app::setup::build_window_from_config(app, LABEL).ok_or_else(|| "the Lens Magic window could not be created".to_string())
}

fn place(app: &AppHandle, win: &tauri::WebviewWindow, anchor_x: Option<i32>) {
    let state = app.state::<AppState>();
    let cfg = state.config.lock().unwrap_or_else(|e| e.into_inner()).clone();
    // The monitor the button was pressed on (the pointer is on it), else Lens's own.
    let monitor = app
        .cursor_position()
        .ok()
        .and_then(|p| app.monitor_from_point(p.x, p.y).ok().flatten())
        .or_else(|| crate::app::watcher::lens_monitor(app, &cfg.func.target_monitor).ok().flatten());
    let Some(m) = monitor else { return };
    let scale = m.scale_factor();
    let bar_h = ((cfg.top_bar.height as f64) * scale) as i32 + if cfg.top_bar.floating { (10.0 * scale) as i32 } else { 0 };
    let (x, y, w, h) = panel_rect((m.position().x, m.position().y, m.size().width, m.size().height), bar_h, scale, anchor_x);
    crate::app::place::place_window(win, x, y, w, h);
}

fn is_showing(app: &AppHandle) -> bool {
    app.get_webview_window(LABEL).map(|w| w.is_visible().unwrap_or(false)).unwrap_or(false)
}

fn show(app: &AppHandle, anchor_x: Option<i32>, ctx: LensMagicContext) -> Result<(), String> {
    let fresh = app.get_webview_window(LABEL).is_none();
    let win = ensure_window(app)?;
    place(app, &win, anchor_x);
    let _ = app.emit_to(LABEL, EVT_OPEN, &ctx);
    let _ = win.show();
    let _ = win.set_focus();
    eprintln!("[Lens UI] lens magic: shown ({}; app category {})", if fresh { "first open, window built" } else { "reopened" }, ctx.category);
    watch_focus(app.clone(), win);
    Ok(())
}

fn hide(app: &AppHandle, reason: &str) {
    if let Some(w) = app.get_webview_window(LABEL) {
        if w.is_visible().unwrap_or(false) {
            eprintln!("[Lens UI] lens magic: hidden ({reason})");
        }
        let _ = w.hide();
    }
}

/// Opens Lens Magic under the Top Bar, or closes it if it's showing (a second press of the orb).
/// `anchor_x` is the button's centre in physical screen pixels, when the Top Bar knows it.
/// Returns whether it will be showing.
#[tauri::command]
pub(crate) fn toggle_lens_magic(app: AppHandle, anchor_x: Option<i32>) -> Result<bool, String> {
    if is_showing(&app) {
        hide(&app, "orb pressed again");
        return Ok(false);
    }
    // Read what's on screen now, before the flyout takes the foreground.
    let ctx = capture(&app);
    *LAST.lock().unwrap_or_else(|e| e.into_inner()) = Some(ctx.clone());
    // Building a webview on the IPC thread that waits for it can hang on Windows.
    std::thread::spawn(move || {
        if let Err(e) = show(&app, anchor_x, ctx) {
            eprintln!("[Lens UI] lens magic: open failed ({e})");
        }
    });
    Ok(true)
}

/// What was on screen at the last open (the page asks once on its first load, when the open
/// event may have been sent before it was listening).
#[tauri::command]
pub(crate) fn lens_magic_context() -> LensMagicContext {
    LAST.lock().unwrap_or_else(|e| e.into_inner()).clone().unwrap_or_else(|| LensMagicContext { category: "other".into(), ..Default::default() })
}

/// Hides Lens Magic (Esc, running an action, focus moving away). Safe when it doesn't exist.
#[tauri::command]
pub(crate) fn lens_magic_hide(app: AppHandle, reason: Option<String>) {
    hide(&app, reason.as_deref().unwrap_or("unspecified"));
}

static OPEN_SEQ: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

/// Closes the flyout when another window takes the foreground (Windows' own answer; the page's
/// focus events are unreliable on WebView2). Only after it has held the foreground since this
/// open, and never in the first 500 ms.
#[cfg(windows)]
fn watch_focus(app: AppHandle, win: tauri::WebviewWindow) {
    use std::sync::atomic::Ordering;
    use std::time::{Duration, Instant};
    let seq = OPEN_SEQ.fetch_add(1, Ordering::SeqCst) + 1;
    let Ok(ours) = win.hwnd().map(|h| h.0 as isize) else { return };
    std::thread::spawn(move || {
        let opened = Instant::now();
        let mut held = false;
        let mut away_since: Option<Instant> = None;
        loop {
            std::thread::sleep(Duration::from_millis(100));
            if OPEN_SEQ.load(Ordering::SeqCst) != seq {
                return;
            }
            let Some(w) = app.get_webview_window(LABEL) else { return };
            if !w.is_visible().unwrap_or(false) {
                return;
            }
            let front = crate::app::watcher::foreground_hwnd();
            if front == Some(ours) {
                held = true;
                away_since = None;
                continue;
            }
            if !held || opened.elapsed() < Duration::from_millis(500) {
                continue;
            }
            let since = *away_since.get_or_insert_with(Instant::now);
            if since.elapsed() >= Duration::from_millis(250) {
                let _ = w.hide();
                eprintln!("[Lens UI] lens magic: hidden (another window took the focus)");
                return;
            }
        }
    });
}

#[cfg(not(windows))]
fn watch_focus(_app: AppHandle, _win: tauri::WebviewWindow) {
    let _ = &OPEN_SEQ;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sits_under_the_bar_at_the_right_without_an_anchor() {
        let (x, y, w, h) = panel_rect((0, 0, 1920, 1080), 34, 1.0, None);
        assert_eq!((w, h), (420, 620));
        assert_eq!(x, 1920 - 420 - 8);
        assert_eq!(y, 34 + 8);
    }

    #[test]
    fn centres_under_the_button_but_stays_on_the_monitor() {
        let (x, _, w, _) = panel_rect((0, 0, 1920, 1080), 34, 1.0, Some(1000));
        assert_eq!(x, 1000 - w as i32 / 2);
        let (x, _, _, _) = panel_rect((0, 0, 1920, 1080), 34, 1.0, Some(1910));
        assert_eq!(x, 1920 - 420 - 8);
        let (x, _, _, _) = panel_rect((1920, 0, 1920, 1080), 34, 1.0, Some(1925));
        assert_eq!(x, 1920 + 8);
    }

    #[test]
    fn scales_and_fits_a_short_screen() {
        let (_, y, w, h) = panel_rect((0, 0, 2560, 1440), 51, 1.5, None);
        assert_eq!(w, 630);
        assert_eq!(y, 51 + 12);
        assert_eq!(h, 930);
        let (_, y, _, h) = panel_rect((0, 0, 1366, 600), 34, 1.0, None);
        assert_eq!(h as i32, 600 - y - 8);
    }

    #[test]
    fn bad_scale_falls_back_to_one() {
        assert_eq!(panel_rect((0, 0, 1920, 1080), 34, f64::NAN, None), panel_rect((0, 0, 1920, 1080), 34, 1.0, None));
    }
}
