//! Things open where you invoked them (DESIGN.md, "Many displays").
//!
//! A click on another display's Dock, a key pressed with the pointer on another display, a button
//! in a Lens window over there: whatever opens appears on that display, never on the main one.
//! "Where you invoked it" is the display with the pointer, the same rule the Magic window, the
//! dashboard, Magic search and the size flyout already followed.
//!
//! The display a surface was opened on is remembered, so the re-placements that come later
//! (Settings growing to fit a page, the watcher keeping it joined to the Dock) keep it there
//! instead of pulling it back to the main display.

use crate::*;
use std::collections::BTreeMap;

/// Surface label -> top-left corner of the display it was last opened on.
static PLACED_ON: Mutex<BTreeMap<String, (i32, i32)>> = Mutex::new(BTreeMap::new());

/// Windows that belong to one display by design and are never carried to another: the Docks,
/// the Top Bars, the wallpaper and cursor-effect layers, and the desktop pieces.
pub(crate) fn stays_put(label: &str) -> bool {
    label == "dock"
        || crate::app::extra_docks::is_extra(label)
        || label == "topbar"
        || label.starts_with("topbar-")
        || crate::commands::wallpaper::is_extra_wallpaper(label)
        || matches!(label, "wallpaper" | "cursorfx" | "desktopfolder" | "edgeshelf" | "deskwidgets" | "notifications")
}

/// The display with the pointer, or (no pointer reading) the display Lens's bars live on.
pub(crate) fn invoking_monitor(app: &AppHandle, preference: &str) -> Option<tauri::window::Monitor> {
    app.cursor_position()
        .ok()
        .and_then(|p| app.monitor_from_point(p.x, p.y).ok().flatten())
        .or_else(|| crate::app::watcher::lens_monitor(app, preference).ok().flatten())
}

/// Picks the display `label` opens on now (the invoking one) and remembers it.
pub(crate) fn open_on_invoker(app: &AppHandle, label: &str, preference: &str) -> Option<tauri::window::Monitor> {
    let mon = invoking_monitor(app, preference)?;
    let p = mon.position();
    PLACED_ON.lock().unwrap_or_else(|e| e.into_inner()).insert(label.to_string(), (p.x, p.y));
    Some(mon)
}

/// The display `label` was last opened on, while it is still connected; else Lens's display.
pub(crate) fn surface_monitor(app: &AppHandle, label: &str, preference: &str) -> Option<tauri::window::Monitor> {
    let corner = PLACED_ON.lock().unwrap_or_else(|e| e.into_inner()).get(label).copied();
    if let Some((x, y)) = corner {
        if let Some(m) = app
            .available_monitors()
            .unwrap_or_default()
            .into_iter()
            .find(|m| m.position().x == x && m.position().y == y)
        {
            return Some(m);
        }
    }
    crate::app::watcher::lens_monitor(app, preference).ok().flatten()
}

/// The Dock a surface opened from that display joins: the measured pill (CSS px inside the Dock
/// window), the Dock window's inner origin and height (physical px) and its label.
#[derive(Debug, Clone)]
pub(crate) struct DockOn {
    pub label: String,
    pub pill_css: (i32, i32, i32, i32),
    pub origin: (i32, i32),
    pub inner_h: u32,
}

/// The Dock that lives on `mon`, if there is one: another display's own Dock (`dock-<x>_<y>`),
/// or the main Dock when it is on that display.
pub(crate) fn dock_on(app: &AppHandle, mon: &tauri::window::Monitor) -> Option<DockOn> {
    let p = mon.position();
    let extra = crate::app::extra_docks::label_for(p.x, p.y);
    let (label, pill) = if app.get_webview_window(&extra).is_some() {
        let pill = crate::app::extra_docks::reports(&extra).pill;
        (extra, pill)
    } else {
        ("dock".to_string(), win_previews::pill_rect_css())
    };
    let win = app.get_webview_window(&label)?;
    let on = win.current_monitor().ok().flatten()?;
    if on.position() != p {
        return None;
    }
    let origin = win.inner_position().ok()?;
    let inner = win.inner_size().ok()?;
    Some(DockOn { label, pill_css: pill, origin: (origin.x, origin.y), inner_h: inner.height })
}

/// The label of the Dock Settings belongs to right now ("dock" unless it was opened on another
/// display that has its own Dock). That Dock lights its gear and joins Settings; the others don't.
/// Never call while holding the config lock (use `settings_host_for`).
pub(crate) fn settings_host(app: &AppHandle) -> String {
    settings_host_for(app, &crate::app::watcher::lens_monitor_pref(app))
}

/// `settings_host` with the `func.targetMonitor` preference in hand.
pub(crate) fn settings_host_for(app: &AppHandle, preference: &str) -> String {
    surface_monitor(app, "settings", preference)
        .and_then(|m| dock_on(app, &m))
        .map(|d| d.label)
        .unwrap_or_else(|| "dock".to_string())
}

/// The pill of the Dock labelled `label` in physical screen px (left, top, right, bottom), once
/// its page has reported it.
pub(crate) fn pill_on_screen(app: &AppHandle, label: &str) -> Option<(i32, i32, i32, i32)> {
    let win = app.get_webview_window(label)?;
    let origin = win.outer_position().ok()?;
    let scale = win.current_monitor().ok().flatten().map(|m| m.scale_factor()).unwrap_or(1.0);
    let (px, py, pw, ph) = if label == "dock" { win_previews::pill_rect_css() } else { crate::app::extra_docks::reports(label).pill };
    if pw <= 0 || ph <= 0 {
        return None;
    }
    let l = origin.x + (px as f64 * scale) as i32;
    let t = origin.y + (py as f64 * scale) as i32;
    Some((l, t, l + (pw as f64 * scale) as i32, t + (ph as f64 * scale) as i32))
}

/// Tells every Dock page which Dock Settings belongs to (`lens://settings-host`).
pub(crate) fn emit_settings_host(app: &AppHandle) {
    let _ = app.emit("lens://settings-host", settings_host(app));
}

/// One display as the carrying maths sees it: full rect (physical px) and scaling.
#[derive(Debug, Clone, Copy, PartialEq)]
pub(crate) struct Screen {
    pub x: i32,
    pub y: i32,
    pub w: i32,
    pub h: i32,
    pub scale: f64,
}

fn screen_of(m: &tauri::window::Monitor) -> Screen {
    let (p, s) = (m.position(), m.size());
    Screen { x: p.x, y: p.y, w: s.width as i32, h: s.height as i32, scale: m.scale_factor() }
}

/// Pure: where a window at `rect` (x, y, w, h, physical px) on `from` lands on `to`. It keeps its
/// size in logical px (so it looks the same at other scaling) and its relative place on the
/// screen (a centred window stays centred, one at the right edge stays there), clamped inside.
pub(crate) fn carry_rect(rect: (i32, i32, i32, i32), from: Screen, to: Screen) -> (i32, i32, i32, i32) {
    let (x, y, w, h) = rect;
    let ratio = if from.scale > 0.0 { to.scale / from.scale } else { 1.0 };
    let w2 = ((w as f64 * ratio).round() as i32).clamp(1, to.w.max(1));
    let h2 = ((h as f64 * ratio).round() as i32).clamp(1, to.h.max(1));
    let rel = |off: i32, space: i32| if space > 0 { (off as f64 / space as f64).clamp(0.0, 1.0) } else { 0.5 };
    let rx = rel(x - from.x, from.w - w);
    let ry = rel(y - from.y, from.h - h);
    let nx = to.x + ((to.w - w2).max(0) as f64 * rx).round() as i32;
    let ny = to.y + ((to.h - h2).max(0) as f64 * ry).round() as i32;
    (nx, ny, w2, h2)
}

/// Pure: the display (index) a window belongs to: the one holding its centre, else the one it
/// overlaps most, else none.
pub(crate) fn screen_of_rect(screens: &[Screen], rect: (i32, i32, i32, i32)) -> Option<usize> {
    let (x, y, w, h) = rect;
    let (cx, cy) = (x + w / 2, y + h / 2);
    if let Some(i) = screens.iter().position(|s| cx >= s.x && cx < s.x + s.w && cy >= s.y && cy < s.y + s.h) {
        return Some(i);
    }
    let overlap = |s: &Screen| {
        let ow = ((x + w).min(s.x + s.w) - x.max(s.x)).max(0) as i64;
        let oh = ((y + h).min(s.y + s.h) - y.max(s.y)).max(0) as i64;
        ow * oh
    };
    screens
        .iter()
        .enumerate()
        .map(|(i, s)| (i, overlap(s)))
        .filter(|(_, o)| *o > 0)
        .max_by_key(|(_, o)| *o)
        .map(|(i, _)| i)
}

/// Brings a surface to the invoking display before it is shown. A window that is already there
/// is left exactly where it is; Docks, Top Bars and desktop layers never move.
pub(crate) fn carry_to_invoker(app: &AppHandle, label: &str) {
    if stays_put(label) {
        return;
    }
    let Some(win) = app.get_webview_window(label) else { return };
    let pref = crate::app::watcher::lens_monitor_pref(app);
    let Some(target) = open_on_invoker(app, label, &pref) else { return };
    let (Ok(pos), Ok(size)) = (win.outer_position(), win.outer_size()) else { return };
    let rect = (pos.x, pos.y, size.width as i32, size.height as i32);
    let monitors = app.available_monitors().unwrap_or_default();
    let screens: Vec<Screen> = monitors.iter().map(screen_of).collect();
    let to = screen_of(&target);
    let from = match screen_of_rect(&screens, rect) {
        Some(i) => screens[i],
        None => to, // off every screen: treat it as on the target, so it is pulled inside
    };
    if from == to && screen_of_rect(&screens, rect).is_some() {
        return;
    }
    let (x, y, w, h) = carry_rect(rect, from, to);
    // Moving onto a display with other scaling makes Windows rescale the window on the way:
    // place it once more so it ends exactly where it belongs (B-62).
    crate::app::place::place_window(&win, x, y, w as u32, h as u32);
    crate::app::place::place_window(&win, x, y, w as u32, h as u32);
}

#[cfg(test)]
mod tests {
    use super::*;

    const MAIN: Screen = Screen { x: 0, y: 0, w: 1920, h: 1080, scale: 1.0 };
    const RIGHT_4K: Screen = Screen { x: 1920, y: 0, w: 3840, h: 2160, scale: 1.5 };
    const UP_LEFT: Screen = Screen { x: -2560, y: -517, w: 2560, h: 1440, scale: 1.25 };

    #[test]
    fn a_centred_window_stays_centred_and_keeps_its_logical_size() {
        // Settings-sized window centred on the main display, carried to a 150% 4K display.
        let r = carry_rect((600, 275, 720, 530), MAIN, RIGHT_4K);
        assert_eq!((r.2, r.3), (1080, 795));
        let (cx, cy) = (r.0 + r.2 / 2, r.1 + r.3 / 2);
        assert!((cx - (1920 + 1920)).abs() <= 1, "centre x {}", cx);
        assert!((cy - 1080).abs() <= 1, "centre y {}", cy);
    }

    #[test]
    fn edges_stay_edges_on_displays_left_of_and_above_the_main_one() {
        // Flush to the main display's right edge -> flush to the other display's right edge.
        let r = carry_rect((1920 - 404, 40, 404, 580), MAIN, UP_LEFT);
        assert_eq!(r.0 + r.2, UP_LEFT.x + UP_LEFT.w);
        assert!(r.1 >= UP_LEFT.y && r.1 + r.3 <= UP_LEFT.y + UP_LEFT.h);
    }

    #[test]
    fn a_window_bigger_than_the_target_is_clamped_inside() {
        let small = Screen { x: 1920, y: 0, w: 1280, h: 720, scale: 1.0 };
        let r = carry_rect((0, 0, 1920, 1080), MAIN, small);
        assert_eq!(r, (1920, 0, 1280, 720));
    }

    #[test]
    fn a_window_belongs_to_the_display_holding_its_centre() {
        let screens = [UP_LEFT, MAIN, RIGHT_4K];
        assert_eq!(screen_of_rect(&screens, (100, 100, 400, 300)), Some(1));
        assert_eq!(screen_of_rect(&screens, (2500, 900, 400, 300)), Some(2));
        assert_eq!(screen_of_rect(&screens, (-1000, -300, 400, 300)), Some(0));
        // Straddling the seam: the side with the centre wins.
        assert_eq!(screen_of_rect(&screens, (1800, 100, 400, 300)), Some(2));
        // Nowhere near a display.
        assert_eq!(screen_of_rect(&screens, (90000, 90000, 10, 10)), None);
    }

    #[test]
    fn docks_bars_and_desktop_layers_never_travel() {
        for l in ["dock", "dock-1920_0", "dock-m2560_m517", "topbar", "topbar-1", "wallpaper", "cursorfx", "desktopfolder"] {
            assert!(stays_put(l), "{} must stay on its display", l);
        }
        for l in ["settings", "quicksettings", "palette", "widgets", "launcher", "overview", "command", "cleaner", "studio", "setup"] {
            assert!(!stays_put(l), "{} must open where it was invoked", l);
        }
    }
}
