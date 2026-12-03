//! Live wallpaper commands.

use crate::*;

// ===== Wallpaper engine =====

/// Other screens' wallpaper windows: "wallpaper-1920_0" for the screen at (1920, 0).
pub(crate) const EXTRA_PREFIX: &str = "wallpaper-";

pub(crate) fn is_extra_wallpaper(label: &str) -> bool {
    label
        .strip_prefix(EXTRA_PREFIX)
        .map(win_wallpaper::is_screen_key)
        .unwrap_or(false)
}

fn rect_of(m: &tauri::window::Monitor) -> win_wallpaper::Rect {
    let (p, s) = (m.position(), m.size());
    win_wallpaper::Rect { left: p.x, top: p.y, right: p.x + s.width as i32, bottom: p.y + s.height as i32 }
}

/// Every screen: (key, rect, is the main wallpaper's screen, the monitor). The main screen is the
/// one Lens's bars live on (`lens_monitor`), as before there was a window per screen.
fn screens(app: &AppHandle) -> Vec<(String, win_wallpaper::Rect, bool, tauri::window::Monitor)> {
    let pref = crate::app::watcher::lens_monitor_pref(app);
    let main = lens_monitor(app, &pref).ok().flatten().map(|m| (m.position().x, m.position().y));
    let all = app.available_monitors().unwrap_or_default();
    let mut out: Vec<_> = all
        .into_iter()
        .map(|m| {
            let r = rect_of(&m);
            let key = win_wallpaper::screen_key(r.left, r.top);
            (key, r, main == Some((r.left, r.top)), m)
        })
        .collect();
    // No match (Windows rearranging): the first screen carries the main wallpaper.
    if !out.iter().any(|s| s.2) {
        if let Some(first) = out.first_mut() {
            first.2 = true;
        }
    }
    out
}

/// Pure: which other screens get a wallpaper window, given each screen's own state.
pub(crate) fn plan_extras(base: &win_wallpaper::WallpaperState, screens: &[(String, win_wallpaper::Rect, bool)]) -> Vec<String> {
    if !win_wallpaper::should_attach(base) {
        return Vec::new();
    }
    let rects: Vec<_> = screens.iter().map(|s| s.1).collect();
    screens
        .iter()
        .filter(|(_, _, main)| !main)
        .filter(|(key, rect, _)| {
            // A missing file never blocks a screen: it falls back to the main wallpaper.
            let st = win_wallpaper::screen_state(base, key, false, *rect, &rects, |_| Some(String::new()));
            win_wallpaper::should_attach(&st)
        })
        .map(|(key, _, _)| format!("{EXTRA_PREFIX}{key}"))
        .collect()
}

/// Labels being built right now (a build runs on its own thread).
static BUILDING: std::sync::Mutex<Vec<String>> = std::sync::Mutex::new(Vec::new());

/// Builds, attaches and closes the other screens' wallpaper windows so each screen that should
/// show a Lens wallpaper has exactly one. Safe to call often.
pub(crate) fn sync_extra_wallpapers(app: &AppHandle) {
    let base = win_wallpaper::current_state();
    let all = screens(app);
    let plain: Vec<_> = all.iter().map(|(k, r, m, _)| (k.clone(), *r, *m)).collect();
    let wanted = plan_extras(&base, &plain);
    for (label, win) in app.webview_windows() {
        if is_extra_wallpaper(&label) && !wanted.contains(&label) {
            #[cfg(windows)]
            if let Ok(raw) = win.hwnd() {
                win_wallpaper::detach_extra_window(raw.0 as isize);
            }
            let _ = win.destroy();
        }
    }
    for label in wanted {
        let Some((_, rect, _, _)) = all.iter().find(|(k, ..)| format!("{EXTRA_PREFIX}{k}") == label) else { continue };
        let rect = *rect;
        if let Some(win) = app.get_webview_window(&label) {
            attach_extra(&win, rect);
            continue;
        }
        {
            let mut b = BUILDING.lock().unwrap_or_else(|e| e.into_inner());
            if b.contains(&label) {
                continue;
            }
            b.push(label.clone());
        }
        let app = app.clone();
        std::thread::spawn(move || {
            let built = (|| {
                let mut wc = app.config().app.windows.iter().find(|w| w.label == "wallpaper").cloned()?;
                wc.label = label.clone();
                wc.x = Some(rect.left as f64);
                wc.y = Some(rect.top as f64);
                tauri::WebviewWindowBuilder::from_config(&app, &wc).and_then(|b| b.build()).ok()
            })();
            BUILDING.lock().unwrap_or_else(|e| e.into_inner()).retain(|l| *l != label);
            match built {
                // Attach (or close) by what is wanted now: the settings may have changed meanwhile.
                Some(_) => sync_extra_wallpapers(&app),
                None => eprintln!("[Lens Wallpaper] could not build {label}"),
            }
        });
    }
}

fn attach_extra(win: &tauri::WebviewWindow, rect: win_wallpaper::Rect) {
    #[cfg(windows)]
    if let Ok(raw) = win.hwnd() {
        let r = win_wallpaper::attach_extra_window(raw.0 as isize, rect);
        if !r.attached {
            crate::tester::log("warn", "wallpaper", &format!("attach {} failed: {}", win.label(), r.detail));
        }
    }
    #[cfg(not(windows))]
    let _ = (win, rect);
}

pub(crate) fn sync_wallpaper(app: &AppHandle) {
    let state = win_wallpaper::current_state();
    let Some(win) = app.get_webview_window("wallpaper") else {
        return;
    };
    if win_wallpaper::should_attach(&state) {
        let cfg = app.state::<AppState>().config.lock().unwrap_or_else(|e| e.into_inner()).clone();
        if let Ok(Some(mon)) = lens_monitor(app, &cfg.func.target_monitor) {
            let rect = rect_of(&mon);
            #[cfg(windows)]
            if let Ok(raw) = win.hwnd() {
                let r = win_wallpaper::attach_wallpaper_window(raw.0 as isize, rect);
                eprintln!("[Lens Wallpaper] attach: {:?}", r);
                if !r.attached {
                    crate::tester::log("warn", "wallpaper", &format!("attach failed: {}", r.detail));
                }
            }
            #[cfg(not(windows))]
            let _ = rect;
        }
    } else {
        win_wallpaper::detach_wallpaper_window();
        let _ = win.hide();
    }
    sync_extra_wallpapers(app);
    let _ = app.emit("lens://wallpaper-changed", ());
    crate::app::integration::sync_desktop_input(app, &state, false);
}

/// The state a wallpaper window shows. `label` is the asking window's own label: "wallpaper"
/// (the main screen) or "wallpaper-<key>" (another screen); none = the settings as saved (cards).
#[tauri::command]
pub(crate) fn get_wallpaper_state_cmd(app: AppHandle, label: Option<String>) -> win_wallpaper::WallpaperState {
    let base = win_wallpaper::current_state();
    let Some(label) = label else { return base };
    let all = screens(&app);
    let rects: Vec<_> = all.iter().map(|s| s.1).collect();
    let me = if label == "wallpaper" {
        all.iter().find(|s| s.2)
    } else {
        label.strip_prefix(EXTRA_PREFIX).and_then(|k| all.iter().find(|s| s.0 == k))
    };
    match me {
        Some((key, rect, main, _)) => win_wallpaper::screen_state(&base, key, *main, *rect, &rects, win_wallpaper::resolve_wallpaper),
        None => base,
    }
}

/// One screen, for the Screens picker in Settings.
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct WallpaperScreen {
    /// `per_screen` key (the screen's corner).
    pub key: String,
    /// The number Windows gives it (\\.\DISPLAY2 is 2), or its place left to right.
    pub number: u32,
    pub x: i32,
    pub y: i32,
    /// Physical pixels.
    pub width: u32,
    pub height: u32,
    /// 1.75 at 175 %.
    pub scale: f64,
    /// Shows the main wallpaper (the screen Lens's bars live on).
    pub main: bool,
}

#[tauri::command]
pub(crate) fn wallpaper_screens_cmd(app: AppHandle) -> Vec<WallpaperScreen> {
    let mut list: Vec<WallpaperScreen> = screens(&app)
        .into_iter()
        .map(|(key, r, main, m)| {
            let number = m
                .name()
                .map(|n| n.chars().filter(|c| c.is_ascii_digit()).collect::<String>())
                .and_then(|d| d.parse::<u32>().ok())
                .unwrap_or(0);
            WallpaperScreen {
                key,
                number,
                x: r.left,
                y: r.top,
                width: (r.right - r.left) as u32,
                height: (r.bottom - r.top) as u32,
                scale: m.scale_factor(),
                main,
            }
        })
        .collect();
    list.sort_by_key(|s| (s.x, s.y));
    // Numbers Windows didn't give (or gave twice): their place left to right.
    let mut seen = std::collections::BTreeSet::new();
    let dup = list.iter().any(|s| s.number == 0 || !seen.insert(s.number));
    if dup {
        for (i, s) in list.iter_mut().enumerate() {
            s.number = i as u32 + 1;
        }
    }
    list
}

#[tauri::command]
pub(crate) fn set_wallpaper_settings_cmd(
    app: AppHandle,
    settings: win_wallpaper::WallpaperSettings,
) -> Result<win_wallpaper::WallpaperState, String> {
    win_wallpaper::save_settings(settings)?;
    sync_wallpaper(&app);
    Ok(win_wallpaper::current_state())
}

/// The 0.6 Backdrop Lab notice, once (docs/plans/backdrops-0.6.md).
#[tauri::command]
pub(crate) fn backdrop_migration_notice() -> Option<crate::backdrop_migration::BackdropNotice> {
    crate::backdrop_migration::take_notice()
}

#[tauri::command]
pub(crate) fn backdrop_migration_can_undo() -> bool {
    crate::backdrop_migration::can_undo()
}

/// Undo for now: puts the old wallpaper back. Returns the living pack to restore ("" for none).
#[tauri::command]
pub(crate) fn backdrop_migration_undo(app: AppHandle) -> Result<String, String> {
    let pack = crate::backdrop_migration::undo()?;
    sync_wallpaper(&app);
    Ok(pack)
}

#[tauri::command]
pub(crate) fn list_wallpapers_cmd() -> Vec<win_wallpaper::WallpaperFile> {
    win_wallpaper::list_wallpapers()
}

#[tauri::command]
pub(crate) fn open_wallpapers_folder_cmd() -> Result<(), String> {
    launch_path(&win_wallpaper::wallpapers_dir().to_string_lossy())
}

#[tauri::command]
pub(crate) fn set_wallpaper_accent_cmd(app: AppHandle, hex: String) -> Result<(), String> {
    win_wallpaper::set_measured_accent(&hex)?;
    let _ = app.emit("lens://wallpaper-changed", ());
    Ok(())
}

#[tauri::command]
pub(crate) async fn snapshot_windows_wallpaper_cmd() -> Option<String> {
    tauri::async_runtime::spawn_blocking(win_wallpaper::snapshot_windows_wallpaper)
        .await
        .ok()
        .flatten()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::win_wallpaper::{Rect, ScreenChoice, WallpaperSettings, WallpaperState};

    fn r(l: i32, t: i32, w: i32, h: i32) -> Rect {
        Rect { left: l, top: t, right: l + w, bottom: t + h }
    }

    fn desk() -> Vec<(String, Rect, bool)> {
        vec![
            ("m2560_m517".into(), r(-2560, -517, 2560, 1440), false),
            ("0_0".into(), r(0, 0, 1920, 1080), true),
            ("1920_0".into(), r(1920, 0, 3840, 2160), false),
        ]
    }

    fn state(enabled: bool) -> WallpaperState {
        let settings = WallpaperSettings { enabled, scene: "backdrop".into(), ..Default::default() };
        WallpaperState { settings, path: None, kind: None, attached: false, folder: String::new(), screen: String::new(), span: None }
    }

    #[test]
    fn a_live_wallpaper_gets_a_window_on_every_other_screen() {
        assert_eq!(plan_extras(&state(true), &desk()), vec!["wallpaper-m2560_m517".to_string(), "wallpaper-1920_0".to_string()]);
        assert!(plan_extras(&state(false), &desk()).is_empty(), "off: no windows anywhere");
        assert!(plan_extras(&state(true), &desk()[1..2]).is_empty(), "one screen: only the main window");
    }

    #[test]
    fn a_screen_left_on_the_windows_wallpaper_gets_no_window() {
        let mut st = state(true);
        st.settings.screens = "each".into();
        st.settings.per_screen.insert("m2560_m517".into(), ScreenChoice { show: "windows".into(), ..Default::default() });
        st.settings.per_screen.insert("1920_0".into(), ScreenChoice { show: "file".into(), file: "beach.mp4".into(), fit: "cover".into() });
        assert_eq!(plan_extras(&st, &desk()), vec!["wallpaper-1920_0".to_string()]);
    }

    #[test]
    fn extra_labels_are_window_labels_with_a_capability() {
        assert!(is_extra_wallpaper("wallpaper-1920_0"));
        assert!(is_extra_wallpaper("wallpaper-m2560_m517"));
        assert!(!is_extra_wallpaper("wallpaper"));
        assert!(!is_extra_wallpaper("wallpaper-switcher"));
        let caps = include_str!("../../capabilities/default.json");
        assert!(caps.contains("\"wallpaper-*\""), "other screens' wallpaper windows need their capability (PR 201)");
        assert!(crate::app::invoker::stays_put("wallpaper-1920_0"), "a screen's wallpaper never moves to another screen");
    }
}
