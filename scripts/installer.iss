; The installer for Windows, which scripts/installer.sh builds with Inno Setup. It's for one
; person and asks for no administrator.
;
; An update runs it too, with /VERYSILENT and /UPDATES=<the app's process>: it waits for the
; app to close, and opens the new one. See native/src/update/windows.rs.

#define Name "Buste Paga"
#define Version GetEnv("VERSION")
; `ID` in native/src/windows/news.rs.
#define Id "ai.aldotestino.buste-paga"

[Setup]
AppId={#Id}
AppName={#Name}
AppVersion={#Version}
AppVerName={#Name} {#Version}
AppPublisher=Aldo Testino
AppPublisherURL=https://github.com/aldotestino/buste-paga
SourceDir=..
OutputDir=dist
OutputBaseFilename=Buste-Paga-{#Version}-x64-setup
; Compresses on every core, in blocks of 16 MB.
LZMAUseSeparateProcess=yes
LZMANumBlockThreads=4
LZMABlockSize=16384
SetupIconFile=assets\icon.ico
UninstallDisplayIcon={app}\{#Name}.exe
PrivilegesRequired=lowest
DefaultDirName={localappdata}\Programs\{#Name}
DisableDirPage=yes
DisableProgramGroupPage=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763
WizardStyle=modern
; Assistants keep `buste-paga mcp` running, and its file can't be replaced until it stops.
CloseApplications=force
RestartApplications=no
ChangesEnvironment=yes

[Languages]
Name: "it"; MessagesFile: "compiler:Languages\Italian.isl"

[Tasks]
Name: "path"; Description: "Usa il comando buste-paga nel Terminale"
Name: "desktop"; Description: "{cm:CreateDesktopIcon}"; Flags: unchecked

[InstallDelete]
; What the version before had and this one doesn't.
Type: filesandordirs; Name: "{app}\app"
Type: filesandordirs; Name: "{app}\licenses"

[Files]
Source: "dist\bundle\{#Name}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\{#Name}"; Filename: "{app}\{#Name}.exe"; AppUserModelID: "{#Id}"
Name: "{autodesktop}\{#Name}"; Filename: "{app}\{#Name}.exe"; AppUserModelID: "{#Id}"; Tasks: desktop

[Registry]
; Who the notifications are from, and what a click on one opens.
Root: HKCU; Subkey: "Software\Classes\AppUserModelId\{#Id}"; ValueType: string; ValueName: "DisplayName"; ValueData: "{#Name}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\AppUserModelId\{#Id}"; ValueType: string; ValueName: "IconUri"; ValueData: "{app}\icon.png"
Root: HKCU; Subkey: "Software\Classes\buste-paga"; ValueType: string; ValueData: "URL:{#Name}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\buste-paga"; ValueType: string; ValueName: "URL Protocol"; ValueData: ""
Root: HKCU; Subkey: "Software\Classes\buste-paga\shell\open\command"; ValueType: string; ValueData: """{app}\{#Name}.exe"" ""%1"""
Root: HKCU; Subkey: "Environment"; ValueType: expandsz; ValueName: "Path"; ValueData: "{olddata};{app}"; Tasks: path; Check: not InPath

[Run]
Filename: "{app}\{#Name}.exe"; Description: "{cm:LaunchProgram,{#Name}}"; Flags: nowait postinstall skipifsilent
Filename: "{app}\{#Name}.exe"; Flags: nowait; Check: Updating

[UninstallRun]
; The daily check. `TASK` in native/src/windows/daily.rs.
Filename: "{sys}\schtasks.exe"; Parameters: "/Delete /F /TN ""{#Name}"""; Flags: runhidden; RunOnceId: "daily"

[Code]
const
  SYNCHRONIZE = $00100000;

function OpenProcess(Access: LongWord; Inherit: BOOL; Process: LongWord): THandle;
  external 'OpenProcess@kernel32.dll stdcall';
function WaitForSingleObject(Handle: THandle; Milliseconds: LongWord): LongWord;
  external 'WaitForSingleObject@kernel32.dll stdcall';
function CloseHandle(Handle: THandle): BOOL;
  external 'CloseHandle@kernel32.dll stdcall';

function UpdatedProcess: Integer;
begin
  Result := StrToIntDef(ExpandConstant('{param:UPDATES|0}'), 0);
end;

function Updating: Boolean;
begin
  Result := UpdatedProcess <> 0;
end;

function InitializeSetup: Boolean;
var
  App: THandle;
begin
  if Updating then begin
    App := OpenProcess(SYNCHRONIZE, False, UpdatedProcess);
    if App <> 0 then begin
      WaitForSingleObject(App, 30000);
      CloseHandle(App);
    end;
  end;
  Result := True;
end;

function PathOfPerson: String;
begin
  if not RegQueryStringValue(HKCU, 'Environment', 'Path', Result) then
    Result := '';
end;

function InPath: Boolean;
begin
  Result := Pos(';' + Uppercase(ExpandConstant('{app}')) + ';', ';' + Uppercase(PathOfPerson) + ';') > 0;
end;

{ Takes only the app's folder away, and leaves the rest as it is. }
procedure CurUninstallStepChanged(Step: TUninstallStep);
var
  Path: String;
  At: Integer;
begin
  if Step <> usPostUninstall then
    exit;
  Path := ';' + PathOfPerson + ';';
  At := Pos(';' + Uppercase(ExpandConstant('{app}')) + ';', Uppercase(Path));
  if At = 0 then
    exit;
  Delete(Path, At, Length(ExpandConstant('{app}')) + 1);
  RegWriteExpandStringValue(HKCU, 'Environment', 'Path', Copy(Path, 2, Length(Path) - 2));
end;
