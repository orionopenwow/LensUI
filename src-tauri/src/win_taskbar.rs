use std::sync::atomic::{AtomicBool, Ordering};

static TASKBAR_HIDDEN_BY_LENS: AtomicBool = AtomicBool::new(false);
static DESKTOP_ICONS_HIDDEN_BY_LENS: AtomicBool = AtomicBool::new(false);
/// Set once Lens starts handing Windows back on exit. From then on nothing may hide the taskbar
/// again: the watcher re-hides a taskbar it finds visible while "hide the Windows taskbar" is on,
/// and the tray peek re-hides after its timer, and both kept running between Quit's restore and the
/// end of the process, so the taskbar could be hidden again after Lens had restored it (B-132).
static EXITING: AtomicBool = AtomicBool::new(false);

/// True once `restore_taskbar_for_exit` ran: hiding the taskbar is refused from then on.
pub fn exiting() -> bool {
    EXITING.load(Ordering::SeqCst)
}

/// Restores the taskbar and desktop icons for good: every exit path (Quit, the tray's Quit,
/// `RunEvent::Exit`, the panic hook, closing the console) calls this, never the plain restore.
pub fn restore_taskbar_for_exit() {
    EXITING.store(true, Ordering::SeqCst);
    // Desktop icons Lens moved clear of the bars go back where the person had them (it skips
    // this itself while swapping into an update, and waits at most this long).
    crate::icon_room::put_back_for_exit(std::time::Duration::from_millis(2500));
    if HELD_FOR_UPDATE.load(Ordering::SeqCst) {
        return; // swapping into an updated Lens, which keeps it hidden (hold_taskbar_for_update)
    }
    restore_taskbar_if_hidden();
}

/// Set by `hold_taskbar_for_update`: every exit path still latches, but leaves the taskbar as is.
static HELD_FOR_UPDATE: AtomicBool = AtomicBool::new(false);

/// Exiting to swap straight into an updated Lens (source_update::restart_into_build): nothing
/// may hide or show the taskbar any more, and it stays as it is, so it doesn't flash up for the
/// second between this Lens and the next. The relaunch helper puts it back if the new Lens
/// doesn't come up.
pub fn hold_taskbar_for_update() {
    HELD_FOR_UPDATE.store(true, Ordering::SeqCst);
    EXITING.store(true, Ordering::SeqCst);
}

/// True while this Lens is handing over to an updated one (see `hold_taskbar_for_update`).
pub fn held_for_update() -> bool {
    HELD_FOR_UPDATE.load(Ordering::SeqCst)
}

/// The swap failed: the next `restore_taskbar_for_exit` shows the taskbar again.
pub fn release_taskbar_hold() {
    HELD_FOR_UPDATE.store(false, Ordering::SeqCst);
}

#[cfg(windows)]
pub fn set_native_taskbar_hidden(hide: bool) {
    // One change at a time, and the exit check inside the lock: a hide that already passed the
    // check finishes before the exit's restore starts, so the restore always comes last (B-132).
    static ONE_AT_A_TIME: std::sync::Mutex<()> = std::sync::Mutex::new(());
    let _turn = ONE_AT_A_TIME.lock().unwrap_or_else(|e| e.into_inner());
    if hide && exiting() {
        return; // Lens is exiting and has given the taskbar back
    }
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::Shell::{SHAppBarMessage, ABM_GETSTATE, ABM_SETSTATE, ABS_AUTOHIDE, APPBARDATA};

    // Only touch the taskbar when it is not already as asked. Every ABM_SETSTATE makes Windows
    // recompute the work area and re-lay-out every maximised window, even when nothing changes:
    // that was the "windows jump everywhere" on start-up, on every settings save and across an
    // update switch, where the new Lens re-hid a taskbar the old one had left hidden.
    {
        let real = crate::win_tray::real_shell_tray_hwnd();
        if real != 0 {
            let mut q = APPBARDATA {
                cbSize: std::mem::size_of::<APPBARDATA>() as u32,
                hWnd: HWND(real as *mut _),
                ..Default::default()
            };
            let state = unsafe { SHAppBarMessage(ABM_GETSTATE, &mut q) } as u32;
            let is_auto = state & (ABS_AUTOHIDE as u32) != 0;
            let by_lens = TASKBAR_HIDDEN_BY_LENS.load(Ordering::SeqCst);
            if !taskbar_change_needed(hide, is_auto, native_taskbar_visible(), by_lens) {
                if hide {
                    // Hidden already (an update switch hands it over hidden): ours to restore.
                    TASKBAR_HIDDEN_BY_LENS.store(true, Ordering::SeqCst);
                }
                return;
            }
        }
    }
    use windows::Win32::UI::WindowsAndMessaging::{
        FindWindowExW, FindWindowW, SetWindowPos, ShowWindow, HWND_BOTTOM, SWP_HIDEWINDOW,
        SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_SHOWWINDOW, SW_HIDE, SW_SHOW,
    };

    let primary_class: Vec<u16> = "Shell_TrayWnd\0".encode_utf16().collect();
    let secondary_class: Vec<u16> = "Shell_SecondaryTrayWnd\0".encode_utf16().collect();

    unsafe {
        // Explorer's real taskbar — never Lens' own tray-host window, which shares the class name.
        let _ = (FindWindowW(PCWSTR(primary_class.as_ptr()), PCWSTR::null()), 0);
        {
            let hwnd = HWND(crate::win_tray::real_shell_tray_hwnd() as *mut _);
            if !hwnd.0.is_null() {
                // Toggle Windows Shell Auto-Hide state so the 48px work area is actually reclaimed on Win11
                let mut abd = APPBARDATA {
                    cbSize: std::mem::size_of::<APPBARDATA>() as u32,
                    hWnd: hwnd,
                    lParam: windows::Win32::Foundation::LPARAM(if hide {
                        ABS_AUTOHIDE as isize
                    } else {
                        0
                    }),
                    ..Default::default()
                };
                SHAppBarMessage(ABM_SETSTATE, &mut abd);

                if hide {
                    let _ = ShowWindow(hwnd, SW_HIDE);
                    let _ = SetWindowPos(
                        hwnd,
                        HWND_BOTTOM,
                        0,
                        0,
                        0,
                        0,
                        SWP_HIDEWINDOW | SWP_NOACTIVATE | SWP_NOMOVE | SWP_NOSIZE,
                    );
                } else {
                    let _ = ShowWindow(hwnd, SW_SHOW);
                    let _ = SetWindowPos(
                        hwnd,
                        HWND::default(),
                        0,
                        0,
                        0,
                        0,
                        SWP_SHOWWINDOW | SWP_NOACTIVATE | SWP_NOMOVE | SWP_NOSIZE,
                    );
                }
            }
        }

        let mut prev = HWND::default();
        loop {
            match FindWindowExW(
                HWND::default(),
                prev,
                PCWSTR(secondary_class.as_ptr()),
                PCWSTR::null(),
            ) {
                Ok(hwnd) if !hwnd.0.is_null() => {
                    let _ = ShowWindow(hwnd, if hide { SW_HIDE } else { SW_SHOW });
                    prev = hwnd;
                }
                _ => break,
            }
        }
    }
    TASKBAR_HIDDEN_BY_LENS.store(hide, Ordering::SeqCst);
}

#[cfg(not(windows))]
pub fn set_native_taskbar_hidden(_hide: bool) {}

#[cfg(windows)]
pub fn set_desktop_icons_hidden(hide: bool) {
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::{BOOL, HWND, LPARAM};
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, FindWindowExW, FindWindowW, ShowWindow, SW_HIDE, SW_SHOW,
    };

    unsafe {
        let defview_cls: Vec<u16> = "SHELLDLL_DefView\0".encode_utf16().collect();
        let progman_cls: Vec<u16> = "Progman\0".encode_utf16().collect();
        let mut target_defview = HWND::default();

        if let Ok(progman) = FindWindowW(PCWSTR(progman_cls.as_ptr()), PCWSTR::null()) {
            if !progman.0.is_null() {
                if let Ok(dv) = FindWindowExW(
                    progman,
                    HWND::default(),
                    PCWSTR(defview_cls.as_ptr()),
                    PCWSTR::null(),
                ) {
                    if !dv.0.is_null() {
                        target_defview = dv;
                    }
                }
            }
        }

        if target_defview.0.is_null() {
            struct FindCtx {
                defview_ptr: *const u16,
                found: HWND,
            }
            unsafe extern "system" fn cb(hwnd: HWND, lparam: LPARAM) -> BOOL {
                // A panic must not cross into Windows (docs/FAILSAFE.md §3).
                crate::failsafe::guard::ffi_guard("taskbar.cb", BOOL(1), || cb_guarded(hwnd, lparam))
            }

            unsafe fn cb_guarded(hwnd: HWND, lparam: LPARAM) -> BOOL {
                let ctx = &mut *(lparam.0 as *mut FindCtx);
                if let Ok(dv) = FindWindowExW(
                    hwnd,
                    HWND::default(),
                    PCWSTR(ctx.defview_ptr),
                    PCWSTR::null(),
                ) {
                    if !dv.0.is_null() {
                        ctx.found = dv;
                        return BOOL(0);
                    }
                }
                BOOL(1)
            }
            let mut ctx = FindCtx {
                defview_ptr: defview_cls.as_ptr(),
                found: HWND::default(),
            };
            let _ = EnumWindows(Some(cb), LPARAM(&mut ctx as *mut _ as isize));
            target_defview = ctx.found;
        }

        if !target_defview.0.is_null() {
            let cmd = if hide { SW_HIDE } else { SW_SHOW };
            let _ = ShowWindow(target_defview, cmd);
            let listview_cls: Vec<u16> = "SysListView32\0".encode_utf16().collect();
            if let Ok(lv) = FindWindowExW(
                target_defview,
                HWND::default(),
                PCWSTR(listview_cls.as_ptr()),
                PCWSTR::null(),
            ) {
                if !lv.0.is_null() {
                    let _ = ShowWindow(lv, cmd);
                }
            }
            DESKTOP_ICONS_HIDDEN_BY_LENS.store(hide, Ordering::SeqCst);
        }
    }
}

#[cfg(not(windows))]
pub fn set_desktop_icons_hidden(_hide: bool) {}

pub fn is_desktop_icons_hidden() -> bool {
    DESKTOP_ICONS_HIDDEN_BY_LENS.load(Ordering::SeqCst)
}

pub fn restore_taskbar_if_hidden() {
    if TASKBAR_HIDDEN_BY_LENS.load(Ordering::SeqCst) {
        set_native_taskbar_hidden(false);
    }
    if DESKTOP_ICONS_HIDDEN_BY_LENS.load(Ordering::SeqCst) {
        set_desktop_icons_hidden(false);
    }
}

/// Registers a Win32 console control handler so closing the terminal or pressing Ctrl+C
/// ALWAYS restores the native Windows taskbar immediately before process termination.
#[cfg(windows)]
pub fn install_exit_restore_handler() {
    use windows::Win32::Foundation::BOOL;
    use windows::Win32::System::Console::SetConsoleCtrlHandler;

    unsafe extern "system" fn ctrl_handler(_ctrl_type: u32) -> BOOL {
        // Runs on a thread Windows creates; a panic here must not cross into it.
        crate::failsafe::guard::ffi_guard("taskbar.ctrl_handler", (), || {
            restore_taskbar_for_exit();
            // Closing the console is the person stopping Lens, not a failed start.
            crate::app::safe_start::mark_started();
        });
        BOOL(0) // allow default exit after restoring taskbar
    }

    unsafe {
        let _ = SetConsoleCtrlHandler(Some(ctrl_handler), true);
    }
}

#[cfg(not(windows))]
pub fn install_exit_restore_handler() {}

#[cfg(windows)]
pub fn set_run_on_startup(enabled: bool) -> Result<(), String> {
    use windows::core::PCWSTR;
    // A development build must never start at sign-in: it needs its dev server (B-21).
    if enabled {
        if let Some(reason) = crate::app::autostart_guard::startup_block_reason() {
            return Err(reason);
        }
    }
    use windows::Win32::System::Registry::{
        RegCloseKey, RegDeleteValueW, RegOpenKeyExW, RegSetValueExW, HKEY, HKEY_CURRENT_USER,
        KEY_SET_VALUE, REG_SZ,
    };

    let subkey: Vec<u16> = "Software\\Microsoft\\Windows\\CurrentVersion\\Run\0"
        .encode_utf16()
        .collect();
    let val_name: Vec<u16> = "LensUI\0".encode_utf16().collect();

    unsafe {
        let mut hkey = HKEY::default();
        let rc = RegOpenKeyExW(
            HKEY_CURRENT_USER,
            PCWSTR(subkey.as_ptr()),
            0,
            KEY_SET_VALUE,
            &mut hkey,
        );
        if rc != windows::Win32::Foundation::ERROR_SUCCESS {
            // No Run key at all (a fresh profile) means there is nothing to remove: turning
            // startup off succeeds. Turning it on still needs the key and reports the error.
            if !enabled && rc == windows::Win32::Foundation::ERROR_FILE_NOT_FOUND {
                crate::app::autostart_guard::remove_run_entry();
                return Ok(());
            }
            return rc.ok().map_err(|e| e.to_string());
        }

        let result = if enabled {
            let exe = std::env::current_exe().map_err(|e| e.to_string())?;
            let exe_str = format!(
                "{}\0",
                crate::app::autostart_guard::run_value_for(&exe.to_string_lossy())
            );
            let wide: Vec<u16> = exe_str.encode_utf16().collect();
            let bytes = std::slice::from_raw_parts(wide.as_ptr() as *const u8, wide.len() * 2);
            RegSetValueExW(hkey, PCWSTR(val_name.as_ptr()), 0, REG_SZ, Some(bytes))
                .ok()
                .map_err(|e| e.to_string())
        } else {
            let _ = RegDeleteValueW(hkey, PCWSTR(val_name.as_ptr()));
            Ok(())
        };

        let _ = RegCloseKey(hkey);
        if !enabled {
            // Also drop Task Manager's on/off switch for the entry.
            crate::app::autostart_guard::remove_run_entry();
        }
        result
    }
}

#[cfg(not(windows))]
pub fn set_run_on_startup(_enabled: bool) -> Result<(), String> {
    Ok(())
}

/// True when Explorer's real taskbar (primary or any secondary) is on screen.
/// Never looks at Lens's own tray-host window, which shares the primary class name.
#[cfg(windows)]
pub fn native_taskbar_visible() -> bool {
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{FindWindowExW, IsWindowVisible};
    unsafe {
        let raw = crate::win_tray::real_shell_tray_hwnd();
        if raw != 0 && IsWindowVisible(HWND(raw as *mut _)).as_bool() {
            return true;
        }
        let secondary: Vec<u16> = "Shell_SecondaryTrayWnd\0".encode_utf16().collect();
        let mut prev = HWND::default();
        loop {
            match FindWindowExW(HWND::default(), prev, PCWSTR(secondary.as_ptr()), PCWSTR::null()) {
                Ok(h) if !h.0.is_null() => {
                    if IsWindowVisible(h).as_bool() {
                        return true;
                    }
                    prev = h;
                }
                _ => return false,
            }
        }
    }
}

#[cfg(not(windows))]
pub fn native_taskbar_visible() -> bool {
    false
}

/// Pure: whether the taskbar has to be changed to reach `hide`. `is_auto`: Windows' auto-hide is
/// on; `visible`: the taskbar window is shown; `by_lens`: Lens hid it in this run. A taskbar the
/// person set to auto-hide themselves is left alone when Lens shows it.
pub fn taskbar_change_needed(hide: bool, is_auto: bool, visible: bool, by_lens: bool) -> bool {
    if hide {
        !(is_auto && !visible)
    } else {
        !visible || (is_auto && by_lens)
    }
}

/// True while Lens has the native taskbar hidden (read-only; used by the self-test).
pub fn taskbar_hidden_by_lens() -> bool {
    TASKBAR_HIDDEN_BY_LENS.load(Ordering::SeqCst)
}

#[cfg(test)]
mod change_tests {
    use super::taskbar_change_needed;

    #[test]
    fn an_already_hidden_taskbar_is_not_hidden_again() {
        assert!(!taskbar_change_needed(true, true, false, false), "handed over hidden by the old Lens");
        assert!(taskbar_change_needed(true, false, true, false));
        assert!(taskbar_change_needed(true, true, true, false), "auto-hide on but the bar showing");
    }

    #[test]
    fn a_shown_taskbar_is_left_alone_and_the_persons_auto_hide_kept() {
        assert!(!taskbar_change_needed(false, false, true, false));
        assert!(!taskbar_change_needed(false, true, true, false), "their own auto-hide setting");
        assert!(taskbar_change_needed(false, true, true, true), "Lens's auto-hide is undone");
        assert!(taskbar_change_needed(false, true, false, false), "hidden window: show it");
    }
}

#[cfg(test)]
mod exit_tests {
    #[test]
    fn every_exit_path_latches_the_restore() {
        // B-132: Quit restored the taskbar while the watcher (and the tray peek) could still hide it
        // again before the process ended. Every exit path must use the latching restore.
        let lib = include_str!("lib.rs");
        let power = include_str!("commands/power.rs");
        let me = include_str!("win_taskbar.rs");
        let exit = &lib[lib.find("RunEvent::Exit = event").unwrap()..];
        assert!(exit[..exit.find("});").unwrap()].contains("restore_taskbar_for_exit()"));
        let quit = &power[power.find("fn restore_before_exit").unwrap()..];
        assert!(quit[..quit.find("\n}").unwrap()].contains("restore_taskbar_for_exit()"));
        let ctrl = &me[me.find("fn ctrl_handler").unwrap()..];
        assert!(ctrl[..ctrl.find("BOOL(0)").unwrap()].contains("restore_taskbar_for_exit()"));
        let hide = &me[me.find("pub fn set_native_taskbar_hidden(hide: bool)").unwrap()..];
        assert!(hide[..hide.find("unsafe {").unwrap()].contains("if hide && exiting()"));
    }
}
