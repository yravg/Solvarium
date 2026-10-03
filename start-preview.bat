@echo off
setlocal
cd /d "%~dp0"
rem Production-style run on this PC: the built app (npm run build) served by vite preview, or, when Docker
rem Desktop is running, the same image the VPS runs. start.bat is the development server with hot reload.
rem http://localhost:33033   Ctrl+C stops it (Docker: run  docker compose -p schedmate-local down  afterwards).

set "PORT=33033"

where docker >nul 2>&1
if not errorlevel 1 (
  docker info >nul 2>&1
  if not errorlevel 1 (
    set "HTTP_PORT=%PORT%"
    set "COMMIT=dev"
    for /f %%i in ('git rev-parse HEAD 2^>nul') do set "COMMIT=%%i"
    echo.
    echo SchedMate with Docker: http://localhost:%PORT%
    echo.
    start "" "http://localhost:%PORT%"
    docker compose --env-file "%~dp0deploy\local.env" -f "%~dp0deploy\docker-compose.yml" up --build
    goto :eof
  )
)

where node >nul 2>&1
if errorlevel 1 (
  echo Neither Docker nor Node.js is available.
  echo Install Node.js from https://nodejs.org, or open airl-engine-singlefile.html with a double-click.
  pause
  exit /b 1
)

cd /d "%~dp0app"
if not exist "node_modules\.bin\vite.cmd" (
  echo Installing dependencies ^(first run^)...
  call npm ci
  if errorlevel 1 (
    echo npm ci failed.
    pause
    exit /b 1
  )
)
echo Building...
call npm run build
if errorlevel 1 (
  echo build failed.
  pause
  exit /b 1
)
echo.
echo SchedMate ^(built app^): http://localhost:%PORT%
echo Press Ctrl+C in this window to stop, or run stop.bat
echo.
start "" "http://localhost:%PORT%"
call npm run preview -- --port %PORT% --strictPort
endlocal
