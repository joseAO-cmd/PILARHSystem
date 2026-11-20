# Guía de operación local

## Periodo de prueba en la red 192.168.20.0/25

La prueba usa las bases locales existentes de CADE y PSDEL y publica sólo la web en `http://192.168.20.31:8200`. La API permanece en `127.0.0.1:8101` y la web reenvía `/api` internamente. La compilación de Next.js se ejecuta en modo producción, sin el indicador de desarrollo. El piloto usa HTTP y credenciales de prueba en la red autorizada. La configuración de producción con TLS sigue siendo independiente.

En el equipo con la IP indicada, abre Docker Desktop con una cuenta que pueda controlar los contenedores existentes. Desde PowerShell 7, en la raíz del proyecto, ejecuta:

```powershell
pwsh -NoProfile -File scripts/start-lan-pilot.ps1
```

Si el firewall bloquea el acceso desde otro equipo, ejecuta en PowerShell elevado:

```powershell
New-NetFirewallRule -Name 'DCM-LAN-Pilot-8200' -DisplayName 'DCM LAN Pilot 8200' -Direction Inbound -Action Allow -Protocol TCP -LocalAddress 192.168.20.31 -LocalPort 8200 -RemoteAddress 192.168.20.0/25
```

Desde otro equipo de la red, abre `http://192.168.20.31:8200`, inicia sesión con una cuenta de prueba y comprueba que el ámbito y los módulos coinciden con la cuenta.

Para terminar, pulsa Ctrl+C en la consola del piloto. Los contenedores de bases quedan disponibles para la operación habitual. Si agregaste la regla temporal, retírala desde PowerShell elevado con `Remove-NetFirewallRule -Name 'DCM-LAN-Pilot-8200'`. Los comandos habituales `npm run dev:api` y `npm run dev:web` recuperan el arranque local.

## Inicializar el Administrador General en el piloto

Con ambas bases locales iniciadas y el piloto detenido, ejecuta desde la raíz del repositorio:

```powershell
.\scripts\start-lan-pilot.ps1 -DatabasesAlreadyRunning -InitializeGeneralAdmin
```

El comando respalda la base del contenedor local `CADE`, aplica sus migraciones y crea la cuenta con la configuración de `apps/api/.env`. El Administrador General inicia sesión desde cualquiera de los dos ámbitos y puede consultar los módulos de Análisis. En **Perfil** puede editar su nombre visible y cambiar su contraseña. El comando aplica también la migración del nombre visible a cuentas existentes y conserva su contraseña.

Para la recuperación desde cualquiera de los dos accesos, configura `SMTP_USER_GENERAL` y `SMTP_PASSWORD_GENERAL` en `apps/api/.env`. El enlace se envía al buzón `SMTP_USER_GENERAL` y vence en 30 minutos. Usa una `WEB_ORIGIN` accesible para quien recibirá el correo. Para arranques posteriores basta con el comando habitual del piloto.

## Requisitos previos

- Windows Server/Linux con Docker Engine y Compose disponibles.
- Node.js 26.13.1 para builds locales; PostgreSQL 18.6 está fijado en Compose.
- Almacenamiento cifrado o con ACL restringidas para `.env.production`, `backups/` y los volúmenes Docker.
- Certificado TLS confiable que incluya el nombre/IP que usará cada equipo cliente. El proxy TLS externo debe publicar `192.168.0.12:8100` y reenviar al upstream `127.0.0.1:8102`, conservando `Host` y `Origin`.
- Política de firewall: permitir el puerto TLS acordado; bloquear acceso externo a PostgreSQL y API.

## Variables y secretos

Copia `.env.production.example` como `.env.production`; Git ignora ambos archivos salvo la plantilla. Genera contraseñas independientes para PostgreSQL owner, migrator y aplicación. Usa cadenas URL-safe y actualiza tanto las variables como las URL de aplicación y migraciones de cada ámbito. No compartas el archivo ni guardes credenciales en logs o capturas.

El esquema crea tres roles: `dcm_owner` administra la instancia; `dcm_migrator` aplica migraciones; `dcm_app` ejecuta la aplicación y recibe permisos DML sobre tablas creadas por el migrator. `DATABASE_URL` usa `dcm_app`; `MIGRATION_DATABASE_URL` usa `dcm_migrator`. La inicialización de roles sólo ocurre cuando PostgreSQL crea un volumen vacío. Un volumen existente exige respaldo, inventario de roles y actualización planificada; nunca lo borres para volver a inicializar.

`AUTH_COOKIE_SECURE=true` y `WEB_ORIGIN=https://...` son obligatorios para producción. El proxy TLS debe conservar el `Origin` original para la protección CSRF. El frontend comunica con la API por un proxy interno de Next.js; Docker no publica el puerto 8101.

SMTP y las cuentas iniciales se configuran fuera del servicio API en ejecución. `admin-bootstrap` recibe sólo las variables de administrador cuando se invoca explícitamente. Tras crear las cuentas, retira `INITIAL_ADMIN_*` de `.env.production`.

## Inicio y actualización

```powershell
docker compose --env-file .env.production up -d --build
docker compose --env-file .env.production ps
docker compose --env-file .env.production logs --tail 100 db db-psdel migrate migrate-psdel api web
```

`migrate` debe terminar correctamente antes de que la API pase a saludable. La API requiere acceso a PostgreSQL para iniciar. Verifica HTTPS, inicio/cierre de sesión, cambio inicial de contraseña, permisos por rol/ámbito, registros y descarga de evidencias antes de habilitar el acceso de usuarios.

Para actualizar, crea y comprueba un respaldo primero; compila/publica la nueva versión en una ventana aprobada. Las migraciones son aditivas siempre que sea posible. Conserva la imagen anterior y el respaldo para poder volver a la versión previa.

## Respaldo

Durante una ventana aprobada, pausa el acceso de usuarios y los procesos que escriben en ambos ámbitos. Conserva los tres archivos con el mismo identificador. Detén el procedimiento si un comando falla.

```powershell
$stamp = (Get-Date).ToUniversalTime().ToString("yyyyMMddTHHmmssZ")
docker compose --env-file .env.production exec -T -e "BACKUP_STAMP=$stamp" db sh -ec 'umask 077; pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -f "/backups/cade-$BACKUP_STAMP.dump"'
docker compose --env-file .env.production exec -T -e "BACKUP_STAMP=$stamp" db-psdel sh -ec 'umask 077; pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -f "/backups/psdel-$BACKUP_STAMP.dump"'
docker compose --env-file .env.production exec -T api sh -ec "umask 077; tar -C /data -czf /backups/evidence-$stamp.tar.gz evidence"
```

El archivo de evidencias incluye CADE y el subdirectorio PSDEL. Comprueba los tres archivos, protege sus permisos y cifra una copia externa.

## Restauración aislada

Usa los tres archivos de un mismo respaldo y define su identificador en $stamp. Cada ensayo usa un proyecto Compose nuevo con dos bases temporales, redes internas y un volumen separado de evidencias. Detén el procedimiento si un comando falla.

```powershell
$project = "dcm-restore-" + (Get-Date).ToUniversalTime().ToString("yyyyMMddHHmmss")
$compose = @("--env-file", ".env.production", "--project-name", $project, "--profile", "restore-check")
docker compose @compose up -d --wait db-restore-check psdel-restore-check

$targets = @{ "db-restore-check" = "cade"; "psdel-restore-check" = "psdel" }
foreach ($target in $targets.GetEnumerator()) {
  docker compose @compose exec -T -e "RESTORE_FILE=$($target.Value)-$stamp.dump" $target.Key sh -ec 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --no-privileges --exit-on-error "/backups/$RESTORE_FILE"'
  if ($LASTEXITCODE -ne 0) { throw "Falló la restauración de $($target.Value)." }
  docker compose @compose exec -T $target.Key sh -ec 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "GRANT USAGE ON SCHEMA public TO dcm_app; GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO dcm_app; GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO dcm_app;"'
  if ($LASTEXITCODE -ne 0) { throw "Falló la configuración de permisos de $($target.Value)." }
}

docker compose @compose run --rm --no-deps api-restore-check sh -ec "tar -xzf /backups/evidence-$stamp.tar.gz -C /data"
docker compose @compose up -d --wait api-restore-check
docker compose @compose ps
```

Compara el esquema y los conteos de ambas bases con el inventario del respaldo. Comprueba que las claves de evidencia de cada base correspondan a archivos legibles desde el contenedor API. El endpoint de estado sólo indica que la API responde. Registra la verificación de ambos ámbitos sin incluir datos personales.

Al terminar, detén los servicios del ensayo con `docker compose @compose stop api-restore-check db-restore-check psdel-restore-check`. Las bases temporales se pierden al detener sus contenedores. El volumen de evidencias del ensayo debe tratarse como una copia de datos privados.

## Parada segura

```powershell
docker compose --env-file .env.production stop web api migrate migrate-psdel db db-psdel
```

No retires volúmenes `postgres_data`, `psdel_postgres_data` ni `evidence_data` al parar o actualizar. La API y la base no tienen publicación de puertos al host; en operación normal sólo el proxy TLS debe ser accesible desde la red.

## Lista de seguridad, accesibilidad y rendimiento

- La API deriva rol y ámbito de la sesión persistida, compara `credentialVersion`, revoca sesiones de cuentas inhabilitadas y exige CSRF/origen exacto en operaciones mutables.
- Los filtros, consultas, exportaciones y agregados CADE usan controles de ámbito y propiedad; PSDEL usa una base independiente y cuenta con módulos de GAG, Educación Financiera y análisis.
- La sesión usa cookie `HttpOnly`, `SameSite=Lax`, prefijo `__Host-` y `Secure` en HTTPS. La conexión TLS y confianza del certificado dependen del operador.
- Los CSV limitan filas, citan celdas y neutralizan prefijos de fórmula; la exportación queda auditada. La lista de asistencia CADE incluye identificación nacional y observaciones según el Sprint 11. Limita la distribución de esos datos al personal autorizado.
- Evidencias y padrón tienen límites de carga, almacenamiento privado y descarga autorizada. PostgreSQL no recibe puertos publicados.
- Las tablas extensas se desplazan dentro de su región, las vistas muestran alternativa tabular para métricas y respetan etiquetas/roles ARIA. El modo oscuro/claro debe revisarse con contraste AA en el navegador y con teclado/lector de pantalla antes de abrir a usuarios.
- `typecheck` verifica tipos; esta guía no sustituye el smoke-check en una red y datos reales.

## Pendientes externos al código

- El responsable de infraestructura debe aportar certificado TLS confiable, reglas firewall, ACL/retención/cifrado de respaldos, ventana de migración y punto de reversión.
- El propietario debe aprovisionar cuentas iniciales y confirmar su ámbito; no se crean administradores ni datos PSDEL por defecto.
- Correo real permanece desactivado hasta validar secretos SMTP por área.
- No se ejecutó una restauración con un respaldo real, porque el proyecto aún no tiene una copia aprobada de base y evidencias para usar como fuente.

## Rediseño de PSDEL

La migración de PSDEL agrega el módulo de cuentas RSE, los catálogos de configuración y los registros nuevos de monitoreo. Las tablas de los libros importados se conservan como histórico. Los formularios y consultas nuevos parten de los registros creados después del cambio.

Antes de reiniciar el piloto, verifica el respaldo de PSDEL y aplica la migración desde la raíz del proyecto:

```powershell
npm.cmd run prisma:generate:psdel --workspace=@dcm/api
npm.cmd run prisma:migrate:psdel:deploy --workspace=@dcm/api
.\scripts\start-lan-pilot.ps1 -DatabasesAlreadyRunning
```

Si el piloto ya está en marcha con el sprint 002 y falla el guardado de actividades RSE, actualiza su esquema desde PowerShell en el equipo anfitrión. El comando verifica y guarda un respaldo de PSDEL antes de aplicar las migraciones pendientes, sin reiniciar la web ni la API.

```powershell
.\scripts\start-lan-pilot.ps1 -MigratePsdelOnly
```

El registro de una actividad usa `POST /api/psdel/monitoring/records/rse-activity`. Abrir esa dirección directamente en el navegador envía un `GET`, que devuelve 404.

En PSDEL, el coordinador puede asignar RSE desde **Administración → Cuentas de usuario**. El servidor valida el módulo de cada sesión, el propietario para cambios de usuarios de GAG y PGAG o Educación Financiera, y el presupuesto RSE dentro de una transacción. Las asignaciones simultáneas se resuelven en el orden en que adquieren el bloqueo de escritura de la base. El avance del gasto define el color del semáforo y el saldo disponible por debajo del 10 % activa el aviso crítico.
