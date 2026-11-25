#Requires -RunAsAdministrator
[CmdletBinding(SupportsShouldProcess)]
param(
  [Parameter(Mandatory)][string]$CaddyPath,
  [Parameter(Mandatory)][string]$LanSubnet,
  [string]$PostgresService = 'postgresql-x64-18'
)

$ErrorActionPreference = 'Stop'
$StatePath = (Resolve-Path -LiteralPath 'C:\ProgramData\MonitoreoPILARH').Path
$CaddyPath = (Resolve-Path -LiteralPath $CaddyPath).Path
$nodePath = (Get-Command node.exe -CommandType Application).Source
$runner = Join-Path $PSScriptRoot 'start.ps1'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$stateFiles = 'production.env', 'tls/cert.pem', 'tls/key.pem'
$projectFiles = 'apps/api/dist/main.js', 'apps/web/.next/standalone/apps/web/server.js'
foreach ($file in $stateFiles) {
  if (-not (Test-Path -LiteralPath (Join-Path $StatePath $file) -PathType Leaf)) { throw "Falta $file en $StatePath." }
}
foreach ($file in $projectFiles) {
  if (-not (Test-Path -LiteralPath (Join-Path $projectRoot $file) -PathType Leaf)) { throw "Falta $file. Compila primero." }
}
if (Test-Path -LiteralPath (Join-Path $projectRoot 'apps/api/.env')) {
  throw 'Retira apps/api/.env antes de instalar; la configuracion se carga desde production.env.'
}
if (-not (Get-NetIPAddress -AddressFamily IPv4 -IPAddress '192.168.0.12' -ErrorAction SilentlyContinue)) {
  throw 'Este equipo no tiene asignada la IP 192.168.0.12.'
}
Get-Service -Name $PostgresService | Out-Null
$subnetAddress = $null
if ($LanSubnet -notmatch '^(\d{1,3}(?:\.\d{1,3}){3})/([1-9]|[12]\d|3[0-2])$' -or
    -not [Net.IPAddress]::TryParse($Matches[1], [ref]$subnetAddress)) {
  throw 'Indica la subred IPv4 real en formato CIDR.'
}

if (-not $PSCmdlet.ShouldProcess('MonitoreoPILARH', 'Registrar inicio automatico y acceso LAN por TLS')) { return }

& $CaddyPath validate --config (Join-Path $PSScriptRoot 'Caddyfile') --adapter caddyfile
if ($LASTEXITCODE -ne 0) { throw 'La validacion de Caddy fallo.' }
Set-Service -Name $PostgresService -StartupType Automatic
Start-Service -Name $PostgresService
$trigger = New-ScheduledTaskTrigger -AtStartup
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew `
  -RestartCount 99 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero) `
  -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
$principal = New-ScheduledTaskPrincipal -UserId 'S-1-5-19' -LogonType ServiceAccount -RunLevel Limited
$powershell = Join-Path $env:SystemRoot 'System32/WindowsPowerShell/v1.0/powershell.exe'
$names = foreach ($component in 'Api', 'Web', 'Proxy') {
  $taskArguments = '-NoProfile -NonInteractive -File "{0}" -Component {1} -StatePath "{2}" -NodePath "{3}" -CaddyPath "{4}"' `
    -f $runner, $component, $StatePath, $nodePath, $CaddyPath
  $action = New-ScheduledTaskAction -Execute $powershell -Argument $taskArguments -WorkingDirectory $projectRoot
  $taskName = "MonitoreoPILARH-$component"
  Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
  $taskName
}
$ruleName = 'MonitoreoPILARH-HTTPS-8200'
if (Get-NetFirewallRule -Name $ruleName -ErrorAction SilentlyContinue) {
  Set-NetFirewallRule -Name $ruleName -Enabled True -Profile Domain,Private -Direction Inbound -Action Allow `
    -Protocol TCP -LocalAddress 192.168.0.12 -LocalPort 8200 -RemoteAddress $LanSubnet -Program $CaddyPath
} else {
  New-NetFirewallRule -Name $ruleName -DisplayName $ruleName -Profile Domain,Private -Direction Inbound -Action Allow `
    -Protocol TCP -LocalAddress 192.168.0.12 -LocalPort 8200 -RemoteAddress $LanSubnet -Program $CaddyPath | Out-Null
}
$names | ForEach-Object { Start-ScheduledTask -TaskName $_ }
