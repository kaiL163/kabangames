[Setup]
AppId=KabanGames.SiGame
AppName=Kaban Games — SiGame
AppVersion=1.4.0
AppPublisher=Kaban Games
AppPublisherURL=https://games.kaban4ik.xyz/sigame
DefaultDirName={localappdata}\Programs\Kaban Games\SiGame
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
DisableProgramGroupPage=yes
DisableWelcomePage=no
WizardStyle=modern
WizardImageFile=build\wizard328.bmp
WizardSmallImageFile=build\wizard110.bmp
SetupIconFile=build\app\SiGame.ico
UninstallDisplayIcon={app}\SiGame.exe
OutputDir=release
OutputBaseFilename=Kaban-SiGame-Setup-x64
Compression=lzma2
SolidCompression=yes
[Languages]
Name: "ru"; MessagesFile: "compiler:Languages\Russian.isl"
[Tasks]
Name: "desktopicon"; Description: "Создать ярлык на рабочем столе"
[Files]
Source: "build\installed.flag"; DestDir: "{app}"; Flags: ignoreversion
Source: "build\app\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs
[Icons]
Name: "{userprograms}\Kaban Games\SiGame"; Filename: "{app}\SiGame.exe"
Name: "{userdesktop}\SiGame"; Filename: "{app}\SiGame.exe"; Tasks: desktopicon
[Run]
Filename: "{app}\SiGame.exe"; Description: "Запустить SiGame"; Flags: nowait postinstall skipifsilent





