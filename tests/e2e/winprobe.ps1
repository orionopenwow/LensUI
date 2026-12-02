# Window probe for tests/e2e/switch.mjs: places test windows and samples what is on screen.
#   winprobe.ps1 place <pid> <x> <y> <w> <h>     move a process's main window
#   winprobe.ps1 maximize <pid>                    maximise it
#   winprobe.ps1 hit                               "pid|L,T,R,B|title" of the window a click at the centre of
#                                                  the primary screen would reach
#   winprobe.ps1 esc                               press Esc (system-wide, like a person would)
#   winprobe.ps1 sample <seconds> <out.jsonl> <pid,pid,...>
#       every 100 ms, one JSON line: visible Lens windows ("pid|L,T,R,B|title") and the rect and hung state
#       of each listed process's main window.
param([string]$Cmd, [string]$A, [string]$B, [string]$C, [string]$D, [string]$E)

Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
using System.Collections.Generic;
public static class LensProbe {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsHungAppWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int hh, uint f);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(POINT p);
  [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr h, uint f);
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int i);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  public static string Hit() {
    var p = new POINT { X = GetSystemMetrics(0) / 2, Y = GetSystemMetrics(1) / 2 };
    var h = GetAncestor(WindowFromPoint(p), 2); // GA_ROOT
    uint pid; GetWindowThreadProcessId(h, out pid);
    var sb = new StringBuilder(256); GetWindowText(h, sb, 256);
    RECT r; GetWindowRect(h, out r);
    return pid + "|" + r.L + "," + r.T + "," + r.R + "," + r.B + "|" + sb.ToString();
  }
  public static List<string> Lens(uint[] lensPids) {
    var o = new List<string>();
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h)) return true;
      uint pid; GetWindowThreadProcessId(h, out pid);
      if (Array.IndexOf(lensPids, pid) < 0) return true;
      var sb = new StringBuilder(256); GetWindowText(h, sb, 256);
      RECT r; GetWindowRect(h, out r);
      o.Add(pid + "|" + r.L + "," + r.T + "," + r.R + "," + r.B + "|" + sb.ToString());
      return true;
    }, IntPtr.Zero);
    return o;
  }
}
"@

function MainWindow([int]$procId) {
  $p = Get-Process -Id $procId -ErrorAction SilentlyContinue
  if ($p) { return $p.MainWindowHandle } else { return [IntPtr]::Zero }
}

switch ($Cmd) {
  "place" {
    $h = MainWindow ([int]$A)
    [LensProbe]::ShowWindow($h, 1) | Out-Null # SW_SHOWNORMAL
    [LensProbe]::SetWindowPos($h, [IntPtr]::Zero, [int]$B, [int]$C, [int]$D, [int]$E, 0x0014) | Out-Null # NOZORDER|NOACTIVATE
  }
  "hit" { [LensProbe]::Hit() }
  "esc" {
    [LensProbe]::keybd_event(0x1B, 0, 0, [UIntPtr]::Zero)
    Start-Sleep -Milliseconds 60
    [LensProbe]::keybd_event(0x1B, 0, 2, [UIntPtr]::Zero)
  }
  "maximize" {
    [LensProbe]::ShowWindow((MainWindow ([int]$A)), 3) | Out-Null # SW_MAXIMIZE
  }
  "sample" {
    $until = (Get-Date).AddSeconds([double]$A)
    $out = $B
    $watch = @($C.Split(",") | Where-Object { $_ } | ForEach-Object { [int]$_ })
    $handles = @{}
    foreach ($w in $watch) { $handles[$w] = MainWindow $w }
    Remove-Item -LiteralPath $out -ErrorAction SilentlyContinue
    while ((Get-Date) -lt $until) {
      $lensPids = @(Get-Process lens-ui -ErrorAction SilentlyContinue | ForEach-Object { [uint32]$_.Id })
      $lens = if ($lensPids.Count) { [LensProbe]::Lens([uint32[]]$lensPids) } else { @() }
      $wins = @()
      foreach ($w in $watch) {
        $r = New-Object LensProbe+RECT
        [LensProbe]::GetWindowRect($handles[$w], [ref]$r) | Out-Null
        $wins += @{ pid = $w; rect = "$($r.L),$($r.T),$($r.R),$($r.B)"; hung = [LensProbe]::IsHungAppWindow($handles[$w]) }
      }
      $line = @{ t = [DateTimeOffset]::Now.ToUnixTimeMilliseconds(); lensPids = $lensPids; lens = @($lens); wins = $wins } | ConvertTo-Json -Compress -Depth 4
      Add-Content -LiteralPath $out -Value $line
      Start-Sleep -Milliseconds 100
    }
  }
}
