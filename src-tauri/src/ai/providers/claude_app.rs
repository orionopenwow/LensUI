//! Claude through the person's own Claude app, on their own Claude plan.
//!
//! Anthropic lets a Claude plan (Free, Pro, Max…) be used only inside Anthropic's own apps, and
//! asks other apps never to handle Claude sign-ins or route requests through a plan
//! (code.claude.com/docs/en/legal-and-compliance). So this provider never talks to Anthropic. It
//! opens the person's Claude app with the question already typed, using the app's documented
//! link (`claude://claude.ai/new?q=…` for Claude Desktop, `claude-cli://open?q=…` for Claude
//! Code). Nothing is sent until the person presses Enter in Claude. Claude then uses Lens through
//! the Lens connector (MCP) it was connected to, so every change still goes through Lens's
//! approval card and safety gate.

use super::{ChatRequest, Output, Provider};
use std::sync::atomic::AtomicBool;
use std::sync::Arc;

/// Which Claude app a Magic ask opens.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ClaudeApp {
    Desktop,
    Code,
}

impl ClaudeApp {
    pub fn from_via(via: &str) -> Option<Self> {
        match via {
            "app" => Some(ClaudeApp::Desktop),
            "code" => Some(ClaudeApp::Code),
            _ => None,
        }
    }
    pub fn name(self) -> &'static str {
        match self {
            ClaudeApp::Desktop => "Claude",
            ClaudeApp::Code => "Claude Code",
        }
    }
}

/// The longest question Lens puts in a link. Windows handles much longer command lines, but
/// Claude's composer is the place to paste a whole document, not a link.
pub const MAX_PROMPT_CHARS: usize = 6000;

/// What a feature that needs the answer inside Lens (a translation, a digest, a quick answer)
/// gets when Lens Magic answers in the Claude app.
pub const INLINE_REFUSAL: &str = "Lens Magic answers in the Claude app, and this needs an answer inside Lens. Pick a local model or add a Claude API key in Settings › Lens Magic.";

/// The line Lens adds so Claude knows it can use Lens's tools for this ask.
pub const LENS_HINT: &str = "(Asked from Lens Magic on my PC. If you need to see or change my desktop, use the Lens tools.)";

/// Percent-encodes everything except RFC 3986 unreserved characters, so the link carries no
/// `&`, quotes, spaces or line breaks a shell or the URL parser could misread.
pub fn encode_component(s: &str) -> String {
    let mut out = String::with_capacity(s.len() * 3);
    for b in s.bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') {
            out.push(b as char);
        } else {
            out.push_str(&format!("%{:02X}", b));
        }
    }
    out
}

/// The question as it lands in Claude's composer: the ask, then Lens's hint. Long asks are cut
/// at a character boundary and say so.
pub fn compose(prompt: &str) -> String {
    let p = prompt.trim();
    let body: String = if p.chars().count() > MAX_PROMPT_CHARS {
        let cut: String = p.chars().take(MAX_PROMPT_CHARS).collect();
        format!("{}\n\n[Lens trimmed the rest to fit.]", cut.trim_end())
    } else {
        p.to_string()
    };
    format!("{}\n\n{}", body, LENS_HINT)
}

/// The documented deep link that opens `app` with `prompt` typed but not sent.
pub fn ask_link(app: ClaudeApp, prompt: &str) -> String {
    let q = encode_component(&compose(prompt));
    match app {
        ClaudeApp::Desktop => format!("claude://claude.ai/new?q={}", q),
        ClaudeApp::Code => format!("claude-cli://open?q={}", q),
    }
}

/// Only these two link shapes are ever opened.
#[cfg_attr(not(windows), allow(dead_code))]
pub fn link_is_allowed(link: &str) -> bool {
    (link.starts_with("claude://claude.ai/new?q=") || link.starts_with("claude-cli://open?q="))
        && link.bytes().all(|b| b.is_ascii_graphic() && !matches!(b, b'"' | b'&' | b'<' | b'>' | b'|' | b'^'))
}

/// Opens a link with Windows' handler for its scheme. Swappable for tests.
pub trait LinkOpener: Send + Sync {
    fn open(&self, link: &str) -> Result<(), String>;
}

/// The real opener: ShellExecuteW("open", link). No shell and no command line are involved,
/// so nothing in the question can run.
pub struct ShellOpener;

impl LinkOpener for ShellOpener {
    #[cfg(windows)]
    fn open(&self, link: &str) -> Result<(), String> {
        use windows::core::PCWSTR;
        use windows::Win32::Foundation::HWND;
        use windows::Win32::UI::Shell::ShellExecuteW;
        use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
        if !link_is_allowed(link) {
            return Err("That isn't a Claude link Lens opens.".into());
        }
        let verb: Vec<u16> = "open\0".encode_utf16().collect();
        let target: Vec<u16> = link.encode_utf16().chain(std::iter::once(0)).collect();
        let res = unsafe { ShellExecuteW(HWND::default(), PCWSTR(verb.as_ptr()), PCWSTR(target.as_ptr()), PCWSTR::null(), PCWSTR::null(), SW_SHOWNORMAL) };
        if (res.0 as isize) <= 32 {
            return Err("not-installed".into());
        }
        Ok(())
    }
    #[cfg(not(windows))]
    fn open(&self, _link: &str) -> Result<(), String> {
        Err("not-installed".into())
    }
}

pub struct ClaudeAppProvider {
    pub app: ClaudeApp,
    pub opener: Arc<dyn LinkOpener>,
}

impl ClaudeAppProvider {
    pub fn new(app: ClaudeApp) -> Self {
        ClaudeAppProvider { app, opener: Arc::new(ShellOpener) }
    }
}

/// What the person sees in Lens after the hand-off.
pub fn opened_text(app: ClaudeApp) -> String {
    match app {
        ClaudeApp::Desktop => "Opened in Claude with your question typed. Check it and press Enter there; Claude answers on your Claude plan and uses Lens for anything on your desktop.".into(),
        ClaudeApp::Code => "Opened in Claude Code with your question typed. Press Enter there; it runs on your Claude plan and uses Lens for anything on your desktop.".into(),
    }
}

pub fn missing_text(app: ClaudeApp) -> String {
    match app {
        ClaudeApp::Desktop => "Claude for Windows isn't installed, or hasn't been opened yet. Get it from claude.ai/download, sign in once, then ask again. You can also pick another way in Lens settings › Lens Magic.".into(),
        ClaudeApp::Code => "Claude Code's links aren't set up yet. Open Claude Code in a terminal and send it one message (that turns its links on), then ask again.".into(),
    }
}

impl Provider for ClaudeAppProvider {
    fn id(&self) -> &'static str {
        "claude"
    }
    fn label(&self) -> String {
        format!("{} app (your Claude plan)", self.app.name())
    }
    fn model(&self) -> String {
        match self.app {
            ClaudeApp::Desktop => "claude-app".into(),
            ClaudeApp::Code => "claude-code".into(),
        }
    }
    /// Lens itself sends nothing: the question only appears in Claude's composer on this PC,
    /// and the person decides there whether to send it.
    fn is_local(&self) -> bool {
        true
    }

    fn complete(&self, req: &ChatRequest, on_text: &mut dyn FnMut(&str), _cancel: &AtomicBool) -> Result<Output, String> {
        let prompt = req.messages.iter().rev().find(|m| m.role == super::Role::User).map(|m| m.text()).unwrap_or_default();
        if prompt.trim().is_empty() {
            return Err("Type something to ask.".into());
        }
        match self.opener.open(&ask_link(self.app, &prompt)) {
            Ok(()) => {
                let text = opened_text(self.app);
                on_text(&text);
                Ok(Output { text, stop: "handoff".into(), ..Output::default() })
            }
            Err(e) if e == "not-installed" => Err(missing_text(self.app)),
            Err(e) => Err(e),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai::providers::ChatMessage;
    use std::sync::Mutex;

    #[derive(Default)]
    struct Spy {
        opened: Mutex<Vec<String>>,
        fail: bool,
    }
    impl LinkOpener for Spy {
        fn open(&self, link: &str) -> Result<(), String> {
            assert!(link_is_allowed(link), "unexpected link {link}");
            self.opened.lock().unwrap().push(link.to_string());
            if self.fail {
                Err("not-installed".into())
            } else {
                Ok(())
            }
        }
    }

    fn req(text: &str) -> ChatRequest {
        ChatRequest { system: "s".into(), messages: vec![ChatMessage::user_text(text)], tools: true, max_tokens: 256 }
    }

    #[test]
    fn opens_claude_desktop_with_the_question_typed() {
        let spy = Arc::new(Spy::default());
        let p = ClaudeAppProvider { app: ClaudeApp::Desktop, opener: spy.clone() };
        let mut seen = String::new();
        let out = p.complete(&req("Tidy my desktop & close Spotify?\n\"now\""), &mut |t| seen.push_str(t), &AtomicBool::new(false)).unwrap();
        let link = spy.opened.lock().unwrap()[0].clone();
        assert!(link.starts_with("claude://claude.ai/new?q=Tidy%20my%20desktop%20%26%20close"));
        assert!(!link.contains(' ') && !link.contains('"') && !link[10..].contains('&') && !link.contains('\n'));
        assert!(link.contains(&encode_component(LENS_HINT)));
        assert_eq!(out.text, seen);
        assert!(out.tool_calls.is_empty());
        assert!(p.is_local(), "Lens sends nothing; the person sends it in Claude");
    }

    #[test]
    fn claude_code_link_and_missing_app() {
        let spy = Arc::new(Spy { fail: true, ..Spy::default() });
        let p = ClaudeAppProvider { app: ClaudeApp::Code, opener: spy.clone() };
        let e = p.complete(&req("hi"), &mut |_| {}, &AtomicBool::new(false)).unwrap_err();
        assert!(spy.opened.lock().unwrap()[0].starts_with("claude-cli://open?q=hi"));
        assert!(e.contains("Claude Code"));
        assert!(p.complete(&req("  "), &mut |_| {}, &AtomicBool::new(false)).is_err());
    }

    #[test]
    fn long_asks_are_trimmed_on_a_char_boundary() {
        let long = "é".repeat(MAX_PROMPT_CHARS + 50);
        let c = compose(&long);
        assert!(c.contains("[Lens trimmed the rest to fit.]"));
        assert!(c.chars().count() < MAX_PROMPT_CHARS + 200);
        assert_eq!(ClaudeApp::from_via("key"), None);
        assert_eq!(ClaudeApp::from_via("app"), Some(ClaudeApp::Desktop));
    }

    #[test]
    fn only_claude_links_are_allowed() {
        assert!(link_is_allowed(&ask_link(ClaudeApp::Desktop, "x")));
        assert!(!link_is_allowed("https://claude.ai/new?q=x"));
        assert!(!link_is_allowed("claude://claude.ai/new?q=a b"));
        assert!(!link_is_allowed("claude://claude.ai/new?q=a&cmd=x"));
        assert!(!link_is_allowed("file:///C:/Windows/System32/calc.exe"));
    }
}
