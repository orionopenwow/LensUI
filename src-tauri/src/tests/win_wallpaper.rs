// Pure-logic tests for this module, moved in from the agents' standalone harnesses.
#![allow(clippy::all, unused)]
use super::*;



#[test]
fn settings_names_kinds_pause_geometry_and_sniffing() {
    // settings sanitize
    let mut s = WallpaperSettings::default();
    assert!(!s.enabled && s.saturation == 100 && s.fit == "cover");
    s.fit = "weird".into(); s.blur = 999; s.dim = 300; s.saturation = 900;
    s.file = "..\\..\\Windows\\x.png".into(); s.accent_hex = "#abcdef".into();
    let c = sanitize_settings(s);
    assert_eq!(c.fit, "cover"); assert_eq!((c.blur, c.dim, c.saturation), (40, 80, 200));
    assert_eq!(c.file, ""); assert_eq!(c.accent_hex, "#ABCDEF");
    let mut s2 = WallpaperSettings::default(); s2.accent_hex = "red".into(); s2.file = "dune.mp4".into();
    let c2 = sanitize_settings(s2); assert_eq!(c2.accent_hex, ""); assert_eq!(c2.file, "dune.mp4");
    // safe names
    for bad in ["", ".", "..", "../x.png", "a/b.png", "C:x.png", ".hidden.png", "a\\b.jpg"] { assert!(!is_safe_file_name(bad), "{bad}"); }
    for good in ["sunset.jpg", "my wall (2).webm", "neon.html"] { assert!(is_safe_file_name(good)); }
    // kinds
    assert_eq!(kind_for_file("A.JPG"), Some(WallpaperKind::Image));
    assert_eq!(kind_for_file("x.webm"), Some(WallpaperKind::Video));
    assert_eq!(kind_for_file("x.HTM"), Some(WallpaperKind::Html));
    assert_eq!(kind_for_file("x.exe"), None); assert_eq!(kind_for_file("noext"), None);
    // pause
    let mut p = WallpaperSettings::default();
    assert_eq!(pause_reason(&p, true, true), None); // disabled never pauses
    p.enabled = true;
    assert_eq!(pause_reason(&p, true, true), Some("covered"));
    assert_eq!(pause_reason(&p, false, true), Some("battery"));
    assert_eq!(pause_reason(&p, false, false), None);
    p.pause_when_covered = false; assert_eq!(pause_reason(&p, true, false), None);
    p.pause_on_battery = false; assert_eq!(pause_reason(&p, true, true), None);
    // battery saver always rests animated wallpapers (ambient backdrops), even with battery pause off
    assert_eq!(pause_reason_with_saver(&p, false, false, true), Some("battery-saver"));
    p.pause_when_covered = true;
    assert_eq!(pause_reason_with_saver(&p, true, false, true), Some("covered"));
    p.enabled = false;
    assert_eq!(pause_reason_with_saver(&p, true, true, true), None);
    p.enabled = true;
    // geometry
    let mon = Rect { left: 0, top: 0, right: 1920, bottom: 1080 };
    let maxed = Rect { left: -8, top: -8, right: 1928, bottom: 1040 + 8 };
    let work = Rect { left: 0, top: 0, right: 1920, bottom: 1040 };
    assert!(covers(maxed, work)); assert!(!covers(maxed, mon));
    assert!(covers(mon, mon));
    assert!(!covers(Rect { left: 100, top: 100, right: 900, bottom: 700 }, work));
    // second monitor left of primary: WorkerW spans virtual screen starting at -2560
    let parent = Rect { left: -2560, top: 0, right: 1920, bottom: 1440 };
    assert_eq!(relative_to_parent(mon, parent), (2560, 0, 1920, 1080));
    assert_eq!(relative_to_parent(mon, mon), (0, 0, 1920, 1080));
    // sniff
    assert_eq!(sniff_image_ext(&[0xFF, 0xD8, 0xFF, 0xE0]), Some("jpg"));
    assert_eq!(sniff_image_ext(b"\x89PNG\r\n"), Some("png"));
    assert_eq!(sniff_image_ext(b"BM...."), Some("bmp"));
    assert_eq!(sniff_image_ext(b"RIFF\0\0\0\0WEBPVP8 "), Some("webp"));
    assert_eq!(sniff_image_ext(b"GIF89a"), Some("gif"));
    assert_eq!(sniff_image_ext(b"<html>"), None); assert_eq!(sniff_image_ext(b""), None);
}

// ----- Every screen (DESIGN.md §6): a three-screen desk, one up-left at negative coordinates,
// the main one, and a 175 % one to the right (physical px).
fn r(l: i32, t: i32, w: i32, h: i32) -> Rect { Rect { left: l, top: t, right: l + w, bottom: t + h } }

fn desk() -> Vec<Rect> { vec![r(-2560, -517, 2560, 1440), r(0, 0, 1920, 1080), r(1920, 0, 3840, 2160)] }

fn base_state() -> WallpaperState {
    let mut settings = WallpaperSettings::default();
    settings.enabled = true;
    settings.file = "dune.jpg".into();
    WallpaperState { settings, path: Some("C:/w/dune.jpg".into()), kind: Some(WallpaperKind::Image), attached: false, folder: String::new(), screen: String::new(), span: None }
}

#[test]
fn screen_keys_are_corners_and_survive_sanitising() {
    assert_eq!(screen_key(1920, 0), "1920_0");
    assert_eq!(screen_key(-2560, -517), "m2560_m517");
    for good in ["0_0", "1920_0", "m2560_m517"] { assert!(is_screen_key(good), "{good}"); }
    for bad in ["", "1920", "a_b", "1920_", "_0", "../x_0", "m_0", "1234567_0"] { assert!(!is_screen_key(bad), "{bad}"); }
    let mut s = WallpaperSettings::default();
    assert_eq!(s.screens, "same", "every screen shows the wallpaper by default");
    s.screens = "weird".into();
    s.per_screen.insert("1920_0".into(), ScreenChoice { show: "file".into(), file: "../evil.png".into(), fit: "nope".into() });
    s.per_screen.insert("bad key".into(), ScreenChoice::default());
    s.per_screen.insert("m2560_m517".into(), ScreenChoice { show: "windows".into(), ..Default::default() });
    let c = sanitize_settings(s);
    assert_eq!(c.screens, "same");
    assert_eq!(c.per_screen.len(), 2);
    let a = &c.per_screen["1920_0"];
    assert_eq!((a.show.as_str(), a.file.as_str(), a.fit.as_str()), ("main", "", "cover"), "an unsafe file falls back to the main wallpaper");
    assert_eq!(c.per_screen["m2560_m517"].show, "windows");
    // Old settings files (no screens fields) still load.
    let old: WallpaperSettings = serde_json::from_str(r#"{"enabled":true,"file":"a.jpg"}"#).unwrap();
    assert_eq!(old.screens, "same");
    assert!(old.per_screen.is_empty());
}

#[test]
fn span_slices_cover_the_box_around_every_screen() {
    let d = desk();
    // Box: x -2560..5760 (8320 wide), y -517..2160 (2677 high).
    let left = span_slice(d[0], &d);
    assert_eq!(left, SpanSlice { x: 0, y: 0, w: 2560, h: 1440, box_w: 8320, box_h: 2677 });
    let main = span_slice(d[1], &d);
    assert_eq!((main.x, main.y, main.w, main.h), (2560, 517, 1920, 1080));
    let right = span_slice(d[2], &d);
    assert_eq!((right.x, right.y, right.w, right.h), (4480, 517, 3840, 2160));
    assert_eq!(right.x + right.w, right.box_w, "the last screen ends at the box's right edge");
    // One screen: the slice is the whole screen.
    let one = span_slice(d[1], &[d[1]]);
    assert_eq!(one, SpanSlice { x: 0, y: 0, w: 1920, h: 1080, box_w: 1920, box_h: 1080 });
}

#[test]
fn each_screen_shows_what_was_picked_for_it() {
    let d = desk();
    let found = |name: &str| if name == "beach.mp4" { Some(format!("C:/w/{name}")) } else { None };
    let mut b = base_state();
    // "same": every screen shows the main wallpaper, no slice.
    let st = screen_state(&b, "1920_0", false, d[2], &d, found);
    assert_eq!(st.path.as_deref(), Some("C:/w/dune.jpg"));
    assert_eq!(st.screen, "1920_0");
    assert!(st.span.is_none());
    // "span": each screen gets its part of the box.
    b.settings.screens = "span".into();
    let st = screen_state(&b, "1920_0", false, d[2], &d, found);
    assert_eq!(st.span.map(|s| (s.x, s.box_w)), Some((4480, 8320)));
    assert!(screen_state(&b, "0_0", true, d[1], &[d[1]], found).span.is_none(), "one screen: nothing to span");
    // "each": a picture, Windows' own wallpaper, or the main one.
    b.settings.screens = "each".into();
    b.settings.scene = "backdrop".into();
    b.settings.per_screen.insert("1920_0".into(), ScreenChoice { show: "file".into(), file: "beach.mp4".into(), fit: "contain".into() });
    b.settings.per_screen.insert("m2560_m517".into(), ScreenChoice { show: "windows".into(), ..Default::default() });
    let right = screen_state(&b, "1920_0", false, d[2], &d, found);
    assert_eq!(right.path.as_deref(), Some("C:/w/beach.mp4"));
    assert_eq!(right.kind, Some(WallpaperKind::Video));
    assert_eq!(right.settings.fit, "contain");
    assert_eq!(right.settings.scene, "", "a picked picture wins over the live scene on that screen");
    let left = screen_state(&b, "m2560_m517", false, d[0], &d, found);
    assert!(!should_attach(&left), "Windows' own wallpaper shows there");
    let main = screen_state(&b, "0_0", true, d[1], &d, found);
    assert_eq!(main.settings.scene, "backdrop", "the main screen always shows the main wallpaper");
    // A picked picture that is gone falls back to the main wallpaper.
    b.settings.per_screen.insert("1920_0".into(), ScreenChoice { show: "file".into(), file: "gone.png".into(), fit: "cover".into() });
    let gone = screen_state(&b, "1920_0", false, d[2], &d, found);
    assert_eq!(gone.settings.scene, "backdrop");
    assert!(should_attach(&gone));
}
