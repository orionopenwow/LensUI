//! Power commands: battery, power mode, power actions, quitting Lens.

use crate::*;

// ===== Power actions (Launcher, Search, Quick Settings) =====
/// Lock / sleep / sign out / restart / shut down, through the documented Win32 calls
/// (LockWorkStation, SetSuspendState, ExitWindowsEx). No shutdown.exe, rundll32 or registry.
/// Every surface asks for a second click before restart, shut down and sign out. ExitWindowsEx
/// is not forced, so apps with unsaved work still get to ask the user first.
#[tauri::command]
pub(crate) fn power_action_cmd(action: String) -> Result<(), String> {
    let action = parse_power_action(&action)?;
    #[cfg(windows)]
    {
        if action.leaves_session() {
            // Leaving the session: put the native taskbar / desktop icons back first.
            win_dwm_engine::revert_dwm_theme();
            restore_taskbar_if_hidden();
        }
        win_power::run(action)
    }
    #[cfg(not(windows))]
    {
        let _ = action.leaves_session();
        Ok(())
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum PowerAction {
    Lock,
    Sleep,
    SignOut,
    Restart,
    ShutDown,
}

impl PowerAction {
    pub(crate) fn leaves_session(self) -> bool {
        matches!(self, PowerAction::SignOut | PowerAction::Restart | PowerAction::ShutDown)
    }
}

pub(crate) fn parse_power_action(action: &str) -> Result<PowerAction, String> {
    match action {
        "lock" => Ok(PowerAction::Lock),
        "sleep" => Ok(PowerAction::Sleep),
        "signout" => Ok(PowerAction::SignOut),
        "restart" => Ok(PowerAction::Restart),
        "shutdown" => Ok(PowerAction::ShutDown),
        other => Err(format!("Unknown power action: {}", other)),
    }
}

#[cfg(windows)]
mod win_power {
    use super::PowerAction;
    use std::ffi::c_void;

    #[repr(C)]
    #[derive(Clone, Copy, Default)]
    struct Luid {
        low: u32,
        high: i32,
    }
    #[repr(C)]
    #[derive(Clone, Copy)]
    struct LuidAndAttributes {
        luid: Luid,
        attributes: u32,
    }
    #[repr(C)]
    struct TokenPrivileges {
        count: u32,
        privileges: [LuidAndAttributes; 1],
    }

    #[link(name = "advapi32")]
    extern "system" {
        fn OpenProcessToken(process: isize, access: u32, token: *mut isize) -> i32;
        fn LookupPrivilegeValueW(system: *const u16, name: *const u16, luid: *mut Luid) -> i32;
        fn AdjustTokenPrivileges(
            token: isize,
            disable_all: i32,
            new_state: *const TokenPrivileges,
            buffer_len: u32,
            previous: *mut TokenPrivileges,
            return_len: *mut u32,
        ) -> i32;
    }
    #[link(name = "kernel32")]
    extern "system" {
        fn GetCurrentProcess() -> isize;
        fn CloseHandle(h: isize) -> i32;
        fn GetLastError() -> u32;
        fn LoadLibraryW(name: *const u16) -> isize;
        fn GetProcAddress(module: isize, name: *const u8) -> *const c_void;
    }
    #[link(name = "user32")]
    extern "system" {
        fn ExitWindowsEx(flags: u32, reason: u32) -> i32;
        fn LockWorkStation() -> i32;
    }

    const TOKEN_ADJUST_PRIVILEGES: u32 = 0x0020;
    const TOKEN_QUERY: u32 = 0x0008;
    const SE_PRIVILEGE_ENABLED: u32 = 0x0002;
    const ERROR_NOT_ALL_ASSIGNED: u32 = 1300;
    const EWX_LOGOFF: u32 = 0x0000;
    const EWX_REBOOT: u32 = 0x0002;
    const EWX_POWEROFF: u32 = 0x0008;
    /// SHTDN_REASON_MAJOR_OTHER | SHTDN_REASON_MINOR_OTHER | SHTDN_REASON_FLAG_PLANNED
    const REASON_PLANNED_OTHER: u32 = 0x8000_0000;

    type SetSuspendStateFn = unsafe extern "system" fn(hibernate: u8, force: u8, wake_events_disabled: u8) -> u8;

    fn wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    fn last_error(what: &str) -> String {
        format!("{} failed (Windows error {})", what, unsafe { GetLastError() })
    }

    /// Restart, shut down and sleep need SeShutdownPrivilege switched on in our own token
    /// (every interactive user holds it, disabled). Nothing outside this process changes.
    fn enable_shutdown_privilege() -> Result<(), String> {
        unsafe {
            let mut token: isize = 0;
            if OpenProcessToken(GetCurrentProcess(), TOKEN_ADJUST_PRIVILEGES | TOKEN_QUERY, &mut token) == 0 {
                return Err(last_error("OpenProcessToken"));
            }
            let mut luid = Luid::default();
            let name = wide("SeShutdownPrivilege");
            if LookupPrivilegeValueW(std::ptr::null(), name.as_ptr(), &mut luid) == 0 {
                let e = last_error("LookupPrivilegeValue");
                CloseHandle(token);
                return Err(e);
            }
            let tp = TokenPrivileges {
                count: 1,
                privileges: [LuidAndAttributes { luid, attributes: SE_PRIVILEGE_ENABLED }],
            };
            let ok = AdjustTokenPrivileges(token, 0, &tp, 0, std::ptr::null_mut(), std::ptr::null_mut());
            let err = GetLastError();
            CloseHandle(token);
            if ok == 0 {
                return Err(format!("AdjustTokenPrivileges failed (Windows error {})", err));
            }
            if err == ERROR_NOT_ALL_ASSIGNED {
                return Err("This account isn't allowed to shut down or restart this PC".into());
            }
            Ok(())
        }
    }

    fn exit_windows(flags: u32, what: &str) -> Result<(), String> {
        if unsafe { ExitWindowsEx(flags, REASON_PLANNED_OTHER) } == 0 {
            return Err(last_error(what));
        }
        Ok(())
    }

    fn sleep() -> Result<(), String> {
        enable_shutdown_privilege()?;
        let f: SetSuspendStateFn = unsafe {
            let module = LoadLibraryW(wide("powrprof.dll").as_ptr());
            if module == 0 {
                return Err(last_error("Loading powrprof.dll"));
            }
            let p = GetProcAddress(module, c"SetSuspendState".as_ptr().cast());
            if p.is_null() {
                return Err("SetSuspendState is not available on this PC".into());
            }
            std::mem::transmute::<*const c_void, SetSuspendStateFn>(p)
        };
        // SetSuspendState returns only after the PC wakes up, so it runs off the command thread.
        // Sleep (not hibernate), not forced, wake timers left alone.
        std::thread::spawn(move || {
            if unsafe { f(0, 0, 0) } == 0 {
                eprintln!("[Lens] {}", last_error("SetSuspendState"));
            }
        });
        Ok(())
    }

    pub(super) fn run(action: PowerAction) -> Result<(), String> {
        match action {
            PowerAction::Lock => {
                if unsafe { LockWorkStation() } == 0 {
                    return Err(last_error("LockWorkStation"));
                }
                Ok(())
            }
            PowerAction::Sleep => sleep(),
            PowerAction::SignOut => exit_windows(EWX_LOGOFF, "Sign out"),
            PowerAction::Restart => {
                enable_shutdown_privilege()?;
                exit_windows(EWX_REBOOT, "Restart")
            }
            PowerAction::ShutDown => {
                enable_shutdown_privilege()?;
                exit_windows(EWX_POWEROFF, "Shut down")
            }
        }
    }
}

#[cfg(test)]
mod power_action_tests {
    use super::*;

    #[test]
    fn parses_every_action_the_ui_sends() {
        assert_eq!(parse_power_action("lock"), Ok(PowerAction::Lock));
        assert_eq!(parse_power_action("sleep"), Ok(PowerAction::Sleep));
        assert_eq!(parse_power_action("signout"), Ok(PowerAction::SignOut));
        assert_eq!(parse_power_action("restart"), Ok(PowerAction::Restart));
        assert_eq!(parse_power_action("shutdown"), Ok(PowerAction::ShutDown));
        assert!(parse_power_action("hibernate").is_err());
        assert!(parse_power_action("").is_err());
    }

    #[test]
    fn only_session_ending_actions_restore_the_taskbar() {
        assert!(!PowerAction::Lock.leaves_session());
        assert!(!PowerAction::Sleep.leaves_session());
        assert!(PowerAction::SignOut.leaves_session());
        assert!(PowerAction::Restart.leaves_session());
        assert!(PowerAction::ShutDown.leaves_session());
    }
}

// ===== System modules (battery, Wi-Fi, Bluetooth, keyboard, account, audio devices) =====
#[tauri::command]
pub(crate) async fn get_battery_cmd() -> win_system_modules::BatteryStatus {
    tauri::async_runtime::spawn_blocking(win_system_modules::battery_status).await.unwrap_or_default()
}
#[tauri::command]
pub(crate) async fn set_power_mode_cmd(mode: String) -> Result<win_system_modules::BatteryStatus, String> {
    tauri::async_runtime::spawn_blocking(move || win_system_modules::set_power_mode(&mode)).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub(crate) fn quit_lens(app: AppHandle) {
    restore_before_exit(&app);
    app.exit(0);
}

/// Everything Lens puts back before it exits: hooks and overlays off, windows restored, the
/// wallpaper host detached, the tray host gone, window styling reverted, the taskbar shown and,
/// if Lens is the shell, Explorer back. One list for Quit (here and in the tray menu) and for
/// "Restart to update" (win_update).
pub(crate) fn restore_before_exit(app: &AppHandle) {
    crate::app::safe_start::mark_started(); // a clean exit is never a failed start
    crate::app::integration::shutdown(Some(app));
    win_mcp::stop_server();
    win_previews::hide_previews();
    win_altdrag::stop_alt_drag();
    win_workspaces::restore_all_windows();
    win_wallpaper::detach_wallpaper_window();
    win_tray::stop_tray_host();
    // Handing over to an updated Lens: its windows keep their styling (the new Lens applies the
    // same), so no window repaints twice across the switch.
    if !crate::win_taskbar::held_for_update() {
        win_dwm_engine::revert_dwm_theme();
    }
    crate::win_taskbar::restore_taskbar_for_exit(); // and nothing may hide it again (B-132)
    win_shell::on_quit_restore_desktop(); // if Lens is the shell: bring Explorer back first
}

/// Swapping straight into an updated Lens (source_update::restart_into_build): let go of what
/// only one Lens can hold (hooks, hotkeys, tray, the MCP server, pointer, hidden workspaces), but
/// leave the Dock, the bars, the wallpaper and every window's styling on screen and the taskbar
/// hidden, so nothing flashes or repaints while the new one loads hidden. The new Lens takes over
/// the window styling only when it takes over the desktop (DESIGN.md §9.4).
pub(crate) fn release_for_update_swap(app: &AppHandle) {
    use tauri_plugin_global_shortcut::GlobalShortcutExt;
    crate::win_taskbar::hold_taskbar_for_update(); // every later exit step leaves it hidden
    crate::app::safe_start::mark_started(); // a clean exit is never a failed start
    crate::app::integration::shutdown(Some(app));
    crate::voice::shutdown();
    let _ = app.global_shortcut().unregister_all();
    win_mcp::stop_server();
    win_previews::hide_previews();
    win_altdrag::stop_alt_drag();
    win_workspaces::restore_all_windows();
    win_tray::stop_tray_host();
}

/// The new Lens didn't start: put back what the swap kept (taskbar, wallpaper, Explorer if Lens
/// was the shell).
pub(crate) fn finish_failed_update_swap(_app: &AppHandle) {
    crate::win_taskbar::release_taskbar_hold();
    crate::win_taskbar::restore_taskbar_for_exit();
    win_wallpaper::detach_wallpaper_window();
    win_shell::on_quit_restore_desktop();
}
