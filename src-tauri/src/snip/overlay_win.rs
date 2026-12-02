//! The native selection overlay (Windows): one plain Win32 popup per display, on a thread of its
//! own, showing the frozen screen dimmed with the selection bright. This is how Snipping Tool does
//! it, and it replaces the WebView overlay that froze Campton's desktop (B-151).
//!
//! Why this cannot hang the desktop:
//! * No WebView, no Tauri and no main-thread calls. The thread owns its windows and message loop;
//!   if Lens's main thread is busy, the overlay still answers, and the reverse.
//! * Nothing here talks to other apps (no `PrintWindow`, no `SendMessage`): window snips are cut
//!   from the frozen frame, so a hung app can't hang the snip.
//! * Esc is read from the window *and* polled with `GetAsyncKeyState`, so it works even when
//!   Windows refuses to give the overlay keyboard focus. Right-click and the toolbar's ✕ also
//!   cancel, and the overlay closes itself after 3 idle minutes (15 at most).
//! * A panic inside the window procedure cancels the snip; the windows go when the thread does.
//! * Each window is created at its display's exact physical rect by a per-monitor-DPI-aware
//!   thread and ignores `WM_DPICHANGED`, so mixed scaling never resizes or shifts it.
//!
//! All the logic (modes, dragging, what a click picks) is in `overlay.rs`; this file only draws
//! and forwards input.

use std::cell::RefCell;
use std::ffi::c_void;
use std::time::{Duration, Instant};

use windows::core::{w, PCWSTR};
use windows::Win32::Foundation::{COLORREF, HINSTANCE, HWND, LPARAM, LRESULT, POINT, RECT, WPARAM};
use windows::Win32::Graphics::Gdi::{
    BeginPaint, BitBlt, CreateCompatibleBitmap, CreateCompatibleDC, CreateDIBSection, CreateFontW, CreatePen, CreateSolidBrush,
    DeleteDC, DeleteObject, DrawTextW, EndPaint, GetStockObject, InvalidateRect, Polyline, Rectangle, RoundRect, SelectObject,
    SetBkMode, SetTextColor, SetViewportOrgEx, BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, DT_CENTER, DT_NOPREFIX,
    DT_SINGLELINE, DT_VCENTER, HBITMAP, HDC, HFONT, HGDIOBJ, NULL_BRUSH, PAINTSTRUCT, PS_SOLID, SRCCOPY, TRANSPARENT,
};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::UI::HiDpi::{SetThreadDpiAwarenessContext, DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2};
use windows::Win32::UI::Input::KeyboardAndMouse::{
    GetAsyncKeyState, GetKeyState, RegisterHotKey, ReleaseCapture, SetCapture, SetFocus, UnregisterHotKey, MOD_NOREPEAT, VK_ESCAPE,
    VK_RETURN, VK_SHIFT, VK_TAB,
};
use windows::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, DestroyWindow, DispatchMessageW, GetCursorPos, GetMessageW, KillTimer, LoadCursorW,
    PostQuitMessage, RegisterClassExW, SetCursor, SetForegroundWindow, SetTimer, SetWindowPos, ShowWindow, TranslateMessage,
    HCURSOR, HTCLIENT, HWND_TOPMOST, IDC_ARROW, IDC_CROSS, MSG, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_SHOWWINDOW,
    SW_HIDE, SW_SHOW, WM_CLOSE, WM_DPICHANGED, WM_ERASEBKGND, WM_KEYDOWN, WM_LBUTTONDOWN, WM_LBUTTONUP, WM_MOUSEMOVE,
    WM_HOTKEY, WM_PAINT, WM_RBUTTONDOWN, WM_RBUTTONUP, WM_SETCURSOR, WM_SYSKEYDOWN, WM_TIMER, WNDCLASSEXW, WS_EX_TOOLWINDOW,
    WS_EX_TOPMOST, WS_POPUP,
};

use super::geom::{Monitor, Rect};
use super::overlay::{px, size_label, Button, Key, Mode, Overlay, Pick, Step, Target};
use super::stitch::Img;

const CLASS: PCWSTR = w!("LensSnipOverlay");
const TIMER_ID: usize = 1;
/// Esc as a hotkey while the overlay is up: Windows delivers it even when another app has the
/// keyboard, and even for the briefest tap (which a 40 ms poll can miss).
const ESC_HOTKEY_ID: i32 = 0x4C53; // "LS"
const TIMER_MS: u32 = 40;
/// No pointer or key input for this long cancels the snip.
const IDLE_LIMIT: Duration = Duration::from_secs(180);
/// The overlay never stays up longer than this.
const HARD_LIMIT: Duration = Duration::from_secs(900);

// Colours (COLORREF is 0x00BBGGRR).
const fn rgb(r: u8, g: u8, b: u8) -> COLORREF {
    COLORREF(r as u32 | (g as u32) << 8 | (b as u32) << 16)
}
const BAR_BG: COLORREF = rgb(32, 32, 36);
const BAR_EDGE: COLORREF = rgb(74, 74, 82);
const BTN_ON: COLORREF = rgb(66, 66, 76);
const BTN_HOT: COLORREF = rgb(50, 50, 58);
const ACCENT: COLORREF = rgb(96, 165, 250);
const TEXT: COLORREF = rgb(236, 236, 240);
const TEXT_DIM: COLORREF = rgb(200, 200, 208);
const PILL_BG: COLORREF = rgb(22, 22, 26);
const WHITE: COLORREF = rgb(255, 255, 255);
const INK: COLORREF = rgb(18, 18, 22);

/// A 32-bit top-down DIB section selected into its own memory DC.
struct Dib {
    dc: HDC,
    bmp: HBITMAP,
    old: HGDIOBJ,
}

impl Dib {
    /// The DIB and its pixel bits (BGRA, `w × h`).
    unsafe fn new(w: i32, h: i32) -> Option<(Dib, *mut u8)> {
        let dc = CreateCompatibleDC(None);
        if dc.is_invalid() {
            return None;
        }
        let bmi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: w,
                biHeight: -h,
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            },
            ..Default::default()
        };
        let mut bits: *mut c_void = std::ptr::null_mut();
        match CreateDIBSection(dc, &bmi, DIB_RGB_COLORS, &mut bits, None, 0) {
            Ok(bmp) if !bits.is_null() => {
                let old = SelectObject(dc, bmp);
                Some((Dib { dc, bmp, old }, bits as *mut u8))
            }
            Ok(bmp) => {
                let _ = DeleteObject(bmp);
                let _ = DeleteDC(dc);
                None
            }
            Err(_) => {
                let _ = DeleteDC(dc);
                None
            }
        }
    }
}

impl Drop for Dib {
    fn drop(&mut self) {
        unsafe {
            SelectObject(self.dc, self.old);
            let _ = DeleteObject(self.bmp);
            let _ = DeleteDC(self.dc);
        }
    }
}

struct Surface {
    hwnd: HWND,
    rect: Rect,
    scale: f64,
    bright: Dib,
    dim: Dib,
    font: HFONT,
    small: HFONT,
}

struct State {
    ov: Overlay,
    surfaces: Vec<Surface>,
    glyphs: HFONT,
    cross: HCURSOR,
    arrow: HCURSOR,
    result: Option<Option<Pick>>,
    /// Why the overlay closed, for the log.
    why: &'static str,
    esc_was_down: bool,
    last_input: Instant,
    started: Instant,
    ticks: u32,
}

thread_local! {
    static STATE: RefCell<Option<State>> = const { RefCell::new(None) };
}

/// Runs `f` on the overlay state unless it is already in use further up the stack (window
/// procedures re-enter: `ShowWindow`, `SetCapture` and friends send messages synchronously).
fn with_state<R>(f: impl FnOnce(&mut State) -> R) -> Option<R> {
    STATE.with(|c| c.try_borrow_mut().ok().and_then(|mut g| g.as_mut().map(f)))
}

/// Shows the overlay over every display and waits for the person to snip or cancel. Blocks the
/// calling thread (a thread of its own: never Tauri's main thread). `frame` is the frozen
/// desktop, its top-left at `origin` (physical virtual-desktop pixels). `None` = cancelled.
pub fn run(frame: &Img, origin: (i32, i32), monitors: &[Monitor], windows: Vec<Target>, mode: Mode) -> Result<Option<Pick>, String> {
    if monitors.is_empty() {
        return Err("No display found.".into());
    }
    unsafe {
        // Physical pixels everywhere, whatever the process default is.
        let _ = SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
        let hinst: HINSTANCE = GetModuleHandleW(None).map_err(|e| e.to_string())?.into();
        register_class(hinst);
        let mut pt = POINT::default();
        let _ = GetCursorPos(&mut pt);
        let ov = Overlay::new(mode, monitors.to_vec(), windows, (pt.x, pt.y));

        let mut surfaces: Vec<Surface> = Vec::new();
        for m in monitors {
            match make_surface(hinst, frame, origin, m) {
                Ok(s) => surfaces.push(s),
                Err(e) => {
                    for s in surfaces {
                        let _ = DestroyWindow(s.hwnd);
                        delete_fonts(&s);
                    }
                    return Err(e);
                }
            }
        }
        let home_scale = ov.home_scale();
        let glyphs = font(px(14, home_scale), 400, w!("Segoe MDL2 Assets"));
        let cross = LoadCursorW(None, IDC_CROSS).unwrap_or_default();
        let arrow = LoadCursorW(None, IDC_ARROW).unwrap_or_default();
        let home_hwnd = surfaces.get(ov.home).map(|s| s.hwnd).unwrap_or(surfaces[0].hwnd);
        let all: Vec<(HWND, Rect)> = surfaces.iter().map(|s| (s.hwnd, s.rect)).collect();
        let esc_now = GetAsyncKeyState(VK_ESCAPE.0 as i32) as u16 & 0x8000 != 0;
        STATE.with(|c| {
            *c.borrow_mut() = Some(State {
                ov,
                surfaces,
                glyphs,
                cross,
                arrow,
                result: None,
                why: "",
                esc_was_down: esc_now,
                last_input: Instant::now(),
                started: Instant::now(),
                ticks: 0,
            })
        });

        for (h, r) in &all {
            let _ = ShowWindow(*h, SW_SHOW);
            // Exactly the display's rect, above every other top-most window (the Dock and bars too).
            let _ = SetWindowPos(*h, HWND_TOPMOST, r.x, r.y, r.w, r.h, SWP_SHOWWINDOW);
        }
        let _ = SetForegroundWindow(home_hwnd);
        let _ = SetFocus(home_hwnd);
        SetTimer(home_hwnd, TIMER_ID, TIMER_MS, None);
        let esc_hotkey = RegisterHotKey(home_hwnd, ESC_HOTKEY_ID, MOD_NOREPEAT, VK_ESCAPE.0 as u32).is_ok();
        eprintln!(
            "Lens Snip: overlay up on thread {:?}, windows {:?}",
            std::thread::current().id(),
            all.iter().map(|(h, _)| h.0 as isize).collect::<Vec<_>>()
        );

        let mut msg = MSG::default();
        loop {
            let r = GetMessageW(&mut msg, None, 0, 0);
            if r.0 == 0 || r.0 == -1 {
                break;
            }
            let _ = TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }

        let _ = KillTimer(home_hwnd, TIMER_ID);
        if esc_hotkey {
            let _ = UnregisterHotKey(home_hwnd, ESC_HOTKEY_ID);
        }
        let state = STATE.with(|c| c.borrow_mut().take());
        let Some(state) = state else { return Ok(None) };
        let outcome = match &state.result {
            Some(Some(p)) => format!("picked {}", p.kind()),
            _ => format!("cancelled ({})", if state.why.is_empty() { "closed" } else { state.why }),
        };
        eprintln!(
            "Lens Snip: overlay {outcome} after {} ms ({} display(s), Esc hotkey {})",
            state.started.elapsed().as_millis(),
            state.surfaces.len(),
            if esc_hotkey { "on" } else { "unavailable, polling" }
        );
        for s in &state.surfaces {
            let _ = ShowWindow(s.hwnd, SW_HIDE);
            let _ = DestroyWindow(s.hwnd);
            delete_fonts(s);
        }
        let _ = DeleteObject(state.glyphs);
        Ok(state.result.flatten())
    }
}

unsafe fn register_class(hinst: HINSTANCE) {
    static ONCE: std::sync::Once = std::sync::Once::new();
    ONCE.call_once(|| {
        let wc = WNDCLASSEXW {
            cbSize: std::mem::size_of::<WNDCLASSEXW>() as u32,
            lpfnWndProc: Some(wndproc),
            hInstance: hinst,
            lpszClassName: CLASS,
            ..Default::default()
        };
        RegisterClassExW(&wc);
    });
}

unsafe fn font(height: i32, weight: i32, face: PCWSTR) -> HFONT {
    // DEFAULT_CHARSET, OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, CLEARTYPE_QUALITY.
    CreateFontW(-height, 0, 0, 0, weight, 0, 0, 0, 1, 0, 0, 5, 0, face)
}

unsafe fn delete_fonts(s: &Surface) {
    let _ = DeleteObject(s.font);
    let _ = DeleteObject(s.small);
}

/// The display's bright and dimmed copies of the frozen frame, and its window.
unsafe fn make_surface(hinst: HINSTANCE, frame: &Img, origin: (i32, i32), m: &Monitor) -> Result<Surface, String> {
    let r = m.rect;
    if r.is_empty() {
        return Err("A display has no size.".into());
    }
    let (bright, bp) = Dib::new(r.w, r.h).ok_or("Not enough memory for the snip overlay.")?;
    let (dim, dp) = Dib::new(r.w, r.h).ok_or("Not enough memory for the snip overlay.")?;
    let row = r.w as usize * 4;
    let bright_px = std::slice::from_raw_parts_mut(bp, row * r.h as usize);
    let dim_px = std::slice::from_raw_parts_mut(dp, row * r.h as usize);
    fill_surface(frame, origin, &r, bright_px, dim_px);
    let hwnd = CreateWindowExW(
        WS_EX_TOPMOST | WS_EX_TOOLWINDOW,
        CLASS,
        w!("Lens Snip overlay"),
        WS_POPUP,
        r.x,
        r.y,
        r.w,
        r.h,
        None,
        None,
        hinst,
        None,
    )
    .map_err(|e| format!("Could not open the snip overlay: {e}"))?;
    Ok(Surface {
        hwnd,
        rect: r,
        scale: m.scale,
        bright,
        dim,
        font: font(px(13, m.scale), 600, w!("Segoe UI")),
        small: font(px(12, m.scale), 400, w!("Segoe UI")),
    })
}

/// Copies the display's part of the RGBA frame into BGRA, bright and dimmed. Areas outside the
/// frame stay black.
fn fill_surface(frame: &Img, origin: (i32, i32), r: &Rect, bright: &mut [u8], dim: &mut [u8]) {
    let row = r.w as usize * 4;
    for y in 0..r.h {
        let fy = r.y - origin.1 + y;
        if fy < 0 || fy >= frame.h as i32 {
            continue;
        }
        let fx0 = r.x - origin.0;
        let x_from = (-fx0).max(0);
        let x_to = r.w.min(frame.w as i32 - fx0);
        if x_to <= x_from {
            continue;
        }
        let src_row = &frame.px[(fy as usize * frame.w as usize) * 4..(fy as usize * frame.w as usize + frame.w as usize) * 4];
        let dst = y as usize * row;
        for x in x_from..x_to {
            let s = ((fx0 + x) as usize) * 4;
            let d = dst + x as usize * 4;
            let (cr, cg, cb) = (src_row[s], src_row[s + 1], src_row[s + 2]);
            bright[d] = cb;
            bright[d + 1] = cg;
            bright[d + 2] = cr;
            bright[d + 3] = 255;
            // About half as bright, like Snipping Tool's dim.
            dim[d] = ((cb as u16 * 115) >> 8) as u8;
            dim[d + 1] = ((cg as u16 * 115) >> 8) as u8;
            dim[d + 2] = ((cr as u16 * 115) >> 8) as u8;
            dim[d + 3] = 255;
        }
    }
}

unsafe extern "system" fn wndproc(hwnd: HWND, msg: u32, wp: WPARAM, lp: LPARAM) -> LRESULT {
    // No panic may cross into Windows (docs/FAILSAFE.md §3): cancel the snip instead.
    let handled = crate::failsafe::guard::ffi_guard_else(
        "snip.overlay_wndproc",
        || {
            eprintln!("[Lens Snip] the overlay hit an error; cancelling the snip");
            let _ = with_state(|st| {
                if st.result.is_none() {
                    st.result = Some(None);
                    st.why = "error in the overlay";
                }
            });
            end_now();
            Some(LRESULT(0))
        },
        || handle(hwnd, msg, wp, lp),
    );
    match handled {
        Some(r) => r,
        None => DefWindowProcW(hwnd, msg, wp, lp),
    }
}

/// Signed client coordinates from a mouse message, as a virtual-desktop point.
fn point_of(st: &State, hwnd: HWND, lp: LPARAM) -> (i32, i32) {
    let cx = (lp.0 & 0xFFFF) as u16 as i16 as i32;
    let cy = ((lp.0 >> 16) & 0xFFFF) as u16 as i16 as i32;
    let origin = st.surfaces.iter().find(|s| s.hwnd == hwnd).map(|s| (s.rect.x, s.rect.y)).unwrap_or((0, 0));
    (origin.0 + cx, origin.1 + cy)
}

unsafe fn handle(hwnd: HWND, msg: u32, wp: WPARAM, lp: LPARAM) -> Option<LRESULT> {
    match msg {
        WM_ERASEBKGND => Some(LRESULT(1)),
        WM_PAINT => {
            paint(hwnd);
            Some(LRESULT(0))
        }
        WM_SETCURSOR => {
            if (lp.0 & 0xFFFF) as u32 != HTCLIENT {
                return None;
            }
            let mut pt = POINT::default();
            let _ = GetCursorPos(&mut pt);
            let c = with_state(|st| if st.ov.over_toolbar(pt.x, pt.y) { st.arrow } else { st.cross })?;
            SetCursor(c);
            Some(LRESULT(1))
        }
        WM_MOUSEMOVE => {
            input("", |st| {
                let (x, y) = point_of(st, hwnd, lp);
                st.ov.moved(x, y)
            });
            Some(LRESULT(0))
        }
        WM_LBUTTONDOWN => {
            // Keep getting the pointer while a drag crosses to another display.
            SetCapture(hwnd);
            input("", |st| {
                let (x, y) = point_of(st, hwnd, lp);
                st.ov.press(x, y)
            });
            Some(LRESULT(0))
        }
        WM_LBUTTONUP => {
            // Release before touching the state: it sends WM_CAPTURECHANGED synchronously.
            let _ = ReleaseCapture();
            input("toolbar ✕", |st| {
                let (x, y) = point_of(st, hwnd, lp);
                st.ov.release(x, y)
            });
            Some(LRESULT(0))
        }
        WM_RBUTTONDOWN => Some(LRESULT(0)),
        WM_RBUTTONUP => {
            input("right-click", |st| st.ov.right_click());
            Some(LRESULT(0))
        }
        WM_KEYDOWN | WM_SYSKEYDOWN => {
            let vk = wp.0 as u16;
            let key = match vk {
                v if v == VK_ESCAPE.0 => Some(Key::Escape),
                v if v == VK_RETURN.0 => Some(Key::Enter),
                v if v == VK_TAB.0 => Some(Key::Tab { back: GetKeyState(VK_SHIFT.0 as i32) < 0 }),
                0x31..=0x36 => Some(Key::Digit((vk - 0x30) as u8)),
                0x61..=0x66 => Some(Key::Digit((vk - 0x60) as u8)),
                _ => None,
            };
            match key {
                Some(k) => {
                    input("Esc key", |st| st.ov.key(k));
                    Some(LRESULT(0))
                }
                None => None,
            }
        }
        WM_TIMER => {
            tick();
            Some(LRESULT(0))
        }
        WM_HOTKEY if wp.0 as i32 == ESC_HOTKEY_ID => {
            input("Esc hotkey", |_| Step::Cancel);
            Some(LRESULT(0))
        }
        // Never let Windows resize or move a display's overlay.
        WM_DPICHANGED => Some(LRESULT(0)),
        WM_CLOSE => {
            input("WM_CLOSE", |_| Step::Cancel);
            Some(LRESULT(0))
        }
        _ => None,
    }
}

/// Feeds one input event to the overlay and acts on the answer. `why` names a cancel for the log.
unsafe fn input(why: &'static str, f: impl FnOnce(&mut State) -> Step) {
    let finished = with_state(|st| {
        st.last_input = Instant::now();
        if st.result.is_some() {
            return true;
        }
        let step = f(st);
        if matches!(step, Step::Cancel) {
            st.why = why;
        }
        apply(st, step)
    })
    .unwrap_or(false);
    if finished {
        end_now();
    }
}

/// Invalidates what changed. True when the snip is over (picked or cancelled).
unsafe fn apply(st: &mut State, step: Step) -> bool {
    match step {
        Step::Nothing => false,
        Step::Redraw(r) => {
            for s in &st.surfaces {
                let i = r.intersect(&s.rect);
                if !i.is_empty() {
                    let rc = RECT { left: i.x - s.rect.x, top: i.y - s.rect.y, right: i.right() - s.rect.x, bottom: i.bottom() - s.rect.y };
                    let _ = InvalidateRect(s.hwnd, Some(&rc), false);
                }
            }
            false
        }
        Step::RedrawAll => {
            for s in &st.surfaces {
                let _ = InvalidateRect(s.hwnd, None, false);
            }
            false
        }
        Step::Cancel => {
            st.result = Some(None);
            true
        }
        Step::Done(p) => {
            st.result = Some(Some(p));
            true
        }
    }
}

/// Hides every display's overlay at once (the screen un-freezes immediately) and ends the loop.
unsafe fn end_now() {
    let hwnds = with_state(|st| st.surfaces.iter().map(|s| s.hwnd).collect::<Vec<_>>()).unwrap_or_default();
    for h in hwnds {
        let _ = ShowWindow(h, SW_HIDE);
    }
    PostQuitMessage(0);
}

/// Every 40 ms: Esc (also without keyboard focus), the idle and hard limits, and staying on top.
unsafe fn tick() {
    let mut raise: Vec<HWND> = Vec::new();
    let finished = with_state(|st| {
        if st.result.is_some() {
            return true;
        }
        // Down now, or (low bit) pressed and released since the last poll: a quick tap.
        let raw = GetAsyncKeyState(VK_ESCAPE.0 as i32) as u16;
        let down = raw & 0x8000 != 0;
        let pressed = !st.esc_was_down && raw & 0x8001 != 0;
        st.esc_was_down = down;
        let why = if pressed {
            "Esc (polled)"
        } else if st.last_input.elapsed() > IDLE_LIMIT {
            "idle limit"
        } else if st.started.elapsed() > HARD_LIMIT {
            "time limit"
        } else {
            ""
        };
        if !why.is_empty() {
            st.result = Some(None);
            st.why = why;
            return true;
        }
        st.ticks = st.ticks.wrapping_add(1);
        // About twice a second, stay above other top-most windows (Lens's own bars re-raise
        // themselves now and then).
        if st.ticks % 12 == 0 {
            raise = st.surfaces.iter().map(|s| s.hwnd).collect();
        }
        false
    })
    .unwrap_or(false);
    if finished {
        end_now();
        return;
    }
    for h in raise {
        let _ = SetWindowPos(h, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
    }
}

unsafe fn paint(hwnd: HWND) {
    let mut ps = PAINTSTRUCT::default();
    let hdc = BeginPaint(hwnd, &mut ps);
    if !hdc.is_invalid() {
        let rc = ps.rcPaint;
        let _ = with_state(|st| draw(st, hwnd, hdc, &rc));
    }
    let _ = EndPaint(hwnd, &ps);
}

fn local(r: &Rect, s: &Surface) -> Rect {
    Rect::new(r.x - s.rect.x, r.y - s.rect.y, r.w, r.h)
}

unsafe fn draw(st: &State, hwnd: HWND, hdc: HDC, rc: &RECT) {
    let Some(idx) = st.surfaces.iter().position(|s| s.hwnd == hwnd) else { return };
    let s = &st.surfaces[idx];
    let (pw, ph) = (rc.right - rc.left, rc.bottom - rc.top);
    if pw <= 0 || ph <= 0 {
        return;
    }
    // Draw into a back buffer the size of the dirty area (no flicker), in client coordinates.
    let mem = CreateCompatibleDC(hdc);
    let bmp = CreateCompatibleBitmap(hdc, pw, ph);
    let old = SelectObject(mem, bmp);
    let _ = SetViewportOrgEx(mem, -rc.left, -rc.top, None);
    let _ = BitBlt(mem, rc.left, rc.top, pw, ph, s.dim.dc, rc.left, rc.top, SRCCOPY);

    let ov = &st.ov;
    let full = Rect::new(0, 0, s.rect.w, s.rect.h);
    if let Some(h) = ov.highlight() {
        let l = local(&h, s);
        let vis = l.intersect(&full);
        if !vis.is_empty() {
            let _ = BitBlt(mem, vis.x, vis.y, vis.w, vis.h, s.bright.dc, vis.x, vis.y, SRCCOPY);
        }
        outline(mem, &l, s.scale);
        let show_label = ov.dragging || matches!(ov.mode, Mode::Window | Mode::Screen | Mode::Scroll);
        if show_label {
            label(mem, s, &h);
        }
    }
    if ov.lasso.len() >= 2 {
        let pts: Vec<POINT> = ov.lasso.iter().map(|&(x, y)| POINT { x: x - s.rect.x, y: y - s.rect.y }).collect();
        let wide = px(2, s.scale).max(2);
        for (pen_w, color) in [(wide + 2, INK), (wide, WHITE)] {
            let pen = CreatePen(PS_SOLID, pen_w, color);
            let op = SelectObject(mem, pen);
            let _ = Polyline(mem, &pts);
            SelectObject(mem, op);
            let _ = DeleteObject(pen);
        }
    }
    if idx == ov.home {
        toolbar(mem, st, s);
    }

    let _ = BitBlt(hdc, rc.left, rc.top, pw, ph, mem, rc.left, rc.top, SRCCOPY);
    SelectObject(mem, old);
    let _ = DeleteObject(bmp);
    let _ = DeleteDC(mem);
}

/// A crisp white outline with a dark edge outside it, readable on any background.
unsafe fn outline(dc: HDC, r: &Rect, scale: f64) {
    let w = px(1, scale).max(1);
    let nb = SelectObject(dc, GetStockObject(NULL_BRUSH));
    for (inset, color) in [(-w, INK), (0, WHITE)] {
        let pen = CreatePen(PS_SOLID, w, color);
        let op = SelectObject(dc, pen);
        let _ = Rectangle(dc, r.x + inset, r.y + inset, r.right() - inset, r.bottom() - inset);
        SelectObject(dc, op);
        let _ = DeleteObject(pen);
    }
    SelectObject(dc, nb);
}

unsafe fn round_fill(dc: HDC, r: &Rect, radius: i32, fill: COLORREF, edge: Option<COLORREF>) {
    let brush = CreateSolidBrush(fill);
    let pen = CreatePen(PS_SOLID, 1, edge.unwrap_or(fill));
    let ob = SelectObject(dc, brush);
    let op = SelectObject(dc, pen);
    let _ = RoundRect(dc, r.x, r.y, r.right(), r.bottom(), radius, radius);
    SelectObject(dc, ob);
    SelectObject(dc, op);
    let _ = DeleteObject(brush);
    let _ = DeleteObject(pen);
}

unsafe fn text(dc: HDC, font: HFONT, color: COLORREF, s: &str, r: &Rect) {
    let mut buf: Vec<u16> = s.encode_utf16().collect();
    if buf.is_empty() {
        return;
    }
    let of = SelectObject(dc, font);
    SetBkMode(dc, TRANSPARENT);
    SetTextColor(dc, color);
    let mut rc = RECT { left: r.x, top: r.y, right: r.right(), bottom: r.bottom() };
    DrawTextW(dc, &mut buf, &mut rc, DT_CENTER | DT_VCENTER | DT_SINGLELINE | DT_NOPREFIX);
    SelectObject(dc, of);
}

/// "W × H" in a small pill above the selection's top-left corner (inside it at the top edge).
unsafe fn label(dc: HDC, s: &Surface, h: &Rect) {
    let l = local(h, s);
    let (w, ht, gap) = (px(96, s.scale), px(24, s.scale), px(6, s.scale));
    let mut r = Rect::new(l.x, l.y - ht - gap, w, ht);
    if r.y < 0 {
        r.y = l.y + gap;
        r.x = l.x + gap;
    }
    r.x = r.x.clamp(0, (s.rect.w - w).max(0));
    if !Rect::new(0, 0, s.rect.w, s.rect.h).contains(r.x + 1, r.y + 1) {
        return;
    }
    round_fill(dc, &r, px(8, s.scale), PILL_BG, None);
    text(dc, s.small, TEXT, &size_label(h), &r);
}

unsafe fn toolbar(dc: HDC, st: &State, s: &Surface) {
    let ov = &st.ov;
    let bar = local(&ov.toolbar_rect(), s);
    round_fill(dc, &bar, px(12, s.scale), BAR_BG, Some(BAR_EDGE));
    let items = ov.toolbar();
    for (i, (b, r)) in items.iter().enumerate() {
        let l = local(r, s);
        let on = *b == Button::Mode(ov.mode);
        let hot = ov.hot == Some(*b);
        if on {
            round_fill(dc, &l, px(8, s.scale), BTN_ON, None);
            let bw = l.w * 2 / 5;
            let bar_h = px(3, s.scale).max(2);
            round_fill(dc, &Rect::new(l.x + (l.w - bw) / 2, l.bottom() - bar_h - px(3, s.scale), bw, bar_h), bar_h, ACCENT, None);
        } else if hot {
            round_fill(dc, &l, px(8, s.scale), BTN_HOT, None);
        }
        match b {
            Button::Mode(m) => text(dc, s.font, if on { TEXT } else { TEXT_DIM }, m.label(), &l),
            Button::Close => text(dc, st.glyphs, TEXT, "\u{E711}", &l),
        }
        // Thin separators: after Snipping Tool's four modes, and before ✕.
        if i == 3 || i + 2 == items.len() {
            if let Some((_, next)) = items.get(i + 1) {
                let n = local(next, s);
                let x = (l.right() + n.x) / 2;
                let pen = CreatePen(PS_SOLID, 1, BAR_EDGE);
                let op = SelectObject(dc, pen);
                let pts = [POINT { x, y: l.y + px(8, s.scale) }, POINT { x, y: l.bottom() - px(8, s.scale) }];
                let _ = Polyline(dc, &pts);
                SelectObject(dc, op);
                let _ = DeleteObject(pen);
            }
        }
    }
    let hint = local(&ov.hint_rect(), s);
    round_fill(dc, &hint, px(10, s.scale), PILL_BG, None);
    text(dc, s.small, TEXT_DIM, ov.mode.hint(), &hint);
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc;
    use windows::Win32::System::Threading::GetCurrentThreadId;
    use windows::Win32::UI::WindowsAndMessaging::{FindWindowExW, GetWindowRect, GetWindowThreadProcessId, IsWindowVisible, PostMessageW};

    fn lp(x: i32, y: i32) -> LPARAM {
        LPARAM((((y as u16 as u32) << 16) | (x as u16 as u32)) as isize)
    }

    /// Opens a real overlay on its own thread over two made-up displays (100 % and 150 %), sends
    /// it `input` as window messages and returns what it answered, failing if it ever stops
    /// answering. Real windows and a real message loop; only the pointer is simulated.
    fn drive(mode: Mode, input: impl FnOnce(HWND, HWND)) -> Result<Option<Pick>, String> {
        let mons = vec![
            Monitor { id: "a".into(), rect: Rect::new(0, 0, 800, 600), scale: 1.0, primary: true },
            Monitor { id: "b".into(), rect: Rect::new(800, -50, 900, 700), scale: 1.5, primary: false },
        ];
        let frame = Img { w: 1700, h: 700, px: vec![128; 1700 * 700 * 4] };
        let (tid_tx, tid_rx) = mpsc::channel();
        let (tx, rx) = mpsc::channel();
        std::thread::spawn(move || {
            let _ = tid_tx.send(unsafe { GetCurrentThreadId() });
            let targets = vec![Target { hwnd: 77, rect: Rect::new(820, 0, 400, 300) }];
            let _ = tx.send(run(&frame, (0, -50), &mons, targets, mode));
        });
        let tid = tid_rx.recv_timeout(Duration::from_secs(5)).expect("overlay thread started");
        // Wait for both displays' windows.
        let started = Instant::now();
        let mut found: Vec<(HWND, i32)> = Vec::new();
        while found.len() < 2 {
            assert!(started.elapsed() < Duration::from_secs(10), "the overlay windows never appeared");
            std::thread::sleep(Duration::from_millis(20));
            found.clear();
            let mut after = HWND::default();
            unsafe {
                while let Ok(h) = FindWindowExW(None, after, CLASS, PCWSTR::null()) {
                    if h.0.is_null() {
                        break;
                    }
                    // Only once shown: the overlay takes input from then on (as a person sees it).
                    if GetWindowThreadProcessId(h, None) == tid && IsWindowVisible(h).as_bool() {
                        let mut r = RECT::default();
                        let _ = GetWindowRect(h, &mut r);
                        found.push((h, r.left));
                    }
                    after = h;
                }
            }
        }
        found.sort_by_key(|(_, x)| *x);
        input(found[0].0, found[1].0);
        rx.recv_timeout(Duration::from_secs(10)).expect("the overlay stopped answering")
    }

    #[test]
    fn the_native_overlay_snips_across_displays_and_always_gets_out() {
        unsafe {
            // A drag from the 100 % display onto the 150 % one: the windows keep exact physical pixels.
            let got = drive(Mode::Rect, |a, _| {
                let _ = PostMessageW(a, WM_LBUTTONDOWN, WPARAM(1), lp(100, 100));
                let _ = PostMessageW(a, WM_MOUSEMOVE, WPARAM(1), lp(500, 200));
                let _ = PostMessageW(a, WM_MOUSEMOVE, WPARAM(1), lp(900, 300));
                let _ = PostMessageW(a, WM_LBUTTONUP, WPARAM(0), lp(900, 300));
            });
            assert_eq!(got, Ok(Some(Pick::Region(Rect::new(100, 100, 801, 201)))));

            // Window mode on the second display (its own client coordinates).
            let got = drive(Mode::Window, |_, b| {
                let _ = PostMessageW(b, WM_MOUSEMOVE, WPARAM(0), lp(100, 100));
                let _ = PostMessageW(b, WM_LBUTTONDOWN, WPARAM(1), lp(100, 100));
                let _ = PostMessageW(b, WM_LBUTTONUP, WPARAM(0), lp(100, 100));
            });
            assert_eq!(got, Ok(Some(Pick::Window { hwnd: 77, rect: Rect::new(820, 0, 400, 300) })));

            // Esc mid-drag, a right-click, and closing the window all cancel.
            let got = drive(Mode::Rect, |a, _| {
                let _ = PostMessageW(a, WM_LBUTTONDOWN, WPARAM(1), lp(100, 100));
                let _ = PostMessageW(a, WM_MOUSEMOVE, WPARAM(1), lp(300, 300));
                let _ = PostMessageW(a, WM_KEYDOWN, WPARAM(VK_ESCAPE.0 as usize), LPARAM(0));
            });
            assert_eq!(got, Ok(None));
            let got = drive(Mode::Freeform, |_, b| {
                let _ = PostMessageW(b, WM_RBUTTONUP, WPARAM(0), lp(10, 10));
            });
            assert_eq!(got, Ok(None));
            let got = drive(Mode::Screen, |_, b| {
                let _ = PostMessageW(b, WM_CLOSE, WPARAM(0), LPARAM(0));
            });
            assert_eq!(got, Ok(None));

            // Enter in Full screen takes every display.
            let got = drive(Mode::Screen, |a, _| {
                let _ = PostMessageW(a, WM_KEYDOWN, WPARAM(VK_RETURN.0 as usize), LPARAM(0));
            });
            assert_eq!(got, Ok(Some(Pick::AllScreens(Rect::new(0, -50, 1700, 700)))));
        }
    }

    #[test]
    fn surfaces_copy_their_display_and_dim_it() {
        // A 4×2 frame at (-2, 0): left half red, right half white.
        let mut px = Vec::new();
        for _y in 0..2 {
            for x in 0..4 {
                px.extend_from_slice(if x < 2 { &[200, 0, 0, 255] } else { &[255, 255, 255, 255] });
            }
        }
        let frame = Img { w: 4, h: 2, px };
        // The display is the right half plus one column past the frame.
        let r = Rect::new(0, 0, 3, 2);
        let mut bright = vec![0u8; 3 * 2 * 4];
        let mut dim = vec![0u8; 3 * 2 * 4];
        fill_surface(&frame, (-2, 0), &r, &mut bright, &mut dim);
        assert_eq!(&bright[0..4], &[255, 255, 255, 255], "BGRA white");
        assert_eq!(&bright[8..12], &[0, 0, 0, 0], "outside the frame stays black");
        assert!(dim[0] < 128 && dim[0] > 100);
    }
}
