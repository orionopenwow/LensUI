# Window-button helper for tests/e2e/caption.mjs (docs/WINDOW_STYLING.md, "Lens sets the colour,
# then paints"). Reads one command per line on stdin and answers one JSON line per command.
#
#   find PID                  -> {"hwnd":..} the process's largest visible top-level window (0 if none yet)
#   findclass CLASS           -> {"hwnd":..} the largest visible top-level window of a class prefix
#   place HWND X Y W H        -> restores, moves and sizes the window
#   front HWND                -> brings the window to the front (Alt tap so Windows allows it)
#   info HWND                 -> {"class","pid","x","y","r","b"} (visible frame)
#   scan                      -> {"overlays":[{x,y,w,h,target,targetClass,targetPid,rows,worst,badRows}]}
#       every visible Lens window-button overlay, the window under it (by geometry: same top and
#       right edge), and a pixel check: each overlay row's background (its most common colour)
#       against the real title bar just left of the overlay on that row. `worst` is the largest
#       channel difference over all rows, `badRows` how many rows differ by more than 2.
#   shot PATH X Y W H         -> PNG of a screen rectangle (for the failure report)
#   state HWND                -> {"exists","visible","iconic","zoomed","dpi"}
#   restore HWND              -> un-minimises / un-maximises the window
#   move X Y                  -> moves the real cursor
#   click X Y                 -> left click with the real cursor at X,Y
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System;
using System.Text;
using System.Drawing;
using System.Drawing.Imaging;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public static class Cap {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassNameW(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr h, uint c);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int hh, uint f);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte sc, uint f, IntPtr e);
  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h);
  [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, uint d, IntPtr e);
  public static string State(IntPtr h) {
    bool e = IsWindow(h);
    return "{\"exists\":" + (e ? "true" : "false") + ",\"visible\":" + (e && IsWindowVisible(h) ? "true" : "false") + ",\"iconic\":" + (e && IsIconic(h) ? "true" : "false") + ",\"zoomed\":" + (e && IsZoomed(h) ? "true" : "false") + ",\"dpi\":" + (e ? GetDpiForWindow(h) : 0) + "}";
  }
  public static void Click(int x, int y) { SetCursorPos(x, y); System.Threading.Thread.Sleep(120); mouse_event(2, 0, 0, 0, IntPtr.Zero); System.Threading.Thread.Sleep(60); mouse_event(4, 0, 0, 0, IntPtr.Zero); }
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int a, out RECT r, int n);

  public static RECT Frame(IntPtr h) {
    RECT r;
    if (DwmGetWindowAttribute(h, 9, out r, Marshal.SizeOf(typeof(RECT))) != 0) GetWindowRect(h, out r);
    return r;
  }
  public static string Class(IntPtr h) { var sb = new StringBuilder(256); GetClassNameW(h, sb, 256); return sb.ToString(); }
  static uint Pid(IntPtr h) { uint p; GetWindowThreadProcessId(h, out p); return p; }
  static bool Top(IntPtr h) { return IsWindowVisible(h) && !IsIconic(h) && GetWindow(h, 4) == IntPtr.Zero; }

  public static long Find(uint pid, string cls) {
    IntPtr best = IntPtr.Zero; long area = 0;
    EnumWindows((h, l) => {
      if (!Top(h)) return true;
      if (pid != 0 && Pid(h) != pid) return true;
      if (cls != null && !Class(h).StartsWith(cls, StringComparison.OrdinalIgnoreCase)) return true;
      var r = Frame(h); long a = (long)(r.R - r.L) * (r.B - r.T);
      if (a > area && (r.R - r.L) > 200) { area = a; best = h; }
      return true;
    }, IntPtr.Zero);
    return best.ToInt64();
  }
  public static void Place(IntPtr h, int x, int y, int w, int hh) { ShowWindow(h, 9); SetWindowPos(h, IntPtr.Zero, x, y, w, hh, 0x0014); }
  public static void Front(IntPtr h) { keybd_event(0x12, 0, 0, IntPtr.Zero); keybd_event(0x12, 0, 2, IntPtr.Zero); ShowWindow(h, 9); SetForegroundWindow(h); }
  public static string Info(IntPtr h) {
    var r = Frame(h);
    return "{\"class\":\"" + Class(h).Replace("\\", "\\\\").Replace("\"", "'") + "\",\"pid\":" + Pid(h) + ",\"x\":" + r.L + ",\"y\":" + r.T + ",\"r\":" + r.R + ",\"b\":" + r.B + "}";
  }

  static int D(int a, int b) {
    int d = 0;
    for (int s = 0; s < 24; s += 8) d = Math.Max(d, Math.Abs(((a >> s) & 255) - ((b >> s) & 255)));
    return d;
  }
  static int Mode(int[] px) {
    var n = new Dictionary<int, int>(); int best = 0, bc = -1;
    foreach (var p in px) { int c; n.TryGetValue(p, out c); n[p] = ++c; if (c > bc) { bc = c; best = p; } }
    return best;
  }
  static int Median(List<int> px) { px.Sort((a, b) => (((a >> 16) & 255) + ((a >> 8) & 255) + (a & 255)).CompareTo(((b >> 16) & 255) + ((b >> 8) & 255) + (b & 255))); return px[px.Count / 2]; }

  public static string Scan() {
    var overlays = new List<IntPtr>();
    var targets = new List<IntPtr>();
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h)) return true;
      var c = Class(h);
      if (c == "LensNativeCaptionOverlay") overlays.Add(h);
      else if (Top(h)) targets.Add(h);
      return true;
    }, IntPtr.Zero);
    var sb = new StringBuilder("{\"overlays\":[");
    bool first = true;
    foreach (var o in overlays) {
      RECT r; GetWindowRect(o, out r);
      int w = r.R - r.L, h = r.B - r.T;
      if (w <= 0 || h <= 0) continue;
      IntPtr t = IntPtr.Zero;
      foreach (var c in targets) { var f = Frame(c); if (Math.Abs(f.R - r.R) <= 2 && Math.Abs(f.T - r.T) <= 2) { t = c; break; } }
      // The title bar just left of the overlay (40 px, starting 6 px out) on every row.
      int sx = r.L - 46, sw = 40;
      int worst = 0, bad = 0, rows = 0;
      using (var bmp = new Bitmap(w + 46, h, PixelFormat.Format32bppArgb)) {
        using (var g = Graphics.FromImage(bmp)) g.CopyFromScreen(sx, r.T, 0, 0, bmp.Size);
        for (int y = 0; y < h; y++) {
          var strip = new List<int>();
          for (int x = 0; x < sw; x++) strip.Add(bmp.GetPixel(x, y).ToArgb() & 0xFFFFFF);
          var row = new int[w];
          for (int x = 0; x < w; x++) row[x] = bmp.GetPixel(46 + x, y).ToArgb() & 0xFFFFFF;
          int d = D(Mode(row), Median(strip));
          worst = Math.Max(worst, d); if (d > 2) bad++; rows++;
        }
      }
      if (!first) sb.Append(","); first = false;
      string tc = t == IntPtr.Zero ? "" : Class(t).Replace("\\", "\\\\").Replace("\"", "'");
      sb.Append("{\"x\":" + r.L + ",\"y\":" + r.T + ",\"w\":" + w + ",\"h\":" + h + ",\"target\":" + t.ToInt64() + ",\"targetClass\":\"" + tc + "\",\"targetPid\":" + (t == IntPtr.Zero ? 0 : Pid(t)) + ",\"rows\":" + rows + ",\"worst\":" + worst + ",\"badRows\":" + bad + "}");
    }
    sb.Append("]}");
    return sb.ToString();
  }
  public static void Shot(string path, int x, int y, int w, int h) {
    using (var bmp = new Bitmap(w, h)) { using (var g = Graphics.FromImage(bmp)) g.CopyFromScreen(x, y, 0, 0, bmp.Size); bmp.Save(path, ImageFormat.Png); }
  }
}
"@

while ($null -ne ($line = [Console]::In.ReadLine())) {
  $a = $line.Trim().Split(" ")
  try {
    switch ($a[0]) {
      "find" { "{""hwnd"":$([Cap]::Find([uint32]$a[1], $null))}" }
      "findclass" { "{""hwnd"":$([Cap]::Find(0, $a[1]))}" }
      "place" { [Cap]::Place([IntPtr][int64]$a[1], [int]$a[2], [int]$a[3], [int]$a[4], [int]$a[5]); "{""ok"":true}" }
      "front" { [Cap]::Front([IntPtr][int64]$a[1]); "{""ok"":true}" }
      "info" { [Cap]::Info([IntPtr][int64]$a[1]) }
      "scan" { [Cap]::Scan() }
      "state" { [Cap]::State([IntPtr][int64]$a[1]) }
      "restore" { [Cap]::ShowWindow([IntPtr][int64]$a[1], 9) | Out-Null; "{""ok"":true}" }
      "move" { [Cap]::SetCursorPos([int]$a[1], [int]$a[2]) | Out-Null; "{""ok"":true}" }
      "click" { [Cap]::Click([int]$a[1], [int]$a[2]); "{""ok"":true}" }
      "shot" { [Cap]::Shot($a[1], [int]$a[2], [int]$a[3], [int]$a[4], [int]$a[5]); "{""ok"":true}" }
      default { "{""error"":""unknown command""}" }
    }
  } catch {
    "{""error"":""$($_.Exception.Message -replace '"', "'")""}"
  }
  [Console]::Out.Flush()
}
