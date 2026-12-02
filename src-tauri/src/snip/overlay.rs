//! The selection overlay's logic, with no Windows calls in it: modes, the toolbar, dragging, the
//! freeform lasso and what a click picks. `overlay_win.rs` draws it with plain Win32 windows (one
//! per display, on their own thread) and feeds it the pointer and keys, so all of this is unit
//! tested on any OS.
//!
//! Everything is in **physical pixels of the virtual desktop**, the space `GetCursorPos`,
//! `GetMonitorInfo` and `BitBlt` use on a per-monitor-DPI-aware thread. No CSS pixels and no
//! device-pixel ratios: that is what kept mixed-DPI layouts exact.
//!
//! It behaves like Windows Snipping Tool: the screen freezes and dims, a small toolbar at the top
//! of the display under the pointer picks Rectangle, Window, Full screen or Freeform (plus Lens's
//! Scrolling and Record), Esc or a right-click gets out, and the snip happens on release.

use super::geom::{monitor_at, normalize, virtual_bounds, Monitor, Rect};
use super::stitch::Img;

/// What a press-and-release picks.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Mode {
    Rect,
    Window,
    Screen,
    Freeform,
    Scroll,
    Record,
}

impl Mode {
    pub const ALL: [Mode; 6] = [Mode::Rect, Mode::Window, Mode::Screen, Mode::Freeform, Mode::Scroll, Mode::Record];

    /// From the "default mode" setting (`region`, `window`, `monitor`, `all`, `freeform`, …).
    pub fn from_setting(s: &str) -> Mode {
        match s {
            "window" => Mode::Window,
            "monitor" | "all" | "screen" | "fullscreen" => Mode::Screen,
            "freeform" => Mode::Freeform,
            "scroll" => Mode::Scroll,
            "record" => Mode::Record,
            _ => Mode::Rect,
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Mode::Rect => "Rectangle",
            Mode::Window => "Window",
            Mode::Screen => "Full screen",
            Mode::Freeform => "Freeform",
            Mode::Scroll => "Scrolling",
            Mode::Record => "Record",
        }
    }

    /// The line under the toolbar.
    pub fn hint(self) -> &'static str {
        match self {
            Mode::Rect => "Drag to snip an area  \u{00b7}  Esc to cancel",
            Mode::Window => "Click a window  \u{00b7}  Esc to cancel",
            Mode::Screen => "Click a screen, or press Enter for all screens  \u{00b7}  Esc to cancel",
            Mode::Freeform => "Draw around what you want  \u{00b7}  Esc to cancel",
            Mode::Scroll => "Click a window and Lens scrolls it for you  \u{00b7}  Esc to cancel",
            Mode::Record => "Drag the area to record  \u{00b7}  Esc to cancel",
        }
    }

    /// Toolbar width in 96-dpi pixels.
    fn width(self) -> i32 {
        match self {
            Mode::Rect => 96,
            Mode::Window => 80,
            Mode::Screen => 100,
            Mode::Freeform => 88,
            Mode::Scroll => 88,
            Mode::Record => 80,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Button {
    Mode(Mode),
    Close,
}

/// A window that can be picked, top-most first.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Target {
    pub hwnd: i64,
    pub rect: Rect,
}

/// What the person snipped.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Pick {
    Region(Rect),
    Window { hwnd: i64, rect: Rect },
    Screen(Rect),
    AllScreens(Rect),
    Freeform { bounds: Rect, points: Vec<(i32, i32)> },
    Record(Rect),
    Scroll { hwnd: i64, rect: Rect },
}

impl Pick {
    /// A short name for logs.
    pub fn kind(&self) -> &'static str {
        match self {
            Pick::Region(_) => "rectangle",
            Pick::Window { .. } => "window",
            Pick::Screen(_) => "screen",
            Pick::AllScreens(_) => "all-screens",
            Pick::Freeform { .. } => "freeform",
            Pick::Record(_) => "record",
            Pick::Scroll { .. } => "scroll",
        }
    }

    /// The screen rect the snip covers.
    pub fn rect(&self) -> Rect {
        match self {
            Pick::Region(r) | Pick::Screen(r) | Pick::AllScreens(r) | Pick::Record(r) => *r,
            Pick::Window { rect, .. } | Pick::Scroll { rect, .. } => *rect,
            Pick::Freeform { bounds, .. } => *bounds,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Key {
    Escape,
    Enter,
    Tab { back: bool },
    /// 1–6 pick a mode.
    Digit(u8),
}

/// What the window layer should do after an event.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Step {
    Nothing,
    /// Repaint the union of these virtual-desktop rects (the old and new marks).
    Redraw(Rect),
    /// Repaint every display (the mode changed).
    RedrawAll,
    Cancel,
    Done(Pick),
}

/// How far the pointer must move before a press becomes a drag.
pub const DRAG_SLOP: i32 = 3;
/// The smallest snip, in physical pixels.
pub const MIN_SIZE: i32 = 2;

pub struct Overlay {
    pub mode: Mode,
    pub monitors: Vec<Monitor>,
    pub windows: Vec<Target>,
    pub bounds: Rect,
    /// The display the toolbar sits on (the one under the pointer when the snip started).
    pub home: usize,
    pub pointer: (i32, i32),
    press: Option<(i32, i32)>,
    pub dragging: bool,
    pub lasso: Vec<(i32, i32)>,
    pub hot: Option<Button>,
    pressed_button: Option<Button>,
    toolbar: Vec<(Button, Rect)>,
}

impl Overlay {
    pub fn new(mode: Mode, monitors: Vec<Monitor>, windows: Vec<Target>, pointer: (i32, i32)) -> Overlay {
        let bounds = virtual_bounds(&monitors);
        let home = monitors
            .iter()
            .position(|m| m.rect.contains(pointer.0, pointer.1))
            .or_else(|| monitors.iter().position(|m| m.primary))
            .unwrap_or(0);
        let toolbar = monitors.get(home).map(toolbar_layout).unwrap_or_default();
        let windows = windows
            .into_iter()
            .map(|t| Target { hwnd: t.hwnd, rect: t.rect.intersect(&bounds) })
            .filter(|t| !t.rect.is_empty())
            .collect();
        Overlay {
            mode,
            monitors,
            windows,
            bounds,
            home,
            pointer,
            press: None,
            dragging: false,
            lasso: Vec::new(),
            hot: None,
            pressed_button: None,
            toolbar,
        }
    }

    pub fn toolbar(&self) -> &[(Button, Rect)] {
        &self.toolbar
    }

    /// The toolbar's background, or empty with no displays.
    pub fn toolbar_rect(&self) -> Rect {
        let Some(m) = self.monitors.get(self.home) else { return Rect::default() };
        let pad = px(6, m.scale);
        self.toolbar.iter().fold(Rect::default(), |a, (_, r)| a.union(r)).inflate(pad)
    }

    /// Where the hint line goes (under the toolbar).
    pub fn hint_rect(&self) -> Rect {
        let Some(m) = self.monitors.get(self.home) else { return Rect::default() };
        let t = self.toolbar_rect();
        let w = px(520, m.scale);
        Rect::new(t.x + t.w / 2 - w / 2, t.bottom() + px(8, m.scale), w, px(28, m.scale))
    }

    pub fn home_scale(&self) -> f64 {
        self.monitors.get(self.home).map(|m| m.scale).unwrap_or(1.0)
    }

    pub fn button_at(&self, x: i32, y: i32) -> Option<Button> {
        self.toolbar.iter().find(|(_, r)| r.contains(x, y)).map(|(b, _)| *b)
    }

    /// Whether the pointer is over the toolbar (arrow cursor, no marks).
    pub fn over_toolbar(&self, x: i32, y: i32) -> bool {
        self.press.is_none() && self.toolbar_rect().contains(x, y)
    }

    pub fn window_at(&self, x: i32, y: i32) -> Option<Target> {
        self.windows.iter().find(|w| w.rect.contains(x, y)).copied()
    }

    /// The bright, outlined area to draw: the drag, the window or screen under the pointer.
    pub fn highlight(&self) -> Option<Rect> {
        let (x, y) = self.pointer;
        match self.mode {
            Mode::Rect | Mode::Record => {
                let (ax, ay) = self.press?;
                if !self.dragging {
                    return None;
                }
                Some(normalize(ax, ay, x, y).intersect(&self.bounds)).filter(|r| !r.is_empty())
            }
            Mode::Freeform => None,
            Mode::Window | Mode::Scroll => {
                if self.over_toolbar(x, y) {
                    return None;
                }
                self.window_at(x, y).map(|t| t.rect)
            }
            Mode::Screen => {
                if self.over_toolbar(x, y) {
                    return None;
                }
                monitor_at(&self.monitors, x, y).map(|m| m.rect)
            }
        }
    }

    /// The lasso's bounds (empty when there is no lasso).
    pub fn lasso_bounds(&self) -> Rect {
        bounds_of(&self.lasso)
    }

    /// Everything a repaint must cover for the current marks: the highlight with room for its
    /// outline and size label, and the lasso.
    pub fn marks(&self) -> Rect {
        let pad = px(48, self.home_scale().max(2.0));
        let h = self.highlight().map(|r| r.inflate(pad)).unwrap_or_default();
        h.union(&self.lasso_bounds().inflate(px(6, 2.0)))
    }

    fn redraw(&self, before: Rect, toolbar_changed: bool) -> Step {
        let mut r = before.union(&self.marks());
        if toolbar_changed {
            r = r.union(&self.toolbar_rect());
        }
        if r.is_empty() {
            Step::Nothing
        } else {
            Step::Redraw(r)
        }
    }

    pub fn press(&mut self, x: i32, y: i32) -> Step {
        self.pointer = (x, y);
        if let Some(b) = self.button_at(x, y) {
            self.pressed_button = Some(b);
            return Step::Redraw(self.toolbar_rect());
        }
        if self.toolbar_rect().contains(x, y) {
            return Step::Nothing;
        }
        let before = self.marks();
        self.press = Some((x, y));
        self.dragging = false;
        self.lasso.clear();
        if self.mode == Mode::Freeform {
            self.lasso.push((x, y));
        }
        self.redraw(before, false)
    }

    pub fn moved(&mut self, x: i32, y: i32) -> Step {
        let before = self.marks();
        let hot_before = self.hot;
        self.pointer = (x, y);
        self.hot = if self.press.is_some() { None } else { self.button_at(x, y) };
        if let Some((ax, ay)) = self.press {
            if !self.dragging && ((x - ax).abs() >= DRAG_SLOP || (y - ay).abs() >= DRAG_SLOP) {
                self.dragging = true;
            }
            if self.mode == Mode::Freeform {
                let far = self.lasso.last().map(|&(lx, ly)| (lx - x).abs() + (ly - y).abs() >= 2).unwrap_or(true);
                if far {
                    self.lasso.push((x, y));
                }
            }
        }
        let after = self.marks();
        let toolbar_changed = hot_before != self.hot;
        if before == after && !toolbar_changed && self.press.is_none() {
            return Step::Nothing;
        }
        self.redraw(before, toolbar_changed)
    }

    pub fn release(&mut self, x: i32, y: i32) -> Step {
        self.pointer = (x, y);
        if let Some(b) = self.pressed_button.take() {
            if self.button_at(x, y) != Some(b) {
                return Step::Redraw(self.toolbar_rect());
            }
            return match b {
                Button::Close => Step::Cancel,
                Button::Mode(m) => self.set_mode(m),
            };
        }
        let Some((ax, ay)) = self.press.take() else { return Step::Nothing };
        let dragged = self.dragging;
        let before = self.marks_with(Some((ax, ay)), dragged);
        self.dragging = false;
        let lasso = std::mem::take(&mut self.lasso);
        let pick = match self.mode {
            Mode::Rect | Mode::Record => {
                let r = normalize(ax, ay, x, y).intersect(&self.bounds);
                if dragged && r.w >= MIN_SIZE && r.h >= MIN_SIZE {
                    Some(if self.mode == Mode::Rect { Pick::Region(r) } else { Pick::Record(r) })
                } else {
                    None
                }
            }
            Mode::Window | Mode::Scroll => self.window_at(x, y).map(|t| {
                if self.mode == Mode::Window {
                    Pick::Window { hwnd: t.hwnd, rect: t.rect }
                } else {
                    Pick::Scroll { hwnd: t.hwnd, rect: t.rect }
                }
            }),
            Mode::Screen => monitor_at(&self.monitors, x, y).map(|m| Pick::Screen(m.rect)),
            Mode::Freeform => {
                let b = bounds_of(&lasso).intersect(&self.bounds);
                if lasso.len() >= 3 && b.w > MIN_SIZE && b.h > MIN_SIZE {
                    Some(Pick::Freeform { bounds: b, points: lasso })
                } else {
                    None
                }
            }
        };
        match pick {
            Some(p) => Step::Done(p),
            None => self.redraw(before, false),
        }
    }

    fn marks_with(&mut self, press: Option<(i32, i32)>, dragging: bool) -> Rect {
        let (p, d) = (self.press, self.dragging);
        self.press = press;
        self.dragging = dragging;
        let m = self.marks();
        self.press = p;
        self.dragging = d;
        m
    }

    /// A right-click drops the current drag, or cancels the snip when there is none.
    pub fn right_click(&mut self) -> Step {
        if self.press.is_some() {
            let before = self.marks();
            self.press = None;
            self.dragging = false;
            self.lasso.clear();
            return self.redraw(before, false);
        }
        Step::Cancel
    }

    pub fn key(&mut self, k: Key) -> Step {
        match k {
            Key::Escape => Step::Cancel,
            Key::Enter => match self.mode {
                Mode::Screen => Step::Done(Pick::AllScreens(self.bounds)),
                _ => Step::Nothing,
            },
            Key::Tab { back } => {
                let i = Mode::ALL.iter().position(|m| *m == self.mode).unwrap_or(0) as i32;
                let n = Mode::ALL.len() as i32;
                let next = (i + if back { n - 1 } else { 1 }) % n;
                self.set_mode(Mode::ALL[next as usize])
            }
            Key::Digit(d) => match Mode::ALL.get((d as usize).wrapping_sub(1)) {
                Some(m) => self.set_mode(*m),
                None => Step::Nothing,
            },
        }
    }

    pub fn set_mode(&mut self, m: Mode) -> Step {
        self.mode = m;
        self.press = None;
        self.dragging = false;
        self.lasso.clear();
        Step::RedrawAll
    }
}

/// `v` 96-dpi pixels at `scale`, in physical pixels.
pub fn px(v: i32, scale: f64) -> i32 {
    let s = if scale.is_finite() && scale > 0.0 { scale } else { 1.0 };
    (v as f64 * s).round() as i32
}

/// The toolbar: centred near the top of `m`, sized for its DPI.
pub fn toolbar_layout(m: &Monitor) -> Vec<(Button, Rect)> {
    let s = m.scale;
    let h = px(36, s);
    let gap = px(2, s);
    let sep = px(14, s);
    let close = px(40, s);
    let mut items: Vec<(Button, i32)> = Vec::new();
    for mode in Mode::ALL {
        items.push((Button::Mode(mode), px(mode.width(), s)));
    }
    let widths: i32 = items.iter().map(|(_, w)| *w).sum::<i32>() + gap * (items.len() as i32 - 1) + 2 * sep + close;
    let top = m.rect.y + px(18, s);
    let mut x = m.rect.x + (m.rect.w - widths) / 2;
    let mut out = Vec::new();
    for (i, (b, w)) in items.into_iter().enumerate() {
        out.push((b, Rect::new(x, top, w, h)));
        x += w + gap;
        // A gap between Snipping Tool's four modes and Lens's extras.
        if i == 3 {
            x += sep - gap;
        }
    }
    x += sep - gap;
    out.push((Button::Close, Rect::new(x, top, close, h)));
    out
}

pub fn bounds_of(points: &[(i32, i32)]) -> Rect {
    let Some(&(x0, y0)) = points.first() else { return Rect::default() };
    let (mut l, mut t, mut r, mut b) = (x0, y0, x0, y0);
    for &(x, y) in points {
        l = l.min(x);
        t = t.min(y);
        r = r.max(x);
        b = b.max(y);
    }
    Rect::new(l, t, r - l + 1, b - t + 1)
}

/// Which pixels of `bounds` are inside the closed lasso (even-odd rule, sampled at pixel centres).
/// Row-major, `bounds.w × bounds.h`.
pub fn lasso_mask(points: &[(i32, i32)], bounds: &Rect) -> Vec<bool> {
    let (w, h) = (bounds.w.max(0) as usize, bounds.h.max(0) as usize);
    let mut mask = vec![false; w * h];
    if points.len() < 3 || w == 0 || h == 0 {
        return mask;
    }
    let n = points.len();
    let mut xs: Vec<f64> = Vec::new();
    for row in 0..h {
        let cy = bounds.y as f64 + row as f64 + 0.5;
        xs.clear();
        for i in 0..n {
            let (x1, y1) = points[i];
            let (x2, y2) = points[(i + 1) % n];
            let (y1f, y2f) = (y1 as f64 + 0.5, y2 as f64 + 0.5);
            if (y1f <= cy && y2f > cy) || (y2f <= cy && y1f > cy) {
                let t = (cy - y1f) / (y2f - y1f);
                xs.push(x1 as f64 + 0.5 + t * (x2 - x1) as f64);
            }
        }
        xs.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
        for pair in xs.chunks_exact(2) {
            let from = ((pair[0] - bounds.x as f64 - 0.5).ceil().max(0.0)) as usize;
            let to = ((pair[1] - bounds.x as f64 - 0.5).floor().min(w as f64 - 1.0)) as isize;
            if to < from as isize {
                continue;
            }
            for c in from..=to as usize {
                mask[row * w + c] = true;
            }
        }
    }
    mask
}

/// Makes everything outside the lasso transparent white (white for apps that ignore alpha).
pub fn apply_lasso(img: &mut Img, points: &[(i32, i32)], bounds: &Rect) {
    let mask = lasso_mask(points, bounds);
    if mask.len() != (img.w * img.h) as usize {
        return;
    }
    for (i, inside) in mask.iter().enumerate() {
        if !inside {
            img.px[i * 4..i * 4 + 4].copy_from_slice(&[255, 255, 255, 0]);
        }
    }
}

/// "1920 × 1080"
pub fn size_label(r: &Rect) -> String {
    format!("{} \u{00d7} {}", r.w, r.h)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mon(id: &str, x: i32, y: i32, w: i32, h: i32, scale: f64, primary: bool) -> Monitor {
        Monitor { id: id.into(), rect: Rect::new(x, y, w, h), scale, primary }
    }

    /// Campton's layout: a 1440p display at 150 % up and to the left, two 1080p at 100 %.
    fn campton() -> Vec<Monitor> {
        vec![
            mon("a", 0, 0, 1920, 1080, 1.0, true),
            mon("b", 1920, 0, 1920, 1080, 1.0, false),
            mon("c", -2560, -517, 2560, 1440, 1.5, false),
        ]
    }

    fn overlay(mode: Mode) -> Overlay {
        let windows = vec![
            Target { hwnd: 1, rect: Rect::new(100, 100, 400, 300) },
            Target { hwnd: 2, rect: Rect::new(50, 50, 1000, 800) },
        ];
        Overlay::new(mode, campton(), windows, (500, 700))
    }

    #[test]
    fn modes_come_from_settings() {
        assert_eq!(Mode::from_setting("region"), Mode::Rect);
        assert_eq!(Mode::from_setting("last"), Mode::Rect);
        assert_eq!(Mode::from_setting("monitor"), Mode::Screen);
        assert_eq!(Mode::from_setting("all"), Mode::Screen);
        assert_eq!(Mode::from_setting("freeform"), Mode::Freeform);
        assert_eq!(Mode::from_setting("window"), Mode::Window);
        assert_eq!(Mode::from_setting("nonsense"), Mode::Rect);
    }

    #[test]
    fn toolbar_sits_on_the_display_under_the_pointer() {
        let o = Overlay::new(Mode::Rect, campton(), vec![], (-1000, 0));
        assert_eq!(o.home, 2);
        let t = o.toolbar_rect();
        assert!(campton()[2].rect.contains_rect(&t), "{t:?}");
        // 150 %: buttons are 1.5 × taller than at 100 %.
        let h150 = o.toolbar()[0].1.h;
        let o100 = Overlay::new(Mode::Rect, campton(), vec![], (10, 10));
        assert_eq!(o100.home, 0);
        assert_eq!(h150, (o100.toolbar()[0].1.h as f64 * 1.5).round() as i32);
        // Centred.
        let m = campton()[0].rect;
        let t = o100.toolbar_rect();
        assert!(((t.x + t.w / 2) - (m.x + m.w / 2)).abs() <= 2);
    }

    #[test]
    fn pointer_off_every_display_falls_back_to_the_primary() {
        let o = Overlay::new(Mode::Rect, campton(), vec![], (-100, 1300));
        assert_eq!(o.home, 0);
    }

    #[test]
    fn a_drag_snips_a_rectangle() {
        let mut o = overlay(Mode::Rect);
        assert!(matches!(o.press(300, 400), Step::Nothing | Step::Redraw(_)));
        assert!(o.highlight().is_none(), "no mark before the pointer moves");
        assert!(matches!(o.moved(500, 600), Step::Redraw(_)));
        assert_eq!(o.highlight(), Some(Rect::new(300, 400, 201, 201)));
        assert_eq!(o.release(500, 600), Step::Done(Pick::Region(Rect::new(300, 400, 201, 201))));
    }

    #[test]
    fn a_drag_works_backwards_and_across_displays_with_different_scaling() {
        let mut o = overlay(Mode::Rect);
        o.press(100, 100);
        o.moved(-300, -200);
        match o.release(-300, -200) {
            Step::Done(Pick::Region(r)) => assert_eq!(r, Rect::new(-300, -200, 401, 301)),
            s => panic!("{s:?}"),
        }
    }

    #[test]
    fn a_drag_is_clamped_to_the_desktop() {
        let mut o = overlay(Mode::Rect);
        o.press(3800, 1000);
        o.moved(5000, 3000);
        match o.release(5000, 3000) {
            Step::Done(Pick::Region(r)) => {
                assert_eq!(r.right(), 3840);
                assert_eq!(r.bottom(), o.bounds.bottom());
            }
            s => panic!("{s:?}"),
        }
    }

    #[test]
    fn a_click_without_a_drag_snips_nothing() {
        let mut o = overlay(Mode::Rect);
        o.press(300, 400);
        o.moved(301, 401);
        assert!(!matches!(o.release(301, 401), Step::Done(_)));
        assert!(o.highlight().is_none());
    }

    #[test]
    fn window_mode_picks_the_top_most_window() {
        let mut o = overlay(Mode::Window);
        o.moved(200, 200);
        assert_eq!(o.highlight(), Some(Rect::new(100, 100, 400, 300)));
        o.press(200, 200);
        assert_eq!(o.release(200, 200), Step::Done(Pick::Window { hwnd: 1, rect: Rect::new(100, 100, 400, 300) }));
        let mut o = overlay(Mode::Window);
        o.press(900, 700);
        assert_eq!(o.release(900, 700), Step::Done(Pick::Window { hwnd: 2, rect: Rect::new(50, 50, 1000, 800) }));
        let mut o = overlay(Mode::Window);
        o.press(1500, 1000);
        assert!(!matches!(o.release(1500, 1000), Step::Done(_)), "the desktop is not a window");
    }

    #[test]
    fn windows_are_clipped_to_the_desktop() {
        let o = Overlay::new(Mode::Window, campton(), vec![Target { hwnd: 9, rect: Rect::new(3700, 900, 500, 500) }], (0, 0));
        assert_eq!(o.windows[0].rect, Rect::new(3700, 900, 140, 180));
        let o = Overlay::new(Mode::Window, campton(), vec![Target { hwnd: 9, rect: Rect::new(9000, 9000, 50, 50) }], (0, 0));
        assert!(o.windows.is_empty());
    }

    #[test]
    fn full_screen_picks_the_clicked_display_or_all_with_enter() {
        let mut o = overlay(Mode::Screen);
        o.moved(-10, 0);
        assert_eq!(o.highlight(), Some(campton()[2].rect));
        o.press(-10, 0);
        assert_eq!(o.release(-10, 0), Step::Done(Pick::Screen(campton()[2].rect)));
        let mut o = overlay(Mode::Screen);
        assert_eq!(o.key(Key::Enter), Step::Done(Pick::AllScreens(Rect::new(-2560, -517, 6400, 1597))));
    }

    #[test]
    fn freeform_closes_the_lasso() {
        let mut o = overlay(Mode::Freeform);
        o.press(100, 100);
        for (x, y) in [(200, 100), (200, 200), (100, 200)] {
            o.moved(x, y);
        }
        match o.release(100, 200) {
            Step::Done(Pick::Freeform { bounds, points }) => {
                assert_eq!(bounds, Rect::new(100, 100, 101, 101));
                assert_eq!(points.len(), 4);
            }
            s => panic!("{s:?}"),
        }
        // A scribble too small to be a snip.
        let mut o = overlay(Mode::Freeform);
        o.press(100, 100);
        o.moved(101, 101);
        assert!(!matches!(o.release(101, 101), Step::Done(_)));
    }

    #[test]
    fn esc_and_right_click_get_out() {
        let mut o = overlay(Mode::Rect);
        assert_eq!(o.key(Key::Escape), Step::Cancel);
        let mut o = overlay(Mode::Rect);
        o.press(10, 10);
        o.moved(300, 300);
        assert_eq!(o.key(Key::Escape), Step::Cancel, "Esc cancels mid-drag too");
        let mut o = overlay(Mode::Rect);
        o.press(10, 10);
        o.moved(300, 300);
        assert!(matches!(o.right_click(), Step::Redraw(_)), "a right-click first drops the drag");
        assert!(o.highlight().is_none());
        assert_eq!(o.right_click(), Step::Cancel);
    }

    #[test]
    fn the_toolbar_switches_modes_and_closes() {
        let mut o = overlay(Mode::Rect);
        let (b, r) = o.toolbar()[1];
        assert_eq!(b, Button::Mode(Mode::Window));
        let (cx, cy) = (r.x + r.w / 2, r.y + r.h / 2);
        o.press(cx, cy);
        assert_eq!(o.release(cx, cy), Step::RedrawAll);
        assert_eq!(o.mode, Mode::Window);
        // Pressing a button and letting go elsewhere does nothing.
        let (_, r4) = o.toolbar()[3];
        o.press(r4.x + 2, r4.y + 2);
        assert!(matches!(o.release(r4.x - 300, r4.y + 400), Step::Redraw(_)));
        assert_eq!(o.mode, Mode::Window);
        let (b, r) = *o.toolbar().last().unwrap();
        assert_eq!(b, Button::Close);
        o.press(r.x + 3, r.y + 3);
        assert_eq!(o.release(r.x + 3, r.y + 3), Step::Cancel);
    }

    #[test]
    fn a_press_on_the_toolbar_never_starts_a_snip() {
        let mut o = overlay(Mode::Rect);
        let t = o.toolbar_rect();
        o.press(t.x + 1, t.y + 1);
        o.moved(t.x + 200, t.y + 300);
        assert!(!matches!(o.release(t.x + 200, t.y + 300), Step::Done(_)));
    }

    #[test]
    fn keys_switch_modes() {
        let mut o = overlay(Mode::Rect);
        o.key(Key::Digit(4));
        assert_eq!(o.mode, Mode::Freeform);
        o.key(Key::Tab { back: false });
        assert_eq!(o.mode, Mode::Scroll);
        o.key(Key::Tab { back: true });
        o.key(Key::Tab { back: true });
        assert_eq!(o.mode, Mode::Screen);
        assert_eq!(o.key(Key::Digit(9)), Step::Nothing);
        o.key(Key::Digit(6));
        o.key(Key::Tab { back: false });
        assert_eq!(o.mode, Mode::Rect, "wraps around");
    }

    #[test]
    fn record_and_scroll_hand_back_their_area() {
        let mut o = overlay(Mode::Record);
        o.press(0, 0);
        o.moved(100, 50);
        assert_eq!(o.release(100, 50), Step::Done(Pick::Record(Rect::new(0, 0, 101, 51))));
        let mut o = overlay(Mode::Scroll);
        o.press(150, 150);
        assert_eq!(o.release(150, 150), Step::Done(Pick::Scroll { hwnd: 1, rect: Rect::new(100, 100, 400, 300) }));
    }

    #[test]
    fn redraws_cover_the_old_and_new_marks() {
        let mut o = overlay(Mode::Rect);
        o.press(100, 100);
        o.moved(400, 400);
        let first = o.highlight().unwrap();
        match o.moved(200, 200) {
            Step::Redraw(r) => assert!(r.contains_rect(&first), "the old, bigger mark is repainted"),
            s => panic!("{s:?}"),
        }
        // Hovering empty desktop in Rect mode repaints nothing.
        let mut o = overlay(Mode::Rect);
        assert_eq!(o.moved(1500, 900), Step::Nothing);
    }

    #[test]
    fn lasso_mask_fills_the_inside_only() {
        // A square from (0,0) to (10,10).
        let pts = vec![(0, 0), (10, 0), (10, 10), (0, 10)];
        let b = bounds_of(&pts);
        let m = lasso_mask(&pts, &b);
        let at = |x: usize, y: usize| m[y * b.w as usize + x];
        assert!(at(5, 5));
        assert!(at(0, 0));
        assert!(at(10, 5), "the lasso's own pixels are part of the snip");
        // A triangle: the bottom-left corner is in, the top-right corner is out.
        let tri = vec![(0, 0), (20, 20), (0, 20)];
        let b = bounds_of(&tri);
        let m = lasso_mask(&tri, &b);
        let at = |x: usize, y: usize| m[y * b.w as usize + x];
        assert!(at(1, 19));
        assert!(!at(19, 1));
        assert!(lasso_mask(&[(0, 0), (5, 5)], &Rect::new(0, 0, 6, 6)).iter().all(|v| !v));
    }

    #[test]
    fn apply_lasso_clears_the_outside() {
        let tri = vec![(0, 0), (9, 9), (0, 9)];
        let b = bounds_of(&tri);
        let mut img = Img { w: b.w as u32, h: b.h as u32, px: vec![10; (b.w * b.h * 4) as usize] };
        apply_lasso(&mut img, &tri, &b);
        let px = |x: u32, y: u32| &img.px[((y * img.w + x) * 4) as usize..((y * img.w + x) * 4 + 4) as usize];
        assert_eq!(px(9, 0), &[255, 255, 255, 0]);
        assert_eq!(px(1, 8), &[10, 10, 10, 10]);
    }

    #[test]
    fn size_label_reads_naturally() {
        assert_eq!(size_label(&Rect::new(0, 0, 1920, 1080)), "1920 \u{00d7} 1080");
    }
}
