//! Other cloud AI with the person's own key: OpenAI, Google Gemini, OpenRouter, Groq and Mistral.
//!
//! Each preset is an OpenAI-compatible chat API, so requests go through [`LocalProvider`]'s
//! streaming and tool-call code with the preset's fixed HTTPS address. The address can't be
//! changed (a custom server is the `local` provider's endpoint setting), the key is the preset's
//! own DPAPI-encrypted secret, and the provider always counts as cloud for the privacy mode.

use super::local::LocalProvider;
use super::{ChatRequest, Output, Provider};
use crate::ai::secrets::Secret;
use super::Transport;
use std::sync::atomic::AtomicBool;
use std::sync::Arc;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Preset {
    /// Also the secret's name (`ai-<id>.bin`).
    pub id: &'static str,
    pub label: &'static str,
    /// Base URL ending in the API version; `/chat/completions` is appended.
    pub base_url: &'static str,
    pub host: &'static str,
    pub default_model: &'static str,
    /// Where the person makes a key (opened in their browser when they click).
    pub key_url: &'static str,
}

pub const PRESETS: [Preset; 5] = [
    Preset {
        id: "openai",
        label: "OpenAI",
        base_url: "https://api.openai.com/v1",
        host: "api.openai.com",
        default_model: "gpt-4o-mini",
        key_url: "https://platform.openai.com/api-keys",
    },
    Preset {
        id: "gemini",
        label: "Google Gemini",
        base_url: "https://generativelanguage.googleapis.com/v1beta/openai",
        host: "generativelanguage.googleapis.com",
        default_model: "gemini-2.5-flash",
        key_url: "https://aistudio.google.com/apikey",
    },
    Preset {
        id: "openrouter",
        label: "OpenRouter",
        base_url: "https://openrouter.ai/api/v1",
        host: "openrouter.ai",
        default_model: "openrouter/auto",
        key_url: "https://openrouter.ai/keys",
    },
    Preset {
        id: "groq",
        label: "Groq",
        base_url: "https://api.groq.com/openai/v1",
        host: "api.groq.com",
        default_model: "llama-3.3-70b-versatile",
        key_url: "https://console.groq.com/keys",
    },
    Preset {
        id: "mistral",
        label: "Mistral",
        base_url: "https://api.mistral.ai/v1",
        host: "api.mistral.ai",
        default_model: "mistral-small-latest",
        key_url: "https://console.mistral.ai/api-keys",
    },
];

pub const DEFAULT_PRESET: &str = "openai";

pub fn preset(id: &str) -> Option<&'static Preset> {
    PRESETS.iter().find(|p| p.id == id)
}

/// A model name the person typed: printable, no spaces, at most 120 characters. "" means the
/// preset's default.
pub fn clean_model(m: &str) -> String {
    m.trim().chars().filter(|c| !c.is_control() && !c.is_whitespace()).take(120).collect()
}

pub struct CloudProvider {
    pub preset: &'static Preset,
    inner: LocalProvider,
}

impl CloudProvider {
    pub fn new(preset: &'static Preset, model: &str, key: Option<Secret>, transport: Arc<dyn Transport>) -> Result<Self, String> {
        let Some(key) = key else {
            return Err(format!("Add your {} API key in Lens settings › Lens Magic to use it.", preset.label));
        };
        let model = clean_model(model);
        let model = if model.is_empty() { preset.default_model.to_string() } else { model };
        let allowed = [preset.host.to_string()];
        let inner = LocalProvider::new(preset.label, preset.base_url, &model, &allowed, Some(key), transport)?;
        Ok(CloudProvider { preset, inner })
    }
}

impl Provider for CloudProvider {
    fn id(&self) -> &'static str {
        "cloud"
    }
    fn label(&self) -> String {
        self.preset.label.to_string()
    }
    fn model(&self) -> String {
        self.inner.model.clone()
    }
    fn is_local(&self) -> bool {
        false
    }
    fn complete(&self, req: &ChatRequest, on_text: &mut dyn FnMut(&str), cancel: &AtomicBool) -> Result<Output, String> {
        self.inner.complete(req, on_text, cancel)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai::privacy::parse_http_url;

    #[test]
    fn presets_are_https_on_their_own_host() {
        for p in PRESETS {
            let (scheme, host, port) = parse_http_url(p.base_url).unwrap();
            assert_eq!(scheme, "https", "{}", p.id);
            assert_eq!(host, p.host, "{}", p.id);
            assert_eq!(port, 443);
            assert!(!p.default_model.is_empty());
            assert!(p.key_url.starts_with("https://"));
        }
        assert!(preset(DEFAULT_PRESET).is_some());
        assert!(preset("evil").is_none());
    }

    #[test]
    fn needs_a_key_and_always_counts_as_cloud() {
        let t: Arc<dyn Transport> = Arc::new(crate::ai::providers::mock::MockTransport::default());
        let p = preset("groq").unwrap();
        assert!(CloudProvider::new(p, "", None, t.clone()).is_err());
        let c = CloudProvider::new(p, "", Some(Secret::new("gsk_testkey123".into())), t.clone()).unwrap();
        assert!(!c.is_local());
        assert_eq!(c.id(), "cloud");
        assert_eq!(c.model(), p.default_model);
        let c = CloudProvider::new(p, " my model ", Some(Secret::new("gsk_testkey123".into())), t).unwrap();
        assert_eq!(c.model(), "mymodel");
    }
}
