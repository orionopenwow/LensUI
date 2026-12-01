# Live visual parity for Lens's window dots, on a real Windows desktop with the real Lens running.
#   pwsh tools/e2e/caption-pixels.ps1 <pid> <scenario,scenario,...> <outDir> [-Lab]
# For each scenario in turn: does it to the window, lets the overlay settle, then reads the screen
# and checks every overlay pixel that is not a dot against the title bar right beside the overlay,
# row by row. The window is the process's main window (Notepad), or with -Lab a window this script
# opens itself: a dark title bar (Windows' own dark caption) over dark teal content, like the
# title bars in the reports. Prints one JSON array, an entry per scenario:
#   { scenario, overlay: {l,t,r,b} | null, rows, badRows: [[row, overlayRGB, barRGB, share]...],
#     badCount, worst, shot }
# A row is bad when more than 4 % of its non-dot pixels differ from the title bar beside it by more
# than 6 per channel. `shot` is a PNG of the title bar end (8x) written for every run, so a failure
# can be looked at. Used by the caption-pixels scenario in tests/e2e/run.mjs (DESIGN.md: visual
# parity rule).
#
# Scenarios
#   none        settle and check
#   deactivate  another window takes the focus
#   activate    the window takes the focus back
#   maximize / restore / snap
#   sweep       light bands sweep over the title bar beside the buttons for 1.5 s while the
#               window is activated, maximised and restored: a layered, click-through window that
#               WindowFromPoint cannot see, like an animation or another app's overlay. Nothing
#               it shows may be left behind once it is gone.
#   hover       the real pointer crosses the title bar, rests on each dot, then leaves
#   rest        the pointer rests 2.5 s on the minimise dot, then the close dot; reports z-order
#               changes, events on Lens's overlays, pointer changes and frames that flash
#   fullscreen  maximised with the caption and frame dropped over the whole monitor, the way a
#               browser shows a video or F11 (expects no dots); unfullscreen puts it back
#   minimize    minimised (expects no dots left where it was), then restored
param([int]$ProcId, [string]$Scenarios = "none", [string]$OutDir = ".", [switch]$Lab)
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing -TypeDefinition @'
using System;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Windows.Forms;
namespace LensCap {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int l, t, r, b; }
  public static class U {
    [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hgt, uint f);
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
    [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string cls, string title);
    [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int attr, out RECT r, int size);
    [DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr h, int attr, ref int v, int size);
    [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int i);
    [DllImport("user32.dll")] public static extern int SetWindowLong(IntPtr h, int i, int v);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindowExW(IntPtr parent, IntPtr after, string cls, IntPtr title);
    [DllImport("user32.dll")] static extern IntPtr GetTopWindow(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint cmd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, System.Text.StringBuilder sb, int n);
    // Visible Lens overlays stacked above `target` (top of the z-order down to it): the ones that
    // can actually show over it. Overlays of windows behind it are covered, so they don't count.
    public static System.Collections.Generic.List<RECT> OverlaysAbove(IntPtr target) {
      var list = new System.Collections.Generic.List<RECT>();
      var w = GetTopWindow(IntPtr.Zero);
      for (int i = 0; w != IntPtr.Zero && w != target && i < 4000; i++) {
        var sb = new System.Text.StringBuilder(64);
        GetClassName(w, sb, 64);
        if (sb.ToString() == "LensNativeCaptionOverlay" && IsWindowVisible(w)) { RECT r; GetWindowRect(w, out r); list.Add(r); }
        w = GetWindow(w, 2);
      }
      return list;
    }
  }
  // Counts what happens while the pointer rests on a dot: z-order changes anywhere, events on
  // Lens's overlay windows, and pointer changes. At rest all three should be (almost) zero; a
  // feedback loop between the overlay and Windows shows up as hundreds (the "pointer stutters
  // and the dots flash on hover" report).
  public static class Churn {
    public delegate void WinEventProc(IntPtr hook, uint ev, IntPtr hwnd, int idObj, int idChild, uint thread, uint time);
    [DllImport("user32.dll")] static extern IntPtr SetWinEventHook(uint min, uint max, IntPtr mod, WinEventProc proc, uint pid, uint tid, uint flags);
    [DllImport("user32.dll")] static extern bool UnhookWinEvent(IntPtr h);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, System.Text.StringBuilder sb, int n);
    [StructLayout(LayoutKind.Sequential)] struct CURSORINFO { public int cbSize; public int flags; public IntPtr hCursor; public int x; public int y; }
    [DllImport("user32.dll")] static extern bool GetCursorInfo(ref CURSORINFO ci);
    static WinEventProc keep;
    static IntPtr hook;
    public static int OverlayEvents, Reorders;
    public static void Start() {
      OverlayEvents = 0; Reorders = 0;
      keep = (h, e, w, o, c, t, ti) => {
        if (e == 0x8004) { Reorders++; return; }
        if (w == IntPtr.Zero || o != 0) return;
        var sb = new System.Text.StringBuilder(64);
        GetClassName(w, sb, 64);
        if (sb.ToString() == "LensNativeCaptionOverlay") OverlayEvents++;
      };
      hook = SetWinEventHook(0x8000, 0x800B, IntPtr.Zero, keep, 0, 0, 0);
    }
    public static void Stop() { if (hook != IntPtr.Zero) UnhookWinEvent(hook); hook = IntPtr.Zero; }
    public static string Cursor() {
      var ci = new CURSORINFO(); ci.cbSize = Marshal.SizeOf(ci);
      GetCursorInfo(ref ci);
      return ci.hCursor.ToString() + ":" + ci.flags;
    }
  }
  // A click-through, never-activated, topmost layered window: WindowFromPoint looks through it,
  // the screen shows it. Stands in for animations and other apps' overlays over a title bar.
  public class Ghost : Form {
    public Ghost() {
      FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; TopMost = true;
      StartPosition = FormStartPosition.Manual; BackColor = Color.FromArgb(179, 183, 187); Opacity = 0.9;
    }
    protected override bool ShowWithoutActivation { get { return true; } }
    protected override CreateParams CreateParams {
      get { var cp = base.CreateParams; cp.ExStyle |= 0x80000 | 0x20 | 0x80 | 0x8 | 0x08000000; return cp; }
    }
    protected override void OnPaint(PaintEventArgs e) {
      using (var b = new SolidBrush(Color.FromArgb(55, 60, 63))) {
        for (int y = 0; y < Height; y += 6) e.Graphics.FillRectangle(b, 0, y, Width, 3);
      }
    }
  }
}
'@

$h = [IntPtr]::Zero
if ($Lab) {
  $labForm = New-Object System.Windows.Forms.Form
  $labForm.Text = "Lens caption lab"
  $labForm.StartPosition = "Manual"
  $labForm.SetBounds(260, 140, 1000, 640)
  $labForm.BackColor = [System.Drawing.Color]::FromArgb(44, 62, 72)
  $band = New-Object System.Windows.Forms.Panel
  $band.Dock = "Top"; $band.Height = 40; $band.BackColor = [System.Drawing.Color]::FromArgb(18, 76, 99)
  $labForm.Controls.Add($band)
  $null = $labForm.Handle
  $on = 1
  [LensCap.U]::DwmSetWindowAttribute($labForm.Handle, 20, [ref]$on, 4) | Out-Null
  [LensCap.U]::DwmSetWindowAttribute($labForm.Handle, 19, [ref]$on, 4) | Out-Null
  $labForm.Show()
  $h = $labForm.Handle
  $end = [DateTime]::Now.AddSeconds(3)
  while ([DateTime]::Now -lt $end) { [System.Windows.Forms.Application]::DoEvents(); Start-Sleep -Milliseconds 15 }
} else {
  # The process's main window, else any Notepad window (newer Windows starts Notepad through a
  # stub that exits). Waits up to 15 s.
  $deadline = [DateTime]::Now.AddSeconds(15)
  while ($h -eq [IntPtr]::Zero -and [DateTime]::Now -lt $deadline) {
    $p = Get-Process -Id $ProcId -ErrorAction SilentlyContinue
    if ($p -and $p.MainWindowHandle -ne [IntPtr]::Zero) { $h = $p.MainWindowHandle }
    else {
      $p = Get-Process notepad -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero } | Select-Object -First 1
      if ($p) { $h = $p.MainWindowHandle }
    }
    if ($h -eq [IntPtr]::Zero) { Start-Sleep -Milliseconds 300 }
  }
  if ($h -eq [IntPtr]::Zero) { throw "no Notepad window" }
}
function WinRect {
  $r = New-Object LensCap.RECT
  if ([LensCap.U]::DwmGetWindowAttribute($h, 9, [ref]$r, 16) -ne 0) { [LensCap.U]::GetWindowRect($h, [ref]$r) | Out-Null }
  $r
}
function Overlay {
  $win = WinRect
  $o = [IntPtr]::Zero
  while ($true) {
    $o = [LensCap.U]::FindWindowEx([IntPtr]::Zero, $o, "LensNativeCaptionOverlay", $null)
    if ($o -eq [IntPtr]::Zero) { return $null }
    if (-not [LensCap.U]::IsWindowVisible($o)) { continue }
    $r = New-Object LensCap.RECT
    [LensCap.U]::GetWindowRect($o, [ref]$r) | Out-Null
    if ([math]::Abs($r.r - $win.r) -le 2 -and [math]::Abs($r.t - $win.t) -le 2) { return $r }
  }
}
# Every visible overlay's rectangle (for "no dots left where the window was").
function VisibleOverlays {
  $all = @()
  $o = [IntPtr]::Zero
  while ($true) {
    $o = [LensCap.U]::FindWindowExW([IntPtr]::Zero, $o, "LensNativeCaptionOverlay", [IntPtr]::Zero)
    if ($o -eq [IntPtr]::Zero) { return ,$all }
    if (-not [LensCap.U]::IsWindowVisible($o)) { continue }
    $r = New-Object LensCap.RECT
    [LensCap.U]::GetWindowRect($o, [ref]$r) | Out-Null
    $all += ,$r
  }
}
function Pump([int]$ms) {
  $end = [DateTime]::Now.AddMilliseconds($ms)
  while ([DateTime]::Now -lt $end) { [System.Windows.Forms.Application]::DoEvents(); Start-Sleep -Milliseconds 15 }
}

function Run-Scenario([string]$Scenario) {
  $wa = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
  [LensCap.U]::SetForegroundWindow($h) | Out-Null
  switch ($Scenario) {
    "deactivate" {
      # The desktop's own window takes the focus: no new window to cover the title bar.
      $shell = [LensCap.U]::FindWindowEx([IntPtr]::Zero, [IntPtr]::Zero, "Shell_TrayWnd", $null)
      if ($shell -ne [IntPtr]::Zero) { [LensCap.U]::SetForegroundWindow($shell) | Out-Null }
    }
    "activate" { [LensCap.U]::SetForegroundWindow($h) | Out-Null }
    "maximize" { [LensCap.U]::ShowWindow($h, 3) | Out-Null }
    "restore"  { [LensCap.U]::ShowWindow($h, 9) | Out-Null }
    "snap"     {
      [LensCap.U]::ShowWindow($h, 9) | Out-Null
      [LensCap.U]::SetWindowPos($h, [IntPtr]::Zero, $wa.X, $wa.Y, [int]($wa.Width / 2), $wa.Height, 0x0014) | Out-Null
    }
    "sweep" {
      [LensCap.U]::ShowWindow($h, 9) | Out-Null
      Pump 1500
      $g = New-Object LensCap.Ghost
      $win = WinRect
      $g.Show()
      $t0 = [DateTime]::Now
      $step = 0
      while (([DateTime]::Now - $t0).TotalMilliseconds -lt 1500) {
        $win = WinRect
        # A band beside the overlay (and partly under it), moving and changing height.
        $bh = 8 + ($step % 5) * 6
        $g.SetBounds($win.r - 420, $win.t + ($step % 4) * 4, 400 + ($step % 3) * 60, $bh)
        $g.Refresh()
        switch ($step) {
          4  { [LensCap.U]::SetForegroundWindow($h) | Out-Null }
          9  { [LensCap.U]::ShowWindow($h, 3) | Out-Null }
          16 { [LensCap.U]::ShowWindow($h, 9) | Out-Null }
        }
        $step++
        Pump 70
      }
      $g.Close(); $g.Dispose()
    }
    # The pointer rests on the minimise dot, then the close dot: nothing may churn.
    "rest" {
      [LensCap.U]::ShowWindow($h, 9) | Out-Null
      Pump 1800
      $o = Overlay
      if (-not $o) { return @{ scenario = $Scenario; overlay = $null } }
      $ow = $o.r - $o.l
      $y = $o.t + [int](($o.b - $o.t) / 2)
      $stats = @()
      foreach ($frac in 0.80, 0.20) {
        $x = $o.l + [int]($ow * $frac)
        # Arrive the way a hand does, then rest.
        for ($k = 30; $k -ge 0; $k -= 3) { [LensCap.U]::SetCursorPos($x - $k, $y) | Out-Null; Pump 12 }
        Pump 400
        [LensCap.Churn]::Start()
        $cursors = New-Object System.Collections.Generic.HashSet[string]
        $flips = 0; $last = $null
        $frames = 0; $flashes = 0; $prev = $null
        $t0 = [DateTime]::Now
        while (([DateTime]::Now - $t0).TotalMilliseconds -lt 2500) {
          $c = [LensCap.Churn]::Cursor()
          if ($last -ne $null -and $c -ne $last) { $flips++ }
          $last = $c
          if ((([DateTime]::Now - $t0).TotalMilliseconds) -ge $frames * 60) {
            $bmp = New-Object System.Drawing.Bitmap $ow, ($o.b - $o.t)
            $g = [System.Drawing.Graphics]::FromImage($bmp)
            $g.CopyFromScreen($o.l, $o.t, 0, 0, $bmp.Size, [System.Drawing.CopyPixelOperation]::SourceCopy)
            $g.Dispose()
            if ($prev) {
              $diff = 0
              for ($yy = 0; $yy -lt $bmp.Height; $yy += 2) { for ($xx = 0; $xx -lt $bmp.Width; $xx += 2) {
                $a = $bmp.GetPixel($xx, $yy); $b = $prev.GetPixel($xx, $yy)
                if ([math]::Abs($a.R - $b.R) + [math]::Abs($a.G - $b.G) + [math]::Abs($a.B - $b.B) -gt 60) { $diff++ }
              } }
              if ($diff -gt 6) { $flashes++ }
              $prev.Dispose()
            }
            $prev = $bmp; $frames++
          }
          Pump 2
        }
        if ($prev) { $prev.Dispose() }
        [LensCap.Churn]::Stop()
        $stats += ,@{ at = $frac; overlayEvents = [LensCap.Churn]::OverlayEvents; reorders = [LensCap.Churn]::Reorders; cursorChanges = $flips; frames = $frames; flashes = $flashes }
      }
      [LensCap.U]::SetCursorPos($o.l - 300, $o.t + 300) | Out-Null
      $script:rest = $stats
    }
    # A browser-style fullscreen: maximised, caption and frame dropped, covering the monitor.
    "fullscreen" {
      [LensCap.U]::ShowWindow($h, 3) | Out-Null
      Pump 600
      $st = [LensCap.U]::GetWindowLong($h, -16)
      $script:savedStyle = $st
      [LensCap.U]::SetWindowLong($h, -16, ($st -band (-bnot 0x00C40000))) | Out-Null
      $mon = [System.Windows.Forms.Screen]::FromHandle($h).Bounds
      [LensCap.U]::SetWindowPos($h, [IntPtr]::Zero, $mon.X, $mon.Y, $mon.Width, $mon.Height, 0x0034) | Out-Null
      $script:fsRect = $mon
    }
    "unfullscreen" {
      if ($script:savedStyle) { [LensCap.U]::SetWindowLong($h, -16, $script:savedStyle) | Out-Null }
      [LensCap.U]::SetWindowPos($h, [IntPtr]::Zero, 0, 0, 0, 0, 0x0037) | Out-Null
      [LensCap.U]::ShowWindow($h, 9) | Out-Null
    }
    "minimize" {
      [LensCap.U]::ShowWindow($h, 9) | Out-Null
      Pump 1500
      $script:beforeMin = Overlay
      [LensCap.U]::ShowWindow($h, 6) | Out-Null
    }
    "hover" {
      $win = WinRect
      $y = $win.t + 15
      for ($x = $win.r - 400; $x -lt $win.r - 4; $x += 12) { [LensCap.U]::SetCursorPos($x, $y) | Out-Null; Pump 25 }
      $o = Overlay
      if ($o) { foreach ($k in 0..2) { [LensCap.U]::SetCursorPos($o.r - [int](($o.r - $o.l) * (0.2 + 0.3 * $k)), $y) | Out-Null; Pump 500 } }
      [LensCap.U]::SetCursorPos($win.l + 200, $win.t + 200) | Out-Null
    }
  }
  # Long enough for the settle reads (1.4 s) and a round-robin re-read of a settled window.
  Pump 3200

  if ($Scenario -eq "fullscreen") {
    # No dots showing over the fullscreen window's top edge: overlays above it in the z-order.
    # (Overlays of windows behind it are covered by it, so they are not on the screen.)
    $m = $script:fsRect
    $onTop = { param($r) $r.t -lt $m.Y + 60 -and $r.r -gt $m.X -and $r.l -lt $m.X + $m.Width }
    $left = @([LensCap.U]::OverlaysAbove($h) | Where-Object { & $onTop $_ })
    $behind = @(VisibleOverlays | Where-Object { & $onTop $_ }).Count - $left.Count
    return @{ scenario = $Scenario; expectHidden = $true; leftOver = $left.Count; coveredBehind = $behind; rects = @($left | ForEach-Object { "$($_.l),$($_.t),$($_.r),$($_.b)" }) }
  }
  if ($Scenario -eq "minimize") {
    $b = $script:beforeMin
    $left = if ($b) { @(VisibleOverlays | Where-Object { [math]::Abs($_.r - $b.r) -le 2 -and [math]::Abs($_.t - $b.t) -le 2 }) } else { @() }
    $res = @{ scenario = $Scenario; expectHidden = $true; leftOver = $left.Count; hadDots = [bool]$b }
    [LensCap.U]::ShowWindow($h, 9) | Out-Null
    Pump 1500
    return $res
  }
  if ($Scenario -eq "rest") {
    return @{ scenario = $Scenario; rest = $script:rest }
  }
  $o = Overlay
  $name = "caption-{0:D2}-{1}" -f $script:step, $Scenario
  New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
  if (-not $o) { return @{ scenario = $Scenario; overlay = $null } }
  $ow = $o.r - $o.l; $oh = $o.b - $o.t
  $beside = 40
  $bmp = New-Object System.Drawing.Bitmap ($ow + $beside), $oh
  $gr = [System.Drawing.Graphics]::FromImage($bmp)
  $gr.CopyFromScreen($o.l - $beside, $o.t, 0, 0, $bmp.Size, [System.Drawing.CopyPixelOperation]::SourceCopy)
  $gr.Dispose()

  $scale = $ow / 138.0
  $feather = [int][math]::Ceiling(4 * $scale) + 1
  $corner = [int][math]::Ceiling(9 * $scale)
  $bad = @()
  $worst = 0
  for ($y = 0; $y -lt $oh; $y++) {
    # The title bar on this row: the median of a strip beside the overlay, clear of its soft edge.
    $px = @()
    for ($x = 6; $x -lt $beside - 6; $x++) { $px += ,$bmp.GetPixel($x, $y) }
    $sorted = $px | Sort-Object { $_.R * 3 + $_.G * 6 + $_.B }
    $bar = $sorted[[int]($sorted.Count / 2)]
    # Skip the dots: any saturated pixel, widened by a few px.
    $skip = New-Object bool[] $ow
    for ($x = 0; $x -lt $ow; $x++) {
      $c = $bmp.GetPixel($beside + $x, $y)
      $mx = [math]::Max($c.R, [math]::Max($c.G, $c.B)); $mn = [math]::Min($c.R, [math]::Min($c.G, $c.B))
      if ($mx - $mn -gt 60) { for ($k = [math]::Max(0, $x - 4); $k -le [math]::Min($ow - 1, $x + 4); $k++) { $skip[$k] = $true } }
    }
    $n = 0; $off = 0; $rowWorst = 0; $sample = $null
    for ($x = $feather; $x -lt $ow; $x++) {
      if ($skip[$x]) { continue }
      if ($y -lt $corner -and $x -ge $ow - $corner) { continue } # the window's rounded corner
      $c = $bmp.GetPixel($beside + $x, $y)
      $d = [math]::Max([math]::Abs($c.R - $bar.R), [math]::Max([math]::Abs($c.G - $bar.G), [math]::Abs($c.B - $bar.B)))
      $n++
      if ($d -gt 6) { $off++; if ($d -gt $rowWorst) { $rowWorst = $d; $sample = $c } }
    }
    if ($n -gt 0 -and $off / $n -gt 0.04) {
      $bad += ,@($y, ("{0:X2}{1:X2}{2:X2}" -f $sample.R, $sample.G, $sample.B), ("{0:X2}{1:X2}{2:X2}" -f $bar.R, $bar.G, $bar.B), [math]::Round($off / $n, 2))
      if ($rowWorst -gt $worst) { $worst = $rowWorst }
    }
  }
  # 8x, so a reviewer can see each pixel.
  $big = New-Object System.Drawing.Bitmap ($bmp.Width * 8), ($bmp.Height * 8)
  $g2 = [System.Drawing.Graphics]::FromImage($big)
  $g2.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
  $g2.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::Half
  $g2.DrawImage($bmp, 0, 0, $big.Width, $big.Height)
  $g2.Dispose()
  $shot = Join-Path $OutDir "$name.png"
  $big.Save($shot, [System.Drawing.Imaging.ImageFormat]::Png)
  $big.Dispose(); $bmp.Dispose()
  return @{ scenario = $Scenario; overlay = @{ l = $o.l; t = $o.t; r = $o.r; b = $o.b }; rows = $oh; badRows = @($bad | Select-Object -First 12); badCount = $bad.Count; worst = $worst; shot = $shot }
}

$script:step = 0
$results = @()
foreach ($sc in $Scenarios.Split(",")) {
  $script:step++
  $results += ,(Run-Scenario $sc)
}
if ($labForm) { $labForm.Close() }
ConvertTo-Json -InputObject $results -Depth 6 -Compress
