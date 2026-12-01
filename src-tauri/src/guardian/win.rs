//! Windows calls for the guardian. Raw FFI with guardian-prefixed Rust names (no `windows` crate
//! types), so it builds without Cargo feature flags and never clashes with other modules.
//!
//! Every call that reaches into another app's window is one that cannot hang on that app: shows
//! and z-order changes are asynchronous, and a style change is skipped for a window that is not
//! responding (`IsHungAppWindow`), so a frozen app can never freeze the guardian.

#![allow(non_snake_case, clippy::upper_case_acronyms)]

use super::journal::Plan;
use std::ffi::c_void;

type HWND = isize;
type HANDLE = isize;
type HKEY = isize;
type BOOL = i32;

#[repr(C)]
#[derive(Default)]
struct RECT {
    left: i32,
    top: i32,
    right: i32,
    bottom: i32,
}

#[repr(C)]
#[derive(Default)]
struct APPBARDATA {
    cb_size: u32,
    hwnd: HWND,
    callback_message: u32,
    edge: u32,
    rc: RECT,
    lparam: isize,
}

type EnumProc = unsafe extern "system" fn(HWND, isize) -> BOOL;

#[link(name = "user32")]
extern "system" {
    #[link_name = "FindWindowExW"]
    fn guardian_FindWindowExW(parent: HWND, after: HWND, class: *const u16, title: *const u16) -> HWND;
    #[link_name = "FindWindowW"]
    fn guardian_FindWindowW(class: *const u16, title: *const u16) -> HWND;
    #[link_name = "GetWindowThreadProcessId"]
    fn guardian_GetWindowThreadProcessId(hwnd: HWND, pid: *mut u32) -> u32;
    #[link_name = "ShowWindowAsync"]
    fn guardian_ShowWindowAsync(hwnd: HWND, cmd: i32) -> BOOL;
    #[link_name = "IsWindow"]
    fn guardian_IsWindow(hwnd: HWND) -> BOOL;
    #[link_name = "IsWindowVisible"]
    fn guardian_IsWindowVisible(hwnd: HWND) -> BOOL;
    #[link_name = "IsIconic"]
    fn guardian_IsIconic(hwnd: HWND) -> BOOL;
    #[link_name = "IsHungAppWindow"]
    fn guardian_IsHungAppWindow(hwnd: HWND) -> BOOL;
    #[link_name = "GetWindowLongW"]
    fn guardian_GetWindowLongW(hwnd: HWND, index: i32) -> i32;
    #[link_name = "SetWindowLongW"]
    fn guardian_SetWindowLongW(hwnd: HWND, index: i32, value: i32) -> i32;
    #[link_name = "SetLayeredWindowAttributes"]
    fn guardian_SetLayeredWindowAttributes(hwnd: HWND, key: u32, alpha: u8, flags: u32) -> BOOL;
    #[link_name = "SetWindowPos"]
    fn guardian_SetWindowPos(hwnd: HWND, after: HWND, x: i32, y: i32, cx: i32, cy: i32, flags: u32) -> BOOL;
    #[link_name = "EnumWindows"]
    fn guardian_EnumWindows(cb: EnumProc, lparam: isize) -> BOOL;
    #[link_name = "SystemParametersInfoW"]
    fn guardian_SystemParametersInfoW(action: u32, param: u32, pv: *mut c_void, ini: u32) -> BOOL;
    #[link_name = "RegisterWindowMessageW"]
    fn guardian_RegisterWindowMessageW(name: *const u16) -> u32;
    #[link_name = "PostMessageW"]
    fn guardian_PostMessageW(hwnd: HWND, msg: u32, wparam: usize, lparam: isize) -> BOOL;
    #[link_name = "MessageBoxW"]
    fn guardian_MessageBoxW(owner: HWND, text: *const u16, caption: *const u16, kind: u32) -> i32;
    #[link_name = "SendMessageTimeoutW"]
    fn guardian_SendMessageTimeoutW(hwnd: HWND, msg: u32, wparam: usize, lparam: isize, flags: u32, ms: u32, result: *mut usize) -> isize;
    #[link_name = "GetClassNameW"]
    fn guardian_GetClassNameW(hwnd: HWND, buf: *mut u16, len: i32) -> i32;
}

#[link(name = "shell32")]
extern "system" {
    #[link_name = "SHAppBarMessage"]
    fn guardian_SHAppBarMessage(msg: u32, data: *mut APPBARDATA) -> usize;
}

#[link(name = "dwmapi")]
extern "system" {
    #[link_name = "DwmSetWindowAttribute"]
    fn guardian_DwmSetWindowAttribute(hwnd: HWND, attr: u32, value: *const c_void, size: u32) -> i32;
}

#[link(name = "kernel32")]
extern "system" {
    #[link_name = "OpenProcess"]
    fn guardian_OpenProcess(access: u32, inherit: BOOL, pid: u32) -> HANDLE;
    #[link_name = "CloseHandle"]
    fn guardian_CloseHandle(h: HANDLE) -> BOOL;
    #[link_name = "WaitForSingleObject"]
    fn guardian_WaitForSingleObject(h: HANDLE, ms: u32) -> u32;
    #[link_name = "GetProcessTimes"]
    fn guardian_GetProcessTimes(h: HANDLE, created: *mut u64, exited: *mut u64, kernel: *mut u64, user: *mut u64) -> BOOL;
    #[link_name = "GetExitCodeProcess"]
    fn guardian_GetExitCodeProcess(h: HANDLE, code: *mut u32) -> BOOL;
    #[link_name = "TerminateProcess"]
    fn guardian_TerminateProcess(h: HANDLE, code: u32) -> BOOL;
    #[link_name = "GetCurrentProcess"]
    fn guardian_GetCurrentProcess() -> HANDLE;
    #[link_name = "GetCurrentThreadId"]
    fn guardian_GetCurrentThreadId() -> u32;
}

#[link(name = "advapi32")]
extern "system" {
    #[link_name = "RegCreateKeyExW"]
    fn guardian_RegCreateKeyExW(
        key: HKEY,
        subkey: *const u16,
        reserved: u32,
        class: *const u16,
        options: u32,
        access: u32,
        security: *const c_void,
        out: *mut HKEY,
        disposition: *mut u32,
    ) -> i32;
    #[link_name = "RegOpenKeyExW"]
    fn guardian_RegOpenKeyExW(key: HKEY, subkey: *const u16, options: u32, access: u32, out: *mut HKEY) -> i32;
    #[link_name = "RegSetValueExW"]
    fn guardian_RegSetValueExW(key: HKEY, name: *const u16, reserved: u32, kind: u32, data: *const u8, len: u32) -> i32;
    #[link_name = "RegDeleteValueW"]
    fn guardian_RegDeleteValueW(key: HKEY, name: *const u16) -> i32;
    #[link_name = "RegCloseKey"]
    fn guardian_RegCloseKey(key: HKEY) -> i32;
}

const SYNCHRONIZE: u32 = 0x0010_0000;
const PROCESS_TERMINATE: u32 = 0x0001;
const PROCESS_QUERY_LIMITED_INFORMATION: u32 = 0x1000;
const WAIT_OBJECT_0: u32 = 0;
const WAIT_FAILED: u32 = 0xFFFF_FFFF;
const STILL_ACTIVE: u32 = 259;

const SW_SHOW: i32 = 5;
const SW_SHOWNOACTIVATE: i32 = 4;
const GWL_EXSTYLE: i32 = -20;
const WS_EX_LAYERED: u32 = 0x0008_0000;
const LWA_ALPHA: u32 = 0x2;
const HWND_NOTOPMOST: HWND = -2;
const SWP_NOSIZE: u32 = 0x0001;
const SWP_NOMOVE: u32 = 0x0002;
const SWP_NOACTIVATE: u32 = 0x0010;
const SWP_ASYNCWINDOWPOS: u32 = 0x4000;
const ABM_SETSTATE: u32 = 0x0000_000A;
const SPI_GETDESKWALLPAPER: u32 = 0x0073;
const SPI_SETDESKWALLPAPER: u32 = 0x0014;
const HWND_BROADCAST: HWND = 0xFFFF;
const WM_COMMAND: u32 = 0x0111;
const WM_NULL: u32 = 0x0000;
const SMTO_ABORTIFHUNG: u32 = 0x0002;
/// How long Lens's UI thread may take to answer a ping before this check calls it unresponsive.
const PING_MS: u32 = 1000;
const IDYES: i32 = 6;
const IDNO: usize = 7;
const MB_YESNO: u32 = 0x0004;
const MB_ICONWARNING: u32 = 0x0030;
const MB_SYSTEMMODAL: u32 = 0x1000;
const MB_SETFOREGROUND: u32 = 0x0001_0000;
const MB_TOPMOST: u32 = 0x0004_0000;

const DWMWA_WINDOW_CORNER_PREFERENCE: u32 = 33;
const DWMWA_BORDER_COLOR: u32 = 34;
const DWMWA_CAPTION_COLOR: u32 = 35;
const DWMWA_TEXT_COLOR: u32 = 36;
const DWMWA_COLOR_DEFAULT: u32 = 0xFFFF_FFFF;

const HKEY_CURRENT_USER: HKEY = 0x8000_0001u32 as i32 as isize;
const KEY_SET_VALUE: u32 = 0x0002;
const REG_SZ: u32 = 1;
const ERROR_SUCCESS: i32 = 0;
const ERROR_FILE_NOT_FOUND: i32 = 2;

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

// --------------------------------------------------------------------------------- processes

/// Creation time of a process, if it is running and may be asked.
pub fn process_created(pid: u32) -> Option<u64> {
    unsafe {
        let h = guardian_OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if h == 0 {
            return None;
        }
        let (mut created, mut exited, mut k, mut u) = (0u64, 0u64, 0u64, 0u64);
        let mut code = 0u32;
        let ok = guardian_GetProcessTimes(h, &mut created, &mut exited, &mut k, &mut u) != 0
            && guardian_GetExitCodeProcess(h, &mut code) != 0
            && code == STILL_ACTIVE;
        guardian_CloseHandle(h);
        ok.then_some(created)
    }
}

/// The process `pid` is running and is the one created at `created` (0: any).
pub fn alive(pid: u32, created: u64) -> bool {
    match process_created(pid) {
        Some(c) => created == 0 || c == created,
        None => false,
    }
}

pub fn current_process_created() -> u64 {
    unsafe {
        let (mut created, mut exited, mut k, mut u) = (0u64, 0u64, 0u64, 0u64);
        guardian_GetProcessTimes(guardian_GetCurrentProcess(), &mut created, &mut exited, &mut k, &mut u);
        created
    }
}

pub fn current_thread_id() -> u32 {
    unsafe { guardian_GetCurrentThreadId() }
}

/// A handle to wait on a process. Dropped handles are closed.
pub struct Watched(HANDLE);

impl Drop for Watched {
    fn drop(&mut self) {
        if self.0 != 0 {
            unsafe {
                guardian_CloseHandle(self.0);
            }
        }
    }
}

impl Watched {
    /// Opens `pid` for waiting, if it is the process created at `created` (0: any).
    pub fn open(pid: u32, created: u64) -> Option<Watched> {
        unsafe {
            let h = guardian_OpenProcess(SYNCHRONIZE | PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
            if h == 0 {
                return None;
            }
            let w = Watched(h);
            if created != 0 {
                let (mut c, mut e, mut k, mut u) = (0u64, 0u64, 0u64, 0u64);
                if guardian_GetProcessTimes(h, &mut c, &mut e, &mut k, &mut u) == 0 || c != created {
                    return None;
                }
            }
            Some(w)
        }
    }

    /// Waits up to `ms`; true once the process has ended (or can no longer be waited on).
    pub fn ended_within(&self, ms: u32) -> bool {
        let r = unsafe { guardian_WaitForSingleObject(self.0, ms) };
        r == WAIT_OBJECT_0 || r == WAIT_FAILED
    }
}

pub fn terminate(pid: u32) -> bool {
    unsafe {
        let h = guardian_OpenProcess(PROCESS_TERMINATE, 0, pid);
        if h == 0 {
            return false;
        }
        let ok = guardian_TerminateProcess(h, 1) != 0;
        guardian_CloseHandle(h);
        ok
    }
}

// ------------------------------------------------------------------------------------- hangs

struct HungCtx {
    pid: u32,
    tid: u32,
    visible: u32,
    hung: u32,
    first: HWND,
}

unsafe extern "system" fn hung_cb(hwnd: HWND, lparam: isize) -> BOOL {
    // A panic must not cross into Windows (docs/FAILSAFE.md §3); the walk carries on.
    crate::failsafe::guard::ffi_guard("guardian.hung_cb", 1, || {
        let ctx = &mut *(lparam as *mut HungCtx);
        let mut pid = 0u32;
        let tid = guardian_GetWindowThreadProcessId(hwnd, &mut pid);
        if pid == ctx.pid && (ctx.tid == 0 || tid == ctx.tid) && guardian_IsWindowVisible(hwnd) != 0 {
            ctx.visible += 1;
            if ctx.first == 0 {
                ctx.first = hwnd;
            }
            if guardian_IsHungAppWindow(hwnd) != 0 {
                ctx.hung += 1;
            }
        }
        1
    })
}

/// True when Lens has windows on screen and its UI thread does not answer: Windows already
/// reports one of them hung, or a ping (WM_NULL) to one goes unanswered for a second. The ping
/// matters: a thread frozen while idle has no message waiting, so Windows alone never calls it
/// hung. Only windows of `main_thread` count (0: any thread of Lens). Takes up to a second.
pub fn lens_not_responding(pid: u32, main_thread: u32) -> bool {
    let mut ctx = HungCtx { pid, tid: main_thread, visible: 0, hung: 0, first: 0 };
    unsafe {
        guardian_EnumWindows(hung_cb, &mut ctx as *mut HungCtx as isize);
        if ctx.visible == 0 {
            return false;
        }
        if ctx.hung > 0 {
            return true;
        }
        let mut result = 0usize;
        guardian_SendMessageTimeoutW(ctx.first, WM_NULL, 0, 0, SMTO_ABORTIFHUNG, PING_MS, &mut result) == 0
            && guardian_IsWindow(ctx.first) != 0
    }
}

// ----------------------------------------------------------------------------------- restore

fn window_pid(hwnd: HWND) -> u32 {
    let mut pid = 0u32;
    unsafe {
        guardian_GetWindowThreadProcessId(hwnd, &mut pid);
    }
    pid
}

/// Explorer's taskbar windows: the primary (never a Lens tray host, which shares its class
/// name, so windows of `lens_pid` are skipped) and every secondary one.
fn taskbar_windows(lens_pid: u32) -> (Vec<HWND>, Vec<HWND>) {
    let mut primary = Vec::new();
    let mut secondary = Vec::new();
    unsafe {
        for (class, out) in [("Shell_TrayWnd", &mut primary), ("Shell_SecondaryTrayWnd", &mut secondary)] {
            let c = wide(class);
            let mut prev: HWND = 0;
            for _ in 0..32 {
                let h = guardian_FindWindowExW(0, prev, c.as_ptr(), std::ptr::null());
                if h == 0 {
                    break;
                }
                if lens_pid == 0 || window_pid(h) != lens_pid {
                    out.push(h);
                }
                prev = h;
            }
        }
    }
    (primary, secondary)
}

/// Shows Explorer's taskbar and takes it out of auto-hide (Lens sets auto-hide so the work area
/// is reclaimed), exactly what Lens itself does on Quit.
pub fn show_taskbar(lens_pid: u32) -> bool {
    let (primary, secondary) = taskbar_windows(lens_pid);
    unsafe {
        for &h in &primary {
            let mut abd = APPBARDATA { cb_size: std::mem::size_of::<APPBARDATA>() as u32, hwnd: h, lparam: 0, ..Default::default() };
            guardian_SHAppBarMessage(ABM_SETSTATE, &mut abd);
            guardian_ShowWindowAsync(h, SW_SHOW);
        }
        for &h in &secondary {
            guardian_ShowWindowAsync(h, SW_SHOW);
        }
    }
    !primary.is_empty()
}

pub fn taskbar_exists() -> bool {
    !taskbar_windows(0).0.is_empty()
}

struct DefViewCtx {
    class: *const u16,
    found: HWND,
}

unsafe extern "system" fn defview_cb(hwnd: HWND, lparam: isize) -> BOOL {
    crate::failsafe::guard::ffi_guard("guardian.defview_cb", 1, || {
        let ctx = &mut *(lparam as *mut DefViewCtx);
        let dv = guardian_FindWindowExW(hwnd, 0, ctx.class, std::ptr::null());
        if dv != 0 {
            ctx.found = dv;
            return 0;
        }
        1
    })
}

/// Shows the desktop icons (Explorer's SHELLDLL_DefView and its list), as Lens does on Quit.
pub fn show_desktop_icons() {
    unsafe {
        let defview = wide("SHELLDLL_DefView");
        let progman = guardian_FindWindowW(wide("Progman").as_ptr(), std::ptr::null());
        let mut target = if progman != 0 { guardian_FindWindowExW(progman, 0, defview.as_ptr(), std::ptr::null()) } else { 0 };
        if target == 0 {
            let mut ctx = DefViewCtx { class: defview.as_ptr(), found: 0 };
            guardian_EnumWindows(defview_cb, &mut ctx as *mut DefViewCtx as isize);
            target = ctx.found;
        }
        if target != 0 {
            guardian_ShowWindowAsync(target, SW_SHOW);
            let lv = guardian_FindWindowExW(target, 0, wide("SysListView32").as_ptr(), std::ptr::null());
            if lv != 0 {
                guardian_ShowWindowAsync(lv, SW_SHOW);
            }
        }
    }
}

fn usable(hwnd: HWND) -> bool {
    unsafe { guardian_IsWindow(hwnd) != 0 && guardian_IsHungAppWindow(hwnd) == 0 }
}

/// Fully opaque again, and no longer a layered window.
fn unlayer(hwnd: HWND) {
    if !usable(hwnd) {
        return;
    }
    unsafe {
        let ex = guardian_GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
        if ex & WS_EX_LAYERED != 0 {
            guardian_SetLayeredWindowAttributes(hwnd, 0, 255, LWA_ALPHA);
            guardian_SetWindowLongW(hwnd, GWL_EXSTYLE, (ex & !WS_EX_LAYERED) as i32);
        }
    }
}

/// Title bar, border, text colour and corners back to Windows' defaults.
fn unstyle(hwnd: HWND) {
    unsafe {
        if guardian_IsWindow(hwnd) == 0 {
            return;
        }
        let def = DWMWA_COLOR_DEFAULT;
        for attr in [DWMWA_CAPTION_COLOR, DWMWA_BORDER_COLOR, DWMWA_TEXT_COLOR] {
            guardian_DwmSetWindowAttribute(hwnd, attr, &def as *const u32 as *const c_void, 4);
        }
        let corner = 0u32;
        guardian_DwmSetWindowAttribute(hwnd, DWMWA_WINDOW_CORNER_PREFERENCE, &corner as *const u32 as *const c_void, 4);
    }
}

fn unpin(hwnd: HWND) {
    unsafe {
        if guardian_IsWindow(hwnd) != 0 {
            guardian_SetWindowPos(hwnd, HWND_NOTOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_ASYNCWINDOWPOS);
        }
    }
}

fn unminimize(hwnd: HWND) {
    unsafe {
        if guardian_IsWindow(hwnd) != 0 && guardian_IsIconic(hwnd) != 0 {
            guardian_ShowWindowAsync(hwnd, SW_SHOWNOACTIVATE);
        }
    }
}

/// Re-applies the person's own wallpaper, so nothing of the Lens live wallpaper stays on screen.
fn repaint_wallpaper() {
    unsafe {
        let mut buf = [0u16; 1024];
        if guardian_SystemParametersInfoW(SPI_GETDESKWALLPAPER, buf.len() as u32, buf.as_mut_ptr() as *mut c_void, 0) != 0 {
            guardian_SystemParametersInfoW(SPI_SETDESKWALLPAPER, 0, buf.as_mut_ptr() as *mut c_void, 0);
        }
    }
}

/// Tells running apps the taskbar is (back) there, so they add their tray icons to Explorer.
fn announce_taskbar() {
    unsafe {
        let msg = guardian_RegisterWindowMessageW(wide("TaskbarCreated").as_ptr());
        if msg != 0 {
            guardian_PostMessageW(HWND_BROADCAST, msg, 0, 0);
        }
    }
}

/// Carries out a plan. `lens_pid`: the Lens it is for (its own tray host window is skipped).
pub fn apply(plan: &Plan, lens_pid: u32) {
    if plan.show_taskbar {
        show_taskbar(lens_pid);
    }
    if plan.show_desktop_icons {
        show_desktop_icons();
    }
    for &h in &plan.unlayer {
        unlayer(h);
    }
    for &h in &plan.unstyle {
        unstyle(h);
    }
    for &h in &plan.unpin {
        unpin(h);
    }
    for &h in &plan.unminimize {
        unminimize(h);
    }
    if plan.repaint_wallpaper {
        repaint_wallpaper();
    }
    if plan.announce_taskbar {
        announce_taskbar();
    }
}

// --------------------------------------------------------------------------------- the question

pub const ASK_TITLE: &str = "Lens isn't responding";

/// Asks whether to close a Lens that stopped responding. Blocks until answered; true = close.
pub fn ask_close_lens() -> bool {
    let text = wide(
        "Lens has stopped responding, so your Windows taskbar has been brought back.\n\n\
         Close Lens now? Every window it changed goes back to normal, and you can start Lens again \
         any time.\n\nYes closes Lens. No keeps waiting for it.",
    );
    let title = wide(ASK_TITLE);
    let answer = unsafe {
        guardian_MessageBoxW(0, text.as_ptr(), title.as_ptr(), MB_YESNO | MB_ICONWARNING | MB_SYSTEMMODAL | MB_TOPMOST | MB_SETFOREGROUND)
    };
    answer == IDYES
}

struct OwnDialogCtx {
    pid: u32,
    found: Vec<HWND>,
}

unsafe extern "system" fn own_dialog_cb(hwnd: HWND, lparam: isize) -> BOOL {
    crate::failsafe::guard::ffi_guard("guardian.own_dialog_cb", 1, || {
        let ctx = &mut *(lparam as *mut OwnDialogCtx);
        if window_pid(hwnd) != ctx.pid {
            return 1;
        }
        let mut buf = [0u16; 16];
        let n = guardian_GetClassNameW(hwnd, buf.as_mut_ptr(), buf.len() as i32);
        if n > 0 && String::from_utf16_lossy(&buf[..n as usize]) == "#32770" {
            ctx.found.push(hwnd);
        }
        1
    })
}

/// Closes the question if it is still open (Lens recovered or ended): answers it with "No".
pub fn close_question() {
    let mut ctx = OwnDialogCtx { pid: std::process::id(), found: Vec::new() };
    unsafe {
        guardian_EnumWindows(own_dialog_cb, &mut ctx as *mut OwnDialogCtx as isize);
        for h in ctx.found {
            guardian_PostMessageW(h, WM_COMMAND, IDNO, 0);
        }
    }
}

// ------------------------------------------------------------------------- restore at sign-in

const RUN_ONCE: &str = "Software\\Microsoft\\Windows\\CurrentVersion\\RunOnce";
pub const RUN_ONCE_VALUE: &str = "LensUIRestore";

/// Sets (Some) or removes (None) the per-user, run-once sign-in entry that brings the taskbar
/// back at the next sign-in if Lens could not. Windows deletes it before running it.
pub fn set_restore_at_signin(command: Option<&str>) -> Result<(), String> {
    unsafe {
        let subkey = wide(RUN_ONCE);
        let name = wide(RUN_ONCE_VALUE);
        let mut key: HKEY = 0;
        match command {
            Some(cmd) => {
                let mut disp = 0u32;
                let rc = guardian_RegCreateKeyExW(
                    HKEY_CURRENT_USER,
                    subkey.as_ptr(),
                    0,
                    std::ptr::null(),
                    0,
                    KEY_SET_VALUE,
                    std::ptr::null(),
                    &mut key,
                    &mut disp,
                );
                if rc != ERROR_SUCCESS {
                    return Err(format!("could not open RunOnce ({rc})"));
                }
                let data = wide(cmd);
                let rc = guardian_RegSetValueExW(key, name.as_ptr(), 0, REG_SZ, data.as_ptr() as *const u8, (data.len() * 2) as u32);
                guardian_RegCloseKey(key);
                if rc == ERROR_SUCCESS { Ok(()) } else { Err(format!("could not write RunOnce ({rc})")) }
            }
            None => {
                let rc = guardian_RegOpenKeyExW(HKEY_CURRENT_USER, subkey.as_ptr(), 0, KEY_SET_VALUE, &mut key);
                if rc == ERROR_FILE_NOT_FOUND {
                    return Ok(());
                }
                if rc != ERROR_SUCCESS {
                    return Err(format!("could not open RunOnce ({rc})"));
                }
                let rc = guardian_RegDeleteValueW(key, name.as_ptr());
                guardian_RegCloseKey(key);
                if rc == ERROR_SUCCESS || rc == ERROR_FILE_NOT_FOUND { Ok(()) } else { Err(format!("could not remove RunOnce ({rc})")) }
            }
        }
    }
}
