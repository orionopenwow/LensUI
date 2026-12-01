# A plain app window with a dark title bar (Windows' own dark caption, DWMWA_USE_IMMERSIVE_DARK_MODE)
# and dark teal content, like the title bars in the window-dot reports. Runs until closed.
#   powershell -File tools/e2e/caption-lab-window.ps1
# Used by the caption-pixels scenario in tests/e2e/run.mjs next to Notepad's light title bar.
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -Namespace LensLab -Name D -MemberDefinition @'
[DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr h, int attr, ref int v, int size);
'@
$f = New-Object System.Windows.Forms.Form
$f.Text = "Lens caption lab"
$f.StartPosition = "Manual"
$f.SetBounds(260, 140, 1000, 640)
$f.BackColor = [System.Drawing.Color]::FromArgb(44, 62, 72)
$band = New-Object System.Windows.Forms.Panel
$band.Dock = "Top"; $band.Height = 40; $band.BackColor = [System.Drawing.Color]::FromArgb(18, 76, 99)
$f.Controls.Add($band)
$f.Add_HandleCreated({
  $on = 1
  [LensLab.D]::DwmSetWindowAttribute($f.Handle, 20, [ref]$on, 4) | Out-Null
  [LensLab.D]::DwmSetWindowAttribute($f.Handle, 19, [ref]$on, 4) | Out-Null
})
[System.Windows.Forms.Application]::Run($f)
