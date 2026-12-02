//! Real Windows icons and thumbnails for the file lists in Lens flyouts (the Desktop drawer,
//! Organise, search, recent files). Settings › Theme › Icons › "File and folder icons" picks
//! between these ("Windows", the default) and Lens's minimal line icons.
//!
//! Nothing here runs on the main thread. A request first checks the cache on a blocking-pool
//! thread; a miss goes to a small pool of COM (STA) worker threads that ask the shell through
//! `IShellItemImageFactory`, the same call File Explorer uses: proper folder icons, app and
//! file-type icons, and thumbnails for pictures and videos where Windows has one. A caller waits
//! at most [`WAIT`]; a slow thumbnail keeps going in the background and lands in the cache for the
//! next ask, so a flyout never waits on a shell extension.
//!
//! The cache keys on path, size, mode and the file's modified time, and is bounded by bytes.

use std::collections::{HashMap, VecDeque};
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

/// How long a caller waits for a worker before falling back to the minimal icon.
pub const WAIT: Duration = Duration::from_millis(2500);
/// Worker threads. Few on purpose: shell extensions are not always quick, and icons are cheap.
const WORKERS: usize = 3;
/// Cache budget (data URLs).
const CACHE_BYTES: usize = 24 * 1024 * 1024;
/// Pixel sizes Lens asks for; requests round up to the next one so the cache stays small.
const SIZES: [u32; 7] = [16, 24, 32, 48, 64, 96, 128];

/// Rounds a requested pixel size up to the next size Lens fetches (capped at the largest).
pub fn bucket(px: u32) -> u32 {
    SIZES.iter().copied().find(|&s| s >= px).unwrap_or(SIZES[SIZES.len() - 1])
}

/// Paths the shell is asked about: absolute local or UNC paths, and packaged apps in the Apps
/// folder. Lens pins (`lens-app:…`), URLs and relative names are refused.
pub fn is_askable(path: &str) -> bool {
    let p = path.trim();
    if p.is_empty() || p.len() > 1024 || p.contains('\0') {
        return false;
    }
    let b = p.as_bytes();
    let drive = b.len() >= 3 && b[0].is_ascii_alphabetic() && b[1] == b':' && (b[2] == b'\\' || b[2] == b'/');
    drive || p.starts_with("\\\\") || is_apps_folder_item(p)
}

/// A packaged app's Apps-folder name (`shell:AppsFolder\<AppUserModelID>`, see
/// `sys_telemetry::packaged_apps`). The shell resolves it like a path.
pub fn is_apps_folder_item(path: &str) -> bool {
    use crate::sys_telemetry::{is_packaged_app_id, APPS_FOLDER_PREFIX};
    let p = path.trim();
    let n = APPS_FOLDER_PREFIX.len();
    match (p.get(..n), p.get(n..)) {
        (Some(head), Some(id)) => head.eq_ignore_ascii_case(APPS_FOLDER_PREFIX) && is_packaged_app_id(id),
        _ => false,
    }
}

/// Network paths get icons only: a thumbnail there means reading the file over the network.
pub fn thumbs_allowed(path: &str, want_thumb: bool) -> bool {
    want_thumb && !path.trim().starts_with("\\\\")
}

fn key(path: &str, size: u32, thumb: bool) -> String {
    format!("{}|{}|{}", size, if thumb { 't' } else { 'i' }, path.to_lowercase())
}

/// A small byte-bounded cache, oldest first out.
#[derive(Default)]
pub struct Cache {
    map: HashMap<String, (u64, String)>,
    order: VecDeque<String>,
    bytes: usize,
    cap: usize,
}

impl Cache {
    pub fn with_cap(cap: usize) -> Self {
        Self { cap, ..Default::default() }
    }

    /// The cached icon for `k`, if it was fetched for the same modified time.
    pub fn get(&self, k: &str, stamp: u64) -> Option<String> {
        self.map.get(k).filter(|(s, _)| *s == stamp).map(|(_, url)| url.clone())
    }

    pub fn put(&mut self, k: String, stamp: u64, url: String) {
        if url.len() > self.cap {
            return;
        }
        if let Some((_, old)) = self.map.remove(&k) {
            self.bytes -= old.len();
            self.order.retain(|o| o != &k);
        }
        self.bytes += url.len();
        self.order.push_back(k.clone());
        self.map.insert(k, (stamp, url));
        while self.bytes > self.cap {
            let Some(oldest) = self.order.pop_front() else { break };
            if let Some((_, old)) = self.map.remove(&oldest) {
                self.bytes -= old.len();
            }
        }
    }

    #[cfg(test)]
    pub fn len(&self) -> usize {
        self.map.len()
    }

    #[cfg(test)]
    pub fn bytes(&self) -> usize {
        self.bytes
    }
}

fn cache() -> &'static Mutex<Cache> {
    static C: OnceLock<Mutex<Cache>> = OnceLock::new();
    C.get_or_init(|| Mutex::new(Cache::with_cap(CACHE_BYTES)))
}

/// The file's modified time in seconds (0 when unknown), so an edited picture gets a new thumbnail.
fn stamp(path: &str) -> u64 {
    std::fs::metadata(path)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// Straight (not premultiplied) RGBA from the BGRA, premultiplied pixels the shell hands back.
/// Bitmaps without any alpha (JPEG thumbnails) come back opaque.
#[cfg_attr(not(windows), allow(dead_code))]
pub fn bgra_premul_to_rgba(bgra: &mut [u8]) {
    let any_alpha = bgra.chunks_exact(4).any(|px| px[3] != 0);
    for px in bgra.chunks_exact_mut(4) {
        px.swap(0, 2);
        if !any_alpha {
            px[3] = 255;
            continue;
        }
        let a = px[3] as u32;
        if a == 0 {
            px[0] = 0;
            px[1] = 0;
            px[2] = 0;
        } else if a < 255 {
            for c in &mut px[..3] {
                *c = ((*c as u32 * 255 + a / 2) / a).min(255) as u8;
            }
        }
    }
}

#[cfg_attr(not(windows), allow(dead_code))]
pub fn rgba_to_png_data_url(rgba: &[u8], width: u32, height: u32) -> Option<String> {
    use base64::Engine;
    let mut png_buf = Vec::new();
    {
        let mut encoder = png::Encoder::new(&mut png_buf, width, height);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        let mut writer = encoder.write_header().ok()?;
        writer.write_image_data(rgba).ok()?;
    }
    Some(format!(
        "data:image/png;base64,{}",
        base64::engine::general_purpose::STANDARD.encode(&png_buf)
    ))
}

/// The icon (or thumbnail when `thumb`) for `path` as a PNG data URL, at `size` px (bucketed).
/// Blocking: call from a blocking-pool thread, never the main thread.
pub fn icon(path: &str, size: u32, thumb: bool) -> Option<String> {
    if !is_askable(path) {
        return None;
    }
    let size = bucket(size.max(1));
    let thumb = thumbs_allowed(path, thumb);
    let k = key(path, size, thumb);
    let st = stamp(path);
    if let Some(hit) = cache().lock().ok().and_then(|c| c.get(&k, st)) {
        return Some(hit);
    }
    let rx = pool::submit(path.to_string(), size, thumb)?;
    let url = rx.recv_timeout(WAIT).ok().flatten()?;
    Some(url)
}

/// Called by a worker when a fetch finishes (also after its caller stopped waiting).
fn remember(path: &str, size: u32, thumb: bool, url: &str) {
    if let Ok(mut c) = cache().lock() {
        c.put(key(path, size, thumb), stamp(path), url.to_string());
    }
}

mod pool {
    use std::sync::mpsc::{channel, sync_channel, Receiver, Sender};
    use std::sync::{Mutex, OnceLock};

    pub struct Job {
        pub path: String,
        pub size: u32,
        pub thumb: bool,
        pub reply: std::sync::mpsc::SyncSender<Option<String>>,
    }

    fn sender() -> Option<&'static Mutex<Sender<Job>>> {
        static TX: OnceLock<Option<Mutex<Sender<Job>>>> = OnceLock::new();
        TX.get_or_init(|| {
            let (tx, rx) = channel::<Job>();
            let rx = std::sync::Arc::new(Mutex::new(rx));
            let mut started = 0;
            for i in 0..super::WORKERS {
                let rx = rx.clone();
                if std::thread::Builder::new()
                    .name(format!("lens-shell-icons-{i}"))
                    .spawn(move || worker(rx))
                    .is_ok()
                {
                    started += 1;
                }
            }
            (started > 0).then(|| Mutex::new(tx))
        })
        .as_ref()
    }

    pub fn submit(path: String, size: u32, thumb: bool) -> Option<Receiver<Option<String>>> {
        let (reply, rx) = sync_channel(1);
        sender()?.lock().ok()?.send(Job { path, size, thumb, reply }).ok()?;
        Some(rx)
    }

    fn worker(rx: std::sync::Arc<Mutex<Receiver<Job>>>) {
        let _com = super::platform::ComApartment::enter();
        loop {
            let job = {
                let Ok(guard) = rx.lock() else { return };
                match guard.recv() {
                    Ok(job) => job,
                    Err(_) => return,
                }
            };
            let (path, size, thumb) = (job.path.clone(), job.size, job.thumb);
            let url = crate::failsafe::guard::ffi_guard("shell_icons.fetch", None, || {
                super::platform::fetch(&path, size, thumb)
            });
            if let Some(u) = &url {
                super::remember(&path, size, thumb, u);
            }
            let _ = job.reply.try_send(url);
        }
    }
}

#[cfg(windows)]
mod platform {
    use windows::core::{HSTRING, PCWSTR};
    use windows::Win32::Foundation::SIZE;
    use windows::Win32::Graphics::Gdi::{
        CreateCompatibleDC, DeleteDC, DeleteObject, GetDIBits, GetObjectW, BITMAP, BITMAPINFO,
        BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, HBITMAP,
    };
    use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED};
    use windows::Win32::UI::Shell::{
        IShellItemImageFactory, SHCreateItemFromParsingName, SIIGBF, SIIGBF_BIGGERSIZEOK,
        SIIGBF_ICONONLY, SIIGBF_RESIZETOFIT,
    };

    /// COM for the life of a worker thread.
    pub struct ComApartment(bool);
    impl ComApartment {
        pub fn enter() -> Self {
            Self(unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) }.is_ok())
        }
    }
    impl Drop for ComApartment {
        fn drop(&mut self) {
            if self.0 {
                unsafe { CoUninitialize() };
            }
        }
    }

    pub fn fetch(path: &str, size: u32, thumb: bool) -> Option<String> {
        unsafe {
            let wide = HSTRING::from(path);
            let factory: IShellItemImageFactory =
                SHCreateItemFromParsingName(PCWSTR(wide.as_ptr()), None).ok()?;
            let mode = if thumb { SIIGBF_RESIZETOFIT } else { SIIGBF_ICONONLY };
            let flags = SIIGBF(mode.0 | SIIGBF_BIGGERSIZEOK.0);
            let side = size as i32;
            let hbm = factory.GetImage(SIZE { cx: side, cy: side }, flags).ok()?;
            let out = hbitmap_to_png(hbm);
            let _ = DeleteObject(hbm);
            out
        }
    }

    unsafe fn hbitmap_to_png(hbm: HBITMAP) -> Option<String> {
        let mut bmp = BITMAP::default();
        if GetObjectW(hbm, std::mem::size_of::<BITMAP>() as i32, Some(&mut bmp as *mut BITMAP as *mut _)) == 0 {
            return None;
        }
        let width = bmp.bmWidth.unsigned_abs();
        let height = bmp.bmHeight.unsigned_abs();
        if width == 0 || height == 0 || width > 1024 || height > 1024 {
            return None;
        }
        let hdc = CreateCompatibleDC(None);
        let mut bmi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: width as i32,
                biHeight: -(height as i32), // top-down
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            },
            ..Default::default()
        };
        let mut px = vec![0u8; (width * height * 4) as usize];
        let lines = GetDIBits(hdc, hbm, 0, height, Some(px.as_mut_ptr() as *mut _), &mut bmi, DIB_RGB_COLORS);
        let _ = DeleteDC(hdc);
        if lines == 0 {
            return None;
        }
        super::bgra_premul_to_rgba(&mut px);
        super::rgba_to_png_data_url(&px, width, height)
    }
}

#[cfg(not(windows))]
mod platform {
    pub struct ComApartment;
    impl ComApartment {
        pub fn enter() -> Self {
            ComApartment
        }
    }
    pub fn fetch(_path: &str, _size: u32, _thumb: bool) -> Option<String> {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sizes_round_up_to_a_bucket() {
        assert_eq!(bucket(1), 16);
        assert_eq!(bucket(16), 16);
        assert_eq!(bucket(17), 24);
        assert_eq!(bucket(40), 48);
        assert_eq!(bucket(500), 128);
    }

    #[test]
    fn only_absolute_paths_are_asked() {
        assert!(is_askable("C:\\Users\\me\\Desktop\\a.zip"));
        assert!(is_askable("d:/stuff"));
        assert!(is_askable("\\\\nas\\share\\x.txt"));
        assert!(!is_askable(""));
        assert!(!is_askable("lens-app:timer"));
        assert!(!is_askable("notepad.exe"));
        assert!(!is_askable("https://example.com"));
        assert!(is_askable("shell:AppsFolder\\Claude_pzs8sxrjxfjjc!Claude"));
        assert!(!is_askable("shell:AppsFolder\\"));
        assert!(!is_askable("shell:AppsFolder\\..\\..\\Windows\\x.exe"));
        assert!(!is_askable("shell:startup"));
        assert!(!is_askable("C:\\a\0b"));
    }

    #[test]
    fn network_paths_never_read_thumbnails() {
        assert!(thumbs_allowed("C:\\p.jpg", true));
        assert!(!thumbs_allowed("C:\\p.jpg", false));
        assert!(!thumbs_allowed("\\\\nas\\p.jpg", true));
    }

    #[test]
    fn cache_keys_on_modified_time_and_stays_in_budget() {
        let mut c = Cache::with_cap(10);
        c.put("a".into(), 1, "12345".into());
        assert_eq!(c.get("a", 1).as_deref(), Some("12345"));
        assert_eq!(c.get("a", 2), None, "an edited file asks again");
        c.put("b".into(), 1, "12345".into());
        c.put("c".into(), 1, "123".into());
        assert_eq!(c.get("a", 1), None, "oldest goes first");
        assert!(c.bytes() <= 10);
        assert_eq!(c.len(), 2);
        c.put("b".into(), 2, "1".into());
        assert_eq!(c.get("b", 2).as_deref(), Some("1"));
        assert_eq!(c.bytes(), 4);
        c.put("huge".into(), 1, "x".repeat(11));
        assert_eq!(c.get("huge", 1), None);
    }

    #[test]
    fn premultiplied_pixels_come_back_straight() {
        // Half-transparent white, premultiplied, BGRA.
        let mut px = vec![128, 128, 128, 128, 0, 0, 255, 255, 9, 9, 9, 0];
        bgra_premul_to_rgba(&mut px);
        assert_eq!(&px[0..4], &[255, 255, 255, 128]);
        assert_eq!(&px[4..8], &[255, 0, 0, 255], "B and R swap");
        assert_eq!(&px[8..12], &[0, 0, 0, 0]);
    }

    #[test]
    fn bitmaps_without_alpha_are_opaque() {
        let mut px = vec![10, 20, 30, 0, 40, 50, 60, 0];
        bgra_premul_to_rgba(&mut px);
        assert_eq!(px, vec![30, 20, 10, 255, 60, 50, 40, 255]);
    }

    #[test]
    fn refused_paths_never_reach_the_workers() {
        assert_eq!(icon("lens-app:timer", 32, true), None);
    }
}
