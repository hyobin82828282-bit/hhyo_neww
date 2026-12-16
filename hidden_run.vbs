' Runs a .bat with its window hidden (used by the scheduled tasks)
' Usage: wscript //B hidden_run.vbs "<path to bat>" <args>
Set sh = CreateObject("WScript.Shell")
cmd = "cmd /c """ & WScript.Arguments(0) & """"
For i = 1 To WScript.Arguments.Count - 1
    cmd = cmd & " " & WScript.Arguments(i)
Next
sh.Run cmd, 0, True
