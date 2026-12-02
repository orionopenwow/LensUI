# Desktop helper for the auto-hide E2E (tests/e2e/autohide.mjs). Reads one command per line on
# stdin and answers one JSON line per command, so the test can move the real cursor and read real
# window state without starting PowerShell for every step.
#
#   screen                      -> {"x":..,"y":..,"w":..,"h":..} (primary monitor)
#   work                        -> {"x":..,"y":..,"w":..,"h":..} (primary monitor's work area)
#   explorer restart|count      -> restarts explorer.exe (waits for its taskbar), or counts it
#   move X Y                    -> {"ok":true}
#   pos                         -> {"x":..,"y":..} (where the cursor is now)
#   click X Y                   -> left click at X,Y
#   win TITLE                   -> {"found":true,"visible":..,"transparent":..,"x":..,"y":..,"w":..,"h":..}
#   watch TITLE MS              -> samples the window every 16 ms for MS and returns
#                                  {"samples":n,"transitions":k,"states":"..."} where the state is
#                                  "T" (click-through, i.e. hidden by Lens) or "S" (shown)
#   slide X Y1 Y2 STEP DELAYMS  -> moves the cursor from (X,Y1) to (X,Y2) in STEP px steps
#   notepad max|normal|close    -> opens Notepad (maximised or normal) and focuses it, or closes it
#   (Lens Snip, tests/e2e/snip.mjs)
#   virtual                     -> the whole virtual desktop rect
#   fg                          -> the foreground window's visible frame {"x","y","w","h","title"}
#   drag X1 Y1 X2 Y2 STEPS MS   -> left-button drag with the real cursor
#   lasso CX CY R               -> left-button drag around a circle (freeform)
#   rclick X Y                  -> right click at X,Y
#   key VK                      -> taps a virtual key (27 Esc, 13 Enter)
#   hotkey                      -> Ctrl+Alt+X (Lens Snip's default shortcut)
#   overlays                    -> {"count":n} visible Lens Snip overlay windows (one per display)
#   game | game close           -> a borderless window over the primary display (a full-screen game)
#   overlayinfo                 -> {"windows":[{hwnd,tid,pid,x,y,w,h}]} the visible overlay windows, for failure reports
#   clip                        -> {"image":bool,"w":..,"h":..} image on the clipboard
#   clipclear                   -> empties the clipboard
#   shot PATH                   -> PNG of the whole virtual desktop
#   freeze MS                   -> the freeze detector: every 100 ms for MS, asks Lens's Dock and
#                                  Top Bar (Lens's main thread) and each snip overlay window to
#                                  answer WM_NULL, and times the sampler's own gaps (a starved
#                                  desktop). {"samples","mainMaxMs","overlayMaxMs","overlaySeen",
#                                  "maxGapMs","hung","slowMain"}
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -TypeDefinition @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class Desk {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT p);
  public static string Pos() { POINT p; if (!GetCursorPos(out p)) return "{\"ok\":false}"; return "{\"x\":" + p.X + ",\"y\":" + p.Y + "}"; }
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, uint d, IntPtr e);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindowW(string c, string t);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern int GetWindowLongW(IntPtr h, int i);
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int i);
  [DllImport("user32.dll")] public static extern bool SystemParametersInfoW(uint a, uint b, out RECT r, uint c);
  public static string Work() { RECT r; SystemParametersInfoW(0x30, 0, out r, 0); return "{\"x\":" + r.L + ",\"y\":" + r.T + ",\"w\":" + (r.R - r.L) + ",\"h\":" + (r.B - r.T) + "}"; }
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  public static void Click(int x, int y) { SetCursorPos(x, y); mouse_event(2, 0, 0, 0, IntPtr.Zero); mouse_event(4, 0, 0, 0, IntPtr.Zero); }
  public static string Info(string title) {
    IntPtr h = FindWindowW(null, title);
    if (h == IntPtr.Zero) return "{\"found\":false}";
    RECT r; GetWindowRect(h, out r);
    int ex = GetWindowLongW(h, -20);
    bool t = (ex & 0x20) != 0;
    return "{\"found\":true,\"visible\":" + (IsWindowVisible(h) ? "true" : "false") + ",\"transparent\":" + (t ? "true" : "false")
      + ",\"x\":" + r.L + ",\"y\":" + r.T + ",\"w\":" + (r.R - r.L) + ",\"h\":" + (r.B - r.T) + "}";
  }
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint f, IntPtr e);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindowExW(IntPtr p, IntPtr after, string c, string t);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowTextW(IntPtr h, StringBuilder s, int n);
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int a, out RECT r, int n);
  [DllImport("user32.dll")] public static extern IntPtr SendMessageTimeoutW(IntPtr h, uint m, IntPtr w, IntPtr l, uint f, uint t, out IntPtr r);
  public static void Tap(byte vk) { keybd_event(vk, 0, 0, IntPtr.Zero); keybd_event(vk, 0, 2, IntPtr.Zero); }
  public static void Hotkey() {
    keybd_event(0x11, 0, 0, IntPtr.Zero); keybd_event(0x12, 0, 0, IntPtr.Zero);
    keybd_event(0x58, 0, 0, IntPtr.Zero); keybd_event(0x58, 0, 2, IntPtr.Zero);
    keybd_event(0x12, 0, 2, IntPtr.Zero); keybd_event(0x11, 0, 2, IntPtr.Zero);
  }
  public static void Drag(int x1, int y1, int x2, int y2, int steps, int ms) {
    SetCursorPos(x1, y1); System.Threading.Thread.Sleep(ms);
    mouse_event(2, 0, 0, 0, IntPtr.Zero);
    for (int i = 1; i <= steps; i++) { SetCursorPos(x1 + (x2 - x1) * i / steps, y1 + (y2 - y1) * i / steps); System.Threading.Thread.Sleep(ms); }
    mouse_event(4, 0, 0, 0, IntPtr.Zero);
  }
  public static void Lasso(int cx, int cy, int r) {
    SetCursorPos(cx + r, cy); System.Threading.Thread.Sleep(30);
    mouse_event(2, 0, 0, 0, IntPtr.Zero);
    for (int i = 1; i <= 72; i++) { double a = i * Math.PI * 2 / 72; SetCursorPos(cx + (int)Math.Round(r * Math.Cos(a)), cy + (int)Math.Round(r * Math.Sin(a))); System.Threading.Thread.Sleep(8); }
    mouse_event(4, 0, 0, 0, IntPtr.Zero);
  }
  public static void RClick(int x, int y) { SetCursorPos(x, y); mouse_event(8, 0, 0, 0, IntPtr.Zero); mouse_event(16, 0, 0, 0, IntPtr.Zero); }
  [DllImport("user32.dll")] public static extern bool OpenClipboard(IntPtr h);
  [DllImport("user32.dll")] public static extern bool EmptyClipboard();
  [DllImport("user32.dll")] public static extern bool CloseClipboard();
  /// Empties the clipboard with no owner window. (WinForms' Clipboard.Clear makes this helper's
  /// OLE window the owner, and this thread doesn't pump messages while it waits on stdin, so the
  /// next app to empty the clipboard waits seconds for it: that measured the helper, not Lens.)
  public static bool ClipClear() {
    for (int i = 0; i < 20; i++) { if (OpenClipboard(IntPtr.Zero)) { bool ok = EmptyClipboard(); CloseClipboard(); return ok; } System.Threading.Thread.Sleep(25); }
    return false;
  }
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  public static string OverlayInfo() {
    var sb = new StringBuilder("["); bool first = true;
    foreach (IntPtr h in Overlays()) { uint pid; uint tid = GetWindowThreadProcessId(h, out pid); RECT r; GetWindowRect(h, out r);
      if (!first) sb.Append(","); first = false;
      sb.Append("{\"hwnd\":" + h.ToInt64() + ",\"tid\":" + tid + ",\"pid\":" + pid + ",\"x\":" + r.L + ",\"y\":" + r.T + ",\"w\":" + (r.R - r.L) + ",\"h\":" + (r.B - r.T) + "}"); }
    return sb.Append("]").ToString();
  }
  public static System.Collections.Generic.List<IntPtr> Overlays() {
    var l = new System.Collections.Generic.List<IntPtr>(); IntPtr h = IntPtr.Zero;
    while ((h = FindWindowExW(IntPtr.Zero, h, "LensSnipOverlay", null)) != IntPtr.Zero) { if (IsWindowVisible(h)) l.Add(h); }
    return l;
  }
  public static string Fg() {
    IntPtr h = GetForegroundWindow(); RECT r;
    if (DwmGetWindowAttribute(h, 9, out r, 16) != 0) GetWindowRect(h, out r);
    var sb = new StringBuilder(256); GetWindowTextW(h, sb, 256);
    return "{\"x\":" + r.L + ",\"y\":" + r.T + ",\"w\":" + (r.R - r.L) + ",\"h\":" + (r.B - r.T) + ",\"title\":\"" + sb.ToString().Replace("\\", "/").Replace("\"", "'") + "\"}";
  }
  /// Milliseconds the window takes to answer WM_NULL, or -1 when it doesn't within 2 s.
  public static long Ask(IntPtr h) {
    var sw = System.Diagnostics.Stopwatch.StartNew(); IntPtr res;
    IntPtr ok = SendMessageTimeoutW(h, 0, IntPtr.Zero, IntPtr.Zero, 2, 2000, out res);
    return ok == IntPtr.Zero ? -1 : sw.ElapsedMilliseconds;
  }
  public static string Freeze(int ms) {
    var sw = System.Diagnostics.Stopwatch.StartNew();
    long mainMax = 0, ovMax = 0, gapMax = 0, last = 0; int n = 0, hung = 0, slow = 0; bool ovSeen = false;
    IntPtr dock = FindWindowW(null, "Lens Dock"), bar = FindWindowW(null, "Lens Top Bar");
    while (sw.ElapsedMilliseconds < ms) {
      long t0 = sw.ElapsedMilliseconds;
      if (n > 0) gapMax = Math.Max(gapMax, t0 - last);
      last = t0; n++;
      foreach (IntPtr h in new IntPtr[] { dock, bar }) {
        if (h == IntPtr.Zero) continue;
        long a = Ask(h); if (a < 0) { hung++; a = 2000; }
        if (a > 250) slow++;
        mainMax = Math.Max(mainMax, a);
      }
      foreach (IntPtr h in Overlays()) {
        ovSeen = true; long a = Ask(h); if (a < 0) { hung++; a = 2000; }
        ovMax = Math.Max(ovMax, a);
      }
      long spent = sw.ElapsedMilliseconds - t0;
      if (spent < 100) System.Threading.Thread.Sleep((int)(100 - spent));
    }
    return "{\"samples\":" + n + ",\"mainMaxMs\":" + mainMax + ",\"overlayMaxMs\":" + ovMax + ",\"overlaySeen\":" + (ovSeen ? "true" : "false")
      + ",\"maxGapMs\":" + gapMax + ",\"hung\":" + hung + ",\"slowMain\":" + slow + ",\"dock\":" + (dock != IntPtr.Zero ? "true" : "false") + "}";
  }
  public static string Watch(string title, int ms) {
    IntPtr h = FindWindowW(null, title);
    if (h == IntPtr.Zero) return "{\"found\":false}";
    var sw = System.Diagnostics.Stopwatch.StartNew();
    var sb = new StringBuilder(); int n = 0, k = 0; char last = ' ';
    while (sw.ElapsedMilliseconds < ms) {
      char c = (!IsWindowVisible(h) || (GetWindowLongW(h, -20) & 0x20) != 0) ? 'T' : 'S';
      if (last != ' ' && c != last) k++;
      last = c; sb.Append(c); n++;
      System.Threading.Thread.Sleep(16);
    }
    return "{\"found\":true,\"samples\":" + n + ",\"transitions\":" + k + ",\"states\":\"" + sb.ToString() + "\"}";
  }
}
"@
# The stand-in full-screen game: a borderless form over the primary display, on a thread of its own
# in this helper (no second PowerShell to start: that took longer than a CI runner allows).
Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing -TypeDefinition @"
using System;
using System.Threading;
using System.Windows.Forms;
public static class GameWin {
  static Form form;
  static Thread thread;
  public static void Open() {
    var ready = new ManualResetEvent(false);
    thread = new Thread(() => {
      form = new Form();
      form.Text = "Lens Test Game";
      form.FormBorderStyle = FormBorderStyle.None;
      form.StartPosition = FormStartPosition.Manual;
      form.Bounds = Screen.PrimaryScreen.Bounds;
      form.BackColor = System.Drawing.Color.FromArgb(30, 120, 60);
      form.Shown += (s, e) => { form.Activate(); ready.Set(); };
      Application.Run(form);
    });
    thread.SetApartmentState(ApartmentState.STA);
    thread.IsBackground = true;
    thread.Start();
    ready.WaitOne(10000);
  }
  public static void Close() {
    var f = form;
    if (f != null) { try { f.Invoke((MethodInvoker)(() => f.Close())); } catch { } }
    if (thread != null) thread.Join(3000);
    form = null; thread = null;
  }
}
"@
$notepad = $null
while ($null -ne ($line = [Console]::In.ReadLine())) {
  $a = $line.Trim().Split(" ", 3)
  try {
    switch ($a[0]) {
      "screen" { $out = "{`"x`":0,`"y`":0,`"w`":$([Desk]::GetSystemMetrics(0)),`"h`":$([Desk]::GetSystemMetrics(1))}" }
      "work" { $out = [Desk]::Work() }
      "explorer" {
        $before = @(Get-Process explorer -ErrorAction SilentlyContinue).Count
        if ($a[1] -eq "restart" -and $before -gt 0) {
          Get-Process explorer -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
          Start-Sleep -Milliseconds 800
          # Windows usually restarts the shell itself; start it when it didn't.
          if (@(Get-Process explorer -ErrorAction SilentlyContinue).Count -eq 0) { Start-Process explorer.exe }
          $tray = [IntPtr]::Zero
          for ($i = 0; $i -lt 100 -and $tray -eq [IntPtr]::Zero; $i++) { Start-Sleep -Milliseconds 150; $tray = [Desk]::FindWindowW("Shell_TrayWnd", $null) }
          $out = "{`"ok`":true,`"before`":$before,`"tray`":$(if ($tray -ne [IntPtr]::Zero) { 'true' } else { 'false' })}"
        } else { $out = "{`"ok`":true,`"before`":$before}" }
      }
      "move" { [void][Desk]::SetCursorPos([int]$a[1], [int]$a[2]); $out = '{"ok":true}' }
      "pos" { $out = [Desk]::Pos() }
      "click" { [Desk]::Click([int]$a[1], [int]$a[2]); $out = '{"ok":true}' }
      "win" { $out = [Desk]::Info($line.Substring(4)) }
      "watch" {
        $i = $line.LastIndexOf(" ")
        $out = [Desk]::Watch($line.Substring(6, $i - 6), [int]$line.Substring($i + 1))
      }
      "slide" {
        $p = $line.Split(" ")
        $x = [int]$p[1]; $y1 = [int]$p[2]; $y2 = [int]$p[3]; $step = [int]$p[4]; $d = [int]$p[5]
        $dir = if ($y2 -ge $y1) { 1 } else { -1 }
        for ($y = $y1; ($dir -gt 0 -and $y -le $y2) -or ($dir -lt 0 -and $y -ge $y2); $y += $dir * $step) {
          [void][Desk]::SetCursorPos($x, $y); Start-Sleep -Milliseconds $d
        }
        $out = '{"ok":true}'
      }
      "notepad" {
        if ($a[1] -eq "close") {
          if ($notepad) { Stop-Process -Id $notepad.Id -Force -ErrorAction SilentlyContinue; $notepad = $null }
          Get-Process notepad -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
          $out = '{"ok":true}'
        } else {
          $notepad = Start-Process notepad -PassThru
          $h = [IntPtr]::Zero
          for ($i = 0; $i -lt 50 -and $h -eq [IntPtr]::Zero; $i++) { Start-Sleep -Milliseconds 100; $notepad.Refresh(); $h = $notepad.MainWindowHandle }
          if ($h -eq [IntPtr]::Zero) {
            # Windows 11 Notepad hands its window to another process: find any Notepad window.
            $g = Get-Process notepad -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
            if ($g) { $h = $g.MainWindowHandle }
          }
          if ($h -ne [IntPtr]::Zero) {
            [void][Desk]::ShowWindow($h, $(if ($a[1] -eq "max") { 3 } else { 1 }))
            [void][Desk]::SetForegroundWindow($h)
            $out = '{"ok":true}'
          } else { $out = '{"ok":false,"error":"no notepad window"}' }
        }
      }
      "game" {
        # A stand-in for a full-screen game: a borderless window covering the primary display.
        if ($a[1] -eq "close") { [GameWin]::Close(); $out = '{"ok":true}' }
        else {
          [GameWin]::Open()
          $h = [Desk]::FindWindowW($null, "Lens Test Game")
          if ($h -ne [IntPtr]::Zero) { [void][Desk]::SetForegroundWindow($h); Start-Sleep -Milliseconds 300; $out = '{"ok":true}' } else { $out = '{"ok":false,"error":"no game window"}' }
        }
      }
      "virtual" { $v = [System.Windows.Forms.SystemInformation]::VirtualScreen; $out = "{`"x`":$($v.X),`"y`":$($v.Y),`"w`":$($v.Width),`"h`":$($v.Height)}" }
      "fg" { $out = [Desk]::Fg() }
      "drag" { $p = $line.Split(" "); [Desk]::Drag([int]$p[1], [int]$p[2], [int]$p[3], [int]$p[4], [int]$p[5], [int]$p[6]); $out = '{"ok":true}' }
      "lasso" { $p = $line.Split(" "); [Desk]::Lasso([int]$p[1], [int]$p[2], [int]$p[3]); $out = '{"ok":true}' }
      "rclick" { [Desk]::RClick([int]$a[1], [int]$a[2]); $out = '{"ok":true}' }
      "key" { [Desk]::Tap([byte][int]$a[1]); $out = '{"ok":true}' }
      "hotkey" { [Desk]::Hotkey(); $out = '{"ok":true}' }
      "overlays" { $out = "{`"count`":$([Desk]::Overlays().Count)}" }
      "overlayinfo" { $out = "{`"windows`":$([Desk]::OverlayInfo())}" }
      "clip" {
        if ([System.Windows.Forms.Clipboard]::ContainsImage()) {
          $img = [System.Windows.Forms.Clipboard]::GetImage()
          $out = "{`"image`":true,`"w`":$($img.Width),`"h`":$($img.Height)}"; $img.Dispose()
        } else { $out = '{"image":false}' }
      }
      "clipclear" { $out = "{`"ok`":$(if ([Desk]::ClipClear()) { 'true' } else { 'false' })}" }
      "shot" {
        $v = [System.Windows.Forms.SystemInformation]::VirtualScreen
        $bmp = New-Object System.Drawing.Bitmap $v.Width, $v.Height
        $g = [System.Drawing.Graphics]::FromImage($bmp)
        $g.CopyFromScreen($v.X, $v.Y, 0, 0, $bmp.Size)
        $bmp.Save($line.Substring(5), [System.Drawing.Imaging.ImageFormat]::Png)
        $g.Dispose(); $bmp.Dispose(); $out = '{"ok":true}'
      }
      "freeze" { $out = [Desk]::Freeze([int]$a[1]) }
      default { $out = "{`"ok`":false,`"error`":`"unknown command`"}" }
    }
  } catch { $out = "{`"ok`":false,`"error`":`"$($_.Exception.Message -replace '"', "'")`"}" }
  [Console]::Out.WriteLine($out)
  [Console]::Out.Flush()
}
