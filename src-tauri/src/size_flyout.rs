//! Hold to size (docs/plans/window-size-flyout.md, phase 1): press and hold, or right-click, the
//! green (maximise) dot that Lens draws on a window, and a flyout offers every way to size and
//! place that window. A plain click still maximises, exactly as fast as before.
//!
//! This file holds the platform-free parts, unit-tested on any OS:
//! - [`Press`]: the hold rules (300 ms, cancelled by moving more than 6 px);
//! - [`LAYOUTS`] and [`exact_rect`]: what the flyout offers and where each choice lands;
//! - [`parse_target`]: the one string format the flyout, Command and voice share.
//!
//! The caption engine (`win_caption_engine.rs`) detects the hold; `commands/size_flyout.rs`
//! opens the window and applies a choice through `magic::win::window_action`.

use crate::win_tiler::TileRect;
use serde::Serialize;

/// How long the green dot must be held before the flyout opens.
pub const HOLD_MS: u32 = 300;
/// Moving further than this while pressed turns the hold back into a plain click.
pub const HOLD_SLOP_PX: i32 = 6;

/// A press on the green dot, in the overlay's client pixels.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Press {
    pub x: i32,
    pub y: i32,
    /// The hold already opened the flyout: the release must not also maximise.
    pub consumed: bool,
}

impl Press {
    pub fn new(x: i32, y: i32) -> Self {
        Press { x, y, consumed: false }
    }
    /// True when the pointer has moved far enough that this is no longer a hold.
    pub fn moved_away(&self, x: i32, y: i32) -> bool {
        (x - self.x).abs() > HOLD_SLOP_PX || (y - self.y).abs() > HOLD_SLOP_PX
    }
}

/// What a release does.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Release {
    /// The usual click (maximise / restore).
    Click,
    /// The flyout already opened; swallow the release.
    Swallow,
    /// Let go outside the dot: nothing.
    Cancel,
}

/// Pure: what releasing at `x` (overlay client px, `width` wide) means for `press`.
pub fn release(press: Option<Press>, x: i32, width: i32) -> Release {
    match press {
        Some(p) if p.consumed => Release::Swallow,
        _ if x < 0 || x >= width => Release::Cancel,
        _ => Release::Click,
    }
}

/// One choice in the flyout's layouts grid.
#[derive(Debug, Clone, Copy, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Layout {
    /// `win_tiler::snap_rect` slot.
    pub id: &'static str,
    pub label: &'static str,
    /// Fractions of the work area for the miniature: x, y, w, h.
    pub frac: [f64; 4],
}

pub const LAYOUTS: [Layout; 15] = [
    Layout { id: "left", label: "Left half", frac: [0.0, 0.0, 0.5, 1.0] },
    Layout { id: "right", label: "Right half", frac: [0.5, 0.0, 0.5, 1.0] },
    Layout { id: "top", label: "Top half", frac: [0.0, 0.0, 1.0, 0.5] },
    Layout { id: "bottom", label: "Bottom half", frac: [0.0, 0.5, 1.0, 0.5] },
    Layout { id: "left-third", label: "Left third", frac: [0.0, 0.0, 1.0 / 3.0, 1.0] },
    Layout { id: "center-third", label: "Middle third", frac: [1.0 / 3.0, 0.0, 1.0 / 3.0, 1.0] },
    Layout { id: "right-third", label: "Right third", frac: [2.0 / 3.0, 0.0, 1.0 / 3.0, 1.0] },
    Layout { id: "left-two-thirds", label: "Left two thirds", frac: [0.0, 0.0, 2.0 / 3.0, 1.0] },
    Layout { id: "right-two-thirds", label: "Right two thirds", frac: [1.0 / 3.0, 0.0, 2.0 / 3.0, 1.0] },
    Layout { id: "top-left", label: "Top left quarter", frac: [0.0, 0.0, 0.5, 0.5] },
    Layout { id: "top-right", label: "Top right quarter", frac: [0.5, 0.0, 0.5, 0.5] },
    Layout { id: "bottom-left", label: "Bottom left quarter", frac: [0.0, 0.5, 0.5, 0.5] },
    Layout { id: "bottom-right", label: "Bottom right quarter", frac: [0.5, 0.5, 0.5, 0.5] },
    Layout { id: "center", label: "Centred", frac: [1.0 / 6.0, 0.1, 2.0 / 3.0, 0.8] },
    Layout { id: "maximize", label: "Almost maximised", frac: [0.0, 0.0, 1.0, 1.0] },
];

/// Exact sizes offered as chips (visible window, physical px).
pub const SIZES: [(i32, i32); 3] = [(1280, 720), (1600, 900), (1920, 1080)];

/// A `w × h` window centred in `work`, shrunk to fit. `None` for sizes too small to be useful.
pub fn exact_rect(w: i32, h: i32, work: TileRect) -> Option<TileRect> {
    if w < 200 || h < 150 {
        return None;
    }
    let w = w.min(work.w);
    let h = h.min(work.h);
    Some(TileRect { x: work.x + (work.w - w) / 2, y: work.y + (work.h - h) / 2, w, h })
}

/// What the flyout asked for.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Target {
    /// A `snap_rect` slot.
    Layout(String),
    /// Exact size (physical px), centred on the window's monitor.
    Size(i32, i32),
    /// Monitor number, 1-based, as the flyout lists them.
    Monitor(usize),
    Maximize,
    Restore,
    Minimize,
    /// Windows' own snap layouts (Win+Z).
    WindowsSnap,
}

/// `"layout:left-third"`, `"size:1280x720"`, `"monitor:2"`, `"maximize"`, `"restore"`,
/// `"minimize"`, `"windows-snap"`.
pub fn parse_target(s: &str) -> Result<Target, String> {
    let s = s.trim();
    let (verb, arg) = s.split_once(':').unwrap_or((s, ""));
    match verb {
        "layout" if LAYOUTS.iter().any(|l| l.id == arg) => Ok(Target::Layout(arg.to_string())),
        "size" => {
            let (w, h) = arg.split_once(['x', 'X', '×']).ok_or("Give a size like 1280x720.")?;
            let w: i32 = w.trim().parse().map_err(|_| "That width isn't a number.".to_string())?;
            let h: i32 = h.trim().parse().map_err(|_| "That height isn't a number.".to_string())?;
            if !(200..=16384).contains(&w) || !(150..=16384).contains(&h) {
                return Err("Pick a size between 200 × 150 and 16384 × 16384.".into());
            }
            Ok(Target::Size(w, h))
        }
        "monitor" => arg.parse::<usize>().ok().filter(|n| *n >= 1 && *n <= 16).map(Target::Monitor).ok_or_else(|| "Pick a monitor by number.".into()),
        "maximize" => Ok(Target::Maximize),
        "restore" => Ok(Target::Restore),
        "minimize" => Ok(Target::Minimize),
        "windows-snap" => Ok(Target::WindowsSnap),
        _ => Err(format!("Lens doesn't know the size \"{}\".", s.chars().take(40).collect::<String>())),
    }
}

/// Where the flyout card goes: below-right of the dot, flipped to stay inside `work`.
/// All physical px. Returns (x, y).
pub fn card_position(dot_x: i32, dot_y: i32, card_w: i32, card_h: i32, work: TileRect) -> (i32, i32) {
    let mut x = dot_x - card_w / 2;
    let mut y = dot_y + 14;
    if y + card_h > work.y + work.h {
        y = dot_y - 14 - card_h;
    }
    x = x.clamp(work.x + 8, (work.x + work.w - card_w - 8).max(work.x + 8));
    y = y.clamp(work.y + 8, (work.y + work.h - card_h - 8).max(work.y + 8));
    (x, y)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::win_tiler::snap_rect;

    const WORK: TileRect = TileRect { x: 0, y: 40, w: 1920, h: 1000 };

    #[test]
    fn a_short_press_is_a_click_and_a_hold_swallows_the_release() {
        let p = Press::new(10, 10);
        assert_eq!(release(Some(p), 12, 60), Release::Click);
        assert_eq!(release(Some(Press { consumed: true, ..p }), 12, 60), Release::Swallow);
        assert_eq!(release(Some(p), 80, 60), Release::Cancel, "let go outside the dot");
        assert_eq!(release(None, 12, 60), Release::Click);
        assert!(!p.moved_away(14, 12));
        assert!(p.moved_away(17, 10));
    }

    #[test]
    fn every_layout_lands_inside_the_work_area() {
        for l in LAYOUTS {
            let r = snap_rect(l.id, WORK, 8).unwrap_or_else(|| panic!("{} is not a snap slot", l.id));
            assert!(r.x >= WORK.x && r.y >= WORK.y && r.x + r.w <= WORK.x + WORK.w && r.y + r.h <= WORK.y + WORK.h, "{}", l.id);
            // The miniature roughly matches where it lands.
            let fx = (r.x - WORK.x) as f64 / WORK.w as f64;
            assert!((fx - l.frac[0]).abs() < 0.03, "{} x {} vs {}", l.id, fx, l.frac[0]);
        }
    }

    #[test]
    fn thirds_tile_without_overlap() {
        let a = snap_rect("left-third", WORK, 8).unwrap();
        let b = snap_rect("center-third", WORK, 8).unwrap();
        let c = snap_rect("right-third", WORK, 8).unwrap();
        assert_eq!(a.x + a.w + 8, b.x);
        assert_eq!(b.x + b.w + 8, c.x);
        assert_eq!(c.x + c.w, WORK.x + WORK.w - 8);
        let two = snap_rect("left-two-thirds", WORK, 8).unwrap();
        assert_eq!(two.x + two.w, b.x + b.w);
        let rtwo = snap_rect("right-two-thirds", WORK, 8).unwrap();
        assert_eq!((rtwo.x, rtwo.x + rtwo.w), (b.x, c.x + c.w));
    }

    #[test]
    fn exact_sizes_centre_and_shrink_to_fit() {
        let r = exact_rect(1280, 720, WORK).unwrap();
        assert_eq!((r.w, r.h, r.x, r.y), (1280, 720, 320, 40 + 140));
        let big = exact_rect(2560, 1440, WORK).unwrap();
        assert_eq!((big.w, big.h, big.x, big.y), (1920, 1000, 0, 40));
        assert!(exact_rect(100, 100, WORK).is_none());
    }

    #[test]
    fn targets_parse_and_refuse_nonsense() {
        assert_eq!(parse_target("layout:left-third"), Ok(Target::Layout("left-third".into())));
        assert_eq!(parse_target("size:1920x1080"), Ok(Target::Size(1920, 1080)));
        assert_eq!(parse_target("size:1600×900"), Ok(Target::Size(1600, 900)));
        assert_eq!(parse_target("monitor:2"), Ok(Target::Monitor(2)));
        assert_eq!(parse_target("maximize"), Ok(Target::Maximize));
        assert!(parse_target("layout:nowhere").is_err());
        assert!(parse_target("size:10x10").is_err());
        assert!(parse_target("monitor:0").is_err());
        assert!(parse_target("rm -rf").is_err());
    }

    #[test]
    fn the_card_stays_on_screen() {
        assert_eq!(card_position(960, 60, 340, 360, WORK), (790, 74));
        // Near the bottom it flips above the dot.
        assert_eq!(card_position(960, 1020, 340, 360, WORK), (790, 1020 - 14 - 360));
        // Near the right edge it slides left.
        assert_eq!(card_position(1910, 60, 340, 360, WORK).0, 1920 - 340 - 8);
    }
}
