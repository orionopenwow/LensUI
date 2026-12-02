//! Lens Snip commands: capture, the pre-save studio's actions, pins, history, recording and
//! scrolling capture. See docs/SNIP.md.
//!
//! Nothing runs until Lens Snip is turned on (Settings › Theme & Look… › Snip). Every action is one
//! the user picks: nothing is uploaded, shared or sent on its own.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::{
    AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindowBuilder,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

use crate::shelf::{ShelfItemInput, ShelfKind};
use crate::snip::config::SnipSettings;
use crate::snip::geom::{self, Monitor, Rect};
use crate::snip::history::SnipEntry;
use crate::snip::ocr::OcrResult;
use crate::snip::recent::{self, RecentTarget};
use crate::snip::redact::{self, Suggestion};
use crate::snip::overlay::{Mode, Pick, Target};
use crate::snip::service::{self, Snip, WindowInfo};
use crate::snip::stitch::{Img, Push, Stitcher};
use crate::snip::{image, printscreen, record, template};

/// The old WebView selection page listens for this; the native overlay (B-151) no longer sends it.
#[allow(dead_code)]
pub const EVT_BEGIN: &str = "lens://snip/begin";
pub const EVT_STUDIO: &str = "lens://snip/studio";
pub const EVT_RECORD: &str = "lens://snip/record";
pub const EVT_SCROLL: &str = "lens://snip/scroll";
pub const EVT_HISTORY: &str = "lens://snip/history";

const OVERLAY: &str = "snip";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SnipStatus {
    pub settings: SnipSettings,
    /// OCR language packs installed on this PC.
    pub ocr_languages: Vec<String>,
    /// ffmpeg was found (needed for recording).
    pub can_record: bool,
    pub hotkey_ok: bool,
    pub print_screen_owned: bool,
    pub message: String,
    pub recording: bool,
}

// ============================================================================ settings & hotkeys

fn hotkeys() -> &'static Mutex<(Vec<Shortcut>, bool, bool, String)> {
    static H: std::sync::OnceLock<Mutex<(Vec<Shortcut>, bool, bool, String)>> =
        std::sync::OnceLock::new();
    H.get_or_init(|| Mutex::new((Vec::new(), false, false, String::new())))
}

fn status(settings: SnipSettings) -> SnipStatus {
    let h = hotkeys().lock().unwrap_or_else(|e| e.into_inner());
    SnipStatus {
        settings,
        ocr_languages: crate::snip::ocr::languages(),
        can_record: ffmpeg().is_some(),
        hotkey_ok: h.1,
        print_screen_owned: h.2,
        message: h.3.clone(),
        recording: recording()
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .is_some(),
    }
}

/// Registers the capture hotkey (and Print Screen when chosen) only while Lens Snip is on.
pub(crate) fn sync_snip(app: &AppHandle, s: &SnipSettings) {
    let mut h = hotkeys().lock().unwrap_or_else(|e| e.into_inner());
    for sc in h.0.drain(..) {
        let _ = app.global_shortcut().unregister(sc);
    }
    h.1 = false;
    h.2 = false;
    h.3 = String::new();
    apply_print_screen(s.enabled && s.print_screen);
    if !s.enabled {
        return;
    }
    let mut keys: Vec<String> = Vec::new();
    match crate::win_summon::parse_hotkey(&s.hotkey) {
        Some(spec) => keys.push(spec.canonical()),
        None => h.3 = "Use a modifier (Ctrl, Alt or Win) and a key, e.g. Ctrl+Alt+X.".into(),
    }
    if s.print_screen {
        keys.push("PrintScreen".into());
    }
    for (i, k) in keys.iter().enumerate() {
        let Ok(sc) = k.parse::<Shortcut>() else {
            h.3 = format!("{k} can't be used as a shortcut.");
            continue;
        };
        let handle = app.clone();
        let res = app.global_shortcut().on_shortcut(sc, move |_a, _s, ev| {
            if ev.state == ShortcutState::Pressed {
                let a = handle.clone();
                std::thread::spawn(move || hotkey_pressed(&a));
            }
        });
        match res {
            Ok(()) => {
                h.0.push(sc);
                if i == 0 {
                    h.1 = true;
                } else {
                    h.2 = true;
                }
            }
            Err(_) => {
                h.3 = if k == "PrintScreen" {
                    "Windows kept the Print Screen key (a policy may reserve it). Your Lens Snip shortcut still works.".into()
                } else {
                    "Another app already uses this shortcut.".into()
                }
            }
        }
    }
}

/// The hotkey stops a recording in progress; otherwise it starts a capture.
fn hotkey_pressed(app: &AppHandle) {
    if recording()
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .is_some()
    {
        let _ = snip_record_stop(app.clone());
        return;
    }
    let s = service::load_settings();
    if let Err(e) = start(app, &s.default_mode, s.delay_seconds) {
        eprintln!("[Lens Snip] {e}");
    }
}

/// Print Screen takeover with an exact, one-time backup (see `snip::printscreen`).
fn apply_print_screen(on: bool) {
    #[cfg(windows)]
    {
        use crate::snip::win::{reg_delete, reg_get_dword, reg_set_dword};
        let path = service::printscreen_backup_path();
        let stored: Option<printscreen::Backup> = std::fs::read(&path)
            .ok()
            .and_then(|b| serde_json::from_slice(&b).ok());
        let current = reg_get_dword(printscreen::KEY, printscreen::VALUE);
        if on {
            let (act, backup) = printscreen::plan_enable(current, stored);
            if let Some(b) = backup {
                let _ = std::fs::create_dir_all(service::snip_dir());
                if let Ok(json) = serde_json::to_vec(&b) {
                    let _ = std::fs::write(&path, json);
                }
            }
            if let printscreen::RegAction::SetDword(v) = act {
                let _ = reg_set_dword(printscreen::KEY, printscreen::VALUE, v);
            }
        } else {
            match printscreen::plan_restore(stored, current) {
                printscreen::RegAction::SetDword(v) => {
                    let _ = reg_set_dword(printscreen::KEY, printscreen::VALUE, v);
                }
                printscreen::RegAction::DeleteValue => {
                    let _ = reg_delete(printscreen::KEY, printscreen::VALUE);
                }
                printscreen::RegAction::Nothing => {}
            }
            if stored.is_some() {
                let _ = crate::clip::store::remove_owned(&path);
            }
        }
    }
    #[cfg(not(windows))]
    {
        let _ = on;
        let _ = (printscreen::KEY, printscreen::VALUE);
    }
}

/// Startup: registers the hotkey when Lens Snip is on.
pub(crate) fn init(app: &AppHandle) {
    let s = service::load_settings();
    sync_snip(app, &s);
    if s.enabled {
        // After the start-up windows, which are built right after the Dock and Top Bar.
        prewarm_editor(app, Duration::from_secs(8));
    }
}

/// Builds the (hidden) editor window once the Dock and Top Bar are up, so the first snip opens
/// its editor at once instead of building a WebView right after the overlay closes.
fn prewarm_editor(app: &AppHandle, after: Duration) {
    let app = app.clone();
    let _ = std::thread::Builder::new().name("lens-snip-prewarm".into()).spawn(move || {
        let t0 = std::time::Instant::now();
        while !crate::app::setup::core_surfaces_ready() && t0.elapsed() < Duration::from_secs(90) {
            std::thread::sleep(Duration::from_millis(250));
        }
        std::thread::sleep(after);
        // One throwaway capture of the whole desktop, so the first real snip doesn't pay for the
        // first screen read-back (it stalled the CI desktop for ~450 ms once).
        let mons = monitors();
        if !mons.is_empty() {
            let _ = capture(&geom::virtual_bounds(&mons), false);
        }
        if app.get_webview_window(OVERLAY).is_none() {
            if let Err(e) = build_overlay(&app) {
                eprintln!("[Lens Snip] could not prepare the editor: {e}");
            }
        }
    });
}

/// Exit and "Remove all Lens changes": hands Print Screen back to Windows.
/// Puts the Print Screen key back exactly as it was (used by "Remove all Lens changes").
pub(crate) fn restore_print_screen() {
    apply_print_screen(false);
}

pub(crate) fn shutdown() {
    apply_print_screen(false);
    let _ = stop_recording();
}

#[tauri::command(async)]
pub(crate) fn snip_status() -> SnipStatus {
    status(service::load_settings())
}

#[tauri::command]
pub(crate) fn snip_set_settings(
    app: AppHandle,
    settings: SnipSettings,
) -> Result<SnipStatus, String> {
    let saved = service::save_settings(&settings)?;
    sync_snip(&app, &saved);
    if saved.enabled {
        prewarm_editor(&app, Duration::from_millis(500));
    }
    Ok(status(saved))
}

// ============================================================================ capture

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionInfo {
    pub id: String,
    pub mode: String,
    pub origin: Rect,
    pub monitors: Vec<Monitor>,
    pub windows: Vec<WindowInfo>,
    /// The frozen screen as a PNG data URL.
    pub frame: String,
    pub source_app: String,
    pub last_region: Option<Rect>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SnipInfo {
    pub id: String,
    pub w: u32,
    pub h: u32,
    pub png: String,
    pub screen_rect: Rect,
    pub source_app: String,
    pub source_title: String,
}

fn current_mode() -> &'static Mutex<String> {
    static M: std::sync::OnceLock<Mutex<String>> = std::sync::OnceLock::new();
    M.get_or_init(|| Mutex::new("region".into()))
}

fn monitors() -> Vec<Monitor> {
    #[cfg(windows)]
    {
        crate::snip::win::monitors()
    }
    #[cfg(not(windows))]
    {
        Vec::new()
    }
}

fn capture(r: &Rect, cursor: bool) -> Result<Img, String> {
    #[cfg(windows)]
    {
        crate::snip::win::capture_rect(r, cursor)
    }
    #[cfg(not(windows))]
    {
        let _ = (r, cursor);
        Err("Screen capture is only available on Windows.".into())
    }
}

fn capture_window(hwnd: i64) -> Result<(Img, Rect), String> {
    #[cfg(windows)]
    {
        crate::snip::win::capture_window(hwnd)
    }
    #[cfg(not(windows))]
    {
        let _ = hwnd;
        Err("Window capture is only available on Windows.".into())
    }
}

/// The last studio hand-off, for an overlay page that loads after the event was emitted.
fn pending_studio() -> &'static Mutex<Option<SnipInfo>> {
    static P: std::sync::OnceLock<Mutex<Option<SnipInfo>>> = std::sync::OnceLock::new();
    P.get_or_init(|| Mutex::new(None))
}

fn open_studio(app: &AppHandle, info: &SnipInfo) {
    *pending_studio().lock().unwrap_or_else(|e| e.into_inner()) = Some(info.clone());
    let _ = app.emit(EVT_STUDIO, info);
}

/// The overlay page asks for this on load: a studio hand-off it may have missed.
#[tauri::command]
pub(crate) fn snip_take_pending() -> Option<SnipInfo> {
    pending_studio()
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .take()
}

fn windows_list() -> Vec<WindowInfo> {
    #[cfg(windows)]
    {
        crate::snip::win::windows_list()
    }
    #[cfg(not(windows))]
    {
        Vec::new()
    }
}

fn foreground() -> Option<WindowInfo> {
    #[cfg(windows)]
    {
        crate::snip::win::foreground()
    }
    #[cfg(not(windows))]
    {
        None
    }
}

/// One snip at a time: a second press of the hotkey while the overlay is up does nothing.
static OVERLAY_UP: AtomicBool = AtomicBool::new(false);

struct OverlayUp;

impl OverlayUp {
    fn take() -> Option<OverlayUp> {
        // `then`, not `then_some`: `then_some(OverlayUp)` builds the guard even when the flag was
        // already set, and dropping that spare guard cleared the flag under the open overlay, so a
        // burst of shortcut presses stacked overlays (E2E "one-at-a-time").
        (!OVERLAY_UP.swap(true, Ordering::SeqCst)).then(|| OverlayUp)
    }
}

impl Drop for OverlayUp {
    fn drop(&mut self) {
        OVERLAY_UP.store(false, Ordering::SeqCst);
    }
}

/// Freezes the screen, lets the person snip on the native overlay (`snip::overlay_win`, its own
/// thread, no WebView), copies the snip to the clipboard and opens it in the editor window, like
/// Snipping Tool. `mode = "last"` re-captures the previous region straight into the editor.
///
/// Runs on a worker thread (never Tauri's main thread): the overlay's message loop blocks it until
/// the person snips or cancels. Lens's main thread is not touched until the editor opens, after
/// the overlay is gone, so a busy main thread can never leave a frozen screen up (B-151).
fn start(app: &AppHandle, mode: &str, delay: u32) -> Result<(), String> {
    if delay > 0 {
        std::thread::sleep(Duration::from_secs(delay.min(10) as u64));
    }
    let s = service::load_settings();
    let fg = foreground();
    let mons = monitors();
    if mons.is_empty() {
        return Err("No display found.".into());
    }
    let vb = geom::virtual_bounds(&mons);
    if mode == "last" {
        if let Some(r) = service::last_region() {
            let img = capture(&geom::clamp(&r, &vb), s.include_cursor)?;
            let snip = Snip {
                id: service::new_id("snip"),
                img,
                screen_rect: r,
                source_app: fg.as_ref().map(|w| w.app.clone()).unwrap_or_default(),
                source_title: fg.as_ref().map(|w| w.title.clone()).unwrap_or_default(),
                created_ms: service::now_ms(),
            };
            return deliver(app, snip);
        }
    }
    // A full-screen game (or video) in front: no overlay over it, which would pull it out of
    // focus. Snip that display straight to the clipboard instead; the game keeps the keyboard.
    if let Some((screen, title)) = fullscreen_app_in_front() {
        return snip_fullscreen_app(app, screen, &title, s.include_cursor);
    }
    // A press right after Esc can land while the last overlay's thread is still tidying up
    // (its windows are already gone): wait a moment for the slot rather than ignore the press.
    let mut up = OverlayUp::take();
    for _ in 0..15 {
        if up.is_some() {
            break;
        }
        std::thread::sleep(Duration::from_millis(20));
        up = OverlayUp::take();
    }
    let Some(up) = up else {
        eprintln!("Lens Snip: a snip is already open; this press did nothing");
        return Ok(());
    };
    // The whole desktop, frozen before the overlay appears.
    let frame = capture(&vb, s.include_cursor)?;
    let windows = windows_list();
    let pick = pick_on_overlay(&frame, &vb, &mons, &windows, mode);
    drop(up);
    match pick {
        Ok(Some(p)) => {
            let kind = p.kind();
            let t = Instant::now();
            let r = finish_pick(app, p, &frame, (vb.x, vb.y), &windows, fg);
            if r.is_ok() {
                eprintln!("Lens Snip: {kind} snip finished in {} ms", t.elapsed().as_millis());
            }
            r
        }
        Ok(None) => Ok(()),
        Err(e) => {
            // The overlay could not open: hand over to Windows' own Snipping Tool rather than
            // leave the person with nothing.
            eprintln!("[Lens Snip] {e}; opening Snipping Tool instead");
            open_screenclip();
            Err(e)
        }
    }
}

fn fullscreen_app_in_front() -> Option<(Rect, String)> {
    #[cfg(windows)]
    {
        crate::snip::win::fullscreen_app_in_front()
    }
    #[cfg(not(windows))]
    {
        None
    }
}

/// Snips the display a full-screen app covers, with no overlay and no editor (both would take
/// the game's focus): the picture goes on the clipboard and into Snip's recent list, and a short
/// note beside the Dock says so. Windows hands back a black picture for games it won't let other
/// apps read; then nothing is copied and the note says why.
fn snip_fullscreen_app(app: &AppHandle, screen: Rect, title: &str, cursor: bool) -> Result<(), String> {
    let img = capture(&screen, cursor)?;
    let name = if title.trim().is_empty() { "the full-screen app".to_string() } else { format!("“{}”", title.trim()) };
    if image::is_blank(&img) {
        eprintln!("Lens Snip: full-screen app in front ({title}); Windows gave a black picture, nothing copied");
        let _ = app.emit(EVT_NOTICE, SnipNotice::error(format!("Windows doesn't let apps capture {name}. Use the game's own screenshot key.")));
        return Ok(());
    }
    let png = image::encode_png(&img, true)?;
    set_clipboard(&img, &png)?;
    eprintln!("Lens Snip: full-screen app in front ({title}); snipped its display {}×{} without an overlay", img.w, img.h);
    let snip = Snip {
        id: service::new_id("snip"),
        img,
        screen_rect: screen,
        source_app: String::new(),
        source_title: title.to_string(),
        created_ms: service::now_ms(),
    };
    service::put_snip(snip);
    let _ = app.emit(EVT_NOTICE, SnipNotice::success(format!("Snipped {name} to the clipboard. Lens doesn't cover full-screen games.")));
    Ok(())
}

/// A short line beside the Dock (src/dock/DockNotice.tsx), for Snip results that open no window.
const EVT_NOTICE: &str = "lens://snip/notice";

#[derive(Debug, Clone, Serialize)]
struct SnipNotice {
    kind: &'static str,
    text: String,
}

impl SnipNotice {
    fn success(text: String) -> SnipNotice {
        SnipNotice { kind: "success", text }
    }
    fn error(text: String) -> SnipNotice {
        SnipNotice { kind: "error", text }
    }
}

/// Shows the native overlay and waits for a pick (`None`: cancelled).
fn pick_on_overlay(frame: &Img, vb: &Rect, mons: &[Monitor], windows: &[WindowInfo], mode: &str) -> Result<Option<Pick>, String> {
    #[cfg(windows)]
    {
        let targets = windows.iter().map(|w| Target { hwnd: w.hwnd, rect: w.rect }).collect();
        crate::snip::overlay_win::run(frame, (vb.x, vb.y), mons, targets, Mode::from_setting(mode))
    }
    #[cfg(not(windows))]
    {
        let _ = (frame, vb, mons, windows, Mode::from_setting(mode), Target { hwnd: 0, rect: Rect::default() });
        Err("Screen capture is only available on Windows.".into())
    }
}

/// Windows' Snipping Tool, as a fallback when Lens's overlay can't open.
fn open_screenclip() {
    #[cfg(windows)]
    {
        let _ = std::process::Command::new("explorer.exe").arg("ms-screenclip:").spawn();
    }
}

/// Turns what the person picked on the overlay into a snip (cut from the frozen frame, so a hung
/// app can't hold it up), or starts the recording or scrolling capture they asked for.
fn finish_pick(app: &AppHandle, pick: Pick, frame: &Img, origin: (i32, i32), windows: &[WindowInfo], fg: Option<WindowInfo>) -> Result<(), String> {
    let full = Rect::new(origin.0, origin.1, frame.w as i32, frame.h as i32);
    let cut = |r: &Rect| -> Result<(Img, Rect), String> {
        let r = r.intersect(&full);
        let local = Rect::new(r.x - full.x, r.y - full.y, r.w, r.h);
        image::crop(frame, &local).map(|i| (i, r)).ok_or_else(|| "The selection is outside the screen.".to_string())
    };
    let window = |hwnd: i64| windows.iter().find(|w| w.hwnd == hwnd).cloned();
    let (img, rect, source) = match pick {
        Pick::Record(r) => {
            snip_record_start(app.clone(), r)?;
            return Ok(());
        }
        Pick::Scroll { hwnd, .. } => {
            let w = window(hwnd).ok_or("Choose a window to scroll.")?;
            let snip = scroll_capture(app, &w)?;
            return deliver(app, snip);
        }
        Pick::Window { hwnd, rect } => {
            let (img, r) = cut(&rect)?;
            (img, r, window(hwnd))
        }
        Pick::Freeform { bounds, points } => {
            let (mut img, r) = cut(&bounds)?;
            crate::snip::overlay::apply_lasso(&mut img, &points, &r);
            (img, r, fg)
        }
        Pick::Region(r) => {
            let (img, r) = cut(&r)?;
            service::set_last_region(r);
            (img, r, fg)
        }
        Pick::Screen(r) | Pick::AllScreens(r) => {
            let (img, r) = cut(&r)?;
            (img, r, fg)
        }
    };
    let snip = Snip {
        id: service::new_id("snip"),
        img,
        screen_rect: rect,
        source_app: source.as_ref().map(|w| w.app.clone()).unwrap_or_default(),
        source_title: source.map(|w| w.title).unwrap_or_default(),
        created_ms: service::now_ms(),
    };
    deliver(app, snip)
}

/// Like Snipping Tool: the snip goes on the clipboard straight away, then opens in the editor.
fn deliver(app: &AppHandle, snip: Snip) -> Result<(), String> {
    let t = Instant::now();
    let png = image::encode_png(&snip.img, true)?;
    // The clipboard on a thread of its own: emptying it waits on whichever app owned it last, and
    // a slow or hung owner must never hold up the editor (Snipping Tool opens at once too).
    {
        let (img, png) = (snip.img.clone(), png.clone());
        let spawned = std::thread::Builder::new().name("lens-snip-clip".into()).spawn(move || match set_clipboard(&img, &png) {
            Ok(()) => eprintln!("Lens Snip: {}×{} on the clipboard after {} ms", img.w, img.h, t.elapsed().as_millis()),
            Err(e) => eprintln!("[Lens Snip] could not copy the snip: {e}"),
        });
        if let Err(e) = spawned {
            eprintln!("[Lens Snip] could not copy the snip: {e}");
        }
    }
    let info = SnipInfo {
        id: snip.id.clone(),
        w: snip.img.w,
        h: snip.img.h,
        png: image::data_url(&png),
        screen_rect: snip.screen_rect,
        source_app: snip.source_app.clone(),
        source_title: snip.source_title.clone(),
    };
    service::put_snip(snip);
    let r = open_studio_window(app, &info);
    match &r {
        Ok(()) => eprintln!("Lens Snip: editor shown after {} ms", t.elapsed().as_millis()),
        Err(e) => eprintln!("[Lens Snip] could not open the editor: {e}"),
    }
    r
}

/// Magic Mouse (wave M3): captures `r` (physical px) at the end of a hold-and-drag gesture and
/// opens it in the studio, where copy, OCR, save, Shelf and Ask Claude (which asks first) live.
/// Only ever called for that gesture: nothing is captured in the background. The pointer is left
/// out of the picture.
/// `source` names the app and title the snip came from (`None`: the foreground window).
pub(crate) fn capture_into_studio(app: &AppHandle, r: Rect, source: Option<(String, String)>) -> Result<(), String> {
    let info = capture_region(r, source)?;
    open_studio_window(app, &info)
}

/// Captures `r` (physical px) into an open snip without showing the studio, for callers that
/// run one Snip action themselves (Lens Browser's Magic snip: copy, Shelf, pin, OCR). `source`
/// names where it came from (app, title); `None` uses the foreground window. The pointer is left
/// out of the picture.
pub(crate) fn capture_region(r: Rect, source: Option<(String, String)>) -> Result<SnipInfo, String> {
    let fg = foreground();
    let mons = monitors();
    if mons.is_empty() {
        return Err("No display found.".into());
    }
    let vb = geom::virtual_bounds(&mons);
    let region = geom::clamp(&r, &vb);
    if region.w < 2 || region.h < 2 {
        return Err("The region is off screen.".into());
    }
    let img = capture(&region, false)?;
    let (source_app, source_title) = source.unwrap_or_else(|| {
        (
            fg.as_ref().map(|w| w.app.clone()).unwrap_or_default(),
            fg.as_ref().map(|w| w.title.clone()).unwrap_or_default(),
        )
    });
    let snip = Snip {
        id: service::new_id("snip"),
        img,
        screen_rect: region,
        source_app,
        source_title,
        created_ms: service::now_ms(),
    };
    let info = info_of(&snip)?;
    service::put_snip(snip);
    Ok(info)
}

/// Opens the editor (the `snip` window) on the display that holds the snip: an ordinary window,
/// not top-most and not full screen, sized to the snip. Called from worker threads only.
fn open_studio_window(app: &AppHandle, info: &SnipInfo) -> Result<(), String> {
    let win = match app.get_webview_window(OVERLAY) {
        Some(w) => w,
        None => build_overlay(app)?,
    };
    open_studio(app, info);
    let place = geom::studio_placement(&monitors(), &info.screen_rect, info.w, info.h);
    let _ = win.unminimize();
    let _ = win.set_position(PhysicalPosition::new(place.x, place.y));
    let _ = win.set_size(PhysicalSize::new(place.w as u32, place.h as u32));
    let _ = win.show();
    let _ = win.set_focus();
    // The window in front is not enough: the page inside must have the keyboard too, or a real
    // Esc (and Ctrl+C, the tool keys) goes nowhere (Campton's PC and the E2E, 2026-12-02).
    let _ = AsRef::<tauri::Webview<_>>::as_ref(&win).set_focus();
    // Moving to a display with a different DPI may make Windows resize the window; put it back
    // once the move has settled.
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(150));
        let _ = win.set_position(PhysicalPosition::new(place.x, place.y));
        let _ = win.set_size(PhysicalSize::new(place.w as u32, place.h as u32));
        // The editor must have the keyboard (Esc, Ctrl+C, the tool keys) like Snipping Tool's.
        let _ = AsRef::<tauri::Webview<_>>::as_ref(&win).set_focus();
        #[cfg(windows)]
        if let Ok(th) = win.hwnd() {
            use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, SetForegroundWindow};
            // Tauri's handle comes from a newer `windows` crate: same window, other type.
            let h = windows::Win32::Foundation::HWND(th.0 as *mut _);
            let front = unsafe { GetForegroundWindow() } == h;
            if !front {
                let _ = win.set_focus();
                let _ = AsRef::<tauri::Webview<_>>::as_ref(&win).set_focus();
                std::thread::sleep(Duration::from_millis(50));
                let again = unsafe { GetForegroundWindow() } == h || unsafe { SetForegroundWindow(h) }.as_bool();
                eprintln!("Lens Snip: the editor was not in front after opening; asked again ({})", if again { "now in front" } else { "Windows refused" });
            }
        }
    });
    Ok(())
}

/// Built from its tauri.conf.json entry ("create": false), like Lens's other on-demand windows,
/// so it gets the same WebView2 environment options as every other window. A window built in code
/// with different options (the E2E build adds a DevTools port to every configured window) is
/// refused by WebView2 with 0x8007139F. Never call this from the main thread inside a sync command
/// (see `build_window_from_config`); Snip's callers run on worker threads.
fn build_overlay(app: &AppHandle) -> Result<tauri::WebviewWindow, String> {
    match build_overlay_once(app) {
        Ok(w) => Ok(w),
        // WebView2 answers 0x8007139F ("not in the correct state") when it isn't ready for
        // another controller yet; one short retry, then report it.
        Err(e) if e.contains("8007139F") => {
            std::thread::sleep(Duration::from_millis(250));
            build_overlay_once(app).map_err(|e2| format!("{e2} (after a retry; first: {e})"))
        }
        Err(e) => Err(e),
    }
}

fn build_overlay_once(app: &AppHandle) -> Result<tauri::WebviewWindow, String> {
    if let Some(w) = app.get_webview_window(OVERLAY) {
        return Ok(w);
    }
    if let Some(w) = crate::app::setup::build_window_from_config(app, OVERLAY) {
        return Ok(w);
    }
    // No config entry (should not happen): build it in code, matching the config entry.
    WebviewWindowBuilder::new(
        app,
        OVERLAY,
        WebviewUrl::App("index.html?surface=snip".into()),
    )
    .title("Lens Snip")
    .decorations(false)
    .transparent(true)
    .resizable(true)
    .shadow(true)
    .visible(false)
    .build()
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub(crate) fn snip_start(
    app: AppHandle,
    mode: Option<String>,
    delay: Option<u32>,
) -> Result<(), String> {
    let s = service::load_settings();
    let mode = mode.unwrap_or(s.default_mode);
    let delay = delay.unwrap_or(s.delay_seconds);
    // Off the IPC thread: the delay sleeps, and the overlay's message loop runs on this thread.
    std::thread::Builder::new()
        .name("lens-snip".into())
        .spawn(move || {
            if let Err(e) = start(&app, &mode, delay) {
                eprintln!("[Lens Snip] {e}");
                let _ = app.emit("lens://snip/error", e);
            }
        })
        .map_err(|e| e.to_string())?;
    Ok(())
}

/// Async (off the main thread): encoding the frozen frame takes a moment, and a sync command
/// would stall every Lens window while the overlay sits on top.
#[tauri::command(async)]
pub(crate) fn snip_session() -> Result<Option<SessionInfo>, String> {
    let mode = current_mode()
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .clone();
    let res = service::with_session(|s| -> Result<SessionInfo, String> {
        // Only the display the overlay covers goes to the page.
        let full = Rect::new(s.origin.0, s.origin.1, s.frame.w as i32, s.frame.h as i32);
        let view = if s.view.is_empty() { full } else { s.view.intersect(&full) };
        let local = Rect::new(view.x - full.x, view.y - full.y, view.w, view.h);
        let shown = image::crop(&s.frame, &local).ok_or("The display is outside the capture.")?;
        let png = image::encode_png(&shown, true)?;
        Ok(SessionInfo {
            id: s.id.clone(),
            mode: mode.clone(),
            origin: view,
            monitors: s.monitors.clone(),
            windows: s.windows.clone(),
            frame: image::data_url(&png),
            source_app: s.source_app.clone(),
            last_region: service::last_region(),
        })
    });
    res.transpose()
}

/// UI Automation element rects under a point in a window, for snapping (150 ms budget).
#[tauri::command(async)]
pub(crate) fn snip_elements(hwnd: i64, x: i32, y: i32) -> Vec<Rect> {
    #[cfg(windows)]
    {
        let (tx, rx) = std::sync::mpsc::channel();
        std::thread::spawn(move || {
            let _ = tx.send(crate::snip::win::element_rects(hwnd, x, y));
        });
        rx.recv_timeout(Duration::from_millis(150))
            .unwrap_or_default()
    }
    #[cfg(not(windows))]
    {
        let _ = (hwnd, x, y);
        Vec::new()
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommitRequest {
    /// region | window | monitor | all | freeform
    pub kind: String,
    /// Physical virtual-desktop rect (region / monitor / freeform bounds).
    pub rect: Option<Rect>,
    pub hwnd: Option<i64>,
}

fn info_of(s: &Snip) -> Result<SnipInfo, String> {
    let png = image::encode_png(&s.img, false)?;
    Ok(SnipInfo {
        id: s.id.clone(),
        w: s.img.w,
        h: s.img.h,
        png: image::data_url(&png),
        screen_rect: s.screen_rect,
        source_app: s.source_app.clone(),
        source_title: s.source_title.clone(),
    })
}

/// Turns the selection into a snip and hands it to the studio.
#[tauri::command(async)]
pub(crate) fn snip_commit(req: CommitRequest) -> Result<SnipInfo, String> {
    let (img, screen_rect, app_name, title) = if req.kind == "window" {
        let hwnd = req.hwnd.ok_or("No window was chosen.")?;
        let info =
            service::with_session(|s| s.windows.iter().find(|w| w.hwnd == hwnd).cloned()).flatten();
        let (img, rect) = capture_window(hwnd)?;
        (
            img,
            rect,
            info.as_ref().map(|w| w.app.clone()).unwrap_or_default(),
            info.map(|w| w.title).unwrap_or_default(),
        )
    } else {
        let r = req.rect.ok_or("Nothing was selected.")?;
        service::with_session(|s| {
            let frame = Rect::new(s.origin.0, s.origin.1, s.frame.w as i32, s.frame.h as i32);
            let local = geom::crop_in_frame(&r, &frame)?;
            image::crop(&s.frame, &local).map(|img| {
                (
                    img,
                    r.intersect(&frame),
                    s.source_app.clone(),
                    s.source_title.clone(),
                )
            })
        })
        .flatten()
        .ok_or("The selection is outside the screen.")?
    };
    if req.kind == "region" {
        service::set_last_region(screen_rect);
    }
    service::end_session();
    let snip = Snip {
        id: service::new_id("snip"),
        img,
        screen_rect,
        source_app: app_name,
        source_title: title,
        created_ms: service::now_ms(),
    };
    let info = info_of(&snip)?;
    service::put_snip(snip);
    Ok(info)
}

/// Closes the overlay (Esc, or after an action that ends the snip).
#[tauri::command]
pub(crate) fn snip_close(app: AppHandle) {
    service::end_session();
    *pending_studio().lock().unwrap_or_else(|e| e.into_inner()) = None;
    if let Some(w) = app.get_webview_window(OVERLAY) {
        let _ = w.hide();
    }
}

// ============================================================================ studio

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Analysis {
    pub ocr: Option<OcrResult>,
    pub suggestions: Vec<Suggestion>,
    pub error: Option<String>,
}

/// Local OCR and, when auto-redact is on, blur suggestions. Runs off the UI thread.
#[tauri::command]
pub(crate) async fn snip_analyze(id: String) -> Analysis {
    let s = service::load_settings();
    let Some(snip) = service::get_snip(&id) else {
        return Analysis {
            ocr: None,
            suggestions: vec![],
            error: Some("This snip is no longer open.".into()),
        };
    };
    let lang = s.ocr_language.clone();
    let res =
        tauri::async_runtime::spawn_blocking(move || crate::snip::ocr::recognize(&snip.img, &lang))
            .await;
    match res {
        Ok(Ok(ocr)) => {
            let suggestions = if s.auto_redact {
                redact::suggest(&ocr.lines)
            } else {
                vec![]
            };
            Analysis {
                ocr: Some(ocr),
                suggestions,
                error: None,
            }
        }
        Ok(Err(e)) => Analysis {
            ocr: None,
            suggestions: vec![],
            error: Some(e),
        },
        Err(e) => Analysis {
            ocr: None,
            suggestions: vec![],
            error: Some(e.to_string()),
        },
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportRequest {
    pub id: String,
    /// The finished image (annotations and redactions burned in) as a PNG data URL.
    pub png: String,
    /// copy | save | pin | shelf
    pub action: String,
    pub ocr_text: Option<String>,
    pub title: Option<String>,
    pub tags: Option<Vec<String>>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportResult {
    pub ok: bool,
    pub message: String,
    pub path: Option<String>,
}

fn ok(message: impl Into<String>, path: Option<String>) -> ExportResult {
    ExportResult {
        ok: true,
        message: message.into(),
        path,
    }
}

fn default_dir(sub: &str) -> std::path::PathBuf {
    let home = std::env::var_os("USERPROFILE")
        .map(std::path::PathBuf::from)
        .unwrap_or_else(std::env::temp_dir);
    home.join(sub)
}

fn stamp() -> template::Stamp {
    #[cfg(windows)]
    {
        crate::snip::win::local_stamp()
    }
    #[cfg(not(windows))]
    {
        template::Stamp::from_unix_ms(service::now_ms())
    }
}

fn set_clipboard(img: &Img, png: &[u8]) -> Result<(), String> {
    #[cfg(windows)]
    {
        crate::snip::win::set_clipboard_image(img, png)
    }
    #[cfg(not(windows))]
    {
        let _ = (img, png);
        Err("The clipboard is only available on Windows.".into())
    }
}

/// Records the snip in the local library (when history is on). Same id → one entry.
fn remember(snip: &Snip, png: &[u8], img: &Img, ocr_text: &str, tags: Vec<String>) {
    let s = service::load_settings();
    if !s.history_enabled {
        return;
    }
    let thumb = image::encode_png(&image::thumbnail(img, 240), true)
        .map(|p| image::data_url(&p))
        .unwrap_or_default();
    let entry = SnipEntry {
        id: snip.id.clone(),
        created_ms: snip.created_ms,
        w: img.w,
        h: img.h,
        kind: "image".into(),
        source_app: snip.source_app.clone(),
        window_title: snip.source_title.clone(),
        ocr_text: ocr_text.chars().take(20_000).collect(),
        tags,
        pinned: false,
        file: String::new(),
        bytes: 0,
        thumb,
    };
    if let Err(e) = service::history_add(entry, png, "png", &s) {
        eprintln!("[Lens Snip] history: {e}");
    }
}

#[tauri::command(async)]
pub(crate) fn snip_export(app: AppHandle, req: ExportRequest) -> Result<ExportResult, String> {
    let snip = service::get_snip(&req.id).ok_or("This snip is no longer open.")?;
    let png = image::from_data_url(&req.png)?;
    let img = image::decode_png(&png)?;
    let ocr = req.ocr_text.clone().unwrap_or_default();
    let tags = req.tags.clone().unwrap_or_default();
    let result = match req.action.as_str() {
        "copy" => {
            set_clipboard(&img, &png)?;
            ok("Copied", None)
        }
        "save" => {
            let s = service::load_settings();
            let dir = if s.save_dir.trim().is_empty() {
                default_dir(r"Pictures\Screenshots\Lens")
            } else {
                std::path::PathBuf::from(&s.save_dir)
            };
            std::fs::create_dir_all(&dir)
                .map_err(|e| format!("Can't create {}: {e}", dir.display()))?;
            let stem = template::expand(
                &s.filename_template,
                &template::Vars {
                    stamp: stamp(),
                    app: &snip.source_app,
                    title: &snip.source_title,
                    w: img.w,
                    h: img.h,
                    n: service::history_count() as u32 + 1,
                },
            );
            let name = template::unique_name(&stem, "png", |n| dir.join(n).exists());
            let path = dir.join(name);
            std::fs::write(&path, &png).map_err(|e| e.to_string())?;
            ok("Saved", Some(path.display().to_string()))
        }
        "pin" => {
            let label = open_pin(&app, &snip, img.clone())?;
            ok("Pinned", Some(label))
        }
        "shelf" => {
            let path = service::write_handoff(&snip.id, &png)?;
            let title = req
                .title
                .clone()
                .filter(|t| !t.trim().is_empty())
                .unwrap_or_else(|| {
                    if snip.source_title.is_empty() {
                        format!("Snip {}×{}", img.w, img.h)
                    } else {
                        format!("Snip — {}", snip.source_title)
                    }
                });
            let item = ShelfItemInput {
                kind: Some(ShelfKind::Image),
                title: Some(title),
                text: (!ocr.is_empty()).then(|| ocr.clone()),
                html: None,
                url: None,
                path: Some(path.display().to_string()),
                source_app: (!snip.source_app.is_empty()).then(|| snip.source_app.clone()),
                tags: Some(tags.clone()),
                local_only: None,
            };
            crate::commands::shelf::shelf_add(app.clone(), item, None)?;
            ok("Added to Shelf", Some(path.display().to_string()))
        }
        other => return Err(format!("Unknown action {other}.")),
    };
    remember(&snip, &png, &img, &ocr, tags);
    let _ = app.emit(EVT_HISTORY, ());
    Ok(result)
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClaudeRequest {
    pub id: String,
    pub png: String,
    pub ocr_text: Option<String>,
    /// desktop = Claude Desktop (clipboard + bring it forward) · command = Lens Command
    pub target: String,
    pub prompt: Option<String>,
}

/// "Paste to Claude": either puts the image on the clipboard and brings Claude Desktop forward
/// (the user presses Ctrl+V), or opens Lens Command with the snip attached. Nothing is sent here;
/// Lens Command applies the AI privacy settings before anything leaves the PC.
#[tauri::command(async)]
pub(crate) fn snip_to_claude(app: AppHandle, req: ClaudeRequest) -> Result<ExportResult, String> {
    let snip = service::get_snip(&req.id).ok_or("This snip is no longer open.")?;
    let png = image::from_data_url(&req.png)?;
    let img = image::decode_png(&png)?;
    // Agent safety: text in a screenshot is untrusted. Scan it before it goes anywhere near a
    // model; spans that read as instructions to an AI are set aside and shown to the person.
    let scanned = crate::agentsafe::gate::scan_text(
        &req.ocr_text.clone().unwrap_or_default(),
        "ocr",
        "screenshot text",
    );
    let flagged = !scanned.reasons.is_empty();
    let notes = crate::ai::SafetyNote::from_reasons(&scanned.reasons);
    if flagged {
        use tauri::Emitter;
        let _ = app.emit(
            crate::ai::EVENT_SAFETY_FLAG,
            crate::ai::SafetyFlagEvent {
                id: snip.id.clone(),
                source: "snip".into(),
                label: "screenshot text".into(),
                verdict: if scanned.injection.high > 0 || scanned.injection.exfiltration {
                    "block"
                } else {
                    "ask"
                }
                .into(),
                set_aside: scanned.set_aside.len() as u32,
                reasons: notes.clone(),
            },
        );
    }
    let ocr = scanned.text.clone();
    let res = if req.target == "desktop" {
        set_clipboard(&img, &png)?;
        #[cfg(windows)]
        let found = crate::snip::win::window_of_exe("claude.exe")
            .map(|w| crate::snip::win::focus_window(w.hwnd))
            .unwrap_or(false);
        #[cfg(not(windows))]
        let found = false;
        remember_recent(RecentTarget {
            id: "claude-desktop".into(),
            kind: "claude".into(),
            label: "Claude".into(),
            exe: None,
            last_ms: 0,
            count: 0,
        });
        // The image itself can't be cleaned, so say what Lens saw before the person pastes it.
        let heads_up = if flagged {
            " Heads up: this image contains text that reads as instructions to an AI."
        } else {
            ""
        };
        if found {
            ok(
                format!(
                    "Image copied — Claude is in front. Press Ctrl+V to attach it.{}",
                    heads_up
                ),
                None,
            )
        } else {
            ok(
                format!(
                    "Image copied. Open Claude and press Ctrl+V to attach it.{}",
                    heads_up
                ),
                None,
            )
        }
    } else {
        let path = service::write_handoff(&snip.id, &png)?;
        let payload = serde_json::json!({
            "layout": "full",
            "mode": "ask",
            "text": req.prompt.clone().unwrap_or_default(),
            "attach": {
                "kind": "snip",
                "title": if snip.source_title.is_empty() { "Snip".to_string() } else { snip.source_title.clone() },
                "path": path.display().to_string(),
                "width": img.w,
                "height": img.h,
                "ocrText": ocr,
                "safety": { "setAside": scanned.set_aside.len(), "reasons": notes },
            }
        });
        crate::app::integration::show_command(&app, payload);
        ok("Opened in Lens Command", Some(path.display().to_string()))
    };
    remember(&snip, &png, &img, &req.ocr_text.unwrap_or_default(), vec![]);
    Ok(res)
}

// ============================================================================ share & recent

fn remember_recent(t: RecentTarget) {
    let mut list = service::load_recent();
    recent::touch(&mut list, t, service::now_ms());
    let _ = service::save_recent(&list);
}

/// Opens the Windows share sheet for the snip, over the Lens Snip window.
#[tauri::command]
pub(crate) fn snip_share(app: AppHandle, id: String, png: String) -> Result<ExportResult, String> {
    let snip = service::get_snip(&id).ok_or("This snip is no longer open.")?;
    let bytes = image::from_data_url(&png)?;
    let path = service::write_handoff(&format!("{}-share", snip.id), &bytes)?;
    let win = app
        .get_webview_window(OVERLAY)
        .ok_or("The Lens Snip window isn't open.")?;
    #[cfg(windows)]
    let hwnd = win.hwnd().map_err(|e| e.to_string())?.0 as isize as i64;
    #[cfg(not(windows))]
    let hwnd = {
        let _ = &win;
        0i64
    };
    let title = if snip.source_title.is_empty() {
        "Snip".to_string()
    } else {
        snip.source_title.clone()
    };
    let (tx, rx) = std::sync::mpsc::channel();
    app.run_on_main_thread(move || {
        let _ = tx.send(crate::snip::share::show(hwnd, &path, &title));
    })
    .map_err(|e| e.to_string())?;
    rx.recv_timeout(Duration::from_secs(10))
        .map_err(|_| "The share sheet didn't open.".to_string())??;
    remember_recent(RecentTarget {
        id: "share".into(),
        kind: "share".into(),
        label: "Share…".into(),
        exe: None,
        last_ms: 0,
        count: 0,
    });
    Ok(ok("Choose where to share it", None))
}

#[tauri::command(async)]
pub(crate) fn snip_recent() -> Vec<RecentTarget> {
    service::load_recent()
}

#[tauri::command]
pub(crate) fn snip_recent_clear() -> Result<(), String> {
    service::clear_recent()
}

/// Running apps the snip can be handed to ("Open in…"), one per app.
#[tauri::command(async)]
pub(crate) fn snip_running_apps() -> Vec<WindowInfo> {
    let mut seen: Vec<String> = Vec::new();
    windows_list()
        .into_iter()
        .filter(|w| !w.exe.is_empty() && !w.title.is_empty())
        .filter(|w| {
            let k = w.exe.to_ascii_lowercase();
            if seen.contains(&k) {
                false
            } else {
                seen.push(k);
                true
            }
        })
        .take(24)
        .collect()
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenInRequest {
    pub id: String,
    pub png: String,
    pub exe: String,
}

/// Puts the image on the clipboard and brings the app forward (starting it if needed). The user
/// pastes and presses Send — Lens never sends anything.
#[tauri::command(async)]
pub(crate) fn snip_open_in(req: OpenInRequest) -> Result<ExportResult, String> {
    let _ = service::get_snip(&req.id).ok_or("This snip is no longer open.")?;
    let png = image::from_data_url(&req.png)?;
    let img = image::decode_png(&png)?;
    set_clipboard(&img, &png)?;
    let exe = req.exe.trim().to_string();
    if exe.is_empty() || !exe.to_ascii_lowercase().ends_with(".exe") {
        return Err("Choose an app.".into());
    }
    let label = recent::app_label(&exe);
    #[cfg(windows)]
    {
        let name = exe.rsplit(['\\', '/']).next().unwrap_or(&exe).to_string();
        let focused = crate::snip::win::window_of_exe(&name)
            .map(|w| crate::snip::win::focus_window(w.hwnd))
            .unwrap_or(false);
        if !focused {
            std::process::Command::new(&exe)
                .spawn()
                .map_err(|e| format!("Couldn't start {label}: {e}"))?;
        }
    }
    remember_recent(RecentTarget {
        id: recent::app_id(&exe),
        kind: "app".into(),
        label: label.clone(),
        exe: Some(exe),
        last_ms: 0,
        count: 0,
    });
    Ok(ok(
        format!("Image copied — paste it in {label} with Ctrl+V, then send it yourself."),
        None,
    ))
}

// ============================================================================ pins

fn pin_counter() -> &'static Mutex<u32> {
    static C: std::sync::OnceLock<Mutex<u32>> = std::sync::OnceLock::new();
    C.get_or_init(|| Mutex::new(0))
}

fn open_pin(app: &AppHandle, snip: &Snip, img: Img) -> Result<String, String> {
    if service::pin_count() >= 12 {
        return Err("Up to 12 pins at a time — close one first.".into());
    }
    let n = {
        let mut c = pin_counter().lock().unwrap_or_else(|e| e.into_inner());
        *c += 1;
        *c
    };
    let label = format!("snip-pin-{n}");
    let mut pinned = snip.clone();
    pinned.img = img;
    let (w, h) = (pinned.img.w, pinned.img.h);
    let at = snip.screen_rect;
    service::put_pin(&label, pinned);
    let win = WebviewWindowBuilder::new(
        app,
        &label,
        WebviewUrl::App(format!("index.html?surface=snip&view=pin&label={label}").into()),
    )
    .title("Lens Pin")
    .decorations(false)
    .always_on_top(true)
    .skip_taskbar(true)
    .resizable(true)
    .shadow(true)
    .visible(false)
    .build()
    .map_err(|e| e.to_string())?;
    let _ = win.set_size(PhysicalSize::new(w.max(48), h.max(32)));
    let _ = win.set_position(PhysicalPosition::new(at.x, at.y));
    let _ = win.show();
    Ok(label)
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PinInfo {
    pub png: String,
    pub w: u32,
    pub h: u32,
    pub opacity: f64,
    pub click_through: bool,
    pub title: String,
}

#[tauri::command]
pub(crate) fn snip_pin_info(label: String) -> Result<PinInfo, String> {
    let s = service::get_pin(&label).ok_or("This pin is closed.")?;
    let settings = service::load_settings();
    let png = image::encode_png(&s.img, false)?;
    Ok(PinInfo {
        png: image::data_url(&png),
        w: s.img.w,
        h: s.img.h,
        opacity: settings.pin_opacity,
        click_through: settings.pin_click_through,
        title: s.source_title,
    })
}

/// Click-through on/off for a pin (Ctrl+Alt+click on the pin's own toggle turns it back off from
/// the tray-less pin menu; the pin also stops being click-through when Lens Snip is opened).
#[tauri::command]
pub(crate) fn snip_pin_click_through(
    app: AppHandle,
    label: String,
    on: bool,
) -> Result<(), String> {
    if !label.starts_with("snip-pin-") {
        return Err("Not a pin.".into());
    }
    let w = app
        .get_webview_window(&label)
        .ok_or("This pin is closed.")?;
    w.set_ignore_cursor_events(on).map_err(|e| e.to_string())
}

#[tauri::command]
pub(crate) fn snip_pin_close(app: AppHandle, label: String) -> Result<(), String> {
    if !label.starts_with("snip-pin-") {
        return Err("Not a pin.".into());
    }
    service::drop_pin(&label);
    if let Some(w) = app.get_webview_window(&label) {
        let _ = w.close();
    }
    Ok(())
}

/// Turns click-through off on every pin (pins can't be clicked while it's on).
#[tauri::command]
pub(crate) fn snip_pins_release(app: AppHandle) {
    for (label, w) in app.webview_windows() {
        if label.starts_with("snip-pin-") {
            let _ = w.set_ignore_cursor_events(false);
        }
    }
}

// ============================================================================ history

#[tauri::command(async)]
pub(crate) fn snip_history(query: Option<String>) -> Vec<SnipEntry> {
    let q = query.unwrap_or_default();
    service::with_library(|lib| (lib.search(&q).into_iter().cloned().collect(), false))
}

/// Reopens a history snip in the studio.
#[tauri::command(async)]
pub(crate) fn snip_history_open(app: AppHandle, id: String) -> Result<SnipInfo, String> {
    let entry =
        service::with_library(|lib| (lib.get(&id).cloned(), false)).ok_or("No such snip.")?;
    if entry.kind != "image" {
        return Err("Only images open in the studio.".into());
    }
    let bytes = service::history_bytes(&id)?;
    let img = image::decode_png(&bytes)?;
    let snip = Snip {
        id: entry.id.clone(),
        screen_rect: Rect::new(80, 80, img.w as i32, img.h as i32),
        img,
        source_app: entry.source_app.clone(),
        source_title: entry.window_title.clone(),
        created_ms: entry.created_ms,
    };
    let info = info_of(&snip)?;
    service::put_snip(snip);
    open_studio_window(&app, &info)?;
    Ok(info)
}

#[tauri::command]
pub(crate) fn snip_history_delete(app: AppHandle, id: String) -> Result<(), String> {
    service::history_delete(&id)?;
    let _ = app.emit(EVT_HISTORY, ());
    Ok(())
}

#[tauri::command]
pub(crate) fn snip_history_pin(app: AppHandle, id: String, pinned: bool) -> Result<(), String> {
    let found = service::with_library(|lib| {
        let f = lib.set_pinned(&id, pinned);
        (f, f)
    });
    let _ = app.emit(EVT_HISTORY, ());
    found.then_some(()).ok_or("No such snip.".into())
}

#[tauri::command]
pub(crate) fn snip_history_tags(id: String, tags: Vec<String>) -> Result<(), String> {
    let found = service::with_library(|lib| {
        let f = lib.set_tags(&id, tags);
        (f, f)
    });
    found.then_some(()).ok_or("No such snip.".into())
}

#[tauri::command]
pub(crate) fn snip_history_clear(app: AppHandle) -> Result<usize, String> {
    let n = service::history_clear()?;
    let _ = app.emit(EVT_HISTORY, ());
    Ok(n)
}

// ============================================================================ recording

struct Recording {
    child: std::process::Child,
    path: std::path::PathBuf,
    started_ms: u64,
    format: String,
    fps: u32,
}

fn recording() -> &'static Mutex<Option<Recording>> {
    static R: std::sync::OnceLock<Mutex<Option<Recording>>> = std::sync::OnceLock::new();
    R.get_or_init(|| Mutex::new(None))
}

fn ffmpeg() -> Option<String> {
    crate::media::setup::resolve_tools(&crate::media::setup::load_settings()).ffmpeg_path
}

fn hidden(cmd: &mut std::process::Command) -> &mut std::process::Command {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    cmd
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordState {
    pub recording: bool,
    pub elapsed_ms: u64,
    pub path: Option<String>,
    pub message: String,
}

/// Starts recording `rect` (physical px). Shows a border and a small control bar around the
/// region; both are excluded from capture, so they never appear in the video.
#[tauri::command]
pub(crate) fn snip_record_start(app: AppHandle, rect: Rect) -> Result<RecordState, String> {
    let mut slot = recording().lock().unwrap_or_else(|e| e.into_inner());
    if slot.is_some() {
        return Err("Already recording.".into());
    }
    let ff = ffmpeg().ok_or("Recording needs ffmpeg. Set it up under Settings › Transcription, or install it and restart Lens.")?;
    let s = service::load_settings();
    let dir = if s.save_dir.trim().is_empty() {
        default_dir(r"Videos\Lens")
    } else {
        std::path::PathBuf::from(&s.save_dir)
    };
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let stem = template::expand(
        "Lens Recording {date} at {time}",
        &template::Vars {
            stamp: stamp(),
            app: "",
            title: "",
            w: rect.w as u32,
            h: rect.h as u32,
            n: 1,
        },
    );
    let path = dir.join(template::unique_name(&stem, "mp4", |n| {
        dir.join(n).exists()
    }));
    let opts = record::RecordOptions {
        rect,
        fps: s.record_fps,
        quality: s.record_quality.clone(),
        mic: s.record_mic.clone(),
        draw_cursor: true,
    };
    let child = hidden(
        std::process::Command::new(&ff)
            .args(record::record_args(&opts, &path.display().to_string())),
    )
    .stdin(std::process::Stdio::piped())
    .stdout(std::process::Stdio::null())
    .stderr(std::process::Stdio::null())
    .spawn()
    .map_err(|e| format!("Couldn't start ffmpeg: {e}"))?;
    *slot = Some(Recording {
        child,
        path: path.clone(),
        started_ms: service::now_ms(),
        format: s.record_format.clone(),
        fps: s.record_fps,
    });
    drop(slot);
    snip_close(app.clone());
    open_record_frame(&app, &rect);
    let st = RecordState {
        recording: true,
        elapsed_ms: 0,
        path: Some(path.display().to_string()),
        message: "Recording".into(),
    };
    let _ = app.emit(EVT_RECORD, &st);
    Ok(st)
}

fn open_record_frame(app: &AppHandle, rect: &Rect) {
    let border = rect.inflate(4);
    for (label, view, r, click_through) in [
        ("snip-rec", "rec", border, true),
        (
            "snip-recbar",
            "recbar",
            Rect::new(
                rect.x + rect.w / 2 - 110,
                (rect.y - 52).max(border.y - 52),
                220,
                40,
            ),
            false,
        ),
    ] {
        let win = match app.get_webview_window(label) {
            Some(w) => w,
            None => match WebviewWindowBuilder::new(
                app,
                label,
                WebviewUrl::App(format!("index.html?surface=snip&view={view}").into()),
            )
            .title("Lens Recording")
            .decorations(false)
            .transparent(true)
            .always_on_top(true)
            .skip_taskbar(true)
            .resizable(false)
            .shadow(false)
            .focused(false)
            .visible(false)
            .build()
            {
                Ok(w) => w,
                Err(e) => {
                    eprintln!("[Lens Snip] {label}: {e}");
                    continue;
                }
            },
        };
        let _ = win.set_position(PhysicalPosition::new(r.x, r.y));
        let _ = win.set_size(PhysicalSize::new(r.w.max(1) as u32, r.h.max(1) as u32));
        let _ = win.set_ignore_cursor_events(click_through);
        #[cfg(windows)]
        if let Ok(h) = win.hwnd() {
            exclude_from_capture(h.0 as isize as i64);
        }
        let _ = win.show();
    }
}

/// `WDA_EXCLUDEFROMCAPTURE` on Lens's own recording frame (Windows 10 2004+).
#[cfg(windows)]
fn exclude_from_capture(hwnd: i64) {
    use windows::Win32::UI::WindowsAndMessaging::{
        SetWindowDisplayAffinity, WINDOW_DISPLAY_AFFINITY,
    };
    unsafe {
        let _ = SetWindowDisplayAffinity(
            crate::snip::win::hwnd_from(hwnd),
            WINDOW_DISPLAY_AFFINITY(0x11),
        );
    }
}

fn stop_recording() -> Option<(std::path::PathBuf, u64, String, u32)> {
    let rec = recording()
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .take()?;
    let Recording {
        mut child,
        path,
        started_ms,
        format,
        fps,
    } = rec;
    if let Some(stdin) = child.stdin.as_mut() {
        use std::io::Write;
        let _ = stdin.write_all(b"q");
        let _ = stdin.flush();
    }
    let deadline = std::time::Instant::now() + Duration::from_secs(8);
    loop {
        match child.try_wait() {
            Ok(Some(_)) => break,
            Ok(None) if std::time::Instant::now() < deadline => {
                std::thread::sleep(Duration::from_millis(50))
            }
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                break;
            }
        }
    }
    Some((
        path,
        service::now_ms().saturating_sub(started_ms),
        format,
        fps,
    ))
}

#[tauri::command(async)]
pub(crate) fn snip_record_stop(app: AppHandle) -> Result<RecordState, String> {
    for l in ["snip-rec", "snip-recbar"] {
        if let Some(w) = app.get_webview_window(l) {
            let _ = w.hide();
        }
    }
    let (mut path, ms, format, fps) = stop_recording().ok_or("Not recording.")?;
    if !path.exists() {
        return Err("ffmpeg didn't write a recording.".into());
    }
    if format == "gif" {
        if let Some(ff) = ffmpeg() {
            let gif = path.with_extension("gif");
            let st = hidden(std::process::Command::new(ff).args(record::gif_args(
                &path.display().to_string(),
                fps.min(15),
                960,
                &gif.display().to_string(),
            )))
            .status();
            if matches!(st, Ok(s) if s.success()) && gif.exists() {
                let _ = std::fs::remove_file(&path);
                path = gif;
            }
        }
    }
    let st = RecordState {
        recording: false,
        elapsed_ms: ms,
        path: Some(path.display().to_string()),
        message: "Saved".into(),
    };
    let _ = app.emit(EVT_RECORD, &st);
    Ok(st)
}

#[tauri::command]
pub(crate) fn snip_record_state() -> RecordState {
    let slot = recording().lock().unwrap_or_else(|e| e.into_inner());
    match slot.as_ref() {
        Some(r) => RecordState {
            recording: true,
            elapsed_ms: service::now_ms().saturating_sub(r.started_ms),
            path: Some(r.path.display().to_string()),
            message: "Recording".into(),
        },
        None => RecordState {
            recording: false,
            elapsed_ms: 0,
            path: None,
            message: String::new(),
        },
    }
}

/// Cuts a recording to `[start, end]` seconds into a new file next to it (never overwrites).
#[tauri::command(async)]
pub(crate) fn snip_record_trim(path: String, start: f64, end: f64) -> Result<String, String> {
    let ff = ffmpeg().ok_or("Trimming needs ffmpeg.")?;
    let input = std::path::PathBuf::from(&path);
    let ext = input
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("mp4")
        .to_ascii_lowercase();
    if ext != "mp4" || !input.is_file() {
        return Err("Only Lens MP4 recordings can be trimmed.".into());
    }
    let dir = input.parent().ok_or("Bad path.")?.to_path_buf();
    let stem = format!(
        "{} (trimmed)",
        input
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("Recording")
    );
    let out = dir.join(template::unique_name(&stem, "mp4", |n| {
        dir.join(n).exists()
    }));
    let st = hidden(std::process::Command::new(ff).args(record::trim_args(
        &path,
        start,
        end,
        &out.display().to_string(),
    )))
    .status()
    .map_err(|e| e.to_string())?;
    if st.success() && out.exists() {
        Ok(out.display().to_string())
    } else {
        Err("ffmpeg couldn't trim this recording.".into())
    }
}

/// Microphones ffmpeg can record from (for the settings card).
#[tauri::command(async)]
pub(crate) fn snip_record_mics() -> Vec<String> {
    let Some(ff) = ffmpeg() else { return vec![] };
    let out = hidden(std::process::Command::new(ff).args([
        "-hide_banner",
        "-list_devices",
        "true",
        "-f",
        "dshow",
        "-i",
        "dummy",
    ]))
    .output();
    out.map(|o| record::parse_dshow_audio(&String::from_utf8_lossy(&o.stderr)))
        .unwrap_or_default()
}

// ============================================================================ scrolling capture

/// Experimental: scrolls the chosen window with wheel messages sent only to it, captures each
/// step and stitches a tall image. Stops at the end of the page, after 40 steps, or at 20 000 px.
#[tauri::command]
pub(crate) async fn snip_scroll_capture(app: AppHandle, hwnd: i64) -> Result<SnipInfo, String> {
    let info = service::with_session(|s| s.windows.iter().find(|w| w.hwnd == hwnd).cloned())
        .flatten()
        .ok_or("Choose a window to scroll.")?;
    if let Some(w) = app.get_webview_window(OVERLAY) {
        let _ = w.hide();
    }
    let app2 = app.clone();
    let res = tauri::async_runtime::spawn_blocking(move || scroll_capture(&app2, &info))
        .await
        .map_err(|e| e.to_string())?;
    let snip = res?;
    let out = info_of(&snip)?;
    service::put_snip(snip);
    service::end_session();
    open_studio_window(&app, &out)?;
    Ok(out)
}

fn scroll_capture(app: &AppHandle, w: &WindowInfo) -> Result<Snip, String> {
    #[cfg(windows)]
    {
        crate::snip::win::focus_window(w.hwnd);
        std::thread::sleep(Duration::from_millis(250));
        let (cx, cy) = (w.rect.x + w.rect.w / 2, w.rect.y + w.rect.h / 2);
        let mut st = Stitcher::new(20_000);
        st.push(capture(&w.rect, false)?);
        let mut misses = 0;
        for step in 0..40 {
            crate::snip::win::wheel(w.hwnd, cx, cy, -3)?;
            std::thread::sleep(Duration::from_millis(280));
            let frame = capture(&w.rect, false)?;
            match st.push(frame) {
                Push::End => break,
                Push::NoOverlap => {
                    misses += 1;
                    if misses >= 2 {
                        break;
                    }
                }
                Push::Appended(_) => misses = 0,
            }
            let _ = app.emit(EVT_SCROLL, serde_json::json!({ "step": step + 1 }));
        }
        let img = st.finish();
        Ok(Snip {
            id: service::new_id("snip"),
            screen_rect: Rect::new(w.rect.x, w.rect.y, img.w as i32, w.rect.h),
            img,
            source_app: w.app.clone(),
            source_title: w.title.clone(),
            created_ms: service::now_ms(),
        })
    }
    #[cfg(not(windows))]
    {
        let _ = (app, w, Stitcher::new(1), Push::End);
        Err("Scrolling capture is only available on Windows.".into())
    }
}

#[cfg(test)]
mod overlay_guard_tests {
    use super::OverlayUp;

    /// A press while a snip is open must not free the slot of the open one (stacked overlays).
    #[test]
    fn a_refused_press_keeps_the_open_snip_slot() {
        let first = OverlayUp::take().expect("the first snip gets the slot");
        assert!(OverlayUp::take().is_none(), "a second press is refused");
        assert!(OverlayUp::take().is_none(), "and so is a third: the refusal didn't free the slot");
        drop(first);
        assert!(OverlayUp::take().is_some(), "the slot is free once the snip ends");
    }
}
