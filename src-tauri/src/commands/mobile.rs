//! Lens Mobile, the Lens Arcade and camera gestures (docs/MOBILE.md, docs/GESTURES.md). Every
//! feature here is off by default; nothing is served, opened or watched until the person turns
//! it on in Settings › Lens Mobile.

use crate::mobile::{self, MobileInfo};
use crate::AppState;
use tauri::{AppHandle, Emitter, Manager, State};

pub(crate) const ARCADE: &str = "arcade";
pub(crate) const GESTURES: &str = "gestures";
/// Sent to the Arcade when it opens: `{ game, player }`.
pub(crate) const EVT_ARCADE_OPEN: &str = "lens://arcade/open";
/// From the gestures window: `{ watching, awake, gesture? }` for the Top Bar dot and Settings.
pub(crate) const EVT_GESTURE_STATE: &str = "lens://gestures/state";
/// A recognised gesture, for the Arcade and the practice view.
pub(crate) const EVT_GESTURE: &str = "lens://gestures/fired";

fn cfg(state: &State<AppState>) -> crate::config::LensConfig {
    state.config.lock().map(|c| c.clone()).unwrap_or_default()
}

#[tauri::command]
pub(crate) fn mobile_status() -> MobileInfo {
    mobile::info()
}

/// Turns Lens Mobile on or off (the setting itself is saved by Settings with the config).
#[tauri::command]
pub(crate) fn mobile_set_on(app: AppHandle, state: State<AppState>, on: bool) -> Result<MobileInfo, String> {
    if on {
        let level = cfg(&state).mobile.level;
        mobile::start(&app, &level)?;
        mobile::new_pairing()
    } else {
        mobile::stop();
        Ok(MobileInfo { on: false, ..mobile::info() })
    }
}

#[tauri::command]
pub(crate) fn mobile_pair() -> Result<MobileInfo, String> {
    mobile::new_pairing()
}

#[tauri::command]
pub(crate) fn mobile_cancel_pair() -> MobileInfo {
    mobile::cancel_pairing();
    mobile::info()
}

#[tauri::command]
pub(crate) fn mobile_remove_device(id: String) -> Result<MobileInfo, String> {
    mobile::remove_device(&id)
}

#[tauri::command]
pub(crate) fn mobile_set_level(level: String) -> MobileInfo {
    mobile::set_level(&level);
    mobile::info()
}

/// Connected phones as Arcade players: `[{ player, name }]`.
#[tauri::command]
pub(crate) fn mobile_players() -> Vec<serde_json::Value> {
    mobile::players().into_iter().map(|(p, n)| serde_json::json!({ "player": p, "name": n })).collect()
}

/// The Arcade tells phones the score, a buzz, or that a game ended. Only `t: "game"` messages.
#[tauri::command]
pub(crate) fn mobile_game_push(msg: serde_json::Value, player: Option<u64>) -> Result<(), String> {
    let mut m = msg;
    let obj = m.as_object_mut().ok_or("not an object")?;
    obj.insert("t".into(), "game".into());
    let s = serde_json::to_string(&m).map_err(|e| e.to_string())?;
    if s.len() > 2048 {
        return Err("too big".into());
    }
    match player {
        Some(p) => mobile::send_to(p, &s),
        None => mobile::broadcast(&s),
    }
    Ok(())
}

// ------------------------------------------------------------------------------- Arcade

static ARCADE_BUILD: std::sync::Mutex<()> = std::sync::Mutex::new(());

fn ensure(app: &AppHandle, label: &str) -> Result<tauri::WebviewWindow, String> {
    if let Some(w) = app.get_webview_window(label) {
        return Ok(w);
    }
    let _one = ARCADE_BUILD.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(w) = app.get_webview_window(label) {
        return Ok(w);
    }
    crate::app::setup::build_window_from_config(app, label).ok_or_else(|| format!("the {label} window could not be created"))
}

/// Opens the Lens Arcade with a game (from Settings, Command, or a phone's Play tab).
pub(crate) fn open_arcade(app: &AppHandle, game: &str, player: Option<u64>) {
    let app = app.clone();
    let game = game.to_string();
    std::thread::spawn(move || {
        let fresh = app.get_webview_window(ARCADE).is_none();
        match ensure(&app, ARCADE) {
            Ok(w) => {
                // On the display it was invoked from (app/invoker.rs).
                crate::app::invoker::carry_to_invoker(&app, ARCADE);
                let _ = w.show();
                let _ = w.set_focus();
                // A new window needs a moment before it listens.
                if fresh {
                    std::thread::sleep(std::time::Duration::from_millis(900));
                }
                let _ = app.emit_to(ARCADE, EVT_ARCADE_OPEN, serde_json::json!({ "game": game, "player": player }));
                mobile::broadcast(&serde_json::json!({ "t": "game", "game": game }).to_string());
                watch_gestures(&app);
            }
            Err(e) => eprintln!("[Lens UI] arcade: {e}"),
        }
    });
}

#[tauri::command]
pub(crate) fn open_arcade_cmd(app: AppHandle, game: Option<String>) {
    open_arcade(&app, game.as_deref().unwrap_or(""), None);
}

#[tauri::command]
pub(crate) fn arcade_close(app: AppHandle) {
    if let Some(w) = app.get_webview_window(ARCADE) {
        let _ = w.hide();
    }
    mobile::broadcast(r#"{"t":"game","ended":true,"text":"The Arcade was closed on your PC"}"#);
    watch_gestures(&app);
}

// ------------------------------------------------------------------------------- gestures

fn arcade_open(app: &AppHandle) -> bool {
    app.get_webview_window(ARCADE).and_then(|w| w.is_visible().ok()).unwrap_or(false)
}

static PRACTICE: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct WatchPlan {
    /// The camera may be on.
    pub watch: bool,
    /// A game or the practice view is open: no wake step, and the hand position is streamed.
    pub games: bool,
    pub sensitivity: u8,
}

/// Whether the camera may be on now (the gestures window asks every couple of seconds).
#[tauri::command]
pub(crate) fn gestures_should_watch(app: AppHandle, state: State<AppState>) -> WatchPlan {
    let g = cfg(&state).gestures;
    let media = crate::win_media::get_media_now_playing().is_playing;
    let games = arcade_open(&app) || PRACTICE.load(std::sync::atomic::Ordering::SeqCst);
    WatchPlan { watch: crate::gestures::should_watch(&g, media, games, false), games, sensitivity: g.sensitivity }
}

/// Builds (or closes) the hidden gestures window to match the setting.
pub(crate) fn watch_gestures(app: &AppHandle) {
    let on = app.state::<AppState>().config.lock().map(|c| c.gestures.enabled).unwrap_or(false);
    if on {
        if app.get_webview_window(GESTURES).is_none() {
            if let Ok(w) = ensure(app, GESTURES) {
                crate::gestures::allow_camera_for(&w);
            }
        }
    } else if let Some(w) = app.get_webview_window(GESTURES) {
        // Closing the window ends the camera stream at once.
        let _ = w.destroy();
        let _ = app.emit(EVT_GESTURE_STATE, serde_json::json!({ "watching": false, "awake": false }));
    }
}

/// Settings calls this after turning gestures on or off (the setting is saved with the config).
#[tauri::command]
pub(crate) fn gestures_apply(app: AppHandle) {
    std::thread::spawn(move || watch_gestures(&app));
}

/// The practice view in Settings is open (the camera may run while it is).
#[tauri::command]
pub(crate) fn gestures_practice(app: AppHandle, on: bool) {
    PRACTICE.store(on, std::sync::atomic::Ordering::SeqCst);
    let _ = app.emit_to(GESTURES, "lens://gestures/practice", on);
}

/// From the gestures window: the camera/wake state, passed on to the Top Bar and Settings.
#[tauri::command]
pub(crate) fn gestures_state(app: AppHandle, watching: bool, awake: bool, label: Option<String>, note: Option<String>) {
    let _ = app.emit(EVT_GESTURE_STATE, serde_json::json!({ "watching": watching, "awake": awake, "label": label, "note": note }));
}

/// From the gestures window while a game or the practice view is open: where the hand is
/// (0–1, the person's own left/right) and whether it's pinching. Never stored.
#[tauri::command]
pub(crate) fn gestures_hand(app: AppHandle, x: f32, y: f32, pinch: bool, present: bool) {
    let v = serde_json::json!({ "x": x, "y": y, "pinch": pinch, "present": present });
    if arcade_open(&app) {
        let _ = app.emit_to(ARCADE, "lens://gestures/hand", v);
    }
}

/// From the gestures window: a recognised gesture. In a game it goes to the Arcade only;
/// otherwise it runs its low-risk action. Returns the action's name for the on-screen label.
#[tauri::command]
pub(crate) fn gestures_fire(app: AppHandle, state: State<AppState>, gesture: String) -> Option<String> {
    let _ = app.emit(EVT_GESTURE, serde_json::json!({ "gesture": gesture }));
    if arcade_open(&app) || PRACTICE.load(std::sync::atomic::Ordering::SeqCst) {
        return None;
    }
    let g = cfg(&state).gestures;
    let action = crate::gestures::action_for(&g, &gesture)?;
    match action {
        "play_pause" => crate::win_media::media_control_action("play_pause", None),
        "voice" => {
            let a = app.clone();
            std::thread::spawn(move || {
                crate::commands::voice::voice_ptt(a.clone(), true);
                std::thread::sleep(std::time::Duration::from_secs(5));
                crate::commands::voice::voice_ptt(a, false);
            });
        }
        a => mobile::lens_action(&app, a),
    }
    Some(action.to_string())
}

/// Hand points for the practice view (only while it's open; never stored).
#[tauri::command]
pub(crate) fn gestures_points(app: AppHandle, points: Vec<f32>) {
    if PRACTICE.load(std::sync::atomic::Ordering::SeqCst) && points.len() <= 63 {
        let _ = app.emit_to("settings", "lens://gestures/points", points);
    }
}
