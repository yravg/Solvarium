<#
.SYNOPSIS
  One-line installer for Solvarium on Windows 10 and 11.
  Zero Docker, zero Node.js, zero Rust, zero Git, zero WSL, zero admin UAC required.

.EXAMPLE
  irm https://raw.githubusercontent.com/yravg/Solvarium/main/install.ps1 | iex
#>
[CmdletBinding()]
param(
  [string]$Version = 'latest',
  [string]$InstallDir = (Join-Path $env:LOCALAPPDATA 'Solvarium'),
  [switch]$NoLaunch,
  [switch]$NoDesktopShortcut
)

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$Repo = 'yravg/Solvarium'
$AssetName = 'Solvarium-Windows-Portable.zip'
$BaseUrl = if ($Version -eq 'latest') {
  "https://github.com/$Repo/releases/latest/download"
} else {
  $tag = if ($Version.StartsWith('v')) { $Version } else { "v$Version" }
  "https://github.com/$Repo/releases/download/$tag"
}

$ZipUrl  = "$BaseUrl/$AssetName"
$SumsUrl = "$BaseUrl/SHA256SUMS.txt"

$TempDir = Join-Path ([System.IO.Path]::GetTempPath()) ("solvarium-install-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Force -Path $TempDir | Out-Null

try {
  Write-Host "Installing Solvarium ($Version) to $InstallDir ..." -ForegroundColor Cyan

  $ZipPath  = Join-Path $TempDir $AssetName
  $SumsPath = Join-Path $TempDir 'SHA256SUMS.txt'

  Write-Host "Downloading $ZipUrl ..."
  Invoke-WebRequest -Uri $ZipUrl -OutFile $ZipPath -UseBasicParsing
  Invoke-WebRequest -Uri $SumsUrl -OutFile $SumsPath -UseBasicParsing

  $expectedLine = Get-Content $SumsPath | Where-Object { $_ -match "\s+\*?$([regex]::Escape($AssetName))$" } | Select-Object -First 1
  if (-not $expectedLine) {
    throw "Could not find $AssetName in SHA256SUMS.txt"
  }
  $expectedHash = ($expectedLine.Trim() -split '\s+')[0].ToLowerInvariant()
  $actualHash = (Get-FileHash -Path $ZipPath -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($actualHash -ne $expectedHash) {
    throw "SHA-256 verification failed for $AssetName (expected $expectedHash, got $actualHash)"
  }
  Write-Host "SHA-256 verified: $actualHash" -ForegroundColor Green

  $existingCtl = Join-Path $InstallDir 'solvarium-ctl.ps1'
  if (Test-Path $existingCtl) {
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $existingCtl stop | Out-Null
  }

  $ExtractDir = Join-Path $TempDir 'unpacked'
  Expand-Archive -Path $ZipPath -DestinationPath $ExtractDir -Force

  New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
  $SourceRoot = $ExtractDir
  if (-not (Test-Path (Join-Path $SourceRoot 'solvarium-server.exe'))) {
    $sub = Get-ChildItem -Path $ExtractDir -Directory | Select-Object -First 1
    if ($sub -and (Test-Path (Join-Path $sub.FullName 'solvarium-server.exe'))) {
      $SourceRoot = $sub.FullName
    }
  }

  Copy-Item -Path (Join-Path $SourceRoot '*') -Destination $InstallDir -Recurse -Force

  # Add to User PATH if not already present
  $userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
  if (-not $userPath) { $userPath = '' }
  $pathEntries = $userPath -split ';' | Where-Object { $_ }
  if ($pathEntries -notcontains $InstallDir) {
    $newPath = ($pathEntries + $InstallDir) -join ';'
    [Environment]::SetEnvironmentVariable('Path', $newPath, 'User')
    $env:Path = "$InstallDir;$env:Path"
  }

  # Create Start Menu & optional Desktop shortcuts
  $wsh = New-Object -ComObject WScript.Shell
  $startMenuDir = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\Solvarium'
  New-Item -ItemType Directory -Force -Path $startMenuDir | Out-Null
  $iconPath = Join-Path $InstallDir 'solvarium.ico'

  $startLnk = $wsh.CreateShortcut((Join-Path $startMenuDir 'Solvarium.lnk'))
  $startLnk.TargetPath = 'powershell.exe'
  $startLnk.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$InstallDir\solvarium-ctl.ps1`" start"
  $startLnk.WorkingDirectory = $InstallDir
  $startLnk.Description = 'Launch Solvarium in your browser'
  if (Test-Path $iconPath) { $startLnk.IconLocation = $iconPath }
  $startLnk.Save()

  $stopLnk = $wsh.CreateShortcut((Join-Path $startMenuDir 'Stop Solvarium.lnk'))
  $stopLnk.TargetPath = 'powershell.exe'
  $stopLnk.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$InstallDir\solvarium-ctl.ps1`" stop"
  $stopLnk.WorkingDirectory = $InstallDir
  $stopLnk.Description = 'Stop the local Solvarium server'
  if (Test-Path $iconPath) { $stopLnk.IconLocation = $iconPath }
  $stopLnk.Save()

  if (-not $NoDesktopShortcut) {
    $deskLnk = $wsh.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) 'Solvarium.lnk'))
    $deskLnk.TargetPath = 'powershell.exe'
    $deskLnk.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$InstallDir\solvarium-ctl.ps1`" start"
    $deskLnk.WorkingDirectory = $InstallDir
    $deskLnk.Description = 'Launch Solvarium in your browser'
    if (Test-Path $iconPath) { $deskLnk.IconLocation = $iconPath }
    $deskLnk.Save()
  }

  Write-Host ""
  Write-Host "Solvarium installed to $InstallDir" -ForegroundColor Green
  Write-Host "CLI commands (in a new terminal): solvarium start | stop | status | update | uninstall"

  if (-not $NoLaunch) {
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $InstallDir 'solvarium-ctl.ps1') start
  }
} finally {
  Remove-Item -Recurse -Force -ErrorAction SilentlyContinue $TempDir
}
