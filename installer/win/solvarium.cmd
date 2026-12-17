@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0solvarium-ctl.ps1" %*
endlocal
