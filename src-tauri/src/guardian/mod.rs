//! The guardian: a tiny separate process that hands Windows back the moment Lens ends, however
//! it ends (docs/FAILSAFE.md §11).
//!
//! Lens's own exit paths (Quit, the panic hook, closing the console) already put everything back,
//! but a process that is killed (Task Manager, `taskkill /F`), crashes in native code, overflows
//! its stack or loses its session runs none of them, and the person was left with no taskbar,
//! see-through windows and apps stuck on top. So:
//!
//! 1. **Journal.** Lens keeps `lens-<pid>.json` in `%LOCALAPPDATA%\LensUI\guardian` up to date
//!    (within a second, and at once when the taskbar is hidden or shown): what it has changed
//!    outside itself right now (`journal.rs`).
//! 2. **Guardian.** At start-up Lens starts `lens-guardian-….exe --lens-guardian <pid>`, a copy
//!    of its own exe that never opens a window or loads a web view. It is started through a
//!    short-lived launcher, so it is not Lens's child: "End process tree" and `taskkill /T` leave
//!    it running. It waits on the Lens process. When Lens ends without saying it put things back,
//!    the guardian reads the journal and restores the taskbar, the desktop icons, every window
//!    Lens made see-through, recoloured, pinned on top or minimised, the wallpaper and the tray
//!    icons, then exits. If the guardian itself is killed, Lens starts a new one.
//! 3. **Hangs.** While Lens is alive, the guardian pings Lens's UI thread every second or two.
//!    After 6 s without an answer it brings the taskbar and desktop icons back (Lens hides them
//!    again when it recovers); after 20 s it asks once whether to close Lens.
//! 4. **Next sign-in.** While the taskbar is hidden, a release build keeps a per-user RunOnce
//!    entry (`lens-ui.exe --restore-windows`). A clean exit removes it. If the PC lost power or
//!    the session ended with Lens and its guardian gone, the entry runs once at the next sign-in
//!    and takes the taskbar out of auto-hide. Every Lens start does the same sweep first.
//! 5. **Updates.** The instant-swap update marks the journal as a handover to the new Lens's
//!    process: the old guardian then leaves the taskbar hidden for as long as the new Lens runs.
//!    The guardian runs from its own copy of the exe, so the installer and the source-folder
//!    update can always replace `lens-ui.exe`.
//!
//! Nothing here touches Shell, Winlogon, ProfileList or any sign-in setting. The only registry
//! value is the RunOnce entry above (change registry row `crash-guardian`).

pub mod journal;
#[cfg(windows)]
pub mod win;

use journal::{Journal, LensState};
use std::path::PathBuf;

/// `lens-guardian.exe --lens-guardian <pid> <created>`: be the guardian of that Lens.
pub const GUARDIAN_FLAG: &str = "--lens-guardian";
/// `--lens-guardian-launch <pid> <created>`: start the guardian detached and exit with its pid.
pub const LAUNCH_FLAG: &str = "--lens-guardian-launch";
/// `lens-ui.exe --restore-windows`: put back what a Lens that is gone left behind, then exit.
pub const RESTORE_FLAG: &str = "--restore-windows";
/// Set to 1 to start Lens without a guardian (debugging only).
pub const NO_GUARDIAN_ENV: &str = "LENS_NO_GUARDIAN";

/// `%LOCALAPPDATA%\LensUI\guardian`: journals and the guardian's copy of the exe. Local, not
/// roaming: window handles and process ids mean nothing on another PC.
pub fn guardian_dir() -> PathBuf {
    #[cfg(test)]
    {
        std::env::temp_dir().join(format!("lensui-test-{}", std::process::id())).join("guardian")
    }
    #[cfg(not(test))]
    {
        let base = std::env::var_os("LOCALAPPDATA").map(PathBuf::from).unwrap_or_else(std::env::temp_dir);
        base.join("LensUI").join("guardian")
    }
}

fn journal_path(pid: u32) -> PathBuf {
    guardian_dir().join(journal::file_name(pid))
}

fn hang_marker_path(pid: u32) -> PathBuf {
    guardian_dir().join(journal::hang_marker_name(pid))
}

pub fn read_journal(pid: u32) -> Option<Journal> {
    journal::parse(&std::fs::read_to_string(journal_path(pid)).ok()?)
}

/// Every readable journal in the folder.
pub fn read_all() -> Vec<Journal> {
    let Ok(rd) = std::fs::read_dir(guardian_dir()) else { return Vec::new() };
    rd.flatten()
        .filter_map(|e| journal::pid_from_file_name(&e.file_name().to_string_lossy()))
        .filter_map(read_journal)
        .collect()
}

/// Written whole and renamed into place, so the guardian never reads half a file.
pub fn write_journal(j: &Journal) -> std::io::Result<()> {
    let dir = guardian_dir();
    std::fs::create_dir_all(&dir)?;
    let tmp = dir.join(format!("{}.tmp", journal::file_name(j.pid)));
    std::fs::write(&tmp, serde_json::to_vec(j).unwrap_or_default())?;
    std::fs::rename(&tmp, journal_path(j.pid))
}

pub fn remove_journal(pid: u32) {
    let _ = std::fs::remove_file(journal_path(pid));
    let _ = std::fs::remove_file(hang_marker_path(pid));
}

const LOG_MAX_BYTES: u64 = 256 * 1024;

/// One line in `%APPDATA%\LensUI\logs\guardian.log` (kept under 256 KB, one older file kept).
pub fn log(line: &str) {
    use std::io::Write;
    let dir = crate::config::config_dir().join("logs");
    let _ = std::fs::create_dir_all(&dir);
    let path = dir.join("guardian.log");
    if std::fs::metadata(&path).map(|m| m.len() > LOG_MAX_BYTES).unwrap_or(false) {
        let _ = std::fs::rename(&path, dir.join("guardian.old.log"));
    }
    let secs = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(&path) {
        let _ = writeln!(f, "{secs} [{}] {line}", std::process::id());
    }
}

// ================================================================================ Lens's side

#[cfg(windows)]
mod live {
    use super::journal::{self, Journal, LensState};
    use super::*;
    use std::sync::{Condvar, Mutex, OnceLock};
    use std::time::{Duration, Instant};

    pub(super) struct Live {
        pub journal: Journal,
        /// Flags taken over from the Lens this one replaced in an update swap, until this Lens
        /// has hidden the taskbar itself (or a minute has passed).
        pub inherited: Option<Journal>,
        pub started: Instant,
        pub signin_entry: bool,
        pub written: bool,
    }

    pub(super) fn live() -> &'static (Mutex<Option<Live>>, Condvar) {
        static L: OnceLock<(Mutex<Option<Live>>, Condvar)> = OnceLock::new();
        L.get_or_init(|| (Mutex::new(None), Condvar::new()))
    }

    /// What Lens has changed outside itself right now, read from the modules that change it.
    fn snapshot(l: &Live) -> Journal {
        let mut j = l.journal.clone();
        j.taskbar_hidden = crate::win_taskbar::taskbar_hidden_by_lens();
        j.desktop_icons_hidden = crate::win_taskbar::is_desktop_icons_hidden();
        let (layered, styled) = crate::win_dwm_engine::tracked_windows();
        j.layered = journal::tidy(layered);
        j.styled = journal::tidy(styled);
        j.pinned = journal::tidy(crate::win_focus_dim::pinned_hwnds());
        j.minimized = journal::tidy(crate::win_workspaces::lens_minimized_windows());
        j.wallpaper_attached = crate::win_wallpaper::is_attached();
        j.tray_host = crate::win_tray::tray_host_hwnd() != 0;
        if let Some(prev) = &l.inherited {
            j.inherit_from(prev);
        }
        j
    }

    /// The RunOnce entry exists only in release builds (a development build needs its dev server
    /// and would open a console at sign-in) and only while the taskbar is hidden. A handover keeps
    /// it: the updated Lens hides the taskbar too.
    fn want_signin_entry(j: &Journal) -> bool {
        cfg!(not(debug_assertions)) && j.state != LensState::Clean && j.taskbar_hidden
    }

    fn signin_command() -> Option<String> {
        let exe = std::env::current_exe().ok()?;
        Some(format!("\"{}\" {}", exe.display(), RESTORE_FLAG))
    }

    pub(super) fn sync_signin_entry(l: &mut Live) {
        let want = want_signin_entry(&l.journal);
        if want == l.signin_entry {
            return;
        }
        let r = if want { signin_command().map(|c| win::set_restore_at_signin(Some(&c))).unwrap_or(Ok(())) } else { win::set_restore_at_signin(None) };
        match r {
            Ok(()) => l.signin_entry = want,
            Err(e) => {
                log(&format!("sign-in restore entry: {e}"));
                l.signin_entry = want; // do not retry every second
            }
        }
    }

    /// Keeps the journal current: at most once a second, at once after `poke`.
    pub(super) fn journal_thread() {
        let (lock, wake) = live();
        let mut guard = lock.lock().unwrap_or_else(|e| e.into_inner());
        loop {
            let Some(l) = guard.as_mut() else { return };
            if l.journal.state == LensState::Clean {
                return;
            }
            if l.inherited.is_some() && (crate::win_taskbar::taskbar_hidden_by_lens() || l.started.elapsed() > Duration::from_secs(60)) {
                l.inherited = None;
            }
            let snap = snapshot(l);
            if !l.written || !snap.same_changes(&l.journal) {
                l.journal = snap;
                l.written = write_journal(&l.journal).is_ok();
                sync_signin_entry(l);
            }
            guard = wake.wait_timeout(guard, Duration::from_millis(1000)).map(|(g, _)| g).unwrap_or_else(|e| e.into_inner().0);
        }
    }

    /// Whether this Lens is done with its guardian (it exited cleanly or handed over).
    pub(super) fn stopping() -> bool {
        crate::win_taskbar::exiting()
            || live().0.lock().map(|g| g.as_ref().map(|l| l.journal.state != LensState::Running).unwrap_or(true)).unwrap_or(true)
    }
}

#[cfg(windows)]
mod keeper {
    use super::*;
    use std::os::windows::process::CommandExt;
    use std::process::{Command, Stdio};

    const CREATE_NEW_PROCESS_GROUP: u32 = 0x0000_0200;
    const CREATE_BREAKAWAY_FROM_JOB: u32 = 0x0100_0000;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    /// Guardians started per Lens run before Lens gives up (one that keeps dying is broken).
    const MAX_LAUNCHES: u32 = 5;

    /// Starts `exe args` hidden, out of Lens's job when the job allows it, with no inherited
    /// standard handles.
    pub(super) fn spawn_hidden(exe: &std::path::Path, args: &[String]) -> std::io::Result<std::process::Child> {
        let base = CREATE_NO_WINDOW | CREATE_NEW_PROCESS_GROUP;
        let run = |flags: u32| {
            Command::new(exe).args(args).creation_flags(flags).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn()
        };
        // A job that does not allow breakaway refuses the flag: start inside it instead.
        run(base | CREATE_BREAKAWAY_FROM_JOB).or_else(|_| run(base))
    }

    /// The exe the guardian runs from: a copy of this one in the guardian folder (made once per
    /// build), or this exe itself if the copy cannot be made.
    fn guardian_exe() -> PathBuf {
        let Ok(current) = std::env::current_exe() else { return PathBuf::from("lens-ui.exe") };
        let Ok(meta) = std::fs::metadata(&current) else { return current };
        let modified = meta.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_secs()).unwrap_or(0);
        let dir = guardian_dir();
        let name = journal::guardian_exe_name(meta.len(), modified);
        let target = dir.join(&name);
        let ready = std::fs::metadata(&target).map(|m| m.len() == meta.len()).unwrap_or(false);
        if !ready {
            let tmp = dir.join(format!("{name}.{}.tmp", std::process::id()));
            let copied = std::fs::create_dir_all(&dir).is_ok() && std::fs::copy(&current, &tmp).is_ok() && std::fs::rename(&tmp, &target).is_ok();
            if !copied {
                let _ = std::fs::remove_file(&tmp);
                log("could not copy the guardian exe; running it from the Lens exe");
                return current;
            }
        }
        // Older copies (a guardian still running from one keeps it; it goes next time).
        if let Ok(rd) = std::fs::read_dir(&dir) {
            for e in rd.flatten() {
                let n = e.file_name().to_string_lossy().to_string();
                if n != name && (journal::is_guardian_exe_name(&n) || (n.starts_with("lens-guardian-") && n.ends_with(".tmp"))) {
                    let _ = std::fs::remove_file(e.path());
                }
            }
        }
        target
    }

    /// Starts the guardian through the launcher, so it is not Lens's child. Returns its pid.
    fn launch(exe: &std::path::Path, pid: u32, created: u64) -> Option<u32> {
        let mut child = spawn_hidden(exe, &[LAUNCH_FLAG.into(), pid.to_string(), created.to_string()]).ok()?;
        let status = child.wait().ok()?;
        status.code().filter(|c| *c > 0).map(|c| c as u32)
    }

    /// Starts the guardian and starts it again if it is killed, until Lens exits.
    pub(super) fn run(pid: u32, created: u64) {
        let exe = guardian_exe();
        let mut launches = 0u32;
        while !live::stopping() && launches < MAX_LAUNCHES {
            launches += 1;
            let Some(gpid) = launch(&exe, pid, created) else {
                log("could not start the guardian");
                std::thread::sleep(std::time::Duration::from_secs(5));
                continue;
            };
            eprintln!("[Lens] Guardian {gpid} is watching this Lens.");
            let Some(watched) = win::Watched::open(gpid, 0) else { continue };
            while !watched.ended_within(1000) {
                if live::stopping() {
                    return;
                }
            }
            if live::stopping() {
                return;
            }
            log(&format!("guardian {gpid} ended while Lens runs; starting another"));
            std::thread::sleep(std::time::Duration::from_secs(2));
        }
        if launches >= MAX_LAUNCHES && !live::stopping() {
            log("the guardian keeps ending; Lens carries on without one this run");
        }
    }
}

/// Called early in `run()`, after the sign-in gate and before anything is hidden: puts back what
/// a Lens that is gone left behind, starts this Lens's journal and its guardian.
pub fn start() {
    #[cfg(windows)]
    {
        use std::time::Instant;
        let pid = std::process::id();
        let created = win::current_process_created();
        let swept = sweep(pid);
        if swept > 0 {
            eprintln!("[Lens] Put back what {swept} earlier Lens run(s) left behind.");
        }
        let mut j = Journal::new(pid, created, win::current_thread_id());
        let inherited = std::env::var(crate::source_update::SWAP_FROM_PID_ENV).ok().and_then(|p| p.parse::<u32>().ok()).and_then(read_journal);
        if let Some(prev) = &inherited {
            j.inherit_from(prev);
        }
        let l = live::Live { journal: j, inherited, started: Instant::now(), signin_entry: false, written: false };
        *live::live().0.lock().unwrap_or_else(|e| e.into_inner()) = Some(l);
        std::thread::Builder::new().name("lens-journal".into()).spawn(live::journal_thread).ok();
        if std::env::var(NO_GUARDIAN_ENV).map(|v| v == "1").unwrap_or(false) {
            eprintln!("[Lens] {NO_GUARDIAN_ENV}=1: no guardian this run.");
            return;
        }
        std::thread::Builder::new().name("lens-guardian-keeper".into()).spawn(move || keeper::run(pid, created)).ok();
    }
}

/// Something worth journaling changed (the taskbar or the desktop icons): write it now.
pub fn poke() {
    #[cfg(windows)]
    live::live().1.notify_all();
}

fn set_state(state: LensState, handover_to: Option<u32>) {
    #[cfg(windows)]
    {
        let mut g = live::live().0.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(l) = g.as_mut() {
            l.journal.state = state;
            l.journal.handover_to = handover_to;
            l.written = write_journal(&l.journal).is_ok();
            live::sync_signin_entry(l);
        }
        drop(g);
        poke();
    }
    #[cfg(not(windows))]
    let _ = (state, handover_to);
}

/// Lens put everything back itself (Quit, Restart to update): the guardian has nothing to do,
/// and the sign-in entry goes. Ignored while an update swap holds the taskbar for the new Lens.
pub fn mark_clean() {
    if crate::win_taskbar::held_for_update() {
        return;
    }
    set_state(LensState::Clean, None);
}

/// Swapping into the updated Lens `pid`: the guardian leaves the taskbar hidden while it runs.
pub fn handover_to(pid: u32) {
    set_state(LensState::Handover, Some(pid));
}

/// The swap failed: this Lens is in charge again.
pub fn cancel_handover() {
    set_state(LensState::Running, None);
}

/// "Remove all Lens changes": the sign-in restore entry goes (the taskbar is shown by then).
pub fn remove_signin_entry() -> Result<String, String> {
    #[cfg(windows)]
    {
        if let Some(l) = live::live().0.lock().unwrap_or_else(|e| e.into_inner()).as_mut() {
            l.signin_entry = false;
        }
        win::set_restore_at_signin(None)?;
    }
    Ok("No restore entry at sign-in.".to_string())
}

/// True while the guardian has brought the taskbar back because Lens stopped responding: Lens's
/// watcher must not hide it again until the guardian takes the marker away.
pub fn hang_restore_active() -> bool {
    hang_marker_path(std::process::id()).exists()
}

/// Puts back what every Lens that is gone (and whose guardian is gone too) left behind.
/// Returns how many it handled. `own_pid` is skipped.
#[cfg(windows)]
pub fn sweep(own_pid: u32) -> usize {
    let all = read_all();
    let alive = |p: u32, c: u64| win::alive(p, c);
    let mut n = 0;
    for j in journal::leftovers(&all, own_pid, &alive) {
        let handover_alive = j.handover_to.is_some_and(|p| win::alive(p, 0));
        let other = journal::live_lens_hides_taskbar(&all, j.pid, &alive);
        if let journal::OnExit::Restore(plan) = journal::on_exit(Some(j), handover_alive, other) {
            win::apply(&plan, 0);
            log(&format!("Lens {} was gone without its guardian; put back: {}", j.pid, plan.summary()));
        }
        remove_journal(j.pid);
        n += 1;
    }
    // Stray temporary files and markers of processes that are gone.
    if let Ok(rd) = std::fs::read_dir(guardian_dir()) {
        for e in rd.flatten() {
            let name = e.file_name().to_string_lossy().to_string();
            let stray_pid = name.strip_prefix("hung-").and_then(|p| p.parse::<u32>().ok()).or_else(|| {
                name.strip_suffix(".json.tmp").and_then(|s| s.strip_prefix("lens-")).and_then(|p| p.parse::<u32>().ok())
            });
            if stray_pid.is_some_and(|p| p != own_pid && !win::alive(p, 0)) {
                let _ = std::fs::remove_file(e.path());
            }
        }
    }
    n
}

// ============================================================================ the guardian side

/// Checked first thing in `run()`: the guardian, its launcher and the sign-in restore are this
/// same exe with a flag, and exit here without starting any of Lens.
pub fn early_exit_code() -> Option<i32> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let flag = args.first()?.as_str();
    let num = |i: usize| args.get(i).and_then(|s| s.parse::<u64>().ok()).unwrap_or(0);
    match flag {
        GUARDIAN_FLAG => Some(run_guardian(num(1) as u32, num(2))),
        LAUNCH_FLAG => Some(run_launcher(num(1) as u32, num(2))),
        RESTORE_FLAG => Some(run_signin_restore()),
        _ => None,
    }
}

#[cfg(windows)]
fn run_launcher(pid: u32, created: u64) -> i32 {
    let Ok(exe) = std::env::current_exe() else { return 0 };
    match keeper::spawn_hidden(&exe, &[GUARDIAN_FLAG.into(), pid.to_string(), created.to_string()]) {
        // The guardian's pid is the exit code; the launcher ends now so the guardian is nobody's child.
        Ok(child) => child.id() as i32,
        Err(e) => {
            log(&format!("launcher: could not start the guardian: {e}"));
            0
        }
    }
}

#[cfg(windows)]
fn run_guardian(pid: u32, created: u64) -> i32 {
    use journal::{HangStep, HangTracker};
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::Arc;
    if pid == 0 {
        return 2;
    }
    log(&format!("watching Lens {pid}"));
    if let Some(watched) = win::Watched::open(pid, created) {
        let mut hang = HangTracker::default();
        let clock = std::time::Instant::now();
        let asking = Arc::new(AtomicBool::new(false));
        while !watched.ended_within(1000) {
            let j = read_journal(pid);
            if j.as_ref().is_some_and(|j| j.state != LensState::Running) {
                continue; // quitting or handing over: no hang checks
            }
            let main_thread = j.as_ref().map(|j| j.main_thread).unwrap_or(0);
            let hung = win::lens_not_responding(pid, main_thread);
            match hang.feed(hung, clock.elapsed().as_millis() as u64) {
                HangStep::RestoreShell => {
                    let _ = std::fs::write(hang_marker_path(pid), b"");
                    if let Some(j) = &j {
                        let plan = journal::hang_plan(j);
                        win::apply(&plan, pid);
                        log(&format!("Lens {pid} is not responding; brought back: {}", plan.summary()));
                    }
                }
                HangStep::Ask => {
                    if !asking.swap(true, Ordering::SeqCst) {
                        let asking = asking.clone();
                        std::thread::spawn(move || {
                            // Still not responding when the person answers: then close it.
                            if win::ask_close_lens() && win::lens_not_responding(pid, main_thread) {
                                log(&format!("closing Lens {pid}, which stopped responding (the person said yes)"));
                                win::terminate(pid);
                            }
                            asking.store(false, Ordering::SeqCst);
                        });
                    }
                }
                HangStep::Recovered => {
                    let _ = std::fs::remove_file(hang_marker_path(pid));
                    win::close_question();
                    log(&format!("Lens {pid} is responding again"));
                }
                HangStep::Nothing => {}
            }
        }
        win::close_question();
    }
    let _ = std::fs::remove_file(hang_marker_path(pid));
    after_lens_ended(pid);
    0
}

/// The Lens `pid` has ended: put back what it left, unless it did that itself or handed over.
#[cfg(windows)]
fn after_lens_ended(pid: u32) {
    let all = read_all();
    let alive = |p: u32, c: u64| win::alive(p, c);
    let j = all.iter().find(|j| j.pid == pid);
    let handover_alive = j.and_then(|j| j.handover_to).is_some_and(|p| win::alive(p, 0));
    let other = journal::live_lens_hides_taskbar(&all, pid, &alive);
    match journal::on_exit(j, handover_alive, other) {
        journal::OnExit::Nothing => {
            let how = if j.is_some_and(|j| j.state == LensState::Handover) { "handed over to the updated Lens" } else { "quit cleanly" };
            log(&format!("Lens {pid} {how}"));
        }
        journal::OnExit::Restore(plan) if plan.is_empty() => {
            log(&format!("Lens {pid} ended; it had nothing changed"));
        }
        journal::OnExit::Restore(plan) => {
            win::apply(&plan, pid);
            log(&format!("Lens {pid} ended without putting things back; put back: {}", plan.summary()));
            if !other {
                let _ = win::set_restore_at_signin(None);
            }
        }
    }
    remove_journal(pid);
}

/// `lens-ui.exe --restore-windows`, run once at sign-in by the RunOnce entry: Lens did not get
/// to put the taskbar back before the session ended.
#[cfg(windows)]
fn run_signin_restore() -> i32 {
    // Explorer creates the taskbar shortly after sign-in; wait for it (up to a minute).
    for _ in 0..120 {
        if win::taskbar_exists() {
            break;
        }
        std::thread::sleep(std::time::Duration::from_millis(500));
    }
    let own = std::process::id();
    let n = sweep(own);
    let all = read_all();
    if !journal::live_lens_hides_taskbar(&all, own, &|p, c| win::alive(p, c)) {
        win::show_taskbar(0);
    }
    log(&format!("sign-in restore: taskbar shown, {n} journal(s) handled"));
    0
}

#[cfg(not(windows))]
fn run_launcher(_pid: u32, _created: u64) -> i32 {
    0
}
#[cfg(not(windows))]
fn run_guardian(_pid: u32, _created: u64) -> i32 {
    0
}
#[cfg(not(windows))]
fn run_signin_restore() -> i32 {
    0
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn journals_are_written_whole_and_read_back() {
        let mut j = Journal::new(4242, 99, 1);
        j.taskbar_hidden = true;
        j.styled = vec![7, 8];
        write_journal(&j).unwrap();
        assert_eq!(read_journal(4242), Some(j.clone()));
        assert!(read_all().iter().any(|x| x.pid == 4242));
        assert!(!guardian_dir().join("lens-4242.json.tmp").exists(), "the temporary file is renamed into place");
        remove_journal(4242);
        assert_eq!(read_journal(4242), None);
    }

    #[test]
    fn every_exit_path_tells_the_guardian() {
        // A clean Quit and Restart to update mark the journal clean; the swap marks a handover and
        // takes it back when the new Lens doesn't start; the watcher respects the hang marker.
        let power = include_str!("../commands/power.rs");
        let quit = &power[power.find("fn restore_before_exit").unwrap()..];
        assert!(quit[..quit.find("\n}").unwrap()].contains("guardian::mark_clean()"));
        let failed = &power[power.find("fn finish_failed_update_swap").unwrap()..];
        assert!(failed[..failed.find("\n}").unwrap()].contains("guardian::cancel_handover()"));
        let swap = include_str!("../source_update.rs");
        let swap = &swap[swap.find("pub fn restart_into_build").unwrap()..];
        assert!(swap[..swap.find("\n}").unwrap()].contains("guardian::handover_to("));
        let lib = include_str!("../lib.rs");
        let run = &lib[lib.find("pub fn run()").unwrap()..];
        let early = run.find("guardian::early_exit_code()").expect("the guardian flags are handled in run()");
        assert!(early < run.find("win_mcp::is_stdio_invocation()").unwrap(), "before anything else starts");
        assert!(run.find("guardian::start()").unwrap() < run.find("tauri::Builder::default()").unwrap());
        let watcher = include_str!("../app/watcher.rs");
        let rehide = &watcher[watcher.find("Continuously enforce native Windows taskbar hide").unwrap()..];
        assert!(rehide[..900].contains("guardian::hang_restore_active()"));
        let taskbar = include_str!("../win_taskbar.rs");
        let hide = &taskbar[taskbar.find("pub fn set_native_taskbar_hidden(hide: bool)").unwrap()..];
        assert!(hide[..hide.find("\n}\n").unwrap()].contains("guardian::poke()"));
    }
}
