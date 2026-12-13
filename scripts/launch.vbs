Option Explicit
Dim fso, shell, root, executable, command, scriptPath, arguments
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
root = fso.GetParentFolderName(fso.GetParentFolderName(WScript.ScriptFullName))
executable = fso.BuildPath(root, "runtime\node.exe")
If Not fso.FileExists(executable) Then
  MsgBox "Missing runtime\node.exe. Please keep the entire folder together.", 16, "MSPM0 Learning"
  WScript.Quit 1
End If
scriptPath = fso.BuildPath(root, "server.mjs")
arguments = " --open"
If WScript.Arguments.Count > 0 Then
  If WScript.Arguments(0) = "stop" Then
    scriptPath = fso.BuildPath(root, "scripts\stop.mjs")
    arguments = ""
  End If
End If
command = Chr(34) & executable & Chr(34) & " " & Chr(34) & scriptPath & Chr(34) & arguments
shell.Run command, 0, False
