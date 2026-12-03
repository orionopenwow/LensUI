//! 0.6: Backdrop Lab is the one animated desktop (docs/plans/backdrops-0.6.md).
//!
//! On the first start of 0.6 every retired Playground scene, Theme glow and living wallpaper is
//! swapped for the closest Backdrop Lab preset, the cursor-reactive extras go off, and a living
//! theme pack is swapped for the closest regular pack (the frontend applies that one, since packs
//! live there). The old settings are backed up first, one notice says what changed, and
//! **Undo for now** puts them back and keeps the retired scenes until the next update.
//!
//! The step is marked in `wallpaper.json` (`backdropsVersion`), not in the main config's version,
//! so it runs exactly once whatever order other migrations land in.

use crate::win_wallpaper::{self, WallpaperSettings};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::Mutex;

/// Bump when a later release retires more scenes.
pub const BACKDROPS_VERSION: u32 = 1;
pub const BACKDROP_SCENE: &str = "backdrop";

/// Retired scene id → (Backdrop Lab preset id, its name, follow the theme's colours).
pub const SCENE_MAP: &[(&str, &str, &str, bool)] = &[
    ("aurora", "nature-polar-curtain", "Polar Curtain", false),
    ("living-aurora", "nature-polar-curtain", "Polar Curtain", false),
    ("starfield", "lens-nebula", "Lens Nebula", false),
    ("constellation", "lens-nebula", "Lens Nebula", false),
    ("living-moonlight", "lens-nebula", "Lens Nebula", false),
    ("living-tides", "nature-moon-sea", "Moon Sea", false),
    ("rain", "nature-moon-sea", "Moon Sea", false),
    ("living-golden-hour", "nature-afternoon-wall", "Afternoon Wall", false),
    ("living-desert", "nature-afternoon-wall", "Afternoon Wall", false),
    ("living-seasons", "nature-afternoon-wall", "Afternoon Wall", false),
    ("living-city-night", "pattern-midnight-tiles", "Midnight Tiles", false),
    ("flow", "soft-lagoon", "Lagoon", false),
    ("ink", "soft-lagoon", "Lagoon", false),
    ("sand", "glass-night-drive", "Night Drive", false),
    ("living-sky", "lens-nebula", "Lens Nebula", false),
    ("sky-clock", "lens-nebula", "Lens Nebula", false),
    ("living-weather", "lens-nebula", "Lens Nebula", false),
    // Theme glow: Backdrop Lab in the theme's own colours.
    ("ambient", "lens-nebula", "your theme's colours", true),
];

/// Living theme pack → the regular pack with the closest palette (picked by hand from base and
/// accent colours).
pub const PACK_MAP: &[(&str, &str)] = &[
    ("living-sky", "tokyo-night"),
    ("living-moonlight", "midnight"),
    ("living-seasons", "everforest-dark"),
    ("living-golden-hour", "gruvbox-warm"),
    ("living-weather", "nord-frost"),
    ("living-tides", "solarized-matte"),
    ("living-city-night", "cyberpunk-amber"),
    ("living-aurora", "everforest-dark"),
    ("living-desert", "gruvbox-warm"),
];

pub fn retired(scene: &str) -> Option<&'static (&'static str, &'static str, &'static str, bool)> {
    SCENE_MAP.iter().find(|(id, ..)| *id == scene)
}

pub fn pack_for(pack: &str) -> Option<&'static str> {
    PACK_MAP.iter().find(|(from, _)| *from == pack).map(|(_, to)| *to)
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackdropNotice {
    /// The scene that was showing ("" when only a pack or an idle/workspace scene changed).
    pub from_scene: String,
    /// The preset's name ("Polar Curtain").
    pub preset_name: String,
    /// Living pack to swap and its replacement (the frontend applies it).
    pub pack_from: Option<String>,
    pub pack_to: Option<String>,
}

impl BackdropNotice {
    pub fn is_empty(&self) -> bool {
        self.from_scene.is_empty() && self.preset_name.is_empty() && self.pack_from.is_none()
    }

    /// The one line the person sees.
    pub fn text(&self) -> String {
        match (self.preset_name.is_empty(), &self.pack_to) {
            (false, Some(p)) => format!("Live wallpapers now come from Backdrop Lab. Yours is now {}, and your theme is now {}.", self.preset_name, p),
            (false, None) => format!("Live wallpapers now come from Backdrop Lab. Yours is now {}.", self.preset_name),
            (true, Some(p)) => format!("Living themes have retired. Your theme is now {p}, the closest match."),
            (true, None) => "Live wallpapers now come from Backdrop Lab.".to_string(),
        }
    }
}

fn set_preset(s: &mut WallpaperSettings, preset: &str, follow_theme: bool) {
    if !s.scene_options.is_object() {
        s.scene_options = Value::Object(Default::default());
    }
    let opts = s.scene_options.as_object_mut().expect("object");
    let mut b = opts.get(BACKDROP_SCENE).and_then(Value::as_object).cloned().unwrap_or_default();
    b.insert("preset".into(), json!(preset));
    b.insert("followTheme".into(), json!(follow_theme));
    opts.insert(BACKDROP_SCENE.into(), Value::Object(b));
}

/// Pure: swaps every retired scene in `s` (and a living `theme_pack`) for its replacement.
/// Running it on already-migrated settings changes nothing and returns an empty notice.
pub fn migrate(s: &mut WallpaperSettings, theme_pack: &str) -> BackdropNotice {
    let mut n = BackdropNotice::default();
    if s.backdrops_version >= BACKDROPS_VERSION {
        return n;
    }
    // The wallpaper scene picks the preset; idle and workspace scenes follow it (Backdrop Lab's
    // options are per scene, so every place that showed a retired scene shows the same backdrop).
    let main = retired(&s.scene).copied();
    let first_other = std::iter::once(s.idle_scene.as_str())
        .chain(s.workspace_scenes.values().map(String::as_str))
        .find_map(retired)
        .copied();
    if let Some((from, preset, name, follow)) = main.or(first_other) {
        let already = s.scene_options.get(BACKDROP_SCENE).is_some();
        if main.is_some() || !already {
            set_preset(s, preset, follow);
        }
        if main.is_some() {
            n.from_scene = from.to_string();
            s.scene = BACKDROP_SCENE.into();
        }
        n.preset_name = name.to_string();
    }
    if retired(&s.idle_scene).is_some() {
        s.idle_scene = BACKDROP_SCENE.into();
    }
    for v in s.workspace_scenes.values_mut() {
        if retired(v).is_some() {
            *v = BACKDROP_SCENE.into();
        }
    }
    // The cursor-reactive extras retire with the scenes that used them.
    s.interactive = false;
    s.ripples = false;
    if let Some(to) = pack_for(theme_pack) {
        n.pack_from = Some(theme_pack.to_string());
        n.pack_to = Some(to.to_string());
    }
    s.backdrops_version = BACKDROPS_VERSION;
    n
}

/// After migration, a retired scene chosen by any path (voice "aurora wallpaper", AI, an old
/// `.lenstheme`) becomes its preset, unless the person chose Undo for now.
pub fn map_on_save(s: &mut WallpaperSettings) {
    if s.keep_retired || s.backdrops_version < BACKDROPS_VERSION {
        return;
    }
    if let Some((_, preset, _, follow)) = retired(&s.scene).copied() {
        set_preset(s, preset, follow);
        s.scene = BACKDROP_SCENE.into();
    }
    if retired(&s.idle_scene).is_some() {
        s.idle_scene = BACKDROP_SCENE.into();
    }
    for v in s.workspace_scenes.values_mut() {
        if retired(v).is_some() {
            *v = BACKDROP_SCENE.into();
        }
    }
    s.interactive = false;
}

// ---------------------------------------------------------------------------------------------
// Runtime: once at start, the backup, the pending notice and Undo.
// ---------------------------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Backup {
    wallpaper: Value,
    theme_pack: String,
}

static PENDING: Mutex<Option<BackdropNotice>> = Mutex::new(None);

pub fn backup_path() -> PathBuf {
    crate::config::config_dir().join("backups").join("pre-0.6-wallpaper.json")
}

/// Runs the migration once, at start-up, before any wallpaper window reads its settings.
pub fn run_once(theme_pack: &str) {
    let raw = std::fs::read_to_string(crate::config::config_dir().join("wallpaper.json")).ok();
    let mut s = win_wallpaper::load_settings();
    if s.backdrops_version >= BACKDROPS_VERSION {
        return;
    }
    let before = raw.as_deref().and_then(|t| serde_json::from_str::<Value>(t).ok()).unwrap_or(Value::Null);
    let notice = migrate(&mut s, theme_pack);
    if !notice.is_empty() {
        let b = Backup { wallpaper: before, theme_pack: theme_pack.to_string() };
        let p = backup_path();
        if let Some(d) = p.parent() {
            let _ = std::fs::create_dir_all(d);
        }
        if let Err(e) = serde_json::to_vec_pretty(&b).map_err(|e| e.to_string()).and_then(|v| std::fs::write(&p, v).map_err(|e| e.to_string())) {
            // Without a backup there is no Undo: leave everything as it was and try next start.
            crate::tester::log("warn", "backdrops", &format!("Couldn't write the backup, not migrating yet: {e}"));
            return;
        }
    }
    match win_wallpaper::save_settings(s) {
        Ok(_) => {
            if !notice.is_empty() {
                crate::tester::log("info", "backdrops", &format!("Migrated: {}", notice.text()));
                *PENDING.lock().unwrap_or_else(|e| e.into_inner()) = Some(notice);
            }
        }
        Err(e) => {
            crate::tester::log("warn", "backdrops", &format!("Couldn't save the migrated wallpaper settings: {e}"));
        }
    }
}

/// The notice, once (the Dock shows it).
pub fn take_notice() -> Option<BackdropNotice> {
    PENDING.lock().unwrap_or_else(|e| e.into_inner()).take()
}

/// The last notice's backup exists (Settings shows Undo while it does).
pub fn can_undo() -> bool {
    backup_path().is_file() && !win_wallpaper::load_settings().keep_retired
}

/// Undo for now: the old wallpaper settings come back and stay until the next update. Returns
/// the theme pack to put back ("" when it wasn't changed).
pub fn undo() -> Result<String, String> {
    let text = std::fs::read_to_string(backup_path()).map_err(|_| "There's nothing to undo.".to_string())?;
    let b: Backup = serde_json::from_str(&text).map_err(|_| "The wallpaper backup couldn't be read.".to_string())?;
    let mut s: WallpaperSettings = if b.wallpaper.is_null() { WallpaperSettings::default() } else { serde_json::from_value(b.wallpaper).unwrap_or_default() };
    s.backdrops_version = BACKDROPS_VERSION;
    s.keep_retired = true;
    win_wallpaper::save_settings(s)?;
    Ok(if pack_for(&b.theme_pack).is_some() { b.theme_pack } else { String::new() })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn with(scene: &str) -> WallpaperSettings {
        WallpaperSettings { scene: scene.into(), interactive: true, ripples: true, ..Default::default() }
    }

    #[test]
    fn every_retired_scene_maps_to_a_card_preset() {
        let card = ["lens-nebula", "soft-lagoon", "nature-polar-curtain", "nature-moon-sea", "nature-afternoon-wall", "pattern-midnight-tiles", "glass-night-drive"];
        for (id, preset, name, _) in SCENE_MAP {
            assert!(card.contains(preset), "{id} → {preset}");
            assert!(!name.is_empty());
            let mut s = with(id);
            let n = migrate(&mut s, "");
            assert_eq!(s.scene, BACKDROP_SCENE);
            assert_eq!(n.from_scene, *id);
            assert_eq!(s.scene_options[BACKDROP_SCENE]["preset"], *preset);
            assert!(!s.interactive && !s.ripples);
        }
    }

    #[test]
    fn theme_glow_follows_the_theme() {
        let mut s = with("ambient");
        migrate(&mut s, "");
        assert_eq!(s.scene_options[BACKDROP_SCENE]["followTheme"], true);
    }

    #[test]
    fn idle_and_workspace_scenes_follow() {
        let mut s = WallpaperSettings { scene: "".into(), idle_scene: "rain".into(), ..Default::default() };
        s.workspace_scenes.insert("ws-1".into(), "sand".into());
        s.workspace_scenes.insert("ws-2".into(), "backdrop".into());
        let n = migrate(&mut s, "");
        assert_eq!(s.idle_scene, BACKDROP_SCENE);
        assert!(s.workspace_scenes.values().all(|v| v == BACKDROP_SCENE));
        assert_eq!(s.scene, "", "a picture wallpaper stays a picture");
        assert_eq!(n.from_scene, "");
        assert_eq!(n.preset_name, "Moon Sea");
    }

    #[test]
    fn existing_backdrop_choice_is_kept() {
        let mut s = WallpaperSettings { scene: "backdrop".into(), idle_scene: "aurora".into(), ..Default::default() };
        set_preset(&mut s, "glass-amethyst", false);
        migrate(&mut s, "");
        assert_eq!(s.scene_options[BACKDROP_SCENE]["preset"], "glass-amethyst");
    }

    #[test]
    fn living_packs_map_to_real_packs() {
        for (from, to) in PACK_MAP {
            let n = migrate(&mut WallpaperSettings::default(), from);
            assert_eq!(n.pack_to.as_deref(), Some(*to));
            assert!(!to.starts_with("living-"));
        }
        assert!(migrate(&mut WallpaperSettings::default(), "nord-frost").pack_to.is_none());
    }

    #[test]
    fn runs_once_and_plain_settings_say_nothing() {
        let mut s = with("aurora");
        assert!(!migrate(&mut s, "living-sky").is_empty());
        let again = s.clone();
        assert!(migrate(&mut s, "living-sky").is_empty());
        assert_eq!(s, again);
        let mut fresh = WallpaperSettings::default();
        assert!(migrate(&mut fresh, "graphite").is_empty());
        assert_eq!(fresh.backdrops_version, BACKDROPS_VERSION);
    }

    #[test]
    fn later_choices_of_retired_scenes_map_unless_kept() {
        let mut s = with("starfield");
        s.backdrops_version = BACKDROPS_VERSION;
        map_on_save(&mut s);
        assert_eq!(s.scene, BACKDROP_SCENE);
        let mut kept = with("starfield");
        kept.backdrops_version = BACKDROPS_VERSION;
        kept.keep_retired = true;
        map_on_save(&mut kept);
        assert_eq!(kept.scene, "starfield");
        let mut old = with("starfield");
        map_on_save(&mut old);
        assert_eq!(old.scene, "starfield", "not before the migration ran");
    }

    #[test]
    fn notice_text() {
        let n = BackdropNotice { from_scene: "aurora".into(), preset_name: "Polar Curtain".into(), pack_from: None, pack_to: None };
        assert_eq!(n.text(), "Live wallpapers now come from Backdrop Lab. Yours is now Polar Curtain.");
        let p = BackdropNotice { pack_from: Some("living-sky".into()), pack_to: Some("tokyo-night".into()), ..Default::default() };
        assert!(p.text().contains("tokyo-night"));
    }
}
