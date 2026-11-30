//! Lens Magic's own setup: the routines and skills the person made.
//!
//! Lens Magic does not learn from or profile the person. There is no memory of past requests;
//! each request carries only what is attached to it, plus the skills the person turned on.
//!
//! * **Routines**: a name plus plain-language steps ("dark mode", "do not disturb for an hour",
//!   "open Spotify"). Each step is parsed by the offline intent engine and runs through the same
//!   tool registry and risk gating as everything else; nothing a routine does skips approval.
//! * **Skills**: named instructions the person turns on ("Write like me", "Release notes"). They
//!   import and export as SKILL.md-style Markdown (a `name` / `description` front matter, then
//!   the instructions), so they can be shared as files.
//!
//! Everything lives in one local file, `%APPDATA%\LensUI\magic.json`. This module never touches
//! the network. "Reset" deletes the file.
//!
//! Custom slash commands already live in Lens Command (`shelf::templates`); Lens Magic links to
//! them rather than keeping a second copy here.

use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::Mutex;

pub const MAX_ROUTINES: usize = 30;
pub const MAX_ROUTINE_STEPS: usize = 12;
pub const MAX_STEP_CHARS: usize = 160;
pub const MAX_SKILLS: usize = 30;
pub const MAX_SKILL_CHARS: usize = 6000;
/// The most skill text added to one request (characters).
pub const MAX_PROMPT_BLOCK: usize = 12_000;


#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct Routine {
    pub id: String,
    pub name: String,
    /// Plain-language steps, each parsed by the offline intent engine when the routine runs.
    pub steps: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct Skill {
    pub id: String,
    pub name: String,
    pub description: String,
    pub instructions: String,
    pub enabled: bool,
    /// "you" or "imported".
    pub source: String,
}

/// `%APPDATA%\LensUI\magic.json`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct MagicStore {
    pub version: u32,
    pub routines: Vec<Routine>,
    pub skills: Vec<Skill>,
}

impl Default for MagicStore {
    fn default() -> Self {
        MagicStore { version: 1, routines: Vec::new(), skills: Vec::new() }
    }
}

fn clean_line(s: &str, max: usize) -> String {
    let one: String = s.chars().map(|c| if c.is_control() { ' ' } else { c }).collect();
    one.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(max).collect()
}

fn clean_block(s: &str, max: usize) -> String {
    let t: String = s.chars().filter(|c| !c.is_control() || *c == '\n' || *c == '\t').take(max).collect();
    t.replace("\r", "").trim().to_string()
}

fn clean_id(id: &str, prefix: &str, n: usize, seen: &mut Vec<String>) -> String {
    let mut id: String = id.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_').take(40).collect();
    if id.is_empty() || seen.contains(&id) {
        let mut i = n;
        loop {
            let cand = format!("{}-{}", prefix, i);
            if !seen.contains(&cand) {
                id = cand;
                break;
            }
            i += 1;
        }
    }
    seen.push(id.clone());
    id
}

impl MagicStore {
    /// Caps, trims and de-duplicates everything so a hand-edited or old file can't break Lens.
    pub fn sanitized(mut self) -> Self {
        self.version = 1;
        let mut seen = Vec::new();
        self.routines = self
            .routines
            .into_iter()
            .filter_map(|mut r| {
                r.name = clean_line(&r.name, 60);
                r.steps = r.steps.iter().map(|s| clean_line(s, MAX_STEP_CHARS)).filter(|s| !s.is_empty()).take(MAX_ROUTINE_STEPS).collect();
                (!r.name.is_empty()).then_some(r)
            })
            .take(MAX_ROUTINES)
            .collect();
        for (i, r) in self.routines.iter_mut().enumerate() {
            r.id = clean_id(&r.id, "r", i + 1, &mut seen);
        }
        self.skills = self
            .skills
            .into_iter()
            .filter_map(|mut s| {
                s.name = clean_line(&s.name, 60);
                s.description = clean_line(&s.description, 200);
                s.instructions = clean_block(&s.instructions, MAX_SKILL_CHARS);
                if s.source != "imported" {
                    s.source = "you".into();
                }
                (!s.name.is_empty() && !s.instructions.is_empty()).then_some(s)
            })
            .take(MAX_SKILLS)
            .collect();
        for (i, s) in self.skills.iter_mut().enumerate() {
            s.id = clean_id(&s.id, "s", i + 1, &mut seen);
        }
        self
    }

    /// The text Magic adds to the system prompt for one request: the skills that are on.
    /// Empty when there is nothing to add.
    pub fn prompt_block(&self) -> String {
        let mut out = String::new();
        let skills: Vec<&Skill> = self.skills.iter().filter(|s| s.enabled).collect();
        if !skills.is_empty() {
            out.push_str("Skills the user turned on (follow them when they fit the request):\n");
            for s in skills {
                out.push_str(&format!("\n## {}\n", s.name));
                if !s.description.is_empty() {
                    out.push_str(&format!("When: {}\n", s.description));
                }
                out.push_str(&s.instructions);
                out.push('\n');
            }
        }
        let mut capped: String = out.chars().take(MAX_PROMPT_BLOCK).collect();
        if out.chars().count() > MAX_PROMPT_BLOCK {
            capped.push_str("\n…[more not shown]");
        }
        capped.trim_end().to_string()
    }
}

// ---------------------------------------------------------------------------------------------
// Skills as files (SKILL.md style)
// ---------------------------------------------------------------------------------------------

/// Reads a skill from Markdown. Accepts a `---` front matter with `name:` and `description:`
/// (the SKILL.md layout), or a plain document whose first `# heading` is the name.
pub fn parse_skill_md(text: &str) -> Result<Skill, String> {
    let text = text.replace("\r\n", "\n");
    let trimmed = text.trim_start_matches('\u{feff}').trim_start();
    let (mut name, mut description, body) = (String::new(), String::new(), String::new());
    let mut body = body;
    if let Some(rest) = trimmed.strip_prefix("---\n") {
        let Some(end) = rest.find("\n---") else {
            return Err("The skill's front matter has no closing ---.".into());
        };
        for line in rest[..end].lines() {
            if let Some((k, v)) = line.split_once(':') {
                let v = v.trim().trim_matches('"').trim_matches('\'').to_string();
                match k.trim().to_ascii_lowercase().as_str() {
                    "name" => name = v,
                    "description" => description = v,
                    _ => {}
                }
            }
        }
        body = rest[end + 4..].trim_start_matches('-').to_string();
    } else {
        let mut lines = trimmed.lines();
        if let Some(first) = lines.next() {
            if let Some(h) = first.strip_prefix("# ") {
                name = h.trim().to_string();
                body = lines.collect::<Vec<_>>().join("\n");
            } else {
                body = trimmed.to_string();
            }
        }
    }
    let name = clean_line(&name.replace(['-', '_'], " "), 60);
    let name = {
        let mut c = name.chars();
        match c.next() {
            Some(f) => f.to_uppercase().collect::<String>() + c.as_str(),
            None => String::new(),
        }
    };
    let instructions = clean_block(&body, MAX_SKILL_CHARS);
    if name.is_empty() {
        return Err("A skill needs a name (a `name:` line or a # heading).".into());
    }
    if instructions.is_empty() {
        return Err("That skill has no instructions.".into());
    }
    Ok(Skill { id: String::new(), name, description: clean_line(&description, 200), instructions, enabled: false, source: "imported".into() })
}

/// Writes a skill as SKILL.md-style Markdown. The name in the front matter is the kebab-case
/// form that other tools expect; the heading keeps the display name.
pub fn skill_to_md(s: &Skill) -> String {
    let slug: String = s
        .name
        .to_lowercase()
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect::<String>()
        .split('-')
        .filter(|p| !p.is_empty())
        .collect::<Vec<_>>()
        .join("-");
    let desc = s.description.replace('\n', " ");
    format!("---\nname: {}\ndescription: {}\n---\n\n# {}\n\n{}\n", slug, desc, s.name, s.instructions.trim())
}

// ---------------------------------------------------------------------------------------------
// The file
// ---------------------------------------------------------------------------------------------

static LOCK: Mutex<()> = Mutex::new(());

pub fn store_path() -> PathBuf {
    crate::config::config_dir().join("magic.json")
}

/// Loads the store (a missing or unreadable file is an empty store).
pub fn load() -> MagicStore {
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    load_from(&store_path())
}

pub fn load_from(path: &std::path::Path) -> MagicStore {
    std::fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str::<MagicStore>(&s).ok())
        .unwrap_or_default()
        .sanitized()
}

/// Saves the store (sanitised first) and returns what was saved.
pub fn save(store: MagicStore) -> Result<MagicStore, String> {
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    save_to(&store_path(), store)
}

pub fn save_to(path: &std::path::Path, store: MagicStore) -> Result<MagicStore, String> {
    let store = store.sanitized();
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| format!("Couldn't save Lens Magic's routines and skills: {}", e))?;
    }
    let json = serde_json::to_string_pretty(&store).map_err(|e| e.to_string())?;
    let tmp = path.with_extension("json.tmp");
    std::fs::write(&tmp, json).map_err(|e| format!("Couldn't save Lens Magic's routines and skills: {}", e))?;
    std::fs::rename(&tmp, path).map_err(|e| format!("Couldn't save Lens Magic's routines and skills: {}", e))?;
    Ok(store)
}

/// "Reset": deletes the file.
pub fn forget_all() -> Result<(), String> {
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    forget_at(&store_path())
}

pub fn forget_at(path: &std::path::Path) -> Result<(), String> {
    match std::fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(format!("Couldn't reset Lens Magic: {}", e)),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_enabled_skills_join_the_prompt() {
        let s = MagicStore {
            skills: vec![
                Skill { name: "Release notes".into(), instructions: "Group by feature.".into(), enabled: true, ..Default::default() },
                Skill { name: "Pirate".into(), instructions: "Talk like a pirate.".into(), enabled: false, ..Default::default() },
            ],
            ..Default::default()
        }
        .sanitized();
        let b = s.prompt_block();
        assert!(b.contains("## Release notes") && b.contains("Group by feature."));
        assert!(!b.contains("pirate"));
        assert_eq!(MagicStore::default().prompt_block(), "");
    }

    #[test]
    fn sanitize_caps_and_fixes_ids() {
        let s = MagicStore {
            routines: vec![
                Routine { name: "Start work".into(), steps: vec!["dark mode".into(); 40], ..Default::default() },
                Routine { name: "Wind down".into(), id: "r-1".into(), steps: vec!["  light   mode ".into(), "".into()] },
                Routine::default(),
            ],
            skills: vec![Skill { name: "Empty".into(), ..Default::default() }],
            ..Default::default()
        }
        .sanitized();
        assert_eq!(s.routines.len(), 2);
        assert_eq!(s.routines[0].steps.len(), MAX_ROUTINE_STEPS);
        assert_eq!(s.routines[1].steps, vec!["light mode"]);
        assert_ne!(s.routines[0].id, s.routines[1].id);
        assert!(s.routines.iter().all(|r| !r.id.is_empty()));
        assert!(s.skills.is_empty(), "a skill with no instructions is dropped");
    }

    #[test]
    fn prompt_block_is_capped() {
        let s = MagicStore {
            skills: (0..30).map(|i| Skill { name: format!("S{}", i), instructions: "y".repeat(5000), enabled: true, ..Default::default() }).collect(),
            ..Default::default()
        }
        .sanitized();
        assert!(s.prompt_block().chars().count() <= MAX_PROMPT_BLOCK + 40);
    }

    #[test]
    fn skills_round_trip_as_skill_md() {
        let md = "---\nname: release-notes\ndescription: Use when writing release notes\n---\n\n# Release notes\n\nGroup changes by feature.\nKeep it short.\n";
        let s = parse_skill_md(md).unwrap();
        assert_eq!(s.name, "Release notes");
        assert_eq!(s.description, "Use when writing release notes");
        assert!(s.instructions.contains("Group changes by feature."));
        assert_eq!(s.source, "imported");
        assert!(!s.enabled, "an imported skill starts off");
        let out = skill_to_md(&s);
        assert!(out.starts_with("---\nname: release-notes\n"));
        let back = parse_skill_md(&out).unwrap();
        assert_eq!(back.name, s.name);
        assert!(back.instructions.contains("Keep it short."));
    }

    #[test]
    fn skills_without_front_matter_use_the_heading() {
        let s = parse_skill_md("# Write like me\nShort sentences. No jargon.").unwrap();
        assert_eq!(s.name, "Write like me");
        assert_eq!(s.instructions, "Short sentences. No jargon.");
        assert!(parse_skill_md("just text").is_err());
        assert!(parse_skill_md("---\nname: x\n").is_err());
        assert!(parse_skill_md("---\nname: x\n---\n").is_err());
    }

    #[test]
    fn save_load_and_reset() {
        let dir = std::env::temp_dir().join(format!("lens-magic-test-{}", std::process::id()));
        let path = dir.join("magic.json");
        let s = MagicStore { routines: vec![Routine { name: "Focus".into(), steps: vec!["do not disturb".into()], ..Default::default() }], ..Default::default() };
        let saved = save_to(&path, s).unwrap();
        assert_eq!(load_from(&path), saved);
        forget_at(&path).unwrap();
        assert!(!path.exists());
        assert_eq!(load_from(&path), MagicStore::default());
        forget_at(&path).unwrap();
        let _ = std::fs::remove_dir_all(dir);
    }

    /// Lens Magic's own data never leaves the PC: this module has no network code at all.
    #[test]
    fn magic_store_has_no_network_code() {
        let src = include_str!("magic.rs");
        let code = src.split("#[cfg(test)]").next().unwrap();
        for banned in ["reqwest", "http://", "https://", "Transport", "TcpStream", "ureq"] {
            assert!(!code.contains(banned), "magic.rs must not contain {}", banned);
        }
    }
}
