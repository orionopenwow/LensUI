//! Known title-bar colour for Lens's window buttons (docs/WINDOW_STYLING.md, "Lens sets the
//! colour, then paints"). Pure and platform-free, so every rule here is unit-tested on any machine.
//!
//! The old overlay guessed the title bar's colour by reading the screen row by row. Every wrong
//! guess (a fade, an animation, title text, Mica) left a strip around the dots. On Windows 11 Lens
//! already sets each standard title bar's colour itself (`DWMWA_CAPTION_COLOR`), so for those
//! windows the overlay paints that exact colour and only *checks* the screen: it shows once a
//! strip beside the overlay agrees, and stays away (Windows' own buttons show) when the screen
//! keeps disagreeing. Apps that draw their own title bar (browsers, Electron, Store apps, the new
//! File Explorer and Terminal) ignore `DWMWA_CAPTION_COLOR`, so they keep Windows' buttons unless
//! the person opts in to the old guessing overlay (`windowControls.customTitleBars`).
#![cfg_attr(not(windows), allow(dead_code))]

/// Who draws a window's title bar.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TitleBar {
    /// Windows (DWM) draws it in the non-client area, so `DWMWA_CAPTION_COLOR` sets its colour.
    Native,
    /// The app draws it inside its own client area; Lens can't set or know its colour.
    Custom,
}

/// Where the overlay's background colour comes from for one window.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Source {
    /// Lens set the title bar to this colour (0x00RRGGBB); paint it, then check.
    Known(u32),
    /// Read the screen (the old overlay). Only when the person opted in.
    Sampled,
    /// No overlay: Windows' own buttons stay.
    Leave,
}

/// Minimum height (at 96 DPI) of a non-client caption for it to count as Windows-drawn. A
/// maximised standard window's caption is about 23 px; apps that remove the caption keep 0–8 px
/// (a resize border at most).
pub const MIN_NATIVE_CAPTION_96: f32 = 18.0;

/// Classifies a title bar from where the window's client area starts. `frame_top` is the top of
/// the visible frame (`DWMWA_EXTENDED_FRAME_BOUNDS`), `client_top` the client area's top in
/// screen pixels. A Windows-drawn caption sits between them.
pub fn title_bar_kind(frame_top: i32, client_top: i32, dpi: u32) -> TitleBar {
    let scale = dpi.max(96) as f32 / 96.0;
    let caption = client_top - frame_top;
    if caption as f32 >= (MIN_NATIVE_CAPTION_96 * scale).floor() {
        TitleBar::Native
    } else {
        TitleBar::Custom
    }
}

/// Window classes whose title bar is always drawn by the app, whatever the client area says:
/// Chromium and every Electron app (Chrome, Edge, Brave, Opera, Vivaldi, VS Code, Discord, Slack,
/// Teams), Firefox, Store and WinUI apps, Windows Terminal and the tabbed File Explorer. A belt to
/// `title_bar_kind`'s braces: a window of these classes never gets a known-colour overlay.
pub const APP_DRAWN_CLASSES: &[&str] = &[
    "chrome_widgetwin_",
    "mozillawindowclass",
    "applicationframewindow",
    "windows.ui.core.corewindow",
    "winuidesktopwin32windowclass",
    "cascadia_hosting_window_class",
    "cabinetwclass",
];

/// Whether a window class is one whose title bar the app draws itself (case-insensitive prefix).
pub fn app_draws_title_bar(class: &str) -> bool {
    let c = class.to_ascii_lowercase();
    APP_DRAWN_CLASSES.iter().any(|k| c.starts_with(k))
}

/// [`title_bar_kind`] with the class guard: app-drawn classes are always `Custom`.
pub fn title_bar_kind_for(class: &str, frame_top: i32, client_top: i32, dpi: u32) -> TitleBar {
    if app_draws_title_bar(class) {
        TitleBar::Custom
    } else {
        title_bar_kind(frame_top, client_top, dpi)
    }
}

/// The one decision per window. `known` is the colour Lens set on the window's title bar, or
/// `None` where it can't (Windows 10, frame styling off). `custom_opt_in` is
/// `windowControls.customTitleBars`. `gave_up`: the screen kept disagreeing with `known` for this
/// window (see [`Check`]).
pub fn source(kind: TitleBar, known: Option<u32>, custom_opt_in: bool, gave_up: bool) -> Source {
    match (kind, known) {
        (TitleBar::Native, Some(c)) if !gave_up => Source::Known(c),
        _ if custom_opt_in => Source::Sampled,
        _ => Source::Leave,
    }
}

/// A Windows COLORREF (0x00BBGGRR) as 0x00RRGGBB.
pub fn bgr_to_rgb(c: u32) -> u32 {
    ((c & 0xFF) << 16) | (c & 0xFF00) | ((c >> 16) & 0xFF)
}

/// Largest per-channel difference between two 0x00RRGGBB colours.
pub fn delta(a: u32, b: u32) -> u32 {
    let ch = |c: u32, s: u32| ((c >> s) & 0xFF) as i32;
    [16, 8, 0].iter().map(|&s| (ch(a, s) - ch(b, s)).unsigned_abs()).max().unwrap_or(0)
}

/// How close the screen must be to the colour Lens set (screen reads are exact on a plain DWM
/// caption; this only allows for colour rounding).
pub const MATCH_TOLERANCE: u32 = 6;

/// What one check of the screen found.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Seen {
    /// The title bar beside the overlay shows the colour Lens set.
    Match,
    /// The title bar beside the overlay shows something else on most rows.
    Mismatch,
    /// Nothing beside the overlay could be read (a window in front, no room).
    Unknown,
}

/// Judges one read. `rows[y]` holds the readable strips beside the overlay on that row (`None`
/// where another window covers the strip). A row matches when any of its strips shows `known`
/// (title text or an app element may cover the others); the read matches when most readable rows
/// do. Only the middle of the caption is passed in, away from the window border.
pub fn judge(known: u32, rows: &[Vec<Option<u32>>]) -> Seen {
    let mut readable = 0;
    let mut matching = 0;
    for row in rows {
        let strips: Vec<u32> = row.iter().flatten().copied().collect();
        if strips.is_empty() {
            continue;
        }
        readable += 1;
        if strips.iter().any(|&c| delta(c, known) <= MATCH_TOLERANCE) {
            matching += 1;
        }
    }
    if readable == 0 {
        Seen::Unknown
    } else if matching * 2 > readable {
        Seen::Match
    } else {
        Seen::Mismatch
    }
}

/// Lens gives up on a window's known colour only after at least this many mismatching reads in a
/// row that span at least [`GIVE_UP_AFTER_MS`]: a burst of reads during a maximise, snap or open
/// animation (many syncs within a few hundred ms) must never give up on a window whose title bar
/// is simply still moving. The dots are hidden from the first mismatch either way.
pub const GIVE_UP_AFTER: u8 = 3;
pub const GIVE_UP_AFTER_MS: u64 = 1_500;
/// A new overlay with nothing readable beside it shows after this long anyway (the colour is
/// known; only the check was impossible).
pub const SHOW_UNCHECKED_AFTER_MS: u64 = 400;

/// Per-window state of the check.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct Check {
    pub misses: u8,
    /// When the current run of mismatches started.
    pub first_miss_ms: u64,
    pub confirmed: bool,
    pub gave_up: bool,
}

impl Check {
    /// Folds one read, taken at `now_ms`, in.
    pub fn record(self, seen: Seen, now_ms: u64) -> Check {
        match seen {
            Seen::Match => Check { misses: 0, first_miss_ms: 0, confirmed: true, gave_up: false },
            Seen::Unknown => self,
            Seen::Mismatch => {
                let misses = self.misses.saturating_add(1);
                let first_miss_ms = if self.misses == 0 { now_ms } else { self.first_miss_ms };
                let long = now_ms.saturating_sub(first_miss_ms) >= GIVE_UP_AFTER_MS;
                Check { misses, first_miss_ms, confirmed: self.confirmed && misses < 2, gave_up: self.gave_up || (misses >= GIVE_UP_AFTER && long) }
            }
        }
    }

    /// Whether the overlay may be on screen. A known colour shows once a read confirmed it, or
    /// after a short wait when nothing could be read; never after the screen kept disagreeing,
    /// and never while the latest read disagreed.
    pub fn may_show(&self, age_ms: u64) -> bool {
        if self.gave_up || self.misses > 0 {
            return false;
        }
        self.confirmed || age_ms >= SHOW_UNCHECKED_AFTER_MS
    }
}

// ---- Title bars the app draws itself: read from the window's own picture -----------------------
//
// Lens can't set these colours, so it reads them, but never from the screen under the dots (which
// shows the dots, or whatever the screen was passing through). It asks Windows for a picture of
// just that window (`PrintWindow` with `PW_RENDERFULLCONTENT`: what the app drew, with no other
// window and no Lens overlay in it) and takes each row under the dots from there. The picture is
// trusted only when (a) every row under the dots is one plain colour apart from the native
// glyphs, and (b) the picture agrees with the screen beside the dots, where nothing of Lens is.
// Otherwise the dots hide and Windows' own buttons show.

/// Share of a row that must be its median colour (within [`PLAIN_TOLERANCE`]) for the row to
/// count as plain title bar. Native caption glyphs cover well under a fifth of a row.
pub const PLAIN_SHARE: f32 = 0.7;
/// How close a pixel must be to its row's colour to count as that colour.
pub const PLAIN_TOLERANCE: u32 = 4;

/// Why a picture can't be used.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PictureFail {
    /// The block isn't inside the picture.
    Outside,
    /// This row under the dots is not one plain colour (an image theme, a hovered native button).
    NotPlain(usize),
}

/// The title bar's colour on each row under the overlay, from a window picture. `pic` is the
/// whole picture (0x00RRGGBB, row-major, `pic_w` wide); the overlay covers `w` × `h` pixels from
/// (`x0`, `y0`) in picture coordinates.
pub fn picture_rows(pic: &[u32], pic_w: usize, x0: i32, y0: i32, w: i32, h: i32) -> Result<Vec<u32>, PictureFail> {
    if x0 < 0 || y0 < 0 || w <= 0 || h <= 0 || (x0 + w) as usize > pic_w || pic.len() < (y0 + h) as usize * pic_w {
        return Err(PictureFail::Outside);
    }
    let mut rows = Vec::with_capacity(h as usize);
    for y in 0..h as usize {
        let start = (y0 as usize + y) * pic_w + x0 as usize;
        let row: Vec<u32> = pic[start..start + w as usize].iter().map(|c| c & 0x00FF_FFFF).collect();
        let mut sorted = row.clone();
        sorted.sort_by_key(|c| ((c >> 16) & 255) + ((c >> 8) & 255) + (c & 255));
        let median = sorted[sorted.len() / 2];
        let plain = row.iter().filter(|&&c| delta(c, median) <= PLAIN_TOLERANCE).count();
        if (plain as f32) < PLAIN_SHARE * row.len() as f32 {
            return Err(PictureFail::NotPlain(y));
        }
        rows.push(median);
    }
    Ok(rows)
}

/// How close the picture and the screen must be beside the overlay.
pub const AGREE_TOLERANCE: u32 = 3;

/// Whether a window picture shows what the screen shows beside the overlay. `picture[y][i]` and
/// `screen[y][i]` are the same strip on the same row (`None` where it can't be read, e.g. another
/// window covers it on screen). Some apps hand back a blank or stale picture; this is what keeps
/// those from colouring the dots.
pub fn picture_agrees(picture: &[Vec<Option<u32>>], screen: &[Vec<Option<u32>>]) -> Seen {
    let (mut compared, mut agree) = (0, 0);
    for (p, s) in picture.iter().zip(screen) {
        for (a, b) in p.iter().zip(s) {
            if let (Some(a), Some(b)) = (a, b) {
                compared += 1;
                if delta(*a, *b) <= AGREE_TOLERANCE {
                    agree += 1;
                }
            }
        }
    }
    if compared == 0 {
        Seen::Unknown
    } else if agree * 4 >= compared * 3 {
        Seen::Match
    } else {
        Seen::Mismatch
    }
}

/// A fresh picture is taken at most this often per window, and at least this often while the
/// dots show (on top of one after every focus, move, resize or change beside the dots).
pub const PICTURE_MIN_GAP_MS: u64 = 150;
pub const PICTURE_EVERY_MS: u64 = 700;

#[cfg(test)]
mod tests {
    use super::*;

    const DPIS: [u32; 6] = [96, 120, 144, 168, 192, 240];

    #[test]
    fn standard_and_maximised_captions_are_native_at_every_scale() {
        for dpi in DPIS {
            let s = dpi as f32 / 96.0;
            for caption_96 in [31.0f32, 23.0, 20.0] {
                let top = 100;
                let client = top + (caption_96 * s).round() as i32;
                assert_eq!(title_bar_kind(top, client, dpi), TitleBar::Native, "{caption_96} px at {dpi}");
            }
        }
    }

    #[test]
    fn apps_that_draw_their_own_title_bar_are_custom() {
        for dpi in DPIS {
            let s = dpi as f32 / 96.0;
            // Chrome, Electron, WinUI: client starts at the frame (or inside a thin resize band).
            for band_96 in [0.0f32, 1.0, 4.0, 8.0] {
                let client = 50 + (band_96 * s).round() as i32;
                assert_eq!(title_bar_kind(50, client, dpi), TitleBar::Custom, "{band_96} px at {dpi}");
            }
            // Client above the visible frame (extended into the invisible border).
            assert_eq!(title_bar_kind(50, 42, dpi), TitleBar::Custom);
        }
    }

    #[test]
    fn source_paints_known_colour_only_on_native_title_bars() {
        let c = 0x0F222B;
        assert_eq!(source(TitleBar::Native, Some(c), false, false), Source::Known(c));
        assert_eq!(source(TitleBar::Native, Some(c), true, false), Source::Known(c), "opt-in never overrides a known colour");
        assert_eq!(source(TitleBar::Custom, Some(c), false, false), Source::Leave);
        assert_eq!(source(TitleBar::Custom, Some(c), true, false), Source::Sampled);
        // Windows 10 / styling off: no known colour.
        assert_eq!(source(TitleBar::Native, None, false, false), Source::Leave);
        assert_eq!(source(TitleBar::Native, None, true, false), Source::Sampled);
        // The screen disagreed: Windows' own buttons, or the opt-in guess.
        assert_eq!(source(TitleBar::Native, Some(c), false, true), Source::Leave);
        assert_eq!(source(TitleBar::Native, Some(c), true, true), Source::Sampled);
    }

    #[test]
    fn colorref_converts_to_rgb() {
        assert_eq!(bgr_to_rgb(0x002B_220F), 0x000F_222B);
        assert_eq!(bgr_to_rgb(0x00FF_0000), 0x0000_00FF);
        assert_eq!(bgr_to_rgb(bgr_to_rgb(0x0012_3456)), 0x0012_3456);
    }

    #[test]
    fn delta_is_the_largest_channel_difference() {
        assert_eq!(delta(0x102030, 0x102030), 0);
        assert_eq!(delta(0x102030, 0x132030), 3);
        assert_eq!(delta(0x000000, 0xFFFFFF), 255);
    }

    fn rows(n: usize, strips: &[Option<u32>]) -> Vec<Vec<Option<u32>>> {
        vec![strips.to_vec(); n]
    }

    #[test]
    fn judge_matches_when_any_strip_shows_the_colour() {
        let k = 0x0F222B;
        assert_eq!(judge(k, &rows(8, &[Some(k)])), Seen::Match);
        // Title text in the nearest strip, plain caption further out.
        assert_eq!(judge(k, &rows(8, &[Some(0xEEEEEE), Some(k + 0x000102)])), Seen::Match);
        // The reported screenshot: the overlay's rows were these, the caption 0x0F222B.
        let wrong = [0x16222Bu32, 0x1C252B, 0x28394B, 0x2C3E48, 0x38414A];
        let rs: Vec<Vec<Option<u32>>> = wrong.iter().map(|&c| vec![Some(c)]).collect();
        assert_eq!(judge(k, &rs), Seen::Mismatch);
    }

    #[test]
    fn judge_is_unknown_when_nothing_is_readable() {
        assert_eq!(judge(1, &[]), Seen::Unknown);
        assert_eq!(judge(1, &rows(5, &[None, None])), Seen::Unknown);
    }

    #[test]
    fn judge_needs_most_readable_rows() {
        let k = 0x202020;
        let mut rs = rows(3, &[Some(k)]);
        rs.extend(rows(5, &[Some(0xFFFFFF)]));
        assert_eq!(judge(k, &rs), Seen::Mismatch);
        let mut rs = rows(5, &[Some(k)]);
        rs.extend(rows(3, &[Some(0xFFFFFF)]));
        rs.extend(rows(4, &[None]));
        assert_eq!(judge(k, &rs), Seen::Match);
    }

    #[test]
    fn check_shows_once_confirmed_and_hides_on_disagreement() {
        let c = Check::default();
        assert!(!c.may_show(0), "a new overlay waits for a check");
        assert!(c.may_show(SHOW_UNCHECKED_AFTER_MS), "nothing readable: the known colour shows after a short wait");
        let c = c.record(Seen::Match, 0);
        assert!(c.may_show(0));
        let c = c.record(Seen::Unknown, 0);
        assert!(c.may_show(0), "a covered strip changes nothing");
        let c = c.record(Seen::Mismatch, 0);
        assert!(!c.may_show(10_000), "hidden at once while the screen disagrees");
        let c = c.record(Seen::Match, 0);
        assert!(c.may_show(0), "a fade that ends in the right colour shows again");
    }

    #[test]
    fn check_gives_up_after_repeated_disagreement() {
        // A burst of mismatches during a maximise or snap animation: hidden, never given up.
        let mut c = Check::default();
        for i in 0..20u64 {
            c = c.record(Seen::Mismatch, 10_000 + i * 50);
            assert!(!c.gave_up, "a 1 s burst must not give up ({i})");
            assert!(!c.may_show(10_000));
        }
        assert!(c.record(Seen::Match, 11_100).may_show(0), "the animation ends: the dots show again");
        // Disagreement that lasts: given up.
        let mut c = Check::default();
        for i in 0..8u64 {
            c = c.record(Seen::Mismatch, 20_000 + i * 220);
        }
        assert!(c.gave_up, "1.5 s of disagreement gives up");
        assert!(!c.record(Seen::Unknown, 0).may_show(10_000));
        // A later match revives it (a window that finally painted its caption).
        assert!(c.record(Seen::Match, 0).may_show(0));
    }

    #[test]
    fn browsers_electron_store_apps_are_custom_whatever_their_client_area_says() {
        for class in ["Chrome_WidgetWin_1", "Chrome_WidgetWin_0", "MozillaWindowClass", "ApplicationFrameWindow", "Windows.UI.Core.CoreWindow", "WinUIDesktopWin32WindowClass", "CASCADIA_HOSTING_WINDOW_CLASS", "CabinetWClass"] {
            assert!(app_draws_title_bar(class), "{class}");
            // Even if the client area starts a full caption below the frame.
            assert_eq!(title_bar_kind_for(class, 0, 31, 96), TitleBar::Custom, "{class}");
        }
        for class in ["Notepad", "MSPaintApp", "RegEdit_RegEdit", "TaskManagerWindow", "#32770", "MMCMainFrame"] {
            assert!(!app_draws_title_bar(class), "{class}");
            assert_eq!(title_bar_kind_for(class, 0, 31, 96), TitleBar::Native, "{class}");
        }
    }

    /// A picture `w` × `h` of one colour with native glyph strokes drawn on rows 4..8.
    fn pic(w: usize, h: usize, bar: u32) -> Vec<u32> {
        let mut v = vec![bar; w * h];
        for y in 4..8.min(h) {
            for x in (10..w).step_by(23).take(3) {
                v[y * w + x] = 0xE6E6E6;
            }
        }
        v
    }

    #[test]
    fn picture_rows_reads_each_row_and_ignores_glyphs() {
        let (w, h) = (300usize, 40usize);
        let p = pic(w, h, 0x202124);
        let rows = picture_rows(&p, w, 150, 2, 138, 30).unwrap();
        assert_eq!(rows, vec![0x202124; 30]);
        // A tab strip that darkens down the rows: each row keeps its own colour.
        let mut g = vec![0u32; w * h];
        for y in 0..h {
            for x in 0..w {
                g[y * w + x] = 0x101010 + y as u32 * 0x010101;
            }
        }
        let rows = picture_rows(&g, w, 150, 0, 138, 30).unwrap();
        assert_eq!(rows[0], 0x101010);
        assert_eq!(rows[29], 0x101010 + 29 * 0x010101);
    }

    #[test]
    fn picture_rows_refuses_what_is_not_plain_title_bar() {
        let (w, h) = (300usize, 40usize);
        // A hovered native Close button: a red block over a third of the overlay.
        let mut p = pic(w, h, 0x202124);
        for y in 0..30 {
            for x in 240..288 {
                p[y * w + x] = 0xC42B1C;
            }
        }
        assert_eq!(picture_rows(&p, w, 150, 0, 138, 30), Err(PictureFail::NotPlain(0)));
        // An image theme: noise.
        let n: Vec<u32> = (0..w * h).map(|i| (i as u32).wrapping_mul(2654435761) & 0xFFFFFF).collect();
        assert!(matches!(picture_rows(&n, w, 150, 0, 138, 30), Err(PictureFail::NotPlain(_))));
        // Outside the picture.
        assert_eq!(picture_rows(&p, w, 200, 0, 138, 30), Err(PictureFail::Outside));
        assert_eq!(picture_rows(&p, w, -1, 0, 138, 30), Err(PictureFail::Outside));
    }

    #[test]
    fn picture_must_agree_with_the_screen_beside_the_dots() {
        let row = |v: &[Option<u32>]| v.to_vec();
        let pic = vec![row(&[Some(0x202124), Some(0x202124)]); 6];
        assert_eq!(picture_agrees(&pic, &pic), Seen::Match);
        // A blank picture (some apps): black where the screen shows the title bar.
        let blank = vec![row(&[Some(0), Some(0)]); 6];
        assert_eq!(picture_agrees(&blank, &pic), Seen::Mismatch);
        // Covered on screen: nothing to compare.
        let covered = vec![row(&[None, None]); 6];
        assert_eq!(picture_agrees(&pic, &covered), Seen::Unknown);
        // One strip differs (a tab moved between picture and screen read): still agrees.
        let mut moved = pic.clone();
        moved[0][1] = Some(0x35363A);
        assert_eq!(picture_agrees(&pic, &moved), Seen::Match);
    }

    // The paint side needs no test here: with a known colour every row is that colour, and
    // caption_paint::tests::every_non_button_pixel_is_the_title_bar_colour proves uniform rows blend
    // exactly at every DPI, caption height, order, hover and corner radius.
}
