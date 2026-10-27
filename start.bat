@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>&1
if errorlevel 1 (
  echo Node.js is not installed or not on PATH.
  echo Install from https://nodejs.org and try again.
  pause
  exit /b 1
)

where npm >nul 2>&1
if errorlevel 1 (
  echo npm is not available. Reinstall Node.js from https://nodejs.org
  pause
  exit /b 1
)

cd /d "%~dp0app"
if not exist "node_modules\.bin\vite.cmd" (
  echo Installing dependencies ^(first run^)...
  call npm install
  if errorlevel 1 (
    echo npm install failed.
    pause
    exit /b 1
  )
)

echo.
echo Solvarium - Scheduling ^& Planning Intelligence
echo Open: http://localhost:33033
echo Press Ctrl+C in this window to stop, or run stop.bat
echo.

rem accounts API for the login page (docs/roadmap/login-page.md); app\api.local.env picks the database
start "Solvarium API" /min cmd /c "npm run api"
start "" "http://localhost:33033"
call npm run dev
endlocal
