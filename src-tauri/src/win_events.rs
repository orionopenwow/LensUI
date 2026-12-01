#![cfg(windows)]
//! Out-of-process window event tracker.
//!
//! Replaces two older mechanisms with one set of WinEvent hooks:
//!   1. the Dock / Top Bar polling `get_running_windows` every 900 ms, and
//!   2. the injected `lens_dwm_hook.dll`, which was loaded into every process just to
//!      restyle new windows.
//!
//! Nothing here runs inside other applications. Windows delivers the events to this
//! thread's message loop (WINEVENT_OUTOFCONTEXT).

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::{Mutex, OnceLock};
use std::thread;
use std::time::Duration;
use windows::Win32::Foundation::HWND;
use windows::Win32::UI::Accessibility::{SetWinEventHook, UnhookWinEvent, HWINEVENTHOOK};
use windows::Win32::UI::WindowsAndMessaging::{
    DispatchMessageW, GetAncestor, GetMessageW, GetWindowLongW, GetWindowThreadProcessId,
    TranslateMessage, GA_ROOT,
    GWL_EXSTYLE, MSG, OBJID_WINDOW, WINEVENT_OUTOFCONTEXT, WS_EX_TOOLWINDOW,
};

// WinEvent ids (winuser.h)
const EVENT_SYSTEM_FOREGROUND: u32 = 0x0003;
const EVENT_SYSTEM_MINIMIZESTART: u32 = 0x0016;
const EVENT_SYSTEM_MINIMIZEEND: u32 = 0x0017;
const EVENT_OBJECT_DESTROY: u32 = 0x8001;
const EVENT_OBJECT_SHOW: u32 = 0x8002;
const EVENT_OBJECT_HIDE: u32 = 0x8003;
const EVENT_OBJECT_NAMECHANGE: u32 = 0x800C;
const EVENT_OBJECT_CLOAKED: u32 = 0x8017;
const EVENT_OBJECT_UNCLOAKED: u32 = 0x8018;

static TRACKER_STARTED: AtomicBool = AtomicBool::new(false);
static WINDOWS_DIRTY: AtomicBool = AtomicBool::new(false);

/// Windows waiting to be styled by the styling thread.
///
/// Styling calls SetWindowLongW / SetLayeredWindowAttributes / DWM on other apps' windows, and
/// those can wait on a busy or hung app (or on Lens's own main thread for its own windows). Run
/// inline on the hook thread, one slow call held up every event after it and the Dock stopped
/// seeing new windows, so the hook only queues the window and returns.
static STYLE_QUEUE: OnceLock<Mutex<Sender<isize>>> = OnceLock::new();

fn queue_style(hwnd: HWND) {
    if let Some(tx) = STYLE_QUEUE.get() {
        if let Ok(tx) = tx.lock() {
            let _ = tx.send(hwnd.0 as isize);
        }
    }
}

/// Drains the queue: each window once per burst, in the order first asked.
fn run_style_worker(rx: Receiver<isize>) {
    while let Ok(first) = rx.recv() {
        let batch = dedupe_batch(first, rx.try_iter());
        for key in batch {
            crate::win_dwm_engine::apply_opacity_to_hwnd(HWND(key as *mut _));
        }
    }
}

/// `first` and everything already queued behind it, each window once, first-asked order.
pub(crate) fn dedupe_batch(first: isize, rest: impl Iterator<Item = isize>) -> Vec<isize> {
    let mut out = vec![first];
    for k in rest {
        if !out.contains(&k) {
            out.push(k);
        }
    }
    out
}

/// True when `hwnd` belongs to Lens itself. Lens styles its own windows directly; touching them
/// from here would wait on Lens's main thread.
unsafe fn is_own_window(hwnd: HWND) -> bool {
    let mut pid: u32 = 0;
    GetWindowThreadProcessId(hwnd, Some(&mut pid));
    pid == std::process::id()
}

unsafe extern "system" fn window_event_cb(
    _hook: HWINEVENTHOOK,
    event: u32,
    hwnd: HWND,
    id_object: i32,
    _id_child: i32,
    _thread: u32,
    _time: u32,
) {
    // A panic must not cross into Windows (docs/FAILSAFE.md §3).
    crate::failsafe::guard::ffi_guard("events.window_event_cb", (), || window_event_cb_guarded(_hook, event, hwnd, id_object, _id_child, _thread, _time))
}

unsafe fn window_event_cb_guarded(
    _hook: HWINEVENTHOOK,
    event: u32,
    hwnd: HWND,
    id_object: i32,
    _id_child: i32,
    _thread: u32,
    _time: u32,
) {
    if id_object != OBJID_WINDOW.0 || hwnd.0.is_null() {
        return;
    }
    // Window styling 2.0 (focus dimming, overlay border) follows every focus change, including
    // focus moving to the desktop or a tool window, so it sees events before the filter below.
    // When focus moves on, the previous window is restyled so per-app inactive opacity and the
    // native active-border colour switch over.
    if let Some(prev) = crate::win_focus_dim::notify_window_event(event, hwnd.0 as isize) {
        let prev = HWND(prev as *mut _);
        if !is_own_window(prev) {
            queue_style(prev);
        }
    }
    // A destroyed window can no longer be inspected, so always treat it as a change.
    if event != EVENT_OBJECT_DESTROY {
        // Top-level application windows only: skip child controls, tooltips, menus and overlays.
        let root = GetAncestor(hwnd, GA_ROOT);
        if root.0 != hwnd.0 {
            return;
        }
        let ex = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
        if (ex & WS_EX_TOOLWINDOW.0) != 0 {
            return;
        }
        // Style new and newly focused windows from here instead of from an injected DLL.
        if (event == EVENT_OBJECT_SHOW
            || event == EVENT_OBJECT_UNCLOAKED
            || event == EVENT_SYSTEM_FOREGROUND)
            && !is_own_window(hwnd)
        {
            queue_style(hwnd);
        }
    }
    WINDOWS_DIRTY.store(true, Ordering::Relaxed);
}

/// Starts the tracker once. `on_change` runs on a background thread, at most about eight
/// times a second, whenever the set of app windows (or a title / focus / minimize state)
/// may have changed.
pub fn start_window_event_tracker<F>(on_change: F)
where
    F: Fn() + Send + 'static,
{
    if TRACKER_STARTED.swap(true, Ordering::SeqCst) {
        return;
    }
    // Starts the focus-dim / border overlay thread only if those options are switched on.
    crate::win_focus_dim::init();

    // Styling thread: styles windows the hook queued, so a slow app never stalls tracking.
    let (tx, rx) = channel::<isize>();
    let _ = STYLE_QUEUE.set(Mutex::new(tx));
    thread::spawn(move || run_style_worker(rx));

    // Hook thread: owns the hooks and the message loop they are delivered on.
    thread::spawn(|| unsafe {
        let ranges: [(u32, u32); 5] = [
            (EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_FOREGROUND),
            (EVENT_SYSTEM_MINIMIZESTART, EVENT_SYSTEM_MINIMIZEEND),
            (EVENT_OBJECT_DESTROY, EVENT_OBJECT_HIDE),
            (EVENT_OBJECT_NAMECHANGE, EVENT_OBJECT_NAMECHANGE),
            (EVENT_OBJECT_CLOAKED, EVENT_OBJECT_UNCLOAKED),
        ];
        let mut hooks: Vec<HWINEVENTHOOK> = Vec::new();
        for (lo, hi) in ranges {
            let hook = SetWinEventHook(
                lo,
                hi,
                None,
                Some(window_event_cb),
                0,
                0,
                WINEVENT_OUTOFCONTEXT,
            );
            if !hook.is_invalid() {
                hooks.push(hook);
            }
        }
        if hooks.is_empty() {
            eprintln!("[Lens Events] SetWinEventHook failed; surfaces fall back to polling.");
            return;
        }
        eprintln!("[Lens Events] Window event tracker active ({} hooks).", hooks.len());

        let mut msg = MSG::default();
        while GetMessageW(&mut msg, None, 0, 0).as_bool() {
            let _ = TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
        for hook in hooks {
            let _ = UnhookWinEvent(hook);
        }
    });

    // Debounce thread: collapses bursts of events into one notification.
    thread::spawn(move || {
        WINDOWS_DIRTY.store(true, Ordering::Relaxed);
        loop {
            thread::sleep(Duration::from_millis(120));
            if WINDOWS_DIRTY.swap(false, Ordering::Relaxed) {
                on_change();
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::dedupe_batch;

    #[test]
    fn a_burst_styles_each_window_once_in_first_asked_order() {
        assert_eq!(dedupe_batch(7, [3, 7, 3, 9].into_iter()), vec![7, 3, 9]);
        assert_eq!(dedupe_batch(1, std::iter::empty()), vec![1]);
    }
}
