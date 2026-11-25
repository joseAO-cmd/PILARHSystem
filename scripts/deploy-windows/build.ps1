[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
Push-Location $projectRoot
try {
  $env:WEB_ORIGIN = 'https://192.168.0.12:8200'
  $env:INTERNAL_API_URL = 'http://127.0.0.1:8101'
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
}
