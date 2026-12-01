//! What the guardian knows about a running Lens, and every decision it makes from that.
//! Pure: no OS calls, unit-tested on any machine.
//!
//! A running Lens keeps one small file, `lens-<pid>.json`, in the guardian folder
//! (`%LOCALAPPDATA%\LensUI\guardian`). It lists only what Lens has changed outside itself right
//! now: whether it hid the taskbar or the desktop icons, which other apps' windows it made
//! see-through or recoloured, pinned on top or minimised for a workspace switch, and whether its
//! live wallpaper or tray host were running. When Lens ends, its guardian reads the file and
//! hands each of those back to Windows.

use serde::{Deserialize, Serialize};

pub const JOURNAL_VERSION: u32 = 1;

/// How the Lens that wrote the journal last said it was doing.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub enum LensState {
    /// Running. If the process ends now, it ended abnormally: put everything back.
    #[default]
    Running,
    /// Lens put everything back itself and is exiting. Nothing to do.
    Clean,
    /// Lens is swapping into an updated Lens (`handover_to`), which keeps the taskbar hidden.
    Handover,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct Journal {
    pub version: u32,
    pub pid: u32,
    /// Process creation time (Windows FILETIME), so a reused process id is never mistaken for Lens.
    pub created: u64,
    /// The thread that owns Lens's windows (the Tauri main thread), for the hang check.
    pub main_thread: u32,
    pub state: LensState,
    /// With `Handover`: the process id of the updated Lens.
    pub handover_to: Option<u32>,
    pub taskbar_hidden: bool,
    pub desktop_icons_hidden: bool,
    /// Windows Lens made see-through (WS_EX_LAYERED with an alpha).
    pub layered: Vec<isize>,
    /// Windows whose title bar, border or corners Lens recoloured.
    pub styled: Vec<isize>,
    /// Windows Lens pinned on top.
    pub pinned: Vec<isize>,
    /// Windows Lens minimised to switch workspace.
    pub minimized: Vec<isize>,
    pub wallpaper_attached: bool,
    pub tray_host: bool,
}

impl Journal {
    pub fn new(pid: u32, created: u64, main_thread: u32) -> Self {
        Journal { version: JOURNAL_VERSION, pid, created, main_thread, ..Default::default() }
    }

    /// The parts that describe what is changed right now (state and identity left out).
    pub fn same_changes(&self, other: &Journal) -> bool {
        self.taskbar_hidden == other.taskbar_hidden
            && self.desktop_icons_hidden == other.desktop_icons_hidden
            && self.layered == other.layered
            && self.styled == other.styled
            && self.pinned == other.pinned
            && self.minimized == other.minimized
            && self.wallpaper_attached == other.wallpaper_attached
            && self.tray_host == other.tray_host
    }

    /// An updated Lens started by a swap takes over what the previous Lens had hidden, so if it
    /// dies before it hides the taskbar itself, its guardian still brings the taskbar back.
    pub fn inherit_from(&mut self, previous: &Journal) {
        self.taskbar_hidden |= previous.taskbar_hidden;
        self.desktop_icons_hidden |= previous.desktop_icons_hidden;
        self.wallpaper_attached |= previous.wallpaper_attached;
    }
}

/// Sorted, de-duplicated, capped: a stable list, so an unchanged set never rewrites the file.
pub fn tidy(mut v: Vec<isize>) -> Vec<isize> {
    v.retain(|h| *h != 0);
    v.sort_unstable();
    v.dedup();
    v.truncate(MAX_WINDOWS);
    v
}

/// The most windows of one kind a journal lists.
pub const MAX_WINDOWS: usize = 4096;

pub fn file_name(pid: u32) -> String {
    format!("lens-{pid}.json")
}

/// The process id in a journal file name, or None for any other file.
pub fn pid_from_file_name(name: &str) -> Option<u32> {
    name.strip_prefix("lens-")?.strip_suffix(".json")?.parse().ok()
}

/// The marker the guardian leaves while Lens is hung and the taskbar has been brought back, so
/// Lens's own watcher thread (which may still be running) does not hide it again.
pub fn hang_marker_name(pid: u32) -> String {
    format!("hung-{pid}")
}

pub fn parse(text: &str) -> Option<Journal> {
    let j: Journal = serde_json::from_str(text).ok()?;
    (j.pid != 0).then_some(j)
}

/// What the guardian does when the Lens it watches has ended.
#[derive(Debug, Clone, PartialEq)]
pub enum OnExit {
    /// Lens put everything back itself, or an updated Lens took over.
    Nothing,
    /// Lens ended without putting things back: do it now.
    Restore(Plan),
}

/// `handover_alive`: the updated Lens named in a handover is running.
pub fn on_exit(journal: Option<&Journal>, handover_alive: bool, other_lens_hides_taskbar: bool) -> OnExit {
    let Some(j) = journal else {
        // No journal at all (it could not be written): the taskbar is the one thing worth
        // checking, and showing a taskbar nobody hid changes nothing.
        let mut plan = Plan::default();
        plan.show_taskbar = !other_lens_hides_taskbar;
        return OnExit::Restore(plan);
    };
    match j.state {
        LensState::Clean => OnExit::Nothing,
        LensState::Handover if handover_alive => OnExit::Nothing,
        // A handover to a Lens that is gone (the swap failed and nothing came back) or a Lens
        // that just ended: put everything back.
        _ => OnExit::Restore(plan(j, other_lens_hides_taskbar)),
    }
}

/// Everything to hand back to Windows, in the order it is done.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct Plan {
    pub show_taskbar: bool,
    pub show_desktop_icons: bool,
    pub unlayer: Vec<isize>,
    pub unstyle: Vec<isize>,
    pub unpin: Vec<isize>,
    pub unminimize: Vec<isize>,
    pub repaint_wallpaper: bool,
    /// Tell running apps the taskbar is back, so they re-add their tray icons to Explorer.
    pub announce_taskbar: bool,
}

impl Plan {
    pub fn is_empty(&self) -> bool {
        *self == Plan::default()
    }

    /// One line for the guardian log.
    pub fn summary(&self) -> String {
        let mut parts: Vec<String> = Vec::new();
        if self.show_taskbar {
            parts.push("taskbar".into());
        }
        if self.show_desktop_icons {
            parts.push("desktop icons".into());
        }
        for (n, what) in [
            (self.unlayer.len(), "see-through"),
            (self.unstyle.len(), "recoloured"),
            (self.unpin.len(), "pinned"),
            (self.unminimize.len(), "minimised"),
        ] {
            if n > 0 {
                parts.push(format!("{n} {what} window(s)"));
            }
        }
        if self.repaint_wallpaper {
            parts.push("wallpaper".into());
        }
        if self.announce_taskbar {
            parts.push("tray icons".into());
        }
        if parts.is_empty() {
            "nothing to put back".into()
        } else {
            parts.join(", ")
        }
    }
}

/// The plan for a Lens that ended. `other_lens_hides_taskbar`: another running Lens (an updated
/// one, mid-swap) has the taskbar hidden, so this one must not show it.
pub fn plan(j: &Journal, other_lens_hides_taskbar: bool) -> Plan {
    let taskbar = j.taskbar_hidden && !other_lens_hides_taskbar;
    Plan {
        show_taskbar: taskbar,
        show_desktop_icons: j.desktop_icons_hidden && !other_lens_hides_taskbar,
        unlayer: j.layered.clone(),
        unstyle: j.styled.clone(),
        unpin: j.pinned.clone(),
        unminimize: j.minimized.clone(),
        repaint_wallpaper: j.wallpaper_attached && !other_lens_hides_taskbar,
        announce_taskbar: j.tray_host || taskbar,
    }
}

/// The plan while Lens is alive but not responding: only what gets the person a usable desktop
/// back and is harmless when Lens recovers (its watcher hides the taskbar again).
pub fn hang_plan(j: &Journal) -> Plan {
    Plan {
        show_taskbar: j.taskbar_hidden,
        show_desktop_icons: j.desktop_icons_hidden,
        ..Plan::default()
    }
}

/// Which journals in the folder belong to a Lens that is gone and was not cleaned up (its
/// guardian was killed too, the PC lost power, or the session ended). `alive(pid, created)`.
pub fn leftovers<'a>(journals: &'a [Journal], own_pid: u32, alive: &dyn Fn(u32, u64) -> bool) -> Vec<&'a Journal> {
    journals.iter().filter(|j| j.pid != own_pid && !alive(j.pid, j.created)).collect()
}

/// Whether any running Lens other than `except` has the taskbar hidden right now.
pub fn live_lens_hides_taskbar(journals: &[Journal], except: u32, alive: &dyn Fn(u32, u64) -> bool) -> bool {
    journals
        .iter()
        .any(|j| j.pid != except && j.state != LensState::Clean && j.taskbar_hidden && alive(j.pid, j.created))
}

// ------------------------------------------------------------------------------------- hangs

/// How long Lens's UI thread must go without answering before the taskbar comes back.
pub const RESTORE_AFTER_MS: u64 = 6_000;
/// How long before the person is asked whether to close Lens.
pub const ASK_AFTER_MS: u64 = 20_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum HangStep {
    Nothing,
    /// Bring back the taskbar and desktop icons, and leave the hang marker.
    RestoreShell,
    /// Ask whether to close Lens.
    Ask,
    /// Lens answers again: take the marker away (its watcher hides the taskbar again) and close
    /// the question if it is still open.
    Recovered,
}

/// Fed one check at a time with a clock in milliseconds; each step happens once per freeze.
#[derive(Debug, Default, Clone)]
pub struct HangTracker {
    /// When the current run of unanswered checks began.
    since_ms: Option<u64>,
    restored: bool,
    asked: bool,
}

impl HangTracker {
    pub fn feed(&mut self, hung: bool, now_ms: u64) -> HangStep {
        if !hung {
            let acted = self.restored || self.asked;
            *self = HangTracker::default();
            return if acted { HangStep::Recovered } else { HangStep::Nothing };
        }
        let since = *self.since_ms.get_or_insert(now_ms);
        let hung_for = now_ms.saturating_sub(since);
        if !self.restored && hung_for >= RESTORE_AFTER_MS {
            self.restored = true;
            return HangStep::RestoreShell;
        }
        if !self.asked && hung_for >= ASK_AFTER_MS {
            self.asked = true;
            return HangStep::Ask;
        }
        HangStep::Nothing
    }
}

// ------------------------------------------------------------------------- the guardian's exe

/// The guardian runs from its own copy of the Lens exe, so it never holds the installed
/// `lens-ui.exe` open: the installer and the source-folder update can always replace it. The
/// name carries the size and modified time of the exe it was copied from, so a new build gets a
/// new copy and an older guardian still running from the previous copy is never in the way.
pub fn guardian_exe_name(len: u64, modified_secs: u64) -> String {
    format!("lens-guardian-{len:x}-{modified_secs:x}.exe")
}

pub fn is_guardian_exe_name(name: &str) -> bool {
    let n = name.to_ascii_lowercase();
    n.starts_with("lens-guardian-") && n.ends_with(".exe")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn lens(pid: u32) -> Journal {
        Journal::new(pid, 1000 + pid as u64, 7)
    }

    #[test]
    fn a_killed_lens_gets_everything_put_back() {
        let mut j = lens(10);
        j.taskbar_hidden = true;
        j.desktop_icons_hidden = true;
        j.layered = vec![1, 2];
        j.styled = vec![3];
        j.pinned = vec![4];
        j.minimized = vec![5];
        j.wallpaper_attached = true;
        let OnExit::Restore(p) = on_exit(Some(&j), false, false) else { panic!("must restore") };
        assert!(p.show_taskbar && p.show_desktop_icons && p.repaint_wallpaper && p.announce_taskbar);
        assert_eq!((p.unlayer, p.unstyle, p.unpin, p.unminimize), (vec![1, 2], vec![3], vec![4], vec![5]));
    }

    #[test]
    fn a_clean_quit_needs_nothing() {
        let mut j = lens(10);
        j.taskbar_hidden = true;
        j.state = LensState::Clean;
        assert_eq!(on_exit(Some(&j), false, false), OnExit::Nothing);
    }

    #[test]
    fn an_update_swap_never_brings_the_taskbar_back_while_the_new_lens_runs() {
        let mut j = lens(10);
        j.taskbar_hidden = true;
        j.state = LensState::Handover;
        j.handover_to = Some(11);
        assert_eq!(on_exit(Some(&j), true, true), OnExit::Nothing);
        // The new Lens is gone too (the swap failed and nothing came back): put it all back.
        let OnExit::Restore(p) = on_exit(Some(&j), false, false) else { panic!("must restore") };
        assert!(p.show_taskbar);
    }

    #[test]
    fn a_crash_while_another_lens_hides_the_taskbar_leaves_the_taskbar_alone() {
        let mut j = lens(10);
        j.taskbar_hidden = true;
        j.desktop_icons_hidden = true;
        j.layered = vec![9];
        let OnExit::Restore(p) = on_exit(Some(&j), false, true) else { panic!("must restore") };
        assert!(!p.show_taskbar && !p.show_desktop_icons, "the other Lens owns those");
        assert_eq!(p.unlayer, vec![9], "its own windows still come back");
    }

    #[test]
    fn no_journal_still_shows_the_taskbar() {
        let OnExit::Restore(p) = on_exit(None, false, false) else { panic!("must restore") };
        assert!(p.show_taskbar && !p.show_desktop_icons, "icons may be hidden by the person's own Windows setting");
        let OnExit::Restore(p) = on_exit(None, false, true) else { panic!("must restore") };
        assert!(p.is_empty());
    }

    #[test]
    fn nothing_hidden_means_nothing_touched() {
        let p = plan(&lens(1), false);
        assert!(p.is_empty(), "{p:?}");
        assert_eq!(p.summary(), "nothing to put back");
    }

    #[test]
    fn a_tray_host_alone_still_announces_the_taskbar() {
        let mut j = lens(1);
        j.tray_host = true;
        let p = plan(&j, false);
        assert!(p.announce_taskbar && !p.show_taskbar);
    }

    #[test]
    fn the_hang_plan_only_touches_the_taskbar_and_icons() {
        let mut j = lens(1);
        j.taskbar_hidden = true;
        j.layered = vec![1];
        j.pinned = vec![2];
        let p = hang_plan(&j);
        assert!(p.show_taskbar);
        assert!(p.unlayer.is_empty() && p.unpin.is_empty(), "Lens styles those again when it recovers");
    }

    #[test]
    fn journals_round_trip_and_ignore_junk() {
        let mut j = lens(42);
        j.styled = vec![10, 20];
        j.state = LensState::Handover;
        j.handover_to = Some(43);
        let text = serde_json::to_string(&j).unwrap();
        assert_eq!(parse(&text), Some(j));
        assert_eq!(parse("not json"), None);
        assert_eq!(parse("{}"), None, "no pid, not a journal");
        // An older or newer Lens may add fields: unknown ones are ignored, missing ones default.
        let j2 = parse(r#"{"pid":5,"taskbarHidden":true,"somethingNew":1}"#).unwrap();
        assert!(j2.taskbar_hidden && j2.layered.is_empty());
    }

    #[test]
    fn file_names() {
        assert_eq!(file_name(1234), "lens-1234.json");
        assert_eq!(pid_from_file_name("lens-1234.json"), Some(1234));
        assert_eq!(pid_from_file_name("lens-1234.json.tmp"), None);
        assert_eq!(pid_from_file_name("lens-guardian-1-2.exe"), None);
        assert_eq!(pid_from_file_name("hung-1234"), None);
        assert!(is_guardian_exe_name(&guardian_exe_name(40_000_000, 1_700_000_000)));
        assert!(!is_guardian_exe_name("lens-ui.exe"));
        assert_ne!(guardian_exe_name(1, 2), guardian_exe_name(1, 3), "a rebuilt exe gets a new copy");
    }

    #[test]
    fn leftovers_are_dead_lenses_only() {
        let all = vec![lens(1), lens(2), lens(3)];
        let alive = |pid: u32, _c: u64| pid == 2;
        let left: Vec<u32> = leftovers(&all, 3, &alive).iter().map(|j| j.pid).collect();
        assert_eq!(left, vec![1], "2 is running and 3 is this Lens");
    }

    #[test]
    fn a_reused_process_id_is_not_lens() {
        let all = vec![lens(1)];
        // pid 1 is running, but it was created at another time: a different program.
        let alive = |_pid: u32, created: u64| created == 5;
        assert_eq!(leftovers(&all, 99, &alive).len(), 1);
    }

    #[test]
    fn only_a_live_unclean_lens_counts_as_hiding_the_taskbar() {
        let mut a = lens(1);
        a.taskbar_hidden = true;
        let mut b = lens(2);
        b.taskbar_hidden = true;
        b.state = LensState::Clean;
        let all = vec![a, b];
        let everyone = |_p: u32, _c: u64| true;
        assert!(live_lens_hides_taskbar(&all, 9, &everyone));
        assert!(!live_lens_hides_taskbar(&all, 1, &everyone), "itself and a clean one do not count");
        assert!(!live_lens_hides_taskbar(&all, 9, &|_p, _c| false));
    }

    #[test]
    fn a_swapped_in_lens_inherits_the_hidden_taskbar() {
        let mut old = lens(1);
        old.taskbar_hidden = true;
        old.layered = vec![5];
        let mut new = lens(2);
        new.inherit_from(&old);
        assert!(new.taskbar_hidden);
        assert!(new.layered.is_empty(), "the old Lens released its window styling before the swap");
    }

    #[test]
    fn tidy_is_stable() {
        assert_eq!(tidy(vec![3, 0, 1, 3, 2]), vec![1, 2, 3]);
        assert_eq!(tidy((0..10_000).collect()).len(), MAX_WINDOWS);
    }

    #[test]
    fn same_changes_ignores_identity_and_state() {
        let mut a = lens(1);
        let mut b = lens(2);
        b.state = LensState::Clean;
        assert!(a.same_changes(&b));
        a.pinned = vec![1];
        assert!(!a.same_changes(&b));
        assert!(!a.same_changes(&Journal::default()));
    }

    #[test]
    fn a_hang_brings_the_taskbar_back_then_asks_once_then_recovers() {
        let mut t = HangTracker::default();
        let mut steps = Vec::new();
        // A check about every 2 s (each ping can take a second).
        for i in 0..20u64 {
            steps.push((i * 2000, t.feed(true, 100_000 + i * 2000)));
        }
        let restore_at = steps.iter().find(|(_, s)| *s == HangStep::RestoreShell).unwrap().0;
        let ask_at = steps.iter().find(|(_, s)| *s == HangStep::Ask).unwrap().0;
        assert_eq!(restore_at, RESTORE_AFTER_MS);
        assert_eq!(ask_at, ASK_AFTER_MS);
        assert_eq!(steps.iter().filter(|(_, s)| *s != HangStep::Nothing).count(), 2, "each happens once per hang");
        assert_eq!(t.feed(false, 200_000), HangStep::Recovered);
        assert_eq!(t.feed(false, 201_000), HangStep::Nothing);
    }

    #[test]
    fn a_short_stall_does_nothing() {
        let mut t = HangTracker::default();
        assert_eq!(t.feed(true, 0), HangStep::Nothing);
        assert_eq!(t.feed(true, RESTORE_AFTER_MS - 1), HangStep::Nothing);
        assert_eq!(t.feed(false, RESTORE_AFTER_MS), HangStep::Nothing, "nothing was done, so nothing to undo");
        // The clock starts over after a recovery.
        assert_eq!(t.feed(true, 50_000), HangStep::Nothing);
        assert_eq!(t.feed(true, 50_000 + RESTORE_AFTER_MS - 1), HangStep::Nothing);
        assert_eq!(t.feed(true, 50_000 + RESTORE_AFTER_MS), HangStep::RestoreShell);
    }
}
