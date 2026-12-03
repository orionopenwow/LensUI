//! Lens Magic commands. The contract (names, shapes, events) is in docs/AI.md and
//! src/ai/contract.ts.
//!
//! Network and provider work never runs on the async runtime: the blocking HTTP client lives
//! on plain threads spawned here.

use crate::ai::providers::claude::ClaudeProvider;
use crate::ai::providers::local::{self, Detected, LocalProvider};
use crate::ai::providers::script::ScriptProvider;
use crate::ai::providers::{HttpTransport, Provider, Transport};
use crate::ai::secrets::SecretStore;
use crate::ai::tools::lens::LensToolHost;
use crate::ai::{
    self, AiConfig, AiRequest, AiSink, AiStatus, DeltaEvent, DoneEvent, Intent, RunDeps, ToolProposalEvent, ToolResultEvent,
};
use crate::AppState;
use std::sync::Arc;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

const APPROVAL_TIMEOUT: Duration = Duration::from_secs(120);

struct TauriSink {
    app: AppHandle,
}

impl AiSink for TauriSink {
    fn delta(&self, ev: &DeltaEvent) {
        let _ = self.app.emit(ai::EVENT_DELTA, ev);
    }
    fn done(&self, ev: &DoneEvent) {
        let _ = self.app.emit(ai::EVENT_DONE, ev);
    }
    fn tool_proposal(&self, ev: &ToolProposalEvent) {
        // One approval card: a step that waits for the person also joins the shared queue, so
        // the pill, the approval window and the surface that asked all show the same request.
        if ev.risk == crate::ai::tools::Risk::Confirm {
            let preview = proposal_preview(&self.app, ev);
            if crate::win_mcp::enqueue_local_with("ai", &ev.call_id, &ev.tool, &ev.args, &ev.summary, "Lens", preview, ev.approval_token.clone()).is_ok() {
                let _ = self.app.emit("lens://mcp-changed", ());
            }
        }
        let _ = self.app.emit(ai::EVENT_TOOL_PROPOSAL, ev);
    }
    fn tool_result(&self, ev: &ToolResultEvent) {
        if crate::win_mcp::finish_local("ai", &ev.call_id, ev.ok, &ev.message).is_some() {
            let _ = self.app.emit("lens://mcp-changed", ());
        }
        let _ = self.app.emit(ai::EVENT_TOOL_RESULT, ev);
    }
    fn safety(&self, ev: &ai::SafetyFlagEvent) {
        let _ = self.app.emit(ai::EVENT_SAFETY_FLAG, ev);
    }
}

/// The shared approval card's data for a step the assistant proposed.
fn proposal_preview(app: &AppHandle, ev: &ToolProposalEvent) -> serde_json::Value {
    use serde_json::json;
    let mut pv = if ev.tool == "send_to_cloud" {
        json!({
            "question": ev.summary,
            "reason": "Your privacy setting asks before anything leaves this PC.",
            "verb": "Send",
            "denyLabel": "Don't send",
            "kind": "none",
            "details": [
                { "label": "To", "value": ev.args.get("label").and_then(|v| v.as_str()).unwrap_or("a cloud model") },
                { "label": "Model", "value": ev.args.get("model").and_then(|v| v.as_str()).unwrap_or("") },
            ],
            "reversible": true,
            "noUndoLine": true,
            "risk": "low",
            "holdToConfirm": false,
            "capabilities": [],
        })
    } else {
        crate::control::lens::preview(app, "internal", &ev.tool, &ev.args).unwrap_or_else(|_| {
            json!({
                "question": format!("{}?", ev.summary.trim_end_matches(['.', '?'])),
                "verb": "Allow",
                "kind": "none",
                "details": [],
                "reversible": true,
                "risk": "low",
                "holdToConfirm": false,
                "capabilities": [],
            })
        })
    };
    if !ev.safety.is_empty() {
        pv["safetyReasons"] = json!(ev.safety);
    }
    pv["source"] = json!({ "client": "internal", "kind": "internal", "label": "Lens" });
    pv
}

fn ai_config(app: &AppHandle) -> AiConfig {
    app.state::<AppState>().config.lock().unwrap_or_else(|e| e.into_inner()).ai.clone().sanitized()
}

fn transport() -> Arc<dyn Transport> {
    Arc::new(HttpTransport)
}

/// Runs `f` on a fresh OS thread (outside the async runtime) and waits for it.
async fn off_runtime<T: Send + 'static>(f: impl FnOnce() -> T + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(move || std::thread::spawn(f).join())
        .await
        .map_err(|_| "Lens Magic hit an internal error.".to_string())?
        .map_err(|_| "Lens Magic hit an internal error.".to_string())
}

/// Loopback probe (or the user's own endpoint). Call only off the async runtime.
fn detect_for(cfg: &AiConfig, t: &dyn Transport) -> Vec<Detected> {
    if cfg.local_endpoint.is_empty() {
        return local::detect(t);
    }
    if let crate::ai::privacy::EndpointCheck::Refused(_) =
        crate::ai::privacy::check_local_endpoint(&cfg.local_endpoint, &cfg.local_allowed_hosts)
    {
        return Vec::new();
    }
    let key = SecretStore::system().get("local").ok().flatten();
    local::probe_endpoint(t, &cfg.local_endpoint, key.as_ref()).into_iter().collect()
}

/// Builds the provider for a request. Call only off the async runtime (it may probe).
fn build_provider(cfg: &AiConfig, id: &str) -> Result<Box<dyn Provider>, String> {
    let store = SecretStore::system();
    match id {
        "script" => Ok(Box::new(ScriptProvider)),
        "claude" => match crate::ai::providers::claude_app::ClaudeApp::from_via(&cfg.claude_via) {
            Some(app) => Ok(Box::new(crate::ai::providers::claude_app::ClaudeAppProvider::new(app))),
            None => Ok(Box::new(ClaudeProvider::new(&cfg.claude_model, store.get("claude")?, transport()))),
        },
        "local" => {
            let t = transport();
            let found = detect_for(cfg, t.as_ref());
            let (d, model) = ai::pick_local(cfg, &found).ok_or_else(|| {
                if found.is_empty() {
                    "No local model is running. Start Ollama, LM Studio or a llama.cpp server, or set an endpoint in Lens settings › Lens Magic."
                        .to_string()
                } else {
                    format!("{} is running but has no chat models. Download one first.", found[0].label)
                }
            })?;
            let key = store.get("local").ok().flatten();
            Ok(Box::new(LocalProvider::new(&d.label, &d.endpoint, &model, &cfg.local_allowed_hosts, key, t)?))
        }
        "cloud" => {
            let preset = crate::ai::providers::cloud::preset(&cfg.cloud_preset).unwrap_or(&crate::ai::providers::cloud::PRESETS[0]);
            Ok(Box::new(crate::ai::providers::cloud::CloudProvider::new(preset, &cfg.cloud_model, store.get(preset.id)?, transport())?))
        }
        _ => Err("Unknown AI provider.".into()),
    }
}

/// The system prompt's extra part: the person's own instructions, then the Lens Magic skills
/// they turned on.
fn system_extra(cfg: &AiConfig) -> String {
    let skills = crate::ai::magic::load().prompt_block();
    match (cfg.system_prompt.trim().is_empty(), skills.is_empty()) {
        (true, true) => String::new(),
        (false, true) => cfg.system_prompt.clone(),
        (true, false) => skills,
        (false, false) => format!("{}\n\n{}", cfg.system_prompt.trim(), skills),
    }
}

#[tauri::command]
pub(crate) async fn ai_status(app: AppHandle) -> Result<AiStatus, String> {
    let cfg = ai_config(&app);
    let detected = if cfg.enabled {
        let c = cfg.clone();
        Some(off_runtime(move || detect_for(&c, &HttpTransport)).await?)
    } else {
        None
    };
    let store = SecretStore::system();
    Ok(ai::build_status(&cfg, &|p| store.has(p), detected.as_deref()))
}

#[tauri::command]
pub(crate) fn ai_set_config(app: AppHandle, cfg: AiConfig) -> Result<(), String> {
    let state = app.state::<AppState>();
    let updated = {
        let mut guard = state.config.lock().unwrap_or_else(|e| e.into_inner());
        guard.ai = cfg.sanitized();
        guard.clone()
    };
    crate::config::save_config(&updated)?;
    let _ = app.emit("lens://config-updated", &updated);
    Ok(())
}

/// "Try it" in the Connect Claude pop-out: opens the person's Claude app with a first question
/// typed (nothing is sent until they press Enter there). Async: ShellExecute can wait on the
/// app's protocol handler.
#[tauri::command]
pub(crate) async fn claude_app_try(via: String) -> Result<(), String> {
    use crate::ai::providers::claude_app::{ask_link, missing_text, ClaudeApp, LinkOpener, ShellOpener};
    let app = ClaudeApp::from_via(&via).ok_or("Pick the Claude app or Claude Code first.")?;
    tauri::async_runtime::spawn_blocking(move || {
        ShellOpener.open(&ask_link(app, "Which windows do I have open right now? Use Lens to check, then suggest one way to tidy them.")).map_err(|e| if e == "not-installed" { missing_text(app) } else { e })
    })
    .await
    .map_err(|_| "Couldn't open Claude.".to_string())?
}

#[tauri::command]
pub(crate) async fn ai_set_secret(provider: String, secret: String) -> Result<(), String> {
    // DPAPI is quick, but keep file and crypto work off the main thread.
    tauri::async_runtime::spawn_blocking(move || SecretStore::system().set(&provider, &secret))
        .await
        .map_err(|_| "Couldn't save the key.".to_string())?
}

#[tauri::command]
pub(crate) async fn ai_clear_secret(provider: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || SecretStore::system().clear(&provider))
        .await
        .map_err(|_| "Couldn't remove the key.".to_string())?
}

#[tauri::command]
pub(crate) fn ai_ask(app: AppHandle, req: AiRequest) -> Result<String, String> {
    let cfg = ai_config(&app);
    if !cfg.enabled {
        return Err("Lens Magic is off. Turn it on in Lens settings › Lens Magic.".into());
    }
    let provider_id = req.provider.clone().filter(|p| !p.is_empty()).unwrap_or_else(|| cfg.provider.clone());
    if provider_id == "off" || !ai::PROVIDER_IDS.contains(&provider_id.as_str()) {
        return Err("Unknown AI provider.".into());
    }
    // Refuse early (no thread, no request id) when the answer is already known.
    // Through the Claude app nothing leaves Lens: the person reviews and sends it in Claude. Only
    // asks the person typed may open Claude; features that need an answer back here can't.
    let via_app = provider_id == "claude" && crate::ai::providers::claude_app::ClaudeApp::from_via(&cfg.claude_via).is_some();
    if via_app && !req.handoff {
        return Err(crate::ai::providers::claude_app::INLINE_REFUSAL.into());
    }
    if provider_id == "claude" && !via_app {
        if let crate::ai::privacy::Gate::Deny(why) = crate::ai::privacy::gate(cfg.privacy, false, "Claude") {
            return Err(why);
        }
        if !SecretStore::system().has("claude") {
            return Err("Add your Claude API key in Lens settings › Lens Magic to use Claude.".into());
        }
    }
    if provider_id == "cloud" {
        let preset = crate::ai::providers::cloud::preset(&cfg.cloud_preset).unwrap_or(&crate::ai::providers::cloud::PRESETS[0]);
        if let crate::ai::privacy::Gate::Deny(why) = crate::ai::privacy::gate(cfg.privacy, false, preset.label) {
            return Err(why);
        }
        if !SecretStore::system().has(preset.id) {
            return Err(format!("Add your {} API key in Lens settings › Lens Magic to use it.", preset.label));
        }
    }

    let (id, cancel) = ai::runtime().start();
    let request_id = id.clone();
    let allow_tools = req.allow_tools && cfg.allow_tools;
    std::thread::spawn(move || {
        let started = Instant::now();
        let sink = TauriSink { app: app.clone() };
        let req = AiRequest { allow_tools, ..req };
        let fields = req.context.fields();
        let (done, tools_run) = match build_provider(&cfg, &provider_id) {
            Ok(provider) => {
                let host = LensToolHost { app: app.clone() };
                let deps = RunDeps {
                    provider: provider.as_ref(),
                    host: &host,
                    sink: &sink,
                    approvals: &ai::runtime().approvals,
                    cancel: &cancel,
                    privacy: cfg.privacy,
                    max_tokens: cfg.max_tokens,
                    system_extra: system_extra(&cfg),
                    approval_timeout: APPROVAL_TIMEOUT,
                };
                ai::run_request(&request_id, &req, &deps)
            }
            Err(e) => {
                let ev = DoneEvent { id: request_id.clone(), provider: provider_id.clone(), model: String::new(), usage: None, error: Some(e) };
                sink.done(&ev);
                (ev, Vec::new())
            }
        };
        if cfg.usage_log {
            ai::append_usage(&ai::usage_line(&done, &fields, &tools_run, started.elapsed().as_millis() as u64));
        }
        ai::runtime().finish(&request_id);
    });
    Ok(id)
}

/// Runs a parsed intent (from `ai_intent`) through the tool registry with the usual risk gating —
/// no model, no network. Works while Lens Magic is off, like `ai_intent`, because it is
/// purely local; `allow_tools: false` in settings still disables it.
#[tauri::command]
pub(crate) fn ai_run_intent(app: AppHandle, intent: Intent) -> Result<String, String> {
    let cfg = ai_config(&app);
    if !cfg.allow_tools {
        return Err("AI actions are turned off in Lens settings › Lens Magic.".into());
    }
    let (id, cancel) = ai::runtime().start();
    let request_id = id.clone();
    std::thread::spawn(move || {
        let started = Instant::now();
        let sink = TauriSink { app: app.clone() };
        let host = LensToolHost { app: app.clone() };
        let deps = RunDeps {
            provider: &ScriptProvider,
            host: &host,
            sink: &sink,
            approvals: &ai::runtime().approvals,
            cancel: &cancel,
            privacy: cfg.privacy,
            max_tokens: cfg.max_tokens,
            system_extra: String::new(),
            approval_timeout: APPROVAL_TIMEOUT,
        };
        let (done, tools_run) = ai::run_intent(&request_id, &intent, &deps);
        if cfg.usage_log {
            ai::append_usage(&ai::usage_line(&done, &[], &tools_run, started.elapsed().as_millis() as u64));
        }
        ai::runtime().finish(&request_id);
    });
    Ok(id)
}

#[tauri::command]
pub(crate) fn ai_cancel(id: String) -> bool {
    ai::runtime().cancel(&id)
}

#[tauri::command]
pub(crate) fn ai_confirm_tool(call_id: String, approve: bool, token: Option<String>) -> Result<(), String> {
    // An approval carries the one-time token from the proposal; the runner refuses the step if
    // it isn't that step's own (agentsafe::step_token). Declining needs none.
    ai::runtime().approvals.resolve(&call_id, approve, token.as_deref())
}

#[tauri::command]
pub(crate) fn ai_intent(text: String) -> Option<Intent> {
    ai::intent_for(&text)
}

/// Extra (not in the fixed contract): the transparency log behind Lens settings › Lens Magic › Usage.
#[tauri::command]
pub(crate) fn ai_usage_log(limit: Option<u32>) -> Vec<serde_json::Value> {
    ai::recent_usage(limit.unwrap_or(50) as usize)
}

// ---------------------------------------------------------------------------------------------
// Lens Magic: other cloud AI presets, routines and skills (docs/LENS_MAGIC.md)
// ---------------------------------------------------------------------------------------------

#[derive(serde::Serialize)]
pub(crate) struct CloudPresetInfo {
    id: &'static str,
    label: &'static str,
    default_model: &'static str,
    key_url: &'static str,
    has_key: bool,
}

/// The other cloud AIs Lens Magic can use with the person's own key, and which keys are saved.
#[tauri::command]
pub(crate) fn ai_cloud_presets() -> Vec<CloudPresetInfo> {
    let store = SecretStore::system();
    crate::ai::providers::cloud::PRESETS
        .iter()
        .map(|p| CloudPresetInfo { id: p.id, label: p.label, default_model: p.default_model, key_url: p.key_url, has_key: store.has(p.id) })
        .collect()
}

#[tauri::command]
pub(crate) async fn magic_get() -> Result<crate::ai::magic::MagicStore, String> {
    tauri::async_runtime::spawn_blocking(crate::ai::magic::load).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub(crate) async fn magic_save(app: AppHandle, store: crate::ai::magic::MagicStore) -> Result<crate::ai::magic::MagicStore, String> {
    let saved = tauri::async_runtime::spawn_blocking(move || crate::ai::magic::save(store)).await.map_err(|e| e.to_string())??;
    let _ = app.emit("lens://magic-updated", &saved);
    Ok(saved)
}

/// Deletes magic.json (every routine and skill).
#[tauri::command]
pub(crate) async fn magic_reset(app: AppHandle) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(crate::ai::magic::forget_all).await.map_err(|e| e.to_string())??;
    let _ = app.emit("lens://magic-updated", &crate::ai::magic::MagicStore::default());
    Ok(())
}

/// Reads a SKILL.md-style skill from text the person pasted or picked. Doesn't save it.
#[tauri::command]
pub(crate) fn magic_skill_parse(text: String) -> Result<crate::ai::magic::Skill, String> {
    if text.len() > 64 * 1024 {
        return Err("That file is too big to be a skill.".into());
    }
    crate::ai::magic::parse_skill_md(&text)
}

#[tauri::command]
pub(crate) fn magic_skill_markdown(skill: crate::ai::magic::Skill) -> String {
    crate::ai::magic::skill_to_md(&skill)
}

/// What each routine step will do, checked by the offline intent engine. Runs nothing.
#[tauri::command]
pub(crate) fn magic_preview_steps(steps: Vec<String>) -> Vec<ai::StepPreview> {
    let steps: Vec<String> = steps.into_iter().take(crate::ai::magic::MAX_ROUTINE_STEPS).collect();
    ai::preview_steps(&steps)
}

/// Runs a saved routine through the tool registry with the usual gating. Like `ai_run_intent`
/// it needs no model and works while AI answers are off, but not when AI actions are off.
#[tauri::command]
pub(crate) fn magic_run_routine(app: AppHandle, id: String) -> Result<String, String> {
    let cfg = ai_config(&app);
    if !cfg.allow_tools {
        return Err("AI actions are turned off in Lens settings › Lens Magic.".into());
    }
    let store = crate::ai::magic::load();
    let routine = store.routines.iter().find(|r| r.id == id).cloned().ok_or_else(|| "That routine doesn't exist any more.".to_string())?;
    if routine.steps.is_empty() {
        return Err(format!("{} has no steps yet.", routine.name));
    }
    let (rid, cancel) = ai::runtime().start();
    let request_id = rid.clone();
    std::thread::spawn(move || {
        let started = Instant::now();
        let sink = TauriSink { app: app.clone() };
        let host = LensToolHost { app: app.clone() };
        let deps = RunDeps {
            provider: &ScriptProvider,
            host: &host,
            sink: &sink,
            approvals: &ai::runtime().approvals,
            cancel: &cancel,
            privacy: cfg.privacy,
            max_tokens: cfg.max_tokens,
            system_extra: String::new(),
            approval_timeout: APPROVAL_TIMEOUT,
        };
        let (done, tools_run) = ai::run_routine(&request_id, &routine.name, &routine.steps, &deps);
        if cfg.usage_log {
            ai::append_usage(&ai::usage_line(&done, &[], &tools_run, started.elapsed().as_millis() as u64));
        }
        ai::runtime().finish(&request_id);
    });
    Ok(rid)
}
