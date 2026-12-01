//! The start-up loading bar (DESIGN.md §9.4).
//!
//! While Lens starts, nothing of its work shows: Windows stays as it was, every Lens page loads
//! hidden, and only this small centred bar is on screen. When the load guard reveals the desktop
//! (`app::loadguard`), the bar fills, fades, and its window closes, the same moment the Dock, Top
//! Bar and desktop tab appear and the taskbar goes.
//!
//! The page is a static `public/boot.html` (no React, no bundle), so it paints within a frame of
//! its window opening. Lens drives it with one-line scripts (`window.lensBoot(...)`); it never
//! calls back, so it needs no IPC and no capability.
//!
//! No bar when another Lens is still on screen (an update switch: the old Lens stays until the new
//! one is ready), or when `LENS_NO_BOOT_BAR` is set.

use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use tauri::{AppHandle, Manager, WebviewWindowBuilder};

const LABEL: &str = "boot";
static FINISHED: AtomicBool = AtomicBool::new(false);

/// Pure: whether this start shows the bar.
pub(crate) fn wanted(swapping: bool, opted_out: bool) -> bool {
    !swapping && !opted_out
}

/// Opens the bar. Call first thing in setup.
pub(crate) fn show(app: &AppHandle) {
    let swapping = std::env::var_os(crate::source_update::SWAP_READY_ENV).is_some();
    if !wanted(swapping, std::env::var_os("LENS_NO_BOOT_BAR").is_some()) {
        return;
    }
    // Declared in tauri.conf.json ("create": false) so it shares every other window's WebView2
    // environment (src/__tests__/webviewEnvironment.test.ts).
    let built = app
        .config()
        .app
        .windows
        .iter()
        .find(|w| w.label == LABEL)
        .cloned()
        .ok_or_else(|| tauri::Error::WindowNotFound)
        .and_then(|wc| WebviewWindowBuilder::from_config(app, &wc).and_then(|b| b.build()));
    match built {
        // The bar only shows progress: clicks go through it to whatever is underneath, so it can
        // never trap the person, even if Lens stalls with it up.
        Ok(win) => {
            let _ = win.set_ignore_cursor_events(true);
        }
        Err(e) => eprintln!("[Lens UI] The start-up bar could not open ({e}); starting without it."),
    }
}

/// Moves the bar to `pct` (0-100). Cheap; ignored once finished.
pub(crate) fn progress(app: &AppHandle, pct: u8) {
    if FINISHED.load(Ordering::SeqCst) {
        return;
    }
    if let Some(win) = app.get_webview_window(LABEL) {
        let _ = win.eval(format!("window.lensBoot && window.lensBoot({})", pct.min(100)));
    }
}

/// Fills the bar, fades it and closes its window.
pub(crate) fn finish(app: &AppHandle) {
    if FINISHED.swap(true, Ordering::SeqCst) {
        return;
    }
    let Some(win) = app.get_webview_window(LABEL) else { return };
    let _ = win.eval("window.lensBoot && window.lensBoot(100, true)");
    std::thread::spawn(move || {
        // The fill and fade take 280 ms in boot.html.
        std::thread::sleep(Duration::from_millis(320));
        // Off screen first (a hide is quick even when the main thread is busy revealing), then
        // destroy, not close: Lens keeps most windows alive by turning a close into a hide.
        #[cfg(windows)]
        if let Ok(h) = win.hwnd() {
            use windows::Win32::Foundation::HWND;
            use windows::Win32::UI::WindowsAndMessaging::{ShowWindowAsync, SW_HIDE};
            unsafe {
                let _ = ShowWindowAsync(HWND(h.0 as *mut _), SW_HIDE);
            }
        }
        let _ = win.hide();
        let _ = win.destroy();
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn no_bar_while_another_lens_is_on_screen() {
        assert!(wanted(false, false));
        assert!(!wanted(true, false), "an update switch keeps the old Lens up instead");
        assert!(!wanted(false, true));
    }
}
