//! Pixels for the window-button overlay that Lens lays over other apps' caption buttons
//! (`win_caption_engine.rs`). Pure and platform-free so every rule that decides whether the
//! overlay blends into the title bar is unit-tested on any machine (docs/WINDOW_STYLING.md).
//!
//! Blend rule: the overlay is opaque (it has to hide the native buttons underneath), so every
//! pixel that is not part of a button must be exactly the title bar's own colour on that row.
//! The colour is sampled per row from the strip just left of the overlay, so vertical gradients,
//! tab strips and a caption that is shorter than the overlay still line up row by row.
//!
//! Colours here are 0x00RRGGBB.
#![cfg_attr(not(windows), allow(dead_code))]

/// Size of the overlay at 96 DPI: three 46 px Windows caption buttons by a 31 px caption.
pub const BASE_W: i32 = 138;
pub const BASE_H: i32 = 31;
/// The least alpha any overlay pixel gets, so the whole overlay catches the mouse (see `render`).
pub const MIN_HIT_ALPHA: u8 = 1;

/// `WM_NCHITTEST` results for caption buttons.
pub const HT_MINBUTTON: u32 = 8;
pub const HT_MAXBUTTON: u32 = 9;
pub const HT_CLOSE: u32 = 20;
pub const HT_HELP: u32 = 21;

fn is_button_hit(code: u32) -> bool {
    matches!(code, HT_MINBUTTON | HT_MAXBUTTON | HT_CLOSE | HT_HELP)
}

/// The caption buttons' size (physical px: width from the window's right edge, height from its
/// top edge), found by asking the window what is under a few points (`hit(x, y)` returns the
/// `WM_NCHITTEST` code for a screen point). Covering exactly this area keeps every native button
/// under Lens's dots, whatever the app's caption height (Explorer's tab row, Notepad, Office) or
/// scale. `None` when the app doesn't report caption buttons (it draws its own) or the result
/// doesn't look like caption buttons; the caller falls back to the standard size.
pub fn probe_caption_buttons(mut hit: impl FnMut(i32, i32) -> u32, right: i32, top: i32, scale: f32) -> Option<(i32, i32)> {
    let s = scale.max(1.0);
    let px = |v: f32| (v * s).round() as i32;
    let step = px(4.0).max(1);
    // The Close button's column, a little in from the right edge.
    let cx = right - px(10.0);
    let mut y0 = None;
    let mut y = top;
    while y <= top + px(14.0) {
        if hit(cx, y) == HT_CLOSE {
            y0 = Some(y);
            break;
        }
        y += 1;
    }
    let y0 = y0?;
    // The last row still on Close: binary search (a caption button is one solid block).
    let (mut lo, mut hi) = (y0, top + px(90.0));
    if hit(cx, hi) == HT_CLOSE {
        return None;
    }
    while hi - lo > 1 {
        let mid = (lo + hi) / 2;
        if hit(cx, mid) == HT_CLOSE {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    let y_end = lo;
    let h = y_end + 1 - top;
    let ymid = (y0 + y_end) / 2;
    // Walk left along the middle of the buttons until a gap wider than a few px of non-buttons.
    let mut left = right;
    let mut x = right - 1;
    let mut gap = 0;
    while x >= right - px(300.0) {
        if is_button_hit(hit(x, ymid)) {
            left = x;
            gap = 0;
        } else {
            gap += step;
            if gap > px(8.0) {
                break;
            }
        }
        x -= step;
    }
    // Refine the last coarse step to the exact pixel.
    while left > right - px(300.0) && is_button_hit(hit(left - 1, ymid)) {
        left -= 1;
    }
    let w = right - left;
    let ok_w = (px(60.0)..=px(300.0)).contains(&w);
    let ok_h = (px(16.0)..=px(90.0)).contains(&h);
    (ok_w && ok_h).then_some((w, h))
}

/// Order codes shared with the engine and the config (`windowControls.order`).
pub const ORDER_YGR: u8 = 0;
pub const ORDER_GYR: u8 = 1;
pub const ORDER_RYG: u8 = 2;

pub fn order_code(order: &str) -> u8 {
    match order {
        "red-yellow-green" => ORDER_RYG,
        "green-yellow-red" => ORDER_GYR,
        _ => ORDER_YGR,
    }
}

/// Which button sits in each of the three slots, left to right: 0 maximise (green),
/// 1 minimise (yellow), 2 close (red).
pub fn slot_buttons(order: u8) -> [u8; 3] {
    match order {
        ORDER_RYG => [2, 1, 0],
        ORDER_GYR => [0, 1, 2],
        _ => [1, 0, 2],
    }
}

/// The button colours, the same as the in-app classic style (`.traffic-style-traffic-classic`).
pub fn button_rgb(id: u8) -> (f32, f32, f32) {
    match id {
        0 => (40.0, 200.0, 64.0),
        1 => (254.0, 188.0, 46.0),
        _ => (255.0, 95.0, 87.0),
    }
}

/// Style codes shared with the engine and the config (`windowControls.style`).
pub const STYLE_CLASSIC: u8 = 0;
pub const STYLE_MUTED: u8 = 1;
pub const STYLE_DOTS: u8 = 2;
pub const STYLE_PILLS: u8 = 3;

/// Unknown names fall back to the classic look, as the in-app buttons do.
pub fn style_code(style: &str) -> u8 {
    match style {
        "traffic-muted" => STYLE_MUTED,
        "minimal-dots" => STYLE_DOTS,
        "accent-pills" => STYLE_PILLS,
        _ => STYLE_CLASSIC,
    }
}

/// Which side of the title bar the buttons sit on (`windowControls.position`).
pub const SIDE_RIGHT: u8 = 0;
pub const SIDE_LEFT: u8 = 1;

pub fn side_code(position: &str) -> u8 {
    if position == "top-left" {
        SIDE_LEFT
    } else {
        SIDE_RIGHT
    }
}

fn hex_rgb(c: u32) -> (f32, f32, f32) {
    (((c >> 16) & 0xFF) as f32, ((c >> 8) & 0xFF) as f32, (c & 0xFF) as f32)
}

/// A button's fill colour in a style: the same colours as the in-app buttons
/// (`.traffic-style-*` in src/styles/global.css). `id` as in [`slot_buttons`].
pub fn style_fill(style: u8, id: u8) -> (f32, f32, f32) {
    let i = (id as usize).min(2);
    match style {
        STYLE_MUTED => hex_rgb([0x2F7D47, 0x8F6C1E, 0x8F2D2A][i]),
        STYLE_DOTS => hex_rgb([0x34D399, 0xFBBF24, 0xFB7185][i]),
        STYLE_PILLS => hex_rgb([0x22C55E, 0xEAB308, 0xEF4444][i]),
        _ => button_rgb(id),
    }
}

/// The 1 px outline of the muted style; the other styles have none.
pub fn style_ring(style: u8, id: u8) -> Option<(f32, f32, f32)> {
    let i = (id as usize).min(2);
    (style == STYLE_MUTED).then(|| hex_rgb([0x3EC969, 0xF0BE4A, 0xF06761][i]))
}

/// How opaque a button is over the title bar (the small dots are slightly see-through in-app).
pub fn style_opacity(style: u8) -> f32 {
    if style == STYLE_DOTS {
        0.9
    } else {
        1.0
    }
}

/// A button's half width and half height for an overlay `w` wide. The in-app buttons are
/// 14 px circles, 13 px small dots and 18 × 10 px pills; the overlay keeps those proportions
/// around its own 11.5 px classic circle.
pub fn button_half_extent(w: i32, style: u8) -> (f32, f32) {
    let r = button_radius(w);
    match style {
        STYLE_DOTS => (r * 13.0 / 14.0, r * 13.0 / 14.0),
        STYLE_PILLS => (r * 18.0 / 14.0, r * 10.0 / 14.0),
        _ => (r, r),
    }
}

/// Signed distance (px, negative inside) from a point at (`dx`, `dy`) off a button's centre to
/// its edge: a circle when both half sizes match, otherwise a pill.
fn button_distance(dx: f32, dy: f32, half_w: f32, half_h: f32) -> f32 {
    let r = half_w.min(half_h);
    let qx = (dx.abs() - (half_w - r)).max(0.0);
    let qy = (dy.abs() - (half_h - r)).max(0.0);
    (qx * qx + qy * qy).sqrt() - r
}

pub fn scale_for(w: i32) -> f32 {
    (w as f32) / (BASE_W as f32)
}

/// Button centres (x) for an overlay `w` wide, left to right.
pub fn button_centres(w: i32) -> [f32; 3] {
    let s = scale_for(w);
    let wf = w as f32;
    [wf - 58.0 * s, wf - 38.0 * s, wf - 18.0 * s]
}

pub fn button_radius(w: i32) -> f32 {
    5.75 * scale_for(w)
}

/// Width of the soft left edge, so the overlay melts into the caption to its left.
pub fn feather_px(w: i32) -> i32 {
    (10.0 * scale_for(w)).round().max(4.0) as i32
}

/// Overlay size for a window at `dpi`. `base_h` is the caption height at 96 DPI the engine
/// settled on (a known app's own height, the DWM caption-button height, or [`BASE_H`]).
pub fn overlay_size(dpi: u32, base_h: i32) -> (i32, i32) {
    let dpi = dpi.max(96) as i32;
    ((BASE_W * dpi + 48) / 96, (base_h.clamp(16, 64) * dpi + 48) / 96)
}

/// The caption height at 96 DPI from DWM's caption-button bounds (`DWMWA_CAPTION_BUTTON_BOUNDS`,
/// physical pixels), if they look like real caption buttons; `None` for an app that draws its
/// own (empty or implausible bounds).
pub fn base_h_from_button_bounds(width_px: i32, height_px: i32, dpi: u32) -> Option<i32> {
    let dpi = dpi.max(96) as i32;
    let w96 = width_px * 96 / dpi;
    let h96 = height_px * 96 / dpi;
    if (90..=220).contains(&w96) && (18..=60).contains(&h96) {
        Some(h96)
    } else {
        None
    }
}

/// Where to sample: a strip `cols` wide, ending `gap` px left of the overlay.
pub fn sample_strip(w: i32) -> (i32, i32) {
    let s = scale_for(w);
    let gap = (3.0 * s).round().max(2.0) as i32;
    let cols = (10.0 * s).round().max(6.0) as i32;
    (gap, cols)
}

fn luma(c: u32) -> u32 {
    let r = (c >> 16) & 0xFF;
    let g = (c >> 8) & 0xFF;
    let b = c & 0xFF;
    r * 3 + g * 6 + b
}

/// One title-bar colour per overlay row from a sampled block (`cols` × `rows`, row-major,
/// 0x00RRGGBB). `owned[y]` says whether row `y` of the block really belongs to the target window
/// (a window stacked in front must never decide the colour). Each owned row takes the median of
/// its pixels (title text and antialiasing are outliers); rows that are not owned copy the nearest
/// owned row; with no owned row at all every row gets `fallback`.
#[allow(dead_code)] // the parity tool's single-strip read (tools/parity/caption/cli.rs)
pub fn row_backgrounds(block: &[u32], cols: usize, rows: usize, owned: &[bool], fallback: u32) -> Vec<u32> {
    let medians: Vec<Option<u32>> = (0..rows)
        .map(|y| if owned.get(y).copied().unwrap_or(false) { row_median(block, cols, y, 0, cols) } else { None })
        .collect();
    fill_rows(&medians, fallback)
}

// ---------------------------------------------------------------------------------------------
// Calibrated colour sampling.
//
// The overlay hides what is under it, so its colour has to be read somewhere else: a strip of the
// title bar beside it. That strip is not always plain title bar. Apps put buttons, search boxes,
// account pictures, tabs and title text right next to the caption buttons, and a strip that
// lands on one paints the whole overlay in that element's colour (a green "update" pill turned
// the dots' box olive on a dark title bar). So the engine now:
//
// 1. reads the area under the overlay itself whenever the overlay is hidden (a new window, and
//    after every maximise, snap or resize): the native buttons sit on the title bar's own colour,
//    and the row median ignores their thin glyphs. That is the truth for every row;
// 2. calibrates: for each row it picks the nearest of several candidate strips beside the overlay
//    whose colour matches that truth (`calibrate`);
// 3. while the overlay shows, follows the title bar through those strips only (`follow`). A real
//    caption change (activation fade, theme switch, Mica moving with the wallpaper) moves most
//    rows together; a change on a minority of rows is app content moving into a strip (a hover,
//    longer title text), so those rows drop their strip instead of taking its colour. Rows with
//    no clean strip move by the average change of the rows that have one.
// ---------------------------------------------------------------------------------------------

/// Largest per-channel difference at which two title-bar colours count as the same.
pub const MATCH_TOL: u32 = 3;
/// How many candidate strips beside the overlay are tried, nearest first.
pub const MAX_CANDIDATES: i32 = 10;

/// Whether two 0x00RRGGBB colours are the same within `tol` per channel.
pub fn close_rgb(a: u32, b: u32, tol: u32) -> bool {
    (0..3).all(|k| {
        let sh = k * 8;
        (((a >> sh) & 0xFF) as i32 - ((b >> sh) & 0xFF) as i32).unsigned_abs() <= tol
    })
}

/// Median colour (by luma) of row `y` of a block `block_w` wide over columns `[x0, x0 + cols)`.
pub fn row_median(block: &[u32], block_w: usize, y: usize, x0: usize, cols: usize) -> Option<u32> {
    if cols == 0 || x0 + cols > block_w || block.len() < (y + 1) * block_w {
        return None;
    }
    let mut row: Vec<u32> = block[y * block_w + x0..y * block_w + x0 + cols].iter().map(|c| c & 0x00FF_FFFF).collect();
    row.sort_by_key(|c| luma(*c));
    Some(row[row.len() / 2])
}

/// Where the candidate strips sit: for an overlay `w` wide with `room` px of the window's title bar
/// beside it (on its outer side), the number of strips and each strip's distance from the overlay
/// (the strip covers `[d, d + cols)` px out from the overlay's outer edge). Strips leave a few px at
/// the window's far edge alone (its resize border and rounded corner).
pub fn candidate_strips(w: i32, room: i32) -> Vec<i32> {
    let (gap, cols) = sample_strip(w);
    let usable = room - gap - (8.0 * scale_for(w)).round() as i32;
    let n = (usable / cols).clamp(0, MAX_CANDIDATES);
    (0..n).map(|i| gap + i * cols).collect()
}

/// Which candidate strips beside the overlay vouch for a row: bit `i` is candidate `i`.
pub type Voters = u16;
/// How many matching strips are kept per row, nearest first. More than one, so content that moves
/// into one strip (a hover, longer title text) is outvoted instead of taken or trusted blindly.
pub const MAX_VOTERS: u32 = 4;

/// For each overlay row, the nearest strips (up to [`MAX_VOTERS`]) whose colour is the truth on
/// that row. `truth[y]` is the colour read under the overlay (`None` where another window covers
/// it); `strip(y, i)` is candidate `i`'s colour on row `y` (`None` where the pixel is not the
/// target's). `0` for a row no strip matches.
pub fn calibrate(truth: &[Option<u32>], n_cands: usize, mut strip: impl FnMut(usize, usize) -> Option<u32>) -> Vec<Voters> {
    truth
        .iter()
        .enumerate()
        .map(|(y, t)| {
            let Some(t) = *t else { return 0 };
            let mut v: Voters = 0;
            for i in 0..n_cands.min(Voters::BITS as usize) {
                if v.count_ones() >= MAX_VOTERS {
                    break;
                }
                if strip(y, i).is_some_and(|c| close_rgb(c, t, MATCH_TOL)) {
                    v |= 1 << i;
                }
            }
            v
        })
        .collect()
}

/// The title bar's colour on one row as the strips beside the overlay see it, for a row whose
/// read under the overlay is missing (the "dark box" report: with nothing read, the overlay was
/// painted a built-in dark grey and stayed that way). `strip(i)` is candidate `i`'s colour on the
/// row (`None` where it is not the target's). The colour most readable strips agree on wins, the
/// nearest strip on a tie, so app content in one or two strips does not decide it. `None` when no
/// strip can be read.
pub fn strip_consensus(n_cands: usize, mut strip: impl FnMut(usize) -> Option<u32>) -> Option<u32> {
    let seen: Vec<u32> = (0..n_cands).filter_map(|i| strip(i).map(|c| c & 0x00FF_FFFF)).collect();
    let mut best: Option<(usize, u32)> = None;
    for &c in &seen {
        let votes = seen.iter().filter(|&&o| close_rgb(o, c, MATCH_TOL)).count();
        match best {
            Some((v, _)) if votes <= v => {}
            _ => best = Some((votes, c)),
        }
    }
    best.map(|(_, c)| c)
}

/// How far (per channel) a row read under the overlay may sit from its checked neighbours and still
/// be believed when no strip beside the overlay confirms it. Gradients and Mica move a row or two
/// at most; a frame caught mid-animation, the app's own content or a stale overlay is far off.
pub const TRUTH_TOL: u32 = 6;

/// Checks the read under the overlay before it is painted (the "light lines behind the dots"
/// report). That read is only the title bar if the screen showed the title bar at that moment;
/// a window still animating into a maximise or snap, an app repainting, or an overlay the screen
/// had not dropped yet put other pixels there, and a row whose strip never matched kept that
/// colour for good (`follow` has nothing to correct it with). So a row is believed when a strip
/// beside the overlay matched it (`voters[y]`), when no strip could be read on that row at all
/// (`readable(y)` false: a window in front), or when it lies within [`TRUTH_TOL`] of the checked
/// rows around it. Any other row takes the colour between its checked neighbours. With no row
/// checked there is nothing to compare against, and the read is kept as it is.
pub fn checked_truth(truth: &[Option<u32>], voters: &[Voters], mut readable: impl FnMut(usize) -> bool) -> Vec<Option<u32>> {
    let ok: Vec<Option<u32>> = (0..truth.len()).map(|y| if voters.get(y).is_some_and(|v| *v != 0) { truth[y] } else { None }).collect();
    if ok.iter().all(Option::is_none) {
        return truth.to_vec();
    }
    (0..truth.len())
        .map(|y| {
            let t = truth[y]?;
            if ok[y].is_some() || !readable(y) {
                return Some(t);
            }
            let above = (0..y).rev().find_map(|i| ok[i].map(|c| (i, c)));
            let below = (y + 1..truth.len()).find_map(|i| ok[i].map(|c| (i, c)));
            let expect = match (above, below) {
                (Some((ya, ca)), Some((yb, cb))) => {
                    let f = (y - ya) as f32 / (yb - ya) as f32;
                    let mix = |sh: u32| {
                        let (a, b) = (((ca >> sh) & 0xFF) as f32, ((cb >> sh) & 0xFF) as f32);
                        ((a + (b - a) * f).round() as u32) << sh
                    };
                    mix(16) | mix(8) | mix(0)
                }
                (Some((_, c)), None) | (None, Some((_, c))) => c,
                (None, None) => return Some(t),
            };
            Some(if close_rgb(t, expect, TRUTH_TOL) { t } else { expect })
        })
        .collect()
}

/// Fills rows without a colour from the nearest row that has one (`fallback` when none has).
pub fn fill_rows(rows: &[Option<u32>], fallback: u32) -> Vec<u32> {
    if rows.iter().all(Option::is_none) {
        return vec![fallback & 0x00FF_FFFF; rows.len()];
    }
    (0..rows.len())
        .map(|y| {
            if let Some(c) = rows[y] {
                return c;
            }
            for d in 1..rows.len() {
                if y >= d {
                    if let Some(c) = rows[y - d] {
                        return c;
                    }
                }
                if let Some(Some(c)) = rows.get(y + d) {
                    return *c;
                }
            }
            fallback & 0x00FF_FFFF
        })
        .collect()
}

fn shift_rgb(c: u32, d: [i32; 3]) -> u32 {
    let ch = |sh: u32, dv: i32| ((((c >> sh) & 0xFF) as i32 + dv).clamp(0, 255) as u32) << sh;
    ch(16, d[0]) | ch(8, d[1]) | ch(0, d[2])
}

/// One live read while the overlay shows: the colour of every row, worked out afresh from the
/// title bar beside the overlay (the "covers keep degrading" and "lines still there" reports).
///
/// The old follow kept a row's previous colour whenever only a few rows changed, taking that for
/// app content moving into their strip, and stopped reading the strip. That was a one-way door:
/// a colour caught from something passing over the title bar (an animation, a layered window
/// `WindowFromPoint` cannot see) was kept for good once the title bar looked normal again, and
/// rows without a strip were shifted from the last read, so roundings and clamps piled up. Now
/// nothing depends on the previous read:
///
/// - a row's strips (`voters[y]`, from [`calibrate`]) vote; the colour most of them agree on is
///   the row's colour, so content in one strip is outvoted;
/// - `change` is the title bar's whole change since calibration: the median, over rows with a
///   vote, of (colour now − `base`), where `base` is what was painted right after calibration;
/// - a row with no vote, or a lone strip that leaves the rest behind, is `base` moved by `change`.
///
/// `prev` (what is painted now) only decides whether most rows moved together, which is when even
/// lone strips are believed. Any number of reads land where one read would.
pub fn follow(base: &[u32], prev: &[u32], voters: &[Voters], mut strip: impl FnMut(usize, usize) -> Option<u32>) -> Vec<u32> {
    let n = base.len().min(voters.len());
    // (colour, votes for it, readable voters) per row.
    let polls: Vec<Option<(u32, u32, u32)>> = (0..n)
        .map(|y| {
            let v = voters[y];
            let seen: Vec<u32> = (0..Voters::BITS as usize).filter(|i| v & (1 << i) != 0).filter_map(|i| strip(y, i).map(|c| c & 0x00FF_FFFF)).collect();
            let mut best: Option<(u32, u32)> = None;
            for &c in &seen {
                let votes = seen.iter().filter(|&&o| close_rgb(o, c, MATCH_TOL)).count() as u32;
                match best {
                    Some((_, b)) if votes <= b => {}
                    _ => best = Some((c, votes)),
                }
            }
            best.map(|(c, votes)| (c, votes, seen.len() as u32))
        })
        .collect();
    // Rows whose strips agree (a strict majority, or a lone strip).
    let agreed: Vec<(usize, u32, u32)> = polls
        .iter()
        .enumerate()
        .filter_map(|(y, p)| p.and_then(|(c, votes, seen)| (votes * 2 > seen || seen == 1).then_some((y, c, votes))))
        .collect();
    if agreed.is_empty() {
        return base[..n].to_vec();
    }
    // The median change per channel, so a few rows with content in their strips cannot pull it.
    let change: [i32; 3] = [16u32, 8, 0].map(|sh| {
        let mut d: Vec<i32> = agreed.iter().map(|&(y, c, _)| ((c >> sh) & 0xFF) as i32 - ((base[y] >> sh) & 0xFF) as i32).collect();
        d.sort_unstable();
        d[d.len() / 2]
    });
    let moved = agreed.iter().filter(|&&(y, c, _)| prev.get(y).is_none_or(|&p| !close_rgb(c, p, MATCH_TOL))).count();
    let together = moved * 2 >= agreed.len();
    let mut out: Vec<u32> = (0..n).map(|y| shift_rgb(base[y], change)).collect();
    for &(y, c, votes) in &agreed {
        if votes >= 2 || together || close_rgb(c, out[y], TRUTH_TOL) {
            out[y] = c;
        }
    }
    out
}

/// The overlay's premultiplied BGRA pixels (top-down), `w` × `h`. `row_rgb` has one colour per row
/// (shorter slices repeat their last colour). `corner_r` is the window's top-right corner radius in
/// physical pixels (0 for square corners). The classic style on the right: see [`render_with`].
#[allow(dead_code)]
pub fn render(w: i32, h: i32, row_rgb: &[u32], hovered: bool, order: u8, corner_r: f32) -> Vec<u8> {
    render_with(w, h, row_rgb, hovered, order, corner_r, STYLE_CLASSIC, SIDE_RIGHT)
}

/// [`render`] in any style and on either side. On the left the picture is mirrored: the buttons
/// sit 18 px in from the window's left edge, the rounded corner is the top-left one and the soft
/// edge faces right. The order always reads left to right as configured.
#[allow(clippy::too_many_arguments)]
pub fn render_with(w: i32, h: i32, row_rgb: &[u32], hovered: bool, order: u8, corner_r: f32, style: u8, side: u8) -> Vec<u8> {
    render_padded(w, 0, h, row_rgb, hovered, order, corner_r, style, side)
}

/// [`render_with`] for an overlay widened by `pad` px of plain title bar on its outer side (left
/// of the buttons on the right, right of them on the left). Some apps' native buttons are wider
/// than Windows' standard three 46 px buttons (an extra help or pin button, wider touch buttons);
/// the overlay then covers them all, while the dots keep their size and place: everything is
/// laid out from `w` (the standard width at the window's scale), never from the padded width.
#[allow(clippy::too_many_arguments)]
pub fn render_padded(w: i32, pad: i32, h: i32, row_rgb: &[u32], hovered: bool, order: u8, corner_r: f32, style: u8, side: u8) -> Vec<u8> {
    let ids = slot_buttons(order);
    let pad = pad.max(0);
    if side == SIDE_LEFT {
        let mut px = paint(w, pad, h, row_rgb, hovered, Some([ids[2], ids[1], ids[0]]), corner_r, style);
        mirror_rows(&mut px, w.max(1) + pad, h.max(1));
        px
    } else {
        paint(w, pad, h, row_rgb, hovered, Some(ids), corner_r, style)
    }
}

/// The patch that hides the native buttons while Lens's own sit on the left: the title bar's
/// colour on every row and nothing else, with the same corner and soft edge as the overlay.
#[allow(dead_code)]
pub fn render_cover(w: i32, h: i32, row_rgb: &[u32], corner_r: f32) -> Vec<u8> {
    render_cover_padded(w, 0, h, row_rgb, corner_r)
}

/// [`render_cover`] widened like [`render_padded`].
pub fn render_cover_padded(w: i32, pad: i32, h: i32, row_rgb: &[u32], corner_r: f32) -> Vec<u8> {
    paint(w, pad.max(0), h, row_rgb, false, None, corner_r, STYLE_CLASSIC)
}

fn mirror_rows(px: &mut [u8], w: i32, h: i32) {
    let w = w as usize;
    for y in 0..h as usize {
        let row = &mut px[y * w * 4..(y + 1) * w * 4];
        for x in 0..w / 2 {
            let (a, b) = (x * 4, (w - 1 - x) * 4);
            for k in 0..4 {
                row.swap(a + k, b + k);
            }
        }
    }
}

/// Paints the right-side picture: `base` px of standard layout, preceded by `pad` px of plain
/// title bar (the padded width is `base + pad`; every size comes from `base`).
#[allow(clippy::too_many_arguments)]
fn paint(base: i32, pad: i32, h: i32, row_rgb: &[u32], hovered: bool, ids: Option<[u8; 3]>, corner_r: f32, style: u8) -> Vec<u8> {
    let base = base.max(1);
    let w = base + pad.max(0);
    let h = h.max(1);
    let mut px = vec![0u8; (w * h * 4) as usize];
    let s = scale_for(base);
    let cy = (h as f32) * 0.5;
    let (half_w, half_h) = button_half_extent(base, style);
    // Hover glyphs keep their size relative to the button's smaller side.
    let glyph_k = half_w.min(half_h) / button_radius(base).max(0.01);
    let opacity = style_opacity(style);
    let off = (w - base) as f32;
    let c0 = button_centres(base);
    let centres = [c0[0] + off, c0[1] + off, c0[2] + off];
    let feather = feather_px(base);
    let last = row_rgb.last().copied().unwrap_or(0x0018_181B);

    for y in 0..h {
        let bg = row_rgb.get(y as usize).copied().unwrap_or(last);
        let bg_r = ((bg >> 16) & 0xFF) as f32;
        let bg_g = ((bg >> 8) & 0xFF) as f32;
        let bg_b = (bg & 0xFF) as f32;
        for x in 0..w {
            let (mut r, mut g, mut b) = (bg_r, bg_g, bg_b);
            let mut alpha = if x < feather { (x as f32 + 1.0) / (feather as f32 + 1.0) } else { 1.0 };
            let fx = x as f32 + 0.5;
            let fy = y as f32 + 0.5;

            if corner_r > 0.5 && fx > (w as f32 - corner_r) && fy < corner_r {
                let dx = fx - (w as f32 - corner_r);
                let dy = corner_r - fy;
                alpha *= (corner_r + 0.5 - (dx * dx + dy * dy).sqrt()).clamp(0.0, 1.0);
            }

            for (slot, &cx) in centres.iter().enumerate() {
                let Some(ids) = ids else { break };
                let id = ids[slot];
                let dx = fx - cx;
                let dy = fy - cy;
                let d = button_distance(dx, dy, half_w, half_h);
                if d > 1.0 {
                    continue;
                }
                let cov = (0.5 - d).clamp(0.0, 1.0) * opacity;
                let (cr, cg, cb) = style_ring(style, id).unwrap_or_else(|| style_fill(style, id));
                r = r * (1.0 - cov) + cr * cov;
                g = g * (1.0 - cov) + cg * cov;
                b = b * (1.0 - cov) + cb * cov;
                if style_ring(style, id).is_some() {
                    // The fill sits inside a 1 px outline (scaled with the overlay).
                    let inner = (0.5 - (d + s.max(1.0))).clamp(0.0, 1.0) * opacity;
                    let (fr, fg, fb) = style_fill(style, id);
                    r = r * (1.0 - inner) + fr * inner;
                    g = g * (1.0 - inner) + fg * inner;
                    b = b * (1.0 - inner) + fb * inner;
                }
                if hovered && d < -1.15 * s {
                    let t = 0.72 * s * glyph_k;
                    let span = 2.6 * s * glyph_k;
                    let on_glyph = match id {
                        0 => (dx.abs() < t && dy.abs() < span) || (dy.abs() < t && dx.abs() < span),
                        1 => dy.abs() < t && dx.abs() < span,
                        _ => {
                            ((dx - dy).abs() < t * 1.35 || (dx + dy).abs() < t * 1.35)
                                && dx.abs() < span * 0.9
                                && dy.abs() < span * 0.9
                        }
                    };
                    if on_glyph {
                        r *= 0.2;
                        g *= 0.2;
                        b *= 0.2;
                    }
                }
            }

            // Never fully transparent: Windows passes the mouse through alpha-0 pixels of a layered
            // window, so a transparent corner or feather let the native Close button underneath
            // light up red and show its tooltip. Alpha 1 is invisible but keeps the hit.
            let a = (255.0 * alpha).round().clamp(MIN_HIT_ALPHA as f32, 255.0);
            let pm = a / 255.0;
            let i = ((y * w + x) * 4) as usize;
            px[i] = (b * pm).round() as u8;
            px[i + 1] = (g * pm).round() as u8;
            px[i + 2] = (r * pm).round() as u8;
            px[i + 3] = a as u8;
        }
    }
    px
}

/// Which slot (0..3, left to right) a click at `x` inside the overlay lands on.
pub fn slot_at(w: i32, x: i32) -> usize {
    let s = scale_for(w);
    let split1 = w - (48.0 * s) as i32;
    let split2 = w - (28.0 * s) as i32;
    if x < split1 {
        0
    } else if x < split2 {
        1
    } else {
        2
    }
}

/// [`slot_at`] for either side: on the left the overlay is mirrored, and slots still count left
/// to right.
pub fn slot_at_side(w: i32, x: i32, side: u8) -> usize {
    if side == SIDE_LEFT {
        2 - slot_at(w, w - 1 - x)
    } else {
        slot_at(w, x)
    }
}

/// [`slot_at_side`] for an overlay `total` px wide of which `pad` px is plain title bar on the
/// outer side ([`render_padded`]). A click on the padding counts as the nearest button, as it did
/// on the native button that sat there.
pub fn slot_at_padded(total: i32, pad: i32, x: i32, side: u8) -> usize {
    let pad = pad.clamp(0, total.max(1) - 1);
    let base = total - pad;
    if side == SIDE_LEFT {
        slot_at_side(base, x.min(base - 1), side)
    } else {
        slot_at_side(base, (x - pad).max(0), side)
    }
}

/// Splits the probed width of a window's native caption buttons into the overlay's standard
/// width (`base_w`, from the window's scale) and the plain padding needed to cover the rest.
/// A probe narrower than the standard width (or none) needs no padding; padding is capped so a
/// misread can never stretch the overlay across a title bar.
pub fn pad_for(base_w: i32, probed_w: Option<i32>) -> i32 {
    match probed_w {
        Some(pw) if pw > base_w => (pw - base_w).min(base_w),
        _ => 0,
    }
}

/// Where a button's centre is (x inside the overlay) for a slot counted left to right.
#[allow(dead_code)]
pub fn centre_of_slot(w: i32, slot: usize, side: u8) -> f32 {
    let c = button_centres(w);
    if side == SIDE_LEFT {
        w as f32 - c[2 - slot.min(2)]
    } else {
        c[slot.min(2)]
    }
}

/// `WM_NCHITTEST` results for a plain title bar: the caption itself and the window icon.
pub const HT_CAPTION: u32 = 2;
pub const HT_SYSMENU: u32 = 3;

/// True when the left end of a window's title bar is plain caption (title text and the window
/// icon), so Lens's buttons can sit there without covering anything you can click. `hit(x, y)`
/// is the window's `WM_NCHITTEST` answer for a screen point. Tab strips, toolbars and menus in
/// the title bar (browsers, File Explorer, Terminal, most Windows 11 apps) answer "client" and
/// keep their buttons on the right.
pub fn left_side_is_free(mut hit: impl FnMut(i32, i32) -> u32, left: i32, top: i32, w: i32, h: i32) -> bool {
    if w < 8 || h < 8 {
        return false;
    }
    let ys = [top + h / 3, top + (h * 2) / 3];
    let cols = 7;
    for i in 0..cols {
        // Start a few px in: the very edge is the resize border.
        let x = left + 10.min(w / 4) + (w - 10.min(w / 4) - 2) * i / (cols - 1);
        for y in ys {
            if !matches!(hit(x, y), HT_CAPTION | HT_SYSMENU) {
                return false;
            }
        }
    }
    true
}

#[cfg(test)]
mod tests {
    use super::*;

    const DPIS: [u32; 6] = [96, 120, 144, 168, 192, 240];
    const ORDERS: [u8; 3] = [ORDER_YGR, ORDER_GYR, ORDER_RYG];
    // Title bars Lens has to match: dark, light, Lens obsidian, accent, mid grey, near-white, black.
    const BGS: [u32; 7] = [0x202020, 0xF3F3F3, 0x0C0C0F, 0x0078D4, 0x808080, 0xFFFFFF, 0x000000];

    fn at(px: &[u8], w: i32, x: i32, y: i32) -> (u8, u8, u8, u8) {
        let i = ((y * w + x) * 4) as usize;
        (px[i + 2], px[i + 1], px[i], px[i + 3])
    }

    fn rgb(c: u32) -> (u8, u8, u8) {
        (((c >> 16) & 0xFF) as u8, ((c >> 8) & 0xFF) as u8, (c & 0xFF) as u8)
    }

    /// Un-premultiplies a pixel; exact for a=255, within rounding below that.
    fn straight(p: (u8, u8, u8, u8)) -> (f32, f32, f32) {
        let a = p.3 as f32 / 255.0;
        if a == 0.0 {
            return (0.0, 0.0, 0.0);
        }
        (p.0 as f32 / a, p.1 as f32 / a, p.2 as f32 / a)
    }

    fn in_button(w: i32, h: i32, x: i32, y: i32) -> bool {
        let r = button_radius(w) + 1.5;
        let cy = h as f32 * 0.5;
        button_centres(w).iter().any(|&cx| {
            let dx = x as f32 + 0.5 - cx;
            let dy = y as f32 + 0.5 - cy;
            (dx * dx + dy * dy).sqrt() <= r
        })
    }

    fn in_corner(w: i32, x: i32, y: i32, corner: f32) -> bool {
        corner > 0.5 && (x as f32) >= w as f32 - corner - 1.0 && (y as f32) <= corner + 1.0
    }

    /// The blend rule, across every DPI, order, hover state, corner and title-bar colour: every
    /// pixel that is not a button is exactly the row's title-bar colour (opaque), and the feathered
    /// left edge and the rounded corner carry that same colour at partial alpha.
    #[test]
    fn every_non_button_pixel_is_the_title_bar_colour() {
        for dpi in DPIS {
            for base_h in [BASE_H, 38, 24] {
                let (w, h) = overlay_size(dpi, base_h);
                for order in ORDERS {
                    for hovered in [false, true] {
                        for corner in [0.0, 4.0 * scale_for(w), 8.0 * scale_for(w)] {
                            for bg in BGS {
                                let px = render(w, h, &[bg], hovered, order, corner);
                                let want = rgb(bg);
                                let feather = feather_px(w);
                                for y in 0..h {
                                    for x in 0..w {
                                        if in_button(w, h, x, y) {
                                            continue;
                                        }
                                        let p = at(&px, w, x, y);
                                        if x >= feather && !in_corner(w, x, y, corner) {
                                            assert_eq!((p.0, p.1, p.2, p.3), (want.0, want.1, want.2, 255), "dpi {dpi} h {h} order {order} hovered {hovered} bg {bg:06X} at {x},{y}");
                                        } else if p.3 > 8 {
                                            let (r, g, b) = straight(p);
                                            let tol = 255.0 / p.3 as f32 + 1.0;
                                            assert!((r - want.0 as f32).abs() <= tol && (g - want.1 as f32).abs() <= tol && (b - want.2 as f32).abs() <= tol, "edge pixel off-colour: dpi {dpi} bg {bg:06X} at {x},{y}: {p:?}");
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    /// A gradient title bar (or a caption shorter than the overlay) is matched row by row.
    #[test]
    fn each_row_takes_its_own_colour() {
        for dpi in DPIS {
            let (w, h) = overlay_size(dpi, BASE_H);
            let rows: Vec<u32> = (0..h).map(|y| {
                let v = (20 + y * 3).min(255) as u32;
                (v << 16) | (v << 8) | v
            }).collect();
            let px = render(w, h, &rows, false, ORDER_YGR, 0.0);
            let x = feather_px(w) + 1;
            for y in 0..h {
                if in_button(w, h, x, y) {
                    continue;
                }
                let p = at(&px, w, x, y);
                assert_eq!((p.0, p.1, p.2, p.3), (rgb(rows[y as usize]).0, rgb(rows[y as usize]).1, rgb(rows[y as usize]).2, 255));
            }
        }
    }

    #[test]
    fn buttons_are_their_colour_in_every_order() {
        for dpi in DPIS {
            let (w, h) = overlay_size(dpi, BASE_H);
            for order in ORDERS {
                let px = render(w, h, &[0x202020], false, order, 0.0);
                for (slot, &cx) in button_centres(w).iter().enumerate() {
                    let id = slot_buttons(order)[slot];
                    let (r, g, b) = button_rgb(id);
                    let p = at(&px, w, cx as i32, h / 2);
                    assert_eq!((p.0, p.1, p.2, p.3), (r as u8, g as u8, b as u8, 255), "dpi {dpi} order {order} slot {slot}");
                    assert_eq!(slot_at(w, cx as i32), slot, "a click on a button's centre lands on that button");
                }
                // All three buttons sit fully inside the overlay, vertically centred.
                let r = button_radius(w);
                assert!(button_centres(w)[0] - r > feather_px(w) as f32);
                assert!(button_centres(w)[2] + r < w as f32);
                assert!(r * 2.0 < h as f32);
            }
        }
    }

    #[test]
    fn order_codes() {
        assert_eq!(slot_buttons(order_code("")), [1, 0, 2]);
        assert_eq!(slot_buttons(order_code("yellow-green-red")), [1, 0, 2]);
        assert_eq!(slot_buttons(order_code("green-yellow-red")), [0, 1, 2]);
        assert_eq!(slot_buttons(order_code("red-yellow-green")), [2, 1, 0]);
    }

    #[test]
    fn rows_take_the_median_and_ignore_rows_of_other_windows() {
        // Row 0: title-bar colour with one bright title-text pixel. Row 1: another window in front.
        // Row 2: plain. Row 3: not owned either.
        let bar = 0x1E1E1E;
        let block = vec![
            bar, bar, 0xFFFFFF, bar, bar,
            0xFF0000, 0xFF0000, 0xFF0000, 0xFF0000, 0xFF0000,
            0x202020, 0x202020, 0x202020, 0x202020, 0x202020,
            0x00FF00, 0x00FF00, 0x00FF00, 0x00FF00, 0x00FF00,
        ];
        let rows = row_backgrounds(&block, 5, 4, &[true, false, true, false], 0x123456);
        assert_eq!(rows, vec![bar, bar, 0x202020, 0x202020]);
        assert_eq!(row_backgrounds(&block, 5, 4, &[false; 4], 0x123456), vec![0x123456; 4]);
        // Alpha bytes from a screen capture never leak into the colour.
        assert_eq!(row_backgrounds(&[0xFF30_3030], 1, 1, &[true], 0), vec![0x303030]);
    }

    #[test]
    fn sizes_follow_dpi_and_reject_implausible_dwm_bounds() {
        assert_eq!(overlay_size(96, BASE_H), (138, 31));
        assert_eq!(overlay_size(144, BASE_H), (207, 47));
        assert_eq!(overlay_size(192, 38), (276, 76));
        assert_eq!(overlay_size(0, BASE_H), (138, 31));
        assert_eq!(base_h_from_button_bounds(138, 31, 96), Some(31));
        assert_eq!(base_h_from_button_bounds(276, 44, 192), Some(22), "a maximised window's shorter caption");
        assert_eq!(base_h_from_button_bounds(0, 0, 96), None);
        assert_eq!(base_h_from_button_bounds(30, 30, 96), None);
        assert_eq!(base_h_from_button_bounds(600, 31, 96), None);
        for dpi in DPIS {
            let (w, _) = overlay_size(dpi, BASE_H);
            let (gap, cols) = sample_strip(w);
            assert!(gap >= 2 && cols >= 6);
        }
    }

    /// A fake window: caption buttons `bw` × `bh` (physical px) at the top-right of a window whose
    /// right edge is `right` and top is `top`; Close is the rightmost third.
    fn fake(right: i32, top: i32, bw: i32, bh: i32) -> impl FnMut(i32, i32) -> u32 {
        move |x, y| {
            if y < top || y >= top + bh || x >= right || x < right - bw {
                return if y < top + bh + 4 { 2 } else { 1 }; // HTCAPTION / HTCLIENT
            }
            let third = bw / 3;
            if x >= right - third {
                HT_CLOSE
            } else if x >= right - 2 * third {
                HT_MAXBUTTON
            } else {
                HT_MINBUTTON
            }
        }
    }

    #[test]
    fn probe_finds_the_native_buttons_at_any_caption_height_and_scale() {
        // Standard Win32 caption, 100%.
        assert_eq!(probe_caption_buttons(fake(1000, 100, 138, 31), 1000, 100, 1.0), Some((138, 31)));
        // Explorer / Notepad with a tab row: a much taller caption.
        assert_eq!(probe_caption_buttons(fake(1000, 100, 138, 48), 1000, 100, 1.0), Some((138, 48)));
        // 150%.
        let (w, h) = probe_caption_buttons(fake(3000, 40, 207, 47), 3000, 40, 1.5).unwrap();
        assert!((w - 207).abs() <= 6 && h == 47, "{w}x{h}");
        // Maximised: shorter caption flush with the top.
        assert_eq!(probe_caption_buttons(fake(1920, 0, 138, 22), 1920, 0, 1.0), Some((138, 22)));
    }

    #[test]
    fn probe_gives_up_when_the_app_reports_no_caption_buttons() {
        // An app that draws its own buttons and answers HTCLIENT / HTCAPTION everywhere.
        assert_eq!(probe_caption_buttons(|_, _| 1, 1000, 100, 1.0), None);
        assert_eq!(probe_caption_buttons(|_, _| 2, 1000, 100, 1.0), None);
        // Implausibly tall "Close" (e.g. a whole side panel answering HTCLOSE).
        assert_eq!(probe_caption_buttons(|_, _| HT_CLOSE, 1000, 100, 1.0), None);
    }

    #[test]
    fn every_overlay_pixel_catches_the_mouse() {
        for (w, h) in [(138, 31), (207, 47), (276, 76)] {
            for corner in [0.0, 8.0, 16.0] {
                let px = render(w, h, &[0x202020], false, ORDER_YGR, corner);
                assert!(px.chunks(4).all(|p| p[3] >= MIN_HIT_ALPHA), "{w}x{h} corner {corner}: a pixel lets clicks through to the native buttons");
            }
        }
    }

    const STYLES: [u8; 4] = [STYLE_CLASSIC, STYLE_MUTED, STYLE_DOTS, STYLE_PILLS];
    const SIDES: [u8; 2] = [SIDE_RIGHT, SIDE_LEFT];

    /// Inside (or within 1.5 px of) one of the three buttons, for any style and side.
    fn in_button_of(w: i32, h: i32, x: i32, y: i32, style: u8, side: u8) -> bool {
        let (hw, hh) = button_half_extent(w, style);
        let cy = h as f32 * 0.5;
        (0..3).any(|slot| {
            let dx = (x as f32 + 0.5 - centre_of_slot(w, slot, side)).abs();
            let dy = (y as f32 + 0.5 - cy).abs();
            dx <= hw + 1.5 && dy <= hh + 1.5
        })
    }

    #[test]
    fn style_and_side_codes() {
        assert_eq!(style_code("traffic-classic"), STYLE_CLASSIC);
        assert_eq!(style_code("traffic-muted"), STYLE_MUTED);
        assert_eq!(style_code("minimal-dots"), STYLE_DOTS);
        assert_eq!(style_code("accent-pills"), STYLE_PILLS);
        assert_eq!(style_code("something-new"), STYLE_CLASSIC);
        assert_eq!(side_code("top-left"), SIDE_LEFT);
        assert_eq!(side_code("top-right"), SIDE_RIGHT);
        assert_eq!(side_code(""), SIDE_RIGHT);
    }

    /// The default look is untouched by styles and sides: `render` is the classic style on the right.
    #[test]
    fn the_default_is_the_classic_style_on_the_right() {
        for order in ORDERS {
            for hovered in [false, true] {
                let rows = [0x202020, 0x1E1E1E, 0x1C1C1C];
                assert_eq!(render(207, 47, &rows, hovered, order, 12.0), render_with(207, 47, &rows, hovered, order, 12.0, STYLE_CLASSIC, SIDE_RIGHT));
            }
        }
    }

    /// The blend rule holds for every style on both sides: outside the buttons, the corner and
    /// the soft edge, every pixel is exactly the row's title-bar colour.
    #[test]
    fn every_style_blends_on_both_sides() {
        for style in STYLES {
            for side in SIDES {
                for dpi in [96u32, 144, 192] {
                    let (w, h) = overlay_size(dpi, BASE_H);
                    let corner = 8.0 * scale_for(w);
                    for bg in BGS {
                        for hovered in [false, true] {
                            let px = render_with(w, h, &[bg], hovered, ORDER_YGR, corner, style, side);
                            let feather = feather_px(w);
                            for y in 0..h {
                                for x in 0..w {
                                    // The soft edge and the rounded corner swap ends on the left.
                                    let as_right = if side == SIDE_LEFT { w - 1 - x } else { x };
                                    if in_button_of(w, h, x, y, style, side) || as_right < feather || in_corner(w, as_right, y, corner) {
                                        continue;
                                    }
                                    let p = at(&px, w, x, y);
                                    assert_eq!((p.0, p.1, p.2, p.3), (rgb(bg).0, rgb(bg).1, rgb(bg).2, 255), "style {style} side {side} dpi {dpi} bg {bg:06X} at {x},{y}");
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    /// Each style draws its own colours, and on both sides the order reads left to right as set.
    #[test]
    fn every_style_shows_its_colours_in_the_configured_order() {
        let (w, h) = overlay_size(144, BASE_H);
        let bg = 0x202020u32;
        for style in STYLES {
            for side in SIDES {
                for order in ORDERS {
                    let px = render_with(w, h, &[bg], false, order, 0.0, style, side);
                    for (slot, id) in slot_buttons(order).iter().enumerate() {
                        let cx = centre_of_slot(w, slot, side) as i32;
                        let p = at(&px, w, cx, h / 2);
                        let (fr, fg, fb) = style_fill(style, *id);
                        let k = style_opacity(style);
                        let want = |c: f32, b: u8| (c * k + b as f32 * (1.0 - k)).round() as i32;
                        let (br, bgc, bb) = rgb(bg);
                        assert!((p.0 as i32 - want(fr, br)).abs() <= 1 && (p.1 as i32 - want(fg, bgc)).abs() <= 1 && (p.2 as i32 - want(fb, bb)).abs() <= 1, "style {style} side {side} order {order} slot {slot}: {p:?}");
                        assert_eq!(slot_at_side(w, cx, side), slot, "a click on the button lands on its slot");
                    }
                }
            }
        }
        // The styles really differ: a pill is wider than it is tall, the small dots are smaller,
        // the muted style has its outline colour at the rim.
        assert!(button_half_extent(w, STYLE_PILLS).0 > button_half_extent(w, STYLE_PILLS).1);
        assert!(button_half_extent(w, STYLE_DOTS).0 < button_half_extent(w, STYLE_CLASSIC).0);
        let px = render_with(w, h, &[bg], false, ORDER_GYR, 0.0, STYLE_MUTED, SIDE_RIGHT);
        let rim_x = (centre_of_slot(w, 0, SIDE_RIGHT) - button_radius(w) + 0.6) as i32;
        let rim = at(&px, w, rim_x, h / 2);
        let centre = at(&px, w, centre_of_slot(w, 0, SIDE_RIGHT) as i32, h / 2);
        assert!(rim.1 > centre.1, "muted: the rim ({rim:?}) is the brighter outline around the fill ({centre:?})");
    }

    /// On the left the overlay is the mirror image: buttons 18 px in from the left edge.
    #[test]
    fn the_left_side_mirrors_the_right() {
        let (w, h) = (138, 31);
        assert!((centre_of_slot(w, 0, SIDE_LEFT) - 18.0).abs() < 0.01);
        assert!((centre_of_slot(w, 2, SIDE_LEFT) - 58.0).abs() < 0.01);
        assert_eq!(slot_at_side(w, 0, SIDE_LEFT), 0);
        assert_eq!(slot_at_side(w, w - 1, SIDE_LEFT), 2);
        assert_eq!(slot_at_side(w, 0, SIDE_RIGHT), 0);
        assert_eq!(slot_at_side(w, w - 1, SIDE_RIGHT), 2);
        // The rounded corner moves to the top-left; every pixel still catches the mouse.
        let px = render_with(w, h, &[0x202020], false, ORDER_RYG, 8.0, STYLE_CLASSIC, SIDE_LEFT);
        assert!(at(&px, w, 0, 0).3 < 255 && at(&px, w, w - 1, 0).3 < 255, "corner on the left, soft edge on the right");
        assert_eq!(at(&px, w, 0, h - 1).3, 255);
        assert!(px.chunks(4).all(|p| p[3] >= MIN_HIT_ALPHA));
    }

    /// The patch over the native buttons is nothing but title bar, and catches every click.
    #[test]
    fn the_cover_is_only_title_bar() {
        for (w, h) in [(138, 31), (207, 47)] {
            let rows: Vec<u32> = (0..h).map(|y| 0x202020 + (y as u32) * 0x010101).collect();
            let px = render_cover(w, h, &rows, 8.0 * scale_for(w));
            assert!(px.chunks(4).all(|p| p[3] >= MIN_HIT_ALPHA));
            for y in 0..h {
                for x in feather_px(w)..w {
                    if in_corner(w, x, y, 8.0 * scale_for(w)) {
                        continue;
                    }
                    let p = at(&px, w, x, y);
                    assert_eq!((p.0, p.1, p.2, p.3), (rgb(rows[y as usize]).0, rgb(rows[y as usize]).1, rgb(rows[y as usize]).2, 255), "{x},{y}");
                }
            }
        }
    }

    #[test]
    fn the_left_side_is_only_used_where_the_title_bar_is_plain() {
        // A classic title bar: icon, then caption.
        let classic = |x: i32, y: i32| if y < 131 { if x < 130 { HT_SYSMENU } else { HT_CAPTION } } else { 1 };
        assert!(left_side_is_free(classic, 100, 100, 138, 31));
        // Tabs or a toolbar in the title bar answer "client": keep the buttons on the right.
        assert!(!left_side_is_free(|_, _| 1, 100, 100, 138, 31));
        // A back button part-way along is enough to refuse.
        assert!(!left_side_is_free(|x, _| if (160..190).contains(&x) { 1 } else { HT_CAPTION }, 100, 100, 138, 31));
        // A hung window (no answer) or a degenerate size.
        assert!(!left_side_is_free(|_, _| 0, 100, 100, 138, 31));
        assert!(!left_side_is_free(|_, _| HT_CAPTION, 100, 100, 4, 31));
    }

    // ---- Calibrated sampling (the "olive box on a dark title bar" report) ----

    /// A simulated screen row band: the title bar is `bar` everywhere except an app element
    /// (`elem`, e.g. a green pill) covering candidate strips `elem_cands` on rows `elem_rows`.
    fn scene(bar: u32, elem: u32, elem_rows: std::ops::Range<usize>, elem_cands: std::ops::Range<usize>) -> impl Fn(usize, usize) -> Option<u32> {
        move |y, i| Some(if elem_rows.contains(&y) && elem_cands.contains(&i) { elem } else { bar })
    }

    #[test]
    fn calibration_skips_app_content_beside_the_buttons() {
        let h = 31;
        let bar = 0x181D25;
        let truth = vec![Some(bar); h];
        // A green pill right next to the buttons on rows 7..30, two strips wide.
        let strip = scene(bar, 0x3A4E1A, 7..30, 0..2);
        let voters = calibrate(&truth, 6, &strip);
        for y in 0..h {
            let want: Voters = if (7..30).contains(&y) { 0b11_1100 } else { 0b1111 };
            assert_eq!(voters[y], want, "row {y}: the nearest {MAX_VOTERS} matching strips");
        }
        // The old single-strip read paints those rows green; the calibrated read never does.
        let base = vec![bar; h];
        assert!(follow(&base, &base, &voters, &strip).iter().all(|&c| c == bar));
    }

    #[test]
    fn a_real_caption_change_is_followed_on_every_row() {
        let h = 31;
        let (active, inactive) = (0x202020, 0x2B2B2B);
        let truth = vec![Some(active); h];
        // Rows 7..30 have no clean strip at all (the element spans every candidate).
        let voters = calibrate(&truth, 4, scene(active, 0x3A4E1A, 7..30, 0..4));
        assert!(voters[7..30].iter().all(|v| *v == 0) && voters[..7].iter().all(|v| *v != 0));
        // Deactivation: the title bar fades to the inactive colour, the element stays.
        let base = vec![active; h];
        let rows = follow(&base, &base, &voters, scene(inactive, 0x3A4E1A, 7..30, 0..4));
        assert!(rows.iter().all(|&c| c == inactive), "rows without a clean strip move with the rest: {rows:06X?}");
    }

    #[test]
    fn content_moving_into_a_strip_is_outvoted() {
        let h = 31;
        let bar = 0xF3F3F3;
        let voters = calibrate(&vec![Some(bar); h], 3, scene(bar, 0, 0..0, 0..0));
        assert!(voters.iter().all(|v| *v == 0b111));
        let base = vec![bar; h];
        // A hover highlight appears in the nearest strip on rows 8..20.
        let rows = follow(&base, &base, &voters, scene(bar, 0xDADADA, 8..20, 0..1));
        assert!(rows.iter().all(|&c| c == bar), "{rows:06X?}");
        // Later the window deactivates with the highlight still there: every row follows.
        let rows = follow(&base, &rows, &voters, scene(0xFAFAFA, 0xDADADA, 8..20, 0..1));
        assert!(rows.iter().all(|&c| c == 0xFAFAFA), "{rows:06X?}");
        // A row with a single strip whose strip changes on its own takes the title bar's change.
        let one = [0b1, 0b1, 0b1, 0b1];
        let rows = follow(&[bar; 4], &[bar; 4], &one, |y, _| Some(if y == 2 { 0x404040 } else { bar }));
        assert_eq!(rows, vec![bar; 4]);
    }

    #[test]
    fn something_passing_over_the_title_bar_is_never_kept() {
        // The "lines still there" report: a light band sweeps over the title bar beside the
        // buttons (an animation, a layered window WindowFromPoint cannot see), more rows at one
        // read, fewer at the next. The old follow took the band where most rows changed, then
        // kept it where only a few rows changed back, and stopped reading those rows for good.
        let h = 34;
        let bar = 0x1E2C33;
        let voters = calibrate(&vec![Some(bar); h], 6, scene(bar, 0, 0..0, 0..0));
        let base = vec![bar; h];
        let mut rows = base.clone();
        for band in [0..30, 6..30, 6..15, 25..34, 6..9, 0..0] {
            rows = follow(&base, &rows, &voters, scene(bar, 0xB3B7BB, band, 0..6));
        }
        assert!(rows.iter().all(|&c| c == bar), "{rows:06X?}");
        // The same with the band over the nearest strips only: it never shows at all.
        let mut rows = base.clone();
        for band in [0..30, 6..15, 25..34] {
            rows = follow(&base, &rows, &voters, scene(bar, 0xB3B7BB, band, 0..2));
            assert!(rows.iter().all(|&c| c == bar), "{rows:06X?}");
        }
    }

    #[test]
    fn covered_rows_and_gradients() {
        let base = [0x101010, 0x111111, 0x121212];
        // A window in front covers the strip on one row: it moves with the rows that can be read.
        let rows = follow(&base, &base, &[1, 1, 1], |y, _| if y == 1 { None } else { Some(base[y] + 0x0F0F0F) });
        assert_eq!(rows, vec![0x1F1F1F, 0x202020, 0x212121], "+15, the average change");
        // Drifts within the tolerance (a gradient settling) are taken exactly.
        let rows = follow(&base[..2], &base[..2], &[1, 1], |y, _| Some(if y == 0 { 0x111111 } else { 0x121212 }));
        assert_eq!(rows, vec![0x111111, 0x121212]);
        // Nothing calibrated or nothing readable: the colours painted after calibration.
        assert_eq!(follow(&[0xABCDEF], &[0x000000], &[0], |_, _| Some(0)), vec![0xABCDEF]);
        assert_eq!(follow(&[0xABCDEF], &[0x000000], &[1], |_, _| None), vec![0xABCDEF]);
    }

    #[test]
    fn a_read_under_the_overlay_that_is_not_the_title_bar_is_not_painted() {
        // The first reported screenshot: a plain dark-green title bar, but the read under the
        // overlay caught other pixels (light lines on rows 3..15, app green on rows 20..34).
        let h = 34;
        let bar = 0x162312;
        let truth: Vec<Option<u32>> = (0..h)
            .map(|y| {
                Some(match y {
                    4 | 8 | 9 => 0xD8E6D2,
                    3 | 5..=7 | 10 | 13 | 14 => 0x7F8D79,
                    20..=22 => 0x1C3611,
                    23..=33 => 0x314827,
                    _ => bar,
                })
            })
            .collect();
        let strip = scene(bar, 0, 0..0, 0..0);
        let voters = calibrate(&truth, 4, &strip);
        let rows = fill_rows(&checked_truth(&truth, &voters, |_| true), 0);
        assert!(rows.iter().all(|&c| c == bar), "{rows:06X?}");
        // Later reads follow the strips on every row, including the ones that had no vote.
        assert!(follow(&rows, &rows, &voters, &strip).iter().all(|&c| c == bar));
    }

    #[test]
    fn rows_with_nothing_read_under_the_overlay_take_the_strips_colour() {
        let bar = 0x1E2C33;
        // Every strip plain: that colour.
        assert_eq!(strip_consensus(4, |_| Some(bar)), Some(bar));
        // App content in the nearest two strips: the plain title bar the rest agree on.
        assert_eq!(strip_consensus(5, |i| Some(if i < 2 { 0x3A4E1A } else { bar })), Some(bar));
        // A tie goes to the nearest strip; nothing readable gives nothing (never a made-up grey).
        assert_eq!(strip_consensus(2, |i| Some(if i == 0 { bar } else { 0xFFFFFF })), Some(bar));
        assert_eq!(strip_consensus(3, |_| None), None);
        assert_eq!(strip_consensus(0, |_| Some(bar)), None);
        // The whole read: nothing owned under the overlay, strips plain; every row is the bar and
        // calibrates, so later reads follow it.
        let h = 31;
        let strip = scene(bar, 0, 0..0, 0..0);
        let truth: Vec<Option<u32>> = (0..h).map(|y| strip_consensus(4, |i| strip(y, i))).collect();
        let voters = calibrate(&truth, 4, &strip);
        assert!(voters.iter().all(|v| *v != 0));
        assert!(fill_rows(&checked_truth(&truth, &voters, |_| true), 0x18181B).iter().all(|&c| c == bar));
    }

    #[test]
    fn rows_without_a_clean_strip_do_not_drift_over_many_reads() {
        let h = 31;
        let bar = 0x1E2C33;
        // Rows 7..30 have no clean strip (content beside the buttons on every candidate), and
        // they are a little lighter than the top rows (a gradient).
        let el = 0x2A6F86;
        let low = 0x2E3C43;
        let truth: Vec<Option<u32>> = (0..h).map(|y| Some(if (7..30).contains(&y) { low } else { bar })).collect();
        let calm = scene(bar, el, 7..30, 0..4);
        let voters = calibrate(&truth, 4, &calm);
        let base = fill_rows(&truth, 0);
        // The title bar flashes white and back (a hover glow, a light flyout passing) 50 times.
        let lit = scene(0xFFFFFF, el, 7..30, 0..4);
        let mut rows = base.clone();
        for _ in 0..50 {
            rows = follow(&base, &rows, &voters, &lit);
            rows = follow(&base, &rows, &voters, &calm);
        }
        assert_eq!(rows, base, "{rows:06X?}");
    }

    #[test]
    fn checked_truth_keeps_real_title_bars() {
        let h = 31;
        // App content beside the buttons on every candidate: the plain read under the buttons stays.
        let bar = 0x202020;
        let truth = vec![Some(bar); h];
        let voters = calibrate(&truth, 4, scene(bar, 0x3A4E1A, 7..30, 0..4));
        assert_eq!(checked_truth(&truth, &voters, |_| true), truth);
        // A gradient whose middle rows have no clean strip: those rows keep their own colour.
        let grad: Vec<Option<u32>> = (0..h as u32).map(|y| Some(0x10_10_10 + y * 0x01_01_01)).collect();
        let voters: Vec<Voters> = (0..h).map(|y| if (8..24).contains(&y) { 0 } else { 1 }).collect();
        assert_eq!(checked_truth(&grad, &voters, |_| true), grad);
        // A row no strip could be read on (a window in front beside the overlay) is believed.
        let odd = {
            let mut t = vec![Some(bar); 3];
            t[1] = Some(0xFFFFFF);
            t
        };
        assert_eq!(checked_truth(&odd, &[1, 0, 1], |y| y != 1), odd);
        assert_eq!(checked_truth(&odd, &[1, 0, 1], |_| true), vec![Some(bar); 3]);
        // Rows another window covers under the overlay stay unknown; nothing checked keeps the read.
        assert_eq!(checked_truth(&[Some(bar), None], &[1, 0], |_| true), vec![Some(bar), None]);
        assert_eq!(checked_truth(&odd, &[0, 0, 0], |_| true), odd);
    }

    #[test]
    fn rows_covered_under_the_overlay_take_the_nearest_truth() {
        assert_eq!(fill_rows(&[None, Some(1), None, None, Some(4)], 9), vec![1, 1, 1, 4, 4]);
        assert_eq!(fill_rows(&[None, None], 0xFF123456), vec![0x123456, 0x123456]);
        assert!(close_rgb(0x101010, 0x131313, MATCH_TOL) && !close_rgb(0x101010, 0x141010, MATCH_TOL));
    }

    #[test]
    fn candidate_strips_stay_inside_the_title_bar() {
        for dpi in DPIS {
            let (w, _) = overlay_size(dpi, BASE_H);
            let (gap, cols) = sample_strip(w);
            assert!(candidate_strips(w, 0).is_empty());
            assert!(candidate_strips(w, gap + cols / 2).is_empty(), "no room, no strip");
            let c = candidate_strips(w, 2000);
            assert_eq!(c.len() as i32, MAX_CANDIDATES);
            assert_eq!(c[0], gap);
            for room in [40, 90, 300] {
                for d in candidate_strips(w, room) {
                    assert!(d >= gap && d + cols <= room, "dpi {dpi} room {room} strip at {d}");
                }
            }
        }
    }

    // ---- Wide native buttons (a sliver of a native button showed beside the dots) ----

    #[test]
    fn padding_covers_wide_native_buttons_without_moving_the_dots() {
        for dpi in [96u32, 144, 192] {
            let (w, h) = overlay_size(dpi, BASE_H);
            let pad = pad_for(w, Some(w + 46 * dpi as i32 / 96));
            assert!(pad > 0);
            let bg = 0x202020;
            for side in SIDES {
                let plain = render_with(w, h, &[bg], false, ORDER_YGR, 0.0, STYLE_CLASSIC, side);
                let wide = render_padded(w, pad, h, &[bg], false, ORDER_YGR, 0.0, STYLE_CLASSIC, side);
                let total = w + pad;
                assert_eq!(wide.len(), (total * h * 4) as usize);
                // The standard part is pixel-identical, except the soft edge, which moves out.
                let feather = feather_px(w);
                let off = if side == SIDE_LEFT { 0 } else { pad };
                for y in 0..h {
                    for x in 0..w {
                        let as_right = if side == SIDE_LEFT { w - 1 - x } else { x };
                        if as_right < feather {
                            continue;
                        }
                        assert_eq!(at(&plain, w, x, y), at(&wide, total, x + off, y), "dpi {dpi} side {side} at {x},{y}");
                    }
                }
                // The padding is plain title bar (soft edge at its outer end) and catches clicks.
                for y in 0..h {
                    for i in feather..pad {
                        let x = if side == SIDE_LEFT { total - 1 - i } else { i };
                        assert_eq!(at(&wide, total, x, y), (0x20, 0x20, 0x20, 255));
                    }
                }
                assert!(wide.chunks(4).all(|p| p[3] >= MIN_HIT_ALPHA));
                // Clicks: every button's centre lands on its slot; the padding on the nearest one.
                for slot in 0..3 {
                    let cx = centre_of_slot(w, slot, side) as i32 + off;
                    assert_eq!(slot_at_padded(total, pad, cx, side), slot);
                }
                let (outer, outer_slot) = if side == SIDE_LEFT { (total - 1, 2) } else { (0, 0) };
                assert_eq!(slot_at_padded(total, pad, outer, side), outer_slot);
            }
        }
        assert_eq!(pad_for(138, None), 0);
        assert_eq!(pad_for(138, Some(120)), 0);
        assert_eq!(pad_for(138, Some(184)), 46);
        assert_eq!(pad_for(138, Some(1000)), 138, "capped");
        assert_eq!(render_padded(138, 0, 31, &[0x202020], true, ORDER_RYG, 8.0, STYLE_PILLS, SIDE_LEFT), render_with(138, 31, &[0x202020], true, ORDER_RYG, 8.0, STYLE_PILLS, SIDE_LEFT));
    }
}
