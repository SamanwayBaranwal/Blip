; Blip for Windows: a per-user installer (no admin prompt), built on a Mac by scripts/build-win.sh.
; Installs to %LOCALAPPDATA%\Programs\Blip, starts Blip's background service at sign-in (the Run key), adds
; Start menu and desktop shortcuts and an Apps & features entry. Your chats, memory and settings live in
; %LOCALAPPDATA%\Blip and are kept on update and uninstall.

Unicode true
SetCompressor /SOLID lzma
RequestExecutionLevel user
ManifestDPIAware true

!include "MUI2.nsh"

Name "Blip"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\Blip"
BrandingText "Blip ${VERSION}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "Blip"
VIAddVersionKey "FileDescription" "Blip installer"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "MIT License"

!define UNINST_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Blip"
!define RUN_KEY "Software\Microsoft\Windows\CurrentVersion\Run"

!define MUI_ICON "${STAGE}\Blip.ico"
!define MUI_UNICON "${STAGE}\Blip.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Install Blip"
!define MUI_WELCOMEPAGE_TEXT "Blip is your own AI agent. It runs on this PC and you talk to it from your phone.$\r$\n$\r$\nIt installs just for you (no admin needed) and starts by itself when you sign in to Windows.$\r$\n$\r$\nClick Install to continue."
!define MUI_FINISHPAGE_RUN "$INSTDIR\Blip.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Open Blip"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Section "Blip" SecMain
  SetShellVarContext current
  ; An older Blip may be running: stop it first so its files can be replaced.
  IfFileExists "$INSTDIR\Blip.exe" 0 +2
    ExecWait '"$INSTDIR\Blip.exe" --stop'
  ; Replace the program files (never the data in %LOCALAPPDATA%\Blip).
  RMDir /r "$INSTDIR\app"
  SetOutPath "$INSTDIR"
  File "${STAGE}\Blip.exe"
  File "${STAGE}\Blip.ico"
  File /r "${STAGE}\app"
  WriteUninstaller "$INSTDIR\Uninstall Blip.exe"

  CreateShortcut "$SMPROGRAMS\Blip.lnk" "$INSTDIR\Blip.exe" "" "$INSTDIR\Blip.ico"
  CreateShortcut "$DESKTOP\Blip.lnk" "$INSTDIR\Blip.exe" "" "$INSTDIR\Blip.ico"

  ; Blip's background service starts at every sign-in.
  WriteRegStr HKCU "${RUN_KEY}" "Blip" '"$INSTDIR\Blip.exe" --serve'

  WriteRegStr HKCU "${UNINST_KEY}" "DisplayName" "Blip"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINST_KEY}" "Publisher" "Blip"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayIcon" "$INSTDIR\Blip.ico"
  WriteRegStr HKCU "${UNINST_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINST_KEY}" "UninstallString" '"$INSTDIR\Uninstall Blip.exe"'
  WriteRegStr HKCU "${UNINST_KEY}" "URLInfoAbout" "https://blip-jade.vercel.app"
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoRepair" 1
  WriteRegDWORD HKCU "${UNINST_KEY}" "EstimatedSize" ${SIZE_KB}

  ; Start the service now, so Blip works even if "Open Blip" is unticked.
  Exec '"$INSTDIR\Blip.exe" --serve'
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  ExecWait '"$INSTDIR\Blip.exe" --stop'
  DeleteRegValue HKCU "${RUN_KEY}" "Blip"
  DeleteRegKey HKCU "${UNINST_KEY}"
  Delete "$SMPROGRAMS\Blip.lnk"
  Delete "$DESKTOP\Blip.lnk"
  RMDir /r "$INSTDIR\app"
  Delete "$INSTDIR\Blip.exe"
  Delete "$INSTDIR\Blip.ico"
  Delete "$INSTDIR\Uninstall Blip.exe"
  RMDir "$INSTDIR"
  ; Chats, memory and settings in %LOCALAPPDATA%\Blip are kept, so reinstalling picks up where you left off.
SectionEnd
