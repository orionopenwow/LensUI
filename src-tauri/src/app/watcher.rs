//! The background watcher thread and the surface placement it maintains.

use crate::*;
use std::sync::atomic::AtomicBool;

/// The monitor Lens's main bars and flyouts live on: the main display, or a display the person
/// picked. "Every display" (`cursor`, the default, or empty) keeps them on the main display and
/// gives every other display a Dock of its own (app/extra_docks.rs); nothing travels between
/// screens.
pub(crate) fn lens_monitor(app: &AppHandle, preference: &str) -> tauri::Result<Option<tauri::window::Monitor>> {
    let pref = preference.trim();
    if pref.is_empty() || pref.eq_ignore_ascii_case("primary") || pref.eq_ignore_ascii_case("cursor") {
        return app.primary_monitor();
    }
    if let Some(target) = win_monitors::target_monitor(pref) {
        if let Ok(all) = app.available_monitors() {
            if let Some(found) = all.into_iter().find(|m| {
                let p = m.position();
                p.x == target.x && p.y == target.y
            }) {
                return Ok(Some(found));
            }
        }
    }
    app.primary_monitor()
}


/// Current `func.targetMonitor`, for call sites that have no config in hand.
/// Never call while holding the config lock.
pub(crate) fn lens_monitor_pref(app: &AppHandle) -> String {
    app.try_state::<AppState>()
        .map(|s| s.config.lock().unwrap_or_else(|e| e.into_inner()).func.target_monitor.clone())
        .unwrap_or_default()
}

/// Where the Dock window belongs, in physical px `(x, y, w, h)`: a see-through strip along the
/// Dock's edge, `win_previews::dock_depth_css()` deep (the measured pill plus flyout room).
pub(crate) fn dock_window_target(cfg: &LensConfig, pos: (i32, i32), size: (u32, u32), bottom_edge: i32, scale: f64) -> (i32, i32, u32, u32) {
    let depth_css = win_previews::dock_depth_css();
    let margin_bottom = (cfg.dock.grounded_margin_bottom as f64 * scale) as i32;
    // Bottom (default) keeps the original rectangle; other edges get a side/top strip.
    if win_previews::normalize_edge(&cfg.dock.position) == "bottom" {
        let dock_h = (depth_css * scale) as u32;
        return (pos.0, bottom_edge - dock_h as i32 - margin_bottom, size.0, dock_h);
    }
    let top_inset = if cfg.top_bar.enabled {
        ((cfg.top_bar.height as f64) * scale) as i32 + if cfg.top_bar.floating { (10.0 * scale) as i32 } else { 0 }
    } else {
        0
    };
    let (rx, ry, rw, rh) = win_previews::dock_window_rect_with_depth(
        &cfg.dock.position,
        (pos.0, pos.1, size.0 as i32, size.1 as i32),
        bottom_edge,
        top_inset,
        margin_bottom,
        scale,
        depth_css,
    );
    (rx, ry, rw.max(1) as u32, rh.max(1) as u32)
}

/// Gives the Dock window its current target rect in one step (`place_window`: position and size
/// in a single native call, so the pill never jumps for a frame). Called by the watcher when the measured pill asks for a
/// different depth and the Dock has been idle long enough (`win_previews::DockSizer`); never
/// during an animation.
pub(crate) fn resize_dock_window(app: &AppHandle, cfg: &LensConfig) {
    let Some(dock) = app.get_webview_window("dock") else {
        return;
    };
    let Ok(Some(monitor)) = lens_monitor(app, &cfg.func.target_monitor) else {
        return;
    };
    let (size, pos, work, scale) = (monitor.size(), monitor.position(), monitor.work_area(), monitor.scale_factor());
    let bottom_edge = if cfg.func.hide_native_taskbar {
        pos.y + size.height as i32
    } else {
        work.position.y + work.size.height as i32
    };
    let (x, y, w, h) = dock_window_target(cfg, (pos.x, pos.y), (size.width, size.height), bottom_edge, scale);
    crate::app::place::place_window(&dock, x, y, w, h);
    // The Docks on the other displays share the measured depth: they follow.
    crate::app::extra_docks::place_existing(app, cfg);
}

/// Whether the auto-hide watcher currently has the Top Bar shown (the shared one-owner flag).
pub(crate) fn topbar_shown_state(app: &AppHandle) -> bool {
    app.try_state::<AppState>()
        .map(|s| s.topbar_visible.load(std::sync::atomic::Ordering::Relaxed))
        .unwrap_or(true)
}

pub(crate) fn position_dock_and_bars(app: &AppHandle, cfg: &LensConfig) {
    if let Ok(Some(monitor)) = lens_monitor(app, &cfg.func.target_monitor) {
        let size = monitor.size();
        let pos = monitor.position();
        let work = monitor.work_area();
        let scale = monitor.scale_factor();

        // Grounded Bottom Dock:
        // - When Windows taskbar is hidden: flush to screen bottom (pos.y + size.height)
        // - When Windows taskbar is visible (default): flush to work area bottom so it never hides behind Windows taskbar
        let bottom_edge = if cfg.func.hide_native_taskbar {
            pos.y + size.height as i32
        } else {
            work.position.y + work.size.height as i32
        };

        // Full-width transparent Dock container, flush to bottom_edge. Its depth follows the
        // measured pill plus flyout room (`win_previews::dock_depth_css`, 760 px by default).
        if let Some(dock) = app.get_webview_window("dock") {
            let (x, y, dock_w, dock_h) = dock_window_target(cfg, (pos.x, pos.y), (size.width, size.height), bottom_edge, scale);
            // One native call, and none at all when the Dock is already there (G-02, G-03).
            crate::app::place::place_window(&dock, x, y, dock_w, dock_h);
            if let Err(e) = dock.set_always_on_top(true) {
                eprintln!("[Lens UI] dock: always-on-top refused ({}); the next placement tries again", e);
            }
            // Shown only once its page has loaded (B-21); the load guard shows it later otherwise.
            // A refused show is retried once and then by the watcher, which re-shows a hidden Dock.
            if crate::app::loadguard::may_show("dock") {
                crate::app::place::show_window(&dock);
            }
            eprintln!(
                "[Lens UI] Dock positioned at ({}, {}) size {}x{} (bottom_edge={}, scale={})",
                x, y, dock_w, dock_h, bottom_edge, scale
            );
        }

        // Minimal Top Bar
        if let Some(topbar) = app.get_webview_window("topbar") {
            let bar_h = ((cfg.top_bar.height as f64) * scale) as u32;
            let extra_h = if cfg.top_bar.floating { (10.0 * scale) as u32 } else { 0 };
            crate::app::place::place_window(&topbar, pos.x, pos.y, size.width, bar_h + extra_h);
            let _ = topbar.set_always_on_top(true);
            if cfg.top_bar.enabled && crate::app::loadguard::may_show("topbar") {
                // Repositioning (every settings save, theme change or reload) keeps the bar in the
                // state the auto-hide watcher has it in. Forcing "shown" here used to pop an
                // auto-hidden bar back up behind the watcher's back, where it stayed stuck until
                // the pointer touched the top edge.
                let shown = topbar_shown_state(app);
                crate::app::place::set_click_through(&topbar, !shown);
                let _ = topbar.unminimize();
                crate::app::place::show_window(&topbar);
                let _ = app.emit_to("topbar", "lens://topbar-visible", shown);
            } else {
                crate::app::place::hide_window(&topbar);
            }
            eprintln!(
                "[Lens UI] TopBar positioned at ({}, {}) size {}x{}",
                pos.x, pos.y, size.width, bar_h + extra_h
            );
        }
        // "Every display": the other displays' Docks take the same edge, size and style at once
        // (they used to keep their old strip until a display was plugged in or out).
        crate::app::extra_docks::place_existing(app, cfg);

        // "Top Bar on every monitor": the extra bars make room for the main one wherever it is.
        if cfg.func.per_monitor_bars {
            crate::app::integration::place_extra_topbars(app, cfg, (pos.x, pos.y));
        }

        // Widget Drawer positioned cleanly on the right below top bar
        if let Some(widgets) = app.get_webview_window("widgets") {
            let w_w = (360.0 * scale) as u32;
            let w_h = ((bottom_edge - pos.y) as f64 - (52.0 * scale)).max(420.0) as u32;
            let x = pos.x + size.width as i32 - w_w as i32 - (12.0 * scale) as i32;
            let y = pos.y + (42.0 * scale) as i32;
            crate::app::place::place_window(&widgets, x, y, w_w, w_h);
            apply_win11_obsidian_backdrop(&widgets, true);
        }

        if let Some(settings) = app.get_webview_window("settings") {
            apply_win11_obsidian_backdrop(&settings, true);
        }
        let dock_w = app
            .try_state::<AppState>()
            .map(|s| *s.dock_pill_width.lock().unwrap_or_else(|e| e.into_inner()))
            .unwrap_or(780.0);
        position_settings_docked(app, cfg, dock_w);
        if let Some(palette) = app.get_webview_window("palette") {
            apply_win11_obsidian_backdrop(&palette, true);
        }

        // Quick Settings panel unified flush directly under the Top Bar (0px gap!)
        if let Some(qs) = app.get_webview_window("quicksettings") {
            let bar_h = ((cfg.top_bar.height as f64) * scale) as i32
                + if cfg.top_bar.floating { (10.0 * scale) as i32 } else { 0 };
            // Same size as open_quicksettings uses, so opening never has to resize it (G-08).
            let qs_w = (404.0 * scale) as u32;
            let qs_h = (580.0 * scale) as u32;
            let x = pos.x + size.width as i32 - qs_w as i32;
            let y = pos.y + bar_h;
            crate::app::place::place_window(&qs, x, y, qs_w, qs_h);
            apply_win11_obsidian_backdrop(&qs, true);
        }

        // Bottom-right Notification Overlay (non-activating, anchored cleanly above bottom edge)
        if let Some(notif) = app.get_webview_window("notifications") {
            let n_w = (364.0 * scale) as u32;
            let n_h = (420.0 * scale) as u32;
            let x = pos.x + size.width as i32 - n_w as i32 - (14.0 * scale) as i32;
            let y = bottom_edge - n_h as i32 - (14.0 * scale) as i32;
            crate::app::place::place_window(&notif, x, y, n_w, n_h);
            let _ = notif.set_always_on_top(true);
        }

        // Left-Side Middle Desktop Condenser Folder (snapped 0px flush to the left screen edge, pinned to desktop wallpaper layer!)
        // Wherever the person dragged it (app/desktop_folder.rs); flush left-middle by default.
        if let Some(df) = app
            .get_webview_window("desktopfolder")
            .filter(|_| !crate::app::desktop_folder::dragging())
        {
            let open = df
                .outer_size()
                .map(|s| s.width as f64 > (crate::app::desktop_folder::TAB_W + 40.0) * scale)
                .unwrap_or(false);
            let _ = crate::app::desktop_folder::place(app, &df, open, crate::app::desktop_folder::is_wide());
            if crate::app::loadguard::may_show("desktopfolder") {
                let _ = df.show();
            }
            #[cfg(windows)]
            if let Ok(raw) = df.hwnd() {
                use windows::Win32::Foundation::HWND;
                use windows::Win32::UI::WindowsAndMessaging::{
                    SetWindowPos, HWND_BOTTOM, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE,
                };
                unsafe {
                    let _ = SetWindowPos(
                        HWND(raw.0 as *mut _),
                        HWND_BOTTOM,
                        0,
                        0,
                        0,
                        0,
                        SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
                    );
                }
            }
        }
    }
}

pub(crate) fn position_settings_docked_with_height(
    app: &AppHandle,
    cfg: &LensConfig,
    dock_pill_w: f64,
    desired_logical_h: Option<f64>,
) {
    let Some(win) = app.get_webview_window("settings") else {
        return;
    };
    // The display Settings was opened on (the one it was invoked from, app/invoker.rs), and the
    // Dock on that display: Settings joins that Dock's pill, not the main Dock's.
    if let Some(mon) = crate::app::invoker::surface_monitor(app, "settings", &cfg.func.target_monitor) {
        let host = crate::app::invoker::dock_on(app, &mon);
        let dock_pill_w = match &host {
            Some(d) if d.label != "dock" && d.pill_css.2 > 0 => d.pill_css.2 as f64,
            _ => dock_pill_w,
        };
        let pos = mon.position();
        let size = mon.size();
        let work = mon.work_area();
        let scale = mon.scale_factor();
        let bar_h = ((cfg.top_bar.height as f64) * scale) as i32
            + if cfg.top_bar.floating { (10.0 * scale) as i32 } else { 0 };
        let bottom_edge = if cfg.func.hide_native_taskbar {
            pos.y + size.height as i32
        } else {
            work.position.y + work.size.height as i32
        };
        // Exact bottom dock pill height (padding-top 8 + padding-bottom 10 + icon_size + 1px bottom border)
        let dock_pill_h = ((win_previews::clamp_icon_size(cfg.dock.icon_size) + 19.0) * scale).round() as i32;
        let margin_bottom = (cfg.dock.grounded_margin_bottom as f64 * scale).round() as i32;
        // (The Unified style's floating gap is added by flyout_geom::pill_top.)
        // Settings has its own size (app/flyout_geom.rs): a Dock style never makes it narrow or
        // full-screen wide, and the Taskbar style opens it like the Windows 11 Start menu.
        let geom_mon = crate::app::flyout_geom::Monitor {
            x: pos.x,
            w: size.width as i32,
            bottom: bottom_edge,
            top: pos.y + bar_h + (4.0 * scale) as i32,
            scale,
        };
        let geom_dock = crate::app::flyout_geom::DockInput {
            style: &cfg.dock.style,
            alignment: &cfg.dock.alignment,
            pill_w_logical: dock_pill_w,
            pill_h: dock_pill_h,
            margin_bottom,
        };
        let r = crate::app::flyout_geom::settings_rect_bottom(
            &geom_mon,
            &geom_dock,
            desired_logical_h.unwrap_or(SETTINGS_LOGICAL_H) + 28.0,
        );
        let (target_w, target_h) = (r.w, r.h);
        let (x, y) = (r.x, r.y);
        // Where the pill really starts: the Dock reports its rect (CSS px in its window), which
        // is right for every style; the icon-size estimate only fits Floating and left a gap or
        // an overlap (the seam) on the others. Joined styles sit flush on it, 1 physical px
        // tucked under the Dock so no rounding can open a hairline gap. The Taskbar style opens
        // like the Start menu and is never joined.
        // (With magnification the report includes the icons' grow headroom above the pill.)
        let joined = cfg.dock.style != "taskbar";
        let measured_top = (joined && (cfg.dock.magnification == "off" || cfg.dock.magnification.is_empty()))
            .then_some(host.as_ref())
            .flatten()
            .and_then(|d| {
                let (_, py, _, ph) = d.pill_css;
                settings_join_top(d.origin.1, d.inner_h, scale, py, ph)
            });
        let pill = host.as_ref().map(|d| d.pill_css).unwrap_or_else(win_previews::pill_rect_css);
        let y = match measured_top {
            Some(pill_top) => (pill_top - target_h as i32 + 1).max(geom_mon.top),
            None => y,
        };
        let (x, y) = crate::app::integration::side_dock_flyout(
            cfg, &mon, pill, bar_h, bottom_edge, target_w, target_h,
            win_monitors::FlyoutAlign::Center,
        )
        .unwrap_or((x, y));
        crate::app::place::place_window(&win, x, y, target_w, target_h);
        if win.is_visible().unwrap_or(false) && !win.is_minimized().unwrap_or(false) {
            let _ = app.emit("lens://settings-open", true);
        }
    }
}

/// Top of the Dock pill in physical screen px, from the rect the Dock reports (CSS px in its own
/// window). Rounded the same way the compositor snaps the pill's top edge (floor of the scaled
/// CSS position). None when the report is missing or the pill is outside its window (sliding
/// off screen), so the caller falls back to its estimate.
pub(crate) fn settings_join_top(win_y: i32, win_h_phys: u32, scale: f64, pill_y_css: i32, pill_h_css: i32) -> Option<i32> {
    if pill_h_css <= 0 || scale <= 0.0 || pill_y_css < 0 {
        return None;
    }
    let top = (pill_y_css as f64 * scale).floor() as i64;
    let bottom = ((pill_y_css + pill_h_css) as f64 * scale).ceil() as i64;
    if bottom > win_h_phys as i64 + 1 {
        return None;
    }
    Some(win_y + top as i32)
}

/// Settings keeps one height while it is open (docs/SMOOTHNESS.md, G-01): resizing the native
/// window to fit each page tore the page as it switched. Pages scroll inside this height.
pub(crate) const SETTINGS_LOGICAL_H: f64 = 720.0;

pub(crate) fn position_settings_docked(app: &AppHandle, cfg: &LensConfig, dock_pill_w: f64) {
    position_settings_docked_with_height(app, cfg, dock_pill_w, None);
}

/// (left, top, right, bottom) of one visible app window, in screen pixels.
pub(crate) type OverlapRect = (i32, i32, i32, i32);

/// Pure: does any rect intersect the zone? (Strict test: touching edges do not count.)
pub(crate) fn rects_overlap(rects: &[OverlapRect], zone: OverlapRect) -> bool {
    let (l, t, r, b) = zone;
    rects
        .iter()
        .any(|&(rl, rt, rr, rb)| rl < r && rr > l && rt < b && rb > t)
}

/// Lazily collects this watcher pass's window rects on first use, then tests the zone.
pub(crate) fn pass_overlaps(cache: &mut Option<Vec<OverlapRect>>, zone: OverlapRect) -> bool {
    let rects = cache.get_or_insert_with(collect_overlap_rects);
    rects_overlap(rects, zone)
}

/// Every visible, non-minimised, non-cloaked, titled, non-tool app window that is not Lens's own,
/// collected in one EnumWindows pass.
#[cfg(windows)]
pub(crate) fn collect_overlap_rects() -> Vec<OverlapRect> {
    use windows::Win32::Foundation::{BOOL, HWND, LPARAM, RECT};
    use windows::Win32::Graphics::Dwm::{
        DwmGetWindowAttribute, DWMWA_CLOAKED, DWMWA_EXTENDED_FRAME_BOUNDS,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetWindowLongW, GetWindowRect, GetWindowTextLengthW, GetWindowTextW,
        GetWindowThreadProcessId, IsIconic, IsWindowVisible, GWL_EXSTYLE, WS_EX_NOACTIVATE,
        WS_EX_TOOLWINDOW,
    };

    struct Ctx {
        self_pid: u32,
        out: Vec<OverlapRect>,
    }

    unsafe extern "system" fn cb(hwnd: HWND, lparam: LPARAM) -> BOOL {
        // A panic must not cross into Windows (docs/FAILSAFE.md §3).
        crate::failsafe::guard::ffi_guard("app.watcher.cb", BOOL(1), || cb_guarded(hwnd, lparam))
    }

    unsafe fn cb_guarded(hwnd: HWND, lparam: LPARAM) -> BOOL {
        let ctx = &mut *(lparam.0 as *mut Ctx);
        if !IsWindowVisible(hwnd).as_bool() || IsIconic(hwnd).as_bool() {
            return BOOL(1);
        }
        let mut pid: u32 = 0;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        if pid == ctx.self_pid {
            return BOOL(1);
        }
        let ex_style = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
        if (ex_style & WS_EX_TOOLWINDOW.0) != 0 || (ex_style & WS_EX_NOACTIVATE.0) != 0 {
            return BOOL(1);
        }
        let title_len = GetWindowTextLengthW(hwnd);
        if title_len == 0 {
            return BOOL(1);
        }
        let mut tbuf = vec![0u16; (title_len + 1) as usize];
        let copied = GetWindowTextW(hwnd, &mut tbuf);
        let title = String::from_utf16_lossy(&tbuf[..copied as usize]);
        if title == "Program Manager" || title == "Windows Input Experience" {
            return BOOL(1);
        }
        let mut cloaked: u32 = 0;
        let _ = DwmGetWindowAttribute(
            hwnd,
            DWMWA_CLOAKED,
            &mut cloaked as *mut u32 as *mut _,
            std::mem::size_of::<u32>() as u32,
        );
        if cloaked != 0 {
            return BOOL(1);
        }
        let mut r = RECT::default();
        if DwmGetWindowAttribute(
            hwnd,
            DWMWA_EXTENDED_FRAME_BOUNDS,
            &mut r as *mut RECT as *mut _,
            std::mem::size_of::<RECT>() as u32,
        )
        .is_err()
            && GetWindowRect(hwnd, &mut r).is_err()
        {
            return BOOL(1);
        }
        if (r.right - r.left) < 120 || (r.bottom - r.top) < 80 {
            return BOOL(1);
        }
        ctx.out.push((r.left, r.top, r.right, r.bottom));
        BOOL(1)
    }

    let mut ctx = Ctx {
        self_pid: std::process::id(),
        out: Vec::new(),
    };
    unsafe {
        let _ = EnumWindows(Some(cb), LPARAM(&mut ctx as *mut Ctx as isize));
    }
    ctx.out
}

#[cfg(not(windows))]
pub(crate) fn collect_overlap_rects() -> Vec<OverlapRect> {
    Vec::new()
}

/// Background thread: live Windows theme sync, Top Bar & Dock auto-hide on overlap, click-through,
/// and the desktop-folder tab. Runs for the life of the process.
pub(crate) fn spawn_watcher(
    watcher_handle: AppHandle,
    bg_config: Arc<Mutex<LensConfig>>,
    bg_dock_pill_width: Arc<Mutex<f64>>,
    bg_dock_menu_open: Arc<Mutex<bool>>,
    bg_topbar_visible: Arc<AtomicBool>,
    bg_topbar_search_open: Arc<AtomicBool>,
) {
    thread::spawn(move || {
        use std::time::Instant;
        let mut last_theme = read_windows_theme();
        let mut tick: u64 = 0;

        let mut topbar_edge_since: Option<Instant> = None;
        let mut topbar_leave_since: Option<Instant> = None;

        let mut dock_visible = true;
        let mut dock_edge_since: Option<Instant> = None;
        let mut dock_leave_since: Option<Instant> = None;
        // Dock window depth follows the measured pill; resized only when the Dock is idle (B-15).
        let watcher_started = Instant::now();
        let mut dock_sizer = win_previews::DockSizer::default();
        let mut dock_last_pill = win_previews::pill_rect_css();
        let mut dock_pill_changed_at = Instant::now();
        let mut dock_vis_changed_at = Instant::now();
        let mut last_settings_vis = false;
        // Auto-hide watchdog: a menu, hover card or search can report "open" and then never report
        // "closed" (the pointer left through click-through glass, an app launch took focus, the
        // webview reloaded). Each blocker only counts while it is plausibly in use.
        let mut menu_idle_since: Option<Instant> = None;
        // The window in front when the Dock's menu flag turned on: another app *taking* the front
        // closes Dock menus, an app that was already in front (always the case for hover cards,
        // which never take focus) does not.
        let mut menu_foreground: Option<isize> = None;
        // "Every display": the other displays' Docks (app/extra_docks.rs) and the displays they
        // were built for (re-synced when one is plugged in, removed, resized or rescaled).
        let mut extra_dock_states: std::collections::BTreeMap<String, crate::app::extra_docks::DockState> = std::collections::BTreeMap::new();
        let mut displays_key = String::new();
        let mut displays_checked_at: Option<Instant> = None;
        // "Top Bar on every monitor": each extra bar hides and reveals on its own monitor.
        let mut extra_bars: std::collections::HashMap<String, ExtraBarState> = std::collections::HashMap::new();
        let mut extra_bars_restated_at = Instant::now();
        let mut settings_unfocused_since: Option<Instant> = None;
        let mut search_idle_since: Option<Instant> = None;
        // Whether the Top Bar currently lets clicks through (None until first decided).
        let mut topbar_halo_sent: Option<(i32, i32, bool)> = None;
        // Re-apply the Top Bar's state on the next pass even if it did not change (after a stall).
        let mut topbar_force_apply = false;
        // The periodic restatement to the bar's page is timed, not counted in passes: passes slow
        // down when the main thread is busy (start-up window builds), and 30 slow passes were far
        // longer than the ~2 s it promises.
        let mut topbar_restated_at = Instant::now();
        // Why the Top Bar is in its current state (logged when it changes; read by the E2E).
        let mut topbar_reason_logged: &'static str = "";
        // When the Launcher was last seen appear (for closing an unfocused one on a click outside).
        let mut launcher_shown_since: Option<Instant> = None;
        // The foreground window when the Launcher appeared (then the Launcher once it has it):
        // the foreground moving anywhere else is the Launcher losing the focus (B-131).
        let mut launcher_fg_baseline: Option<isize> = None;
        let mut qs_idle_since: Option<Instant> = None;
        let mut palette_idle_since: Option<Instant> = None;
        let mut dock_pointer_seen: Option<Instant> = None;
        let mut last_settings_docked = false;
        let mut last_settings_host = String::new();
        let mut settings_away_since: Option<Instant> = None;
        let mut last_place_key: Option<(i32, i32, u32, u32, i32, i32, u32, u32, i32)> = None;
        // The press count this watcher last read (app/outside_click.rs).
        let mut presses_seen: u64 = 0;

        spawn_stall_supervisor(watcher_handle.clone());
        loop {
            thread::sleep(Duration::from_millis(65));
            tick = tick.wrapping_add(1);
            watcher_beat();
            if STALL_OPENED.swap(false, std::sync::atomic::Ordering::SeqCst) {
                // The supervisor made the Dock and Top Bar click-through while this thread was
                // stuck; the next pass re-applies the real one (click-through is applied every pass).
                // The bar's shown state lives in the shared flag (read each pass). It used to be
                // flipped here "so the next pass sees a change", but the next pass reads the
                // flipped value as its starting point: a shown bar became "hidden" to the watcher
                // while its page still drew it, and nothing told the page until the periodic
                // restatement (a start-up stall left the bar up in CI, topbar-hides-idle). Keep
                // the flag true to the page and re-apply it on the next pass instead.
                topbar_force_apply = true;
                topbar_halo_sent = None;
            }
            // Sampled once per pass: the "pressed since last check" bit is consumed by the read.
            let clicked = mouse_button_down();
            // Presses the mouse hook counted while a flyout is open: a quick click between two
            // passes, which the sampled bit above can miss, still closes the flyout.
            let presses = crate::app::outside_click::since(&mut presses_seen);
            let clicked = clicked || presses.any;

            // One bad pass (a panic anywhere below) is caught and recorded, and the next pass runs:
            // a panic here used to end the whole process, taking the Dock, the Top Bar and their
            // click-through handling with it (docs/FAILSAFE.md §3).
            let _ = crate::failsafe::guard::guard("app.watcher.tick", || {

                // Every ~2s check Windows DWM Accent / Personalize Registry
                if tick % 30 == 0 {
                    let current = read_windows_theme();
                    if current != last_theme {
                        last_theme = current.clone();
                        let _ = watcher_handle.emit("lens://windows-theme", &current);
                    }
                }

                let cfg = bg_config.lock().unwrap_or_else(|e| e.into_inner()).clone();

                // Continuously enforce native Windows taskbar hide when enabled
                // so opening Control Center or focusing apps never lets Windows sneak the taskbar back
                // Only re-hide when Windows actually brought its taskbar back: re-asserting an
                // already-hidden taskbar ~2x/s made Explorer relayout the desktop (flicker).
                if cfg.func.hide_native_taskbar
                    && tick % 8 == 0
                    && win_taskbar::native_taskbar_visible()
                {
                    set_native_taskbar_hidden(true);
                }
                let cursor = get_cursor_pos();
                // App-window rects for this pass, collected at most once (was up to 3 full
                // EnumWindows scans per pass for the Top Bar, Dock and desktop-tab zones).
                let mut pass_rects: Option<Vec<OverlapRect>> = None;

                if let Ok(Some(mon)) =
                    lens_monitor(&watcher_handle, &cfg.func.target_monitor)
                {
                    // Mirror real Windows toast popups ("New notification" CoreWindow) into Lens Notification Overlay
                    #[cfg(windows)]
                    {
                        use std::sync::atomic::{AtomicBool, Ordering};
                        static WIN_TOAST_SEEN: AtomicBool = AtomicBool::new(false);
                        use windows::core::PCWSTR;
                        use windows::Win32::UI::WindowsAndMessaging::{
                            FindWindowW, IsWindowVisible,
                        };
                        let cls: Vec<u16> = "Windows.UI.Core.CoreWindow\0".encode_utf16().collect();
                        let ttl: Vec<u16> = "New notification\0".encode_utf16().collect();
                        let found = unsafe {
                            FindWindowW(PCWSTR(cls.as_ptr()), PCWSTR(ttl.as_ptr()))
                                .ok()
                                .map(|h| !h.0.is_null() && IsWindowVisible(h).as_bool())
                                .unwrap_or(false)
                        };
                        if found && !WIN_TOAST_SEEN.swap(true, Ordering::SeqCst) {
                            push_notification_cmd(
                                watcher_handle.clone(),
                                "Windows Notification".into(),
                                "A new Windows alert arrived — click to open Action Center.".into(),
                                Some("Windows".into()),
                                Some("windows".into()),
                            );
                        } else if !found {
                            WIN_TOAST_SEEN.store(false, Ordering::SeqCst);
                        }
                    }
                    let mpos = mon.position();
                    let msize = mon.size();
                    let work = mon.work_area();
                    let scale = mon.scale_factor();
                    // The bars were only placed at start-up and when a setting changed: after a
                    // display was added or removed, a resolution or scaling change, or sleep, the
                    // Dock and Top Bar could sit on a monitor that no longer exists (and never
                    // show). Re-place them whenever the monitor they belong on changes in any way.
                    let place_key = (mpos.x, mpos.y, msize.width, msize.height, work.position.x, work.position.y, work.size.width, work.size.height, (scale * 100.0).round() as i32);
                    if last_place_key != Some(place_key) {
                        if last_place_key.is_some() {
                            position_dock_and_bars(&watcher_handle, &cfg);
                        }
                        last_place_key = Some(place_key);
                    }
                    let mon_left = mpos.x;
                    let mon_top = mpos.y;
                    let mon_right = mpos.x + msize.width as i32;
                    let bottom_edge = if cfg.func.hide_native_taskbar {
                        mpos.y + msize.height as i32
                    } else {
                        work.position.y + work.size.height as i32
                    };

                    // One palette-visibility query per pass (each query is a round trip to the UI thread).
                    let palette_vis_now = watcher_handle
                        .get_webview_window("palette")
                        .map(|w| {
                            w.is_visible().unwrap_or(false) && !w.is_minimized().unwrap_or(false)
                        })
                        .unwrap_or(false);

                    {
                        let phases = crate::app::surface_state::snapshot();
                        let up = |l: &str| phases.iter().any(|(k, v)| k == l && (v == "shown" || v == "showing"));
                        // Only the small flyouts: Settings is often open as a window for a long time
                        // (first-run setup runs in it), and docked Settings has its own rule below.
                        crate::app::outside_click::want(palette_vis_now || up("launcher") || up("quicksettings"));
                    }

                    // Launcher: it closes itself on blur, but it only gets a blur if its page had
                    // the focus. A Launcher Windows refused to bring forward (B-128), or one whose
                    // window is in front while its page never got the focus (a WebView2 quirk:
                    // no page focus, so no blur when the window loses it; B-131, seen once the E2E
                    // clicked truly outside it), stayed open after a click outside. A click
                    // outside the Launcher closes it, focused or not, as for Search. Only once it
                    // has been up for a moment, so the click that opened it can't close it.
                    let launcher_up = watcher_handle
                        .get_webview_window("launcher")
                        .map(|w| w.is_visible().unwrap_or(false) && !w.is_minimized().unwrap_or(false))
                        .unwrap_or(false);
                    if !launcher_up {
                        launcher_shown_since = None;
                        launcher_fg_baseline = None;
                    } else if launcher_shown_since.is_none() {
                        launcher_shown_since = Some(Instant::now());
                        launcher_fg_baseline = foreground_hwnd();
                    }
                    // Timed from the real show (B-131), not from the pass that first noticed it.
                    let launcher_settled = launcher_up
                        && launcher_click_may_close(
                            crate::commands::surfaces::shown_for_ms("launcher"),
                            launcher_shown_since.map(|t| t.elapsed().as_millis()),
                        );
                    // The foreground moving away from the Launcher is its blur, seen from Windows:
                    // the page's own blur never comes when the page never had the focus, and a
                    // click is only seen through GetAsyncKeyState's "pressed since the last
                    // check" bit, which another process may read first (Windows documents this).
                    #[cfg(windows)]
                    let launcher_hwnd = if launcher_up {
                        watcher_handle.get_webview_window("launcher").and_then(|w| w.hwnd().ok()).map(|h| h.0 as isize)
                    } else {
                        None
                    };
                    #[cfg(not(windows))]
                    let launcher_hwnd: Option<isize> = None;
                    let fg_now = if launcher_up { foreground_hwnd() } else { None };
                    if let (Some(lh), Some(fg)) = (launcher_hwnd, fg_now) {
                        if fg == lh {
                            launcher_fg_baseline = Some(lh);
                        }
                    }
                    let lost_focus = launcher_settled && launcher_lost_foreground(fg_now, launcher_hwnd, launcher_fg_baseline);
                    if (clicked || lost_focus) && launcher_settled {
                        if let Some(lau) = watcher_handle.get_webview_window("launcher") {
                            let inside = match (lau.outer_position(), lau.outer_size(), cursor) {
                                (Ok(p), Ok(sz), Some((cx, cy))) => {
                                    cx >= p.x && cx < p.x + sz.width as i32 && cy >= p.y && cy < p.y + sz.height as i32
                                }
                                _ => true,
                            };
                            if lost_focus || !inside {
                                crate::tester::log(
                                    "info",
                                    "surface",
                                    &format!(
                                        "Launcher closed: {} (its window in front: {})",
                                        if lost_focus { "the foreground moved to another window" } else { "a click outside it" },
                                        is_foreground(&lau)
                                    ),
                                );
                                launcher_fg_baseline = None;
                                crate::commands::surfaces::glide_hide_surface(&watcher_handle, "launcher");
                            }
                        }
                    } else if clicked && launcher_up {
                        crate::tester::log(
                            "info",
                            "surface",
                            &format!(
                                "Launcher kept: a click {} ms after it was shown (settles at {} ms)",
                                crate::commands::surfaces::shown_for_ms("launcher").map(|m| m.to_string()).unwrap_or_else(|| "?".into()),
                                LAUNCHER_SETTLE_MS
                            ),
                        );
                    }

                    // --- TOP BAR AUTO-HIDE ON OVERLAP ---
                    if let Some(topbar_win) = watcher_handle
                        .get_webview_window("topbar")
                        .filter(|_| crate::app::loadguard::may_show("topbar"))
                    {
                    // One owner of "shown": the shared flag. Other paths (opening Search, a settings
                    // save) may show the bar by setting it; the watcher adopts that here, so it can
                    // still hide the bar later instead of believing it is already hidden.
                    let mut topbar_visible = bg_topbar_visible.load(std::sync::atomic::Ordering::Relaxed);
                        if cfg.top_bar.enabled {
                            let bar_h = ((cfg.top_bar.height as f64) * scale) as i32
                                + if cfg.top_bar.floating { (10.0 * scale) as i32 } else { 0 };
                            let cursor_in_mon_x = cursor
                                .map(|(cx, _)| cx >= mon_left && cx <= mon_right)
                                .unwrap_or(false);
                            let cursor_at_top_edge = cursor_in_mon_x
                                && cursor.map(|(_, cy)| cy <= mon_top + 4).unwrap_or(false);
                            let cursor_inside_bar = cursor_in_mon_x
                                && cursor
                                    .map(|(_, cy)| cy >= mon_top && cy <= mon_top + bar_h + 10)
                                    .unwrap_or(false);

                            // Keep Top Bar pinned open ONLY while Quick Settings or Search Palette is actually visible
                            // (auto-heal stale topbar_search_open flag if palette closed!)
                            let palette_vis = palette_vis_now;
                            if !palette_vis
                                && bg_topbar_search_open
                                    .load(std::sync::atomic::Ordering::Relaxed)
                            {
                                bg_topbar_search_open
                                    .store(false, std::sync::atomic::Ordering::Relaxed);
                            }
                            let qs_vis = watcher_handle
                                .get_webview_window("quicksettings")
                                .map(|w| {
                                    w.is_visible().unwrap_or(false)
                                        && !w.is_minimized().unwrap_or(false)
                                })
                                .unwrap_or(false);
                            // Top Bar search: a palette left showing while neither it nor the bar has focus
                            // (focus moved to an app, a missed close event) used to pin the bar open forever.
                            // Close it after a short grace, or at once on a click outside both.
                            let mut palette_vis = palette_vis;
                            if palette_vis {
                                let in_rect = |w: &tauri::WebviewWindow| match (w.outer_position(), w.outer_size(), cursor) {
                                    (Ok(p), Ok(sz), Some((cx, cy))) => {
                                        cx >= p.x && cx < p.x + sz.width as i32 && cy >= p.y && cy < p.y + sz.height as i32
                                    }
                                    _ => false,
                                };
                                let pal = watcher_handle.get_webview_window("palette");
                            let pal_focused = pal.as_ref().map(is_foreground).unwrap_or(false);
                            let bar_focused = is_foreground(&topbar_win);
                                let pointer_in = pal.as_ref().map(in_rect).unwrap_or(false) || in_rect(&topbar_win);
                                let click_outside = clicked && search_click_outside(
                                    presses.at.or(cursor),
                                    pal.as_ref().and_then(crate::app::outside_click::rect_of),
                                    crate::app::outside_click::rect_of(&topbar_win),
                                    scale,
                                    &crate::app::topbar_hit::rects(),
                                );
                                let close = search_should_close(
                                    SearchGuardInput {
                                        palette_focused: pal_focused,
                                        bar_focused,
                                        pointer_inside: pointer_in,
                                        click_outside,
                                    },
                                    &mut search_idle_since,
                                    Instant::now(),
                                );
                            if tick % 8 == 0 || close {
                                eprintln!(
                                    "[Lens UI] [watcher] search open: palette fg={} bar fg={} pointer in={} clicked={} close={} phase={:?}",
                                    pal_focused, bar_focused, pointer_in, clicked, close,
                                    crate::app::surface_state::snapshot().into_iter().find(|(k, _)| k == "palette").map(|(_, v)| v)
                                );
                            }
                                if close {
                                    bg_topbar_search_open.store(false, std::sync::atomic::Ordering::Relaxed);
                                    crate::commands::surfaces::glide_hide_surface(&watcher_handle, "palette");
                                    let _ = watcher_handle.emit("lens://topbar-search-open", false);
                                    palette_vis = false;
                                }
                            } else {
                                search_idle_since = None;
                            }
                            // Quick Settings only holds the bar up while it is used: focused, or the
                            // pointer on it or on the bar (plus a short grace). A panel left open behind
                            // an app no longer pins the bar forever.
                            let qs_in_use = qs_vis && {
                                let qs = watcher_handle.get_webview_window("quicksettings");
                            let focused = qs.as_ref().map(is_foreground).unwrap_or(false);
                                let over = |w: &tauri::WebviewWindow| match (w.outer_position(), w.outer_size(), cursor) {
                                    (Ok(p), Ok(sz), Some((cx, cy))) => {
                                        cx >= p.x && cx < p.x + sz.width as i32 && cy >= p.y && cy < p.y + sz.height as i32
                                    }
                                    _ => false,
                                };
                                let pointer_on = qs.as_ref().map(over).unwrap_or(false) || cursor_inside_bar;
                                active_within(focused || pointer_on, &mut qs_idle_since, Instant::now(), popout_delays(&cfg.func.popout_close_delay).0)
                            };
                            let qs_click_out = qs_vis
                                && search_click_outside(
                                    if clicked { presses.at.or(cursor) } else { None },
                                    watcher_handle.get_webview_window("quicksettings").as_ref().and_then(crate::app::outside_click::rect_of),
                                    crate::app::outside_click::rect_of(&topbar_win),
                                    scale,
                                    &crate::app::topbar_hit::rects(),
                                )
                                && crate::app::outside_click::settled(crate::commands::surfaces::shown_for_ms("quicksettings"));
                            if qs_click_out {
                                crate::tester::log("info", "surface", "Quick Settings closed: a click outside it");
                                qs_idle_since = None;
                                crate::commands::surfaces::glide_hide_surface(&watcher_handle, "quicksettings");
                            } else if !qs_vis {
                                qs_idle_since = None;
                            } else if !qs_in_use && popout_may_auto_close(&watcher_handle, "quicksettings") {
                                // Pointer away (and no keyboard focus) for the pop-out delay: a
                                // Quick Settings panel left open closes by itself.
                                crate::commands::surfaces::glide_hide_surface(&watcher_handle, "quicksettings");
                            }
                            let flyout_open = palette_vis || qs_in_use;

                            let should_hide_when_idle = if flyout_open {
                                false
                            } else {
                                match cfg.top_bar.auto_hide.as_str() {
                                    "never" => false,
                                    "always" => true,
                                    _ => {
                                        // "overlap" (Smart Dodge)
                                        pass_overlaps(&mut pass_rects, (mon_left, mon_top, mon_right, mon_top + bar_h))
                                    }
                                }
                            };

                            let mut next_vis = topbar_visible;
                            let reason: &'static str;
                            if !should_hide_when_idle {
                                next_vis = true;
                                topbar_edge_since = None;
                                topbar_leave_since = None;
                                reason = if palette_vis {
                                    "held up: Search is open"
                                } else if qs_in_use {
                                    "held up: Quick Settings in use"
                                } else if cfg.top_bar.auto_hide == "never" {
                                    "auto-hide is off"
                                } else {
                                    "smart dodge: nothing covers it"
                                };
                            } else if topbar_visible {
                                if cursor_inside_bar {
                                    topbar_leave_since = None;
                                    reason = "pointer on the bar";
                                } else {
                                    let since = *topbar_leave_since.get_or_insert_with(Instant::now);
                                    if since.elapsed().as_millis() as u64 >= cfg.top_bar.hide_delay_ms {
                                        next_vis = false;
                                        topbar_leave_since = None;
                                        reason = "pointer away for the hide delay";
                                    } else {
                                        reason = "pointer away, waiting out the hide delay";
                                    }
                                }
                            } else if cursor_at_top_edge {
                                let since = *topbar_edge_since.get_or_insert_with(Instant::now);
                                if since.elapsed().as_millis() as u64 >= cfg.top_bar.reveal_delay_ms {
                                    next_vis = true;
                                    topbar_edge_since = None;
                                    reason = "pointer at the top edge for the reveal delay";
                                } else {
                                    reason = "pointer at the top edge, waiting out the reveal delay";
                                }
                            } else {
                                topbar_edge_since = None;
                                reason = "hidden, pointer away from the top edge";
                            }
                            // Logged only when the reason changes (a handful of lines per reveal),
                            // so the Tester log (and a failing E2E) says why the bar is where it is.
                            if reason != topbar_reason_logged {
                                topbar_reason_logged = reason;
                                crate::tester::log(
                                    "debug",
                                    "topbar",
                                    &format!(
                                        "Top Bar {}: {} (autoHide={}, pointer={:?})",
                                        if next_vis { "shown" } else { "hidden" },
                                        reason,
                                        cfg.top_bar.auto_hide,
                                        cursor
                                    ),
                                );
                            }

                            if next_vis != topbar_visible || topbar_force_apply {
                                if topbar_force_apply {
                                    crate::tester::log(
                                        "info",
                                        "topbar",
                                        &format!("Top Bar state re-applied after a watcher stall ({})", if next_vis { "shown" } else { "hidden" }),
                                    );
                                }
                                topbar_force_apply = false;
                                topbar_restated_at = Instant::now();
                                topbar_visible = next_vis;
                                bg_topbar_visible.store(
                                    topbar_visible,
                                    std::sync::atomic::Ordering::Relaxed,
                                );
                                if topbar_visible {
                                    crate::app::place::set_click_through(&topbar_win, false);
                                    let _ = topbar_win.unminimize();
                                    let _ = topbar_win.show();
                                    let _ = watcher_handle.emit_to("topbar", "lens://topbar-visible", true);
                                } else {
                                    // A hidden bar must never take clicks: retried once, and the
                                    // ~2 s restatement below applies it again if Windows refused.
                                    crate::app::place::set_click_through(&topbar_win, true);
                                    let _ = watcher_handle.emit_to("topbar", "lens://topbar-visible", false);
                                }
                            } else if topbar_visible
                                && (!topbar_win.is_visible().unwrap_or(true)
                                    || topbar_win.is_minimized().unwrap_or(false))
                            {
                                crate::app::place::set_click_through(&topbar_win, false);
                                let _ = topbar_win.unminimize();
                                let _ = topbar_win.show();
                                let _ = watcher_handle.emit_to("topbar", "lens://topbar-visible", true);
                        } else if topbar_restated_at.elapsed() >= Duration::from_millis(2000) {
                            // Every 2 s, restate the current state to the bar only, so a page
                            // that missed an event (it reloaded, an emit was dropped) cannot stay
                            // drawn while Lens has it hidden, or the reverse.
                            topbar_restated_at = Instant::now();
                            if !topbar_visible {
                                crate::app::place::set_click_through(&topbar_win, true);
                            }
                            let _ = watcher_handle.emit_to("topbar", "lens://topbar-visible", topbar_visible);
                        }

                        // Click-through: while the bar is shown, only its controls take clicks; a
                        // click anywhere else on it goes to the app behind (tab strips, title bars).
                        // The page shows a soft see-through halo around the cursor while it does.
                        if topbar_visible {
                            let local = match (topbar_win.outer_position(), cursor) {
                                (Ok(p), Some((cx, cy))) => Some((
                                    (cx - p.x) as f64 / scale,
                                    (cy - p.y) as f64 / scale,
                                )),
                                _ => None,
                            };
                            let over_bar = cursor_inside_bar;
                            let through = match local {
                                Some((lx, ly)) if over_bar => {
                                    crate::app::topbar_hit::is_through(&crate::app::topbar_hit::rects(), lx, ly)
                                }
                                // Away from the bar: let clicks through, so a click that lands the
                                // moment the pointer arrives still reaches the app behind.
                                _ => !crate::app::topbar_hit::rects().is_empty(),
                            };
                            // Applied every pass (it reads the real style and writes only on a
                            // change), so a refused change or a style rewritten behind the
                            // watcher's back is put right at once (B-18, B-146).
                            crate::app::place::set_click_through(&topbar_win, through);
                            // No halo when it is switched off or Windows' transparency effects
                            // are off (`last_theme` is re-read every ~2 s above).
                            let halo = crate::app::topbar_hit::halo_for(
                                local,
                                over_bar,
                                through,
                                cfg.top_bar.pointer_halo,
                                last_theme.transparency_enabled,
                            );
                            if topbar_halo_sent != Some(halo) {
                                topbar_halo_sent = Some(halo);
                                let _ = watcher_handle.emit_to(
                                    "topbar",
                                    "lens://topbar-halo",
                                    serde_json::json!({ "x": halo.0, "y": halo.1, "on": halo.2 }),
                                );
                            }
                        } else {
                            topbar_halo_sent = None;
                            }
                        } else if topbar_win.is_visible().unwrap_or(false) {
                            // Top Bar switched off: keep it off. A pass that read the config just
                            // before the save could show it again after the save hid it, and
                            // nothing hid it after that (the switch looked broken; caught by
                            // tests/e2e/settings-apply.mjs, topbar-enable).
                            crate::app::place::set_click_through(&topbar_win, true);
                            crate::app::place::hide_window(&topbar_win);
                        }
                    }

                    // --- EXTRA TOP BARS ("Top Bar on every monitor") ---
                    // Each follows the Top Bar's auto-hide on its own monitor: revealed by the
                    // pointer at that monitor's top edge, hidden again when it leaves, held back
                    // only by windows on that monitor. They used to take the main bar's state, so
                    // touching the top of one screen brought the bars out on every screen, and a
                    // hidden one still took clicks.
                    if cfg.func.per_monitor_bars {
                        let restate = extra_bars_restated_at.elapsed() >= Duration::from_millis(2000);
                        if restate {
                            extra_bars_restated_at = Instant::now();
                        }
                        let bar_h = ((cfg.top_bar.height as f64) * scale) as i32
                            + if cfg.top_bar.floating { (10.0 * scale) as i32 } else { 0 };
                        for (label, win) in watcher_handle.webview_windows() {
                            if !label.starts_with("topbar-") {
                                continue;
                            }
                            let (Ok(p), Ok(sz)) = (win.outer_position(), win.outer_size()) else { continue };
                            let (l, t, r) = (p.x, p.y, p.x + sz.width as i32);
                            let in_x = cursor.map(|(cx, _)| cx >= l && cx < r).unwrap_or(false);
                            let at_edge = in_x && cursor.map(|(_, cy)| cy <= t + 4 && cy >= t - 4).unwrap_or(false);
                            let inside = in_x && cursor.map(|(_, cy)| cy >= t && cy <= t + bar_h + 10).unwrap_or(false);
                            let covered = cfg.top_bar.auto_hide != "never"
                                && cfg.top_bar.auto_hide != "always"
                                && pass_overlaps(&mut pass_rects, (l, t, r, t + bar_h));
                            let st = extra_bars
                                .entry(label.clone())
                                .or_insert(ExtraBarState { visible: true, edge_since: None, leave_since: None });
                            let was = st.visible;
                            let vis = cfg.top_bar.enabled
                                && extra_bar_step(st, &cfg.top_bar.auto_hide, covered, inside, at_edge, cfg.top_bar.reveal_delay_ms, cfg.top_bar.hide_delay_ms, Instant::now());
                            st.visible = vis;
                            if vis != was || restate {
                                // Hidden bars never take clicks.
                                crate::app::place::set_click_through(&win, !vis);
                                let _ = watcher_handle.emit_to(label.as_str(), "lens://topbar-visible", vis);
                            }
                        }
                    }

                    // --- A DOCK ON EVERY DISPLAY ("Every display") ---
                    if displays_checked_at.map(|t| t.elapsed() >= Duration::from_millis(2000)).unwrap_or(true) {
                        displays_checked_at = Some(Instant::now());
                        let key = format!("{}|{}", crate::app::extra_docks::displays_key(&watcher_handle), cfg.func.target_monitor.trim());
                        if key != displays_key {
                            if !displays_key.is_empty() {
                                crate::app::extra_docks::sync(&watcher_handle, &cfg);
                            }
                            displays_key = key;
                        }
                    }
                    crate::app::extra_docks::tick(&watcher_handle, &cfg, cursor, clicked, &mut pass_rects, &mut extra_dock_states);

                    // --- GROUNDED BOTTOM DOCK AUTO-HIDE & DYNAMIC CLICK-THROUGH ---
                    if let Some(dock_win) = watcher_handle
                        .get_webview_window("dock")
                        .filter(|_| crate::app::loadguard::may_show("dock"))
                    {
                        let live_pill_w = *bg_dock_pill_width.lock().unwrap_or_else(|e| e.into_inner());
                        let pill_half_w = (((live_pill_w * scale) / 2.0) as i32 + 18)
                            .min(msize.width as i32 / 2);
                        let center_x = mon_left + (msize.width as i32 / 2);
                        let mon_bottom = mpos.y + msize.height as i32;
                        let margin_bottom = (cfg.dock.grounded_margin_bottom as f64 * scale) as i32;
                        // Fallback geometry until the Dock has reported its pill: the clamped icon size,
                        // never the raw config value (docs/TESTING.md F2).
                        let pill_h = ((win_previews::clamp_icon_size(cfg.dock.icon_size) + 34.0) * scale) as i32;
                        let pill_top = bottom_edge - margin_bottom - pill_h;

                        let cursor_in_mon_x = cursor
                            .map(|(cx, _)| cx >= mon_left && cx <= mon_right)
                            .unwrap_or(false);
                        // Every Dock, on every edge and in every style, is hit-tested against the rect it
                        // measured and reported. The estimate above is only used until the first report.
                        let edge_zones = if win_previews::pill_rect_css().2 > 0 && win_previews::pill_rect_css().3 > 0 {
                            dock_win.outer_position().ok().map(|p| {
                                win_previews::dock_zones(
                                    &cfg.dock.position,
                                    (p.x, p.y),
                                    win_previews::pill_rect_css(),
                                    scale,
                                    (mon_left, mon_top, mon_right, mon_bottom),
                                )
                            })
                        } else {
                            None
                        };
                        let cursor_over_pill = if let Some(z) = edge_zones {
                            cursor.map(|(cx, cy)| z.over.contains(cx, cy)).unwrap_or(false)
                        } else {
                            cursor
                                .map(|(cx, cy)| {
                                    cx >= center_x - pill_half_w
                                        && cx <= center_x + pill_half_w
                                        && cy >= pill_top
                                        && cy <= mon_bottom + 2
                                })
                                .unwrap_or(false)
                        };
                        // A revealed Dock stays while the pointer is anywhere along its edge, not
                        // only over the pill (DockZones::keep).
                        let cursor_in_keep = match edge_zones {
                            Some(z) => cursor.map(|(cx, cy)| z.keep.contains(cx, cy)).unwrap_or(false),
                            None => cursor_in_mon_x && cursor.map(|(_, cy)| cy >= pill_top - (18.0 * scale) as i32 && cy <= mon_bottom + 2).unwrap_or(false),
                        };
                        let cursor_at_bottom_edge = if let Some(z) = edge_zones {
                            cursor.map(|(cx, cy)| z.reveal.contains(cx, cy)).unwrap_or(false)
                        } else {
                            cursor_in_mon_x
                                && cursor
                                    .map(|(_, cy)| {
                                        cy >= (bottom_edge - (10.0 * scale) as i32)
                                            && cy <= mon_bottom + 2
                                    })
                                    .unwrap_or(false)
                        };

                        // Keep Dock's .is-fused-top state 100% locked to live Control Center visibility (zero seam ever!)
                        let settings_now_vis = watcher_handle
                            .get_webview_window("settings")
                            .map(|w| {
                                w.is_visible().unwrap_or(false)
                                    && !w.is_minimized().unwrap_or(false)
                            })
                            .unwrap_or(false);
                        if settings_now_vis != last_settings_vis || (settings_now_vis && tick % 15 == 0) {
                            last_settings_vis = settings_now_vis;
                            let _ = watcher_handle.emit("lens://settings-open", settings_now_vis);
                        }
                        // Settings can be dragged off the Dock. The Dock's fused top edge follows where
                        // Settings actually is, not just whether it is open (it showed as a bright bar
                        // on the Dock while Settings was dragged around).
                        // Settings belongs to the Dock on the display it was opened on (app/invoker.rs):
                        // that Dock is the one it joins, and the one it keeps from hiding.
                        let settings_host = if settings_now_vis {
                            crate::app::invoker::settings_host_for(&watcher_handle, &cfg.func.target_monitor)
                        } else {
                            "dock".to_string()
                        };
                        if settings_now_vis && settings_host != last_settings_host {
                            last_settings_host = settings_host.clone();
                            let _ = watcher_handle.emit("lens://settings-host", &settings_host);
                        }
                        let settings_on_main_dock = settings_host == "dock";
                        let settings_docked = settings_now_vis
                            && match watcher_handle.get_webview_window("settings").and_then(|w| {
                                let p = w.outer_position().ok()?;
                                let sz = w.outer_size().ok()?;
                                Some((p.x, p.y, p.x + sz.width as i32, p.y + sz.height as i32))
                            }) {
                                Some(srect) => match crate::app::invoker::pill_on_screen(&watcher_handle, &settings_host) {
                                    // The Taskbar style opens Settings like the Start menu, never fused.
                                    Some(pill) => {
                                        !crate::app::flyout_geom::opens_like_windows(&cfg.dock.style)
                                            && settings_is_docked(&cfg.dock.position, srect, pill, (12.0 * scale) as i32)
                                    }
                                    None => true,
                                },
                                None => true,
                            };
                        if settings_docked != last_settings_docked || (settings_now_vis && tick % 15 == 0) {
                            last_settings_docked = settings_docked;
                            let _ = watcher_handle.emit("lens://settings-docked", settings_docked);
                        }

                        // Never hide the dock while Search, Context Menu, Hover Card, Settings, or Palette is
                        // in use. "In use" is checked here rather than trusted: see DockGuard below.
                        let mut menu_open = *bg_dock_menu_open.lock().unwrap_or_else(|e| e.into_inner());
                        let fg_now = foreground_hwnd().unwrap_or(0);
                        let foreground_changed = foreground_changed_since_open(menu_open, &mut menu_foreground, fg_now);
                    let dock_focused = is_foreground(&dock_win);
                        // The Dock window is a tall see-through strip, so "over the Dock" means over the
                        // pill or over the open flyout (both reported by the Dock in CSS px).
                        let cursor_over_dock_window = match (dock_win.outer_position(), cursor) {
                            (Ok(p), Some((cx, cy))) => {
                                let (fx, fy, fw, fh) = win_previews::flyout_rect_css();
                                let pad = (6.0 * scale) as i32;
                                fw > 0 && {
                                    let l = p.x + (fx as f64 * scale) as i32 - pad;
                                    let t = p.y + (fy as f64 * scale) as i32 - pad;
                                    let r = l + (fw as f64 * scale) as i32 + 2 * pad;
                                    let b = t + (fh as f64 * scale) as i32 + 2 * pad;
                                    cx >= l && cx < r && cy >= t && cy < b
                                }
                            }
                            _ => false,
                        };
                        if cursor_over_pill || cursor_over_dock_window {
                            dock_pointer_seen = Some(Instant::now());
                        }
                        let dock_focused = dock_focused
                            && dock_pointer_seen
                                .map(|t| t.elapsed().as_millis() < DOCK_FOCUS_GRACE_MS)
                                .unwrap_or(false);
                        let palette_in_use = palette_vis_now && {
                            let focused = watcher_handle
                                .get_webview_window("palette")
                            .map(|w| is_foreground(&w))
                                .unwrap_or(false);
                            active_within(focused, &mut palette_idle_since, Instant::now(), FLYOUT_IDLE_MS)
                        };
                        if !palette_vis_now {
                            palette_idle_since = None;
                        }
                    // Without the Top Bar nothing above closes an abandoned Search: same rule here
                    // (another app has the foreground and the pointer is away, or a click outside).
                    if palette_vis_now && !(cfg.top_bar.enabled) {
                        if let Some(pal) = watcher_handle.get_webview_window("palette") {
                            let pointer_in = match (pal.outer_position(), pal.outer_size(), cursor) {
                                (Ok(p), Ok(sz), Some((cx, cy))) => {
                                    cx >= p.x && cx < p.x + sz.width as i32 && cy >= p.y && cy < p.y + sz.height as i32
                                }
                                _ => false,
                            };
                            let close = search_should_close(
                                SearchGuardInput {
                                    palette_focused: is_foreground(&pal),
                                    bar_focused: false,
                                    pointer_inside: pointer_in || cursor_over_pill,
                                    click_outside: !pointer_in && !cursor_over_pill && clicked,
                                },
                                &mut search_idle_since,
                                Instant::now(),
                            );
                            if close {
                                crate::commands::surfaces::glide_hide_surface(&watcher_handle, "palette");
                            }
                        }
                    }
                        let settings_hovered = settings_now_vis
                            && match (watcher_handle.get_webview_window("settings").as_ref().and_then(crate::app::outside_click::rect_of), cursor) {
                                (Some(r), Some(c)) => pointer_in_rect(r, c),
                                _ => false,
                            };
                        let guard = dock_guard(DockGuardInput {
                            menu_open,
                            dock_focused,
                            cursor_over_pill,
                            cursor_over_dock_window,
                            // Settings on another display's Dock doesn't keep this one out.
                            settings_visible: settings_now_vis && settings_on_main_dock,
                            settings_focused: watcher_handle
                                .get_webview_window("settings")
                            .map(|w| is_foreground(&w))
                                .unwrap_or(false),
                            settings_hovered: settings_hovered && settings_on_main_dock,
                            settings_docked: settings_docked && settings_on_main_dock,
                            palette_visible: palette_in_use,
                        click_outside: !cursor_over_dock_window && !cursor_over_pill && clicked,
                        foreground_other_app: foreground_is_other_app(),
                        foreground_changed,
                        }, &mut menu_idle_since, &mut settings_unfocused_since);
                    if menu_open && (tick % 8 == 0 || guard.clear_stale_menu) {
                        eprintln!(
                            "[Lens UI] [watcher] dock menu open: fg other app={} dock fg={} over pill={} over panel={} clicked={} clear={}",
                            foreground_is_other_app(), dock_focused, cursor_over_pill, cursor_over_dock_window, clicked, guard.clear_stale_menu
                        );
                    }
                        if guard.clear_stale_menu {
                            *bg_dock_menu_open.lock().unwrap_or_else(|e| e.into_inner()) = false;
                            menu_open = false;
                            let _ = watcher_handle.emit_to("dock", "lens://dock-dismiss-menus", ());
                        }
                        let dock_flyout_open = guard.blocks_hide;

                        // Settings sitting on the Dock is a pop-out: with the pointer away from it
                        // and the Dock, and no keyboard focus in it, it closes after a moment.
                        // Dragged off the Dock it is a window and stays.
                        if settings_docked {
                            let settings_win = watcher_handle.get_webview_window("settings");
                            let settings_focused = settings_win.as_ref().map(is_foreground).unwrap_or(false);
                            let pointer_on_settings = match (settings_win.as_ref(), cursor) {
                                (Some(w), Some((cx, cy))) => match (w.outer_position(), w.outer_size()) {
                                    (Ok(p), Ok(sz)) => cx >= p.x && cx < p.x + sz.width as i32 && cy >= p.y && cy < p.y + sz.height as i32,
                                    _ => false,
                                },
                                _ => false,
                            };
                            // Settings opened from another display's Dock: that Dock's pill counts as
                            // "on the Dock" too (app/invoker.rs).
                            let host_win = (!settings_on_main_dock).then(|| watcher_handle.get_webview_window(&settings_host)).flatten();
                            let over_host_pill = !settings_on_main_dock
                                && match (crate::app::invoker::pill_on_screen(&watcher_handle, &settings_host), cursor) {
                                    (Some((l, t, r, b)), Some((cx, cy))) => cx >= l && cx < r && cy >= t && cy < b,
                                    _ => false,
                                };
                            let cursor_over_pill = cursor_over_pill || over_host_pill;
                            let in_use = settings_focused || pointer_on_settings || cursor_over_pill || cursor_over_dock_window;
                            let at = presses.at.or(cursor);
                            let click_out = clicked
                                && !cursor_over_pill
                                && !cursor_over_dock_window
                                && crate::app::outside_click::closes(
                                    true,
                                    at,
                                    &[
                                        settings_win.as_ref().and_then(crate::app::outside_click::rect_of),
                                        crate::app::outside_click::rect_of(&dock_win),
                                        host_win.as_ref().and_then(crate::app::outside_click::rect_of),
                                    ]
                                        .into_iter()
                                        .flatten()
                                        .collect::<Vec<_>>(),
                                    crate::app::outside_click::settled(crate::commands::surfaces::shown_for_ms("settings")),
                                );
                            if click_out {
                                crate::tester::log("info", "surface", "Settings closed: a click outside it and the Dock");
                                settings_away_since = None;
                                crate::commands::surfaces::glide_hide_surface(&watcher_handle, "settings");
                            } else if !active_within(in_use, &mut settings_away_since, Instant::now(), popout_delays(&cfg.func.popout_close_delay).1)
                                && popout_may_auto_close(&watcher_handle, "settings")
                            {
                                settings_away_since = None;
                                crate::commands::surfaces::glide_hide_surface(&watcher_handle, "settings");
                            }
                        } else {
                            settings_away_since = None;
                        }

                        // An app that starts asking for attention brings an auto-hidden Dock out for
                        // a few seconds so its glow is seen, like Windows' auto-hidden taskbar.
                        let should_hide_dock = if dock_flyout_open || crate::attention::wants_dock_revealed() {
                            false
                        } else {
                            match cfg.dock.auto_hide.as_str() {
                                "always" => true,
                                "overlap" | "smart" => match edge_zones {
                                    Some(z) => pass_overlaps(
                                        &mut pass_rects,
                                        (z.overlap.left, z.overlap.top, z.overlap.right, z.overlap.bottom),
                                    ),
                                    None => pass_overlaps(
                                        &mut pass_rects,
                                        (
                                            center_x - pill_half_w,
                                            pill_top + (10.0 * scale) as i32,
                                            center_x + pill_half_w,
                                            bottom_edge - margin_bottom,
                                        ),
                                    ),
                                },
                                _ => false,
                            }
                        };

                        let mut next_dock_vis = dock_visible;
                        if !should_hide_dock {
                            next_dock_vis = true;
                            dock_edge_since = None;
                            dock_leave_since = None;
                        } else if dock_visible {
                            if cursor_over_pill || cursor_in_keep {
                                dock_leave_since = None;
                            } else {
                                let since = *dock_leave_since.get_or_insert_with(Instant::now);
                                // On another display (a Dock on every display), it closes by
                                // itself a little later instead of the moment you get there.
                                let here = cursor.map(|(cx, cy)| cx >= mon_left && cx < mon_right && cy >= mon_top && cy < mon_bottom).unwrap_or(true);
                                if since.elapsed().as_millis() >= crate::app::extra_docks::leave_ms(here) {
                                    next_dock_vis = false;
                                    dock_leave_since = None;
                                }
                            }
                        } else if cursor_at_bottom_edge {
                            let since = *dock_edge_since.get_or_insert_with(Instant::now);
                            if since.elapsed().as_millis() as u64 >= 80 {
                                next_dock_vis = true;
                                dock_edge_since = None;
                            }
                        } else {
                            dock_edge_since = None;
                        }

                        if next_dock_vis != dock_visible {
                            dock_vis_changed_at = Instant::now();
                            dock_visible = next_dock_vis;
                            if !dock_visible {
                                // A hidden Dock has no hover card: its live previews go with it.
                                #[cfg(windows)]
                                if let Ok(h) = dock_win.hwnd() {
                                    win_previews::hide_previews_of(h.0 as isize);
                                }
                            }
                            let _ = watcher_handle.emit_to("dock", "lens://dock-visible", dock_visible);
                        } else if tick % 30 == 0 && cfg.dock.auto_hide != "never" {
                            // Re-send the state every ~2 s so a Dock page that missed an event (reload,
                            // load-guard retry, sleep/resume) can't stay out of sync with the watcher.
                            let _ = watcher_handle.emit_to("dock", "lens://dock-visible", dock_visible);
                        }
                        if dock_visible
                            && (!dock_win.is_visible().unwrap_or(true)
                                || dock_win.is_minimized().unwrap_or(false))
                        {
                            let _ = dock_win.unminimize();
                            crate::app::place::show_window(&dock_win);
                            let _ = watcher_handle.emit_to("dock", "lens://dock-visible", true);
                        }

                        // Window depth = measured pill + flyout room, so a tall pill keeps its flyout room
                        // and nothing is clipped. The native window is only resized when the Dock has
                        // been idle: shown, not sliding, not hovered, no flyout or menu open, and the
                        // pill itself done changing size.
                        let pill_now = win_previews::pill_rect_css();
                        if pill_now != dock_last_pill {
                            dock_last_pill = pill_now;
                            dock_pill_changed_at = Instant::now();
                        }
                        let dock_busy = !dock_visible
                            || menu_open
                            || dock_flyout_open
                            || cursor_over_pill
                            || win_previews::flyout_rect_css().2 > 0
                            || dock_vis_changed_at.elapsed().as_millis() < 800
                            || dock_pill_changed_at.elapsed().as_millis() < 600;
                        // Self-heal about every 2 s while idle: a Dock window that was moved or
                        // resized behind Lens's back (a scaling change on the way to another
                        // monitor, Explorer restarting, a display waking up) goes back to its
                        // place. Nothing happens when it is already there (B-62).
                        // Also while auto-hidden: the reveal strip is measured from the window, so
                        // a misplaced hidden Dock could never be brought back.
                        let dock_settled = !menu_open
                            && !dock_flyout_open
                            && !cursor_over_pill
                            && win_previews::flyout_rect_css().2 == 0
                            && dock_vis_changed_at.elapsed().as_millis() >= 800;
                        if tick % 30 == 15 && dock_settled {
                            resize_dock_window(&watcher_handle, &cfg);
                        }
                        let depth_now = win_previews::dock_depth_css();
                        let depth_wanted = win_previews::dock_depth_for_pill(&cfg.dock.position, pill_now);
                        if let Some(depth) = dock_sizer.step(watcher_started.elapsed().as_millis() as u64, depth_now, depth_wanted, dock_busy) {
                            win_previews::set_dock_depth_css(depth);
                            // The pill keeps its place on screen; tell the hit-test where it now is
                            // inside the window until the page reports again (it does, on resize).
                            let (px, py, pw, ph) = win_previews::pill_after_depth_change(&cfg.dock.position, pill_now, depth_now, depth);
                            win_previews::set_pill_rect(px as f64, py as f64, pw as f64, ph as f64);
                            dock_last_pill = win_previews::pill_rect_css();
                            resize_dock_window(&watcher_handle, &cfg);
                        }

                        // Click-through everywhere except over the visible dock pill (or when context menu/search/hover card is open)
                        let want_ignore = !menu_open && (!dock_visible || !cursor_over_pill);
                        // Applied every pass: `set_click_through` reads the window's real style
                        // and only writes when it differs, so a style something else rewrote (a
                        // show after a hide) is put right on the next pass instead of being
                        // trusted from memory (B-18, B-146).
                        crate::app::place::set_click_through(&dock_win, want_ignore);
                    }

                    // --- LEFT-EDGE DESKTOP CONDENSER TAB: ONLY VISIBLE WHEN DESKTOP WALLPAPER IS EXPOSED AT THAT AREA ---
                    if let Some(df_win) = watcher_handle
                        .get_webview_window("desktopfolder")
                        .filter(|_| crate::app::loadguard::may_show("desktopfolder"))
                    {
                        crate::app::desktop_folder::drag_watchdog(&watcher_handle);
                        // The tab's real rectangle: it can be anywhere the person dragged it.
                        let (tab_x, tab_top) = df_win.outer_position().map(|p| (p.x, p.y)).unwrap_or((mon_left, mon_top));
                        let (tab_w, tab_h) = df_win
                            .outer_size()
                            .map(|s| (s.width as i32, s.height as i32))
                            .unwrap_or(((88.0 * scale) as i32, (72.0 * scale) as i32));
                        let tab_bottom = tab_top + tab_h;
                        // If expanded (356px drawer), keep visible until user closes it; when collapsed, hide whenever any app window overlaps this desktop area!
                        let is_drawer_open = tab_w > (140.0 * scale) as i32;
                        // Never hidden or restacked mid-drag (it would jump or vanish under the pointer).
                        let dragging = crate::app::desktop_folder::dragging();
                        let overlapped_by_app = !is_drawer_open
                            && !dragging
                            && pass_overlaps(&mut pass_rects, (tab_x, tab_top, tab_x + tab_w, tab_bottom));
                        let want_df_vis = !overlapped_by_app;
                        let is_df_vis = df_win.is_visible().unwrap_or(false);
                        // Alt over the tab lets clicks through to a desktop icon underneath it.
                        crate::app::desktop_folder::peek_tick(&watcher_handle, &df_win, cursor, is_df_vis && want_df_vis);
                        // New desktops made from Lens start plain (no icons) until asked.
                        if tick % 8 == 0 {
                            if let Some(hidden) = crate::app::desktop_folder::plain_tick() {
                                let _ = watcher_handle.emit("lens://desktop-icons-hidden", hidden);
                            }
                        }
                        if want_df_vis != is_df_vis {
                            if want_df_vis {
                                #[cfg(windows)]
                                if let Ok(raw) = df_win.hwnd() {
                                    use windows::Win32::Foundation::HWND;
                                    use windows::Win32::UI::WindowsAndMessaging::{
                                        SetWindowPos, ShowWindow, HWND_BOTTOM, SWP_NOACTIVATE,
                                        SWP_NOMOVE, SWP_NOSIZE, SW_SHOWNOACTIVATE,
                                    };
                                    unsafe {
                                        let hwnd = HWND(raw.0 as *mut _);
                                        let _ = ShowWindow(hwnd, SW_SHOWNOACTIVATE);
                                        let _ = SetWindowPos(
                                            hwnd,
                                            HWND_BOTTOM,
                                            0,
                                            0,
                                            0,
                                            0,
                                            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
                                        );
                                    }
                                }
                                #[cfg(not(windows))]
                                {
                                    let _ = df_win.show();
                                }
                            } else {
                                let _ = df_win.hide();
                            }
                        }
                    }
                }
            });
        }
    });

}

// ---------------------------------------------------------------------------------------------
// Stall supervisor: the watcher decides, every pass, whether the Dock and Top Bar take clicks.
// If it stops passing (a deadlock, a stuck system call) their last state would stand forever,
// and a Dock or Top Bar that takes clicks covers other apps' buttons (the person could not close
// windows). A second thread watches the pass counter and, after WATCHER_STALL_MS without a
// pass, makes both click-through until the watcher runs again. Fail open, never closed.
// ---------------------------------------------------------------------------------------------

/// No watcher pass for this long counts as stuck.
pub(crate) const WATCHER_STALL_MS: u64 = 2_000;

static WATCHER_BEAT_MS: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
static STALL_OPENED: AtomicBool = AtomicBool::new(false);

fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn watcher_beat() {
    WATCHER_BEAT_MS.store(now_ms(), std::sync::atomic::Ordering::SeqCst);
}

/// Pure rule: should the supervisor open things up now? `last_beat` 0 means the watcher has not
/// started yet (start-up is not a stall). `already_open` avoids repeating it every check.
pub(crate) fn stall_should_open(now: u64, last_beat: u64, already_open: bool) -> bool {
    last_beat != 0 && !already_open && now.saturating_sub(last_beat) >= WATCHER_STALL_MS
}

fn spawn_stall_supervisor(app: AppHandle) {
    thread::spawn(move || {
        let mut opened_for: u64 = 0;
        loop {
            thread::sleep(Duration::from_millis(500));
            let beat = WATCHER_BEAT_MS.load(std::sync::atomic::Ordering::SeqCst);
            if stall_should_open(now_ms(), beat, opened_for == beat) {
                opened_for = beat;
                for label in ["dock", "topbar"] {
                    if let Some(w) = app.get_webview_window(label) {
                        crate::app::place::set_click_through(&w, true);
                    }
                }
                STALL_OPENED.store(true, std::sync::atomic::Ordering::SeqCst);
                crate::tester::log(
                    "warn",
                    "watcher",
                    "The Dock and Top Bar watcher stopped for 2 s; both were made click-through so they can't block other apps.",
                );
            }
        }
    });
}

#[cfg(test)]
mod stall_tests {
    use super::*;

    #[test]
    fn start_up_is_not_a_stall() {
        assert!(!stall_should_open(10_000, 0, false));
    }

    #[test]
    fn opens_once_after_two_seconds_without_a_pass() {
        assert!(!stall_should_open(10_000, 9_000, false));
        assert!(stall_should_open(11_000, 9_000, false));
        assert!(!stall_should_open(12_000, 9_000, true));
    }
}

/// Auto-closing a pop-out is never done while the pointer button is held (a drag that left the
/// panel) or when the person turned it off.
fn popout_may_auto_close(app: &AppHandle, _label: &str) -> bool {
    let on = app
        .try_state::<AppState>()
        .map(|s| s.config.lock().unwrap_or_else(|e| e.into_inner()).func.auto_close_popouts)
        .unwrap_or(true);
    // The button state this watcher pass sampled. Calling GetAsyncKeyState again here cleared
    // every button's "pressed since the last check" bit in the middle of a pass, so a click that
    // landed between the pass's own sample and this call was lost to the next pass's
    // click-outside rules (Search, Launcher) (B-131).
    on && !mouse_button_held_this_pass()
}

/// How long after it is shown the Launcher must have been up before a click outside it closes it,
/// so the click that opened it can't close it again.
pub(crate) const LAUNCHER_SETTLE_MS: u128 = 400;

/// Whether a click outside an unfocused Launcher may close it. `shown_ms`: time since Lens showed
/// it (`glide_show_surface`); `seen_ms`: time since the watcher first saw it up (the fallback for
/// a Launcher shown some other way). The show time wins: a slow watcher pass noticed the window
/// late and ignored a real click outside it (B-131).
pub(crate) fn launcher_click_may_close(shown_ms: Option<u128>, seen_ms: Option<u128>) -> bool {
    match (shown_ms, seen_ms) {
        (Some(shown), _) => shown >= LAUNCHER_SETTLE_MS,
        (None, Some(seen)) => seen >= LAUNCHER_SETTLE_MS,
        (None, None) => false,
    }
}

/// True when the foreground window is neither the Launcher nor the window that was in front when
/// it appeared (`baseline`; the Launcher itself once it got the focus): the Launcher lost the
/// focus, or someone clicked elsewhere while it never had it. Unknown windows never close it.
pub(crate) fn launcher_lost_foreground(fg: Option<isize>, launcher: Option<isize>, baseline: Option<isize>) -> bool {
    match (fg, launcher, baseline) {
        (Some(fg), Some(l), Some(b)) => fg != 0 && fg != l && fg != b,
        _ => false,
    }
}

/// Windows' foreground window, as a raw handle (None when there is none).
#[cfg(windows)]
pub(crate) fn foreground_hwnd() -> Option<isize> {
    use windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow;
    let h = unsafe { GetForegroundWindow() }.0 as isize;
    (h != 0).then_some(h)
}

#[cfg(not(windows))]
pub(crate) fn foreground_hwnd() -> Option<isize> {
    None
}

static BUTTON_HELD_THIS_PASS: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// Whether a mouse button was held at this watcher pass's sample (`mouse_button_down`). Never
/// reads the hardware again, so it can't consume a click before the next pass sees it.
pub(crate) fn mouse_button_held_this_pass() -> bool {
    BUTTON_HELD_THIS_PASS.load(std::sync::atomic::Ordering::Relaxed)
}

/// How long a Dock "menu open" report may stand with the pointer away and the Dock unfocused.
pub(crate) const STALE_MENU_MS: u128 = 1200;
/// How long a visible but unfocused Control Center may keep the Dock up.
pub(crate) const SETTINGS_UNFOCUSED_MS: u128 = 1500;
/// How long a focused Dock counts as "in use" after the pointer last touched it. Keyboard focus
/// alone used to pin the Dock (and a stale menu) forever: clicking a Dock icon leaves the Dock
/// focused whenever the app it opened doesn't take the foreground.
pub(crate) const DOCK_FOCUS_GRACE_MS: u128 = 4000;
/// How long Search or Quick Settings may stay up while nobody uses it (unfocused, pointer away)
/// and still keep the Top Bar or the Dock from hiding.
pub(crate) const FLYOUT_IDLE_MS: u128 = 1500;
/// How long Settings on the Dock may sit with the pointer away and no keyboard focus.
pub(crate) const POPOUT_AWAY_MS: u128 = 1800;

/// How long pop-outs wait before closing by themselves, for `func.popoutCloseDelay`:
/// (Quick Settings, Settings on the Dock) in ms. "normal" (and anything unknown) is the original
/// FLYOUT_IDLE_MS / POPOUT_AWAY_MS pair.
pub(crate) fn popout_delays(preset: &str) -> (u128, u128) {
    match preset {
        "short" => (800, 1000),
        "long" => (3000, 3600),
        _ => (FLYOUT_IDLE_MS, POPOUT_AWAY_MS),
    }
}

/// Pure: `active` now, or within `grace_ms` of the last time it was. Tracks the moment it stopped.
pub(crate) fn active_within(active: bool, idle_since: &mut Option<std::time::Instant>, now: std::time::Instant, grace_ms: u128) -> bool {
    if active {
        *idle_since = None;
        return true;
    }
    let since = *idle_since.get_or_insert(now);
    now.duration_since(since).as_millis() < grace_ms
}

/// Pure: is Settings sitting fused on the Dock (its bottom edge on the pill's top edge and the
/// two overlapping across)? Once it is dragged away, the Dock must drop its fused top edge.
pub(crate) fn settings_is_docked(edge: &str, settings: (i32, i32, i32, i32), pill: (i32, i32, i32, i32), tolerance: i32) -> bool {
    let (sl, st, sr, sb) = settings;
    let (pl, pt, pr, pb) = pill;
    if sr <= sl || sb <= st || pr <= pl || pb <= pt {
        return false;
    }
    let across = |a0: i32, a1: i32, b0: i32, b1: i32| a0 < b1 && b0 < a1;
    match edge {
        "top" => across(sl, sr, pl, pr) && (st - pb).abs() <= tolerance,
        "left" => across(st, sb, pt, pb) && (sl - pr).abs() <= tolerance,
        "right" => across(st, sb, pt, pb) && (pl - sr).abs() <= tolerance,
        _ => across(sl, sr, pl, pr) && (pt - sb).abs() <= tolerance,
    }
}

/// Is the point inside a (left, top, width, height) rect? Half-open, like Windows' RECT.
pub(crate) fn pointer_in_rect(r: (i32, i32, i32, i32), (x, y): (i32, i32)) -> bool {
    let (l, t, w, h) = r;
    w > 0 && h > 0 && x >= l && x < l + w && y >= t && y < t + h
}

#[derive(Clone, Copy, Debug, Default)]
pub(crate) struct DockGuardInput {
    pub menu_open: bool,
    pub dock_focused: bool,
    pub cursor_over_pill: bool,
    pub cursor_over_dock_window: bool,
    pub settings_visible: bool,
    pub settings_focused: bool,
    /// The pointer is over the Settings window. Settings opened from the Dock often never takes
    /// the foreground (the app you were in keeps it), so focus alone let the Dock hide under a
    /// Settings window you were reading or hovering, and the Dock took Settings with it.
    pub settings_hovered: bool,
    /// Settings sits on this Dock as a pop-out. Its own away timer (popout_close_delay) decides
    /// when it closes; the Dock must not hide first and take it along on a shorter timer.
    pub settings_docked: bool,
    pub palette_visible: bool,
    /// A mouse button is down somewhere outside the Dock window (a click elsewhere).
    pub click_outside: bool,
    /// Windows' foreground window belongs to another process (another app, the desktop or the
    /// taskbar took focus). WebView2 doesn't always tell the page (no blur, `hasFocus()` stays
    /// true), so this is the reliable signal that the person moved on.
    pub foreground_other_app: bool,
    /// The foreground window is not the one that was in front when the menu flag turned on.
    pub foreground_changed: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) struct DockGuard {
    /// Something genuinely in use: don't auto-hide.
    pub blocks_hide: bool,
    /// The menu flag has been stale long enough: clear it and dismiss the Dock's flyouts.
    pub clear_stale_menu: bool,
}

/// Decides whether open flyouts should keep the Dock up. A menu flag only counts while the Dock
/// window has focus or the pointer is over it; once neither has been true for STALE_MENU_MS it is
/// treated as stale. A visible Control Center only counts while focused (plus a short grace).
/// True when Windows' foreground window belongs to a process other than Lens.
#[cfg(not(windows))]
pub(crate) fn foreground_is_other_app() -> bool {
    false
}

/// True when Windows' foreground window belongs to a process other than Lens.
#[cfg(windows)]
pub(crate) fn foreground_is_other_app() -> bool {
    use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId};
    unsafe {
        let hwnd = GetForegroundWindow();
        if hwnd.0.is_null() {
            return false;
        }
        let mut pid: u32 = 0;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        pid != 0 && pid != std::process::id()
    }
}

/// Auto-hide state of one extra Top Bar ("Top Bar on every monitor").
#[derive(Debug, Clone, Copy)]
pub(crate) struct ExtraBarState {
    pub visible: bool,
    pub edge_since: Option<std::time::Instant>,
    pub leave_since: Option<std::time::Instant>,
}

/// Pure: one auto-hide step for an extra Top Bar, the same rules as the main bar on its own
/// monitor. `covered`: a window overlaps the bar ("overlap"/Smart Dodge); `inside`: the pointer is
/// on the bar; `at_edge`: the pointer is at that monitor's top edge. Returns whether it shows.
#[allow(clippy::too_many_arguments)]
pub(crate) fn extra_bar_step(st: &mut ExtraBarState, auto_hide: &str, covered: bool, inside: bool, at_edge: bool, reveal_ms: u64, hide_ms: u64, now: std::time::Instant) -> bool {
    let hide_when_idle = match auto_hide {
        "never" => false,
        "always" => true,
        _ => covered,
    };
    if !hide_when_idle {
        st.edge_since = None;
        st.leave_since = None;
        return true;
    }
    if st.visible {
        if inside {
            st.leave_since = None;
            return true;
        }
        let since = *st.leave_since.get_or_insert(now);
        if now.duration_since(since).as_millis() as u64 >= hide_ms {
            st.leave_since = None;
            return false;
        }
        return true;
    }
    if at_edge {
        let since = *st.edge_since.get_or_insert(now);
        if now.duration_since(since).as_millis() as u64 >= reveal_ms {
            st.edge_since = None;
            return true;
        }
        return false;
    }
    st.edge_since = None;
    false
}

/// Pure: remembers the window in front when the menu flag turns on and says whether a different
/// one is in front now. Forgets it when the menu closes.
pub(crate) fn foreground_changed_since_open(menu_open: bool, at_open: &mut Option<isize>, fg_now: isize) -> bool {
    if !menu_open {
        *at_open = None;
        return false;
    }
    let first = *at_open.get_or_insert(fg_now);
    fg_now != first
}

pub(crate) fn dock_guard(
    i: DockGuardInput,
    menu_idle_since: &mut Option<std::time::Instant>,
    settings_unfocused_since: &mut Option<std::time::Instant>,
) -> DockGuard {
    dock_guard_at(i, menu_idle_since, settings_unfocused_since, std::time::Instant::now())
}

pub(crate) fn dock_guard_at(
    i: DockGuardInput,
    menu_idle_since: &mut Option<std::time::Instant>,
    settings_unfocused_since: &mut Option<std::time::Instant>,
    now: std::time::Instant,
) -> DockGuard {
    let menu_in_use = i.dock_focused || i.cursor_over_pill || i.cursor_over_dock_window;
    let mut clear_stale_menu = false;
    let menu_blocks = if i.menu_open
        && (i.click_outside || (i.foreground_other_app && i.foreground_changed && !i.cursor_over_pill))
    {
        // Clicking anywhere outside the Dock, or another app taking the foreground after the menu
        // opened (like the Start menu, wherever the pointer is; only a press on the pill itself,
        // which is how menus open, is spared), closes its menus at once. An app that was already
        // in front doesn't: a hover card never takes focus, so the app you were using is always
        // in front while you use it, and this rule closed every hover card the moment the pointer
        // left the icon for it.
        *menu_idle_since = None;
        clear_stale_menu = true;
        false
    } else if i.menu_open {
        if menu_in_use {
            *menu_idle_since = None;
            true
        } else {
            let since = *menu_idle_since.get_or_insert(now);
            if now.duration_since(since).as_millis() >= STALE_MENU_MS {
                *menu_idle_since = None;
                clear_stale_menu = true;
                false
            } else {
                true
            }
        }
    } else {
        *menu_idle_since = None;
        false
    };
    let settings_blocks = if i.settings_visible {
        if i.settings_focused || i.settings_hovered || i.settings_docked || menu_in_use {
            *settings_unfocused_since = None;
            true
        } else {
            let since = *settings_unfocused_since.get_or_insert(now);
            now.duration_since(since).as_millis() < SETTINGS_UNFOCUSED_MS
        }
    } else {
        *settings_unfocused_since = None;
        false
    };
    DockGuard { blocks_hide: menu_blocks || settings_blocks || i.palette_visible, clear_stale_menu }
}

#[cfg(test)]
mod hide_robustness_tests {
    use super::*;
    use std::time::{Duration, Instant};

    #[test]
    fn another_app_taking_focus_closes_dock_menus() {
        let mut since = None;
        let mut s_since = None;
        let away = DockGuardInput { menu_open: true, dock_focused: true, foreground_other_app: true, foreground_changed: true, ..Default::default() };
        let g = dock_guard_at(away, &mut since, &mut s_since, Instant::now());
        assert!(g.clear_stale_menu && !g.blocks_hide);
        // Another app took the front while the pointer rests over the open panel: still closes.
        let over_panel = DockGuardInput { menu_open: true, foreground_other_app: true, foreground_changed: true, cursor_over_dock_window: true, ..Default::default() };
        let g = dock_guard_at(over_panel, &mut since, &mut s_since, Instant::now());
        assert!(g.clear_stale_menu);
        // Pointer on the pill (the click that opens a menu, before it takes focus): keep it open.
        let on_dock = DockGuardInput { menu_open: true, foreground_other_app: true, foreground_changed: true, cursor_over_pill: true, ..Default::default() };
        let g = dock_guard_at(on_dock, &mut since, &mut s_since, Instant::now());
        assert!(!g.clear_stale_menu && g.blocks_hide);
    }

    #[test]
    fn extra_top_bars_hide_and_reveal_on_their_own_monitor() {
        let t0 = Instant::now();
        let ms = |n: u64| t0 + Duration::from_millis(n);
        let mut st = ExtraBarState { visible: true, edge_since: None, leave_since: None };
        // "always": the pointer elsewhere hides it after the hide delay, not before.
        st.visible = extra_bar_step(&mut st, "always", false, false, false, 100, 350, ms(0));
        assert!(st.visible);
        st.visible = extra_bar_step(&mut st, "always", false, false, false, 100, 350, ms(400));
        assert!(!st.visible, "hidden once the pointer has been away for the hide delay");
        // The pointer at another monitor's top edge (not this bar's): stays hidden.
        st.visible = extra_bar_step(&mut st, "always", false, false, false, 100, 350, ms(900));
        assert!(!st.visible);
        // At this monitor's top edge for the reveal delay: shows.
        st.visible = extra_bar_step(&mut st, "always", false, false, true, 100, 350, ms(1000));
        assert!(!st.visible);
        st.visible = extra_bar_step(&mut st, "always", false, false, true, 100, 350, ms(1110));
        assert!(st.visible);
        // "overlap": nothing covering it, it stays; covered, it hides like "always".
        let mut o = ExtraBarState { visible: true, edge_since: None, leave_since: None };
        assert!(extra_bar_step(&mut o, "overlap", false, false, false, 100, 350, ms(0)));
        o.visible = extra_bar_step(&mut o, "overlap", true, false, false, 100, 350, ms(10));
        o.visible = extra_bar_step(&mut o, "overlap", true, false, false, 100, 350, ms(400));
        assert!(!o.visible);
        // "never": always shown.
        let mut n = ExtraBarState { visible: false, edge_since: None, leave_since: None };
        assert!(extra_bar_step(&mut n, "never", true, false, false, 100, 350, ms(0)));
    }

    #[test]
    fn a_hover_card_survives_the_pointer_moving_onto_it() {
        // Seen in Lens's log on Campton's PC: "fg other app=true over pill=false over panel=true
        // clear=true". Chrome was in front before the card opened and stays in front (hover cards
        // never take focus); the pointer leaving the icon for the card must not close it.
        let mut since = None;
        let mut s_since = None;
        let mut at_open = None;
        let chrome = 0x1234;
        let changed = foreground_changed_since_open(true, &mut at_open, chrome);
        let on_card = DockGuardInput { menu_open: true, foreground_other_app: true, foreground_changed: changed, cursor_over_dock_window: true, ..Default::default() };
        let g = dock_guard_at(on_card, &mut since, &mut s_since, Instant::now());
        assert!(!g.clear_stale_menu && g.blocks_hide);
        // The Start menu takes the front while the card is open: now it closes.
        let changed = foreground_changed_since_open(true, &mut at_open, 0x9999);
        assert!(changed);
        let g = dock_guard_at(DockGuardInput { foreground_changed: changed, ..on_card }, &mut since, &mut s_since, Instant::now());
        assert!(g.clear_stale_menu);
        // Menu closed: forgotten, so the next one starts fresh.
        assert!(!foreground_changed_since_open(false, &mut at_open, 0x9999));
        assert!(!foreground_changed_since_open(true, &mut at_open, 0x9999));
    }

    #[test]
    fn idle_flyouts_stop_holding_bars_up() {
        let t0 = Instant::now();
        let mut since = None;
        assert!(active_within(true, &mut since, t0, FLYOUT_IDLE_MS));
        assert!(active_within(false, &mut since, t0 + Duration::from_millis(10), FLYOUT_IDLE_MS));
        assert!(active_within(false, &mut since, t0 + Duration::from_millis(1400), FLYOUT_IDLE_MS));
        assert!(!active_within(false, &mut since, t0 + Duration::from_millis(1600), FLYOUT_IDLE_MS));
        // Used again: counts again at once.
        assert!(active_within(true, &mut since, t0 + Duration::from_millis(5000), FLYOUT_IDLE_MS));
        assert_eq!(since, None);
    }

    #[test]
    fn popout_delay_presets_keep_normal_as_it_was() {
        assert_eq!(popout_delays("normal"), (FLYOUT_IDLE_MS, POPOUT_AWAY_MS));
        assert_eq!(popout_delays(""), (FLYOUT_IDLE_MS, POPOUT_AWAY_MS), "missing or unknown is normal");
        assert_eq!(popout_delays("bogus"), (FLYOUT_IDLE_MS, POPOUT_AWAY_MS));
        let (qs_short, st_short) = popout_delays("short");
        let (qs_long, st_long) = popout_delays("long");
        assert!(qs_short < FLYOUT_IDLE_MS && FLYOUT_IDLE_MS < qs_long);
        assert!(st_short < POPOUT_AWAY_MS && POPOUT_AWAY_MS < st_long);
        // Short still gives a person time to move the pointer back.
        assert!(qs_short >= 600 && st_short >= 600);
        assert_eq!(crate::config::LensConfig::default().func.popout_close_delay, "normal");
    }

    #[test]
    fn settings_docked_only_where_it_sits_on_the_dock() {
        let pill = (600, 1000, 1320, 1064);
        // Bottom Dock: Settings directly above the pill.
        assert!(settings_is_docked("bottom", (600, 280, 1320, 1001), pill, 12));
        // Dragged up and away, or off to the side: not docked.
        assert!(!settings_is_docked("bottom", (600, 100, 1320, 820), pill, 12));
        assert!(!settings_is_docked("bottom", (1400, 280, 2100, 1001), pill, 12));
        // Top Dock: Settings hangs below the pill.
        let top = (600, 0, 1320, 64);
        assert!(settings_is_docked("top", (600, 64, 1320, 780), top, 12));
        assert!(!settings_is_docked("top", (600, 300, 1320, 1000), top, 12));
        // Side Docks.
        let left = (0, 200, 64, 900);
        assert!(settings_is_docked("left", (62, 150, 780, 900), left, 12));
        assert!(!settings_is_docked("left", (400, 150, 1100, 900), left, 12));
        let right = (1856, 200, 1920, 900);
        assert!(settings_is_docked("right", (1140, 150, 1858, 900), right, 12));
        // Broken rects never count as docked.
        assert!(!settings_is_docked("bottom", (0, 0, 0, 0), pill, 12));
    }
}

#[cfg(test)]
mod dock_guard_tests {
    use super::*;
    use std::time::{Duration, Instant};

    fn run(i: DockGuardInput, steps: &[u64]) -> Vec<DockGuard> {
        let t0 = Instant::now();
        let (mut a, mut b) = (None, None);
        steps.iter().map(|ms| dock_guard_at(i, &mut a, &mut b, t0 + Duration::from_millis(*ms))).collect()
    }

    #[test]
    fn menu_in_use_keeps_dock_up() {
        let i = DockGuardInput { menu_open: true, cursor_over_pill: true, ..Default::default() };
        assert!(run(i, &[0, 5000]).iter().all(|g| g.blocks_hide && !g.clear_stale_menu));
    }

    #[test]
    fn stale_menu_is_cleared_after_grace() {
        let i = DockGuardInput { menu_open: true, ..Default::default() };
        let r = run(i, &[0, 600, 1300]);
        assert!(r[0].blocks_hide && r[1].blocks_hide);
        assert_eq!(r[2], DockGuard { blocks_hide: false, clear_stale_menu: true });
    }

    #[test]
    fn unfocused_settings_stops_blocking() {
        let i = DockGuardInput { settings_visible: true, ..Default::default() };
        let r = run(i, &[0, 1000, 1600]);
        assert!(r[0].blocks_hide && r[1].blocks_hide && !r[2].blocks_hide);
    }

    #[test]
    fn hovered_settings_keeps_the_dock() {
        // Settings opened from the Dock without taking the foreground, pointer over it: the Dock
        // must stay (it hid after 1.5 s and closed Settings with it).
        let i = DockGuardInput { settings_visible: true, settings_hovered: true, ..Default::default() };
        assert!(run(i, &[0, 1600, 9000]).iter().all(|g| g.blocks_hide));
        assert!(pointer_in_rect((100, 50, 300, 400), (150, 60)));
        assert!(!pointer_in_rect((100, 50, 300, 400), (400, 60)));
        assert!(!pointer_in_rect((0, 0, 0, 0), (0, 0)));
        // Docked Settings: its own away timer closes it, so the Dock waits for it.
        let d = DockGuardInput { settings_visible: true, settings_docked: true, ..Default::default() };
        assert!(run(d, &[0, 1600, 9000]).iter().all(|g| g.blocks_hide));
    }

    #[test]
    fn focused_settings_and_palette_block() {
        let s = DockGuardInput { settings_visible: true, settings_focused: true, ..Default::default() };
        assert!(run(s, &[0, 9000]).iter().all(|g| g.blocks_hide));
        let p = DockGuardInput { palette_visible: true, ..Default::default() };
        assert!(run(p, &[0]).iter().all(|g| g.blocks_hide));
    }

    #[test]
    fn click_outside_closes_menu_immediately() {
        let i = DockGuardInput { menu_open: true, dock_focused: true, click_outside: true, ..Default::default() };
        assert_eq!(run(i, &[0])[0], DockGuard { blocks_hide: false, clear_stale_menu: true });
    }

    #[test]
    fn nothing_open_never_blocks() {
        assert!(run(DockGuardInput::default(), &[0, 2000]).iter().all(|g| !g.blocks_hide && !g.clear_stale_menu));
    }
}

/// True when `w` is Windows' foreground window. Tauri's `is_focused()` reports the last active
/// window of Lens's UI thread (GetActiveWindow), which stays "focused" after another app takes
/// the foreground, so a flyout left behind an app kept the Top Bar and Dock up forever.
#[cfg(windows)]
pub(crate) fn is_foreground(w: &tauri::WebviewWindow) -> bool {
    use windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow;
    match w.hwnd() {
        Ok(h) => unsafe { GetForegroundWindow() }.0 as isize == h.0 as isize,
        Err(_) => false,
    }
}

#[cfg(not(windows))]
pub(crate) fn is_foreground(w: &tauri::WebviewWindow) -> bool {
    w.is_focused().unwrap_or(false)
}

/// True while the left, right or middle mouse button is held (any window).
#[cfg(windows)]
pub(crate) fn mouse_button_down() -> bool {
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON, VK_MBUTTON, VK_RBUTTON};
    // Held now (0x8000), or pressed since the previous check (0x0001). The watcher looks every
    // 65 ms, and a quick click can go down and up between two looks: reading only the "held" bit
    // missed it, so a click outside Search never closed it (B-42). Read every button each time so
    // each one's "since last check" bit is consumed.
    // Only the watcher's once-per-pass sample may call this: every call clears the "since last
    // check" bits. Others read `mouse_button_held_this_pass` (B-131).
    unsafe {
        let mut any = false;
        let mut held = false;
        for vk in [VK_LBUTTON, VK_RBUTTON, VK_MBUTTON] {
            let state = GetAsyncKeyState(vk.0 as i32) as u16;
            any |= state & 0x8001 != 0;
            held |= state & 0x8000 != 0;
        }
        BUTTON_HELD_THIS_PASS.store(held, std::sync::atomic::Ordering::Relaxed);
        any
    }
}

#[cfg(not(windows))]
pub(crate) fn mouse_button_down() -> bool {
    false
}

/// How long a Top Bar search palette may stay open with neither it nor the bar focused.
pub(crate) const SEARCH_IDLE_MS: u128 = 1200;

#[derive(Clone, Copy, Debug, Default)]
pub(crate) struct SearchGuardInput {
    pub palette_focused: bool,
    pub bar_focused: bool,
    pub pointer_inside: bool,
    pub click_outside: bool,
}

/// Whether a click at `at` (physical px) is outside a Top Bar flyout: not on the flyout's window
/// and not on one of the bar's controls (`rects`, CSS px in the bar's window; the empty parts of
/// the bar pass clicks through to the app behind, so a click there is outside). Pure.
pub(crate) fn search_click_outside(
    at: Option<(i32, i32)>,
    flyout: Option<(i32, i32, i32, i32)>,
    bar: Option<(i32, i32, i32, i32)>,
    scale: f64,
    rects: &[crate::app::topbar_hit::Rect],
) -> bool {
    let Some((x, y)) = at else { return false };
    if let Some((l, t, w, h)) = flyout {
        if x >= l && x < l + w && y >= t && y < t + h {
            return false;
        }
    }
    if let Some((l, t, w, h)) = bar {
        let on_bar = x >= l && x < l + w && y >= t && y < t + h;
        let scale = if scale > 0.0 { scale } else { 1.0 };
        if on_bar && !crate::app::topbar_hit::is_through(rects, (x - l) as f64 / scale, (y - t) as f64 / scale) {
            return false;
        }
    }
    true
}

/// True when the open Top Bar search should close: a click outside the bar and palette, or
/// SEARCH_IDLE_MS with neither focused and the pointer elsewhere.
pub(crate) fn search_should_close(
    i: SearchGuardInput,
    idle_since: &mut Option<std::time::Instant>,
    now: std::time::Instant,
) -> bool {
    if i.click_outside {
        *idle_since = None;
        return true;
    }
    if i.palette_focused || i.bar_focused || i.pointer_inside {
        *idle_since = None;
        return false;
    }
    let since = *idle_since.get_or_insert(now);
    if now.duration_since(since).as_millis() >= SEARCH_IDLE_MS {
        *idle_since = None;
        true
    } else {
        false
    }
}

#[cfg(test)]
mod search_guard_tests {
    use super::*;
    use std::time::{Duration, Instant};

    #[test]
    fn empty_bar_is_outside_but_its_controls_and_the_flyout_are_inside() {
        let bar = Some((0, 0, 3840, 64)); // 2x scale: 1920 x 32 CSS px
        let rects = vec![(1700.0, 4.0, 24.0, 24.0)]; // a Quick Settings button, CSS px
        let flyout = Some((3000, 64, 800, 900));
        assert!(search_click_outside(Some((800, 20)), flyout, bar, 2.0, &rects), "empty part of the bar");
        assert!(!search_click_outside(Some((3420, 30)), flyout, bar, 2.0, &rects), "the button that toggles it");
        assert!(!search_click_outside(Some((3200, 500)), flyout, bar, 2.0, &rects), "inside the flyout");
        assert!(search_click_outside(Some((1000, 1000)), flyout, bar, 2.0, &rects), "on an app below");
        // Another monitor, left of the primary one.
        assert!(search_click_outside(Some((-900, 400)), flyout, bar, 2.0, &rects));
        assert!(!search_click_outside(None, flyout, bar, 2.0, &rects), "no click position");
        // Before the bar has reported its controls nothing on it passes through, so nothing on it is outside.
        assert!(!search_click_outside(Some((800, 20)), flyout, bar, 2.0, &[]));
    }

    #[test]
    fn focused_or_hovered_search_stays_open() {
        let t0 = Instant::now();
        let mut s = None;
        for i in [SearchGuardInput { palette_focused: true, ..Default::default() }, SearchGuardInput { bar_focused: true, ..Default::default() }, SearchGuardInput { pointer_inside: true, ..Default::default() }] {
            assert!(!search_should_close(i, &mut s, t0 + Duration::from_secs(9)));
        }
    }

    #[test]
    fn unfocused_search_closes_after_grace_and_click_outside_closes_at_once() {
        let t0 = Instant::now();
        let mut s = None;
        let idle = SearchGuardInput::default();
        assert!(!search_should_close(idle, &mut s, t0));
        assert!(!search_should_close(idle, &mut s, t0 + Duration::from_millis(600)));
        assert!(search_should_close(idle, &mut s, t0 + Duration::from_millis(1300)));
        let mut s2 = None;
        assert!(search_should_close(SearchGuardInput { bar_focused: true, click_outside: true, ..Default::default() }, &mut s2, t0));
    }
}

#[cfg(test)]
mod launcher_click_tests {
    use super::*;

    #[test]
    fn the_show_time_decides_not_the_pass_that_noticed_it() {
        // Shown 450 ms ago, but a slow pass only noticed it 120 ms ago: a click outside closes it.
        assert!(launcher_click_may_close(Some(450), Some(120)));
        // The click that opened it (just shown) never closes it, however the watcher timed it.
        assert!(!launcher_click_may_close(Some(50), Some(900)));
        // Shown some other way: the watcher's own sighting is the fallback.
        assert!(launcher_click_may_close(None, Some(LAUNCHER_SETTLE_MS)));
        assert!(!launcher_click_may_close(None, Some(LAUNCHER_SETTLE_MS - 1)));
        assert!(!launcher_click_may_close(None, None));
    }

    #[test]
    fn the_foreground_moving_away_is_the_launchers_blur() {
        let (l, before, other) = (Some(10), Some(20), Some(30));
        // Still on the window that was in front when it opened (focus refused): stays.
        assert!(!launcher_lost_foreground(before, l, before));
        // The Launcher has the focus: stays.
        assert!(!launcher_lost_foreground(l, l, l));
        // Something else came forward (a click on the desktop, another app): closes.
        assert!(launcher_lost_foreground(other, l, before));
        assert!(launcher_lost_foreground(before, l, l));
        // Nothing known: never closes on a guess.
        assert!(!launcher_lost_foreground(None, l, before));
        assert!(!launcher_lost_foreground(other, None, before));
        assert!(!launcher_lost_foreground(other, l, None));
    }

    #[test]
    fn popout_auto_close_does_not_read_the_buttons_again() {
        // Every GetAsyncKeyState call clears "pressed since the last check": only the pass's own
        // sample may make it, or a click is lost to the next pass's click-outside rules.
        let src = include_str!("watcher.rs");
        let f = &src[src.find("fn popout_may_auto_close").unwrap()..];
        let f = &f[..f.find("\n}").unwrap()];
        assert!(!f.contains("mouse_button_down()"), "popout_may_auto_close must not sample the buttons");
        assert_eq!(src.matches(&["let clicked = mouse_button_down", "();"].concat()).count(), 1);
    }
}

#[cfg(test)]
mod settings_join_tests {
    use super::settings_join_top;

    #[test]
    fn join_lands_on_the_pill_top_at_common_scales() {
        // Dock window at y=1020 (physical), 60 CSS px tall pill at y=0 in a 60 px window.
        assert_eq!(settings_join_top(1020, 60, 1.0, 0, 60), Some(1020));
        // 125 %: pill at CSS y=13 → 16.25 px → snaps to 16.
        assert_eq!(settings_join_top(900, 100, 1.25, 13, 60), Some(916));
        // 150 % and 175 %: fractional tops floor, never leaving a gap above the pill.
        assert_eq!(settings_join_top(0, 200, 1.5, 21, 56), Some(31));
        assert_eq!(settings_join_top(0, 200, 1.75, 21, 56), Some(36));
    }

    #[test]
    fn falls_back_when_the_report_is_unusable() {
        assert_eq!(settings_join_top(0, 100, 1.0, 0, 0), None); // nothing reported yet
        assert_eq!(settings_join_top(0, 60, 1.0, 50, 60), None); // sliding off its window
        assert_eq!(settings_join_top(0, 60, 0.0, 0, 60), None);
        assert_eq!(settings_join_top(0, 60, 1.0, -4, 60), None);
    }
}
