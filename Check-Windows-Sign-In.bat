@echo off
rem ============================================================================
rem  Check-Windows-Sign-In.bat - checks the settings Windows needs to sign you in
rem  and reports anything that looks wrong. Run it after a "User Profile Service
rem  failed the sign-in" error, a blank or temporary desktop, or a missing taskbar.
rem
rem  It only READS, with one exception: a Lens shell override in HKCU (left by an
rem  older Lens) is removed. It never writes HKLM or the profile list; when those
rem  look wrong it tells you exactly what to change.
rem ============================================================================
title Lens - Check Windows sign-in
powershell -NoProfile -ExecutionPolicy Bypass -Command "$s = Get-Content -Raw -LiteralPath '%~f0'; $i = $s.IndexOf('#PS_' + 'BEGIN'); & ([scriptblock]::Create($s.Substring($i)))"
echo.
pause
exit /b
#PS_BEGIN
$ErrorActionPreference = 'Continue'
$problems = 0
function Ok($t)   { Write-Host "  OK    $t" -ForegroundColor Green }
function Bad($t)  { Write-Host "  CHECK $t" -ForegroundColor Yellow; $script:problems++ }
function Info($t) { Write-Host "        $t" }
function Step($t) { Write-Host ""; Write-Host "== $t" -ForegroundColor Cyan }

Step "Which profile you are signed in to"
$sid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value
Info "User: $env:USERNAME   SID: $sid"
Info "Profile folder in use: $env:USERPROFILE"
if ($env:USERPROFILE -match '\\TEMP(\.|$)' -or $env:USERPROFILE -match '\\TEMP$') {
  Bad "You are on a TEMPORARY profile. Windows will throw it away when you sign out, so don't save anything here."
  Info "Your real files are most likely still in C:\Users\<your name>. See the profile list check below."
} else { Ok "Normal profile folder." }

Step "Profile list (HKLM ProfileList, read only)"
$plRoot = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\ProfileList'
$mine = Get-ChildItem $plRoot -ErrorAction SilentlyContinue | Where-Object { $_.PSChildName -like "$sid*" }
if (-not $mine) { Bad "No profile list entry found for your account." }
foreach ($k in $mine) {
  $p = Get-ItemProperty $k.PSPath
  Info "$($k.PSChildName)"
  Info "   ProfileImagePath = $($p.ProfileImagePath)   State = $($p.State)   RefCount = $($p.RefCount)"
  if ($k.PSChildName -like '*.bak') {
    Bad "There is a .bak copy of your profile entry. This is the usual cause of a temporary profile."
    Info "Fix (in regedit, then restart):"
    Info "  1. Rename the entry WITHOUT .bak by adding .old to its name (skip if there is none)."
    Info "  2. Remove .bak from this entry's name."
    Info "  3. In it, set RefCount and State to 0."
  }
  if ($p.ProfileImagePath -and -not (Test-Path $p.ProfileImagePath)) {
    Bad "Its folder $($p.ProfileImagePath) does not exist."
  } elseif ($p.ProfileImagePath) {
    $nt = Join-Path $p.ProfileImagePath 'NTUSER.DAT'
    if (Test-Path -LiteralPath $nt -PathType Leaf) {
      $len = (Get-Item -LiteralPath $nt -Force).Length
      if ($len -lt 65536) { Bad "NTUSER.DAT in that folder is unusually small ($len bytes)." } else { Ok "NTUSER.DAT is present ($([math]::Round($len/1MB,1)) MB)." }
    } else { Bad "NTUSER.DAT is missing from $($p.ProfileImagePath)." }
  }
  if ($p.State -and $p.State -ne 0) { Info "   (State is not 0. If sign-in keeps failing, set it to 0 after fixing any .bak.)" }
}

Step "Windows shell for this account (HKCU Winlogon)"
$hkcuWl = 'HKCU:\Software\Microsoft\Windows NT\CurrentVersion\Winlogon'
$shell = (Get-ItemProperty -Path $hkcuWl -Name Shell -ErrorAction SilentlyContinue).Shell
if (-not $shell) { Ok "No per-user shell override (Windows uses Explorer)." }
elseif ($shell -match 'lens') {
  Remove-ItemProperty -Path $hkcuWl -Name Shell -ErrorAction SilentlyContinue
  Remove-Item (Join-Path $env:APPDATA 'LensUI\shell-mode.marker') -Force -ErrorAction SilentlyContinue
  Remove-Item (Join-Path $env:APPDATA 'LensUI\shell-boot-attempts') -Force -ErrorAction SilentlyContinue
  Bad "Lens was set as your Windows shell ($shell). Removed: Explorer is your shell from the next sign-in."
} else { Bad "A per-user shell override points at something else: $shell (left alone)." }

Step "Machine sign-in settings (HKLM Winlogon, read only)"
$wl = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon' -ErrorAction SilentlyContinue
if ($wl.Shell -and $wl.Shell.Trim().ToLower() -eq 'explorer.exe') { Ok "Shell = explorer.exe" } else { Bad "Shell = '$($wl.Shell)' (Windows default is explorer.exe)." }
$ui = "$($wl.Userinit)".Trim().TrimEnd(',').ToLower()
if ($ui -match '^c:\\windows\\system32\\userinit\.exe$') { Ok "Userinit = $($wl.Userinit)" } else { Bad "Userinit = '$($wl.Userinit)' (Windows default is C:\Windows\system32\userinit.exe,)." }

Step "Disk space on the system drive"
$d = Get-PSDrive -Name ($env:SystemDrive.TrimEnd(':')) -ErrorAction SilentlyContinue
if ($d) {
  $freeGb = [math]::Round($d.Free / 1GB, 1)
  if ($freeGb -lt 5) { Bad "Only $freeGb GB free. Windows can fail to load a profile when the drive is nearly full." } else { Ok "$freeGb GB free." }
}

Step "Recent profile errors (Event Viewer, last 7 days)"
try {
  $ev = Get-WinEvent -FilterHashtable @{ LogName = 'Application'; ProviderName = 'Microsoft-Windows-User Profiles Service'; Level = 1, 2, 3; StartTime = (Get-Date).AddDays(-7) } -MaxEvents 8 -ErrorAction Stop
  foreach ($e in $ev) { Info "$($e.TimeCreated)  ID $($e.Id): $(($e.Message -split "`n")[0])" }
  if ($ev) { Bad "The User Profile Service logged problems (above). Send these lines along if you ask for help." }
} catch { Ok "No User Profile Service errors logged." }

Write-Host ""
if ($problems -eq 0) { Write-Host "Everything Windows needs to sign you in looks normal." -ForegroundColor Green }
else { Write-Host "$problems thing(s) to look at, listed above." -ForegroundColor Yellow }
