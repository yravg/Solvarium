; Solvarium Windows 10/11 Setup Wizard (Inno Setup 6)
; Zero Docker, zero Node.js, zero Rust, zero WSL, zero admin UAC required.
;
; Build after `cargo build --release -p solvarium-server` and `npm run build` in app/:
;   iscc /DAppVersion=1.4.0 /DStageDir=..\dist\win-stage installer\solvarium.iss
;
; Per-user install: no admin rights and no UAC prompt. Installs to %LOCALAPPDATA%\Solvarium;
; user project data in %LOCALAPPDATA%\Solvarium\data is preserved on upgrade and uninstall.

#ifndef AppVersion
  #define AppVersion "1.4.0"
#endif
#ifndef StageDir
  #define StageDir "..\dist\win-stage"
#endif
#define AppName "Solvarium"
#define AppPublisher "Solvarium"
#define AppURL "https://solvarium.yraveragehub.io/"
#define ServerExe "solvarium-server.exe"

[Setup]
; Never change AppId: upgrades and Add/Remove Programs match the install by it.
AppId={{8E4C7B21-6D9F-4C53-9A2E-5F1B3D8C4E62}
AppName={#AppName}
AppVersion={#AppVersion}
AppVerName={#AppName} {#AppVersion}
AppPublisher={#AppPublisher}
AppPublisherURL={#AppURL}
AppSupportURL=https://github.com/yravg/Solvarium/issues
AppUpdatesURL=https://github.com/yravg/Solvarium/releases/latest
VersionInfoVersion={#AppVersion}
VersionInfoCompany={#AppPublisher}
VersionInfoDescription={#AppName} Setup
VersionInfoProductName={#AppName}
PrivilegesRequired=lowest
DefaultDirName={localappdata}\{#AppName}
DisableDirPage=no
DefaultGroupName={#AppName}
DisableProgramGroupPage=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
OutputDir=..\dist
OutputBaseFilename=Solvarium-Setup-{#AppVersion}
SetupIconFile=..\engine-rs\crates\solvarium-desktop\icons\icon.ico
UninstallDisplayIcon={app}\solvarium.ico
UninstallDisplayName={#AppName}
LicenseFile=..\LICENSE
WizardStyle=modern
Compression=lzma2/max
SolidCompression=yes
CloseApplications=yes
RestartApplications=no
ChangesEnvironment=yes

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "Create a &Desktop shortcut"; GroupDescription: "Additional shortcuts:"
Name: "addtopath"; Description: "Add 'solvarium' command to your user PATH"; GroupDescription: "Command line:"; Flags: checkedonce

[Files]
Source: "{#StageDir}\solvarium-server.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#StageDir}\solvarium-mcp.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#StageDir}\solvarium-ctl.ps1"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#StageDir}\Start Solvarium.bat"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#StageDir}\Stop Solvarium.bat"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#StageDir}\solvarium.cmd"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#StageDir}\VERSION"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#StageDir}\dist\*"; DestDir: "{app}\dist"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "{#StageDir}\docs\*"; DestDir: "{app}\docs"; Flags: ignoreversion recursesubdirs createallsubdirs skipifsourcedoesntexist
Source: "..\engine-rs\crates\solvarium-desktop\icons\icon.ico"; DestDir: "{app}"; DestName: "solvarium.ico"; Flags: ignoreversion
Source: "..\LICENSE"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\LICENSE-BRAND.md"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\THIRD-PARTY-NOTICES.md"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{autoprograms}\{#AppName}\{#AppName}"; Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""{app}\solvarium-ctl.ps1"" start"; WorkingDir: "{app}"; IconFilename: "{app}\solvarium.ico"; Comment: "Launch Solvarium in your browser"
Name: "{autoprograms}\{#AppName}\Stop {#AppName}"; Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""{app}\solvarium-ctl.ps1"" stop"; WorkingDir: "{app}"; IconFilename: "{app}\solvarium.ico"; Comment: "Stop the local Solvarium server"
Name: "{autoprograms}\{#AppName}\Uninstall {#AppName}"; Filename: "{uninstallexe}"
Name: "{userdesktop}\{#AppName}"; Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""{app}\solvarium-ctl.ps1"" start"; WorkingDir: "{app}"; IconFilename: "{app}\solvarium.ico"; Comment: "Launch Solvarium in your browser"; Tasks: desktopicon

[Run]
Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""{app}\solvarium-ctl.ps1"" start"; Description: "Launch {#AppName} in Browser"; Flags: nowait postinstall skipifsilent

[UninstallRun]
Filename: "{sys}\taskkill.exe"; Parameters: "/IM {#ServerExe} /F"; Flags: runhidden waituntilterminated; RunOnceId: "StopSolvarium"

[UninstallDelete]
; Remove runtime PID/log files; preserve user project data in {localappdata}\Solvarium\data.
Type: filesandordirs; Name: "{localappdata}\{#AppName}\runtime"

[Code]
procedure StopRunningServer();
var
  ResultCode: Integer;
begin
  Exec(ExpandConstant('{sys}\taskkill.exe'), '/IM {#ServerExe} /F', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  StopRunningServer();
  Result := '';
end;

procedure AddToUserPath(Dir: String);
var
  CurrentPath: String;
begin
  if not RegQueryStringValue(HKCU, 'Environment', 'Path', CurrentPath) then
    CurrentPath := '';
  if Pos(';' + Uppercase(Dir) + ';', ';' + Uppercase(CurrentPath) + ';') > 0 then
    Exit;
  if (Length(CurrentPath) > 0) and (CurrentPath[Length(CurrentPath)] <> ';') then
    CurrentPath := CurrentPath + ';';
  CurrentPath := CurrentPath + Dir;
  RegWriteExpandStringValue(HKCU, 'Environment', 'Path', CurrentPath);
end;

procedure RemoveFromUserPath(Dir: String);
var
  CurrentPath, UpperPath, UpperDir, NewPath: String;
  P: Integer;
begin
  if not RegQueryStringValue(HKCU, 'Environment', 'Path', CurrentPath) then
    Exit;
  UpperPath := ';' + Uppercase(CurrentPath) + ';';
  UpperDir := ';' + Uppercase(Dir) + ';';
  P := Pos(UpperDir, UpperPath);
  if P = 0 then
    Exit;
  NewPath := CurrentPath;
  Delete(NewPath, P, Length(Dir));
  StringChangeEx(NewPath, ';;', ';', True);
  if (Length(NewPath) > 0) and (NewPath[1] = ';') then
    Delete(NewPath, 1, 1);
  if (Length(NewPath) > 0) and (NewPath[Length(NewPath)] = ';') then
    Delete(NewPath, Length(NewPath), 1);
  RegWriteExpandStringValue(HKCU, 'Environment', 'Path', NewPath);
end;

procedure CurStepChanged(CurStep: TSetupStep);
begin
  if (CurStep = ssPostInstall) and WizardIsTaskSelected('addtopath') then
    AddToUserPath(ExpandConstant('{app}'));
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if CurUninstallStep = usPostUninstall then
    RemoveFromUserPath(ExpandConstant('{app}'));
end;
