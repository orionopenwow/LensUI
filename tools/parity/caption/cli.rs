// Window-button blend parity: runs Lens's real overlay code (src-tauri/src/caption_paint.rs) on a
// simulated title bar for one case and reports how far the result strays from the title bar.
// Built and driven by tools/parity/caption/run.mjs; no crates, so plain `rustc` builds it.
//
// Input on stdin, one case per line (space separated):
//   <out.ppm> <dpi> <order> <hovered 0|1> <corner 0|4|8> <caption_hex> <base_h> <caption_rows> <gradient 0|1> <content_hex> [single] [style=0..3] [side=0|1]
//   style: 0 classic, 1 soft, 2 small dots, 3 pills (windowControls.style); side: 0 right, 1 left
//   (windowControls.position). On the left the overlay is at the window's left edge and the title
//   bar is sampled to its right.
//   `single` paints one colour for the whole overlay, as Lens did before this change; run.mjs uses it to
//   prove the check catches a strip that doesn't blend.
//   caption_rows: how many rows of the overlay are really caption (the rest is window content);
//   gradient: the caption darkens slightly down the rows (Mica, tinted backdrops).
// Prints one line per case: "<max channel delta outside the buttons> <pixels checked>".
//
// App cases (the whole read pipeline, not just the paint), one per line:
//   app <out.ppm> <dpi> <base_h> <active_hex> <inactive_hex> <gradient 0|1> <old|new> <elements>
//   elements: `-` or comma-separated `d:w:y:h:hex[:hover]` in px at 96 DPI: an app element (button,
//   pill, search box, avatar, tab) `d` px out from the overlay's outer edge, `w` wide, rows
//   `y..y+h`. `hover` elements only appear after the overlay shows (content changing in a strip).
//   The window opens active with the overlay hidden (the engine reads under it and calibrates, or
//   in `old` mode does nothing), then deactivates with the overlay showing and is read again. The
//   overlay is checked against the inactive title bar. The picture stacks the native title bar,
//   then the overlay as painted.
#[path = "../../../src-tauri/src/caption_paint.rs"]
#[allow(dead_code)]
mod caption_paint;
#[path = "../../../src-tauri/src/caption_known.rs"]
#[allow(dead_code)]
mod caption_known;

use caption_paint as p;
use std::io::Write;

fn hex(s: &str) -> u32 {
    u32::from_str_radix(s.trim_start_matches('#'), 16).unwrap_or(0)
}

fn rgb(c: u32) -> [i32; 3] {
    [((c >> 16) & 0xFF) as i32, ((c >> 8) & 0xFF) as i32, (c & 0xFF) as i32]
}

fn main() {
    let mut input = String::new();
    std::io::Read::read_to_string(&mut std::io::stdin(), &mut input).unwrap();
    let stdout = std::io::stdout();
    let mut so = stdout.lock();
    for line in input.lines().filter(|l| !l.trim().is_empty()) {
        let mut a: Vec<String> = vec![String::new()];
        a.extend(line.split_whitespace().map(String::from));
        let (d, n) = if a[1] == "app" { run_app(&a[1..]) } else { run_case(&a) };
        writeln!(so, "{} {}", d, n).unwrap();
    }
}

fn run_case(a: &[String]) -> (i32, u64) {
    let out = &a[1];
    let dpi: u32 = a[2].parse().unwrap();
    let order: u8 = a[3].parse().unwrap();
    let hovered = a[4] == "1";
    let corner96: f32 = a[5].parse().unwrap();
    let caption = hex(&a[6]);
    let base_h: i32 = a[7].parse().unwrap();
    let caption_rows96: i32 = a[8].parse().unwrap();
    let gradient = a[9] == "1";
    let content = hex(&a[10]);

    let opt = |key: &str| -> u8 { a.iter().find_map(|v| v.strip_prefix(key)).and_then(|v| v.parse().ok()).unwrap_or(0) };
    let (style, side) = (opt("style="), opt("side="));
    let on_left = side == p::SIDE_LEFT;

    let (w, h) = p::overlay_size(dpi, base_h);
    let scale = p::scale_for(w);
    let caption_rows = ((caption_rows96 as f32) * scale).round() as i32;
    let (gap, cols) = p::sample_strip(w);
    let beside = gap + cols + 24; // screen area beside the overlay (left of it; right of it on the left side)
    let left = if on_left { 0 } else { beside }; // where the overlay starts
    let sw = beside + w;

    // The simulated screen: caption rows (optionally a vertical gradient), then window content;
    // a bright title-text blob sits in the sampled strip on a few rows (the median must ignore it).
    let row_colour = |y: i32| -> u32 {
        if y >= caption_rows {
            return content;
        }
        if !gradient {
            return caption;
        }
        let k = 1.0 - 0.18 * (y as f32 / h.max(1) as f32);
        let [r, g, b] = rgb(caption);
        let f = |v: i32| ((v as f32) * k).round().clamp(0.0, 255.0) as u32;
        (f(r) << 16) | (f(g) << 8) | f(b)
    };
    let mut screen = vec![0u32; (sw * h) as usize];
    for y in 0..h {
        for x in 0..sw {
            screen[(y * sw + x) as usize] = row_colour(y);
        }
    }
    let ink = if p::scale_for(w) > 0.0 && rgb(caption).iter().sum::<i32>() > 384 { 0x101010 } else { 0xF0F0F0 };
    let sx = if on_left { w + gap } else { left - gap - cols };
    for y in (h / 3)..(h / 3 + 3).min(caption_rows) {
        screen[(y * sw + sx + 1) as usize] = ink;
    }

    // Sample exactly as the engine does: the strip beside the overlay, every row owned.
    let mut block = Vec::with_capacity((cols * h) as usize);
    for y in 0..h {
        for x in sx..sx + cols {
            block.push(screen[(y * sw + x) as usize]);
        }
    }
    let mut rows = p::row_backgrounds(&block, cols as usize, h as usize, &vec![true; h as usize], 0x18181B);
    if a.get(11).map(String::as_str) == Some("single") {
        let mut sorted = rows.clone();
        sorted.sort();
        rows = vec![sorted[sorted.len() / 2]; rows.len()];
    }
    let corner = corner96 * scale;
    let px = p::render_with(w, h, &rows, hovered, order, corner, style, side);

    // Composite (premultiplied over) and compare with the screen outside the buttons and the
    // rounded corner (the window's own corner is not part of the title bar).
    let (half_w, half_h) = p::button_half_extent(w, style);
    let cy = h as f32 * 0.5;
    let centres: Vec<f32> = (0..3).map(|slot| p::centre_of_slot(w, slot, side)).collect();
    let mut composed = screen.clone();
    let mut max_delta = 0;
    let mut checked = 0u64;
    for y in 0..h {
        for x in 0..w {
            let i = ((y * w + x) * 4) as usize;
            let (b, g, r, al) = (px[i] as f32, px[i + 1] as f32, px[i + 2] as f32, px[i + 3] as f32 / 255.0);
            let si = (y * sw + left + x) as usize;
            let [sr, sg, sb] = rgb(screen[si]);
            let out = [
                (r + sr as f32 * (1.0 - al)).round() as i32,
                (g + sg as f32 * (1.0 - al)).round() as i32,
                (b + sb as f32 * (1.0 - al)).round() as i32,
            ];
            composed[si] = ((out[0].clamp(0, 255) as u32) << 16) | ((out[1].clamp(0, 255) as u32) << 8) | out[2].clamp(0, 255) as u32;
            let fx = x as f32 + 0.5;
            let fy = y as f32 + 0.5;
            let in_btn = centres.iter().any(|&c| (fx - c).abs() <= half_w + 1.5 && (fy - cy).abs() <= half_h + 1.5);
            let from_corner_edge = if on_left { fx } else { w as f32 - fx };
            let in_corner = corner > 0.5 && from_corner_edge <= corner + 1.0 && fy <= corner + 1.0;
            if in_btn || in_corner {
                continue;
            }
            for c in 0..3 {
                max_delta = max_delta.max((out[c] - [sr, sg, sb][c]).abs());
            }
            checked += 1;
        }
    }

    // Two strips stacked: the title bar alone, then with Lens's overlay.
    let mut f = std::fs::File::create(out).unwrap();
    write!(f, "P6\n{} {}\n255\n", sw, h * 2 + 2).unwrap();
    let mut bytes = Vec::with_capacity((sw * (h * 2 + 2) * 3) as usize);
    for img in [&screen, &composed] {
        for c in img.iter() {
            bytes.extend_from_slice(&[(c >> 16) as u8, (c >> 8) as u8, *c as u8]);
        }
        if std::ptr::eq(img, &screen) {
            bytes.extend(std::iter::repeat(0x80u8).take((sw * 2 * 3) as usize));
        }
    }
    f.write_all(&bytes).unwrap();
    (max_delta, checked)
}

/// One app case: the engine's read pipeline over a simulated title bar with app content beside
/// the caption buttons. See the header for the arguments.
fn run_app(a: &[String]) -> (i32, u64) {
    let out = &a[1];
    let dpi: u32 = a[2].parse().unwrap();
    let base_h: i32 = a[3].parse().unwrap();
    let (active, inactive) = (hex(&a[4]), hex(&a[5]));
    // `known`: Lens set the title bar's colour (DWMWA_CAPTION_COLOR), so the title bar is that
    // solid colour (it replaces Mica) and the overlay paints it without reading the screen.
    let known_mode = a[7] == "known";
    let gradient = a[6] == "1" && !known_mode;
    let new = a[7] == "new";
    let (w, h) = p::overlay_size(dpi, base_h);
    let s = p::scale_for(w);
    let px96 = |v: i32| ((v as f32) * s).round() as i32;
    struct El { d: i32, w: i32, y: i32, h: i32, c: u32, hover: bool }
    let els: Vec<El> = if a[8] == "-" { vec![] } else {
        a[8].split(',').map(|e| {
            let f: Vec<&str> = e.split(':').collect();
            El { d: px96(f[0].parse().unwrap()), w: px96(f[1].parse().unwrap()).max(1), y: px96(f[2].parse().unwrap()), h: px96(f[3].parse().unwrap()).max(1), c: hex(f[4]), hover: f.get(5) == Some(&"hover") }
        }).collect()
    };
    let beside = px96(260);
    let sw = beside + w;
    let left = beside;
    let shade = |c: u32, y: i32| -> u32 {
        if !gradient { return c; }
        let k = 1.0 - 0.18 * (y as f32 / h.max(1) as f32);
        let [r, g, b] = rgb(c);
        let f = |v: i32| ((v as f32) * k).round().clamp(0.0, 255.0) as u32;
        (f(r) << 16) | (f(g) << 8) | f(b)
    };
    // The window: title bar, app elements beside the buttons, and (optionally) the native buttons.
    let screen = |bar: u32, hover: bool, buttons: bool| -> Vec<u32> {
        let mut v = vec![0u32; (sw * h) as usize];
        for y in 0..h {
            for x in 0..sw {
                v[(y * sw + x) as usize] = shade(bar, y);
            }
        }
        for e in els.iter().filter(|e| hover || !e.hover) {
            for y in e.y.max(0)..(e.y + e.h).min(h) {
                for x in (left - e.d - e.w).max(0)..(left - e.d).max(0) {
                    v[(y * sw + x) as usize] = e.c;
                }
            }
        }
        if buttons {
            // Windows' glyphs: thin strokes in the middle of each 46 px button.
            let ink = if rgb(bar).iter().sum::<i32>() > 384 { 0x1A1A1A } else { 0xE6E6E6 };
            for b in 0..3 {
                let cx = left + px96(23 + 46 * b);
                for t in -px96(5)..=px96(5) {
                    let (y, x) = (h / 2, cx + t);
                    v[(y * sw + x) as usize] = ink;
                    if b > 0 {
                        v[((h / 2 + t).clamp(0, h - 1) * sw + cx + t * if b == 2 { 1 } else { 0 }) as usize] = ink;
                    }
                }
            }
        }
        v
    };
    let (_, cols) = p::sample_strip(w);
    let strips = p::candidate_strips(w, beside);
    let strip_on = |scr: &Vec<u32>| {
        let strips = strips.clone();
        let scr = scr.clone();
        move |y: usize, i: usize| -> Option<u32> {
            let d = *strips.get(i)?;
            p::row_median(&scr, sw as usize, y, (left - d - cols) as usize, cols as usize)
        }
    };

    // 1. Opens active, overlay hidden: read under it and calibrate (new), or nothing (old).
    let opened = screen(active, false, true);
    let truth: Vec<Option<u32>> = (0..h as usize).map(|y| p::row_median(&opened, sw as usize, y, left as usize, w as usize)).collect();
    let mut map = p::calibrate(&truth, strips.len(), strip_on(&opened));
    let truth = p::checked_truth(&truth, &map, |_| true);
    let shown_rows = p::fill_rows(&truth, 0x18181B);
    // 2. Deactivates (and hover content appears) with the overlay showing: read again.
    let later = screen(inactive, true, true);
    let rows = if known_mode {
        // The screen is only checked (caption_known::judge, as win_caption_engine::check_known):
        // up to four strips beside the overlay, middle rows. It must confirm the colour Lens set
        // over every app scene, and must reject a wrong colour (the reported strip).
        let n = strips.len().min(4);
        let read = strip_on(&later);
        let mid: Vec<Vec<Option<u32>>> = ((h * 3 / 10) as usize..(h * 7 / 10) as usize).map(|y| (0..n).map(|i| read(y, i)).collect()).collect();
        if caption_known::judge(inactive, &mid) != caption_known::Seen::Match {
            // Not confirmed (app content covers every strip): the overlay stays hidden and
            // Windows' own buttons show. Never a wrong colour; run.mjs counts these.
            let mut f = std::fs::File::create(out).unwrap();
            write!(f, "P6\n{} {}\n255\n", sw, h * 2 + 2).unwrap();
            let mut bytes = Vec::new();
            for k in 0..2 {
                for c in later.iter() {
                    bytes.extend_from_slice(&[(c >> 16) as u8, (c >> 8) as u8, *c as u8]);
                }
                if k == 0 {
                    bytes.extend(std::iter::repeat(0x80u8).take((sw * 2 * 3) as usize));
                }
            }
            f.write_all(&bytes).unwrap();
            return (-1, 1);
        }
        // A clearly different title bar (what the screen shows when an app ignores Lens's colour).
        let [r, g, b] = rgb(inactive);
        let push = |v: i32| (if r + g + b > 384 { v - 0x50 } else { v + 0x50 }).clamp(0, 255) as u32;
        let wrong = (push(r) << 16) | (push(g) << 8) | push(b);
        if caption_known::judge(wrong, &mid) != caption_known::Seen::Mismatch {
            return (998, 0);
        }
        vec![inactive; h as usize]
    } else if new {
        p::follow(&shown_rows, &mut map, strip_on(&later))
    } else {
        let (gap, cols) = p::sample_strip(w);
        let sx = left - gap - cols;
        let mut block = Vec::new();
        for y in 0..h {
            for x in sx..sx + cols {
                block.push(later[(y * sw + x) as usize]);
            }
        }
        p::row_backgrounds(&block, cols as usize, h as usize, &vec![true; h as usize], 0x18181B)
    };
    let px = p::render_with(w, h, &rows, false, p::ORDER_YGR, 0.0, p::STYLE_CLASSIC, p::SIDE_RIGHT);
    let want = screen(inactive, true, false);
    let (half_w, half_h) = p::button_half_extent(w, p::STYLE_CLASSIC);
    let cy = h as f32 * 0.5;
    let mut composed = later.clone();
    let (mut max_delta, mut checked) = (0, 0u64);
    for y in 0..h {
        for x in 0..w {
            let i = ((y * w + x) * 4) as usize;
            let (b, g, r, al) = (px[i] as f32, px[i + 1] as f32, px[i + 2] as f32, px[i + 3] as f32 / 255.0);
            let si = (y * sw + left + x) as usize;
            let [sr, sg, sb] = rgb(later[si]);
            let o = [(r + sr as f32 * (1.0 - al)).round() as i32, (g + sg as f32 * (1.0 - al)).round() as i32, (b + sb as f32 * (1.0 - al)).round() as i32];
            composed[si] = ((o[0].clamp(0, 255) as u32) << 16) | ((o[1].clamp(0, 255) as u32) << 8) | o[2].clamp(0, 255) as u32;
            let (fx, fy) = (x as f32 + 0.5, y as f32 + 0.5);
            if (0..3).any(|k| (fx - p::centre_of_slot(w, k, p::SIDE_RIGHT)).abs() <= half_w + 1.5 && (fy - cy).abs() <= half_h + 1.5) {
                continue;
            }
            // The soft left edge shows a little of what is under it (the native minimise button).
            if x < p::feather_px(w) {
                continue;
            }
            let [wr, wg, wb] = rgb(want[si]);
            for c in 0..3 {
                max_delta = max_delta.max((o[c] - [wr, wg, wb][c]).abs());
            }
            checked += 1;
        }
    }
    let mut f = std::fs::File::create(out).unwrap();
    write!(f, "P6\n{} {}\n255\n", sw, h * 2 + 2).unwrap();
    let mut bytes = Vec::new();
    for (k, img) in [&later, &composed].iter().enumerate() {
        for c in img.iter() {
            bytes.extend_from_slice(&[(c >> 16) as u8, (c >> 8) as u8, *c as u8]);
        }
        if k == 0 {
            bytes.extend(std::iter::repeat(0x80u8).take((sw * 2 * 3) as usize));
        }
    }
    f.write_all(&bytes).unwrap();
    (max_delta, checked)
}
