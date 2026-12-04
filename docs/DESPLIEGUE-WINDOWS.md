# MonitoreoPILARH en Windows Server

Para usar HTTP en `192.168.0.12:8100` con arranque automático y PostgreSQL local, consulta [Despliegue HTTP directo en la LAN](DESPLIEGUE-LAN-HTTP.md).

El acceso LAN será **https://192.168.0.12:8200**. Caddy termina TLS y enruta la web a `127.0.0.1:8100` y `/api/*` a `127.0.0.1:8101`. PostgreSQL 18 escucha en loopback, puerto predeterminado `5432`, con bases y roles independientes para CADE y PSDEL. El correo de recuperación utiliza el mismo origen HTTPS. PostgreSQL arranca como servicio de Windows y la API, la web y el proxy arrancan con el Programador de tareas, incluso sin iniciar sesión.

## 1. Preparar servidor y archivos

1. Reserva la IP `192.168.0.12`. Instala PostgreSQL 18 con su servicio de Windows, la versión de seguridad vigente de Node.js 24 LTS y Caddy 2. Deja PostgreSQL escuchando sólo en `localhost` y usa autenticación SCRAM. Verifica el nombre del servicio con `Get-Service *postgres*`. Consulta las [versiones de Node.js](https://nodejs.org/en/about/previous-releases).
2. Copia `MonitoreoPILARH` a una ubicación fija del servidor, por ejemplo `C:\Apps\MonitoreoPILARH`. Usa un PowerShell elevado para configurar el host. Concede a la cuenta **Servicio local** (SID `S-1-5-19`) lectura y ejecución en los binarios y el proyecto. Limita la escritura sobre la aplicación a administradores.
3. Crea `C:\ProgramData\MonitoreoPILARH` con acceso restringido a administradores, SYSTEM y la cuenta de las tareas. Dentro, crea las carpetas `logs`, `proxy-data`, `tls`, `evidence\cade` y `evidence\psdel`. La cuenta Servicio local necesita lectura del archivo de configuración y los archivos TLS, y escritura en logs, datos del proxy, evidencias y la caché `.next` del servidor standalone si Next necesita generarla. Guarda los respaldos en una carpeta separada con acceso sólo para operadores de respaldo.
4. Copia la plantilla `scripts/deploy-windows/production.env.example` a `C:\ProgramData\MonitoreoPILARH\production.env`. Reemplaza los valores `CHANGE_ME` con las contraseñas de sus respectivos roles de aplicación codificadas para URLs. Configura las parejas `SMTP_USER_*` y `SMTP_PASSWORD_*` de los buzones institucionales. Cada pareja debe quedar completa o vacía. Los enlaces de recuperación usan `WEB_ORIGIN`.
5. Guarda el certificado en `C:\ProgramData\MonitoreoPILARH\tls\cert.pem` y la clave en `key.pem`. El certificado debe incluir `192.168.0.12` como SAN de tipo IP y su emisor debe ser confiable en los equipos clientes.

## 2. Exportar las bases y evidencias de origen

En el equipo con Docker y ambos contenedores activos, pausa las escrituras durante la captura. Desde el proyecto original, con una cuenta habilitada para acceder a Docker, ejecuta:

```powershell
pwsh -NoProfile -File .\scripts\export-databases.ps1 -Destination 'D:\Respaldos\PILARH'
```

El script genera `CADE-<fecha>.dump`, `PSDEL-<fecha>.dump` y el manifiesto SHA-256. Verifica la integridad al trasladarlos. Copia las evidencias desde las rutas efectivas de `EVIDENCE_STORAGE_PATH` y `PSDEL_EVIDENCE_STORAGE_PATH` del origen, manteniendo sus subdirectorios. Si no hay rutas explícitas, revisa `apps/api/private/evidence` y `apps/api/private/psdel-evidence`. Conserva el respaldo de PSDEL para reversión. El procedimiento de instalación crea PSDEL limpio en el servidor nuevo, mediante sus migraciones.

## 3. Restaurar CADE y crear PSDEL limpio

Desde `psql -h 127.0.0.1 -p 5432 -U postgres -d postgres`, ejecuta estos comandos una vez en una instancia preparada. Asigna una contraseña diferente y robusta a cada rol con `\password`.

```sql
CREATE ROLE pilarh_cade_owner LOGIN;
CREATE ROLE pilarh_cade_app LOGIN;
CREATE ROLE pilarh_psdel_owner LOGIN;
CREATE ROLE pilarh_psdel_app LOGIN;
\password pilarh_cade_owner
\password pilarh_cade_app
\password pilarh_psdel_owner
\password pilarh_psdel_app
CREATE DATABASE pilarh_cade OWNER pilarh_cade_owner;
CREATE DATABASE pilarh_psdel OWNER pilarh_psdel_owner;
REVOKE ALL ON DATABASE pilarh_cade FROM PUBLIC;
REVOKE ALL ON DATABASE pilarh_psdel FROM PUBLIC;
GRANT CONNECT ON DATABASE pilarh_cade TO pilarh_cade_app;
GRANT CONNECT ON DATABASE pilarh_psdel TO pilarh_psdel_app;
```

Restaura CADE en su base vacía con el respaldo recién obtenido. Detén la instalación si la restauración falla.

```powershell
pg_restore -h 127.0.0.1 -p 5432 -U pilarh_cade_owner -d pilarh_cade --no-owner --no-privileges --single-transaction 'D:\Respaldos\PILARH\CADE-<fecha>.dump'
```

Copia las evidencias de CADE en la ruta de producción configurada. Mantén archivadas las evidencias históricas de PSDEL junto a su respaldo. Compila como operador desde la raíz de la copia:

```powershell
pwsh -NoProfile -File .\scripts\deploy-windows\build.ps1
npm.cmd audit --audit-level=high
```

Crea temporalmente un archivo protegido `C:\ProgramData\MonitoreoPILARH\migration.env`. Define `DATABASE_URL` con el rol `pilarh_cade_owner` de la base CADE y `PSDEL_MIGRATION_DATABASE_URL` con el rol `pilarh_psdel_owner` de la base PSDEL. Usa localhost, `5432` y `?schema=public` en ambas URLs. Ejecuta desde la raíz de la copia:

```powershell
Push-Location .\apps\api
try {
  $migrationEnv = 'C:\ProgramData\MonitoreoPILARH\migration.env'
  $prisma = '..\..\node_modules\prisma\build\index.js'
  node "--env-file=$migrationEnv" $prisma migrate deploy --config prisma.config.ts
  if ($LASTEXITCODE -ne 0) { throw 'Migracion CADE fallida' }
  node "--env-file=$migrationEnv" $prisma migrate deploy --config prisma.psdel.config.ts
  if ($LASTEXITCODE -ne 0) { throw 'Migracion PSDEL fallida' }
} finally {
  Pop-Location
}
```

Conéctate por separado a cada base como su propietario. En CADE ejecuta lo siguiente. En PSDEL, aplica las mismas sentencias usando `pilarh_psdel_app` en todos los lugares donde aparece `pilarh_cade_app`.

```sql
GRANT USAGE ON SCHEMA public TO pilarh_cade_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO pilarh_cade_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO pilarh_cade_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO pilarh_cade_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO pilarh_cade_app;
REVOKE ALL ON TABLE public._prisma_migrations FROM pilarh_cade_app;
```

### Configurar las cuentas administrativas

Con las bases migradas y antes de iniciar la API, copia `.env.admin-emails` al directorio protegido del servidor como `admin-emails.env`. Copia el valor de `INITIAL_GENERAL_ADMIN` a `production.env` para que la API use el nuevo correo del Administrador General. Para actualizar las cuentas CADE y General restauradas desde el respaldo, ejecuta desde la raíz de la copia:

```powershell
$runtimeEnv = 'C:\ProgramData\MonitoreoPILARH\production.env'
$adminEmails = 'C:\ProgramData\MonitoreoPILARH\admin-emails.env'
foreach ($scope in 'CADE', 'GENERAL') {
  node "--env-file=$runtimeEnv" "--env-file=$adminEmails" .\scripts\deploy-windows\update-admin-email.mjs $scope
  if ($LASTEXITCODE -ne 0) { throw "No se pudo actualizar el correo de $scope." }
}
```

El cambio conserva la cuenta, su contraseña y sus registros. Al actualizar el correo invalida las sesiones y los enlaces de recuperación previos. Si verificaste que el respaldo carece de Administrador General, ejecuta el inicializador con `--general` en lugar de actualizar esa cuenta. Usa el correo de `production.env` y una contraseña inicial en `INITIAL_GENERAL_ADMIN_PASSWORD` dentro del archivo protegido `bootstrap.env`.

Para habilitar el coordinador en la base nueva de PSDEL, copia a `bootstrap.env` la línea `INITIAL_ADMIN_PSDEL_EMAIL` de `admin-emails.env` y agrega `INITIAL_ADMIN_PSDEL_PASSWORD`. El inicializador procesa cada ámbito cuyo correo o contraseña esté definido. Mantén `bootstrap.env` limitado a PSDEL para conservar las cuentas restauradas en CADE.

```powershell
$bootstrapEnv = 'C:\ProgramData\MonitoreoPILARH\bootstrap.env'
node "--env-file=$runtimeEnv" "--env-file=$bootstrapEnv" .\apps\api\dist\scripts\initialize-admins.js
if ($LASTEXITCODE -ne 0) { throw 'No se pudo inicializar el coordinador de PSDEL.' }
```

Si la instalación restaura una base PSDEL con su coordinador existente, sustituye la inicialización por `update-admin-email.mjs PSDEL` con los mismos archivos de entorno que para CADE. Retira de la instalación activa los archivos temporales de migración, correos y bootstrap cuando termines.

## 4. Habilitar el inicio automático

En PowerShell elevado desde la copia, indica la ruta real de Caddy, el nombre real del servicio PostgreSQL y la subred autorizada. Este ejemplo usa `192.168.0.0/24`.

```powershell
& .\scripts\deploy-windows\register-startup.ps1 -CaddyPath 'C:\Apps\Caddy\caddy.exe' -LanSubnet '192.168.0.0/24' -PostgresService 'postgresql-x64-18'
Get-ScheduledTask -TaskName 'MonitoreoPILARH-*'
Invoke-RestMethod 'https://192.168.0.12:8200/api/status'
```

Desde otro equipo de la LAN, abre la URL HTTPS. Comprueba el inicio y cierre de sesión, permisos, operaciones que dependan de cada base, descarga de evidencias y recuperación de contraseña para los buzones autorizados. Reinicia el servidor durante una ventana aprobada y repite las comprobaciones sin iniciar sesión en Windows primero. Los logs de cada componente quedan en `C:\ProgramData\MonitoreoPILARH\logs`.

## 5. Respaldar y revertir

Antes de actualizar, conserva una copia de la versión operativa, dumps de ambas bases y el archivo de evidencias con la misma marca de tiempo. Pausa escrituras mientras tomas los tres respaldos. Usa `pg_dump --format=custom` con un rol autorizado y prueba su restauración en bases aparte. Cifra la copia externa y limita el acceso.

Para volver a una versión anterior, detén las tres tareas MonitoreoPILARH, recupera en bases separadas el punto respaldado con sus evidencias, conserva la instalación fallida para diagnóstico y vuelve a registrar las tareas desde la versión anterior. Si se aplicaron migraciones incompatibles, cambia las conexiones sólo después de verificar la restauración.
