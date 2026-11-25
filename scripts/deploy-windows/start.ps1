[CmdletBinding()]
param(
  [Parameter(Mandatory)][ValidateSet('Api', 'Web', 'Proxy')][string]$Component,
  [Parameter(Mandatory)][string]$StatePath,
  [Parameter(Mandatory)][string]$NodePath,
  [Parameter(Mandatory)][string]$CaddyPath
)

$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$env:NODE_ENV = 'production'
$logPath = Join-Path $StatePath "logs/$Component.log"
Set-Content -LiteralPath $logPath -Value "Inicio $([DateTime]::UtcNow.ToString('o'))"
try {
  switch ($Component) {
    'Api' {
      $workingDirectory = Join-Path $projectRoot 'apps/api'
      $runtimePath = Join-Path $StatePath 'production.env'
      $executable = $NodePath
      $arguments = @("--env-file=$runtimePath", 'dist/main.js')
    }
    'Web' {
      $workingDirectory = Join-Path $projectRoot 'apps/web/.next/standalone/apps/web'
      $env:HOSTNAME = '127.0.0.1'
      $env:PORT = '8100'
      $executable = $NodePath
      $arguments = @('server.js')
    }
    'Proxy' {
      $workingDirectory = $StatePath
      $env:XDG_DATA_HOME = Join-Path $StatePath 'proxy-data'
      $env:XDG_CONFIG_HOME = $env:XDG_DATA_HOME
      $executable = $CaddyPath
      $arguments = @('run', '--config', (Join-Path $PSScriptRoot 'Caddyfile'), '--adapter', 'caddyfile')
    }
  }
  Set-Location -LiteralPath $workingDirectory
  # PowerShell 5.1 can represent native stderr as non-terminating error records.
  $ErrorActionPreference = 'Continue'
  & $executable @arguments *>> $logPath
  # A server should not exit while its task is running.
  Add-Content -LiteralPath $logPath -Value "Proceso detenido (codigo $LASTEXITCODE)."
} catch {
  Add-Content -LiteralPath $logPath -Value "Error al iniciar $Component."
}
exit 1
