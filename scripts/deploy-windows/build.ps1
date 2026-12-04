[CmdletBinding()]
param([switch]$HttpPilot, [switch]$DirectLan)

$ErrorActionPreference = 'Stop'
if ($HttpPilot -and $DirectLan) { throw 'Selecciona un solo modo de despliegue.' }
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$previousEnvironment = @{}
foreach ($name in 'WEB_ORIGIN', 'INTERNAL_API_URL', 'NEXT_PUBLIC_API_URL', 'DCM_LAN_PILOT', 'DATABASE_URL', 'PSDEL_MIGRATION_DATABASE_URL') {
  $previousEnvironment[$name] = [Environment]::GetEnvironmentVariable($name, 'Process')
}
Push-Location $projectRoot
try {
  $env:WEB_ORIGIN = if ($DirectLan) { 'http://192.168.0.12:8100' } elseif ($HttpPilot) { 'http://192.168.0.12:8200' } else { 'https://192.168.0.12:8200' }
  $env:INTERNAL_API_URL = if ($HttpPilot) { 'http://127.0.0.1:18201' } else { 'http://127.0.0.1:8101' }
  $env:NEXT_PUBLIC_API_URL = '/api'
  $env:DCM_LAN_PILOT = '0'
  # Prisma validates datasource configuration when generating clients without connecting.
  $env:DATABASE_URL = 'postgresql://unused@127.0.0.1:5432/unused'
  $env:PSDEL_MIGRATION_DATABASE_URL = $env:DATABASE_URL
  foreach ($command in @(
    @{ Arguments = @('ci') },
    @{ Arguments = @('run', 'prisma:generate', '--workspace=@dcm/api') },
    @{ Arguments = @('run', 'prisma:generate:psdel', '--workspace=@dcm/api') },
    @{ Arguments = @('run', 'build:api') },
    @{ Arguments = @('run', 'build:web') }
  )) {
    $npmArguments = $command.Arguments
    & npm.cmd @npmArguments
    if ($LASTEXITCODE -ne 0) { throw "npm $($npmArguments -join ' ') fallo." }
  }
  $nextPath = Join-Path $projectRoot 'apps/web/.next'
  $standalone = Join-Path $nextPath 'standalone/apps/web'
  if (-not (Test-Path -LiteralPath (Join-Path $standalone 'server.js') -PathType Leaf)) {
    throw 'Next.js no genero el servidor standalone.'
  }
  foreach ($directory in @(
    @{ Source = (Join-Path $nextPath 'static'); Target = (Join-Path $standalone '.next/static') },
    @{ Source = (Join-Path $projectRoot 'apps/web/public'); Target = (Join-Path $standalone 'public') }
  )) {
    New-Item -ItemType Directory -Path $directory.Target -Force | Out-Null
    Get-ChildItem -LiteralPath $directory.Source -Force | Copy-Item -Destination $directory.Target -Recurse -Force
  }
} finally {
  Pop-Location
  foreach ($name in $previousEnvironment.Keys) {
    $previousValue = $previousEnvironment[$name]
    if ($null -eq $previousValue) {
      Remove-Item -LiteralPath "Env:$name" -ErrorAction SilentlyContinue
    } else {
      [Environment]::SetEnvironmentVariable($name, $previousValue, 'Process')
    }
  }
}
