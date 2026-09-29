@echo off
setlocal EnableExtensions
set "PORT=33033"

echo Stopping AIRL Scheduling Engine on port %PORT%...

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$conns = @(Get-NetTCPConnection -LocalPort %PORT% -State Listen -ErrorAction SilentlyContinue); if (-not $conns.Count) { Write-Host 'No process was listening on port %PORT%.'; exit 0 }; $pids = $conns.OwningProcess | Select-Object -Unique; foreach ($procId in $pids) { Write-Host \"Killing PID $procId\"; Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue }; Write-Host 'Stopped.'"

endlocal
