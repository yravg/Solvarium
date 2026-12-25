[CmdletBinding()]
param([Parameter(Mandatory=$true)][ValidateSet('Add','Remove')][string]$Action)
$ErrorActionPreference = 'Stop'
$exe = Join-Path $PSScriptRoot 'Solvarium What-If.exe'
if ($Action -eq 'Add' -and !(Test-Path -LiteralPath $exe -PathType Leaf)) { throw 'Keep the viewer next to this script.' }
$root = [Microsoft.Win32.Registry]::CurrentUser
$line = '"' + $exe + '" "%1"'
foreach ($extension in '.xlsx','.xlsm','.xer','.slv','.csv','.xml','.p6xml') {
    $verb = "Software\Classes\SystemFileAssociations\$extension\shell\SolvariumWhatIf"
    if ($Action -eq 'Add') {
        $key = $root.CreateSubKey($verb)
        try {
            $key.SetValue('MUIVerb','Open with Solvarium What-If')
            $key.SetValue('Icon',('"' + $exe + '",0'))
            $key.SetValue('MultiSelectModel','Single')
            $command = $key.CreateSubKey('command')
            try { $command.SetValue('', $line, [Microsoft.Win32.RegistryValueKind]::String) }
            finally { $command.Dispose() }
        } finally { $key.Dispose() }
    } else {
        $root.DeleteSubKeyTree($verb, $false)
    }
}
Write-Host "Solvarium What-If: $Action completed for the current user."
