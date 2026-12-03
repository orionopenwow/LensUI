//! Updates for Lens run from a clone of the repository (Launch-Lens-UI.bat or Build-Lens-UI.bat).
//!
//! Signed releases update through `win_update` and GitHub Releases. A build made from the source
//! folder has no update key, so it follows `origin/main` instead: every 30 minutes (unless updates
//! are "off") it fetches main and, when there are new commits, the "Restart to update" pill
//! appears in the Top Bar and in Settings › About & Testing › Updates. It only goes as far as the
//! `main-build` tag, which CI moves once a build of that commit passed the start-up smoke
//! (`fetch_main`, DESIGN.md "Quality assurance").
//!
//! Clicking it never opens a console window and never leaves Lens closed while work happens:
//!
//! 1. **Get the code** (Lens keeps running): fetch main, tidy the folder so a fast-forward can't
//!    be refused, and move it to `origin/main`. Tidying never deletes anyone's work:
//!    * files the build rewrites (`GENERATED`) and local edits that already match main are reset;
//!    * any other edit to a tracked file goes into `git stash` (`git stash pop` brings it back);
//!    * an untracked file that main now adds is moved to `.dev\update-backup\<time>\`;
//!    * a folder on another branch is switched to main (that branch stays as it is), and commits
//!      that would be left behind (a diverged main, a detached HEAD) are kept on a
//!      `lens-backup/...` branch first.
//! 2. **Build** (Lens keeps running): `tools\build\build-lens.ps1 -NoBundle -KeepRunning` runs
//!    hidden, with its progress in the pill and the Updates card. Windows lets a running exe be
//!    renamed, so the running Lens moves aside to `lens-ui.exe.old` (a copy stays at
//!    `lens-ui.exe`, so the folder always has a Lens that starts) and the new build replaces it.
//!    A dev build (`tauri dev`) is never updated in place: changing its files makes `tauri dev`
//!    kill Lens and recompile while every window reloads. Instead main is checked out in a side
//!    folder (a git worktree, `side_tree_dir`) and built there into this folder's
//!    `target\release`, while the dev build keeps running untouched.
//! 3. **Switch** (`restart_into_build`): once the new exe exists, "Update ready" starts it and the
//!    old Lens steps aside the moment the new one's windows are built. After a dev build steps
//!    aside (and `tauri dev` with it), the new Lens moves this folder to main
//!    (`catch_up_after_swap`).
//!
//! If anything fails, Lens says what happened in plain words, keeps running as it was, and the
//! full output is in `build-logs\` (build) or the message itself (git).

use crate::win_update::UpdateStatus;
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};

/// Files the build rewrites (tools/changelog/gen.mjs). A local copy is never someone's work, and
/// leaving it changed is what used to make the next `git pull` refuse.
pub const GENERATED: &[&str] = &["src/tester/buildInfo.ts"];

/// Written when main was pulled but the rebuild didn't finish, so "Restart to update" stays
/// offered even though the folder is already up to date.
const PENDING_MARKER: &str = ".dev/update-pending";

static BUSY: AtomicBool = AtomicBool::new(false);
/// The new exe is built and waiting: the next start of Lens runs it ("Update ready").
static BUILT: AtomicBool = AtomicBool::new(false);

/// The exe "Update ready" starts when it isn't this one's own path (a dev build's side build).
static SWAP_TARGET: std::sync::Mutex<Option<PathBuf>> = std::sync::Mutex::new(None);

/// True once an update is built and only a restart is left.
pub fn built() -> bool {
    BUILT.load(Ordering::SeqCst)
}

/// True while an update runs (checks then leave git alone).
pub fn busy() -> bool {
    BUSY.load(Ordering::SeqCst)
}

/// True while this Lens, or another one (a Lens restarted mid-update, Build-Lens-UI.bat), is
/// compiling Lens in this source folder: the PC is then busy and pages load slowly. Read from the
/// files a build keeps writing (its log, cargo's output folder), so it costs a few file reads.
pub fn compiling() -> bool {
    if busy() {
        return true;
    }
    let Some(repo) = repo_root() else { return false };
    let now = std::time::SystemTime::now();
    let fresh = |p: PathBuf| {
        std::fs::metadata(p)
            .and_then(|m| m.modified())
            .is_ok_and(|m| recently_written(now, m))
    };
    let target = repo.join("src-tauri").join("target");
    fresh(target.join("release").join("deps"))
        || fresh(target.join("release").join("build"))
        || newest_log(&repo, now - std::time::Duration::from_secs(COMPILING_WINDOW_SECS)).is_some()
}

/// A build folder written within this many seconds counts as a build in progress.
const COMPILING_WINDOW_SECS: u64 = 90;

/// Pure: whether a file written at `modified` was written recently enough to mean a build runs.
pub fn recently_written(now: std::time::SystemTime, modified: std::time::SystemTime) -> bool {
    now.duration_since(modified).map(|d| d.as_secs() <= COMPILING_WINDOW_SECS).unwrap_or(true)
}

/// The repository a source build lives in: `<repo>\src-tauri\target\<profile>\lens-ui.exe`.
pub fn repo_root() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    repo_root_for(&exe)
}

/// Pure path rule (unit-tested): three folders above the exe, holding `.git` and the Tauri config.
pub fn repo_root_for(exe: &Path) -> Option<PathBuf> {
    let profile_dir = exe.parent()?; // target\debug | target\release
    let target = profile_dir.parent()?;
    if !target.file_name()?.to_string_lossy().eq_ignore_ascii_case("target") {
        return None;
    }
    let src_tauri = target.parent()?;
    let repo = src_tauri.parent()?;
    let looks_right = repo.join(".git").exists() && src_tauri.join("tauri.conf.json").exists();
    looks_right.then(|| repo.to_path_buf())
}

/// "dev" for a `tauri dev` build (target\debug), "release" for a Build-Lens-UI build.
pub fn build_kind(exe: &Path) -> &'static str {
    let dir = exe.parent().and_then(|p| p.file_name()).map(|n| n.to_string_lossy().to_lowercase());
    if dir.as_deref() == Some("debug") { "dev" } else { "release" }
}

/// Every process the updater starts: no console window, ever.
fn hidden(cmd: &mut Command) -> &mut Command {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    cmd
}

/// The background build: hidden, and below normal priority so the compiler (and everything it
/// starts, which inherits the class) gives way to the desktop instead of making it stutter.
fn hidden_and_polite(cmd: &mut Command) -> &mut Command {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000 | 0x0000_4000); // CREATE_NO_WINDOW | BELOW_NORMAL_PRIORITY_CLASS
    }
    cmd
}

/// The tag main-channel.yml moves to a commit only after the build that ships from it passed the
/// start-up smoke on Windows CI (DESIGN.md "Quality assurance").
const VERIFIED_TAG: &str = "main-build";
const VERIFIED_REF: &str = "refs/lens/verified-main";

/// Where `origin/main` points after a fetch.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FollowTarget {
    /// The newest commit CI proved boots: updates stop there.
    Verified,
    /// This folder is already past the newest proven commit (a hand-made pull or build): stay put
    /// until CI catches up, never move backwards.
    Head,
    /// No proven commit applies (no tag, or a folder off main): follow main as before.
    Main,
}

/// Pure: which commit a source folder follows. `head_in_verified`: HEAD is part of the proven
/// commit; `verified_in_head`: the proven commit is part of HEAD; `head_in_main`: HEAD is on main.
pub fn follow_target(have_verified: bool, head_in_verified: bool, verified_in_head: bool, head_in_main: bool) -> FollowTarget {
    if !have_verified || std::env::var_os("LENS_UPDATE_UNVERIFIED").is_some() {
        FollowTarget::Main
    } else if head_in_verified {
        FollowTarget::Verified
    } else if verified_in_head && head_in_main {
        FollowTarget::Head
    } else {
        FollowTarget::Main
    }
}

/// Fetches main, then holds `origin/main` back to the newest commit CI proved boots, so a build
/// that breaks start-up never reaches a source folder (2026-12-01: a folder rebuilt from main
/// within the hour of every merge). Falls back to plain main if the tag can't be read.
fn fetch_main(repo: &Path) -> Result<String, String> {
    let fetched = git(repo, &["fetch", "--quiet", "origin", "main"])?;
    let spec = format!("+refs/tags/{VERIFIED_TAG}:{VERIFIED_REF}");
    let have = git(repo, &["fetch", "--quiet", "--no-tags", "origin", &spec]).is_ok()
        && git_ok(repo, &["merge-base", "--is-ancestor", VERIFIED_REF, "origin/main"]);
    let target = follow_target(
        have,
        have && git_ok(repo, &["merge-base", "--is-ancestor", "HEAD", VERIFIED_REF]),
        have && git_ok(repo, &["merge-base", "--is-ancestor", VERIFIED_REF, "HEAD"]),
        git_ok(repo, &["merge-base", "--is-ancestor", "HEAD", "origin/main"]),
    );
    match target {
        FollowTarget::Verified => {
            git(repo, &["update-ref", "refs/remotes/origin/main", VERIFIED_REF])?;
        }
        FollowTarget::Head => {
            git(repo, &["update-ref", "refs/remotes/origin/main", "HEAD"])?;
        }
        FollowTarget::Main => {}
    }
    Ok(fetched)
}

fn git(repo: &Path, args: &[&str]) -> Result<String, String> {
    let mut cmd = Command::new("git");
    cmd.arg("-C").arg(repo).args(["-c", "core.fileMode=false"]).args(args);
    // Never wait on a credential prompt nobody can see.
    cmd.env("GIT_TERMINAL_PROMPT", "0").stdin(Stdio::null());
    let out = hidden(&mut cmd).output().map_err(|e| format!("git isn't available ({e}). Install Git for Windows and try again."))?;
    if out.status.success() {
        Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
    } else {
        let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
        let err = if err.is_empty() { String::from_utf8_lossy(&out.stdout).trim().to_string() } else { err };
        Err(format!("git {}: {}", args.first().copied().unwrap_or(""), git_error_summary(&err)))
    }
}

/// Pure (unit-tested): git's error, without hint lines and short enough for a status line.
pub fn git_error_summary(stderr: &str) -> String {
    let lines: Vec<&str> = stderr
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty() && !l.starts_with("hint:") && !l.eq_ignore_ascii_case("aborting"))
        .collect();
    let text = lines.join(" ");
    let text = text.trim_start_matches("error: ").trim_start_matches("fatal: ").to_string();
    if text.chars().count() > 300 { format!("{}…", text.chars().take(300).collect::<String>()) } else if text.is_empty() { "it failed without saying why".into() } else { text }
}

fn git_ok(repo: &Path, args: &[&str]) -> bool {
    git(repo, args).is_ok()
}

/// Paths from `git ... -z` output.
fn z_paths(out: &str) -> Vec<String> {
    out.split('\0').map(str::trim).filter(|p| !p.is_empty()).map(str::to_string).collect()
}

/// What the folder looks like next to origin/main. Pure input to `status_for`.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct Behind {
    /// Current branch, or "HEAD" when detached.
    pub branch: String,
    pub commits: u32,
    /// HEAD is already part of origin/main (nothing would be left behind).
    pub fast_forward: bool,
    pub newest: String,
    pub subjects: Vec<String>,
    /// Edited tracked files that updating sets aside in git stash.
    pub local_edits: usize,
    /// main was pulled earlier but its rebuild didn't finish.
    pub rebuild_pending: bool,
}

fn base_status() -> UpdateStatus {
    UpdateStatus {
        state: "up-to-date".into(),
        current_version: env!("CARGO_PKG_VERSION").into(),
        new_version: None,
        notes: None,
        message: "This folder has everything on main.".into(),
        progress: None,
    }
}

/// Pure (unit-tested): the status a source build shows for what `check` found. Every case that
/// has something new is "available" (the pill offers it; clicking gets and builds it in the
/// background). Lens sorts out the branch and local edits itself, and the message says
/// beforehand exactly what it will do.
pub fn status_for(b: &Behind) -> UpdateStatus {
    let base = base_status();
    let version = format!("main {}", b.newest);
    if b.commits == 0 {
        if b.rebuild_pending {
            return UpdateStatus {
                state: "available".into(),
                new_version: Some(version),
                message: "This folder already has the latest main, but the last build of it didn't finish. Get it to build it again while you keep working.".into(),
                ..base
            };
        }
        return base;
    }
    let n = b.commits;
    let changes = if n == 1 { "1 new change".to_string() } else { format!("{n} new changes") };
    let notes = b.subjects.iter().map(|s| format!("- {s}")).collect::<Vec<_>>().join("\n");
    let mut message = format!("{changes} on main. Lens gets and builds them in the background while you keep working, then says Update ready; clicking that restarts into it in a few seconds.");
    if b.branch == "HEAD" {
        message.push_str(" This folder isn't on a branch: Lens switches it to main and keeps where it was on a backup branch.");
    } else if b.branch != "main" {
        message.push_str(&format!(" This folder is on the branch \"{}\": Lens switches it to main and leaves that branch as it is.", b.branch));
    } else if !b.fast_forward {
        message.push_str(" This folder's main has commits that aren't on GitHub: Lens keeps them on a backup branch.");
    }
    if b.local_edits > 0 {
        let files = if b.local_edits == 1 { "1 edited file".to_string() } else { format!("{} edited files", b.local_edits) };
        message.push_str(&format!(" Your {files} go into git stash (git stash pop brings them back)."));
    }
    UpdateStatus { state: "available".into(), new_version: Some(version), notes: Some(notes), message, ..base }
}

// ------------------------------------------------------------------------------- local edits

/// One locally changed tracked file, as `tidy` sees it.
#[derive(Debug, Clone, PartialEq)]
pub struct LocalEdit {
    pub path: String,
    /// The file on disk is byte-for-byte what origin/main has (updating changes nothing).
    pub same_as_main: bool,
    /// HEAD has the file, so it can be reset from there.
    pub in_head: bool,
}

/// Pure (unit-tested): which local edits are reset (generated, or already what main has) and
/// which are set aside in git stash because they are someone's work.
pub fn sort_local_edits(edits: &[LocalEdit]) -> (Vec<String>, Vec<String>) {
    let mut reset = Vec::new();
    let mut stash = Vec::new();
    for e in edits {
        let generated = GENERATED.iter().any(|g| g.eq_ignore_ascii_case(&e.path));
        if e.in_head && (generated || e.same_as_main) {
            reset.push(e.path.clone());
        } else {
            stash.push(e.path.clone());
        }
    }
    (reset, stash)
}

fn local_edits(repo: &Path) -> Result<Vec<LocalEdit>, String> {
    let changed = z_paths(&git(repo, &["diff", "--name-only", "-z", "HEAD"])?);
    let mut out = Vec::new();
    for path in changed {
        let in_head = git_ok(repo, &["cat-file", "-e", &format!("HEAD:{path}")]);
        let on_disk = repo.join(&path);
        let same_as_main = on_disk.is_file()
            && match (git(repo, &["hash-object", "--", &path]), git(repo, &["rev-parse", "--verify", "-q", &format!("origin/main:{path}")])) {
                (Ok(a), Ok(b)) => a == b,
                _ => false,
            };
        out.push(LocalEdit { path, same_as_main, in_head });
    }
    Ok(out)
}

/// Pure (unit-tested): the backup branch to create before main is moved, so no commit is ever
/// left without a name. `head_on_main`: HEAD is part of origin/main. `main_on_origin`: the local
/// main branch (if any) is part of origin/main.
pub fn backup_branch(branch: &str, head_on_main: bool, main_exists: bool, main_on_origin: bool, stamp: &str) -> Option<(String, String)> {
    if branch == "HEAD" && !head_on_main {
        return Some((format!("lens-backup/detached-{stamp}"), "HEAD".into()));
    }
    if branch == "main" && !head_on_main {
        return Some((format!("lens-backup/main-{stamp}"), "main".into()));
    }
    if branch != "main" && main_exists && !main_on_origin {
        return Some((format!("lens-backup/main-{stamp}"), "main".into()));
    }
    None
}

/// `yyyymmdd-hhmmss` (UTC) for backup names.
fn stamp() -> String {
    let secs = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    stamp_for(secs)
}

/// Pure (unit-tested): Unix seconds as `yyyymmdd-hhmmss` (UTC; days-to-civil, Howard Hinnant).
pub fn stamp_for(secs: u64) -> String {
    let days = (secs / 86_400) as i64;
    let rem = secs % 86_400;
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(m <= 2);
    format!("{y:04}{m:02}{d:02}-{:02}{:02}{:02}", rem / 3600, rem % 3600 / 60, rem % 60)
}

/// What tidying and moving to main did, for the final message.
#[derive(Debug, Default)]
struct Moved {
    stashed: usize,
    set_aside: Vec<String>,
    backup: Option<String>,
    switched_from: Option<String>,
}

/// Step 1: fetch, tidy and move the folder to origin/main. Never deletes anyone's work.
fn get_code(repo: &Path, step: &dyn Fn(&str, u8)) -> Result<Moved, String> {
    step("Getting the latest changes from GitHub…", 1);
    fetch_main(repo).map_err(|e| format!("Couldn't reach GitHub ({e}). Check the internet connection and try again."))?;
    let when = stamp();
    let mut moved = Moved::default();

    step("Making room for the new code…", 3);
    // Tracked edits: reset what is generated or already on main, stash the rest.
    let (reset, stash) = sort_local_edits(&local_edits(repo)?);
    if !reset.is_empty() {
        let mut args = vec!["checkout", "HEAD", "--"];
        args.extend(reset.iter().map(String::as_str));
        git(repo, &args)?;
    }
    if !stash.is_empty() {
        let msg = format!("Lens update {when}: your local edits");
        let mut args = vec!["stash", "push", "--quiet", "-m", msg.as_str(), "--"];
        args.extend(stash.iter().map(String::as_str));
        git(repo, &args).map_err(|e| format!("Couldn't set your local edits aside, so nothing was changed ({e})."))?;
        moved.stashed = stash.len();
    }
    // Untracked files main now adds would block the checkout: same content is removed (main
    // brings it back), anything else moves to .dev\update-backup.
    let added = z_paths(&git(repo, &["diff", "--name-only", "-z", "--diff-filter=A", "HEAD", "origin/main"])?);
    for path in added {
        let on_disk = repo.join(&path);
        if !on_disk.is_file() || git_ok(repo, &["ls-files", "--error-unmatch", "--", &path]) {
            continue;
        }
        let same = matches!(
            (git(repo, &["hash-object", "--", &path]), git(repo, &["rev-parse", &format!("origin/main:{path}")])),
            (Ok(a), Ok(b)) if a == b
        );
        if same {
            let _ = std::fs::remove_file(&on_disk);
        } else {
            let dest = repo.join(".dev").join("update-backup").join(&when).join(&path);
            if let Some(dir) = dest.parent() {
                std::fs::create_dir_all(dir).map_err(|e| format!("Couldn't make room for {path}: {e}"))?;
            }
            std::fs::rename(&on_disk, &dest).map_err(|e| format!("Couldn't move {path} out of the way: {e}"))?;
            moved.set_aside.push(path);
        }
    }

    step("Moving this folder to the latest main…", 5);
    let branch = git(repo, &["rev-parse", "--abbrev-ref", "HEAD"])?;
    let head_on_main = git_ok(repo, &["merge-base", "--is-ancestor", "HEAD", "origin/main"]);
    let main_exists = git_ok(repo, &["rev-parse", "--verify", "-q", "refs/heads/main"]);
    let main_on_origin = main_exists && git_ok(repo, &["merge-base", "--is-ancestor", "refs/heads/main", "origin/main"]);
    if let Some((name, from)) = backup_branch(&branch, head_on_main, main_exists, main_on_origin, &when) {
        git(repo, &["branch", &name, &from])?;
        moved.backup = Some(name);
    }
    if branch != "main" {
        moved.switched_from = Some(branch);
    }
    git(repo, &["checkout", "--quiet", "-B", "main", "--track", "origin/main"])
        .map_err(|e| format!("Couldn't move this folder to main ({e}). Your files are as they were before the update; anything set aside is in git stash or .dev\\update-backup."))?;
    Ok(moved)
}

fn moved_note(m: &Moved) -> String {
    let mut s = String::new();
    if let Some(b) = &m.switched_from {
        if b != "HEAD" {
            s.push_str(&format!(" Switched from the branch \"{b}\" to main."));
        }
    }
    if let Some(b) = &m.backup {
        s.push_str(&format!(" Commits that weren't on main are kept on the branch \"{b}\"."));
    }
    if m.stashed > 0 {
        s.push_str(&format!(" Your local edits ({} files) are in git stash; git stash pop brings them back.", m.stashed));
    }
    if !m.set_aside.is_empty() {
        s.push_str(&format!(" {} untracked files main now has were moved to .dev\\update-backup.", m.set_aside.len()));
    }
    s
}

// ------------------------------------------------------------------------------------ check

/// Fetches origin/main and compares. Blocking (runs git); call off the UI thread.
pub fn check(repo: &Path) -> UpdateStatus {
    let err = |m: String| UpdateStatus { state: "error".into(), message: m, ..base_status() };
    if let Err(e) = fetch_main(repo) {
        return err(format!("Couldn't reach GitHub to look for changes on main ({e})."));
    }
    let read = || -> Result<Behind, String> {
        let commits = git(repo, &["rev-list", "--count", "HEAD..origin/main"])?.parse::<u32>().unwrap_or(0);
        let branch = git(repo, &["rev-parse", "--abbrev-ref", "HEAD"])?;
        let fast_forward = git_ok(repo, &["merge-base", "--is-ancestor", "HEAD", "origin/main"]);
        let newest = git(repo, &["rev-parse", "--short", "origin/main"])?;
        let subjects = git(repo, &["log", "--format=%s", "-n", "20", "HEAD..origin/main"])?.lines().map(str::to_string).collect();
        let local_edits = if commits > 0 { sort_local_edits(&local_edits(repo)?).1.len() } else { 0 };
        let exe = std::env::current_exe().unwrap_or_default();
        let rebuild_pending = build_kind(&exe) == "release" && repo.join(PENDING_MARKER).exists();
        Ok(Behind { branch, commits, fast_forward, newest, subjects, local_edits, rebuild_pending })
    };
    match read() {
        Ok(b) => status_for(&b),
        Err(e) => err(format!("Couldn't compare this folder with main ({e}).")),
    }
}

// ------------------------------------------------------------------------------------ build

/// The running exe and every hard link cargo keeps of it (`deps\lens_ui-<hash>.exe`) move aside
/// to `*.old`, so the build can write new ones while this Lens keeps running.
fn move_running_exe_aside(exe: &Path) -> Result<Vec<(PathBuf, PathBuf)>, String> {
    let mut moved = Vec::new();
    let mut targets = vec![exe.to_path_buf()];
    if let Some(deps) = exe.parent().map(|p| p.join("deps")) {
        if let Ok(rd) = std::fs::read_dir(&deps) {
            for e in rd.flatten() {
                let name = e.file_name().to_string_lossy().to_lowercase();
                if name.starts_with("lens_ui") && name.ends_with(".exe") {
                    targets.push(e.path());
                }
            }
        }
    }
    for from in targets.into_iter().filter(|p| p.exists()) {
        let to = PathBuf::from(format!("{}.old", from.display()));
        let _ = std::fs::remove_file(&to);
        if let Err(e) = std::fs::rename(&from, &to) {
            put_back(&moved);
            return Err(format!("Couldn't move the running Lens aside for the new build ({e})."));
        }
        moved.push((from, to));
    }
    // A copy goes straight back: if the build never finishes (the PC signs out or sleeps, the build
    // fails), the folder still has a lens-ui.exe that starts. The build overwrites it when done.
    if let Some((from, to)) = moved.first() {
        let _ = std::fs::copy(to, from);
    }
    Ok(moved)
}

fn put_back(moved: &[(PathBuf, PathBuf)]) {
    for (from, to) in moved {
        if !from.exists() {
            let _ = std::fs::rename(to, from);
        }
    }
}

/// Deletes the `*.old` exes a previous update left (run at start, once the old Lens is gone).
pub fn cleanup_after_update() {
    let Ok(exe) = std::env::current_exe() else { return };
    let Some(dir) = exe.parent() else { return };
    for d in [dir.to_path_buf(), dir.join("deps")] {
        if let Ok(rd) = std::fs::read_dir(&d) {
            for e in rd.flatten() {
                let name = e.file_name().to_string_lossy().to_lowercase();
                if name.ends_with(".exe.old") {
                    let _ = std::fs::remove_file(e.path());
                }
            }
        }
    }
}

/// Where a build is, read from its log (build-logs\build-*.log, which build-lens.ps1 writes as it
/// goes; its console output can arrive only at the end when nobody is watching a window).
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum BuildPhase {
    Starting,
    Dependencies,
    Interface,
    Compiling,
    Finished,
}

/// Pure (unit-tested): the furthest phase a build log has reached.
pub fn build_phase(log: &str) -> BuildPhase {
    if log.contains("Finished `release`") || log.contains("Built application at") {
        BuildPhase::Finished
    } else if log.contains("   Compiling ") || log.contains("built in ") {
        BuildPhase::Compiling
    } else if log.contains("===== Compiling") {
        BuildPhase::Interface
    } else if log.contains("===== Installing") {
        BuildPhase::Dependencies
    } else {
        BuildPhase::Starting
    }
}

/// Pure (unit-tested): overall progress (0-100) for a build phase. While compiling, which is most
/// of the time, it follows the clock against how long the last compile took, easing towards
/// 97% so it keeps moving on a slower run and never claims to be done before it is.
/// The short phases before it creep through their own small band (`compile_secs` is then the
/// time spent in that phase), so the ring never sits still for long.
pub fn build_percent(phase: BuildPhase, compile_secs: f64, expected_compile_secs: f64) -> u8 {
    let creep = |lo: f64, hi: f64| {
        let frac = 1.0 - (-compile_secs.max(0.0) / 25.0).exp();
        (lo + (hi - lo) * frac).floor().min(hi - 1.0) as u8
    };
    match phase {
        BuildPhase::Starting => creep(7.0, 10.0),
        BuildPhase::Dependencies => creep(10.0, 14.0),
        BuildPhase::Interface => creep(14.0, 20.0),
        BuildPhase::Compiling => {
            let expected = expected_compile_secs.max(30.0);
            let frac = 1.0 - (-1.6 * compile_secs.max(0.0) / expected).exp();
            (20.0 + 77.0 * frac).floor().min(97.0) as u8
        }
        BuildPhase::Finished => 98,
    }
}

/// Pure (unit-tested): the words under the ring for a phase.
pub fn build_message(phase: BuildPhase) -> &'static str {
    match phase {
        BuildPhase::Starting => "Building the new Lens: checking the tools it needs…",
        BuildPhase::Dependencies => "Building the new Lens: installing dependencies…",
        BuildPhase::Interface => "Building the new Lens: the interface…",
        BuildPhase::Compiling => "Building the new Lens: compiling (a few minutes; keep working)…",
        BuildPhase::Finished => "Building the new Lens: finishing…",
    }
}

const LAST_COMPILE: &str = ".dev/last-compile-secs";

/// The newest build log started at or after `since`.
fn newest_log(repo: &Path, since: std::time::SystemTime) -> Option<PathBuf> {
    std::fs::read_dir(repo.join("build-logs"))
        .ok()?
        .flatten()
        .filter(|e| e.file_name().to_string_lossy().starts_with("build-"))
        .filter_map(|e| Some((e.metadata().ok()?.modified().ok()?, e.path())))
        .filter(|(m, _)| *m >= since - std::time::Duration::from_secs(5))
        .max_by_key(|(m, _)| *m)
        .map(|(_, p)| p)
}

/// Pure (unit-tested): the plain-words reason build-lens.ps1 printed after "The build stopped",
/// and the path of its full log.
pub fn build_failure(lines: &[String]) -> (String, Option<String>) {
    let log = lines.iter().rev().find_map(|l| l.trim().strip_prefix("Full log:").map(|p| p.trim().to_string()));
    let start = lines.iter().position(|l| l.contains("The build stopped")).map(|i| i + 1);
    let why = match start {
        Some(i) => lines[i..]
            .iter()
            .map(|l| l.trim())
            .filter(|l| !l.is_empty())
            .take_while(|l| !l.starts_with("Full log:"))
            .take(2)
            .collect::<Vec<_>>()
            .join(" "),
        None => lines.iter().rev().map(|l| l.trim()).find(|l| l.starts_with("NEED")).map(|l| format!("The build needs something installed: {}", l.trim_start_matches("NEED").trim())).unwrap_or_default(),
    };
    (why, log)
}

/// Runs the build for an update and makes sure the desktop is never left without Lens: if this
/// Lens is gone when the build ends (closed, or crashed while the PC was busy), the helper puts
/// the right exe in place and starts it. Lens normally reads the result itself.
/// Its output goes to a file, never a pipe to Lens: if Lens goes away mid-build, a broken pipe
/// would take the build down with it.
const BUILD_WRAPPER: &str = r#"param([string]$Repo, [string]$Exe, [int]$LensPid, [int]$StartIfGone = 1)
$build = { & powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass -File (Join-Path $Repo 'tools\build\build-lens.ps1') -NoBundle -KeepRunning -LowMemory | Out-Host; return $LASTEXITCODE }
$code = & $build
if ($code -ne 0) {
  # Lens was started again from the copy at lens-ui.exe while the build ran (a restart by hand),
  # so cargo couldn't replace it at the very end. Windows lets a running exe be renamed: move it
  # aside (cleaned up after the next update) and finish, which only relinks.
  $log = Get-ChildItem -LiteralPath (Join-Path $Repo 'build-logs') -Filter 'build-*.log' -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if ($log -and (Select-String -LiteralPath $log.FullName -Pattern 'failed to remove file .*lens-ui\.exe' -Quiet)) {
    $aside = Join-Path (Split-Path $Exe) ("lens-ui.{0}.exe.old" -f (Get-Date -Format 'yyyyMMddHHmmss'))
    Move-Item -LiteralPath $Exe -Destination $aside -Force -ErrorAction SilentlyContinue
    $code = & $build
  }
}
if ($code -eq 0) { Remove-Item -LiteralPath (Join-Path $Repo '.dev\update-pending') -ErrorAction SilentlyContinue }
if (-not (Test-Path -LiteralPath $Exe) -and (Test-Path -LiteralPath "$Exe.old")) { Move-Item -LiteralPath "$Exe.old" -Destination $Exe -Force }
if ($StartIfGone -and -not (Get-Process -Id $LensPid -ErrorAction SilentlyContinue)) {
  if (Test-Path -LiteralPath $Exe) { Start-Process -FilePath $Exe -WorkingDirectory (Split-Path $Exe) }
}
exit $code
"#;

/// Where a release build goes and what happens around it.
struct BuildPlan<'a> {
    /// The checkout that is built (this folder, or a dev build's side folder).
    src: &'a Path,
    /// This folder: where the compile time is remembered.
    repo: &'a Path,
    /// The exe the build writes.
    exe: &'a Path,
    /// `CARGO_TARGET_DIR` when building outside this folder (shares its compiled dependencies).
    target_dir: Option<PathBuf>,
    /// Start the new exe if this Lens is gone when the build ends (not for a dev build, whose
    /// `tauri dev` brings its own Lens back).
    start_if_gone: bool,
}

/// Step 2: build-lens.ps1 (-LowMemory: fewer parallel jobs), hidden and at below-normal priority,
/// its progress read from its log.
fn build_release(plan: &BuildPlan, step: &(dyn Fn(&str, u8) + Sync)) -> Result<(), String> {
    let BuildPlan { src, repo, exe, .. } = *plan;
    step(build_message(BuildPhase::Starting), build_percent(BuildPhase::Starting, 0.0, 1.0));
    let wrapper = std::env::temp_dir().join("lens-update-build.ps1");
    std::fs::write(&wrapper, BUILD_WRAPPER).map_err(|e| format!("Couldn't prepare the build ({e})."))?;
    let out_path = std::env::temp_dir().join("lens-update-build.out");
    let out = std::fs::File::create(&out_path).map_err(|e| format!("Couldn't prepare the build ({e})."))?;
    let moved = move_running_exe_aside(exe)?;
    let mut cmd = Command::new("powershell.exe");
    cmd.args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File"])
        .arg(&wrapper)
        .arg("-Repo")
        .arg(src)
        .arg("-Exe")
        .arg(exe)
        .arg("-LensPid")
        .arg(std::process::id().to_string())
        .arg("-StartIfGone")
        .arg(if plan.start_if_gone { "1" } else { "0" })
        .current_dir(src)
        .stdin(Stdio::null())
        .stdout(Stdio::from(out))
        .stderr(Stdio::null());
    if let Some(dir) = &plan.target_dir {
        cmd.env("CARGO_TARGET_DIR", dir);
    }
    let started = std::time::SystemTime::now();
    let mut child = match hidden_and_polite(&mut cmd).spawn() {
        Ok(c) => c,
        Err(e) => {
            put_back(&moved);
            return Err(format!("Couldn't start the build ({e})."));
        }
    };
    let expected: f64 = std::fs::read_to_string(repo.join(LAST_COMPILE)).ok().and_then(|t| t.trim().parse().ok()).unwrap_or(300.0);
    let done = AtomicBool::new(false);
    let mut tail: Vec<String> = Vec::new();
    let mut compile_took: Option<f64> = None;
    let mut ok = false;
    std::thread::scope(|scope| {
        // Progress: read the log every second, whatever the console output does.
        let watcher = scope.spawn(|| {
            let mut compile_start: Option<std::time::Instant> = None;
            let mut phase_start = (BuildPhase::Starting, std::time::Instant::now());
            let mut last = (BuildPhase::Starting, 0u8);
            let mut took = None;
            while !done.load(Ordering::SeqCst) {
                std::thread::sleep(std::time::Duration::from_secs(1));
                let text = newest_log(src, started).and_then(|p| std::fs::read_to_string(p).ok()).unwrap_or_default();
                let phase = build_phase(&text);
                if phase >= BuildPhase::Compiling && compile_start.is_none() {
                    compile_start = Some(std::time::Instant::now());
                }
                if phase != phase_start.0 {
                    phase_start = (phase, std::time::Instant::now());
                }
                let secs = if phase >= BuildPhase::Compiling {
                    compile_start.map(|t| t.elapsed().as_secs_f64()).unwrap_or(0.0)
                } else {
                    phase_start.1.elapsed().as_secs_f64()
                };
                if phase == BuildPhase::Finished && took.is_none() {
                    took = Some(secs);
                }
                let pct = build_percent(phase, secs, expected);
                if (phase, pct) != last {
                    last = (phase, pct);
                    step(build_message(phase), pct);
                }
            }
            // The build can end between two reads, before "Finished" was seen: time it to here.
            took.or_else(|| compile_start.map(|t| t.elapsed().as_secs_f64()))
        });
        ok = child.wait().map(|s| s.success()).unwrap_or(false);
        done.store(true, Ordering::SeqCst);
        compile_took = watcher.join().ok().flatten();
    });
    if let Ok(f) = std::fs::File::open(&out_path) {
        let lines: Vec<String> = BufReader::new(f).lines().map_while(Result::ok).collect();
        tail = lines[lines.len().saturating_sub(200)..].to_vec();
    }
    // The build regenerates these; leave the folder clean for the next update.
    let mut args = vec!["checkout", "HEAD", "--"];
    args.extend(GENERATED.iter().copied());
    let _ = git(src, &args);
    // The folder always has a lens-ui.exe now (the copy kept aside), so only a fresh one counts.
    let fresh = std::fs::metadata(exe).and_then(|m| m.modified()).map(|m| m >= started).unwrap_or(false);
    if ok && fresh {
        if let Some(t) = compile_took.filter(|t| *t > 5.0) {
            let _ = std::fs::write(repo.join(LAST_COMPILE), format!("{t:.0}"));
        }
        return Ok(());
    }
    put_back(&moved);
    let (why, log) = build_failure(&tail);
    let mut msg = "The new build didn't finish, so you're still on the Lens you had.".to_string();
    if !why.is_empty() {
        msg.push(' ');
        msg.push_str(&why);
    }
    if let Some(l) = log {
        msg.push_str(&format!(" Full log: {l}"));
    }
    msg.push_str(" Check now in Settings › Updates offers it again.");
    Err(msg)
}

/// Waits for this Lens to exit, starts the new build at once, and gives the taskbar back if the
/// new Lens isn't running a little later (this Lens left it hidden so it wouldn't flash). Hidden;
/// outlives Lens.
const RELAUNCH: &str = r#"param([int]$LensPid, [string]$Exe, [string]$Repo)
Wait-Process -Id $LensPid -Timeout 60 -ErrorAction SilentlyContinue
$p = Start-Process -FilePath $Exe -WorkingDirectory (Split-Path $Exe) -PassThru
Start-Sleep -Seconds 20
if (-not $p -or $p.HasExited) {
  $restore = Join-Path $Repo 'Restore-Windows-Taskbar.bat'
  if (Test-Path -LiteralPath $restore) { & cmd.exe /d /c "`"$restore`"" | Out-Null }
}
"#;

fn relaunch_after_exit(exe: &Path, repo: &Path) -> Result<(), String> {
    let script = std::env::temp_dir().join("lens-relaunch.ps1");
    std::fs::write(&script, RELAUNCH).map_err(|e| format!("Couldn't prepare the restart ({e})."))?;
    let mut cmd = Command::new("powershell.exe");
    cmd.args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-File"])
        .arg(&script)
        .arg("-LensPid")
        .arg(std::process::id().to_string())
        .arg("-Exe")
        .arg(exe)
        .arg("-Repo")
        .arg(repo)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    hidden(&mut cmd).spawn().map(|_| ()).map_err(|e| format!("Couldn't start the new Lens ({e})."))
}

/// Where a dev build's update is checked out and built: a git worktree outside this folder, so
/// neither `tauri dev` nor vite sees it change.
pub fn side_tree_dir() -> PathBuf {
    let base = std::env::var_os("LOCALAPPDATA").map(PathBuf::from).unwrap_or_else(std::env::temp_dir);
    base.join("LensUI").join("update-tree")
}

/// Step 1 for a dev build: fetch main and check it out in the side folder (made once, reused).
fn prepare_side_tree(repo: &Path, step: &dyn Fn(&str, u8)) -> Result<PathBuf, String> {
    prepare_side_tree_at(repo, &side_tree_dir(), step)
}

fn prepare_side_tree_at(repo: &Path, side: &Path, step: &dyn Fn(&str, u8)) -> Result<PathBuf, String> {
    step("Getting the latest changes from GitHub…", 1);
    fetch_main(repo).map_err(|e| format!("Couldn't reach GitHub ({e}). Check the internet connection and try again."))?;
    step("Setting up the new version beside this one…", 4);
    let side = side.to_path_buf();
    let _ = git(repo, &["worktree", "prune"]);
    let reuse = side.join(".git").exists()
        && git(&side, &["checkout", "--quiet", "--force", "--detach", "origin/main"]).is_ok()
        // Ignored files (node_modules) stay, so the next build is quick.
        && git(&side, &["clean", "-fdq"]).is_ok();
    if !reuse {
        if side.exists() {
            let _ = git(repo, &["worktree", "remove", "--force", &side.to_string_lossy()]);
            let _ = std::fs::remove_dir_all(&side);
        }
        if let Some(parent) = side.parent() {
            std::fs::create_dir_all(parent).map_err(|e| format!("Couldn't make a folder for the new version ({e})."))?;
        }
        git(repo, &["worktree", "add", "--force", "--detach", &side.to_string_lossy(), "origin/main"]).map_err(|e| format!("Couldn't check out main beside this folder ({e})."))?;
    }
    Ok(side)
}

/// Set by the old Lens when a dev build hands over: this folder, which the new Lens moves to main
/// once the dev build (and `tauri dev`, which ends with it) is gone.
pub const SWAP_CATCH_UP_ENV: &str = "LENS_SWAP_CATCH_UP";
/// The old Lens's process id, so the new one knows when it has gone.
pub const SWAP_FROM_PID_ENV: &str = "LENS_SWAP_FROM_PID";

#[cfg(windows)]
fn process_alive(pid: u32) -> bool {
    use windows::Win32::Foundation::{CloseHandle, STILL_ACTIVE};
    use windows::Win32::System::Threading::{GetExitCodeProcess, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION};
    unsafe {
        let Ok(h) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) else { return false };
        let mut code = 0u32;
        let alive = GetExitCodeProcess(h, &mut code).is_ok() && code == STILL_ACTIVE.0 as u32;
        let _ = CloseHandle(h);
        alive
    }
}
#[cfg(not(windows))]
fn process_alive(_pid: u32) -> bool {
    false
}

/// Called at start-up: after a dev build handed over to its side build, move this folder to main
/// (the same careful tidy as any update: nothing is lost), so the next dev run is up to date too.
pub fn catch_up_after_swap() {
    let Some(repo) = std::env::var_os(SWAP_CATCH_UP_ENV).map(PathBuf::from) else { return };
    let from = std::env::var(SWAP_FROM_PID_ENV).ok().and_then(|p| p.parse::<u32>().ok());
    std::env::remove_var(SWAP_CATCH_UP_ENV);
    std::thread::spawn(move || {
        let started = std::time::Instant::now();
        while from.is_some_and(process_alive) && started.elapsed() < std::time::Duration::from_secs(90) {
            std::thread::sleep(std::time::Duration::from_millis(500));
        }
        // tauri dev shuts its dev server down once its Lens has gone.
        std::thread::sleep(std::time::Duration::from_secs(5));
        if BUSY.swap(true, Ordering::SeqCst) {
            return;
        }
        match get_code(&repo, &|_, _| {}) {
            Ok(m) => {
                crate::tester::log("info", "update", &format!("Moved the dev folder to main after the switch.{}", moved_note(&m)));
            }
            Err(e) => {
                crate::tester::log("error", "update", &format!("Couldn't move the dev folder to main after the switch: {e}"));
            }
        }
        BUSY.store(false, Ordering::SeqCst);
    });
}

/// A dev build's dependencies, installed when bun.lock changed (as Launch-Lens-UI.bat does).
#[allow(dead_code)]
fn install_dev_dependencies(repo: &Path, step: &dyn Fn(&str, u8)) -> Result<(), String> {
    let lock = std::fs::read(repo.join("bun.lock")).unwrap_or_default();
    let installed = std::fs::read(repo.join(".dev").join("bun.lock.installed")).ok();
    if installed.as_deref() == Some(lock.as_slice()) && repo.join("node_modules").exists() {
        return Ok(());
    }
    step("Installing changed dependencies…", 40);
    let mut cmd = Command::new("cmd.exe");
    cmd.args(["/d", "/c", "bun install"]).current_dir(repo).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::piped());
    let out = hidden(&mut cmd).output().map_err(|e| format!("Couldn't run bun install ({e})."))?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr);
        return Err(format!("bun install failed: {}", git_error_summary(&err)));
    }
    let _ = std::fs::create_dir_all(repo.join(".dev"));
    let _ = std::fs::write(repo.join(".dev").join("bun.lock.installed"), lock);
    Ok(())
}

// ---------------------------------------------------------------------------------- prepare

/// "Get the update" for a source build: gets main and builds it in the background while Lens
/// keeps running. `publish` receives "downloading" with a percentage as it goes, then "ready"
/// (the new exe is built; `restart_into_build` starts it), "up-to-date" for a dev build (tauri dev
/// reloads by itself), or "error" with what went wrong. Returns at once.
pub fn start_prepare(repo: &Path, version: Option<String>, publish: impl Fn(UpdateStatus) + Send + Sync + 'static) -> Result<(), String> {
    if BUSY.swap(true, Ordering::SeqCst) {
        return Err("Lens is already getting the update.".into());
    }
    let exe = std::env::current_exe().map_err(|e| {
        BUSY.store(false, Ordering::SeqCst);
        e.to_string()
    })?;
    let repo = repo.to_path_buf();
    std::thread::spawn(move || {
        let status = |state: &str, message: String, progress: Option<u8>| UpdateStatus { state: state.into(), new_version: version.clone(), message, progress, ..base_status() };
        let step = |m: &str, pct: u8| publish(status("downloading", m.to_string(), Some(pct)));
        // Ok((built, message)): built is false for a dev build, which reloads by itself.
        let result = (|| -> Result<(bool, String), String> {
            if build_kind(&exe) == "dev" {
                // Leave the running dev build's files alone (tauri dev would kill Lens and reload
                // every window); build main beside it into this folder's target\release.
                let side = prepare_side_tree(&repo, &step)?;
                let target = repo.join("src-tauri").join("target");
                let new_exe = target.join("release").join(exe.file_name().unwrap_or_else(|| std::ffi::OsStr::new("lens-ui.exe")));
                build_release(&BuildPlan { src: &side, repo: &repo, exe: &new_exe, target_dir: Some(target), start_if_gone: false }, &step)?;
                *SWAP_TARGET.lock().unwrap_or_else(|e| e.into_inner()) = Some(new_exe);
                return Ok((true, "The new Lens is built. Click Update ready to switch to it: it takes over in a second, as a release build (Launch-Lens-UI.bat starts the dev build again).".to_string()));
            }
            let moved = get_code(&repo, &step)?;
            let note = moved_note(&moved);
            let newest = git(&repo, &["rev-parse", "--short", "HEAD"]).unwrap_or_default();
            let _ = std::fs::create_dir_all(repo.join(".dev"));
            let _ = std::fs::write(repo.join(PENDING_MARKER), &newest);
            build_release(&BuildPlan { src: &repo, repo: &repo, exe: &exe, target_dir: None, start_if_gone: true }, &step)?;
            let _ = std::fs::remove_file(repo.join(PENDING_MARKER));
            Ok((true, format!("The new Lens is built. Click Update ready to switch to it; it takes over in a second.{note}")))
        })();
        match result {
            Ok((true, done)) => {
                BUILT.store(true, Ordering::SeqCst);
                crate::tester::log("info", "update", "Source update built and ready");
                publish(status("ready", done, None));
            }
            Ok((false, done)) => {
                publish(UpdateStatus { new_version: None, ..status("up-to-date", done, None) });
            }
            Err(e) => {
                crate::tester::log("error", "update", &e);
                publish(status("error", e, None));
            }
        }
        BUSY.store(false, Ordering::SeqCst);
    });
    Ok(())
}

/// Set by the old Lens when it starts the new one: the file the new Lens writes once its start-up
/// windows are built, so the old one can step aside without a gap (`signal_swap_ready`).
pub const SWAP_READY_ENV: &str = "LENS_SWAP_READY_FILE";

/// Pure (unit-tested): the exe to start, even if this process reports the renamed image.
pub fn new_exe_path(current: &Path) -> PathBuf {
    let s = current.to_string_lossy();
    match s.strip_suffix(".old") {
        Some(base) => PathBuf::from(base),
        None => current.to_path_buf(),
    }
}

/// Called by a Lens started for an update swap once its start-up windows are built.
pub fn signal_swap_ready() {
    if let Ok(path) = std::env::var(SWAP_READY_ENV) {
        if !path.trim().is_empty() {
            let _ = std::fs::write(path, b"ready");
        }
    }
}

/// "Update ready" clicked: an instant swap. This Lens lets go of everything system-wide (hooks,
/// hotkeys, tray, pointer, window styling; the taskbar stays hidden) but leaves its Dock and bars
/// on screen, starts the new build straight away, and exits only once the new one says its
/// windows are built, so the new Dock replaces the old one in place instead of the desktop going
/// empty for the ten seconds Lens takes to start. If the new Lens doesn't come up, this one
/// shows the taskbar again and the previous build is started instead.
pub fn restart_into_build(app: &tauri::AppHandle) -> Result<String, String> {
    let current = std::env::current_exe().map_err(|e| e.to_string())?;
    let side = SWAP_TARGET.lock().unwrap_or_else(|e| e.into_inner()).clone();
    let from_dev = side.is_some();
    let exe = side.unwrap_or_else(|| new_exe_path(&current));
    if !exe.exists() {
        return Err("The new build isn't there any more. Check now in Settings › Updates offers it again.".into());
    }
    let ready = std::env::temp_dir().join(format!("lens-swap-ready-{}", std::process::id()));
    let _ = std::fs::remove_file(&ready);
    crate::commands::power::release_for_update_swap(app);
    let mut cmd = Command::new(&exe);
    cmd.current_dir(exe.parent().unwrap_or(Path::new(".")))
        .env(SWAP_READY_ENV, &ready)
        .env(SWAP_FROM_PID_ENV, std::process::id().to_string())
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    if from_dev {
        if let Some(repo) = repo_root() {
            cmd.env(SWAP_CATCH_UP_ENV, repo);
        }
    }
    let mut child = match cmd.spawn() {
        Ok(c) => c,
        Err(e) => {
            crate::commands::power::finish_failed_update_swap(app);
            return Err(format!("Couldn't start the new Lens ({e})."));
        }
    };
    let app = app.clone();
    std::thread::spawn(move || {
        let started = std::time::Instant::now();
        let outcome = loop {
            if ready.exists() {
                // Let the new windows paint their first frame before the old ones go.
                std::thread::sleep(std::time::Duration::from_millis(400));
                break true;
            }
            if matches!(child.try_wait(), Ok(Some(_))) {
                break false;
            }
            if started.elapsed() > std::time::Duration::from_secs(45) {
                // Running but slow to say so: hand over anyway; it keeps the taskbar hidden.
                break true;
            }
            std::thread::sleep(std::time::Duration::from_millis(100));
        };
        let _ = std::fs::remove_file(&ready);
        if outcome {
            crate::tester::log("info", "update", &format!("Swapped into the new build in {:.1}s", started.elapsed().as_secs_f64()));
        } else {
            crate::tester::log("error", "update", "The new build exited during the swap; starting the previous one");
            crate::commands::power::finish_failed_update_swap(&app);
            if let Some(repo) = repo_root() {
                // Back to what was running: the previous release exe, or the dev build.
                let previous = if from_dev { repo.join("Launch-Lens-UI.bat") } else { PathBuf::from(format!("{}.old", exe.display())) };
                if previous.exists() {
                    let _ = relaunch_after_exit(&previous, &repo);
                }
            }
        }
        app.exit(0);
    });
    Ok("Switching to the new Lens…".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn behind(branch: &str, commits: u32, ff: bool) -> Behind {
        Behind { branch: branch.into(), commits, fast_forward: ff, newest: "abc1234".into(), subjects: vec!["Fix the Dock".into(), "Add a theme".into()], ..Default::default() }
    }

    #[test]
    fn source_folders_follow_only_commits_ci_proved_boot() {
        use FollowTarget::*;
        // Behind the proven commit: update up to it, not to the newest main.
        assert_eq!(follow_target(true, true, false, true), Verified);
        // Already past it (a hand pull): stay, never move backwards.
        assert_eq!(follow_target(true, false, true, true), Head);
        // No tag on GitHub (a fork) or a folder off main: main as before.
        assert_eq!(follow_target(false, false, false, true), Main);
        assert_eq!(follow_target(true, false, false, false), Main);
    }

    #[test]
    fn a_build_folder_written_lately_means_a_build_runs() {
        let now = std::time::SystemTime::now();
        assert!(recently_written(now, now - std::time::Duration::from_secs(10)));
        assert!(!recently_written(now, now - std::time::Duration::from_secs(600)));
        // A timestamp a little in the future (clock skew) still counts.
        assert!(recently_written(now, now + std::time::Duration::from_secs(2)));
    }

    #[test]
    fn nothing_new_is_up_to_date() {
        let st = status_for(&behind("main", 0, true));
        assert_eq!(st.state, "up-to-date");
        assert!(st.new_version.is_none(), "no pill and no notification");
    }

    #[test]
    fn new_commits_on_main_are_offered() {
        let st = status_for(&behind("main", 2, true));
        assert_eq!(st.state, "available", "the Top Bar pill offers it");
        assert_eq!(st.new_version.as_deref(), Some("main abc1234"));
        assert!(st.message.contains("2 new changes"));
        assert!(st.message.contains("keep working"));
        assert_eq!(st.notes.as_deref(), Some("- Fix the Dock\n- Add a theme"));
    }

    #[test]
    fn another_branch_diverged_or_edited_is_still_offered_and_says_what_happens() {
        let st = status_for(&behind("feature/x", 3, true));
        assert_eq!(st.state, "available");
        assert!(st.message.contains("\"feature/x\"") && st.message.contains("switches it to main"));
        let st = status_for(&behind("main", 1, false));
        assert_eq!(st.state, "available");
        assert!(st.message.contains("backup branch"));
        let st = status_for(&behind("HEAD", 1, false));
        assert!(st.message.contains("isn't on a branch"));
        let st = status_for(&Behind { local_edits: 2, ..behind("main", 1, true) });
        assert!(st.message.contains("2 edited files") && st.message.contains("git stash pop"));
    }

    #[test]
    fn an_unfinished_rebuild_is_offered_again() {
        let st = status_for(&Behind { rebuild_pending: true, ..behind("main", 0, true) });
        assert_eq!(st.state, "available");
        assert!(st.message.contains("didn't finish"));
    }

    #[test]
    fn generated_and_identical_edits_are_reset_the_rest_stashed() {
        let e = |path: &str, same: bool, in_head: bool| LocalEdit { path: path.into(), same_as_main: same, in_head };
        let (reset, stash) = sort_local_edits(&[
            e("src/tester/buildInfo.ts", false, true),
            e("tools/build/build-lens.ps1", true, true),
            e("src/dock/Dock.tsx", false, true),
            e("src/new.ts", true, false),
        ]);
        assert_eq!(reset, vec!["src/tester/buildInfo.ts", "tools/build/build-lens.ps1"]);
        assert_eq!(stash, vec!["src/dock/Dock.tsx", "src/new.ts"], "someone's work is never reset");
    }

    #[test]
    fn commits_that_would_be_left_behind_get_a_backup_branch() {
        assert_eq!(backup_branch("main", true, true, true, "t"), None, "a plain fast-forward");
        assert_eq!(backup_branch("feature/x", false, true, true, "t"), None, "the branch itself keeps its commits");
        assert_eq!(backup_branch("main", false, true, false, "t"), Some(("lens-backup/main-t".into(), "main".into())));
        assert_eq!(backup_branch("feature/x", true, true, false, "t"), Some(("lens-backup/main-t".into(), "main".into())));
        assert_eq!(backup_branch("HEAD", false, true, true, "t"), Some(("lens-backup/detached-t".into(), "HEAD".into())));
        assert_eq!(backup_branch("feature/x", true, false, false, "t"), None, "no local main to keep");
    }

    #[test]
    fn git_errors_read_as_one_line() {
        let raw = "error: Your local changes to the following files would be overwritten by merge:\n\ttools/build/build-lens.ps1\nPlease commit your changes or stash them before you merge.\nAborting\nhint: x";
        let s = git_error_summary(raw);
        assert!(s.starts_with("Your local changes"));
        assert!(s.contains("tools/build/build-lens.ps1") && !s.contains("Aborting") && !s.contains("hint"));
        assert_eq!(git_error_summary(""), "it failed without saying why");
    }

    #[test]
    fn build_failures_read_in_plain_words() {
        let lines: Vec<String> = [
            "[Lens] The build stopped. What went wrong:",
            "  The compiler ran out of memory during the final compile or link.",
            "  Fix: Close other apps and run: Build-Lens-UI.bat -LowMemory",
            "",
            "  error: could not compile",
            "  Full log: C:\\LensUI\\build-logs\\build-1.log",
        ]
        .iter()
        .map(|s| s.to_string())
        .collect();
        let (why, log) = build_failure(&lines);
        assert!(why.starts_with("The compiler ran out of memory") && why.contains("Fix:"));
        assert!(!why.contains("could not compile"));
        assert_eq!(log.as_deref(), Some("C:\\LensUI\\build-logs\\build-1.log"));
    }

    #[test]
    fn the_build_log_drives_a_ring_that_keeps_moving_and_never_lies() {
        assert_eq!(build_phase(""), BuildPhase::Starting);
        assert_eq!(build_phase("===== Installing JavaScript dependencies"), BuildPhase::Dependencies);
        assert_eq!(build_phase("x\n===== Compiling Lens (no installer): bun run tauri build"), BuildPhase::Interface);
        assert_eq!(build_phase("✓ built in 10.05s\n   Compiling lens-ui v0.5.0"), BuildPhase::Compiling);
        assert_eq!(build_phase("    Finished `release` profile [optimized] target(s) in 4m 41s"), BuildPhase::Finished);
        let p = |secs: f64| build_percent(BuildPhase::Compiling, secs, 280.0);
        assert_eq!(p(0.0), 20);
        assert!(p(60.0) < p(140.0) && p(140.0) < p(280.0) && p(280.0) < p(600.0), "always moving");
        assert!((70..=85).contains(&p(280.0)), "about 80% when the usual time is up: {}", p(280.0));
        assert!(p(5000.0) <= 97, "never 100% before it's built");
        assert!(build_percent(BuildPhase::Starting, 0.0, 1.0) < build_percent(BuildPhase::Dependencies, 0.0, 1.0));
        assert!(build_percent(BuildPhase::Starting, 30.0, 1.0) > build_percent(BuildPhase::Starting, 0.0, 1.0), "the checks creep too");
        assert!(build_percent(BuildPhase::Starting, 9999.0, 1.0) < build_percent(BuildPhase::Dependencies, 0.0, 1.0), "never past the next phase");
        assert!(build_percent(BuildPhase::Interface, 9999.0, 1.0) <= build_percent(BuildPhase::Compiling, 0.0, 280.0));
        assert_eq!(build_percent(BuildPhase::Finished, 0.0, 1.0), 98);
        assert!(build_message(BuildPhase::Compiling).contains("keep working"));
    }

    #[test]
    fn the_swap_starts_the_new_exe_even_from_the_renamed_one() {
        let p = PathBuf::from(r"C:\LensUI\src-tauri\target\release\lens-ui.exe");
        assert_eq!(new_exe_path(&p), p);
        assert_eq!(new_exe_path(&PathBuf::from(r"C:\LensUI\src-tauri\target\release\lens-ui.exe.old")), p);
    }

    /// The PC signing out mid-build used to leave the stable copy with no lens-ui.exe at all.
    #[test]
    fn moving_the_exe_aside_always_leaves_one_that_starts() {
        let dir = std::env::temp_dir().join(format!("lens-aside-{}-{}", std::process::id(), stamp()));
        std::fs::create_dir_all(dir.join("deps")).unwrap();
        let exe = dir.join("lens-ui.exe");
        std::fs::write(&exe, b"old build").unwrap();
        std::fs::write(dir.join("deps").join("lens_ui-abc.exe"), b"old build").unwrap();
        let moved = move_running_exe_aside(&exe).unwrap();
        assert_eq!(moved.len(), 2);
        assert_eq!(std::fs::read(&exe).unwrap(), b"old build", "a copy stays where the shortcut points");
        assert!(dir.join("lens-ui.exe.old").exists());
        assert!(!dir.join("deps").join("lens_ui-abc.exe").exists(), "cargo's own link is free to be rewritten");
        // A missing exe (a dev build's first side build) is not an error.
        let none = move_running_exe_aside(&dir.join("missing").join("lens-ui.exe")).unwrap();
        assert!(none.is_empty());
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// A dev build's update never touches the running dev folder: main is checked out beside it,
    /// and the next update reuses that folder.
    #[test]
    fn a_dev_build_gets_main_beside_it_and_leaves_its_own_folder_alone() {
        if Command::new("git").arg("--version").output().is_err() {
            return;
        }
        let root = std::env::temp_dir().join(format!("lens-side-{}-{}", std::process::id(), stamp()));
        let (origin, dev, side) = (root.join("origin"), root.join("dev"), root.join("side"));
        std::fs::create_dir_all(&origin).unwrap();
        sh(&origin, &["init", "-q", "-b", "main"]);
        std::fs::write(origin.join("dock.ts"), "one\n").unwrap();
        sh(&origin, &["add", "."]);
        sh(&origin, &["commit", "-q", "-m", "one"]);
        sh(&root, &["clone", "-q", origin.to_str().unwrap(), dev.to_str().unwrap()]);
        sh(&dev, &["checkout", "-q", "-b", "my-work"]);
        std::fs::write(dev.join("dock.ts"), "my edit\n").unwrap();
        std::fs::write(origin.join("dock.ts"), "two\n").unwrap();
        sh(&origin, &["commit", "-qam", "two"]);

        let got = prepare_side_tree_at(&dev, &side, &|_, _| {}).unwrap();
        assert_eq!(std::fs::read_to_string(got.join("dock.ts")).unwrap().trim_end(), "two");
        assert_eq!(std::fs::read_to_string(dev.join("dock.ts")).unwrap().trim_end(), "my edit", "the dev folder is untouched");
        assert_eq!(sh(&dev, &["rev-parse", "--abbrev-ref", "HEAD"]), "my-work");

        // Main moves again; leftovers from the last build go, ignored files would stay.
        std::fs::write(side.join("stray.txt"), "x").unwrap();
        std::fs::write(origin.join("dock.ts"), "three\n").unwrap();
        sh(&origin, &["commit", "-qam", "three"]);
        prepare_side_tree_at(&dev, &side, &|_, _| {}).unwrap();
        assert_eq!(std::fs::read_to_string(side.join("dock.ts")).unwrap().trim_end(), "three");
        assert!(!side.join("stray.txt").exists());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn backup_names_carry_the_time() {
        assert_eq!(stamp_for(0), "19700101-000000");
        assert_eq!(stamp_for(1_795_833_184), "20261128-023304");
    }

    fn sh(dir: &Path, args: &[&str]) -> String {
        let out = Command::new("git").arg("-C").arg(dir).args(["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "-c", "init.defaultBranch=main"]).args(args).output().expect("git");
        assert!(out.status.success(), "git {:?}: {}", args, String::from_utf8_lossy(&out.stderr));
        String::from_utf8_lossy(&out.stdout).trim().to_string()
    }

    /// The folder Campton had: a build-dirtied generated file, a hand-copied fix that main now has,
    /// a real edit, an untracked file main adds, and an old branch. The update gets to main with
    /// nothing lost.
    #[test]
    fn a_messy_folder_reaches_main_without_losing_anything() {
        if Command::new("git").arg("--version").output().is_err() {
            return;
        }
        let root = std::env::temp_dir().join(format!("lens-upd-{}-{}", std::process::id(), stamp()));
        let origin = root.join("origin");
        let clone = root.join("clone");
        std::fs::create_dir_all(&origin).unwrap();
        sh(&origin, &["init", "-q", "-b", "main"]);
        std::fs::create_dir_all(origin.join("src/tester")).unwrap();
        std::fs::write(origin.join("src/tester/buildInfo.ts"), "placeholder\n").unwrap();
        std::fs::write(origin.join("build.ps1"), "old\n").unwrap();
        std::fs::write(origin.join("dock.ts"), "dock\n").unwrap();
        sh(&origin, &["add", "."]);
        sh(&origin, &["commit", "-q", "-m", "one"]);
        sh(&root, &["clone", "-q", origin.to_str().unwrap(), clone.to_str().unwrap()]);
        sh(&clone, &["checkout", "-q", "-b", "old-branch"]);
        // main moves on
        std::fs::write(origin.join("build.ps1"), "fixed\n").unwrap();
        std::fs::write(origin.join("added.js"), "from main\n").unwrap();
        std::fs::write(origin.join("added2.js"), "same\n").unwrap();
        sh(&origin, &["add", "."]);
        sh(&origin, &["commit", "-q", "-m", "two"]);
        // the local mess
        std::fs::write(clone.join("src/tester/buildInfo.ts"), "generated by a build\n").unwrap();
        std::fs::write(clone.join("build.ps1"), "fixed\n").unwrap();
        std::fs::write(clone.join("dock.ts"), "my edit\n").unwrap();
        std::fs::write(clone.join("added.js"), "mine\n").unwrap();
        std::fs::write(clone.join("added2.js"), "same\n").unwrap();

        let moved = get_code(&clone, &|_, _| {}).expect("update");
        assert_eq!(sh(&clone, &["rev-parse", "--abbrev-ref", "HEAD"]), "main");
        assert_eq!(sh(&clone, &["rev-parse", "HEAD"]), sh(&origin, &["rev-parse", "HEAD"]));
        assert_eq!(moved.stashed, 1, "only the real edit is stashed");
        assert!(sh(&clone, &["stash", "show", "--name-only", "stash@{0}"]).contains("dock.ts"));
        assert_eq!(moved.set_aside, vec!["added.js".to_string()]);
        let backup = std::fs::read_dir(clone.join(".dev/update-backup")).unwrap().next().unwrap().unwrap().path();
        assert_eq!(std::fs::read_to_string(backup.join("added.js")).unwrap().trim_end(), "mine");
        assert_eq!(moved.switched_from.as_deref(), Some("old-branch"));
        assert!(sh(&clone, &["branch", "--list", "old-branch"]).contains("old-branch"), "the old branch stays");
        sh(&clone, &["stash", "pop", "-q"]);
        // Git for Windows (core.autocrlf) may hand it back with CRLF; the content is what matters.
        assert_eq!(std::fs::read_to_string(clone.join("dock.ts")).unwrap().trim_end(), "my edit");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn source_builds_are_found_by_their_path() {
        let dir = std::env::temp_dir().join(format!("lens-src-{}", std::process::id()));
        let exe = dir.join("src-tauri").join("target").join("debug").join("lens-ui.exe");
        std::fs::create_dir_all(exe.parent().unwrap()).unwrap();
        assert_eq!(repo_root_for(&exe), None, "no .git, not a clone");
        std::fs::create_dir_all(dir.join(".git")).unwrap();
        std::fs::write(dir.join("src-tauri").join("tauri.conf.json"), "{}").unwrap();
        assert_eq!(repo_root_for(&exe), Some(dir.clone()));
        assert_eq!(build_kind(&exe), "dev");
        assert_eq!(build_kind(&dir.join("src-tauri/target/release/lens-ui.exe")), "release");
        let installed = PathBuf::from(r"C:\Users\x\AppData\Local\Lens UI\lens-ui.exe");
        assert_eq!(repo_root_for(&installed), None, "an installed copy updates from Releases");
        let _ = std::fs::remove_dir_all(&dir);
    }
}
