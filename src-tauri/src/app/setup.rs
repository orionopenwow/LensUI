//! Startup: building windows (eagerly or on demand) and the body of `Builder::setup`.

use crate::*;
use std::sync::atomic::AtomicBool;

#[cfg(windows)]
pub(crate) fn apply_win11_obsidian_backdrop(window: &tauri::WebviewWindow, _acrylic: bool) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::Graphics::Dwm::{
        DwmSetWindowAttribute, DWMWA_USE_IMMERSIVE_DARK_MODE, DWMWA_WINDOW_CORNER_PREFERENCE,
        DWMWCP_DONOTROUND,
    };

    if let Ok(raw_hwnd) = window.hwnd() {
        let hwnd = HWND(raw_hwnd.0 as *mut _);
        unsafe {
            let dark: i32 = 1;
            let _ = DwmSetWindowAttribute(
                hwnd,
                DWMWA_USE_IMMERSIVE_DARK_MODE,
                &dark as *const i32 as *const _,
                std::mem::size_of::<i32>() as u32,
            );
            // Disable native 8px DWM corner frame so custom CSS border-radius never double-corners
            let corner = DWMWCP_DONOTROUND;
            let _ = DwmSetWindowAttribute(
                hwnd,
                DWMWA_WINDOW_CORNER_PREFERENCE,
                &corner as *const _ as *const _,
                std::mem::size_of_val(&corner) as u32,
            );
        }
    }
}

#[cfg(not(windows))]
pub(crate) fn apply_win11_obsidian_backdrop(_window: &tauri::WebviewWindow, _acrylic: bool) {}

/// Surfaces that may be marked `"create": false` in tauri.conf.json and built on first use.
pub(crate) const LAZY_LABELS: [&str; 11] = [
    "cleaner",
    // Lens setup, full screen: built at start-up only when the setup is due, else on first use.
    "setup",
    "settings",
    "palette",
    "widgets",
    "quicksettings",
    "launcher",
    "overview",
    "command",
    "testerhub",
    // Lens Studio (Backdrop Lab): built the first time it is opened.
    "studio",
];

/// Labels `run_setup` is building right now (a subset of `lazy_building`).
fn setup_building() -> &'static Mutex<std::collections::HashSet<String>> {
    static SET: std::sync::OnceLock<Mutex<std::collections::HashSet<String>>> = std::sync::OnceLock::new();
    SET.get_or_init(|| Mutex::new(std::collections::HashSet::new()))
}

pub(crate) fn lazy_building() -> &'static Mutex<std::collections::HashSet<String>> {
    static SET: std::sync::OnceLock<Mutex<std::collections::HashSet<String>>> =
        std::sync::OnceLock::new();
    SET.get_or_init(|| Mutex::new(std::collections::HashSet::new()))
}

/// Builds a window from its tauri.conf.json entry. Safe during `setup`; anywhere else it must run
/// on a thread that is NOT the main thread (WebView2 creation deadlocks inside sync commands).
pub(crate) fn build_window_from_config(app: &AppHandle, label: &str) -> Option<tauri::WebviewWindow> {
    let entry = app
        .config()
        .app
        .windows
        .iter()
        .find(|w| w.label == label)?
        .clone();
    crate::tester::log("info", "surface", &format!("building the {label} window (already registered: {})", app.get_webview_window(label).is_some()));
    match tauri::WebviewWindowBuilder::from_config(app, &entry).and_then(|b| b.build()) {
        Ok(win) => {
            crate::tester::log("info", "surface", &format!("built the {label} window"));
            let l = label.to_string();
            win.on_window_event(move |e| {
                if matches!(e, tauri::WindowEvent::Destroyed) {
                    crate::tester::log("info", "surface", &format!("the {l} window was destroyed"));
                }
            });
            Some(win)
        }
        Err(e) => {
            eprintln!("[Lens UI] Could not create '{}' window: {:?}", label, e);
            None
        }
    }
}

/// What position_dock_and_bars does for a surface at startup, for one freshly built window.
pub(crate) fn first_open_setup(app: &AppHandle, label: &str, win: &tauri::WebviewWindow) {
    // Launcher and Overview never had the native backdrop applied; keep them as they were.
    if label != "launcher" && label != "overview" {
        apply_win11_obsidian_backdrop(win, true);
    }
    let Some(state) = app.try_state::<AppState>() else {
        return;
    };
    let cfg = state.config.lock().unwrap_or_else(|e| e.into_inner()).clone();
    let dock_w = *state.dock_pill_width.lock().unwrap_or_else(|e| e.into_inner());
    if label == "settings" {
        position_settings_docked(app, &cfg, dock_w);
        return;
    }
    // Built on first use: on the display it was invoked from (app/invoker.rs).
    if let Some(mon) = crate::app::invoker::invoking_monitor(app, &cfg.func.target_monitor) {
        place_by_rule(&cfg, label, win, &mon);
    }
}

/// Places a surface that has a fixed spot on its display (the Widget drawer, Quick settings) on
/// `mon`. Others are left alone (palette: centred by its config; anchored opens place themselves).
pub(crate) fn place_by_rule(cfg: &LensConfig, label: &str, win: &tauri::WebviewWindow, mon: &tauri::window::Monitor) {
    {
        let (pos, size, work) = (mon.position(), mon.size(), mon.work_area());
        let info = win_monitors::MonitorInfo {
            id: String::new(),
            name: String::new(),
            x: pos.x,
            y: pos.y,
            width: size.width,
            height: size.height,
            work_x: work.position.x,
            work_y: work.position.y,
            work_width: work.size.width,
            work_height: work.size.height,
            scale: mon.scale_factor(),
            primary: false,
        };
        let layout = win_monitors::BarLayout {
            hide_native_taskbar: cfg.func.hide_native_taskbar,
            grounded_margin_bottom: cfg.dock.grounded_margin_bottom,
            top_bar_height: cfg.top_bar.height,
            top_bar_floating: cfg.top_bar.floating,
        };
        let rect = match label {
            "widgets" => Some(win_monitors::widgets_rect(&info, &layout)),
            "quicksettings" => Some(win_monitors::quicksettings_rect(&info, &layout)),
            _ => None, // palette: centred by its config; anchored opens position it themselves
        };
        if let Some(r) = rect {
            // Twice: a move onto a display with other scaling is rescaled on the way (B-62).
            crate::app::place::place_window(win, r.x, r.y, r.w, r.h);
            crate::app::place::place_window(win, r.x, r.y, r.w, r.h);
        }
    }
}

/// Returns the window if it exists. If it is a lazy surface that has not been built yet, starts
/// building it on a background thread and returns None; `retry` is then called (off the main
/// thread) once the page has mounted, so the caller's action simply runs again against a real window.
pub(crate) fn ensure_window<F>(app: &AppHandle, label: &str, retry: F) -> Option<tauri::WebviewWindow>
where
    F: FnOnce(AppHandle) + Send + 'static,
{
    if let Some(win) = app.get_webview_window(label) {
        return Some(win);
    }
    if !LAZY_LABELS.contains(&label) {
        return None;
    }
    if !lazy_building().lock().unwrap_or_else(|e| e.into_inner()).insert(label.to_string()) {
        // Already being built. A first-use build runs this caller's action itself when it is done;
        // a start-up build has no caller to run, so wait for that window here and run it then.
        if setup_building().lock().unwrap_or_else(|e| e.into_inner()).contains(label) {
            let app2 = app.clone();
            let label2 = label.to_string();
            thread::spawn(move || {
                let started = std::time::Instant::now();
                while started.elapsed() < Duration::from_millis(15_000) {
                    if app2.get_webview_window(&label2).is_some()
                        && !setup_building().lock().unwrap_or_else(|e| e.into_inner()).contains(&label2)
                    {
                        retry(app2);
                        return;
                    }
                    thread::sleep(Duration::from_millis(50));
                }
            });
        }
        return None;
    }
    let app2 = app.clone();
    let label2 = label.to_string();
    thread::spawn(move || {
        surface_ready_set().lock().unwrap_or_else(|e| e.into_inner()).remove(&label2);
        let built = build_window_from_config(&app2, &label2);
        if let Some(win) = built {
            first_open_setup(&app2, &label2, &win);
            // Wait (max 4 s) for the page to report that its listeners are registered.
            let started = std::time::Instant::now();
            while started.elapsed() < Duration::from_millis(4000) {
                if surface_ready_set().lock().unwrap_or_else(|e| e.into_inner()).contains(&label2) {
                    break;
                }
                thread::sleep(Duration::from_millis(25));
            }
            if !surface_ready_set().lock().unwrap_or_else(|e| e.into_inner()).contains(&label2) {
                crate::tester::log("warn", "surface", &format!("the {label2} page did not report ready within 4 s (registered: {})", app2.get_webview_window(&label2).is_some()));
            }
            lazy_building().lock().unwrap_or_else(|e| e.into_inner()).remove(&label2);
            retry(app2);
        } else {
            lazy_building().lock().unwrap_or_else(|e| e.into_inner()).remove(&label2);
        }
    });
    None
}

/// How long the start-up windows wait for the Dock and Top Bar before being built anyway.
const CORE_FIRST_LIMIT: Duration = Duration::from_secs(25);
/// After the reveal, before the first start-up window is built.
const REVEAL_SETTLE: Duration = Duration::from_millis(1500);
/// Between two start-up window builds.
const BETWEEN_BUILDS: Duration = Duration::from_millis(200);

pub(crate) fn core_surfaces_ready() -> bool {
    let set = surface_ready_set().lock().unwrap_or_else(|e| e.into_inner());
    set.contains("dock") && set.contains("topbar")
}

/// How long one start-up window build may take before the next one is started anyway.
const LAZY_BUILD_LIMIT: Duration = Duration::from_secs(20);

/// The setup is due (first launch or a new version): its full-screen window opens by itself.
fn show_setup_on_launch(handle: &AppHandle) {
    let h = handle.clone();
    let _ = handle.run_on_main_thread(move || {
        let st = h.state::<crate::app::AppState>();
        crate::commands::surfaces::open_surface(h.clone(), st, "setup".into());
    });
}

/// Builds the start-up windows in `labels`, one at a time, off the main thread.
fn build_lazy_windows(handle: &AppHandle, labels: &[&'static str]) {
    // The Dock and Top Bar first: each start-up window is a WebView2 page of its own, and building
    // a dozen of them at once kept the Dock and Top Bar from loading for many seconds on a busy PC
    // (2026-12-01). Wait until Lens has taken over the desktop, or CORE_FIRST_LIMIT at most, and
    // then a moment more: the reveal itself (three pages shown, the bar taken away) runs on the
    // main thread, and a WebView build right then kept the start-up bar on screen for seconds.
    let waited = std::time::Instant::now();
    while waited.elapsed() < CORE_FIRST_LIMIT && !crate::app::loadguard::revealed() {
        thread::sleep(Duration::from_millis(50));
    }
    thread::sleep(REVEAL_SETTLE);
    eprintln!(
        "[Lens UI] Dock and Top Bar {} after {:.1}s; building the other windows.",
        if core_surfaces_ready() { "ready" } else { "still loading" },
        waited.elapsed().as_secs_f64()
    );
    let mut all_built = true;
    for &label in labels {
        // Claim the label first: a first-use build (`ensure_window`) started from another thread at
        // the same moment would otherwise build a second window under the same label, leaving an
        // orphaned page Tauri no longer knows about (seen in CI as two Settings pages).
        if handle.get_webview_window(label).is_some()
            || !lazy_building().lock().unwrap_or_else(|e| e.into_inner()).insert(label.to_string())
        {
            continue;
        }
        setup_building().lock().unwrap_or_else(|e| e.into_inner()).insert(label.to_string());
        let (tx, rx) = std::sync::mpsc::channel();
        let h = handle.clone();
        thread::spawn(move || {
            let _ = build_window_from_config(&h, label);
            setup_building().lock().unwrap_or_else(|e| e.into_inner()).remove(label);
            lazy_building().lock().unwrap_or_else(|e| e.into_inner()).remove(label);
            let _ = tx.send(());
        });
        let built = rx.recv_timeout(LAZY_BUILD_LIMIT).is_ok();
        // A breath between builds, so clicks, hides and the Dock's own work get the main thread.
        thread::sleep(BETWEEN_BUILDS);
        if built && label == "setup" {
            // After Lens has taken over the desktop, never over a half-started one.
            let waited = std::time::Instant::now();
            while !crate::app::loadguard::revealed() && waited.elapsed() < Duration::from_secs(60) {
                thread::sleep(Duration::from_millis(100));
            }
            show_setup_on_launch(handle);
        }
        if !built {
            all_built = false;
            eprintln!("[Lens UI] Building the {label} window took more than {}s; carrying on without waiting.", LAZY_BUILD_LIMIT.as_secs());
            crate::tester::log("warn", "setup", &format!("{label} window build is slow"));
        }
    }
    // An update swap: the old Lens steps aside when this one takes over the desktop
    // (app::loadguard reveal signals it), not before.
    crate::source_update::catch_up_after_swap();
    if all_built {
        eprintln!("[Lens UI] Start-up windows built.");
    } else {
        eprintln!("[Lens UI] Start-up windows: a build is still running.");
    }
}

/// Everything `tauri::Builder::setup` does once the app exists: lazy windows, system integration,
/// opt-in services, the tray icon, global hotkeys and the background watcher.
#[allow(clippy::too_many_arguments)]
pub(crate) fn run_setup(
    app: &mut tauri::App,
    initial_config: LensConfig,
    running_as_shell: bool,
    bg_config: Arc<Mutex<LensConfig>>,
    bg_dock_pill_width: Arc<Mutex<f64>>,
    bg_dock_menu_open: Arc<Mutex<bool>>,
    bg_topbar_visible: Arc<AtomicBool>,
    bg_topbar_search_open: Arc<AtomicBool>,
) -> Result<(), Box<dyn std::error::Error>> {
    let handle = app.handle().clone();

    // The Dock, Top Bar and desktop tab exist from tauri.conf.json; watch them from the start, so
    // nothing later in setup can keep them from being guarded (B-31).
    // Names whatever holds the main thread, and keeps the load guard from reloading pages that
    // only could not answer because of it.
    // The centred loading bar first: the only thing on screen until Lens takes over the desktop.
    crate::app::boot::show(&handle);
    crate::app::mainwatch::start(&handle);
    crate::app::loadguard::start(&handle);
    // Hold to size: the caption engine opens the size flyout through this handle.
    crate::commands::size_flyout::init(&handle);
    // 0.6: retired wallpaper scenes and living packs become Backdrop Lab presets, once, before any
    // wallpaper window reads its settings (docs/plans/backdrops-0.6.md).
    crate::backdrop_migration::run_once(&initial_config.theme.preset);

    // Windows marked "create": false in tauri.conf.json: build them now unless on-demand windows
    // are enabled. They are built on a background thread, one after the other, never inside
    // setup: on CI one of these builds sometimes never finished (its page stayed on about:blank),
    // and while it was being built on the main thread, setup never got past it, so the load
    // guard, the caption engine, the tray and the hotkeys never started (B-31). A build that takes
    // longer than LAZY_BUILD_LIMIT is reported and the next window is built anyway.
    let lazy: Vec<&'static str> = LAZY_LABELS
        .iter()
        .copied()
        .filter(|&label| {
            if label == "setup" {
                // Never in the middle of an update switch: the person was using Lens a second ago.
                let swapping = std::env::var_os(crate::source_update::SWAP_READY_ENV).is_some();
                return !swapping && crate::commands::setup_flow::setup_due(&initial_config);
            }
            // Lens Command and Lens Cleaner are always built on first use.
            label != "command"
                && label != "cleaner"
                && label != "testerhub"
                && label != "studio"
                && !initial_config.func.lazy_windows
        })
        .collect();
    let lazy_handle = handle.clone();
    thread::spawn(move || build_lazy_windows(&lazy_handle, &lazy));

    // Apply initial taskbar preference (OFF by default). The native desktop icons stay where they
    // are: Lens only shows its Desktop tab, and the icons are tucked away only when the person
    // asks (the tab's right-click or the drawer's Condense). Showing them here also repairs a
    // run that ended with them hidden and no chance to restore them.
    // The taskbar goes only when Lens takes over the desktop in one step, Dock and Top Bar shown
    // at the same moment (app::loadguard reveal); until then Windows looks as it did.
    if !initial_config.func.hide_native_taskbar {
        set_native_taskbar_hidden(false);
    }
    set_desktop_icons_hidden(false);

    // Window styling (borders, title bars, roundness, the window buttons) starts when Lens takes over
    // the desktop, so other apps' windows change once, in the same moment as everything else, and
    // during an update switch they keep the old Lens's identical styling until then (DESIGN.md §9.4).
    {
        let styling = initial_config.clone();
        crate::app::loadguard::on_reveal(&handle, move |_| {
            // Lens DWM Hook Engine (retroactive + active Win32 borders/titlebars/roundness/opacity)
            apply_theme_to_system(&styling, false);
            if styling.func.injected_hook {
                win_dwm_engine::start_dwm_hook_engine();
            }
            // Native Win32 pixel-matched Green·Yellow·Red Caption Engine (Chrome, Electron, Explorer…)
            #[cfg(windows)]
            {
                win_caption_engine::set_caption_engine_config(&styling.window_controls, styling.theme.border_radius);
                win_caption_engine::start_caption_engine();
            }
        });
    }

    // Event-driven window tracking: pushes the window list to every surface the moment it
    // changes, and styles new windows from outside their process.
    #[cfg(windows)]
    {
        let ev_handle = handle.clone();
        let last_sig = Mutex::new(String::new());
        win_events::start_window_event_tracker(move || {
            let list = list_running_windows();
            let sig: String = list
                .iter()
                .map(|w| {
                    format!(
                        "{}|{}|{}{}{};",
                        w.hwnd,
                        w.title,
                        w.is_focused as u8,
                        w.is_minimized as u8,
                        w.is_maximized as u8
                    )
                })
                .collect();
            let mut last = last_sig.lock().unwrap_or_else(|e| e.into_inner());
            if *last != sig {
                *last = sig;
                let _ = ev_handle.emit("lens://windows-changed", &list);
            }
        });
    }


    // Refresh the Windhawk mod only if the person installed it earlier (never installs it).
    let _ = sync_lens_windhawk_mod(
        "#0C0C0F",
        "#27272C",
        initial_config.theme.border_radius,
        false,
    );

    // Auto-register startup in release builds when enabled
    #[cfg(not(debug_assertions))]
    if initial_config.func.run_on_startup {
        let _ = set_run_on_startup(true);
    }

    // Dock, top bar and desktop tab stay hidden until their pages report ready (B-21); the load
    // guard watching them was started at the top of setup.
    position_dock_and_bars(&handle, &initial_config);
    // Desktop icons clear of the bars: its own thread, which waits for the Dock and Top Bar.
    crate::icon_room::start(&handle);

    // Shell mode: start the user's startup apps, then mark the boot good after ~20 s.
    if running_as_shell {
        thread::spawn(|| {
            thread::sleep(Duration::from_secs(3));
            let n = win_shell::run_startup_apps();
            eprintln!("[Lens Shell] Started {} startup item(s).", n);
        });
    }
    thread::spawn(|| {
        thread::sleep(Duration::from_secs(win_shell::BOOT_OK_AFTER_SECS));
        win_shell::mark_shell_boot_ok();
    });
    // Crash-loop guard: this start counts as good once the UI has been up for a while.
    crate::app::safe_start::mark_started_when_up();
    // An old WebView2 runtime gets one notice (Lens still starts).
    crate::app::webview_check::check(&handle);
    // Lens Cleaner: snapshot / low-space alert / weekly SAFE clean, each off until turned on.
    crate::commands::cleaner::start_background(handle.clone());
    // ThumbDesk: the badge on its Dock icon (idle unless it's installed and pinned).
    crate::commands::thumbdesk::start_badge(handle.clone());
    // Desktop widgets (off by default): the host window just above the desktop.
    crate::commands::desktop_widgets::start(handle.clone());
    // Lens Mobile and camera gestures (both off by default): serve / watch only if left on.
    {
        let h = handle.clone();
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_secs(6));
            crate::mobile::start_if_enabled(&h);
            crate::commands::mobile::watch_gestures(&h);
        });
    }

    // Auto-tiling + workspaces (both default off; inert until enabled)
    {
        let wa = handle.clone();
        win_tiler::set_work_area_provider(move || {
            let cfg = wa.state::<AppState>().config.lock().ok()?.clone();
            tiling_work_area(&wa, &cfg).map(|(x, y, w, h)| win_tiler::TileRect { x, y, w, h })
        });
        let th = handle.clone();
        win_tiler::set_tiling_status_listener(move |s| {
            let _ = th.emit("lens://tiling-changed", s);
        });
        let wh = handle.clone();
        win_workspaces::set_workspace_status_listener(move |s| {
            let _ = wh.emit("lens://workspaces-changed", s);
        });
        win_workspaces::apply_workspaces_config(initial_config.workspaces.clone());
        win_tiler::apply_tiling_config(initial_config.tiling.clone());
    }

    // Productivity input (all off by default): hot corners, Alt+drag, quiet hours, app summon.
    let hc = handle.clone();
    win_hotcorners::set_action_handler(move |action| {
        crate::commands::shell::run_corner_action(&hc, &action);
    });
    win_hotcorners::apply_hot_corners_config(initial_config.hot_corners.clone());
    win_altdrag::apply_alt_drag_config(initial_config.alt_drag.clone());
    win_notifications::set_dnd_schedule(initial_config.dnd_schedule.clone());
    crate::commands::shell::sync_app_summon(&handle, &initial_config.app_summon);

    // Wallpaper (default off) + its pause monitor
    sync_wallpaper(&handle);
    let wp = handle.clone();
    win_wallpaper::start_pause_monitor(move |reason| {
        let _ = wp.emit("lens://wallpaper-pause", reason);
        // No desktop input hook while the wallpaper is paused (covered / on battery).
        crate::app::integration::sync_desktop_input(
            &wp,
            &win_wallpaper::current_state(),
            reason.is_some(),
        );
    });

    // File index for search: first build after 8 s, refresh every 15 min, cancellable
    win_search::start_file_index();
    crate::win_quick_settings::start_night_light_schedule();

    // Plugins: copy the 4 example plugins once, all switched off
    if let Err(e) = win_plugins::install_example_plugins_if_first_run() {
        eprintln!("[Lens Plugins] Example install skipped: {}", e);
    }

    // Opt-in services
    if initial_config.mcp.enabled {
        sync_mcp_server(&handle, true);
    }
    if initial_config.func.tray_host {
        start_tray_host_with_events(&handle);
    }
    if initial_config.func.clipboard_history {
        start_clipboard_with_events(&handle);
    }

    // Settings no longer opens by itself on every start (DESIGN.md §9.4): a start shows nothing
    // but the loading bar and then the desktop. It is built hidden and opens from the Dock.
    eprintln!("[Lens UI] Setup complete!");

    crate::app::tray::build_tray(app)?;

    // Global Hotkeys: the Command Palette and Widget Drawer keys from config.func (Alt+Space, Ctrl+Alt+W by default)
    let palette_shortcut = Shortcut::new(Some(Modifiers::ALT), Code::Space);
    let widgets_shortcut = Shortcut::new(Some(Modifiers::ALT), Code::KeyW);
    let h_pal = handle.clone();
    let _ = app.global_shortcut().on_shortcut(palette_shortcut, move |_app, _s, ev| {
        if ev.state == ShortcutState::Pressed {
            toggle_surface(h_pal.clone(), "palette".into());
        }
    });
    let h_wid = handle.clone();
    let _ = app.global_shortcut().on_shortcut(widgets_shortcut, move |_app, _s, ev| {
        if ev.state == ShortcutState::Pressed {
            toggle_surface(h_wid.clone(), "widgets".into());
        }
    });

    // Alt+1..9 activates the Nth Dock app (opt-in: takes these keys away from every app).
    if initial_config.func.dock_number_hotkeys {
        let digits = [
            Code::Digit1,
            Code::Digit2,
            Code::Digit3,
            Code::Digit4,
            Code::Digit5,
            Code::Digit6,
            Code::Digit7,
            Code::Digit8,
            Code::Digit9,
        ];
        for (i, code) in digits.into_iter().enumerate() {
            let h = handle.clone();
            let _ = app.global_shortcut().on_shortcut(
                Shortcut::new(Some(Modifiers::ALT), code),
                move |_app, _s, ev| {
                    if ev.state == ShortcutState::Pressed {
                        let _ = h.emit_to("dock", "lens://dock-activate-index", (i + 1) as u32);
                    }
                },
            );
        }
    }

    // Alt+A (Launcher), Alt+` (Overview)
    let launcher_shortcut = Shortcut::new(Some(Modifiers::ALT), Code::KeyA);
    let overview_shortcut = Shortcut::new(Some(Modifiers::ALT), Code::Backquote);
    let h_lau = handle.clone();
    let _ = app.global_shortcut().on_shortcut(launcher_shortcut, move |_app, _s, ev| {
        if ev.state == ShortcutState::Pressed {
            toggle_surface(h_lau.clone(), "launcher".into());
        }
    });
    let h_ovw = handle.clone();
    let _ = app.global_shortcut().on_shortcut(overview_shortcut, move |_app, _s, ev| {
        if ev.state == ShortcutState::Pressed {
            toggle_surface(h_ovw.clone(), "overview".into());
        }
    });

    // Shell mode only: Ctrl+Alt+Shift+E brings Windows Explorer back at any time.
    if running_as_shell {
        let explorer_shortcut = Shortcut::new(
            Some(Modifiers::CONTROL | Modifiers::ALT | Modifiers::SHIFT),
            Code::KeyE,
        );
        let _ = app.global_shortcut().on_shortcut(explorer_shortcut, move |_app, _s, ev| {
            if ev.state == ShortcutState::Pressed {
                let _ = win_shell::start_explorer_as_shell(true, false);
            }
        });
    }

    // Keyboard tiling — opt-in, because global hotkeys take these keys away from every app
    if initial_config.func.tiling_hotkeys {
        let ca = Modifiers::CONTROL | Modifiers::ALT;
        let cas = Modifiers::CONTROL | Modifiers::ALT | Modifiers::SHIFT;
        let als = Modifiers::ALT | Modifiers::SHIFT;
        let bindings: [(Modifiers, Code, &'static str, &'static str); 18] = [
            (als, Code::ArrowLeft, "focus", "left"),
            (als, Code::ArrowRight, "focus", "right"),
            (als, Code::ArrowUp, "focus", "up"),
            (als, Code::ArrowDown, "focus", "down"),
            (ca, Code::ArrowLeft, "snap", "left"),
            (ca, Code::ArrowRight, "snap", "right"),
            (ca, Code::ArrowUp, "snap", "top"),
            (ca, Code::ArrowDown, "snap", "bottom"),
            (ca, Code::KeyU, "snap", "top-left"),
            (ca, Code::KeyI, "snap", "top-right"),
            (ca, Code::KeyJ, "snap", "bottom-left"),
            (ca, Code::KeyK, "snap", "bottom-right"),
            (ca, Code::Enter, "snap", "maximize"),
            (ca, Code::KeyC, "snap", "center"),
            (ca, Code::Space, "cycle", "next"),
            (cas, Code::Space, "cycle", "prev"),
            (ca, Code::KeyT, "tile", "focus-stack"),
            (ca, Code::KeyG, "tile", "grid"),
        ];
        for (mods, code, action, arg) in bindings {
            let h = handle.clone();
            let _ = app.global_shortcut().on_shortcut(
                Shortcut::new(Some(mods), code),
                move |_app, _s, ev| {
                    if ev.state == ShortcutState::Pressed {
                        let _ = run_tiling(&h, action, arg);
                    }
                },
            );
        }
        // Auto-tiling extras: swap, float, monocle, stack, resize, retile, workspaces 1–3
        let extra: [(Modifiers, Code, &'static str, &'static str); 15] = [
            (cas, Code::ArrowLeft, "swap", "left"),
            (cas, Code::ArrowRight, "swap", "right"),
            (cas, Code::ArrowUp, "swap", "up"),
            (cas, Code::ArrowDown, "swap", "down"),
            (ca, Code::KeyF, "float", ""),
            (ca, Code::KeyM, "monocle", ""),
            (ca, Code::KeyS, "stack", ""),
            (ca, Code::KeyN, "stack-next", ""),
            (ca, Code::KeyP, "promote", ""),
            (ca, Code::Equal, "resize", "grow"),
            (ca, Code::Minus, "resize", "shrink"),
            (ca, Code::KeyR, "retile", ""),
            (als, Code::Digit1, "workspace", "1"),
            (als, Code::Digit2, "workspace", "2"),
            (als, Code::Digit3, "workspace", "3"),
        ];
        for (mods, code, action, arg) in extra {
            let h = handle.clone();
            let _ = app.global_shortcut().on_shortcut(
                Shortcut::new(Some(mods), code),
                move |_app, _s, ev| {
                    if ev.state == ShortcutState::Pressed {
                        let _ = run_tiling(&h, action, arg);
                    }
                },
            );
        }
    }

    // Wave 4–6 features: shell keys, pointer effects, Playground idle mode, crash reports and
    // updates, the browser bridge adapters, clipboard history v2 and Lens Command hotkeys.
    crate::app::integration::setup(app, &initial_config);

    // Apps asking for attention (FlashWindowEx): the Dock shows them like the taskbar would.
    crate::attention::start(handle.clone());

    // Spotify opening: ask once whether Lens Music should cover it (then do so if the answer was yes).
    crate::music::spotify_overlay::start(&handle);

    // Background thread: theme sync, Top Bar / Dock auto-hide, click-through, desktop tab.
    crate::app::watcher::spawn_watcher(
        handle.clone(),
        bg_config,
        bg_dock_pill_width,
        bg_dock_menu_open,
        bg_topbar_visible,
        bg_topbar_search_open,
    );
    Ok(())
}
