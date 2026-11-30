//! Camera gestures (preview, off by default; docs/plans/camera-gestures.md, docs/GESTURES.md).
//!
//! The camera and the hand tracking live in the hidden `gestures` window (MediaPipe Hand
//! Landmarker, bundled with Lens, running on this PC). Frames never leave that window's memory:
//! nothing is written to disk or sent anywhere, and only gesture *names* cross to Rust. This
//! module decides when the camera may be on, and turns a gesture into a low-risk Lens action.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct GesturesConfig {
    /// Off by default. Turned on only in Settings › Lens Mobile › Camera gestures.
    pub enabled: bool,
    /// When the camera may be on: "media" (only while music or a video is playing), "games"
    /// (only in the Lens Arcade and the practice view) or "always" (while you're signed in and the
    /// PC is unlocked).
    pub when: String,
    /// "right" | "left": the hand Lens follows (the other is ignored).
    pub hand: String,
    /// 1 (fewer false triggers) – 5 (reacts to smaller moves).
    pub sensitivity: u8,
    /// Gestures that are switched off, by name.
    pub off: Vec<String>,
}

impl Default for GesturesConfig {
    fn default() -> Self {
        GesturesConfig { enabled: false, when: "media".into(), hand: "right".into(), sensitivity: 3, off: Vec::new() }
    }
}

/// The gestures the classifier (src/gestures/classify.ts) can report, and what each does.
pub const GESTURES: [(&str, &str); 6] = [
    ("swipe_left", "desktop_next"),
    ("swipe_right", "desktop_prev"),
    ("swipe_up", "overview"),
    ("swipe_down", "show_desktop"),
    ("pinch", "play_pause"),
    ("point", "voice"),
];

/// The action for a gesture, or `None` when it's unknown or switched off.
pub fn action_for(cfg: &GesturesConfig, gesture: &str) -> Option<&'static str> {
    if !cfg.enabled || cfg.off.iter().any(|g| g == gesture) {
        return None;
    }
    GESTURES.iter().find(|(g, _)| *g == gesture).map(|(_, a)| *a)
}

/// Whether the camera may be on right now.
pub fn should_watch(cfg: &GesturesConfig, media_playing: bool, games_open: bool, locked: bool) -> bool {
    if !cfg.enabled || locked {
        return false;
    }
    match cfg.when.as_str() {
        "always" => true,
        "games" => games_open,
        _ => media_playing || games_open,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn off_by_default_and_never_on_while_locked() {
        let c = GesturesConfig::default();
        assert!(!c.enabled);
        assert!(!should_watch(&c, true, true, false));
        let on = GesturesConfig { enabled: true, ..Default::default() };
        assert!(should_watch(&on, true, false, false));
        assert!(!should_watch(&on, false, false, false));
        assert!(!should_watch(&on, true, true, true));
        let games = GesturesConfig { enabled: true, when: "games".into(), ..Default::default() };
        assert!(!should_watch(&games, true, false, false));
        assert!(should_watch(&games, false, true, false));
    }

    #[test]
    fn gestures_map_to_low_risk_actions_only() {
        let on = GesturesConfig { enabled: true, off: vec!["point".into()], ..Default::default() };
        assert_eq!(action_for(&on, "pinch"), Some("play_pause"));
        assert_eq!(action_for(&on, "point"), None);
        assert_eq!(action_for(&on, "delete_everything"), None);
        assert_eq!(action_for(&GesturesConfig::default(), "pinch"), None);
        for (_, a) in GESTURES {
            assert!(["desktop_next", "desktop_prev", "overview", "show_desktop", "play_pause", "voice"].contains(&a));
        }
    }
}

/// Camera permission for Lens's own gestures window only: WebView2 asks, Lens answers yes for the
/// camera (the person turned gestures on) and no for everything else. No other Lens window gets
/// this handler, so the camera stays refused everywhere else (Lens Browser keeps its own per-site
/// prompt).
#[cfg(windows)]
pub fn allow_camera_for(win: &tauri::WebviewWindow) {
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        ICoreWebView2PermissionRequestedEventArgs3, COREWEBVIEW2_PERMISSION_KIND, COREWEBVIEW2_PERMISSION_KIND_CAMERA, COREWEBVIEW2_PERMISSION_STATE_ALLOW,
        COREWEBVIEW2_PERMISSION_STATE_DENY,
    };
    use webview2_com::PermissionRequestedEventHandler;
    use windows_core::Interface;
    let _ = win.with_webview(move |pv| {
        let Ok(core) = (unsafe { pv.controller().CoreWebView2() }) else { return };
        let handler = PermissionRequestedEventHandler::create(Box::new(move |_sender, args| {
            crate::failsafe::guard::ffi_guard("gestures.permission_requested", Ok(()), || {
                if let Some(args) = args {
                    let mut k = COREWEBVIEW2_PERMISSION_KIND::default();
                    let camera = unsafe { args.PermissionKind(&mut k) }.is_ok() && k == COREWEBVIEW2_PERMISSION_KIND_CAMERA;
                    let on = crate::config::load_config().gestures.enabled;
                    if let Ok(a3) = args.cast::<ICoreWebView2PermissionRequestedEventArgs3>() {
                        let _ = unsafe { a3.SetSavesInProfile(false.into()) };
                    }
                    let state = if camera && on { COREWEBVIEW2_PERMISSION_STATE_ALLOW } else { COREWEBVIEW2_PERMISSION_STATE_DENY };
                    let _ = unsafe { args.SetState(state) };
                }
                Ok(())
            })
        }));
        let mut token = 0i64;
        let _ = unsafe { core.add_PermissionRequested(&handler, &mut token) };
    });
}

#[cfg(not(windows))]
pub fn allow_camera_for(_win: &tauri::WebviewWindow) {}
