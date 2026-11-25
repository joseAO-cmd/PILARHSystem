[CmdletBinding()]
param(
  [Parameter(Mandatory)][string]$Destination
)

$ErrorActionPreference = 'Stop'
function Assert-ExitCode([string]$Operation) {
  if ($LASTEXITCODE -ne 0) { throw "$Operation fallo (codigo $LASTEXITCODE)." }
}

$destinationPath = (New-Item -ItemType Directory -Path $Destination -Force).FullName
$stamp = (Get-Date).ToUniversalTime().ToString('yyyyMMddTHHmmssZ')
$targets = @(
  @{ Area = 'CADE'; Db = 'datacomprehensivemonitoring_dev'; User = 'dcm_dev' },
  @{ Area = 'PSDEL'; Db = 'dcm_psdel_dev'; User = 'dcm_psdel_dev' }
)
$artifacts = foreach ($target in $targets) {
  $remoteFile = "/tmp/pilarh-$($target.Area)-$([Guid]::NewGuid().ToString('N')).dump"
  $dump = Join-Path $destinationPath "$($target.Area)-$stamp.dump"
  $partial = "$dump.partial"
  if ((Test-Path -LiteralPath $dump) -or (Test-Path -LiteralPath $partial)) {
    throw "Ya existe el respaldo $dump."
  }
  try {
    docker exec $target.Area sh -ec 'umask 077; pg_dump -U "$1" -d "$2" --format=custom --file="$3"' sh $target.User $target.Db $remoteFile
    Assert-ExitCode "pg_dump de $($target.Area)"
    docker exec $target.Area pg_restore --list $remoteFile | Out-Null
    Assert-ExitCode "Validacion del respaldo de $($target.Area)"
    docker cp "$($target.Area):$remoteFile" $partial
    Assert-ExitCode "Copia del respaldo de $($target.Area)"
    if ((Get-Item -LiteralPath $partial).Length -le 0) { throw "El respaldo de $($target.Area) esta vacio." }
    Move-Item -LiteralPath $partial -Destination $dump
    Get-FileHash -LiteralPath $dump -Algorithm SHA256
  } finally {
    docker exec $target.Area rm -f -- $remoteFile 2>$null
    if (Test-Path -LiteralPath $partial) { Remove-Item -LiteralPath $partial }
  }
}
$artifacts | Select-Object Hash,@{Name='File'; Expression={ Split-Path -Leaf $_.Path }} |
  Export-Csv -LiteralPath (Join-Path $destinationPath "SHA256-$stamp.csv") -NoTypeInformation
$artifacts
