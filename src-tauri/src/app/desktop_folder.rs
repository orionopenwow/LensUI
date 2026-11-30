//! The Desktop folder tab: where it sits, where its drawer opens, the "peek" that lets clicks
//! through to a desktop icon underneath it, and plain new virtual desktops.
//!
//! Nothing here touches the person's files. The only Windows change is the existing, reversible
//! "hide the native desktop icons" switch (win_taskbar::set_desktop_icons_hidden), which Lens
//! restores on exit like before.

use crate::*;
use serde::{Deserialize, Serialize};
use tauri::WebviewWindow;
use std::sync::atomic::{AtomicBool, Ordering};

/// Collapsed tab window, logical px.
pub(crate) const TAB_W: f64 = 84.0;
pub(crate) const TAB_H: f64 = 68.0;
/// Open drawer window, logical px.
pub(crate) const DRAWER_W: f64 = 384.0;
pub(crate) const DRAWER_H: f64 = 540.0;
/// The Organise view: choices on the left, the preview of every move on the right.
pub(crate) const ORGANISE_W: f64 = 780.0;
pub(crate) const ORGANISE_H: f64 = 600.0;
/// A drop this close to a screen edge (logical px) snaps flush to it.
pub(crate) const SNAP: f64 = 24.0;

/// Where the tab sits, as fractions of the room it can travel in on the Lens monitor's work area:
/// (0, 0.5) is flush left, vertically centred (the old fixed place). Fractions survive resolution
/// and scale changes without the tab ending up off screen.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub(crate) struct TabPos {
    pub fx: f64,
    pub fy: f64,
}

impl Default for TabPos {
    fn default() -> Self {
        TabPos { fx: 0.0, fy: 0.5 }
    }
}

impl TabPos {
    fn clamped(self) -> TabPos {
        let c = |v: f64| if v.is_finite() { v.clamp(0.0, 1.0) } else { 0.5 };
        TabPos { fx: c(self.fx), fy: c(self.fy) }
    }

    /// Which screen edge the tab is flush with: "left", "right" or "free" (the page rounds the
    /// corners to match).
    pub(crate) fn edge(self) -> &'static str {
        if self.fx <= 0.0 {
            "left"
        } else if self.fx >= 1.0 {
            "right"
        } else {
            "free"
        }
    }
}

/// A rectangle in physical px: x, y, w, h.
pub(crate) type Rect = (i32, i32, i32, i32);

/// The tab's top-left on `area` for a saved position.
pub(crate) fn tab_origin(area: Rect, tab: (i32, i32), pos: TabPos) -> (i32, i32) {
    let p = pos.clamped();
    let room_x = (area.2 - tab.0).max(0) as f64;
    let room_y = (area.3 - tab.1).max(0) as f64;
    (area.0 + (p.fx * room_x).round() as i32, area.1 + (p.fy * room_y).round() as i32)
}

/// The saved position for a tab dropped with its top-left at (x, y), snapping to an edge within
/// `snap` px.
pub(crate) fn pos_from_origin(area: Rect, tab: (i32, i32), x: i32, y: i32, snap: i32) -> TabPos {
    let room_x = (area.2 - tab.0).max(1);
    let room_y = (area.3 - tab.1).max(1);
    let mut dx = (x - area.0).clamp(0, room_x);
    let mut dy = (y - area.1).clamp(0, room_y);
    if dx <= snap {
        dx = 0;
    } else if room_x - dx <= snap {
        dx = room_x;
    }
    if dy <= snap {
        dy = 0;
    } else if room_y - dy <= snap {
        dy = room_y;
    }
    TabPos { fx: dx as f64 / room_x as f64, fy: dy as f64 / room_y as f64 }
}

/// The open drawer's top-left: it grows out of the tab, towards the middle of the screen, centred
/// on the tab vertically, and always fully on `area`.
pub(crate) fn drawer_origin(area: Rect, tab: Rect, drawer: (i32, i32)) -> (i32, i32) {
    let tab_cx = tab.0 + tab.2 / 2;
    let x = if tab_cx <= area.0 + area.2 / 2 { tab.0 } else { tab.0 + tab.2 - drawer.0 };
    let y = tab.1 + tab.3 / 2 - drawer.1 / 2;
    let max_x = (area.0 + area.2 - drawer.0).max(area.0);
    let max_y = (area.1 + area.3 - drawer.1).max(area.1);
    (x.clamp(area.0, max_x), y.clamp(area.1, max_y))
}

// ----- saved position -------------------------------------------------------------------------

static POS: Mutex<Option<TabPos>> = Mutex::new(None);

fn pos_file() -> std::path::PathBuf {
    crate::config::config_dir().join("desktop_folder.json")
}

pub(crate) fn saved_pos() -> TabPos {
    let mut g = POS.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(p) = *g {
        return p;
    }
    let p = std::fs::read_to_string(pos_file())
        .ok()
        .and_then(|s| serde_json::from_str::<TabPos>(&s).ok())
        .map(TabPos::clamped)
        .unwrap_or_default();
    *g = Some(p);
    p
}

fn save_pos(p: TabPos) {
    let p = p.clamped();
    *POS.lock().unwrap_or_else(|e| e.into_inner()) = Some(p);
    let path = pos_file();
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    if let Ok(s) = serde_json::to_string(&p) {
        let tmp = path.with_extension("json.tmp");
        if std::fs::write(&tmp, s).is_ok() {
            let _ = std::fs::rename(&tmp, &path);
        }
    }
}

// ----- geometry on the live monitor -----------------------------------------------------------

/// The Lens monitor's work area in physical px, and its scale.
pub(crate) fn work_area(app: &AppHandle) -> Option<(Rect, f64)> {
    let mon = crate::app::watcher::lens_monitor(app, &crate::app::watcher::lens_monitor_pref(app)).ok()??;
    let w = mon.work_area();
    Some((
        (w.position.x, w.position.y, w.size.width as i32, w.size.height as i32),
        mon.scale_factor(),
    ))
}

/// The collapsed tab's rectangle (physical px) for the saved position.
pub(crate) fn tab_rect(area: Rect, scale: f64) -> Rect {
    let tw = (TAB_W * scale) as i32;
    let th = (TAB_H * scale) as i32;
    let (x, y) = tab_origin(area, (tw, th), saved_pos());
    (x, y, tw, th)
}

/// Places the window as the collapsed tab, or as the drawer grown out of it. Returns the tab's
/// centre in the window's own logical coordinates (where the drawer's items fly out from / back to).
static WIDE: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// Whether the open drawer is the wide Organise view (so a monitor change keeps its size).
pub(crate) fn is_wide() -> bool {
    WIDE.load(std::sync::atomic::Ordering::Relaxed)
}

pub(crate) fn place(app: &AppHandle, win: &WebviewWindow, expanded: bool, wide: bool) -> Option<(f64, f64)> {
    WIDE.store(expanded && wide, std::sync::atomic::Ordering::Relaxed);
    let (area, scale) = work_area(app)?;
    let tab = tab_rect(area, scale);
    let (x, y, w, h) = if expanded {
        let (lw, lh) = if wide { (ORGANISE_W, ORGANISE_H) } else { (DRAWER_W, DRAWER_H) };
        let dw = (lw * scale) as i32;
        let dh = (lh * scale) as i32;
        let (x, y) = drawer_origin(area, tab, (dw, dh));
        (x, y, dw, dh)
    } else {
        tab
    };
    crate::app::place::place_window(win, x, y, w.max(1) as u32, h.max(1) as u32);
    let cx = (tab.0 + tab.2 / 2 - x) as f64 / scale;
    let cy = (tab.1 + tab.3 / 2 - y) as f64 / scale;
    Some((cx, cy))
}

/// Layout facts the page needs to draw the tab.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct DesktopFolderLayout {
    /// "left", "right" or "free".
    pub edge: String,
}

pub(crate) fn layout() -> DesktopFolderLayout {
    DesktopFolderLayout { edge: saved_pos().edge().to_string() }
}

/// After the person dragged the tab: remember where it was dropped (snapping to a near edge) and
/// put it exactly there. Ignored while the drawer is open (only the tab is draggable).
pub(crate) fn remember_drop(app: &AppHandle) -> Option<DesktopFolderLayout> {
    let win = app.get_webview_window("desktopfolder")?;
    let (area, scale) = work_area(app)?;
    let size = win.outer_size().ok()?;
    if size.width as f64 > (TAB_W + 40.0) * scale {
        return None;
    }
    let p = win.outer_position().ok()?;
    let tab = ((TAB_W * scale) as i32, (TAB_H * scale) as i32);
    let pos = pos_from_origin(area, tab, p.x, p.y, (SNAP * scale) as i32);
    save_pos(pos);
    let (x, y) = tab_origin(area, tab, pos);
    crate::app::place::place_window(&win, x, y, tab.0 as u32, tab.1 as u32);
    let out = layout();
    let _ = app.emit("lens://desktopfolder-layout", &out);
    Some(out)
}

// ----- peek: let clicks through to an icon under the tab --------------------------------------

/// The tab is see-through and click-through right now.
static PEEKING: AtomicBool = AtomicBool::new(false);

/// Pure rule: start peeking when Alt is held over the tab; keep peeking (Alt may be released, so
/// a plain click opens the icon, not its Properties) until the pointer leaves the tab.
pub(crate) fn peek_next(peeking: bool, over_tab: bool, alt_down: bool, collapsed: bool) -> bool {
    if !collapsed || !over_tab {
        return false;
    }
    peeking || alt_down
}

#[cfg(windows)]
fn alt_down() -> bool {
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_MENU};
    // High bit only: the "pressed since" bit is left alone for the watcher's own reads.
    unsafe { (GetAsyncKeyState(VK_MENU.0 as i32) as u16) & 0x8000 != 0 }
}

#[cfg(not(windows))]
fn alt_down() -> bool {
    false
}

/// One watcher pass for the peek. `cursor` is the pointer in physical px.
pub(crate) fn peek_tick(app: &AppHandle, win: &WebviewWindow, cursor: Option<(i32, i32)>, visible: bool) {
    let (Ok(p), Ok(s)) = (win.outer_position(), win.outer_size()) else {
        return;
    };
    let scale = win.scale_factor().unwrap_or(1.0);
    let collapsed = visible && (s.width as f64) <= (TAB_W + 40.0) * scale;
    let over = cursor.is_some_and(|(cx, cy)| {
        cx >= p.x && cy >= p.y && cx < p.x + s.width as i32 && cy < p.y + s.height as i32
    });
    let was = PEEKING.load(Ordering::SeqCst);
    let next = peek_next(was, over, alt_down(), collapsed);
    if next != was && crate::app::place::set_click_through(win, next) {
        PEEKING.store(next, Ordering::SeqCst);
        let _ = app.emit("lens://desktopfolder-peek", next);
    }
}

// ----- plain new virtual desktops -------------------------------------------------------------

struct PlainState {
    /// Virtual desktops created from Lens this session, still shown without icons.
    plain: Vec<[u8; 16]>,
    /// Desktops that existed when "new desktop" was pressed, and when (ms) — the next unseen
    /// current desktop within a few seconds is the new one.
    pending: Option<(Vec<[u8; 16]>, u64)>,
    /// The desktop the last pass saw.
    last: Option<[u8; 16]>,
    /// Whether the person asked for the icons hidden (the tab / Condense), apart from plain desktops.
    user_hidden: bool,
}

static PLAIN: Mutex<PlainState> = Mutex::new(PlainState {
    plain: Vec::new(),
    pending: None,
    last: None,
    user_hidden: false,
});

fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Called just before Lens asks Windows for a new virtual desktop.
pub(crate) fn expect_new_desktop() {
    let ids = crate::win_workspaces::read_virtual_desktops()
        .map(|v| v.ids)
        .unwrap_or_default();
    PLAIN.lock().unwrap_or_else(|e| e.into_inner()).pending = Some((ids, now_ms()));
}

/// The person showed or hid the icons themselves. Showing them on a plain desktop ends its
/// plainness (they asked for their icons back there).
pub(crate) fn set_user_hidden(hide: bool) {
    let mut s = PLAIN.lock().unwrap_or_else(|e| e.into_inner());
    s.user_hidden = hide;
    if !hide {
        if let Some(cur) = s.last {
            s.plain.retain(|g| *g != cur);
        }
    }
}

/// Pure rule: should the native icons be hidden on this desktop?
pub(crate) fn icons_should_hide(user_hidden: bool, on_plain: bool) -> bool {
    user_hidden || on_plain
}

/// A watcher pass (every ~0.5s): mark a just-created desktop plain, and hide or restore the icons
/// as the person moves between desktops. Returns Some(hidden) when it changed the icons.
pub(crate) fn plain_tick() -> Option<bool> {
    let vd = crate::win_workspaces::read_virtual_desktops()?;
    let cur = *vd.ids.get(vd.current)?;
    let mut s = PLAIN.lock().unwrap_or_else(|e| e.into_inner());
    if let Some((before, at)) = s.pending.take() {
        if !before.contains(&cur) {
            if !s.plain.contains(&cur) {
                s.plain.push(cur);
            }
        } else if now_ms().saturating_sub(at) < 5_000 {
            s.pending = Some((before, at));
        }
    }
    // Desktops that were closed are forgotten.
    s.plain.retain(|g| vd.ids.contains(g));
    s.last = Some(cur);
    let want = icons_should_hide(s.user_hidden, s.plain.contains(&cur));
    drop(s);
    if want != is_desktop_icons_hidden() {
        set_desktop_icons_hidden(want);
        return Some(want);
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    const AREA: Rect = (0, 0, 1920, 1040);
    const TAB: (i32, i32) = (84, 68);

    #[test]
    fn default_is_the_old_left_middle_place() {
        let (x, y) = tab_origin(AREA, TAB, TabPos::default());
        assert_eq!(x, 0);
        assert_eq!(y, (1040 - 68) / 2);
        assert_eq!(TabPos::default().edge(), "left");
    }

    #[test]
    fn a_drop_round_trips_and_snaps_to_edges() {
        let p = pos_from_origin(AREA, TAB, 800, 300, 24);
        assert_eq!(tab_origin(AREA, TAB, p), (800, 300));
        assert_eq!(p.edge(), "free");
        let p = pos_from_origin(AREA, TAB, 10, 300, 24);
        assert_eq!(p.fx, 0.0);
        let p = pos_from_origin(AREA, TAB, 1920 - 84 - 5, 1040 - 68 - 3, 24);
        assert_eq!((p.fx, p.fy), (1.0, 1.0));
        assert_eq!(p.edge(), "right");
    }

    #[test]
    fn a_drop_off_screen_stays_on_screen() {
        let p = pos_from_origin(AREA, TAB, -500, 5000, 24);
        let (x, y) = tab_origin(AREA, TAB, p);
        assert!(x >= 0 && x + 84 <= 1920);
        assert!(y >= 0 && y + 68 <= 1040);
        let bad = TabPos { fx: f64::NAN, fy: 7.0 }.clamped();
        assert_eq!(bad, TabPos { fx: 0.5, fy: 1.0 });
    }

    #[test]
    fn the_drawer_grows_towards_the_middle_and_stays_on_screen() {
        let d = (356, 460);
        // Left edge: opens to the right of the tab's left side.
        assert_eq!(drawer_origin(AREA, (0, 486, 84, 68), d).0, 0);
        // Right edge: right-aligned with the tab.
        assert_eq!(drawer_origin(AREA, (1836, 486, 84, 68), d).0, 1920 - 356);
        // Near the top: pushed down onto the screen.
        assert_eq!(drawer_origin(AREA, (900, 0, 84, 68), d).1, 0);
        // Near the bottom: pulled up.
        assert_eq!(drawer_origin(AREA, (900, 972, 84, 68), d).1, 1040 - 460);
    }

    #[test]
    fn peek_starts_with_alt_and_lasts_until_the_pointer_leaves() {
        assert!(!peek_next(false, true, false, true));
        assert!(peek_next(false, true, true, true));
        // Alt released, still over the tab: keep letting clicks through.
        assert!(peek_next(true, true, false, true));
        // Pointer left: back to normal.
        assert!(!peek_next(true, false, false, true));
        // Never while the drawer is open.
        assert!(!peek_next(false, true, true, false));
    }

    #[test]
    fn plain_desktops_hide_icons_without_changing_the_persons_choice() {
        assert!(!icons_should_hide(false, false));
        assert!(icons_should_hide(false, true));
        assert!(icons_should_hide(true, false));
    }
}
