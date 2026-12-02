//! Pure planning for "Keep desktop icons clear of the Dock and Top Bar" (no Windows calls here,
//! so every rule is unit-tested on any OS).
//!
//! The planner gets the desktop icons where Explorer has them, the displays (their work areas,
//! physical px) and the bars on screen, and answers which icons to move and where. The rules:
//!
//! - Only an icon a bar really covers moves (at least `COVER` of its grid cell under a bar).
//! - It moves to the nearest free grid cell on its own display, never to another display, never
//!   on top of another icon and never under a bar. Same column first, so a column keeps reading
//!   top to bottom.
//! - Every move is written down (`Journal`). When the bar that covered it goes away or moves, or
//!   the feature is turned off, or Lens exits, the icon goes back where the person had it, but
//!   only if it is still where Lens put it and its old cell is free. An icon the person moved
//!   since is theirs: Lens forgets it.
//! - An icon the person puts back under a bar after Lens moved it is left alone there.
//! - No free cell (a packed desktop): the icon stays and is reported as stuck; nothing is ever
//!   stacked or pushed off screen.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;

/// x, y, w, h in physical screen px.
pub type Rect = (i32, i32, i32, i32);
pub type Pt = (i32, i32);

/// Share of a grid cell a bar must cover before the icon in it counts as covered.
pub const COVER: f64 = 0.15;
/// Share of a cell another icon may overlap before the cell counts as taken.
const TAKEN: f64 = 0.25;
/// Two positions this close (px, each axis) are the same place.
pub const SAME: i32 = 4;

/// One desktop icon: a stable key (its parsing name) and its top-left on screen.
#[derive(Debug, Clone, PartialEq)]
pub struct Icon {
    pub key: String,
    pub at: Pt,
}

/// One display as the planner sees it: the area icons may use (the work area) and the icon grid
/// pitch Explorer uses there (physical px), used when the icons on it don't show the pitch.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Display {
    pub area: Rect,
    pub pitch: Pt,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Moved {
    pub key: String,
    /// Where the person had it.
    pub from: Pt,
    /// Where Lens put it.
    pub to: Pt,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Journal {
    #[serde(default)]
    pub moved: Vec<Moved>,
    /// Icons the person put back under a bar after Lens moved them, and where.
    #[serde(default)]
    pub left_alone: Vec<(String, Pt)>,
}

#[derive(Debug, Clone, Default, PartialEq)]
pub struct Plan {
    /// Icon key and its new top-left on screen, in the order to apply.
    pub moves: Vec<(String, Pt)>,
    pub journal: Journal,
    /// Covered icons with no free cell on their display.
    pub stuck: Vec<String>,
    /// How many of `moves` put an icon back where the person had it.
    pub put_back: usize,
}

fn same(a: Pt, b: Pt) -> bool {
    (a.0 - b.0).abs() <= SAME && (a.1 - b.1).abs() <= SAME
}

fn overlap(a: Rect, b: Rect) -> i64 {
    let w = (a.0 + a.2).min(b.0 + b.2) - a.0.max(b.0);
    let h = (a.1 + a.3).min(b.1 + b.3) - a.1.max(b.1);
    if w <= 0 || h <= 0 {
        0
    } else {
        w as i64 * h as i64
    }
}

fn contains(r: Rect, p: Pt) -> bool {
    p.0 >= r.0 && p.0 < r.0 + r.2 && p.1 >= r.1 && p.1 < r.1 + r.3
}

/// The most common value, ties to the smallest (deterministic).
fn mode(values: impl Iterator<Item = i32>) -> Option<i32> {
    let mut counts: HashMap<i32, usize> = HashMap::new();
    for v in values {
        *counts.entry(v).or_default() += 1;
    }
    counts.into_iter().max_by(|a, b| a.1.cmp(&b.1).then(b.0.cmp(&a.0))).map(|(v, _)| v)
}

/// Grid pitch along one axis from icon coordinates: the most common gap between neighbouring
/// columns (or rows) that is near the expected pitch. Desktops at another scaling than the main
/// display use another pitch, so it is read from the icons first.
pub fn infer_pitch(values: &[i32], fallback: i32) -> i32 {
    let mut v: Vec<i32> = values.to_vec();
    v.sort_unstable();
    v.dedup_by(|a, b| (*a - *b).abs() <= 2);
    let lo = (fallback as f64 * 0.6) as i32;
    let hi = (fallback as f64 * 1.8) as i32;
    let gaps = v.windows(2).map(|w| w[1] - w[0]).filter(|g| *g >= lo && *g <= hi);
    mode(gaps).filter(|p| *p > 0).unwrap_or(fallback.max(1))
}

/// The grid on one display: its origin (any cell's top-left) and pitch.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Grid {
    pub origin: Pt,
    pub pitch: Pt,
}

pub fn grid_for(d: &Display, icons_here: &[Pt]) -> Grid {
    let xs: Vec<i32> = icons_here.iter().map(|p| p.0).collect();
    let ys: Vec<i32> = icons_here.iter().map(|p| p.1).collect();
    let pitch = (infer_pitch(&xs, d.pitch.0), infer_pitch(&ys, d.pitch.1));
    let ox = mode(xs.iter().map(|x| (x - d.area.0).rem_euclid(pitch.0))).unwrap_or(0);
    let oy = mode(ys.iter().map(|y| (y - d.area.1).rem_euclid(pitch.1))).unwrap_or(0);
    Grid { origin: (d.area.0 + ox, d.area.1 + oy), pitch }
}

struct World<'a> {
    displays: &'a [Display],
    grids: Vec<Grid>,
    blocks: &'a [Rect],
    pos: HashMap<String, Pt>,
}

impl World<'_> {
    fn display_of(&self, p: Pt) -> Option<usize> {
        // By the cell's centre, using each display's own pitch.
        self.displays.iter().position(|d| contains(d.area, (p.0 + d.pitch.0 / 2, p.1 + d.pitch.1 / 2)))
    }

    fn cell(&self, p: Pt) -> Rect {
        let pitch = self.display_of(p).map(|i| self.grids[i].pitch).unwrap_or(self.displays.first().map(|d| d.pitch).unwrap_or((76, 96)));
        (p.0, p.1, pitch.0, pitch.1)
    }

    fn covered(&self, p: Pt) -> bool {
        let c = self.cell(p);
        let area = c.2 as i64 * c.3 as i64;
        area > 0 && self.blocks.iter().any(|b| overlap(c, *b) as f64 >= area as f64 * COVER)
    }

    /// No bar touches it and no other icon (but `except`) sits on it.
    fn free(&self, p: Pt, except: &str) -> bool {
        let c = self.cell(p);
        let area = (c.2 as i64 * c.3 as i64) as f64;
        if self.blocks.iter().any(|b| overlap(c, *b) > 0) {
            return false;
        }
        !self.pos.iter().any(|(k, q)| k != except && overlap(c, self.cell(*q)) as f64 > area * TAKEN)
    }

    /// The nearest free cell on the icon's own display, same column first.
    fn nearest_free(&self, key: &str, at: Pt) -> Option<Pt> {
        let i = self.display_of(at)?;
        let (d, g) = (self.displays[i], self.grids[i]);
        let (px, py) = g.pitch;
        // Cell columns and rows that lie wholly inside the display's area.
        let first = |o: i32, lo: i32, p: i32| o - ((o - lo).div_euclid(p)) * p;
        let x0 = first(g.origin.0, d.area.0, px);
        let y0 = first(g.origin.1, d.area.1, py);
        let mut best: Option<((i64, i32, i32, i32), Pt)> = None;
        let mut y = y0;
        while y + py <= d.area.1 + d.area.3 {
            let mut x = x0;
            while x + px <= d.area.0 + d.area.2 {
                let (dx, dy) = ((x - at.0) as i64, (y - at.1) as i64);
                let rank = (dx * dx + dy * dy, dx.unsigned_abs() as i32, y, x);
                if best.map(|(r, _)| rank < r).unwrap_or(true) && self.free((x, y), key) {
                    best = Some((rank, (x, y)));
                }
                x += px;
            }
            y += py;
        }
        best.map(|(_, p)| p)
    }
}

/// Plans one pass. `on` false puts back everything Lens moved (turned off, or exiting).
pub fn plan(displays: &[Display], blocks: &[Rect], icons: &[Icon], journal: &Journal, on: bool) -> Plan {
    // Off (or exiting): the person wants their own layout back, bars or not.
    let blocks: &[Rect] = if on { blocks } else { &[] };
    let pos: HashMap<String, Pt> = icons.iter().map(|i| (i.key.clone(), i.at)).collect();
    let grids = displays
        .iter()
        .map(|d| {
            let here: Vec<Pt> = icons.iter().map(|i| i.at).filter(|p| contains(d.area, (p.0 + d.pitch.0 / 2, p.1 + d.pitch.1 / 2))).collect();
            grid_for(d, &here)
        })
        .collect();
    let mut w = World { displays, grids, blocks, pos };
    let mut out = Plan::default();
    let mut keep: Vec<Moved> = Vec::new();

    // 1. What Lens moved before.
    for m in &journal.moved {
        let Some(cur) = w.pos.get(&m.key).copied() else { continue }; // gone from the desktop
        if same(cur, m.from) {
            continue; // already back (Explorer restarted, or the person put it back)
        }
        if !same(cur, m.to) {
            // The person moved it since: theirs now. Under a bar on purpose: leave it there.
            if w.covered(cur) {
                out.journal.left_alone.push((m.key.clone(), cur));
            }
            continue;
        }
        let back_ok = !w.covered(m.from) && w.free(m.from, &m.key) && w.display_of(m.from).is_some();
        if back_ok {
            out.moves.push((m.key.clone(), m.from));
            out.put_back += 1;
            w.pos.insert(m.key.clone(), m.from);
        } else if on {
            keep.push(m.clone()); // its old cell is still covered or taken: it stays clear
        }
        // Off, and its old cell is taken or still covered: it stays where Lens put it and Lens
        // stops tracking it (the person's desktop is never shuffled further).
    }
    for (k, p) in &journal.left_alone {
        if on && w.pos.get(k).map(|q| same(*q, *p)).unwrap_or(false) && !out.journal.left_alone.iter().any(|(k2, _)| k2 == k) {
            out.journal.left_alone.push((k.clone(), *p));
        }
    }
    if !on {
        out.journal.left_alone.clear();
        return out;
    }

    // 2. Icons a bar covers now.
    let mut covered: Vec<Icon> = icons
        .iter()
        .filter(|i| {
            !keep.iter().any(|m| m.key == i.key)
                && !out.journal.left_alone.iter().any(|(k, _)| *k == i.key)
                && !out.moves.iter().any(|(k, _)| *k == i.key)
                && w.covered(i.at)
        })
        .cloned()
        .collect();
    covered.sort_by_key(|i| (w.display_of(i.at), i.at.0, i.at.1, i.key.clone()));
    for i in covered {
        match w.nearest_free(&i.key, i.at) {
            Some(to) => {
                out.moves.push((i.key.clone(), to));
                keep.push(Moved { key: i.key.clone(), from: i.at, to });
                w.pos.insert(i.key.clone(), to);
            }
            None => out.stuck.push(i.key.clone()),
        }
    }
    out.journal.moved = keep;
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    const P: Pt = (76, 96);

    fn icon(k: &str, c: i32, r: i32) -> Icon {
        Icon { key: k.into(), at: (4 + c * P.0, 2 + r * P.1) }
    }
    fn main_display() -> Display {
        Display { area: (0, 0, 1920, 1080), pitch: P }
    }
    /// A bottom Dock pill covering the middle of the bottom row (rows 0..=10 fit 1080 px).
    fn dock() -> Rect {
        (600, 1080 - 70, 720, 64)
    }
    fn top_bar() -> Rect {
        (0, 0, 1920, 32)
    }

    #[test]
    fn only_covered_icons_move_and_they_go_to_the_nearest_free_cell_in_their_column() {
        let icons = vec![icon("a", 0, 0), icon("under", 10, 10), icon("b", 1, 1)];
        // Row 10 of 11 sits at y = 962..1058: the Dock (1010..1074) covers half of it.
        let p = plan(&[main_display()], &[dock()], &icons, &Journal::default(), true);
        assert_eq!(p.moves, vec![("under".to_string(), (4 + 10 * 76, 2 + 9 * 96))]);
        assert_eq!(p.journal.moved.len(), 1);
        assert!(p.stuck.is_empty());
    }

    #[test]
    fn a_top_bar_over_the_first_row_pushes_those_icons_down_without_stacking() {
        let icons = vec![icon("a", 0, 0), icon("b", 0, 1), icon("c", 1, 0)];
        let p = plan(&[main_display()], &[top_bar()], &icons, &Journal::default(), true);
        let to: HashMap<_, _> = p.moves.iter().cloned().collect();
        assert_eq!(to.len(), 2, "a and c are covered: {:?}", p.moves);
        // "b" stays, so "a" may not land on it.
        assert_ne!(to["a"], icon("b", 0, 1).at);
        let mut spots: Vec<Pt> = to.values().copied().chain([icon("b", 0, 1).at]).collect();
        spots.sort();
        spots.dedup();
        assert_eq!(spots.len(), 3, "two icons on one spot: {:?}", p.moves);
        for (_, at) in &p.moves {
            assert!(at.1 >= 32, "moved under the bar: {at:?}");
        }
    }

    #[test]
    fn a_packed_desktop_moves_nothing_and_reports_the_stuck_icons() {
        let mut icons = vec![];
        for c in 0..25 {
            for r in 0..11 {
                icons.push(icon(&format!("{c}-{r}"), c, r));
            }
        }
        let p = plan(&[main_display()], &[dock()], &icons, &Journal::default(), true);
        assert!(p.moves.is_empty());
        assert!(!p.stuck.is_empty());
        assert!(p.journal.moved.is_empty());
    }

    #[test]
    fn turning_it_off_puts_every_icon_back() {
        let icons = vec![icon("under", 10, 10)];
        let p1 = plan(&[main_display()], &[dock()], &icons, &Journal::default(), true);
        let moved: Vec<Icon> = p1.moves.iter().map(|(k, at)| Icon { key: k.clone(), at: *at }).collect();
        let p2 = plan(&[main_display()], &[dock()], &moved, &p1.journal, false);
        assert_eq!(p2.moves, vec![("under".to_string(), icon("under", 10, 10).at)]);
        assert_eq!(p2.put_back, 1);
        assert!(p2.journal.moved.is_empty());
    }

    #[test]
    fn when_the_dock_moves_away_the_icon_goes_home() {
        let icons = vec![icon("under", 10, 10)];
        let p1 = plan(&[main_display()], &[dock()], &icons, &Journal::default(), true);
        let now: Vec<Icon> = p1.moves.iter().map(|(k, at)| Icon { key: k.clone(), at: *at }).collect();
        // The Dock moved to the left edge.
        let left = (0, 300, 70, 480);
        let p2 = plan(&[main_display()], &[left], &now, &p1.journal, true);
        assert_eq!(p2.moves, vec![("under".to_string(), icon("under", 10, 10).at)]);
        assert!(p2.journal.moved.is_empty());
        // Planning again changes nothing (no ping-pong).
        let p3 = plan(&[main_display()], &[left], &[icon("under", 10, 10)], &p2.journal, true);
        assert!(p3.moves.is_empty());
    }

    #[test]
    fn a_stable_layout_plans_nothing_the_second_time() {
        let icons = vec![icon("under", 10, 10), icon("x", 3, 10)];
        let p1 = plan(&[main_display()], &[dock()], &icons, &Journal::default(), true);
        let now: Vec<Icon> = icons
            .iter()
            .map(|i| Icon { key: i.key.clone(), at: p1.moves.iter().find(|(k, _)| *k == i.key).map(|m| m.1).unwrap_or(i.at) })
            .collect();
        let p2 = plan(&[main_display()], &[dock()], &now, &p1.journal, true);
        assert!(p2.moves.is_empty(), "{:?}", p2.moves);
        assert_eq!(p2.journal, p1.journal);
    }

    #[test]
    fn an_icon_the_person_moved_since_is_theirs() {
        let icons = vec![icon("under", 10, 10)];
        let p1 = plan(&[main_display()], &[dock()], &icons, &Journal::default(), true);
        // The person drags it somewhere else entirely.
        let p2 = plan(&[main_display()], &[dock()], &[icon("under", 2, 3)], &p1.journal, false);
        assert!(p2.moves.is_empty());
        assert!(p2.journal.moved.is_empty());
    }

    #[test]
    fn an_icon_put_back_under_the_dock_on_purpose_is_left_there() {
        let icons = vec![icon("under", 10, 10)];
        let p1 = plan(&[main_display()], &[dock()], &icons, &Journal::default(), true);
        let mine = icon("under", 11, 10); // dragged back under the Dock, one cell over
        let p2 = plan(&[main_display()], &[dock()], &[mine.clone()], &p1.journal, true);
        assert!(p2.moves.is_empty());
        assert_eq!(p2.journal.left_alone, vec![("under".to_string(), mine.at)]);
        // And stays left alone on the next pass.
        let p3 = plan(&[main_display()], &[dock()], &[mine.clone()], &p2.journal, true);
        assert!(p3.moves.is_empty());
    }

    #[test]
    fn going_back_never_lands_on_an_icon_that_took_the_old_spot() {
        let icons = vec![icon("under", 10, 10)];
        let p1 = plan(&[main_display()], &[dock()], &icons, &Journal::default(), true);
        let now = vec![Icon { key: "under".into(), at: p1.moves[0].1 }, icon("new", 10, 10)];
        let p2 = plan(&[main_display()], &[], &now, &p1.journal, false);
        assert!(p2.moves.is_empty());
    }

    #[test]
    fn three_displays_with_mixed_scaling_stay_on_their_own_display() {
        // Left display up and to the left (negative coordinates, 100 %), main, and a 150 % one.
        let left = Display { area: (-2560, -517, 2560, 1440), pitch: (76, 96) };
        let main = main_display();
        let right = Display { area: (1920, 0, 2880, 1620), pitch: (114, 144) };
        let r_icon = |k: &str, c: i32, r: i32| Icon { key: k.into(), at: (1920 + 6 + c * 114, 3 + r * 144) };
        let l_icon = |k: &str, c: i32, r: i32| Icon { key: k.into(), at: (-2560 + 4 + c * 76, -517 + 2 + r * 96) };
        // The 150 % display's Dock covers its bottom row (row 10 at y = 1443..1587).
        let right_dock = (1920 + 900, 1620 - 105, 1080, 96);
        let left_bar = (-2560, -517, 2560, 32);
        let icons = vec![r_icon("r-under", 10, 10), r_icon("r-other", 0, 0), l_icon("l-top", 3, 0), l_icon("l-other", 0, 1)];
        let p = plan(&[left, main, right], &[right_dock, left_bar, dock()], &icons, &Journal::default(), true);
        let to: HashMap<_, _> = p.moves.iter().cloned().collect();
        assert_eq!(to["r-under"], (1920 + 6 + 10 * 114, 3 + 9 * 144), "150 % grid, same column, one row up");
        let lt = to["l-top"];
        assert!(contains(left.area, lt) && lt.1 >= -517 + 32, "{lt:?}");
        assert_eq!((lt.0 - (-2560 + 4)) % 76, 0, "on the left display's grid");
    }

    #[test]
    fn pitch_is_read_from_the_icons_and_falls_back_when_there_are_too_few() {
        assert_eq!(infer_pitch(&[4, 80, 156, 232, 80, 4], 70), 76);
        assert_eq!(infer_pitch(&[10], 76), 76);
        assert_eq!(infer_pitch(&[6, 120, 234], 76), 114);
    }

    #[test]
    fn the_journal_round_trips_as_json() {
        let j = Journal { moved: vec![Moved { key: "C:\\Users\\a\\Desktop\\x.lnk".into(), from: (1, 2), to: (3, 4) }], left_alone: vec![("k".into(), (5, 6))] };
        let s = serde_json::to_string(&j).unwrap();
        assert_eq!(serde_json::from_str::<Journal>(&s).unwrap(), j);
        assert_eq!(serde_json::from_str::<Journal>("{}").unwrap(), Journal::default());
    }
}
