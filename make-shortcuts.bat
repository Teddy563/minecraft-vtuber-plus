@echo off
rem Adds "Minecraft VTuber Plus" to the desktop and the Start menu. It opens start.bat with its
rem console minimized, so you only see the app window. Run it again if you move this folder.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$w = New-Object -ComObject WScript.Shell; $dir = (Get-Location).Path;" ^
  "foreach ($p in @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs'))) {" ^
  "  $s = $w.CreateShortcut((Join-Path $p 'Minecraft VTuber Plus.lnk'));" ^
  "  $s.TargetPath = Join-Path $dir 'start.bat'; $s.WorkingDirectory = $dir;" ^
  "  $s.IconLocation = (Join-Path $dir 'app.ico') + ',0'; $s.WindowStyle = 7;" ^
  "  $s.Description = 'Minecraft VTuber Plus'; $s.Save() }"
echo Shortcuts added: Desktop and Start menu ^> Minecraft VTuber Plus
pause
