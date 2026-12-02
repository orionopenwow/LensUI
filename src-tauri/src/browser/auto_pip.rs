//! Mini player: when you switch away from a tab that's playing a video, the video keeps playing
//! in a small floating window (the WebView2 picture-in-picture window). Come back to the tab and
//! it goes back into the page. Settings › Browser › "Mini player when you switch tabs" (on by
//! default).
//!
//! Browsers only let a page enter picture in picture right after a click or key press. Lens runs
//! the request through the DevTools protocol (`Runtime.evaluate` with `userGesture`), which counts
//! as one, so the switch itself is enough. The address bar button uses the same route.

use tauri::{AppHandle, Webview};

/// The picking logic (pure, tested in `src/__tests__/browserAutoPip.test.ts`).
pub const PICK_LOGIC: &str = include_str!("auto_pip.js");

/// What the tab answers: "on" (the mini player opened), "already" (something is already in
/// picture in picture), "off" (the page or WebView2 doesn't allow it), "none" (nothing to show)
/// or "refused" (the page said no).
pub fn pop_out_script(manual: bool) -> String {
    format!(
        "(async () => {{\n{PICK_LOGIC}\nconst d = document;\nif (d.pictureInPictureElement) return 'already';\nif (!d.pictureInPictureEnabled) return 'off';\nconst v = lensPipPick(Array.from(d.querySelectorAll('video')), {{ manual: {manual} }});\nif (!v) return 'none';\ntry {{ await v.requestPictureInPicture(); }} catch (e) {{ return 'refused'; }}\nwindow.__lensAutoPip = {auto};\nreturn 'on';\n}})()",
        auto = !manual
    )
}

/// Ends the mini player, but only one Lens opened on a tab switch (one you opened yourself stays).
pub const BRING_BACK_SCRIPT: &str = "(() => { try { if (window.__lensAutoPip && document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {}); } catch (e) {} window.__lensAutoPip = false; })()";

/// Tabs that just left the content area (their video may pop out) and tabs that just came back.
/// Only tabs that still have a live webview count; a closed or sleeping tab has nothing to play.
pub fn plan(before: &[String], after: &[String], live: impl Fn(&str) -> bool) -> (Vec<String>, Vec<String>) {
    let left = before.iter().filter(|id| !after.contains(id) && live(id)).cloned().collect();
    let back = after.iter().filter(|id| !before.contains(id) && live(id)).cloned().collect();
    (left, back)
}

/// Reads `Runtime.evaluate`'s reply: the string the script returned, if it returned one.
pub fn answer_of(json: &str) -> Option<String> {
    let v: serde_json::Value = serde_json::from_str(json).ok()?;
    if v.get("exceptionDetails").is_some() {
        return None;
    }
    v.get("result")?.get("value")?.as_str().map(str::to_string)
}

/// Called after every layout: pops out a playing video from the tab you left, brings it back
/// into the tab you returned to.
pub fn on_switch(app: &AppHandle, left: Vec<(String, Webview)>, back: Vec<(String, Webview)>) {
    let (enabled, pip_tab) = {
        let r = super::host::rt();
        (r.state.settings.auto_pip, r.pip_tab.clone())
    };
    for (id, view) in back {
        if pip_tab.as_deref() == Some(id.as_str()) {
            let _ = view.eval(BRING_BACK_SCRIPT);
            super::host::rt().pip_tab = None;
            super::host::emit_state(app);
        }
    }
    if !enabled {
        return;
    }
    for (id, view) in left {
        let app = app.clone();
        run_with_gesture(&view, pop_out_script(false), move |answer| {
            if answer.as_deref() == Some("on") {
                super::host::rt().pip_tab = Some(id);
                super::host::emit_state(&app);
            }
        });
    }
}

/// The mini player was closed from its own window (or the page ended it): forget it.
pub fn forget_if_closed(app: &AppHandle) {
    let Some(id) = super::host::rt().pip_tab.clone() else { return };
    let view = super::host::rt().views.get(&id).cloned();
    let on = view
        .and_then(|v| super::host::eval_op(&v, serde_json::json!({ "op": "pipState" }), std::time::Duration::from_millis(800)).ok())
        .and_then(|s| s.get("on").and_then(serde_json::Value::as_bool))
        .unwrap_or(false);
    if !on {
        let mut r = super::host::rt();
        if r.pip_tab.as_deref() == Some(id.as_str()) {
            r.pip_tab = None;
            drop(r);
            super::host::emit_state(app);
        }
    }
}

/// Runs `expr` in the page as if the person had just clicked, then hands `done` the string it
/// returned (None when it failed or returned something else). Never blocks.
#[cfg(windows)]
pub fn run_with_gesture(view: &Webview, expr: String, done: impl FnOnce(Option<String>) + Send + 'static) {
    use webview2_com::CallDevToolsProtocolMethodCompletedHandler;
    use windows_core::HSTRING;
    let params = serde_json::json!({ "expression": expr, "userGesture": true, "awaitPromise": true, "returnByValue": true }).to_string();
    let _ = view.with_webview(move |pv| {
        let Ok(core) = (unsafe { pv.controller().CoreWebView2() }) else { return };
        let handler = CallDevToolsProtocolMethodCompletedHandler::create(Box::new(move |res, json| {
            crate::failsafe::guard::ffi_guard("browser.auto_pip", Ok(()), || {
                let answer = if res.is_ok() { answer_of(&json) } else { None };
                // Off the main thread: `done` may take the runtime lock and emit.
                std::thread::spawn(move || done(answer));
                Ok(())
            })
        }));
        let _ = unsafe { core.CallDevToolsProtocolMethod(&HSTRING::from("Runtime.evaluate"), &HSTRING::from(params.as_str()), &handler) };
    });
}

#[cfg(not(windows))]
pub fn run_with_gesture(_view: &Webview, _expr: String, done: impl FnOnce(Option<String>) + Send + 'static) {
    done(None);
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ids(v: &[&str]) -> Vec<String> {
        v.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn a_switch_pops_out_the_tab_you_left_and_brings_back_the_one_you_return_to() {
        let (left, back) = plan(&ids(&["a"]), &ids(&["b"]), |_| true);
        assert_eq!(left, ids(&["a"]));
        assert_eq!(back, ids(&["b"]));
    }

    #[test]
    fn nothing_moves_when_the_same_tabs_stay_on_screen() {
        let (left, back) = plan(&ids(&["a", "b"]), &ids(&["b", "a"]), |_| true);
        assert!(left.is_empty() && back.is_empty());
    }

    #[test]
    fn closed_or_sleeping_tabs_never_pop_out() {
        let (left, _) = plan(&ids(&["a", "c"]), &ids(&["b"]), |id| id != "a");
        assert_eq!(left, ids(&["c"]));
    }

    #[test]
    fn the_script_carries_the_picker_and_marks_who_opened_it() {
        let auto = pop_out_script(false);
        assert!(auto.contains("function lensPipPick") && auto.contains("manual: false") && auto.contains("__lensAutoPip = true"));
        let manual = pop_out_script(true);
        assert!(manual.contains("manual: true") && manual.contains("__lensAutoPip = false"));
        assert!(BRING_BACK_SCRIPT.contains("__lensAutoPip &&"), "only ends a mini player Lens opened");
    }

    #[test]
    fn reads_the_devtools_reply() {
        assert_eq!(answer_of(r#"{"result":{"type":"string","value":"on"}}"#).as_deref(), Some("on"));
        assert_eq!(answer_of(r#"{"result":{"type":"undefined"}}"#), None);
        assert_eq!(answer_of(r#"{"result":{"type":"object"},"exceptionDetails":{"text":"x"}}"#), None);
        assert_eq!(answer_of("not json"), None);
    }
}
