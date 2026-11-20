[CmdletBinding()]
param([switch]$BuildOnly, [switch]$DatabasesAlreadyRunning, [switch]$InitializeGeneralAdmin, [switch]$MigratePsdelOnly)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$apiDirectory = Join-Path $root "apps/api"
$webDirectory = Join-Path $root "apps/web"
$next = Join-Path $root "node_modules/next/dist/bin/next"
$pilotAddress = "192.168.20.31"
$pilotPort = 8100
$apiPort = 8101
$pilotOrigin = "http://${pilotAddress}:$pilotPort"

function Invoke-Checked {
    param([string]$Program, [string[]]$Arguments)
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Falló $Program (código $LASTEXITCODE)." }
}

function Update-PsdelPilotSchema {
    $checkTarget = @'
for (const key of ['PSDEL_DATABASE_URL', 'PSDEL_MIGRATION_DATABASE_URL']) {
    let target;
    try { target = new URL(process.env[key]); } catch {}
    if (!target || !['postgres:', 'postgresql:'].includes(target.protocol) ||
        !['127.0.0.1', 'localhost'].includes(target.hostname) ||
        target.port !== '5435' || target.pathname !== '/dcm_psdel_dev' ||
        (target.searchParams.get('schema') ?? 'public') !== 'public') {
        console.error(key + ' debe apuntar a la base local PSDEL del piloto en el puerto 5435.');
        process.exit(1);
    }
}
'@
    $checkTarget | & node.exe --env-file=apps/api/.env -
    if ($LASTEXITCODE -ne 0) { throw "Verifica la configuración de PSDEL del piloto." }
    Invoke-Checked "docker" @("exec", "PSDEL", "pg_isready", "-U", "dcm_psdel_dev", "-d", "dcm_psdel_dev")

    $backupDirectory = Join-Path $root "Backups"
    New-Item -ItemType Directory -Path $backupDirectory -Force | Out-Null
    $stamp = Get-Date -Format "yyyyMMdd-HHmmss-ffff"
    $backupName = "psdel-antes-de-migrar-$stamp.dump"
    $containerBackup = "/tmp/$backupName"
    $backupPath = Join-Path $backupDirectory $backupName

    Invoke-Checked "docker" @("exec", "-e", "DCM_BACKUP_PATH=$containerBackup", "PSDEL", "sh", "-ec", 'umask 077; pg_dump -U dcm_psdel_dev -d dcm_psdel_dev -Fc -f "$DCM_BACKUP_PATH"')
    Invoke-Checked "docker" @("exec", "PSDEL", "pg_restore", "--list", $containerBackup) | Out-Null
    Invoke-Checked "docker" @("cp", "PSDEL:${containerBackup}", $backupPath)
    Invoke-Checked "docker" @("exec", "PSDEL", "rm", "--", $containerBackup)
    Write-Host "Respaldo PSDEL guardado en $backupPath"

    Invoke-Checked "npm.cmd" @("run", "prisma:migrate:psdel:deploy", "--workspace=@dcm/api")
    Write-Host "Esquema de PSDEL actualizado."
}

function Wait-ForEndpoint {
    param([string]$Uri, [System.Diagnostics.Process]$Process, [int]$ExpectedStatus = 200)
    Add-Type -AssemblyName System.Net.Http
    $handler = [System.Net.Http.HttpClientHandler]::new()
    $handler.UseProxy = $false
    $handler.AllowAutoRedirect = $false
    $client = [System.Net.Http.HttpClient]::new($handler)
    $client.Timeout = [TimeSpan]::FromSeconds(2)
    try {
        for ($attempt = 0; $attempt -lt 30; $attempt++) {
            if ($Process.HasExited) { throw "El servicio terminó con código $($Process.ExitCode) antes de responder en $Uri." }
            try {
                $response = $client.GetAsync($Uri).GetAwaiter().GetResult()
                try {
                    $status = [int]$response.StatusCode
                    if ($status -eq $ExpectedStatus) { return }
                    $lastResult = "HTTP $status"
                } finally {
                    $response.Dispose()
                }
            } catch {
                $lastResult = $_.Exception.GetBaseException().Message
            }
            Start-Sleep -Seconds 1
        }
        throw "El servicio no respondió con HTTP $ExpectedStatus en $Uri. Último resultado: $lastResult"
    } finally {
        $client.Dispose()
    }
}

$pilotEnvironment = @{
    DCM_LAN_PILOT = "1"
    NEXT_PUBLIC_API_URL = "/api"
    INTERNAL_API_URL = "http://127.0.0.1:$apiPort"
    WEB_ORIGIN = $pilotOrigin
}
$previousEnvironment = @{}
foreach ($key in ($pilotEnvironment.Keys + @("NODE_ENV", "API_HOST", "API_PORT", "AUTH_COOKIE_SECURE"))) {
    $previousEnvironment[$key] = [Environment]::GetEnvironmentVariable($key, "Process")
}

$api = $null
$web = $null
Push-Location $root
try {
    if ($MigratePsdelOnly) {
        Update-PsdelPilotSchema
        return
    }

    foreach ($key in $pilotEnvironment.Keys) {
        [Environment]::SetEnvironmentVariable($key, $pilotEnvironment[$key], "Process")
    }

    Invoke-Checked "npm.cmd" @("run", "build:api")
    $env:NODE_ENV = "production"
    Push-Location $webDirectory
    try {
        Invoke-Checked "node.exe" @($next, "build", "--webpack")
    } finally {
        Pop-Location
    }
    if ($BuildOnly) { return }

    # Start the existing database containers and keep their current data volumes.
    if (!$DatabasesAlreadyRunning) {
        Invoke-Checked "docker" @("compose", "--env-file", "apps/api/.env", "-f", "docker-compose.dev.yml", "start", "--wait", "postgres", "postgres-psdel")
    }

    if ($InitializeGeneralAdmin) {
        $backupDirectory = Join-Path $root "Backups"
        New-Item -ItemType Directory -Path $backupDirectory -Force | Out-Null
        $stamp = Get-Date -Format "yyyyMMdd-HHmmss-ffff"
        $backupName = "cade-antes-de-administrador-general-$stamp.dump"
        $containerBackup = "/tmp/$backupName"
        Invoke-Checked "docker" @("exec", "-e", "DCM_BACKUP_PATH=$containerBackup", "CADE", "sh", "-ec", 'umask 077; pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -f "$DCM_BACKUP_PATH"')
        Invoke-Checked "docker" @("exec", "CADE", "pg_restore", "--list", $containerBackup) | Out-Null
        Invoke-Checked "docker" @("cp", "CADE:$containerBackup", (Join-Path $backupDirectory $backupName))
        Invoke-Checked "docker" @("exec", "CADE", "rm", "--", $containerBackup)
        Invoke-Checked "npm.cmd" @("run", "prisma:migrate:deploy", "--workspace=@dcm/api")
        Invoke-Checked "npm.cmd" @("run", "admins:initialize:general", "--workspace=@dcm/api")
    }

    $env:NODE_ENV = "development"
    $env:API_HOST = "127.0.0.1"
    $env:API_PORT = "$apiPort"
    $env:AUTH_COOKIE_SECURE = "false"
    $api = Start-Process -FilePath "node.exe" -ArgumentList @("dist/main.js") -WorkingDirectory $apiDirectory -WindowStyle Hidden -PassThru
    Wait-ForEndpoint -Uri "http://127.0.0.1:$apiPort/api/status" -Process $api

    $env:NODE_ENV = "production"
    $web = Start-Process -FilePath "node.exe" -ArgumentList @("`"$next`"", "start", "--hostname", $pilotAddress, "--port", "$pilotPort") -WorkingDirectory $webDirectory -WindowStyle Hidden -PassThru
    Wait-ForEndpoint -Uri "$pilotOrigin/login" -Process $web
    Wait-ForEndpoint -Uri "$pilotOrigin/api/status" -Process $web
    Write-Host "Prueba activa en $pilotOrigin. Pulsa Ctrl+C para detener la web y la API."
    while (!$api.HasExited -and !$web.HasExited) {
        Start-Sleep -Seconds 2
    }
    throw "Uno de los servicios de la prueba se detuvo."
} finally {
    foreach ($service in @($web, $api)) {
        if ($service -and !$service.HasExited) { Stop-Process -Id $service.Id }
    }
    foreach ($key in $previousEnvironment.Keys) {
        [Environment]::SetEnvironmentVariable($key, $previousEnvironment[$key], "Process")
    }
    Pop-Location
}
