<#
.SYNOPSIS
  Solvarium local browser-launcher controller for Windows 10/11.
  Zero Docker, zero Node.js, zero Rust, zero WSL required.
#>
[CmdletBinding()]
param(
  [Parameter(Position = 0)]
  [ValidateSet('start', 'stop', 'status', 'open', 'update', 'uninstall')]
  [string]$Command = 'start',
  [switch]$NoOpen,
  [switch]$Purge
)

$ErrorActionPreference = 'Stop'

$InstallDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ServerExe  = Join-Path $InstallDir 'solvarium-server.exe'
$DistDir    = Join-Path $InstallDir 'dist'
$VersionFile = Join-Path $InstallDir 'VERSION'
$AppVersion = if (Test-Path $VersionFile) { (Get-Content -Raw $VersionFile).Trim() } else { '1.2.0' }

$AppDataRoot = if ($env:SOLVARIUM_HOME) { $env:SOLVARIUM_HOME } else { Join-Path $env:LOCALAPPDATA 'Solvarium' }
$DataDir     = Join-Path $AppDataRoot 'data'
$RuntimeDir  = Join-Path $AppDataRoot 'runtime'
$PidFile     = Join-Path $RuntimeDir 'server.pid'
$PortFile    = Join-Path $RuntimeDir 'server.port'
$LogFile     = Join-Path $RuntimeDir 'server.log'

New-Item -ItemType Directory -Force -Path $DataDir, $RuntimeDir | Out-Null

function Test-Healthz {
  param([int]$Port)
  try {
    $resp = Invoke-WebRequest -Uri "http://127.0.0.1:$Port/healthz" -UseBasicParsing -TimeoutSec 2
    return ($resp.StatusCode -eq 200)
  } catch {
    return $false
  }
}

function Get-RunningState {
  if (-not (Test-Path $PidFile) -or -not (Test-Path $PortFile)) { return $null }
  $savedPid  = (Get-Content -Raw $PidFile).Trim()
  $savedPort = (Get-Content -Raw $PortFile).Trim()
  if ($savedPid -notmatch '^\d+$' -or $savedPort -notmatch '^\d+$') { return $null }
  $proc = Get-Process -Id ([int]$savedPid) -ErrorAction SilentlyContinue
  if (-not $proc) { return $null }
  if (Test-Healthz -Port ([int]$savedPort)) {
    return @{ Pid = [int]$savedPid; Port = [int]$savedPort }
  }
  return $null
}

function Test-PortFree {
  param([int]$Port)
  $listener = $null
  try {
    $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $Port)
    $listener.Start()
    return $true
  } catch {
    return $false
  } finally {
    if ($listener) { $listener.Stop() }
  }
}

function Find-AvailablePort {
  $startPort = 33033
  if ($env:SOLVARIUM_PORT -and ($env:SOLVARIUM_PORT -match '^\d+$')) {
    $requested = [int]$env:SOLVARIUM_PORT
    if (Test-PortFree -Port $requested) { return $requested }
    throw "Requested SOLVARIUM_PORT=$requested is already in use."
  }
  for ($p = $startPort; $p -lt ($startPort + 100); $p++) {
    if (Test-PortFree -Port $p) { return $p }
  }
  throw "Could not find a free local port in range $startPort..$($startPort + 99)."
}

function Open-SolvariumBrowser {
  param([int]$Port)
  if ($NoOpen -or $env:SOLVARIUM_NO_OPEN -eq '1') { return }
  Start-Process "http://127.0.0.1:$Port/"
}

switch ($Command) {
  'start' {
    $running = Get-RunningState
    if ($running) {
      Write-Output "Solvarium is already running at http://127.0.0.1:$($running.Port)/ (PID $($running.Pid))"
      Open-SolvariumBrowser -Port $running.Port
      exit 0
    }

    if (-not (Test-Path $ServerExe)) {
      throw "Missing $ServerExe. Reinstall Solvarium."
    }
    if (-not (Test-Path (Join-Path $DistDir 'index.html'))) {
      throw "Missing $DistDir\index.html. Reinstall Solvarium."
    }

    $port = Find-AvailablePort
    $env:HOST = '127.0.0.1'
    $env:PORT = "$port"
    $env:SCHEDMATE_DATA_DIR = $DataDir
    $env:SOLVARIUM_APP_VERSION = $AppVersion

    $errLog = Join-Path $RuntimeDir 'server.err.log'
    $proc = Start-Process -FilePath $ServerExe `
      -ArgumentList @('--dist', $DistDir) `
      -WorkingDirectory $InstallDir `
      -WindowStyle Hidden `
      -RedirectStandardOutput $LogFile `
      -RedirectStandardError $errLog `
      -PassThru

    Set-Content -Path $PidFile -Value $proc.Id -NoNewline
    Set-Content -Path $PortFile -Value $port -NoNewline

    $ready = $false
    for ($i = 0; $i -lt 80; $i++) {
      if ($proc.HasExited) {
        $errText = if (Test-Path $errLog) { Get-Content -Raw $errLog } else { '' }
        throw "solvarium-server exited early (code $($proc.ExitCode)): $errText"
      }
      if (Test-Healthz -Port $port) {
        $ready = $true
        break
      }
      Start-Sleep -Milliseconds 250
    }

    if (-not $ready) {
      Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
      Remove-Item -Force -ErrorAction SilentlyContinue $PidFile, $PortFile
      throw "Timed out waiting for http://127.0.0.1:$port/healthz"
    }

    Write-Output "Solvarium started at http://127.0.0.1:$port/ (PID $($proc.Id))"
    Open-SolvariumBrowser -Port $port
  }

  'stop' {
    $stopped = $false
    if (Test-Path $PidFile) {
      $savedPid = (Get-Content -Raw $PidFile).Trim()
      if ($savedPid -match '^\d+$') {
        $proc = Get-Process -Id ([int]$savedPid) -ErrorAction SilentlyContinue
        if ($proc) {
          Stop-Process -Id ([int]$savedPid) -Force -ErrorAction SilentlyContinue
          $stopped = $true
        }
      }
      Remove-Item -Force -ErrorAction SilentlyContinue $PidFile, $PortFile
    }
    if ($stopped) {
      Write-Output "Solvarium stopped."
    } else {
      Write-Output "Solvarium is not running."
    }
  }

  'status' {
    $running = Get-RunningState
    if ($running) {
      Write-Output "running http://127.0.0.1:$($running.Port)/ (PID $($running.Pid))"
      exit 0
    }
    Write-Output "stopped"
    exit 1
  }

  'open' {
    $running = Get-RunningState
    if (-not $running) {
      & $PSCommandPath start
      exit $LASTEXITCODE
    }
    Open-SolvariumBrowser -Port $running.Port
  }

  'update' {
    & $PSCommandPath stop
    $script = Invoke-RestMethod -Uri 'https://raw.githubusercontent.com/yravg/Solvarium/main/install.ps1'
    Invoke-Expression $script
  }

  'uninstall' {
    & $PSCommandPath stop
    $uninst = Join-Path $InstallDir 'unins000.exe'
    if (Test-Path $uninst) {
      Start-Process -FilePath $uninst -Wait
      exit 0
    }
    $startMenu = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\Solvarium'
    $desktopLnk = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Solvarium.lnk'
    Remove-Item -Recurse -Force -ErrorAction SilentlyContinue $startMenu, $desktopLnk
    $userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
    if ($userPath) {
      $parts = $userPath -split ';' | Where-Object { $_ -and ($_ -ne $InstallDir) }
      [Environment]::SetEnvironmentVariable('Path', ($parts -join ';'), 'User')
    }
    if ($Purge) {
      Remove-Item -Recurse -Force -ErrorAction SilentlyContinue $DataDir
    }
    Remove-Item -Recurse -Force -ErrorAction SilentlyContinue $RuntimeDir
    Write-Output "Solvarium uninstalled. Local project data kept in: $DataDir (pass -Purge to delete)."
  }
}
