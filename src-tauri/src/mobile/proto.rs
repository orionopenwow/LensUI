//! What a paired phone may ask for, validated. Every message is checked here before anything
//! touches the PC: unknown types, out-of-range numbers, unknown keys and over-long text are
//! refused. Pure and unit-tested.

use serde_json::Value;

/// What a phone is allowed to do (Settings › Lens Mobile › What phones can do).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Level {
    /// Trackpad, keyboard, media, apps, Lens actions and games.
    Full,
    /// Media, apps, Lens actions, slides and games. No free pointer or typing.
    Remote,
}

impl Level {
    pub fn parse(s: &str) -> Level {
        if s == "remote" {
            Level::Remote
        } else {
            Level::Full
        }
    }
    pub fn as_str(self) -> &'static str {
        match self {
            Level::Full => "full",
            Level::Remote => "remote",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Button {
    Left,
    Right,
    Middle,
}

/// Named keys the phone can press. Letters and digits come as `Char`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Key {
    Named(u16),
    Char(char),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct Mods {
    pub ctrl: bool,
    pub alt: bool,
    pub shift: bool,
    pub win: bool,
}

#[derive(Debug, Clone, PartialEq)]
pub enum Cmd {
    Hello { name: String },
    Ping,
    Move { dx: i32, dy: i32 },
    Button { b: Button, down: bool },
    Click { b: Button },
    Scroll { dx: i32, dy: i32 },
    Text(String),
    Key { key: Key, mods: Mods },
    Media { action: &'static str, value: Option<f64> },
    Volume(u32),
    Launch(String),
    Focus(String),
    Lens(&'static str),
    Voice { down: bool },
    List,
    Pad { x: f32, y: f32, a: bool, b: bool },
    Arcade { open: Option<&'static str> },
    Forget,
}

impl Cmd {
    /// Whether this needs the Full level (free pointer and typing). Slide keys and media keys
    /// are allowed at Remote level.
    pub fn needs_full(&self) -> bool {
        match self {
            Cmd::Move { .. } | Cmd::Button { .. } | Cmd::Click { .. } | Cmd::Scroll { .. } | Cmd::Text(_) => true,
            Cmd::Key { key, mods } => !(is_slide_key(*key) && *mods == Mods::default()),
            _ => false,
        }
    }
}

// Windows virtual-key codes.
pub const VK_BACK: u16 = 0x08;
pub const VK_TAB: u16 = 0x09;
pub const VK_RETURN: u16 = 0x0D;
pub const VK_ESCAPE: u16 = 0x1B;
pub const VK_SPACE: u16 = 0x20;
pub const VK_PRIOR: u16 = 0x21;
pub const VK_NEXT: u16 = 0x22;
pub const VK_END: u16 = 0x23;
pub const VK_HOME: u16 = 0x24;
pub const VK_LEFT: u16 = 0x25;
pub const VK_UP: u16 = 0x26;
pub const VK_RIGHT: u16 = 0x27;
pub const VK_DOWN: u16 = 0x28;
pub const VK_DELETE: u16 = 0x2E;
pub const VK_F1: u16 = 0x70;

/// Slide controls: arrows, Page Up/Down, Space, F5, Esc and B (black screen).
pub fn is_slide_key(k: Key) -> bool {
    match k {
        Key::Named(vk) => matches!(vk, VK_LEFT | VK_RIGHT | VK_UP | VK_DOWN | VK_PRIOR | VK_NEXT | VK_SPACE | VK_ESCAPE) || vk == VK_F1 + 4,
        Key::Char(c) => c == 'b',
    }
}

pub fn parse_key(name: &str) -> Option<Key> {
    let vk = match name {
        "backspace" => VK_BACK,
        "tab" => VK_TAB,
        "enter" => VK_RETURN,
        "esc" => VK_ESCAPE,
        "space" => VK_SPACE,
        "pageup" => VK_PRIOR,
        "pagedown" => VK_NEXT,
        "end" => VK_END,
        "home" => VK_HOME,
        "left" => VK_LEFT,
        "up" => VK_UP,
        "right" => VK_RIGHT,
        "down" => VK_DOWN,
        "delete" => VK_DELETE,
        f if f.len() >= 2 && f.len() <= 3 && f.starts_with('f') => {
            let n: u16 = f[1..].parse().ok()?;
            if !(1..=12).contains(&n) {
                return None;
            }
            VK_F1 + n - 1
        }
        c => {
            let mut it = c.chars();
            let ch = it.next()?;
            if it.next().is_some() || !(ch.is_ascii_lowercase() || ch.is_ascii_digit()) {
                return None;
            }
            return Some(Key::Char(ch));
        }
    };
    Some(Key::Named(vk))
}

fn parse_mods(v: &Value) -> Option<Mods> {
    let mut m = Mods::default();
    for x in v.as_array().map(|a| a.as_slice()).unwrap_or(&[]) {
        match x.as_str()? {
            "ctrl" => m.ctrl = true,
            "alt" => m.alt = true,
            "shift" => m.shift = true,
            "win" => m.win = true,
            _ => return None,
        }
    }
    Some(m)
}

fn button(v: &Value) -> Option<Button> {
    Some(match v.as_str()? {
        "left" => Button::Left,
        "right" => Button::Right,
        "middle" => Button::Middle,
        _ => return None,
    })
}

fn int(v: &Value, lim: i64) -> Option<i32> {
    let n = v.as_f64().filter(|n| n.is_finite())?;
    Some(n.round().clamp(-(lim as f64), lim as f64) as i32)
}

/// Lens actions a phone (or a gesture) may run. All low risk and undoable by doing it again.
pub const LENS_ACTIONS: [&str; 8] = ["overview", "launcher", "desktop_next", "desktop_prev", "show_desktop", "snip", "lock", "command"];

pub const GAMES: [&str; 3] = ["stars", "duel", "says"];

pub fn parse(msg: &[u8]) -> Option<Cmd> {
    if msg.len() > 4096 {
        return None;
    }
    let v: Value = serde_json::from_slice(msg).ok()?;
    let t = v.get("t")?.as_str()?;
    Some(match t {
        "hello" => Cmd::Hello { name: v.get("name").and_then(|n| n.as_str()).unwrap_or("Phone").chars().filter(|c| !c.is_control()).take(40).collect() },
        "ping" => Cmd::Ping,
        "move" => Cmd::Move { dx: int(v.get("dx")?, 4000)?, dy: int(v.get("dy")?, 4000)? },
        "button" => Cmd::Button { b: button(v.get("b")?)?, down: v.get("down")?.as_bool()? },
        "click" => Cmd::Click { b: button(v.get("b")?)? },
        "scroll" => Cmd::Scroll { dx: int(v.get("dx")?, 2000)?, dy: int(v.get("dy")?, 2000)? },
        "text" => {
            let s: String = v.get("s")?.as_str()?.chars().filter(|c| !c.is_control()).collect();
            if s.is_empty() || s.chars().count() > 256 {
                return None;
            }
            Cmd::Text(s)
        }
        "key" => Cmd::Key { key: parse_key(v.get("k")?.as_str()?)?, mods: parse_mods(v.get("mods").unwrap_or(&Value::Null))? },
        "media" => {
            let a = v.get("a")?.as_str()?;
            let action: &'static str = match a {
                "play_pause" => "play_pause",
                "next" => "next",
                "prev" => "prev",
                "mute" => "mute",
                "vol_up" => "vol_up",
                "vol_down" => "vol_down",
                "seek" => "seek",
                _ => return None,
            };
            let value = v.get("v").and_then(|x| x.as_f64()).filter(|x| x.is_finite() && *x >= 0.0 && *x <= 86_400_000.0);
            if action == "seek" && value.is_none() {
                return None;
            }
            Cmd::Media { action, value }
        }
        "volume" => Cmd::Volume(v.get("v")?.as_f64().filter(|x| (0.0..=100.0).contains(x))? as u32),
        "launch" => Cmd::Launch(short_id(v.get("id")?)?),
        "focus" => Cmd::Focus(short_id(v.get("id")?)?),
        "lens" => {
            let a = v.get("a")?.as_str()?;
            Cmd::Lens(*LENS_ACTIONS.iter().find(|x| **x == a)?)
        }
        "voice" => Cmd::Voice { down: v.get("down")?.as_bool()? },
        "list" => Cmd::List,
        "pad" => {
            let f = |k: &str| v.get(k).and_then(|x| x.as_f64()).filter(|x| x.is_finite()).map(|x| x.clamp(-1.0, 1.0) as f32);
            Cmd::Pad { x: f("x")?, y: f("y")?, a: v.get("a").and_then(|x| x.as_bool()).unwrap_or(false), b: v.get("b").and_then(|x| x.as_bool()).unwrap_or(false) }
        }
        "arcade" => match v.get("a")?.as_str()? {
            "open" => {
                let g = v.get("game")?.as_str()?;
                Cmd::Arcade { open: Some(*GAMES.iter().find(|x| **x == g)?) }
            }
            "leave" => Cmd::Arcade { open: None },
            _ => return None,
        },
        "forget" => Cmd::Forget,
        _ => return None,
    })
}

fn short_id(v: &Value) -> Option<String> {
    let s = v.as_str()?;
    if s.is_empty() || s.len() > 32 || !s.chars().all(|c| c.is_ascii_alphanumeric()) {
        return None;
    }
    Some(s.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn p(s: &str) -> Option<Cmd> {
        parse(s.as_bytes())
    }

    #[test]
    fn pointer_and_keys() {
        assert_eq!(p(r#"{"t":"move","dx":12.4,"dy":-3}"#), Some(Cmd::Move { dx: 12, dy: -3 }));
        assert_eq!(p(r#"{"t":"move","dx":1e9,"dy":0}"#), Some(Cmd::Move { dx: 4000, dy: 0 }));
        assert_eq!(p(r#"{"t":"click","b":"right"}"#), Some(Cmd::Click { b: Button::Right }));
        assert_eq!(p(r#"{"t":"button","b":"left","down":true}"#), Some(Cmd::Button { b: Button::Left, down: true }));
        assert_eq!(p(r#"{"t":"key","k":"c","mods":["ctrl"]}"#), Some(Cmd::Key { key: Key::Char('c'), mods: Mods { ctrl: true, ..Default::default() } }));
        assert_eq!(p(r#"{"t":"key","k":"f5"}"#), Some(Cmd::Key { key: Key::Named(0x74), mods: Mods::default() }));
        assert_eq!(p(r#"{"t":"key","k":"enter","mods":[]}"#), Some(Cmd::Key { key: Key::Named(VK_RETURN), mods: Mods::default() }));
        assert_eq!(p(r#"{"t":"text","s":"Hi \u0007there"}"#), Some(Cmd::Text("Hi there".into())));
    }

    #[test]
    fn refuses_anything_else() {
        assert_eq!(p(r#"{"t":"key","k":"f13"}"#), None);
        assert_eq!(p(r#"{"t":"key","k":"C"}"#), None);
        assert_eq!(p(r#"{"t":"key","k":"a","mods":["hyper"]}"#), None);
        assert_eq!(p(r#"{"t":"text","s":""}"#), None);
        assert_eq!(p(&format!(r#"{{"t":"text","s":"{}"}}"#, "x".repeat(300))), None);
        assert_eq!(p(r#"{"t":"lens","a":"format_c"}"#), None);
        assert_eq!(p(r#"{"t":"launch","id":"../../cmd.exe"}"#), None);
        assert_eq!(p(r#"{"t":"run","cmd":"calc"}"#), None);
        assert_eq!(p(r#"{"t":"media","a":"seek"}"#), None);
        assert_eq!(p(r#"{"t":"volume","v":140}"#), None);
        assert_eq!(p(r#"{"t":"arcade","a":"open","game":"doom"}"#), None);
        assert_eq!(p("not json"), None);
    }

    #[test]
    fn remote_level_keeps_slides_and_media_only() {
        assert!(p(r#"{"t":"move","dx":1,"dy":1}"#).unwrap().needs_full());
        assert!(p(r#"{"t":"text","s":"hi"}"#).unwrap().needs_full());
        assert!(p(r#"{"t":"key","k":"c","mods":["ctrl"]}"#).unwrap().needs_full());
        assert!(!p(r#"{"t":"key","k":"right"}"#).unwrap().needs_full());
        assert!(!p(r#"{"t":"key","k":"f5"}"#).unwrap().needs_full());
        assert!(!p(r#"{"t":"key","k":"b"}"#).unwrap().needs_full());
        assert!(!p(r#"{"t":"media","a":"play_pause"}"#).unwrap().needs_full());
        assert!(!p(r#"{"t":"pad","x":0.5,"y":-2,"a":true}"#).unwrap().needs_full());
        assert_eq!(p(r#"{"t":"pad","x":0.5,"y":-2,"a":true}"#), Some(Cmd::Pad { x: 0.5, y: -1.0, a: true, b: false }));
    }
}
