//! Explorer's desktop icons, through the documented shell interfaces only: `IShellWindows` finds
//! the desktop's view, `IFolderView` reads each icon's position and moves one with
//! `SelectAndPositionItems(SVSI_POSITIONITEM)`, which is exactly what a drag on the desktop does.
//! Nothing is injected into Explorer, no memory of it is written, no files and no registry keys
//! are touched; Explorer saves the positions itself, as it does after any drag.
//!
//! Must run on a thread that called `CoInitializeEx(COINIT_APARTMENTTHREADED)`.

use super::plan::{Icon, Pt};

/// What one read of the desktop found.
pub struct Desktop {
    pub icons: Vec<Icon>,
    /// Explorer's grid spacing (physical px of the desktop window).
    pub spacing: Pt,
    pub auto_arrange: bool,
    #[cfg(windows)]
    view: imp::View,
}

#[cfg(windows)]
mod imp {
    use super::super::plan::{Icon, Pt};
    use windows::core::{Interface, PCWSTR, PWSTR, VARIANT};
    use windows::Win32::Foundation::{HWND, POINT, S_OK};
    use windows::Win32::Graphics::Gdi::ClientToScreen;
    use windows::Win32::System::Com::{CoCreateInstance, CoTaskMemFree, IServiceProvider, CLSCTX_LOCAL_SERVER};
    use windows::Win32::UI::Shell::Common::{ITEMIDLIST, STRRET};
    use windows::Win32::UI::Shell::{
        IEnumIDList, IFolderView, IFolderView2, IShellBrowser, IShellFolder, IShellWindows, ShellWindows, StrRetToStrW, CSIDL_DESKTOP, FWF_AUTOARRANGE,
        SHGDN_FORPARSING, SID_STopLevelBrowser, SVGIO_ALLVIEW, SVSI_POSITIONITEM, SWC_DESKTOP, SWFO_NEEDDISPATCH,
    };
    use windows::Win32::UI::WindowsAndMessaging::FindWindowExW;

    pub struct View {
        fv: IFolderView,
        /// Screen position of the desktop list's client (0, 0): icon positions are relative to it.
        origin: Pt,
        /// Each icon's key and its item id (owned; freed on drop).
        items: Vec<(String, *mut ITEMIDLIST)>,
    }

    impl Drop for View {
        fn drop(&mut self) {
            for (_, pidl) in self.items.drain(..) {
                unsafe { CoTaskMemFree(Some(pidl as *const _)) };
            }
        }
    }

    fn e(what: &str) -> impl Fn(windows::core::Error) -> String + '_ {
        move |err| format!("{what}: {err}")
    }

    unsafe fn desktop_view() -> Result<(IFolderView, HWND), String> {
        let windows: IShellWindows = CoCreateInstance(&ShellWindows, None, CLSCTX_LOCAL_SERVER).map_err(e("shell windows"))?;
        let loc = VARIANT::from(CSIDL_DESKTOP as i32);
        let root = VARIANT::default();
        let mut hwnd = 0i32;
        let disp = windows.FindWindowSW(&loc, &root, SWC_DESKTOP, &mut hwnd, SWFO_NEEDDISPATCH).map_err(e("desktop window"))?;
        let sp: IServiceProvider = disp.cast().map_err(e("service provider"))?;
        let browser: IShellBrowser = sp.QueryService(&SID_STopLevelBrowser).map_err(e("desktop browser"))?;
        let view = browser.QueryActiveShellView().map_err(e("desktop view"))?;
        let defview = view.GetWindow().map_err(e("desktop view window"))?;
        let class: Vec<u16> = "SysListView32\0".encode_utf16().collect();
        let list = FindWindowExW(defview, HWND::default(), PCWSTR(class.as_ptr()), PCWSTR::null()).map_err(e("desktop list"))?;
        let fv: IFolderView = view.cast().map_err(e("folder view"))?;
        Ok((fv, if list.0.is_null() { defview } else { list }))
    }

    pub fn read() -> Result<super::Desktop, String> {
        unsafe {
            let (fv, list) = desktop_view()?;
            let mut o = POINT { x: 0, y: 0 };
            let _ = ClientToScreen(list, &mut o);
            let mut spacing = POINT::default();
            let _ = fv.GetSpacing(&mut spacing);
            let auto_arrange = fv
                .cast::<IFolderView2>()
                .ok()
                .and_then(|f2| f2.GetCurrentFolderFlags().ok())
                .map(|flags| flags & FWF_AUTOARRANGE.0 as u32 != 0)
                .unwrap_or(false);
            let folder: IShellFolder = fv.GetFolder().map_err(e("desktop folder"))?;
            let list_ids: IEnumIDList = fv.Items(SVGIO_ALLVIEW).map_err(e("desktop items"))?;
            let mut view = View { fv: fv.clone(), origin: (o.x, o.y), items: Vec::new() };
            let mut icons = Vec::new();
            // A desktop with more icons than this is not something to plan around one by one.
            for _ in 0..5000 {
                let mut one = [std::ptr::null_mut::<ITEMIDLIST>(); 1];
                let mut got = 0u32;
                if list_ids.Next(&mut one, Some(&mut got)) != S_OK || got == 0 || one[0].is_null() {
                    break;
                }
                let pidl = one[0];
                let mut name = STRRET::default();
                let key = if folder.GetDisplayNameOf(pidl, SHGDN_FORPARSING, &mut name).is_ok() {
                    let mut s = PWSTR::null();
                    if StrRetToStrW(&mut name, Some(pidl), &mut s).is_ok() && !s.is_null() {
                        let k = s.to_string().unwrap_or_default();
                        CoTaskMemFree(Some(s.0 as *const _));
                        k
                    } else {
                        String::new()
                    }
                } else {
                    String::new()
                };
                match fv.GetItemPosition(pidl) {
                    Ok(p) if !key.is_empty() => {
                        icons.push(Icon { key: key.clone(), at: (p.x + o.x, p.y + o.y) });
                        view.items.push((key, pidl));
                    }
                    _ => CoTaskMemFree(Some(pidl as *const _)),
                }
            }
            Ok(super::Desktop { icons, spacing: (spacing.x, spacing.y), auto_arrange, view })
        }
    }

    pub fn place(view: &View, moves: &[(String, Pt)]) -> usize {
        let mut done = 0;
        for (key, to) in moves {
            let Some((_, pidl)) = view.items.iter().find(|(k, _)| k == key) else { continue };
            let pt = POINT { x: to.0 - view.origin.0, y: to.1 - view.origin.1 };
            let ids = [*pidl as *const ITEMIDLIST];
            let ok = unsafe { view.fv.SelectAndPositionItems(1, ids.as_ptr(), Some(&pt), SVSI_POSITIONITEM.0 as u32) }.is_ok();
            if ok {
                done += 1;
            }
        }
        done
    }
}

#[cfg(windows)]
pub fn read() -> Result<Desktop, String> {
    imp::read()
}

#[cfg(not(windows))]
pub fn read() -> Result<Desktop, String> {
    Err("Desktop icons are only on Windows.".into())
}

impl Desktop {
    /// Moves each icon to its new top-left on screen; returns how many moved.
    #[cfg(windows)]
    pub fn place(&self, moves: &[(String, Pt)]) -> usize {
        imp::place(&self.view, moves)
    }

    #[cfg(not(windows))]
    pub fn place(&self, _moves: &[(String, Pt)]) -> usize {
        0
    }
}

/// Runs `f` with COM set up for this thread (single-threaded apartment), once per thread.
#[cfg(windows)]
pub fn com_thread_init() {
    use windows::Win32::System::Com::{CoInitializeEx, COINIT_APARTMENTTHREADED};
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
    }
}

#[cfg(not(windows))]
pub fn com_thread_init() {}
