; Lens installer hooks (tauri.conf.json > bundle.windows.nsis.installerHooks).
;
; Lens can hide the Windows taskbar and desktop icons, start with Windows, and even replace
; Explorer as the shell. The installer and uninstaller close a running Lens by force, which skips
; Lens's own clean-up, so these hooks give Windows back (AGENTS.md: every OS change stays
; reversible and is restored when Lens goes away).
;
;   Install / upgrade: if Lens was running, show the taskbar and desktop icons again. Settings are
;                      untouched, so Lens applies them again when it starts.
;   Update (in-app):   the same; nothing else changes.
;   Uninstall:         run `lens-ui.exe --remove-changes`, the same change registry as
;                      Settings > Remove all Lens changes, while the exe still exists. With
;                      "Delete the application data" ticked, %APPDATA%\LensUI goes too
;                      (unless an undo step failed: its backups live there).
;                      Log: %TEMP%\LensUI-uninstall.log
;
;   Lens Browser:      a "Lens Browser" shortcut in the Start menu (every install and update, so
;                      existing installs get it too) and on the desktop (fresh installs only, so a
;                      shortcut the person deleted doesn't come back with every update). Both run
;                      `lens-ui.exe --open-browser`. The uninstaller removes them (only ones that
;                      point at this Lens). DESIGN.md §3.8.

Var LensWasRunning

!macro LENS_FIND_RUNNING
  StrCpy $LensWasRunning 1
  nsis_tauri_utils::FindProcessCurrentUser "${MAINBINARYNAME}.exe"
  Pop $LensWasRunning ; 0 = running
!macroend

!macro NSIS_HOOK_PREINSTALL
  !insertmacro LENS_FIND_RUNNING
!macroend

; The Start menu shortcut's path, where Tauri puts Lens's own (no folder unless one is configured).
!macro LENS_BROWSER_START_MENU_LNK OUT
  !if "${STARTMENUFOLDER}" != ""
    !insertmacro MUI_STARTMENU_GETFOLDER Application $AppStartMenuFolder
    StrCpy ${OUT} "$SMPROGRAMS\$AppStartMenuFolder\Lens Browser.lnk"
  !else
    StrCpy ${OUT} "$SMPROGRAMS\Lens Browser.lnk"
  !endif
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ${If} $LensWasRunning = 0
    ExecWait '"$INSTDIR\${MAINBINARYNAME}.exe" --show-taskbar'
  ${EndIf}
  ; Lens Browser, one click away after install (DESIGN.md §3.8).
  !insertmacro LENS_BROWSER_START_MENU_LNK $R1
  !if "${STARTMENUFOLDER}" != ""
    CreateDirectory "$SMPROGRAMS\$AppStartMenuFolder"
  !endif
  CreateShortcut "$R1" "$INSTDIR\${MAINBINARYNAME}.exe" "--open-browser" "$INSTDIR\${MAINBINARYNAME}.exe" 0 SW_SHOWNORMAL "" "Open Lens Browser"
  ${If} $UpdateMode <> 1
  ${AndIf} $NoShortcutMode <> 1
    CreateShortcut "$DESKTOP\Lens Browser.lnk" "$INSTDIR\${MAINBINARYNAME}.exe" "--open-browser" "$INSTDIR\${MAINBINARYNAME}.exe" 0 SW_SHOWNORMAL "" "Open Lens Browser"
  ${EndIf}
!macroend

; Removes the Lens Browser shortcuts on a real uninstall (never on an update), only when they
; still point at this Lens.
!macro LENS_REMOVE_BROWSER_SHORTCUTS
  !insertmacro LENS_BROWSER_START_MENU_LNK $R1
  ; IsShortcutTarget uses $0-$3, so the path lives in $R1.
  !insertmacro IsShortcutTarget "$R1" "$INSTDIR\${MAINBINARYNAME}.exe"
  Pop $0
  ${If} $0 = 1
    Delete "$R1"
  ${EndIf}
  !insertmacro IsShortcutTarget "$DESKTOP\Lens Browser.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
  Pop $0
  ${If} $0 = 1
    Delete "$DESKTOP\Lens Browser.lnk"
  ${EndIf}
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  !insertmacro LENS_FIND_RUNNING
  ${If} $LensWasRunning = 0
    nsis_tauri_utils::KillProcessCurrentUser "${MAINBINARYNAME}.exe"
    Pop $0
    Sleep 800
  ${EndIf}
  ${If} ${FileExists} "$INSTDIR\${MAINBINARYNAME}.exe"
    ${If} $UpdateMode = 1
      ${If} $LensWasRunning = 0
        ExecWait '"$INSTDIR\${MAINBINARYNAME}.exe" --show-taskbar'
      ${EndIf}
    ${ElseIf} $DeleteAppDataCheckboxState = 1
      !insertmacro LENS_REMOVE_BROWSER_SHORTCUTS
      DetailPrint "Removing the changes Lens made to Windows and its data..."
      ExecWait '"$INSTDIR\${MAINBINARYNAME}.exe" --remove-changes --delete-data'
    ${Else}
      !insertmacro LENS_REMOVE_BROWSER_SHORTCUTS
      DetailPrint "Removing the changes Lens made to Windows..."
      ExecWait '"$INSTDIR\${MAINBINARYNAME}.exe" --remove-changes'
    ${EndIf}
  ${EndIf}
!macroend
