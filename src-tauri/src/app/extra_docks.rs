//! "Every display": a Dock on every monitor (docs/plans/roadmap-0.6.md, M2).
//!
//! The main Dock window ("dock") stays on the main display. Every other monitor gets its own Dock
//! window ("dock-<n>", the same page) that works there by itself: it hides and reveals at that
//! monitor's own edge, shows the running apps and their hover cards and previews, and never
//! travels between screens. Docks are added and removed when displays are plugged in or out, and
//! re-placed when a display's size or scaling changes.
//!
//! The page reports its pill, open flyout and "menu open" state through the same commands as the
//! main Dock; they are filed here by window label (see `commands::dock`).

use crate::*;
use std::collections::BTreeMap;
use std::time::{Duration, Instant};

/// Label prefix of the extra Dock windows.
pub(crate) const PREFIX: &str = "dock-";

/// True for an extra Dock window's label.
pub(crate) fn is_extra(label: &str) -> bool {
    label.starts_with(PREFIX)
}

/// Whether Docks go on every display: "Every display" (`cursor`, the default, or empty).
pub(crate) fn wanted(target_monitor: &str) -> bool {
    let t = target_monitor.trim();
    t.is_empty() || t.eq_ignore_ascii_case("cursor")
}

/// What an extra Dock's page last reported (CSS px inside its window).
#[derive(Debug, Default, Clone, Copy, PartialEq, Eq)]
pub(crate) struct Reports {
    pub pill: (i32, i32, i32, i32),
    pub flyout: (i32, i32, i32, i32),
    pub menu_open: bool,
}

static REPORTS: Mutex<BTreeMap<String, Reports>> = Mutex::new(BTreeMap::new());

fn with_reports<T>(f: impl FnOnce(&mut BTreeMap<String, Reports>) -> T) -> T {
    f(&mut REPORTS.lock().unwrap_or_else(|e| e.into_inner()))
}

pub(crate) fn report_pill(label: &str, x: f64, y: f64, w: f64, h: f64) {
    with_reports(|r| r.entry(label.to_string()).or_default().pill = (x.round() as i32, y.round() as i32, w.round() as i32, h.round() as i32));
}

pub(crate) fn report_flyout(label: &str, x: f64, y: f64, w: f64, h: f64) {
    with_reports(|r| r.entry(label.to_string()).or_default().flyout = (x.round() as i32, y.round() as i32, w.round() as i32, h.round() as i32));
}

pub(crate) fn set_menu_open(label: &str, open: bool) {
    with_reports(|r| r.entry(label.to_string()).or_default().menu_open = open);
}

pub(crate) fn reports(label: &str) -> Reports {
    with_reports(|r| r.get(label).copied().unwrap_or_default())
}

fn forget(label: &str) {
    with_reports(|r| {
        r.remove(label);
    });
}

/// One monitor as the planner sees it: its top-left corner (the key that survives a re-plug)
/// and whether it is the main display.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct Display {
    pub x: i32,
    pub y: i32,
    pub primary: bool,
}

/// Pure: the extra Dock for every display but the main one, labelled by the display's corner so
/// a Dock keeps its window when other displays come and go. With one display (or "Every display"
/// off) there are none.
pub(crate) fn plan(displays: &[Display], on: bool) -> Vec<(String, (i32, i32))> {
    if !on || displays.len() < 2 {
        return Vec::new();
    }
    // No display flagged as main (seen while Windows rearranges): keep the first one for the main Dock.
    let main = displays.iter().position(|d| d.primary).unwrap_or(0);
    displays
        .iter()
        .enumerate()
        .filter(|(i, _)| *i != main)
        .map(|(_, d)| (label_for(d.x, d.y), (d.x, d.y)))
        .collect()
}

/// "dock-m2560_m517" for a display at (-2560, -517): only letters, digits, '-' and '_' (window
/// labels must be).
pub(crate) fn label_for(x: i32, y: i32) -> String {
    let part = |v: i32| if v < 0 { format!("m{}", -v) } else { v.to_string() };
    format!("{}{}_{}", PREFIX, part(x), part(y))
}

/// The displays and the key that changes when any of them is added, removed, moved, resized or
/// rescaled (the watcher re-syncs on a change).
fn displays(app: &AppHandle) -> (Vec<(Display, tauri::window::Monitor)>, String) {
    let primary = app.primary_monitor().ok().flatten().map(|m| (m.position().x, m.position().y));
    let all = app.available_monitors().unwrap_or_default();
    let mut key = String::new();
    let list = all
        .into_iter()
        .map(|m| {
            let (p, s, w) = (m.position(), m.size(), m.work_area());
            key.push_str(&format!(
                "{},{},{},{},{},{},{},{},{};",
                p.x, p.y, s.width, s.height, w.position.y, w.size.height, w.position.x, w.size.width,
                (m.scale_factor() * 100.0).round() as i32
            ));
            (Display { x: p.x, y: p.y, primary: primary == Some((p.x, p.y)) }, m)
        })
        .collect();
    (list, key)
}

/// Where an extra Dock goes on `m` (physical px), the same strip the main Dock gets on its display.
fn target_on(cfg: &LensConfig, m: &tauri::window::Monitor) -> (i32, i32, u32, u32) {
    let (pos, size, work, scale) = (m.position(), m.size(), m.work_area(), m.scale_factor());
    let bottom_edge = if cfg.func.hide_native_taskbar {
        pos.y + size.height as i32
    } else {
        work.position.y + work.size.height as i32
    };
    crate::app::watcher::dock_window_target(cfg, (pos.x, pos.y), (size.width, size.height), bottom_edge, scale)
}

/// Builds, places and removes the extra Docks so there is exactly one per display (with "Every
/// display" on). Safe to call often: a Dock that is already where it belongs is left alone.
pub(crate) fn sync(app: &AppHandle, cfg: &LensConfig) {
    let (list, _) = displays(app);
    let ds: Vec<Display> = list.iter().map(|(d, _)| *d).collect();
    let wanted_docks = plan(&ds, wanted(&cfg.func.target_monitor));
    // Docks for displays that are gone (or "Every display" turned off) close.
    for (label, win) in app.webview_windows() {
        if is_extra(&label) && !wanted_docks.iter().any(|(l, _)| *l == label) {
            let _ = win.destroy();
            forget(&label);
        }
    }
    for (label, corner) in wanted_docks {
        let Some((_, mon)) = list.iter().find(|(d, _)| (d.x, d.y) == corner) else { continue };
        let (x, y, w, h) = target_on(cfg, mon);
        if let Some(win) = app.get_webview_window(&label) {
            crate::app::place::place_window(&win, x, y, w, h);
            continue;
        }
        let app = app.clone();
        std::thread::spawn(move || {
            let Some(mut wc) = app.config().app.windows.iter().find(|w| w.label == "dock").cloned() else {
                return;
            };
            wc.label = label.clone();
            match tauri::WebviewWindowBuilder::from_config(&app, &wc).and_then(|b| b.build()) {
                Ok(win) => {
                    // Built on the main monitor and moved to one with other scaling, Windows
                    // rescales it on the way: place it once more (B-62).
                    crate::app::place::place_window(&win, x, y, w, h);
                    crate::app::place::place_window(&win, x, y, w, h);
                    let _ = win.set_always_on_top(true);
                    crate::app::place::set_click_through(&win, true);
                    crate::app::place::show_window(&win);
                    eprintln!("[Lens UI] Dock for the display at {:?} built ({}, {}) {}x{}", corner, x, y, w, h);
                }
                Err(e) => eprintln!("[Lens UI] Could not build the Dock for the display at {:?}: {}", corner, e),
            }
        });
    }
}

/// The watcher's per-Dock state for one extra Dock.
#[derive(Debug)]
pub(crate) struct DockState {
    visible: bool,
    edge_since: Option<Instant>,
    leave_since: Option<Instant>,
    menu_idle_since: Option<Instant>,
    settings_since: Option<Instant>,
    menu_foreground: Option<isize>,
    pointer_seen: Option<Instant>,
    ignoring: Option<bool>,
    restated_at: Instant,
    /// The last decision written to the log (one line per change, see `Decision`).
    logged: Option<Decision>,
}

impl Default for DockState {
    fn default() -> Self {
        DockState {
            visible: true,
            edge_since: None,
            leave_since: None,
            menu_idle_since: None,
            settings_since: None,
            menu_foreground: None,
            pointer_seen: None,
            ignoring: None,
            restated_at: Instant::now(),
            logged: None,
        }
    }
}

/// Pure: where the pill is assumed to be (CSS px inside its window) until the page has reported
/// it: a band along the Dock's edge, as deep as the pill (icon size + its padding), across the
/// whole window. Without this an extra Dock in "When windows overlap" never hid until its page's
/// report arrived (a report lost to a reload or a refused call left it showing for good), while
/// the main Dock has always had an estimate.
pub(crate) fn fallback_pill(edge: &str, win_css: (f64, f64), icon_size: u32) -> (i32, i32, i32, i32) {
    let depth = (win_previews::clamp_icon_size(icon_size) + 34.0).round() as i32;
    let (w, h) = (win_css.0.round().max(1.0) as i32, win_css.1.round().max(1.0) as i32);
    let depth = depth.min(w).min(h);
    match win_previews::normalize_edge(edge) {
        "top" => (0, 0, w, depth),
        "left" => (0, 0, depth, h),
        "right" => (w - depth, 0, depth, h),
        _ => (0, h - depth, w, depth),
    }
}

/// Pure: should a Dock hide for the person's "Hide the Dock" choice, with nothing (a menu, a
/// hover card) holding it out? `covered` says whether an app window overlaps its pill.
pub(crate) fn wants_hidden(auto_hide: &str, covered: bool) -> bool {
    match auto_hide {
        "always" => true,
        "overlap" | "smart" => covered,
        _ => false,
    }
}

/// What one pass decided for an extra Dock, logged when it changes so lens.log shows why a
/// Dock on another display stayed out or went away.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct Decision {
    pub reported: bool,
    pub covered: bool,
    pub held: bool,
    pub visible: bool,
}

/// Pure: the reveal / hide step for a Dock, the same rules as the main Dock (watcher.rs): with
/// nothing asking it to hide it shows; shown, it stays while the pointer is over it or along its
/// edge and hides after `leave_ms` away; hidden, the pointer resting at its edge for `reveal_ms`
/// brings it out.
pub(crate) fn dock_step(
    visible: bool,
    should_hide: bool,
    over_or_keep: bool,
    at_edge: bool,
    edge_since: &mut Option<Instant>,
    leave_since: &mut Option<Instant>,
    now: Instant,
    reveal_ms: u128,
    leave_ms: u128,
) -> bool {
    if !should_hide {
        *edge_since = None;
        *leave_since = None;
        return true;
    }
    if visible {
        if over_or_keep {
            *leave_since = None;
            return true;
        }
        let since = *leave_since.get_or_insert(now);
        if now.duration_since(since).as_millis() >= leave_ms {
            *leave_since = None;
            return false;
        }
        return true;
    }
    if at_edge {
        let since = *edge_since.get_or_insert(now);
        if now.duration_since(since).as_millis() >= reveal_ms {
            *edge_since = None;
            return true;
        }
        return false;
    }
    *edge_since = None;
    false
}

/// Same timings as the main Dock (watcher.rs).
pub(crate) const REVEAL_MS: u128 = 80;
pub(crate) const LEAVE_MS: u128 = 420;
/// How long a Dock stays after the pointer went to another display: the Docks on the screens you
/// left close by themselves a little later, not the moment you reach another screen's Dock.
pub(crate) const LEAVE_AWAY_MS: u128 = 1200;

/// Pure: the hide delay for a Dock, by whether the pointer is still on its display.
pub(crate) fn leave_ms(pointer_on_its_display: bool) -> u128 {
    if pointer_on_its_display {
        LEAVE_MS
    } else {
        LEAVE_AWAY_MS
    }
}

/// Pure: is (cx, cy) inside the flyout reported in CSS px inside a window at `win` (physical),
/// padded a little?
fn over_flyout(win: (i32, i32), fly: (i32, i32, i32, i32), scale: f64, c: (i32, i32)) -> bool {
    if fly.2 <= 0 || fly.3 <= 0 {
        return false;
    }
    let pad = (6.0 * scale) as i32;
    let l = win.0 + (fly.0 as f64 * scale) as i32 - pad;
    let t = win.1 + (fly.1 as f64 * scale) as i32 - pad;
    let r = l + (fly.2 as f64 * scale) as i32 + 2 * pad;
    let b = t + (fly.3 as f64 * scale) as i32 + 2 * pad;
    c.0 >= l && c.0 < r && c.1 >= t && c.1 < b
}

/// One watcher pass for every extra Dock: auto-hide on its own display, menus and hover cards
/// that stay while in use, and click-through everywhere but the pill (or an open menu).
pub(crate) fn tick(
    app: &AppHandle,
    cfg: &LensConfig,
    cursor: Option<(i32, i32)>,
    clicked: bool,
    pass_rects: &mut Option<Vec<crate::app::watcher::OverlapRect>>,
    states: &mut BTreeMap<String, DockState>,
) {
    use crate::app::watcher::{dock_guard_at, foreground_changed_since_open, foreground_hwnd, foreground_is_other_app, is_foreground, pass_overlaps, DockGuardInput, DOCK_FOCUS_GRACE_MS};
    let now = Instant::now();
    states.retain(|label, _| app.get_webview_window(label).is_some());
    for (label, win) in app.webview_windows() {
        if !is_extra(&label) {
            continue;
        }
        let Ok(Some(mon)) = win.current_monitor() else { continue };
        let Ok(wp) = win.outer_position() else { continue };
        let (mp, ms, scale) = (mon.position(), mon.size(), mon.scale_factor());
        let monr = (mp.x, mp.y, mp.x + ms.width as i32, mp.y + ms.height as i32);
        let rep = reports(&label);
        let st = states.entry(label.clone()).or_default();
        let reported = rep.pill.2 > 0 && rep.pill.3 > 0;
        // The pill the page reported: hover, "keep" and clicks follow only this.
        let zones = reported.then(|| win_previews::dock_zones(&cfg.dock.position, (wp.x, wp.y), rep.pill, scale, monr));
        // Overlap is tested against the reported pill, or the estimate until there is one.
        let overlap_zone = match zones.as_ref() {
            Some(z) => Some(z.overlap),
            None => {
                let css = win.inner_size().map(|s| (s.width as f64 / scale, s.height as f64 / scale)).unwrap_or((0.0, 0.0));
                let est = fallback_pill(&cfg.dock.position, css, cfg.dock.icon_size);
                (est.2 > 0 && est.3 > 0).then(|| win_previews::dock_zones(&cfg.dock.position, (wp.x, wp.y), est, scale, monr).overlap)
            }
        };
        let inside = |r: &win_previews::IRect| cursor.map(|(x, y)| r.contains(x, y)).unwrap_or(false);
        let over_pill = zones.as_ref().map(|z| inside(&z.over)).unwrap_or(false);
        let in_keep = zones.as_ref().map(|z| inside(&z.keep)).unwrap_or(false);
        // Before the page has reported its pill: the bottom strip of its own display reveals it.
        let at_edge = match zones.as_ref() {
            Some(z) => inside(&z.reveal),
            None => cursor.map(|(x, y)| x >= monr.0 && x < monr.2 && y >= monr.3 - 10 && y <= monr.3 + 2).unwrap_or(false),
        };
        let on_flyout = cursor.map(|c| over_flyout((wp.x, wp.y), rep.flyout, scale, c)).unwrap_or(false);
        if over_pill || on_flyout {
            st.pointer_seen = Some(now);
        }
        let focused = is_foreground(&win) && st.pointer_seen.map(|t| t.elapsed().as_millis() < DOCK_FOCUS_GRACE_MS).unwrap_or(false);
        let mut menu_open = rep.menu_open;
        let changed = foreground_changed_since_open(menu_open, &mut st.menu_foreground, foreground_hwnd().unwrap_or(0));
        let guard = dock_guard_at(
            DockGuardInput {
                menu_open,
                dock_focused: focused,
                cursor_over_pill: over_pill,
                cursor_over_dock_window: on_flyout,
                click_outside: !on_flyout && !over_pill && clicked,
                foreground_other_app: foreground_is_other_app(),
                foreground_changed: changed,
                ..Default::default()
            },
            &mut st.menu_idle_since,
            &mut st.settings_since,
            now,
        );
        if guard.clear_stale_menu {
            set_menu_open(&label, false);
            menu_open = false;
            let _ = app.emit_to(label.as_str(), "lens://dock-dismiss-menus", ());
        }
        let covered = matches!(cfg.dock.auto_hide.as_str(), "overlap" | "smart")
            && overlap_zone
                .map(|o| pass_overlaps(pass_rects, (o.left, o.top, o.right, o.bottom)))
                .unwrap_or(false);
        let should_hide = !guard.blocks_hide && wants_hidden(cfg.dock.auto_hide.as_str(), covered);
        let pointer_here = cursor.map(|(x, y)| x >= monr.0 && x < monr.2 && y >= monr.1 && y < monr.3).unwrap_or(false);
        let vis = dock_step(st.visible, should_hide, over_pill || in_keep, at_edge, &mut st.edge_since, &mut st.leave_since, now, REVEAL_MS, leave_ms(pointer_here));
        let restate = st.restated_at.elapsed() >= Duration::from_millis(2000);
        if vis != st.visible || restate {
            st.restated_at = now;
            if !vis {
                #[cfg(windows)]
                if let Ok(h) = win.hwnd() {
                    win_previews::hide_previews_of(h.0 as isize);
                }
            }
            let _ = app.emit_to(label.as_str(), "lens://dock-visible", vis);
        }
        st.visible = vis;
        let decision = Decision { reported, covered, held: guard.blocks_hide, visible: vis };
        if st.logged != Some(decision) {
            st.logged = Some(decision);
            eprintln!(
                "[Lens UI] {}: hide={} covered={} pill reported={} held out by a menu={} -> {}",
                label,
                cfg.dock.auto_hide,
                covered,
                reported,
                guard.blocks_hide,
                if vis { "shown" } else { "hidden" }
            );
        }
        if vis && (!win.is_visible().unwrap_or(true) || win.is_minimized().unwrap_or(false)) {
            let _ = win.unminimize();
            crate::app::place::show_window(&win);
        }
        let ignore = !menu_open && (!vis || !over_pill);
        if st.ignoring != Some(ignore) && crate::app::place::set_click_through(&win, ignore) {
            st.ignoring = Some(ignore);
        }
    }
}

/// Re-syncs the extra Docks when the displays change (watched by the watcher every ~2 s).
pub(crate) fn displays_key(app: &AppHandle) -> String {
    displays(app).1
}

#[cfg(test)]
mod tests {
    use super::*;

    fn d(x: i32, y: i32, primary: bool) -> Display {
        Display { x, y, primary }
    }

    #[test]
    fn one_dock_per_display_besides_the_main_one() {
        // Campton's layout: a small display up-left, the main one, one to the right.
        let ds = [d(-2560, -517, false), d(0, 0, true), d(1920, 0, false)];
        let p = plan(&ds, true);
        assert_eq!(p, vec![("dock-m2560_m517".to_string(), (-2560, -517)), ("dock-1920_0".to_string(), (1920, 0))]);
        // Off, or a single display: no extra Docks.
        assert!(plan(&ds, false).is_empty());
        assert!(plan(&[d(0, 0, true)], true).is_empty());
        // A display unplugged: only its Dock goes, the other keeps its label (and window).
        let p2 = plan(&[d(0, 0, true), d(1920, 0, false)], true);
        assert_eq!(p2, vec![("dock-1920_0".to_string(), (1920, 0))]);
        // No main display flagged for a moment: the first keeps the main Dock, nothing doubles up.
        assert_eq!(plan(&[d(0, 0, false), d(1920, 0, false)], true).len(), 1);
    }

    #[test]
    fn other_displays_docks_may_call_lens() {
        // Without a capability that covers their label, every call from another display's Dock
        // was refused: no settings, no pill report, so it never auto-hid ("perma showing").
        let caps: serde_json::Value = serde_json::from_str(include_str!("../../capabilities/default.json")).unwrap();
        let windows: Vec<&str> = caps["windows"].as_array().unwrap().iter().filter_map(|w| w.as_str()).collect();
        let covered = |label: &str| windows.iter().any(|w| match w.strip_suffix('*') {
            Some(prefix) => label.starts_with(prefix),
            None => *w == label,
        });
        for (x, y) in [(-2560, -517), (1920, 0)] {
            assert!(covered(&label_for(x, y)), "{} needs a capability", label_for(x, y));
        }
        assert!(covered("dock"));
    }

    #[test]
    fn labels_are_valid_window_labels() {
        for (x, y) in [(-2560, -517), (0, 0), (3840, 1080)] {
            let l = label_for(x, y);
            assert!(l.starts_with(PREFIX) && is_extra(&l));
            assert!(l.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_'), "{l}");
        }
        assert!(!is_extra("dock") && !is_extra("dockmenu"));
    }

    #[test]
    fn every_display_is_the_default_and_main_display_turns_it_off() {
        assert!(wanted("cursor") && wanted("") && wanted("  Cursor "));
        assert!(!wanted("primary") && !wanted("\\\\.\\DISPLAY2"));
    }

    #[test]
    fn each_dock_hides_and_reveals_at_its_own_edge() {
        let t0 = Instant::now();
        let ms = |n: u64| t0 + Duration::from_millis(n);
        let (mut e, mut l) = (None, None);
        // Something covers it: shown until the pointer has been away for the leave delay.
        assert!(dock_step(true, true, false, false, &mut e, &mut l, ms(0), REVEAL_MS, LEAVE_MS));
        assert!(!dock_step(true, true, false, false, &mut e, &mut l, ms(LEAVE_MS as u64), REVEAL_MS, LEAVE_MS));
        // Along its edge it stays.
        let (mut e2, mut l2) = (None, None);
        assert!(dock_step(true, true, true, false, &mut e2, &mut l2, ms(5000), REVEAL_MS, LEAVE_MS));
        // Hidden: the pointer resting at this display's edge brings it out after the reveal delay.
        assert!(!dock_step(false, true, false, true, &mut e, &mut l, ms(1000), REVEAL_MS, LEAVE_MS));
        assert!(dock_step(false, true, false, true, &mut e, &mut l, ms(1000 + REVEAL_MS as u64), REVEAL_MS, LEAVE_MS));
        // Nothing asks it to hide: always shown.
        assert!(dock_step(false, false, false, false, &mut e, &mut l, ms(0), REVEAL_MS, LEAVE_MS));
    }

    #[test]
    fn docks_on_screens_you_left_close_by_themselves_later() {
        assert_eq!(leave_ms(true), LEAVE_MS);
        assert!(leave_ms(false) > LEAVE_MS * 2);
        // Pointer on another display: still shown just after the usual delay, gone after the longer one.
        let t0 = Instant::now();
        let (mut e, mut l) = (None, None);
        assert!(dock_step(true, true, false, false, &mut e, &mut l, t0, REVEAL_MS, leave_ms(false)));
        assert!(dock_step(true, true, false, false, &mut e, &mut l, t0 + Duration::from_millis(LEAVE_MS as u64 + 50), REVEAL_MS, leave_ms(false)));
        assert!(!dock_step(true, true, false, false, &mut e, &mut l, t0 + Duration::from_millis(LEAVE_AWAY_MS as u64), REVEAL_MS, leave_ms(false)));
    }

    #[test]
    fn flyout_hit_test_follows_the_window_and_scale() {
        // Window at (1920, 320), flyout at CSS (100, 200) 300x150, scale 1.5.
        assert!(over_flyout((1920, 320), (100, 200, 300, 150), 1.5, (1920 + 200, 320 + 350)));
        assert!(!over_flyout((1920, 320), (100, 200, 300, 150), 1.5, (100, 100)));
        assert!(!over_flyout((1920, 320), (0, 0, 0, 0), 1.0, (1920, 320)));
    }

    #[test]
    fn hides_over_a_window_before_its_page_has_reported_the_pill() {
        // Campton's right display: Dock window 1920x760 CSS at (1920, 320), icons 40 px.
        let est = fallback_pill("bottom", (1920.0, 760.0), 40);
        assert_eq!(est, (0, 760 - 74, 1920, 74));
        let mon = (1920, 0, 3840, 1080);
        let z = win_previews::dock_zones("bottom", (1920, 320), est, 1.0, mon);
        // A maximised window on that display covers the estimate; one clear of the bottom doesn't.
        let maxed = [(1912, -8, 3848, 1088)];
        let clear = [(2200, 100, 3400, 500)];
        let o = (z.overlap.left, z.overlap.top, z.overlap.right, z.overlap.bottom);
        assert!(crate::app::watcher::rects_overlap(&maxed, o));
        assert!(!crate::app::watcher::rects_overlap(&clear, o));
        assert!(wants_hidden("overlap", true) && !wants_hidden("overlap", false));
        // Every edge gets a band on its own side of the window, never larger than the window.
        assert_eq!(fallback_pill("top", (1920.0, 760.0), 40), (0, 0, 1920, 74));
        assert_eq!(fallback_pill("left", (760.0, 1080.0), 40), (0, 0, 74, 1080));
        assert_eq!(fallback_pill("right", (760.0, 1080.0), 40), (760 - 74, 0, 74, 1080));
        assert_eq!(fallback_pill("bottom", (50.0, 30.0), 40).3, 30);
    }

    #[test]
    fn the_hide_choice_is_followed_on_every_display() {
        assert!(wants_hidden("always", false) && wants_hidden("always", true));
        assert!(wants_hidden("smart", true));
        assert!(!wants_hidden("never", true) && !wants_hidden("", true));
    }

    #[test]
    fn reports_are_kept_per_dock() {
        report_pill("dock-test_a", 10.0, 20.0, 300.0, 64.0);
        set_menu_open("dock-test_a", true);
        report_pill("dock-test_b", 1.0, 2.0, 3.0, 4.0);
        assert_eq!(reports("dock-test_a").pill, (10, 20, 300, 64));
        assert!(reports("dock-test_a").menu_open && !reports("dock-test_b").menu_open);
        forget("dock-test_a");
        assert_eq!(reports("dock-test_a"), Reports::default());
    }
}
