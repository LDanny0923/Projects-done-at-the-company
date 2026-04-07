Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
desktop = shell.SpecialFolders("Desktop")
shortcutPath = desktop & "\SDS.url"
Set f = fso.CreateTextFile(shortcutPath, True)
f.WriteLine "[InternetShortcut]"
f.WriteLine "URL=https://ludannitest.zeabur.app"
f.Close
MsgBox "Install OK! SDS shortcut created on Desktop.", 64, "SDS Installer"
shell.Run "https://ludannitest.zeabur.app"