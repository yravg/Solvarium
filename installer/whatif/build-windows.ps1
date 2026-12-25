[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$Dist,[Parameter(Mandatory=$true)][string]$Out)
$ErrorActionPreference = 'Stop'
$source = (Resolve-Path -LiteralPath $Dist).ProviderPath
$outputRoot = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Out)
$destination = Join-Path $outputRoot 'Solvarium What-If'
if (Test-Path -LiteralPath $destination) { throw 'Choose a fresh output directory.' }
$beforeDist = $env:SOLVARIUM_WHATIF_DIST
$beforeFlags = $env:RUSTFLAGS
$target = 'x86_64-pc-windows-msvc'
try {
    $env:SOLVARIUM_WHATIF_DIST = $source
    $env:RUSTFLAGS = '-C target-feature=+crt-static -C link-arg=/DEBUG:NONE'
    $build = Join-Path $PSScriptRoot 'target'
    if ($env:CARGO_TARGET_DIR) { $build = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($env:CARGO_TARGET_DIR) }
    & cargo build --release --locked --target $target --manifest-path (Join-Path $PSScriptRoot 'Cargo.toml') --target-dir $build
    if ($LASTEXITCODE -ne 0) { throw 'Viewer build failed.' }
    [System.IO.Directory]::CreateDirectory($destination) | Out-Null
    Copy-Item -LiteralPath (Join-Path $build "$target\release\solv-whatif.exe") -Destination (Join-Path $destination 'Solvarium What-If.exe')
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'Explorer.ps1') -Destination $destination
    Write-Host 'Built Solvarium What-If. Explorer menu not installed.'
} finally {
    $env:SOLVARIUM_WHATIF_DIST = $beforeDist
    $env:RUSTFLAGS = $beforeFlags
}
