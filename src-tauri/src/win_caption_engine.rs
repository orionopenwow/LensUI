#![cfg(windows)]

use std::cell::RefCell;
use std::collections::{HashMap, HashSet};
use std::sync::atomic::{AtomicBool, AtomicI32, AtomicIsize, Ordering};
use std::thread;
use windows::core::PCWSTR;
use windows::Win32::Foundation::{BOOL, COLORREF, HWND, LPARAM, LRESULT, POINT, RECT, SIZE, WPARAM};
use windows::Win32::Graphics::Dwm::{
    DwmGetWindowAttribute, DWMWA_CAPTION_BUTTON_BOUNDS, DWMWA_CLOAKED, DWMWA_EXTENDED_FRAME_BOUNDS,
};
use windows::Win32::Graphics::Gdi::{
    BitBlt, CreateCompatibleDC, CreateDIBSection, DeleteDC, DeleteObject, GetDC, GetMonitorInfoW,
    ClientToScreen, MonitorFromWindow, ReleaseDC, SelectObject, AC_SRC_ALPHA, AC_SRC_OVER, BITMAPINFO,
    BITMAPINFOHEADER, BI_RGB, BLENDFUNCTION, DIB_RGB_COLORS, MONITORINFO,
    MONITOR_DEFAULTTONEAREST, SRCCOPY,
};
use windows::Win32::Storage::Xps::{PrintWindow, PRINT_WINDOW_FLAGS};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::System::Threading::{
    OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
};
use windows::Win32::UI::Accessibility::{SetWinEventHook, UnhookWinEvent, HWINEVENTHOOK};
use windows::Win32::UI::HiDpi::GetDpiForWindow;
use windows::Win32::UI::Input::KeyboardAndMouse::{keybd_event, ReleaseCapture, SetCapture, TrackMouseEvent, KEYBD_EVENT_FLAGS, KEYEVENTF_KEYUP, TME_LEAVE, TRACKMOUSEEVENT};
use windows::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, GetClassNameW, DestroyWindow, DispatchMessageW, EnumWindows, GetAncestor,
    GetMessageW, GetWindow, GetWindowLongW, GetWindowRect, GetWindowThreadProcessId, IsIconic,
    IsWindow, IsWindowVisible, IsZoomed, LoadCursorW, PostMessageW, RegisterClassW, SetCursor,
    GetForegroundWindow, KillTimer, SendMessageTimeoutW, SetTimer, SetWindowPos, ShowWindow, TranslateMessage,
    SMTO_ABORTIFHUNG, SW_HIDE, WM_NCHITTEST, UpdateLayeredWindow, WindowFromPoint, CS_HREDRAW,
    CS_VREDRAW, EVENT_OBJECT_DESTROY, EVENT_OBJECT_HIDE, EVENT_OBJECT_LOCATIONCHANGE,
    EVENT_OBJECT_SHOW, EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_MINIMIZEEND,
    EVENT_SYSTEM_MINIMIZESTART, EVENT_SYSTEM_MOVESIZEEND, GA_ROOT, GWL_EXSTYLE,
    GW_HWNDPREV, GW_OWNER, HWND_MESSAGE, HWND_TOP, HWND_TOPMOST, IDC_ARROW, IDC_HAND, MSG,
    OBJID_WINDOW, SC_CLOSE, SC_MAXIMIZE, SC_MINIMIZE, SC_RESTORE, SWP_NOACTIVATE,
    SWP_NOSENDCHANGING, SWP_NOSIZE, SWP_NOZORDER, SWP_SHOWWINDOW, ULW_ALPHA, WINEVENT_OUTOFCONTEXT,
    WINEVENT_SKIPOWNPROCESS, WM_LBUTTONDOWN, WM_LBUTTONUP, WM_MOUSEMOVE, WM_RBUTTONUP, GetCursorPos, WM_SETCURSOR, WM_SYSCOMMAND, WM_TIMER,
    WM_USER, WNDCLASSW, WS_EX_LAYERED, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW,
    WS_EX_TOPMOST, WS_POPUP,
};

const WM_MOUSELEAVE: u32 = 0x02A3;
const WM_APP_SYNC: u32 = WM_USER + 42;
const WM_NULL_MSG: u32 = 0x0000;
/// `PrintWindow` flag: the window as Windows composes it (GPU content included).
const PW_RENDERFULLCONTENT: u32 = 2;
const MAX_POOL_SLOTS: usize = 12;

use crate::caption_paint::{self as paint, BASE_H};
use crate::caption_paint::{order_code, side_code, slot_buttons, style_code, ORDER_YGR, SIDE_LEFT, SIDE_RIGHT, STYLE_CLASSIC};
use crate::caption_known::{self as known, Source};
use crate::caption_rules;

static ENGINE_RUNNING: AtomicBool = AtomicBool::new(false);
static ENGINE_ENABLED: AtomicBool = AtomicBool::new(true);
/// `windowControls.customTitleBars`: also guess the colour of title bars apps draw themselves.
static CUSTOM_OPT_IN: AtomicBool = AtomicBool::new(false);
/// Button order (caption_paint::ORDER_*): Windows' own minimise, maximise, close by default.
static ORDER: std::sync::atomic::AtomicU8 = std::sync::atomic::AtomicU8::new(ORDER_YGR);
/// Button look (caption_paint::STYLE_*), `windowControls.style`.
static STYLE: std::sync::atomic::AtomicU8 = std::sync::atomic::AtomicU8::new(STYLE_CLASSIC);
/// Which side the buttons sit on (caption_paint::SIDE_*), `windowControls.position`.
static SIDE: std::sync::atomic::AtomicU8 = std::sync::atomic::AtomicU8::new(SIDE_RIGHT);
/// Apps the person excluded (`windowControls.excludedProcesses`), cleaned by `caption_rules`.
static EXCLUDED: std::sync::RwLock<Vec<String>> = std::sync::RwLock::new(Vec::new());

/// How long after a change (a new window, activation, a move, a theme or setting change) its
/// title-bar colour keeps being re-read. DWM fades the caption between its active and inactive
/// colours, apps paint their caption after they first show, and Lens's own frame restyle runs on
/// a debounced worker, so a single read at the moment of the event can catch an in-between
/// colour (the "new windows don't blend" report). Reading again on every timer tick inside this
/// window lets the overlay follow the caption until it settles.
const SETTLE_AFTER_EVENT_MS: u64 = 1_400;
const SETTLE_AFTER_CONFIG_MS: u64 = 2_500;

fn now_ms() -> u64 {
    static START: std::sync::OnceLock<std::time::Instant> = std::sync::OnceLock::new();
    START.get_or_init(std::time::Instant::now).elapsed().as_millis() as u64
}

static CORNER_RADIUS_PX: AtomicI32 = AtomicI32::new(8);

const VK_LWIN_CODE: u8 = 0x5B;
const VK_Z_CODE: u8 = 0x5A;

/// After a window changes size (a maximise, snap, restore or an interactive resize), its overlay
/// stays hidden until this long after the last size change, then reappears once its caption
/// colour has settled — so it never trails a window that is still animating or being dragged.
const RESIZE_QUIET_MS: u64 = 260;
/// How long after hiding an overlay the screen is trusted not to show it any more (a few frames).
const HIDDEN_SETTLE_MS: u64 = 60;
/// Events from other apps arrive in bursts (a window being dragged, an app laying out its
/// children); they ask for one sync, posted behind the events already queued, not one sync each.
/// A posted message, not a timer: WM_TIMER is only delivered once the queue is empty, so under a
/// steady stream of events a timer never fired and the overlays fell behind their windows (the
/// dots flickered as windows were raised over them and native buttons showed through).
const WM_APP_SYNC_SOON: u32 = WM_USER + 43;
const EVENT_OBJECT_CLOAKED: u32 = 0x8017;
const EVENT_OBJECT_UNCLOAKED: u32 = 0x8018;
static SYNC_PENDING: AtomicBool = AtomicBool::new(false);
/// Hovering the green (maximise) dot this long opens Windows' snap layouts (Win+Z), the way the
/// native maximise button does on Windows 11.
const SNAP_HOVER_MS: u32 = 650;
const SNAP_TIMER_ID: usize = 7;
/// Hold to size (docs/plans/window-size-flyout.md): holding the green dot this long opens the
/// size flyout instead of maximising.
const HOLD_TIMER_ID: usize = 8;
/// `windowControls.holdToSize`: off by default until it has passed a real PC.
static HOLD_ENABLED: AtomicBool = AtomicBool::new(false);

/// Asks the window what is at a screen point (`WM_NCHITTEST`), giving up at once if it is hung.
unsafe fn nc_hit(hwnd: HWND, x: i32, y: i32) -> u32 {
    let mut res: usize = 0;
    let lp = (((y as i16 as u16 as u32) << 16) | (x as i16 as u16 as u32)) as i32 as isize;
    let ok = SendMessageTimeoutW(hwnd, WM_NCHITTEST, WPARAM(0), LPARAM(lp), SMTO_ABORTIFHUNG, 40, Some(&mut res));
    if ok.0 == 0 {
        0
    } else {
        res as u32
    }
}
static MANAGER_HWND: AtomicIsize = AtomicIsize::new(0);

#[derive(Clone, Copy)]
struct CaptionSlot {
    overlay: HWND,
    x: i32,
    y: i32,
    w: i32,
    h: i32,
    /// Median title-bar colour (0x00RRGGBB), kept for comparisons; the per-row colours are in ROWS.
    bg_rgb: u32,
    hovered: bool,
    is_topmost: bool,
    order: u8,
    corner_r: i32,
    created_ms: u64,
    /// Re-read the title-bar colour on every tick until then.
    settle_until_ms: u64,
    /// The overlay has been shown (a new one waits for a stable read).
    shown: bool,
    /// The target window's size when last placed; a change means a maximise, snap or resize.
    tw: i32,
    th: i32,
    /// Hidden while the target is still changing size, until then.
    quiet_until_ms: u64,
    style: u8,
    /// SIDE_LEFT only where the window's title bar has room on the left; otherwise SIDE_RIGHT.
    side: u8,
    /// On the left only: the patch over the native buttons at the right end (null otherwise).
    cover: HWND,
    /// Plain title bar added on the outer side to cover native buttons wider than the standard
    /// three (`caption_paint::pad_for`); `w` includes it.
    pad: i32,
    /// When the overlay was last hidden. The screen keeps showing it for a frame or so after
    /// that, so the area under it only counts as the truth once this is a little in the past.
    hidden_ms: u64,
    /// Pixels the overlay keeps clear of the window's top and outer edge so the window's own
    /// 1 px border shows (known colour, not maximised); 0 otherwise.
    inset: i32,
}

thread_local! {
    static SLOTS: RefCell<HashMap<isize, CaptionSlot>> = RefCell::new(HashMap::new());
    static OVERLAY_TO_TARGET: RefCell<HashMap<isize, isize>> = RefCell::new(HashMap::new());
    static CLASS_NAME_W: RefCell<Vec<u16>> = const { RefCell::new(Vec::new()) };
    /// One title-bar colour per overlay row, per target window.
    static ROWS: RefCell<HashMap<isize, Vec<u32>>> = RefCell::new(HashMap::new());
    /// Round-robin cursor: one settled window is re-read per tick, so a caption that changes
    /// later (a theme switch, an app repainting) is caught within a few seconds.
    static RR: std::cell::Cell<usize> = const { std::cell::Cell::new(0) };
    /// The native caption buttons' size per window, keyed by the window's size and DPI (probing
    /// asks the window a few dozen questions, so it runs once per size, not on every tick).
    static PROBES: RefCell<HashMap<isize, (i32, i32, u32, Option<(i32, i32)>)>> = RefCell::new(HashMap::new());
    /// Which slot (0..3) the pointer is over, per overlay, for the snap-layouts hover.
    static HOVER_SLOT: RefCell<HashMap<isize, usize>> = RefCell::new(HashMap::new());
    /// Whether the left end of a window's title bar is free, keyed like PROBES (size and DPI).
    static LEFT_FREE: RefCell<HashMap<isize, (i32, i32, u32, bool)>> = RefCell::new(HashMap::new());
    /// The patches that hide native buttons (they take no clicks and show no buttons).
    static COVERS: RefCell<HashSet<isize>> = RefCell::new(HashSet::new());
    /// A press on the green dot that may become a hold, per overlay.
    static PRESSES: RefCell<HashMap<isize, crate::size_flyout::Press>> = RefCell::new(HashMap::new());
    /// Per app-drawn title bar: the rows from the last trusted window picture (`None` after an
    /// untrusted one), when it was taken, and the screen beside the dots at that moment (a change
    /// there takes a new picture at once).
    static PICS: RefCell<HashMap<isize, (Option<Vec<u32>>, u64, Vec<Vec<Option<u32>>>)>> = RefCell::new(HashMap::new());
    /// Per window: the screen check of the colour Lens set (`caption_known::Check`), and the
    /// window size it was made at (a resize starts it afresh).
    static CHECKS: RefCell<HashMap<isize, (known::Check, i32, i32, u32)>> = RefCell::new(HashMap::new());
}

/// Is the overlay-client x over the green (maximise) dot of `slot`?
fn on_green(slot: &CaptionSlot, x: i32) -> bool {
    if x < 0 || x >= slot.w {
        return false;
    }
    slot_buttons(ORDER.load(Ordering::Relaxed))[paint::slot_at_padded(slot.w, slot.pad, x, slot.side)] == 0
}

/// Opens the size flyout for the window behind `overlay`, at the pointer.
unsafe fn open_size_flyout(overlay: HWND) {
    let Some(key) = OVERLAY_TO_TARGET.with(|m| m.borrow().get(&(overlay.0 as isize)).copied()) else { return };
    let mut pt = POINT::default();
    let _ = GetCursorPos(&mut pt);
    crate::commands::size_flyout::request(key, pt.x, pt.y);
}

/// Windows' own snap layouts (Win+Z) for `hwnd`, which must be in front first.
pub fn open_windows_snap(hwnd: isize) {
    unsafe {
        crate::win_windows::focus_window(hwnd);
        std::thread::sleep(std::time::Duration::from_millis(60));
        if GetForegroundWindow().0 as isize == hwnd {
            keybd_event(VK_LWIN_CODE, 0, KEYBD_EVENT_FLAGS(0), 0);
            keybd_event(VK_Z_CODE, 0, KEYBD_EVENT_FLAGS(0), 0);
            keybd_event(VK_Z_CODE, 0, KEYEVENTF_KEYUP, 0);
            keybd_event(VK_LWIN_CODE, 0, KEYEVENTF_KEYUP, 0);
        }
    }
}

/// Everything the engine takes from settings: `windowControls` (on/off, order, style, side and
/// the per-app exclusion list) and the theme's corner radius.
pub fn set_caption_engine_config(controls: &crate::config::WindowControlsConfig, border_radius: u32) {
    ENGINE_ENABLED.store(controls.enabled, Ordering::SeqCst);
    HOLD_ENABLED.store(controls.hold_to_size, Ordering::SeqCst);
    CUSTOM_OPT_IN.store(controls.custom_title_bars, Ordering::SeqCst);
    ORDER.store(order_code(&controls.order), Ordering::SeqCst);
    STYLE.store(style_code(&controls.style), Ordering::SeqCst);
    SIDE.store(side_code(&controls.position), Ordering::SeqCst);
    *EXCLUDED.write().unwrap_or_else(|e| e.into_inner()) = caption_rules::clean_exclusions(&controls.excluded_processes);
    // Match Windows 11 DWM hardware corner radii: 0px (square), 4px (small), 8px (standard)
    let dwm_r = if border_radius <= 2 {
        0
    } else if border_radius <= 6 {
        4
    } else {
        8
    };
    CORNER_RADIUS_PX.store(dwm_r, Ordering::SeqCst);
    let mgr = MANAGER_HWND.load(Ordering::SeqCst);
    if mgr != 0 {
        unsafe {
            let _ = PostMessageW(HWND(mgr as *mut _), WM_APP_SYNC, WPARAM(0), LPARAM(0));
        }
    }
}

/// The window's process as a lower-cased full path ("lens-ui.exe" for Lens itself, empty when
/// Windows will not say). The whole path is matched against the protected lists, so a game is
/// recognised by its folder as well as its file name.
fn get_process_path_lower(hwnd: HWND) -> String {
    unsafe {
        let mut pid = 0u32;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        if pid == std::process::id() || pid == 0 {
            return "lens-ui.exe".into();
        }
        let Ok(handle) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) else {
            return String::new();
        };
        let mut buf = [0u16; 512];
        let mut len = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(
            handle,
            PROCESS_NAME_WIN32,
            windows::core::PWSTR(buf.as_mut_ptr()),
            &mut len,
        )
        .is_ok();
        let _ = windows::Win32::Foundation::CloseHandle(handle);
        if !ok {
            return String::new();
        }
        String::from_utf16_lossy(&buf[..len as usize]).to_lowercase()
    }
}

/// Whether Lens must leave this window alone (AGENTS.md §3.4): one shared decision,
/// `caption_rules::skip_reason`, over the shared protected lists in `win_rules`, the person's
/// exclusion list and their "leave alone" window rules. No names are listed here.
fn skip_reason(path_lower: &str, fullscreen: bool) -> Option<caption_rules::Skip> {
    let excluded = EXCLUDED.read().unwrap_or_else(|e| e.into_inner());
    let rule_excluded = !path_lower.is_empty() && crate::win_rules::resolve_for_path(path_lower).exclude;
    caption_rules::skip_reason(path_lower, &excluded, rule_excluded, fullscreen)
}

unsafe fn is_cloaked(hwnd: HWND) -> bool {
    let mut cloaked: u32 = 0;
    DwmGetWindowAttribute(
        hwnd,
        DWMWA_CLOAKED,
        &mut cloaked as *mut u32 as *mut _,
        std::mem::size_of::<u32>() as u32,
    )
    .is_ok()
        && cloaked != 0
}

/// One screen capture of a rectangle, as 0x00RRGGBB pixels row by row (`None` if it failed).
unsafe fn capture(x: i32, y: i32, w: i32, h: i32) -> Option<Vec<u32>> {
    if w <= 0 || h <= 0 {
        return None;
    }
    let screen_dc = GetDC(None);
    if screen_dc.is_invalid() {
        return None;
    }
    let mem_dc = CreateCompatibleDC(screen_dc);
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
    let mut bits_ptr: *mut core::ffi::c_void = std::ptr::null_mut();
    let mut block = None;
    if let Ok(hbmp) = CreateDIBSection(mem_dc, &bmi, DIB_RGB_COLORS, &mut bits_ptr, None, 0) {
        if !bits_ptr.is_null() {
            let old = SelectObject(mem_dc, hbmp);
            if BitBlt(mem_dc, 0, 0, w, h, screen_dc, x, y, SRCCOPY).is_ok() {
                // 32-bit DIB pixels are B, G, R, X bytes: as a little-endian u32 that is 0x00RRGGBB.
                block = Some(std::slice::from_raw_parts(bits_ptr as *const u32, (w * h) as usize).iter().map(|c| c & 0x00FF_FFFF).collect());
            }
            SelectObject(mem_dc, old);
        }
        let _ = DeleteObject(hbmp);
    }
    let _ = DeleteDC(mem_dc);
    let _ = ReleaseDC(None, screen_dc);
    block
}

/// Whether the screen pixel belongs to `target` (not a window stacked in front, not an overlay).
unsafe fn owns(target: HWND, x: i32, y: i32) -> bool {
    let hit = WindowFromPoint(POINT { x, y });
    !hit.0.is_null() && (hit == target || GetAncestor(hit, GA_ROOT) == target)
}

/// The title bar beside the overlay on screen: up to four strips on its outer side, middle rows
/// of the caption, as medians (`None` where another window covers a strip).
struct StripRead {
    /// Each strip's first screen column.
    xs: Vec<i32>,
    cols: i32,
    /// Overlay rows read, `y0..y0 + rows.len()`.
    y0: i32,
    rows: Vec<Vec<Option<u32>>>,
}

unsafe fn screen_strips(target: &EnumTarget, ov_x: i32, ov_y: i32) -> Option<StripRead> {
    let (w, h, pad, side) = (target.cap_w, target.cap_h.max(1), target.pad, target.side);
    let base_w = w - pad;
    let (_, cols) = paint::sample_strip(base_w);
    let room = if side == SIDE_LEFT { (target.rect.right - w) - (ov_x + w) } else { ov_x - target.rect.left };
    let mut strips = paint::candidate_strips(base_w, room);
    strips.truncate(4);
    let far = strips.last()? + cols;
    let bx0 = if side == SIDE_LEFT { ov_x + w } else { ov_x - far };
    let block = capture(bx0, ov_y, far, h)?;
    let xs: Vec<i32> = strips.iter().map(|&d| if side == SIDE_LEFT { ov_x + w + d } else { ov_x - d - cols }).collect();
    let mid_y = ov_y + h / 2;
    let owned: Vec<bool> = xs.iter().map(|&x| owns(target.hwnd, x + cols / 2, mid_y)).collect();
    let (y0, y1) = (h * 3 / 10, (h * 7 / 10).max(h * 3 / 10 + 1).min(h));
    let rows = (y0..y1)
        .map(|y| {
            xs.iter()
                .zip(&owned)
                .map(|(&x, &mine)| if mine { paint::row_median(&block, far as usize, y as usize, (x - bx0) as usize, cols as usize) } else { None })
                .collect()
        })
        .collect();
    Some(StripRead { xs, cols, y0, rows })
}

/// Checks the colour Lens set against the screen beside the overlay. Never paints anything;
/// `caption_known::judge` decides.
unsafe fn check_known(target: &EnumTarget, ov_x: i32, ov_y: i32, colour: u32) -> known::Seen {
    match screen_strips(target, ov_x, ov_y) {
        Some(read) => known::judge(colour, &read.rows),
        None => known::Seen::Unknown,
    }
}

/// What a window picture gave.
enum Picture {
    /// The title bar's colour on every overlay row, confirmed against the screen.
    Rows(Vec<u32>),
    /// The picture can't be trusted (not plain under the dots, or it disagrees with the screen).
    Unreliable,
    /// The app didn't answer in time or the picture failed: try again later.
    Busy,
}

/// Reads an app-drawn title bar from a picture of just that window (`PrintWindow` with
/// `PW_RENDERFULLCONTENT`), so neither Lens's dots nor anything else on screen is in it, and
/// checks it against the screen beside the dots (`caption_known::picture_rows`,
/// `caption_known::picture_agrees`).
unsafe fn picture_read(target: &EnumTarget, ov_x: i32, ov_y: i32) -> Picture {
    let hwnd = target.hwnd;
    // A hung app would hold this thread inside PrintWindow: ask it first, with a short timeout.
    let mut res = 0usize;
    if SendMessageTimeoutW(hwnd, WM_NULL_MSG, WPARAM(0), LPARAM(0), SMTO_ABORTIFHUNG, 60, Some(&mut res)).0 == 0 {
        return Picture::Busy;
    }
    let mut wr = RECT::default();
    if GetWindowRect(hwnd, &mut wr).is_err() {
        return Picture::Busy;
    }
    let (pw, ph) = (wr.right - wr.left, wr.bottom - wr.top);
    if pw <= 0 || ph <= 0 || pw > 10_000 || ph > 10_000 {
        return Picture::Busy;
    }
    let screen_dc = GetDC(None);
    if screen_dc.is_invalid() {
        return Picture::Busy;
    }
    let mem_dc = CreateCompatibleDC(screen_dc);
    let bmi = BITMAPINFO {
        bmiHeader: BITMAPINFOHEADER {
            biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
            biWidth: pw,
            biHeight: -ph,
            biPlanes: 1,
            biBitCount: 32,
            biCompression: BI_RGB.0,
            ..Default::default()
        },
        ..Default::default()
    };
    let mut bits: *mut core::ffi::c_void = std::ptr::null_mut();
    let mut pic: Option<Vec<u32>> = None;
    if let Ok(hbmp) = CreateDIBSection(mem_dc, &bmi, DIB_RGB_COLORS, &mut bits, None, 0) {
        if !bits.is_null() {
            let old = SelectObject(mem_dc, hbmp);
            if PrintWindow(hwnd, mem_dc, PRINT_WINDOW_FLAGS(PW_RENDERFULLCONTENT)).as_bool() {
                pic = Some(std::slice::from_raw_parts(bits as *const u32, (pw * ph) as usize).iter().map(|c| c & 0x00FF_FFFF).collect());
            }
            SelectObject(mem_dc, old);
        }
        let _ = DeleteObject(hbmp);
    }
    let _ = DeleteDC(mem_dc);
    let _ = ReleaseDC(None, screen_dc);
    let Some(pic) = pic else { return Picture::Busy };

    // The picture must show what the screen shows beside the dots.
    if let Some(read) = screen_strips(target, ov_x, ov_y) {
        let in_pic: Vec<Vec<Option<u32>>> = read
            .rows
            .iter()
            .enumerate()
            .map(|(k, row)| {
                let y = ov_y + read.y0 + k as i32 - wr.top;
                read.xs
                    .iter()
                    .zip(row)
                    .map(|(&x, seen)| {
                        let px = x - wr.left;
                        if seen.is_none() || y < 0 || y >= ph || px < 0 || px + read.cols > pw {
                            None
                        } else {
                            paint::row_median(&pic, pw as usize, y as usize, px as usize, read.cols as usize)
                        }
                    })
                    .collect()
            })
            .collect();
        if known::picture_agrees(&in_pic, &read.rows) == known::Seen::Mismatch {
            return Picture::Unreliable;
        }
    }
    match known::picture_rows(&pic, pw as usize, ov_x - wr.left, ov_y - wr.top, target.cap_w, target.cap_h.max(1)) {
        Ok(rows) => Picture::Rows(rows),
        Err(_) => Picture::Unreliable,
    }
}

/// Median of the row colours (for the slot's summary colour and the fallback of the next read).
fn median_rgb(rows: &[u32]) -> u32 {
    if rows.is_empty() {
        return 0x0018_181B;
    }
    rows[rows.len() / 2]
}

/// Paints the overlay from `caption_paint::render`: every non-button pixel is the title bar's own
/// colour on that row, so it blends by construction (tested in caption_paint).
#[allow(clippy::too_many_arguments)]
unsafe fn paint_layered_caption(hwnd: HWND, dst_x: i32, dst_y: i32, w: i32, pad: i32, h: i32, rows: &[u32], hovered: bool, order: u8, style: u8, side: u8) {
    let corner_r = (CORNER_RADIUS_PX.load(Ordering::Relaxed) as f32) * paint::scale_for(w - pad);
    let src = paint::render_padded(w - pad, pad, h, rows, hovered, order, corner_r, style, side);
    blit_layered(hwnd, dst_x, dst_y, w, h, &src);
}

/// Paints the patch that hides the native buttons while Lens's own sit on the left.
unsafe fn paint_layered_cover(hwnd: HWND, dst_x: i32, dst_y: i32, w: i32, pad: i32, h: i32, rows: &[u32]) {
    let corner_r = (CORNER_RADIUS_PX.load(Ordering::Relaxed) as f32) * paint::scale_for(w - pad);
    let src = paint::render_cover_padded(w - pad, pad, h, rows, corner_r);
    blit_layered(hwnd, dst_x, dst_y, w, h, &src);
}

unsafe fn blit_layered(hwnd: HWND, dst_x: i32, dst_y: i32, w: i32, h: i32, src: &[u8]) {
    let screen_dc = GetDC(None);
    let mem_dc = CreateCompatibleDC(screen_dc);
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
    let mut bits_ptr: *mut core::ffi::c_void = std::ptr::null_mut();
    let Ok(hbmp) = CreateDIBSection(mem_dc, &bmi, DIB_RGB_COLORS, &mut bits_ptr, None, 0) else {
        let _ = DeleteDC(mem_dc);
        let _ = ReleaseDC(None, screen_dc);
        return;
    };
    if bits_ptr.is_null() {
        let _ = DeleteObject(hbmp);
        let _ = DeleteDC(mem_dc);
        let _ = ReleaseDC(None, screen_dc);
        return;
    }
    let old = SelectObject(mem_dc, hbmp);
    let dst = std::slice::from_raw_parts_mut(bits_ptr as *mut u8, (w * h * 4) as usize);
    if src.len() >= dst.len() {
        dst.copy_from_slice(&src[..dst.len()]);
    }

    let pt_dst = POINT { x: dst_x, y: dst_y };
    let pt_src = POINT { x: 0, y: 0 };
    let sz = SIZE { cx: w, cy: h };
    let blend = BLENDFUNCTION {
        BlendOp: AC_SRC_OVER as u8,
        BlendFlags: 0,
        SourceConstantAlpha: 255,
        AlphaFormat: AC_SRC_ALPHA as u8,
    };
    let _ = UpdateLayeredWindow(hwnd, screen_dc, Some(&pt_dst), Some(&sz), mem_dc, Some(&pt_src), COLORREF(0), Some(&blend), ULW_ALPHA);

    SelectObject(mem_dc, old);
    let _ = DeleteObject(hbmp);
    let _ = DeleteDC(mem_dc);
    let _ = ReleaseDC(None, screen_dc);
}

fn rows_of(key: isize, h: i32, fallback: u32) -> Vec<u32> {
    ROWS.with(|r| r.borrow().get(&key).cloned()).unwrap_or_else(|| vec![fallback; h.max(1) as usize])
}

struct EnumTarget {
    hwnd: HWND,
    rect: RECT,
    cap_w: i32,
    cap_h: i32,
    is_topmost: bool,
    side: u8,
    /// Part of `cap_w` that is padding over extra-wide native buttons.
    pad: i32,
    /// Where the overlay's colour comes from (`caption_known::source`).
    source: Source,
    /// See `CaptionSlot::inset`.
    inset: i32,
}

unsafe extern "system" fn enum_targets_cb(hwnd: HWND, lparam: LPARAM) -> BOOL {
    // A panic must not cross into Windows (docs/FAILSAFE.md §3).
    crate::failsafe::guard::ffi_guard("caption_engine.enum_targets_cb", BOOL(1), || enum_targets_cb_guarded(hwnd, lparam))
}

unsafe fn enum_targets_cb_guarded(hwnd: HWND, lparam: LPARAM) -> BOOL {
    let targets = &mut *(lparam.0 as *mut Vec<EnumTarget>);
    if targets.len() >= MAX_POOL_SLOTS {
        return BOOL(0);
    }

    if !IsWindowVisible(hwnd).as_bool() || IsIconic(hwnd).as_bool() || is_cloaked(hwnd) {
        return BOOL(1);
    }

    // Skip owned popups/dialogs/tooltips
    if let Ok(owner) = GetWindow(hwnd, GW_OWNER) {
        if !owner.0.is_null() {
            return BOOL(1);
        }
    }

    let ex = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
    if (ex & WS_EX_TOOLWINDOW.0) != 0 || (ex & WS_EX_NOACTIVATE.0) != 0 {
        return BOOL(1);
    }

    // Protected, excluded and "leave alone" apps are decided before Lens asks the window anything.
    let path_lower = get_process_path_lower(hwnd);
    if skip_reason(&path_lower, false).is_some() {
        return BOOL(1);
    }
    let proc_lower = path_lower.rsplit(['\\', '/']).next().unwrap_or("");

    let mut rect = RECT::default();
    if DwmGetWindowAttribute(
        hwnd,
        DWMWA_EXTENDED_FRAME_BOUNDS,
        &mut rect as *mut RECT as *mut _,
        std::mem::size_of::<RECT>() as u32,
    )
    .is_err()
    {
        if GetWindowRect(hwnd, &mut rect).is_err() {
            return BOOL(1);
        }
    }

    if (rect.right - rect.left) < 260 || (rect.bottom - rect.top) < 120 {
        return BOOL(1);
    }

    // Fullscreen games, videos and presentations get no overlay (AGENTS.md §3.4), whether or not
    // the window kept a caption style. A maximised app is not fullscreen (caption_rules).
    {
        let hmon = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
        let mut mi = MONITORINFO {
            cbSize: std::mem::size_of::<MONITORINFO>() as u32,
            ..Default::default()
        };
        if GetMonitorInfoW(hmon, &mut mi).as_bool() {
            let m = mi.rcMonitor;
            let fullscreen = caption_rules::is_fullscreen(
                (rect.left, rect.top, rect.right, rect.bottom),
                (m.left, m.top, m.right, m.bottom),
                IsZoomed(hwnd).as_bool(),
            );
            if fullscreen {
                return BOOL(1);
            }
        }
    }

    let dpi = GetDpiForWindow(hwnd).max(96);
    let (win_w, win_h) = (rect.right - rect.left, rect.bottom - rect.top);
    let key = hwnd.0 as isize;

    // Who draws the title bar decides where the overlay's colour comes from. On a Windows-drawn
    // title bar Lens sets the colour itself and paints exactly that; a title bar the app draws
    // keeps Windows' own buttons unless the person opted in to the guessing overlay.
    let source = {
        let mut origin = POINT { x: 0, y: 0 };
        let mut cls = [0u16; 128];
        let n = GetClassNameW(hwnd, &mut cls).max(0) as usize;
        let class = String::from_utf16_lossy(&cls[..n]);
        let kind = if ClientToScreen(hwnd, &mut origin).as_bool() {
            known::title_bar_kind_for(&class, rect.top, origin.y, dpi)
        } else {
            known::TitleBar::Custom
        };
        let colour = if kind == known::TitleBar::Native { crate::win_dwm_engine::overlay_caption_rgb(hwnd) } else { None };
        let gave_up = CHECKS.with(|c| matches!(c.borrow().get(&key), Some((chk, w, h, d)) if chk.gave_up && *w == win_w && *h == win_h && *d == dpi));
        known::source(kind, colour, CUSTOM_OPT_IN.load(Ordering::Relaxed), gave_up)
    };
    if source == Source::Leave {
        return BOOL(1);
    }
    let cached = PROBES.with(|p| p.borrow().get(&key).copied());
    let probed = match cached {
        Some((w, h, d, r)) if w == win_w && h == win_h && d == dpi => r,
        _ => {
            let r = paint::probe_caption_buttons(|x, y| nc_hit(hwnd, x, y), rect.right, rect.top, dpi as f32 / 96.0);
            PROBES.with(|p| p.borrow_mut().insert(key, (win_w, win_h, dpi, r)));
            r
        }
    };
    // Caption height: Chromium browsers draw their own 38 px tab strip; otherwise DWM's own
    // caption-button bounds when they look like real buttons (this follows maximised windows,
    // whose caption is shorter); otherwise the standard 31 px. Per-row colour sampling keeps the
    // overlay blending even where this height is off by a few pixels.
    let base_h = if proc_lower == "chrome.exe" || proc_lower == "msedge.exe" || proc_lower == "brave.exe" {
        38
    } else {
        let mut b = RECT::default();
        let ok = DwmGetWindowAttribute(
            hwnd,
            DWMWA_CAPTION_BUTTON_BOUNDS,
            &mut b as *mut RECT as *mut _,
            std::mem::size_of::<RECT>() as u32,
        )
        .is_ok();
        if ok {
            paint::base_h_from_button_bounds(b.right - b.left, b.bottom - b.top, dpi).unwrap_or(BASE_H)
        } else {
            BASE_H
        }
    };
    let (base_w, mut cap_h) = paint::overlay_size(dpi, base_h);
    // The window's own answer wins: cover the native buttons' full height, in physical pixels,
    // so no strip of them is left under the dots (tall tab captions, maximised windows), and
    // their full width: buttons wider than the standard three get plain title bar added on the
    // outer side, so no sliver of a native button shows beside the dots. The dots keep the
    // window's scale either way.
    if let Some((_, ph)) = probed {
        cap_h = ph;
    }
    // Known colour on a window that isn't maximised: stay 1 px inside the top and outer edge, so
    // the window's own border (drawn there by Windows) shows instead of a line of caption colour.
    let inset = if matches!(source, Source::Known(_)) && !IsZoomed(hwnd).as_bool() { 1 } else { 0 };
    cap_h = (cap_h - inset).max(1);
    let pad = paint::pad_for(base_w, probed.map(|(pw, _)| pw));
    let cap_w = base_w + pad;
    let is_topmost = (ex & WS_EX_TOPMOST.0) != 0;

    // Buttons on the left only where the title bar's left end is plain caption (asked once per
    // window size); tabs, toolbars and menus there keep the buttons on the right.
    let side = if SIDE.load(Ordering::Relaxed) == SIDE_LEFT {
        let cached = LEFT_FREE.with(|p| p.borrow().get(&key).copied());
        let free = match cached {
            Some((w, h, d, f)) if w == win_w && h == win_h && d == dpi => f,
            _ => {
                let f = paint::left_side_is_free(|x, y| nc_hit(hwnd, x, y), rect.left, rect.top, cap_w, cap_h);
                LEFT_FREE.with(|p| p.borrow_mut().insert(key, (win_w, win_h, dpi, f)));
                f
            }
        };
        if free {
            SIDE_LEFT
        } else {
            SIDE_RIGHT
        }
    } else {
        SIDE_RIGHT
    };

    targets.push(EnumTarget {
        hwnd,
        rect,
        cap_w,
        cap_h,
        is_topmost,
        side,
        pad,
        source,
        inset,
    });
    BOOL(1)
}

unsafe fn create_overlay_window(is_topmost: bool, w: i32, h: i32) -> Option<HWND> {
    let hinst = GetModuleHandleW(None).unwrap_or_default();
    let ex_style = WS_EX_LAYERED
        | WS_EX_TOOLWINDOW
        | WS_EX_NOACTIVATE
        | if is_topmost {
            WS_EX_TOPMOST
        } else {
            windows::Win32::UI::WindowsAndMessaging::WINDOW_EX_STYLE(0)
        };

    CLASS_NAME_W.with(|cn| {
        let name = cn.borrow();
        if name.is_empty() {
            return None;
        }
        CreateWindowExW(
            ex_style,
            PCWSTR(name.as_ptr()),
            PCWSTR::null(),
            WS_POPUP,
            0,
            0,
            w,
            h,
            None,
            None,
            hinst,
            None,
        )
        .ok()
    })
}

/// Makes the patch over the native buttons for a window whose Lens buttons sit on the left.
unsafe fn create_cover_window(is_topmost: bool, w: i32, h: i32) -> HWND {
    match create_overlay_window(is_topmost, w, h) {
        Some(cover) => {
            COVERS.with(|c| {
                c.borrow_mut().insert(cover.0 as isize);
            });
            cover
        }
        None => HWND(std::ptr::null_mut()),
    }
}

unsafe fn destroy_cover(cover: HWND) {
    if cover.0.is_null() {
        return;
    }
    COVERS.with(|c| {
        c.borrow_mut().remove(&(cover.0 as isize));
    });
    let _ = DestroyWindow(cover);
}

unsafe fn hide_slot(slot: &CaptionSlot) {
    let _ = ShowWindow(slot.overlay, SW_HIDE);
    if !slot.cover.0.is_null() {
        let _ = ShowWindow(slot.cover, SW_HIDE);
    }
}

unsafe fn clear_all_slots() {
    SLOTS.with(|slots_cell| {
        OVERLAY_TO_TARGET.with(|map_cell| {
            let mut slots = slots_cell.borrow_mut();
            let mut map = map_cell.borrow_mut();
            for (_, slot) in slots.drain() {
                let _ = DestroyWindow(slot.overlay);
                destroy_cover(slot.cover);
            }
            map.clear();
            ROWS.with(|r| r.borrow_mut().clear());
            PROBES.with(|p| p.borrow_mut().clear());
            LEFT_FREE.with(|p| p.borrow_mut().clear());
            PICS.with(|p| p.borrow_mut().clear());
            CHECKS.with(|p| p.borrow_mut().clear());
        });
    });
}

/// Ultra-fast O(1) drag path (0.015ms): moves a single window's caption overlay during window drag
/// without running EnumWindows, a colour read, CreateDIBSection, or UpdateLayeredWindow!
unsafe fn fast_move_single_slot(hwnd: HWND) -> bool {
    let key = hwnd.0 as isize;
    let Some(mut slot) = SLOTS.with(|s| s.borrow().get(&key).copied()) else {
        return false;
    };
    if slot.x == i32::MIN || !IsWindowVisible(hwnd).as_bool() || IsIconic(hwnd).as_bool() {
        return false;
    }

    let mut rect = RECT::default();
    if DwmGetWindowAttribute(
        hwnd,
        DWMWA_EXTENDED_FRAME_BOUNDS,
        &mut rect as *mut RECT as *mut _,
        std::mem::size_of::<RECT>() as u32,
    )
    .is_err()
    {
        if GetWindowRect(hwnd, &mut rect).is_err() {
            return false;
        }
    }

    let (tw, th) = (rect.right - rect.left, rect.bottom - rect.top);
    if slot.tw != 0 && (tw != slot.tw || th != slot.th) {
        // A maximise, snap, restore or resize: the caption's height and colour may change and
        // the window may still be animating. Hide now; the next sync after it has been still for
        // a moment re-measures and shows it again.
        if slot.shown {
            hide_slot(&slot);
            slot.hidden_ms = now_ms();
        }
        slot.shown = false;
        slot.quiet_until_ms = now_ms() + RESIZE_QUIET_MS;
        slot.tw = tw;
        slot.th = th;
        SLOTS.with(|s| {
            s.borrow_mut().insert(key, slot);
        });
        let mgr = HWND(MANAGER_HWND.load(Ordering::Relaxed) as *mut _);
        if !mgr.0.is_null() {
            // A follow-up sync once the window has been still (a maximise has no move-size-end).
            let _ = SetTimer(mgr, 2, RESIZE_QUIET_MS as u32 + 20, None);
        }
        return true;
    }
    let x = if slot.side == SIDE_LEFT { rect.left + slot.inset } else { rect.right - slot.inset - slot.w };
    let y = rect.top + slot.inset;
    if x != slot.x || y != slot.y {
        slot.x = x;
        slot.y = y;
        SLOTS.with(|s| {
            s.borrow_mut().insert(key, slot);
        });
        let _ = SetWindowPos(
            slot.overlay,
            HWND::default(),
            x,
            y,
            0,
            0,
            SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_NOSENDCHANGING,
        );
        if !slot.cover.0.is_null() {
            let _ = SetWindowPos(
                slot.cover,
                HWND::default(),
                rect.right - slot.inset - slot.w,
                y,
                0,
                0,
                SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_NOSENDCHANGING,
            );
        }
    }
    true
}

/// When a sync re-reads title-bar colours.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Resample {
    /// Every window now, and keep re-reading for `settle_ms` (activation, move/size end, a
    /// setting or theme change).
    All { settle_ms: u64 },
    /// Only windows still settling, plus one settled window in turn (the periodic tick).
    Settling,
}

/// Synchronizes the entire Z-ordered pool of layered caption overlays to all visible top-level windows.
/// Each overlay sits immediately above its own target window in Z-order — never bleeding through
/// windows stacked in front of it!
unsafe fn sync_all_windows(mode: Resample) {
    if !ENGINE_ENABLED.load(Ordering::Relaxed) {
        clear_all_slots();
        return;
    }

    let mut targets: Vec<EnumTarget> = Vec::with_capacity(MAX_POOL_SLOTS);
    let _ = EnumWindows(Some(enum_targets_cb), LPARAM(&mut targets as *mut _ as isize));

    let order: u8 = ORDER.load(Ordering::Relaxed);
    let style: u8 = STYLE.load(Ordering::Relaxed);
    let cur_corner_r = CORNER_RADIUS_PX.load(Ordering::Relaxed);
    let active_keys: HashSet<isize> = targets.iter().map(|t| t.hwnd.0 as isize).collect();
    let now = now_ms();
    if mode == (Resample::All { settle_ms: SETTLE_AFTER_CONFIG_MS }) {
        // A setting or theme changed: windows Lens gave up on get another look.
        CHECKS.with(|c| c.borrow_mut().retain(|_, (chk, _, _, _)| !chk.gave_up));
    }

    // 1. Destroy overlays for windows that closed, minimized, or became hidden/cloaked
    SLOTS.with(|slots_cell| {
        OVERLAY_TO_TARGET.with(|map_cell| {
            let mut slots = slots_cell.borrow_mut();
            let mut map = map_cell.borrow_mut();
            let stale: Vec<isize> = slots.keys().copied().filter(|k| !active_keys.contains(k)).collect();
            for key in stale {
                if let Some(slot) = slots.remove(&key) {
                    map.remove(&(slot.overlay.0 as isize));
                    let _ = DestroyWindow(slot.overlay);
                    destroy_cover(slot.cover);
                }
                ROWS.with(|r| r.borrow_mut().remove(&key));
                PROBES.with(|p| p.borrow_mut().remove(&key));
                LEFT_FREE.with(|p| p.borrow_mut().remove(&key));
                PICS.with(|p| p.borrow_mut().remove(&key));
            }
            // A window Lens gave up on stays given up (no overlay, no re-checking) until it
            // closes, changes size or a setting/theme changes; every other check goes.
            CHECKS.with(|c| {
                c.borrow_mut().retain(|k, (chk, _, _, _)| active_keys.contains(k) || (chk.gave_up && IsWindow(HWND(*k as *mut _)).as_bool()));
            });
        });
    });

    // One settled window is re-read per periodic tick.
    let rr_key = if mode == Resample::Settling && !targets.is_empty() {
        let n = RR.with(|c| {
            let v = c.get().wrapping_add(1);
            c.set(v);
            v
        });
        Some(targets[n % targets.len()].hwnd.0 as isize)
    } else {
        None
    };

    // 2. Sync each active window from bottom to top (reverse Z-order) so stacking settles cleanly
    for target in targets.iter().rev() {
        let key = target.hwnd.0 as isize;
        // Flush with the window's top-right corner: the native Close button reaches the very edge,
        // and a 1 px gap let the pointer reach it there. On the left, flush with the top-left
        // corner, and a patch (`cover`) sits where the overlay would have been.
        let right_x = target.rect.right - target.inset - target.cap_w;
        let x = if target.side == SIDE_LEFT { target.rect.left + target.inset } else { right_x };
        let y = target.rect.top + target.inset;

        let existing = SLOTS.with(|s| s.borrow().get(&key).copied());

        let fresh_slot = |ov: HWND, bg_rgb: u32, cover: HWND| CaptionSlot {
            overlay: ov,
            x: i32::MIN,
            y: i32::MIN,
            w: target.cap_w,
            h: target.cap_h,
            bg_rgb,
            hovered: false,
            is_topmost: target.is_topmost,
            order,
            corner_r: cur_corner_r,
            created_ms: now,
            settle_until_ms: now + SETTLE_AFTER_EVENT_MS,
            shown: false,
            tw: target.rect.right - target.rect.left,
            th: target.rect.bottom - target.rect.top,
            quiet_until_ms: 0,
            style,
            side: target.side,
            cover,
            pad: target.pad,
            hidden_ms: now.saturating_sub(HIDDEN_SETTLE_MS),
            inset: target.inset,
        };
        let new_cover = || {
            if target.side == SIDE_LEFT {
                create_cover_window(target.is_topmost, target.cap_w, target.cap_h)
            } else {
                HWND(std::ptr::null_mut())
            }
        };

        // If topmost band changed on target, recreate overlay in the matching Z-band
        let mut slot = match existing {
            Some(s) if s.is_topmost == target.is_topmost && s.side == target.side && IsWindow(s.overlay).as_bool() => s,
            Some(old) => {
                SLOTS.with(|s| {
                    s.borrow_mut().remove(&key);
                });
                OVERLAY_TO_TARGET.with(|m| {
                    m.borrow_mut().remove(&(old.overlay.0 as isize));
                });
                let _ = DestroyWindow(old.overlay);
                destroy_cover(old.cover);
                // The other end of the title bar may be another colour: start the rows afresh.
                ROWS.with(|r| r.borrow_mut().remove(&key));
                let Some(ov) = create_overlay_window(target.is_topmost, target.cap_w, target.cap_h) else {
                    continue;
                };
                let fresh = fresh_slot(ov, old.bg_rgb, new_cover());
                SLOTS.with(|s| {
                    s.borrow_mut().insert(key, fresh);
                });
                OVERLAY_TO_TARGET.with(|m| {
                    m.borrow_mut().insert(ov.0 as isize, key);
                });
                fresh
            }
            None => {
                // Actively apply live window opacity to any newly opened top-level window
                crate::win_dwm_engine::apply_opacity_to_hwnd(target.hwnd);
                let Some(ov) = create_overlay_window(target.is_topmost, target.cap_w, target.cap_h) else {
                    continue;
                };
                let fresh = fresh_slot(ov, 0x0018_181B, new_cover());
                SLOTS.with(|s| {
                    s.borrow_mut().insert(key, fresh);
                });
                OVERLAY_TO_TARGET.with(|m| {
                    m.borrow_mut().insert(ov.0 as isize, key);
                });
                fresh
            }
        };

        if let Resample::All { settle_ms } = mode {
            slot.settle_until_ms = slot.settle_until_ms.max(now + settle_ms);
        }
        let is_new_slot = slot.x == i32::MIN;
        let size_changed = is_new_slot || slot.w != target.cap_w || slot.h != target.cap_h || slot.pad != target.pad;
        // Hidden (new, or after a size change) for long enough that the screen no longer shows
        // it: the area under the overlay is readable.
        let hidden = !slot.shown && now >= slot.hidden_ms + HIDDEN_SETTLE_MS;
        let read_now = is_new_slot
            || size_changed
            || hidden
            || matches!(mode, Resample::All { .. })
            || now < slot.settle_until_ms
            || rr_key == Some(key);

        let old_rows = ROWS.with(|r| r.borrow().get(&key).cloned());
        let quiet = now < slot.quiet_until_ms;
        let (rows, show) = match target.source {
            Source::Known(colour) => {
                // Lens set this title bar's colour: paint exactly it, and only check the screen.
                let (tw, th) = (target.rect.right - target.rect.left, target.rect.bottom - target.rect.top);
                let dpi = GetDpiForWindow(target.hwnd).max(96);
                let mut chk = CHECKS.with(|c| match c.borrow().get(&key) {
                    Some((chk, w, h, d)) if *w == tw && *h == th && *d == dpi => *chk,
                    _ => known::Check::default(),
                });
                // Checked on every sync, not only while settling: a title bar that stops showing
                // Lens's colour (an app repainting, a theme or DPI change) hides the dots on the
                // next tick (220 ms), and every focus, move, resize or maximise syncs at once.
                // Not while the window is still changing size (a maximise or snap animation): the
                // screen there is mid-flight; the dots are hidden until it settles anyway.
                if !quiet {
                    chk = chk.record(check_known(target, x, y, colour), now);
                }
                CHECKS.with(|c| c.borrow_mut().insert(key, (chk, tw, th, dpi)));
                let rows = vec![colour; target.cap_h.max(1) as usize];
                (rows, !quiet && chk.may_show(now.saturating_sub(slot.created_ms)))
            }
            _ => {
                // An app-drawn title bar: rows from a picture of just that window, checked
                // against the screen beside the dots. A new picture after every event, whenever
                // the screen beside the dots changes, and at least every 0.7 s; any doubt hides.
                let beside = screen_strips(target, x, y).map(|r| r.rows).unwrap_or_default();
                let (mut pic_rows, last_at, last_beside) = PICS.with(|p| p.borrow().get(&key).cloned()).unwrap_or((None, 0, Vec::new()));
                let due = read_now || beside != last_beside || now >= last_at + known::PICTURE_EVERY_MS;
                let mut taken = last_at;
                if due && (now >= last_at + known::PICTURE_MIN_GAP_MS || last_at == 0) {
                    taken = now;
                    match picture_read(target, x, y) {
                        Picture::Rows(r) if r.len() == target.cap_h.max(1) as usize => pic_rows = Some(r),
                        Picture::Rows(_) | Picture::Unreliable => pic_rows = None,
                        Picture::Busy => {}
                    }
                }
                PICS.with(|p| p.borrow_mut().insert(key, (pic_rows.clone(), taken, beside)));
                let _ = hidden;
                match pic_rows {
                    Some(rows) if rows.len() == target.cap_h.max(1) as usize => (rows, !quiet),
                    _ => (old_rows.clone().unwrap_or_else(|| vec![slot.bg_rgb; target.cap_h.max(1) as usize]), false),
                }
            }
        };
        let rows_changed = old_rows.as_deref() != Some(rows.as_slice());
        if rows_changed {
            ROWS.with(|r| r.borrow_mut().insert(key, rows.clone()));
        }

        let pos_changed = slot.x != x || slot.y != y;
        let visual_changed = rows_changed || slot.order != order || slot.style != style || slot.corner_r != cur_corner_r;

        // Check if overlay is already immediately above target_hwnd in Z-order (with a cover:
        // the cover directly above the window and the overlay directly above the cover).
        let prev = GetWindow(target.hwnd, GW_HWNDPREV).unwrap_or(HWND(std::ptr::null_mut()));
        let has_cover = !slot.cover.0.is_null();
        let z_ok = if has_cover {
            prev == slot.cover && GetWindow(slot.cover, GW_HWNDPREV).unwrap_or(HWND(std::ptr::null_mut())) == slot.overlay
        } else {
            prev == slot.overlay
        };
        let becomes_visible = show && !slot.shown;

        slot.x = x;
        slot.y = y;
        slot.w = target.cap_w;
        slot.h = target.cap_h;
        slot.pad = target.pad;
        slot.inset = target.inset;
        slot.bg_rgb = median_rgb(&rows);
        slot.order = order;
        slot.style = style;
        slot.corner_r = cur_corner_r;
        let hide_now = slot.shown && !show;
        if hide_now {
            // The screen stopped agreeing with the colour Lens set (or the window is changing
            // size): Windows' own buttons show until it agrees again.
            hide_slot(&slot);
            slot.hidden_ms = now;
        }
        slot.shown = show;
        slot.tw = target.rect.right - target.rect.left;
        slot.th = target.rect.bottom - target.rect.top;
        SLOTS.with(|s| {
            s.borrow_mut().insert(key, slot);
        });

        // Only re-render bitmap when size or visual properties changed — NEVER on mere (x, y) movement!
        if size_changed || visual_changed || becomes_visible {
            paint_layered_caption(slot.overlay, x, y, target.cap_w, target.pad, target.cap_h, &rows, slot.hovered, order, style, slot.side);
            if has_cover {
                paint_layered_cover(slot.cover, right_x, y, target.cap_w, target.pad, target.cap_h, &rows);
            }
        }

        if show && (pos_changed || size_changed || !z_ok || becomes_visible) {
            let insert_after = if prev.0.is_null() || prev == slot.overlay || (has_cover && prev == slot.cover) {
                if target.is_topmost {
                    HWND_TOPMOST
                } else {
                    HWND_TOP
                }
            } else {
                let prev_ex = GetWindowLongW(prev, GWL_EXSTYLE) as u32;
                let prev_is_topmost = (prev_ex & WS_EX_TOPMOST.0) != 0;
                if !target.is_topmost && prev_is_topmost {
                    HWND_TOP
                } else {
                    prev
                }
            };

            if has_cover {
                // First the cover, then the overlay at the same place in the stack: the overlay
                // ends up directly above the cover, and both directly above their window.
                let _ = SetWindowPos(
                    slot.cover,
                    insert_after,
                    right_x,
                    y,
                    target.cap_w,
                    target.cap_h,
                    SWP_NOACTIVATE | SWP_SHOWWINDOW | SWP_NOSENDCHANGING,
                );
            }
            let _ = SetWindowPos(
                slot.overlay,
                insert_after,
                x,
                y,
                target.cap_w,
                target.cap_h,
                SWP_NOACTIVATE | SWP_SHOWWINDOW | SWP_NOSENDCHANGING,
            );
        }
    }
}

unsafe extern "system" fn win_event_cb(
    _hook: HWINEVENTHOOK,
    event: u32,
    hwnd: HWND,
    id_object: i32,
    _id_child: i32,
    _thread: u32,
    _time: u32,
) {
    // A panic must not cross into Windows (docs/FAILSAFE.md §3).
    crate::failsafe::guard::ffi_guard("caption_engine.win_event_cb", (), || win_event_cb_guarded(_hook, event, hwnd, id_object, _id_child, _thread, _time))
}

unsafe fn win_event_cb_guarded(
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
    let key = hwnd.0 as isize;
    let tracked = SLOTS.with(|s| s.borrow().get(&key).copied());
    // Only top-level windows get overlays. Child windows (an app laying out its panes, a browser
    // resizing its views) send location, show and hide events by the hundred; each used to run a
    // full sync, and the backlog made the dots trail and tear.
    if tracked.is_none() && GetAncestor(hwnd, GA_ROOT) != hwnd {
        return;
    }
    match event {
        EVENT_SYSTEM_MINIMIZESTART | EVENT_OBJECT_HIDE | EVENT_OBJECT_DESTROY | EVENT_OBJECT_CLOAKED => {
            // Hide at once: before the minimise animation starts (so the dots never fly down
            // with it), and the moment a window is hidden, closed or moved to another virtual
            // desktop (so no dots are left floating where it was). Events arrive late and some
            // apps send them while staying on screen, so the window's state is checked first:
            // hiding on the event alone made the dots blink off and on.
            let really_gone = match event {
                EVENT_SYSTEM_MINIMIZESTART => true,
                EVENT_OBJECT_HIDE => !IsWindowVisible(hwnd).as_bool(),
                EVENT_OBJECT_DESTROY => !IsWindow(hwnd).as_bool(),
                _ => is_cloaked(hwnd),
            };
            if let (Some(slot), true) = (tracked, really_gone) {
                hide_slot(&slot);
                SLOTS.with(|s| {
                    if let Some(sl) = s.borrow_mut().get_mut(&key) {
                        sl.shown = false;
                        sl.hidden_ms = now_ms();
                    }
                });
            }
            request_sync();
            return;
        }
        EVENT_OBJECT_LOCATIONCHANGE => {
            // Zero-lag drag path for tracked windows; anything else waits for a coalesced sync.
            if fast_move_single_slot(hwnd) {
                return;
            }
        }
        // Activation fades the caption between its active and inactive colours, and a move or
        // resize can change what is painted there: re-read every window and keep re-reading
        // while it settles. These are rare, so they run at once.
        EVENT_SYSTEM_FOREGROUND | EVENT_SYSTEM_MOVESIZEEND => {
            sync_all_windows(Resample::All { settle_ms: SETTLE_AFTER_EVENT_MS });
            return;
        }
        _ => {}
    }
    request_sync();
}

/// Asks for one sync shortly, however many events ask before it runs.
unsafe fn request_sync() {
    if SYNC_PENDING.swap(true, Ordering::Relaxed) {
        return;
    }
    let mgr = HWND(MANAGER_HWND.load(Ordering::Relaxed) as *mut _);
    if mgr.0.is_null() || PostMessageW(mgr, WM_APP_SYNC_SOON, WPARAM(0), LPARAM(0)).is_err() {
        SYNC_PENDING.store(false, Ordering::Relaxed);
        sync_all_windows(Resample::Settling);
    }
}

unsafe extern "system" fn manager_wnd_proc(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    // A panic must not cross into Windows (docs/FAILSAFE.md §3).
    crate::failsafe::guard::ffi_guard_else("caption_engine.manager_wnd_proc", || DefWindowProcW(hwnd, msg, wparam, lparam), || manager_wnd_proc_guarded(hwnd, msg, wparam, lparam))
}

unsafe fn manager_wnd_proc_guarded(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    match msg {
        WM_APP_SYNC => {
            // A setting or theme change: Lens's frame restyle runs on a debounced worker, so the
            // captions change a little after this message; keep re-reading until they settle.
            sync_all_windows(Resample::All { settle_ms: SETTLE_AFTER_CONFIG_MS });
            LRESULT(0)
        }
        WM_APP_SYNC_SOON => {
            SYNC_PENDING.store(false, Ordering::Relaxed);
            sync_all_windows(Resample::Settling);
            LRESULT(0)
        }
        WM_TIMER => {
            if wparam.0 == 2 {
                let _ = KillTimer(hwnd, 2);
                // Some window just changed size: re-measure and re-read every caption.
                sync_all_windows(Resample::All { settle_ms: SETTLE_AFTER_EVENT_MS });
            } else {
                sync_all_windows(Resample::Settling);
            }
            LRESULT(0)
        }
        _ => DefWindowProcW(hwnd, msg, wparam, lparam),
    }
}

unsafe extern "system" fn caption_wnd_proc(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    // A panic must not cross into Windows (docs/FAILSAFE.md §3).
    crate::failsafe::guard::ffi_guard_else("caption_engine.caption_wnd_proc", || DefWindowProcW(hwnd, msg, wparam, lparam), || caption_wnd_proc_guarded(hwnd, msg, wparam, lparam))
}

unsafe fn caption_wnd_proc_guarded(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    // A cover only hides the native buttons: it shows the normal pointer and takes no clicks.
    if COVERS.with(|c| c.borrow().contains(&(hwnd.0 as isize))) {
        if msg == WM_SETCURSOR {
            if let Ok(arrow) = LoadCursorW(None, IDC_ARROW) {
                SetCursor(arrow);
            }
            return LRESULT(1);
        }
        return DefWindowProcW(hwnd, msg, wparam, lparam);
    }
    match msg {
        WM_SETCURSOR => {
            // Explicitly set crisp hand cursor over traffic-light buttons so Windows NEVER shows a wait/loading wheel!
            if let Ok(hand) = LoadCursorW(None, IDC_HAND) {
                SetCursor(hand);
            } else if let Ok(arrow) = LoadCursorW(None, IDC_ARROW) {
                SetCursor(arrow);
            }
            LRESULT(1)
        }
        WM_MOUSEMOVE => {
            let target_key = OVERLAY_TO_TARGET.with(|m| m.borrow().get(&(hwnd.0 as isize)).copied());
            if let Some(key) = target_key {
                // Snap layouts: arm a timer while the pointer rests on the green (maximise) dot.
                if let Some(slot) = SLOTS.with(|s| s.borrow().get(&key).copied()) {
                    let mx = (lparam.0 & 0xFFFF) as i16 as i32;
                    let si = paint::slot_at_padded(slot.w, slot.pad, mx, slot.side);
                    let prev = HOVER_SLOT.with(|h| h.borrow_mut().insert(hwnd.0 as isize, si));
                    if prev != Some(si) {
                        let _ = KillTimer(hwnd, SNAP_TIMER_ID);
                        // With Hold to size on, the flyout replaces the hover (Windows' snap
                        // layouts are one row inside it).
                        if slot_buttons(ORDER.load(Ordering::Relaxed))[si] == 0 && !HOLD_ENABLED.load(Ordering::Relaxed) {
                            let _ = SetTimer(hwnd, SNAP_TIMER_ID, SNAP_HOVER_MS, None);
                        }
                    }
                    let my = ((lparam.0 >> 16) & 0xFFFF) as i16 as i32;
                    let moved = PRESSES.with(|p| p.borrow().get(&(hwnd.0 as isize)).is_some_and(|pr| !pr.consumed && pr.moved_away(mx, my)));
                    if moved {
                        let _ = KillTimer(hwnd, HOLD_TIMER_ID);
                    }
                }
                let mut need_paint = None;
                SLOTS.with(|s| {
                    if let Some(slot) = s.borrow_mut().get_mut(&key) {
                        if !slot.hovered {
                            slot.hovered = true;
                            need_paint = Some(*slot);
                        }
                    }
                });
                if let Some(slot) = need_paint {
                    let mut tme = TRACKMOUSEEVENT {
                        cbSize: std::mem::size_of::<TRACKMOUSEEVENT>() as u32,
                        dwFlags: TME_LEAVE,
                        hwndTrack: hwnd,
                        dwHoverTime: 0,
                    };
                    let _ = TrackMouseEvent(&mut tme);
                    let rows = rows_of(key, slot.h, slot.bg_rgb);
                    paint_layered_caption(hwnd, slot.x, slot.y, slot.w, slot.pad, slot.h, &rows, true, slot.order, slot.style, slot.side);
                }
            }
            LRESULT(0)
        }
        WM_TIMER if wparam.0 == SNAP_TIMER_ID => {
            let _ = KillTimer(hwnd, SNAP_TIMER_ID);
            let target_key = OVERLAY_TO_TARGET.with(|m| m.borrow().get(&(hwnd.0 as isize)).copied());
            let on_green = HOVER_SLOT
                .with(|h| h.borrow().get(&(hwnd.0 as isize)).copied())
                .is_some_and(|si| slot_buttons(ORDER.load(Ordering::Relaxed))[si] == 0);
            if let (Some(key), true) = (target_key, on_green) {
                // Win+Z opens snap layouts for the window in front; only offer it for that window.
                if GetForegroundWindow().0 as isize == key {
                    keybd_event(VK_LWIN_CODE, 0, KEYBD_EVENT_FLAGS(0), 0);
                    keybd_event(VK_Z_CODE, 0, KEYBD_EVENT_FLAGS(0), 0);
                    keybd_event(VK_Z_CODE, 0, KEYEVENTF_KEYUP, 0);
                    keybd_event(VK_LWIN_CODE, 0, KEYEVENTF_KEYUP, 0);
                }
            }
            LRESULT(0)
        }
        WM_LBUTTONDOWN => {
            if HOLD_ENABLED.load(Ordering::Relaxed) {
                let x = (lparam.0 & 0xFFFF) as i16 as i32;
                let y = ((lparam.0 >> 16) & 0xFFFF) as i16 as i32;
                let target_key = OVERLAY_TO_TARGET.with(|m| m.borrow().get(&(hwnd.0 as isize)).copied());
                let slot = target_key.and_then(|k| SLOTS.with(|s| s.borrow().get(&k).copied()));
                if slot.is_some_and(|sl| on_green(&sl, x)) {
                    PRESSES.with(|p| p.borrow_mut().insert(hwnd.0 as isize, crate::size_flyout::Press::new(x, y)));
                    let _ = SetCapture(hwnd);
                    let _ = SetTimer(hwnd, HOLD_TIMER_ID, crate::size_flyout::HOLD_MS, None);
                }
            }
            LRESULT(0)
        }
        WM_TIMER if wparam.0 == HOLD_TIMER_ID => {
            let _ = KillTimer(hwnd, HOLD_TIMER_ID);
            let fire = PRESSES.with(|p| match p.borrow_mut().get_mut(&(hwnd.0 as isize)) {
                Some(pr) if !pr.consumed => {
                    pr.consumed = true;
                    true
                }
                _ => false,
            });
            if fire {
                open_size_flyout(hwnd);
            }
            LRESULT(0)
        }
        WM_RBUTTONUP => {
            if HOLD_ENABLED.load(Ordering::Relaxed) {
                let x = (lparam.0 & 0xFFFF) as i16 as i32;
                let target_key = OVERLAY_TO_TARGET.with(|m| m.borrow().get(&(hwnd.0 as isize)).copied());
                let slot = target_key.and_then(|k| SLOTS.with(|s| s.borrow().get(&k).copied()));
                if slot.is_some_and(|sl| on_green(&sl, x)) {
                    open_size_flyout(hwnd);
                }
            }
            LRESULT(0)
        }
        WM_MOUSELEAVE => {
            let _ = KillTimer(hwnd, SNAP_TIMER_ID);
            HOVER_SLOT.with(|h| h.borrow_mut().remove(&(hwnd.0 as isize)));
            let target_key = OVERLAY_TO_TARGET.with(|m| m.borrow().get(&(hwnd.0 as isize)).copied());
            if let Some(key) = target_key {
                let mut need_paint = None;
                SLOTS.with(|s| {
                    if let Some(slot) = s.borrow_mut().get_mut(&key) {
                        if slot.hovered {
                            slot.hovered = false;
                            need_paint = Some(*slot);
                        }
                    }
                });
                if let Some(slot) = need_paint {
                    let rows = rows_of(key, slot.h, slot.bg_rgb);
                    paint_layered_caption(hwnd, slot.x, slot.y, slot.w, slot.pad, slot.h, &rows, false, slot.order, slot.style, slot.side);
                }
            }
            LRESULT(0)
        }
        WM_LBUTTONUP => {
            let click_x = (lparam.0 & 0xFFFF) as i16 as i32;
            let target_key = OVERLAY_TO_TARGET.with(|m| m.borrow().get(&(hwnd.0 as isize)).copied());
            // Hold to size: a press that opened the flyout (or ended off the dot) does nothing.
            let press = PRESSES.with(|p| p.borrow_mut().remove(&(hwnd.0 as isize)));
            if press.is_some() {
                let _ = KillTimer(hwnd, HOLD_TIMER_ID);
                let _ = ReleaseCapture();
            }
            if let Some(key) = target_key {
                let slot_opt = SLOTS.with(|s| s.borrow().get(&key).copied());
                let release = slot_opt.map(|sl| crate::size_flyout::release(press, click_x, sl.w));
                if press.is_some() && release != Some(crate::size_flyout::Release::Click) {
                    return LRESULT(0);
                }
                if let Some(slot) = slot_opt {
                    let target = HWND(key as *mut _);
                    let red_first: u8 = ORDER.load(Ordering::Relaxed);
                    let slot_i = paint::slot_at_padded(slot.w, slot.pad, click_x, slot.side);
                    let action = match slot_buttons(red_first)[slot_i] {
                        0 => "maximize",
                        1 => "minimize",
                        _ => "close",
                    };

                    let cmd = match action {
                        "close" => SC_CLOSE,
                        "minimize" => SC_MINIMIZE,
                        _ => {
                            if IsZoomed(target).as_bool() {
                                SC_RESTORE
                            } else {
                                SC_MAXIMIZE
                            }
                        }
                    };
                    let _ = PostMessageW(target, WM_SYSCOMMAND, WPARAM(cmd as usize), LPARAM(0));
                }
            }
            LRESULT(0)
        }
        _ => DefWindowProcW(hwnd, msg, wparam, lparam),
    }
}

pub fn start_caption_engine() {
    if ENGINE_RUNNING.swap(true, Ordering::SeqCst) {
        return;
    }

    thread::spawn(|| unsafe {
        let hinst = GetModuleHandleW(None).unwrap_or_default();

        let mgr_class: Vec<u16> = "LensCaptionManager\0".encode_utf16().collect();
        let mgr_wc = WNDCLASSW {
            lpfnWndProc: Some(manager_wnd_proc),
            hInstance: hinst.into(),
            lpszClassName: PCWSTR(mgr_class.as_ptr()),
            ..Default::default()
        };
        RegisterClassW(&mgr_wc);

        let ov_class: Vec<u16> = "LensNativeCaptionOverlay\0".encode_utf16().collect();
        CLASS_NAME_W.with(|cn| {
            *cn.borrow_mut() = ov_class.clone();
        });
        let ov_wc = WNDCLASSW {
            style: CS_HREDRAW | CS_VREDRAW,
            lpfnWndProc: Some(caption_wnd_proc),
            hInstance: hinst.into(),
            hCursor: LoadCursorW(None, IDC_HAND).unwrap_or_default(),
            lpszClassName: PCWSTR(ov_class.as_ptr()),
            ..Default::default()
        };
        RegisterClassW(&ov_wc);

        let Ok(mgr_hwnd) = CreateWindowExW(
            windows::Win32::UI::WindowsAndMessaging::WINDOW_EX_STYLE(0),
            PCWSTR(mgr_class.as_ptr()),
            PCWSTR::null(),
            WS_POPUP,
            0,
            0,
            0,
            0,
            HWND_MESSAGE,
            None,
            hinst,
            None,
        ) else {
            return;
        };

        MANAGER_HWND.store(mgr_hwnd.0 as isize, Ordering::SeqCst);

        let hook_sys = SetWinEventHook(
            EVENT_SYSTEM_FOREGROUND,
            EVENT_SYSTEM_MINIMIZEEND,
            None,
            Some(win_event_cb),
            0,
            0,
            WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS,
        );
        let hook_obj = SetWinEventHook(
            EVENT_OBJECT_DESTROY,
            EVENT_OBJECT_LOCATIONCHANGE,
            None,
            Some(win_event_cb),
            0,
            0,
            WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS,
        );

        // Windows moved to another virtual desktop (or cloaked by their app) hide at once.
        let hook_cloak = SetWinEventHook(
            EVENT_OBJECT_CLOAKED,
            EVENT_OBJECT_UNCLOAKED,
            None,
            Some(win_event_cb),
            0,
            0,
            WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS,
        );
        let _ = EVENT_OBJECT_SHOW;

        SetTimer(mgr_hwnd, 1, 220, None);
        sync_all_windows(Resample::All { settle_ms: SETTLE_AFTER_CONFIG_MS });

        let mut msg = MSG::default();
        while GetMessageW(&mut msg, None, 0, 0).as_bool() {
            let _ = TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }

        if !hook_sys.is_invalid() {
            let _ = UnhookWinEvent(hook_sys);
        }
        if !hook_obj.is_invalid() {
            let _ = UnhookWinEvent(hook_obj);
        }
        if !hook_cloak.is_invalid() {
            let _ = UnhookWinEvent(hook_cloak);
        }
        clear_all_slots();
    });
}


