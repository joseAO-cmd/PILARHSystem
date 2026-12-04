[CmdletBinding()]
param(
  [Parameter(Mandatory)][ValidateSet('Api', 'Web', 'Proxy')][string]$Component,
  [Parameter(Mandatory)][string]$StatePath,
  [Parameter(Mandatory)][string]$NodePath,
  [string]$CaddyPath,
  [switch]$HttpPilot,
  [switch]$DirectLan
)

$ErrorActionPreference = 'Stop'
if ($HttpPilot -and $DirectLan) { throw 'Selecciona un solo modo de despliegue.' }
if ($Component -eq 'Proxy' -and (!$CaddyPath -or $DirectLan)) { throw 'El componente Proxy requiere una ruta de Caddy y un modo compatible.' }
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$env:NODE_ENV = 'production'
$logPath = Join-Path $StatePath "logs/$Component.log"
Set-Content -LiteralPath $logPath -Value "Inicio $([DateTime]::UtcNow.ToString('o'))"
try {
  switch ($Component) {
    'Api' {
      $workingDirectory = Join-Path $projectRoot 'apps/api'
      $runtimePath = Join-Path $StatePath 'production.env'
      if ($HttpPilot) {
        $runtimePath = Join-Path $StatePath 'http-pilot.env'
        $env:DCM_HTTP_PILOT = 'true'
        $env:API_HOST = '127.0.0.1'
        $env:API_PORT = '18201'
        $env:API_TRUST_LOOPBACK_PROXY = 'true'
        $env:WEB_ORIGIN = 'http://192.168.0.12:8200'
        $env:AUTH_COOKIE_SECURE = 'false'
      }
      if ($DirectLan) {
        $runtimePath = Join-Path $StatePath 'lan.env'
        $env:DCM_HTTP_PILOT = 'true'
        $env:API_HOST = '127.0.0.1'
        $env:API_PORT = '8101'
        $env:API_TRUST_LOOPBACK_PROXY = 'false'
        $env:WEB_ORIGIN = 'http://192.168.0.12:8100'
        $env:AUTH_COOKIE_SECURE = 'false'
      }
      $executable = $NodePath
      $arguments = @("--env-file=$runtimePath", 'dist/main.js')
    }
    'Web' {
      $workingDirectory = Join-Path $projectRoot 'apps/web/.next/standalone/apps/web'
      $env:HOSTNAME = if ($DirectLan) { '192.168.0.12' } else { '127.0.0.1' }
      $env:PORT = if ($HttpPilot) { '18200' } else { '8100' }
      $executable = $NodePath
      $arguments = @('server.js')
    }
    'Proxy' {
      $workingDirectory = $StatePath
      $env:XDG_DATA_HOME = Join-Path $StatePath 'proxy-data'
      $env:XDG_CONFIG_HOME = $env:XDG_DATA_HOME
      $executable = $CaddyPath
      $caddyFile = if ($HttpPilot) { 'Caddyfile.http' } else { 'Caddyfile' }
      $arguments = @('run', '--config', (Join-Path $PSScriptRoot $caddyFile), '--adapter', 'caddyfile')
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
