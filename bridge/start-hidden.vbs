' Starts the Second Look bridge with no window at all.
' Used by the Windows autostart, by the secondlook://start link (the plugin's "Connect" button)
' and by the double-click file in the project folder. start-bridge.ps1 does nothing when the bridge already runs.
Set fso = CreateObject("Scripting.FileSystemObject")
root = fso.GetParentFolderName(fso.GetParentFolderName(WScript.ScriptFullName))
Set sh = CreateObject("WScript.Shell")
sh.Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & root & "\start-bridge.ps1""", 0, False
