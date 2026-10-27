@echo off
setlocal EnableExtensions

rem 33033 = dev server, 33034 = accounts API (start.bat starts both)
for %%P in (33033 33034) do call :stop %%P
endlocal
exit /b 0

:stop
set "PORT=%1"
echo Stopping Solvarium on port %PORT%...

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$conns = @(Get-NetTCPConnection -LocalPort %PORT% -State Listen -ErrorAction SilentlyContinue); if (-not $conns.Count) { Write-Host 'No process was listening on port %PORT%.'; exit 0 }; $pids = $conns.OwningProcess | Select-Object -Unique; foreach ($procId in $pids) { Write-Host \"Killing PID $procId\"; Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue }; Write-Host 'Stopped.'"
exit /b 0
