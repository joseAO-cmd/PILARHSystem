[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"
$container = "CADE"
$database = "datacomprehensivemonitoring_dev"
$role = "dcm_dev"
$backupDirectory = Join-Path (Split-Path -Parent $PSScriptRoot) "Backups"
$stamp = Get-Date -Format "yyyyMMdd-HHmmss-ffff"
$containerBackup = "/tmp/cade-antes-de-reasignar-$stamp.dump"
$localBackup = Join-Path $backupDirectory "cade-antes-de-reasignar-$stamp.dump"

function Invoke-Docker {
    & docker @args
    if ($LASTEXITCODE -ne 0) { throw "Docker devolvio el codigo $LASTEXITCODE." }
}

New-Item -ItemType Directory -Path $backupDirectory -Force | Out-Null
Invoke-Docker exec $container pg_dump -U $role -d $database -Fc -f $containerBackup
Invoke-Docker exec $container pg_restore --list $containerBackup | Out-Null
Invoke-Docker cp "${container}:$containerBackup" $localBackup
Invoke-Docker exec $container rm -- $containerBackup
Write-Host "Respaldo previo guardado en $localBackup"

Get-Content -LiteralPath (Join-Path $PSScriptRoot "cade-reassign-ownership.sql") -Raw -Encoding utf8 |
    & docker exec -i $container psql -X -v ON_ERROR_STOP=1 -U $role -d $database
if ($LASTEXITCODE -ne 0) { throw "PostgreSQL devolvio el codigo $LASTEXITCODE." }
