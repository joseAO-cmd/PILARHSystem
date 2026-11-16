# Guía de operación local

## Requisitos previos

- Windows Server/Linux con Docker Engine y Compose disponibles.
- Node.js 26.13.1 para builds locales; PostgreSQL 18.6 está fijado en Compose.
- Almacenamiento cifrado o con ACL restringidas para `.env.production`, `backups/` y los volúmenes Docker.
- Certificado TLS confiable que incluya el nombre/IP que usará cada equipo cliente. El proxy TLS externo debe publicar `192.168.0.12:8100` y reenviar al upstream `127.0.0.1:8102`, conservando `Host` y `Origin`.
- Política de firewall: permitir el puerto TLS acordado; bloquear acceso externo a PostgreSQL y API.

## Variables y secretos

Copia `.env.production.example` como `.env.production`; Git ignora ambos archivos salvo la plantilla. Genera contraseñas independientes para PostgreSQL owner, migrator y aplicación. Usa cadenas URL-safe y actualiza tanto las variables como las dos URL de conexión. No compartas el archivo ni guardes credenciales en logs o capturas.

El esquema crea tres roles: `dcm_owner` administra la instancia; `dcm_migrator` aplica migraciones; `dcm_app` ejecuta la aplicación y recibe permisos DML sobre tablas creadas por el migrator. `DATABASE_URL` usa `dcm_app`; `MIGRATION_DATABASE_URL` usa `dcm_migrator`. La inicialización de roles sólo ocurre cuando PostgreSQL crea un volumen vacío. Un volumen existente exige respaldo, inventario de roles y actualización planificada; nunca lo borres para volver a inicializar.

`AUTH_COOKIE_SECURE=true` y `WEB_ORIGIN=https://...` son obligatorios para producción. El proxy TLS debe conservar el `Origin` original para la protección CSRF. El frontend comunica con la API por un proxy interno de Next.js; Docker no publica el puerto 8101.

SMTP y las cuentas iniciales se configuran fuera del servicio API en ejecución. `admin-bootstrap` recibe sólo las variables de administrador cuando se invoca explícitamente. Tras crear las cuentas, retira `INITIAL_ADMIN_*` de `.env.production`.

## Inicio y actualización

```powershell
docker compose --env-file .env.production up -d --build
docker compose --env-file .env.production ps
docker compose --env-file .env.production logs --tail 100 db migrate api web
```

`migrate` debe terminar correctamente antes de que la API pase a saludable. La API requiere acceso a PostgreSQL para iniciar. Verifica HTTPS, inicio/cierre de sesión, cambio inicial de contraseña, permisos por rol/ámbito, registros y descarga de evidencias antes de habilitar el acceso de usuarios.

Para actualizar, crea y comprueba un respaldo primero; compila/publica la nueva versión en una ventana aprobada. Las migraciones son aditivas siempre que sea posible. Conserva la imagen anterior y el respaldo para poder volver a la versión previa.

## Respaldo

Base y evidencias deben respaldarse en el mismo intervalo. `backups/` se monta en la base y la API y está ignorado por Git.

```powershell
$stamp = docker compose --env-file .env.production exec -T db sh -c 'stamp=$(date -u +%Y%m%dT%H%M%SZ); pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -f "/backups/dcm-$stamp.dump"; echo "$stamp"'
docker compose --env-file .env.production exec -T api sh -c "tar -C /data -czf /backups/evidence-$stamp.tar.gz evidence"
```

Comprueba que ambos archivos existen, protege su ACL, cifra una copia externa y aplica una retención aprobada. No guardes respaldos de datos reales dentro del repositorio ni en una carpeta compartida sin protección.

## Restauración aislada

El perfil `restore-check` crea otro servidor PostgreSQL en memoria temporal y una API separada, sin puertos publicados ni volúmenes de negocio compartidos. La base de prueba desaparece al eliminar el contenedor; la evidencia usa un volumen aparte `evidence_restore_data`.

1. Coloca los dos respaldos en `backups/`, confirma que corresponden al mismo `$stamp` y arranca la instancia temporal:

   ```powershell
   docker compose --env-file .env.production --profile restore-check up -d db-restore-check api-restore-check
   ```

2. Restaura la base y los permisos de aplicación:

   ```powershell
   docker compose --env-file .env.production --profile restore-check exec -T -e "RESTORE_STAMP=$RESTORE_STAMP" db-restore-check sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --clean --if-exists --exit-on-error "/backups/dcm-$RESTORE_STAMP.dump"'
   docker compose --env-file .env.production --profile restore-check exec -T db-restore-check psql -U dcm_owner -d dcm_production -c 'GRANT USAGE ON SCHEMA public TO dcm_app; GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO dcm_app; GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO dcm_app;'
   ```

   Antes, define `$RESTORE_STAMP` en la sesión de PowerShell con el identificador exacto del respaldo. Si el nombre de base se cambió, usa el valor configurado en `POSTGRES_DB` en el comando `psql`.

3. Restaura evidencias al volumen temporal y confirma que la API abre:

   ```powershell
   docker compose --env-file .env.production --profile restore-check exec -T api-restore-check sh -c "tar -xzf /backups/evidence-$RESTORE_STAMP.tar.gz -C /data"
   docker compose --env-file .env.production --profile restore-check exec -T api-restore-check node -e "fetch('http://127.0.0.1:8101/api/status').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
   docker compose --env-file .env.production --profile restore-check ps
   ```

4. Guarda el registro del resultado sin incluir datos personales y detén los contenedores temporales:

   ```powershell
   docker compose --env-file .env.production --profile restore-check stop api-restore-check db-restore-check
   ```

   La base temporal vive en `tmpfs`; el volumen `dcm_evidence_restore_data` conserva los archivos hasta que el responsable lo retire tras verificar el resultado. No uses `docker compose down -v` en el proyecto productivo.

## Parada segura

```powershell
docker compose --env-file .env.production stop web api migrate db
```

No retires volúmenes `postgres_data` ni `evidence_data` al parar o actualizar. La API y la base no tienen publicación de puertos al host; en operación normal sólo el proxy TLS debe ser accesible desde la red.

## Lista de seguridad, accesibilidad y rendimiento

- La API deriva rol y ámbito de la sesión persistida, compara `credentialVersion`, revoca sesiones de cuentas inhabilitadas y exige CSRF/origen exacto en operaciones mutables.
- Los filtros, consultas, exportaciones y agregados CADE usan controles de ámbito y propiedad; PSDEL sigue sin módulos de negocio.
- La sesión usa cookie `HttpOnly`, `SameSite=Lax`, prefijo `__Host-` y `Secure` en HTTPS. La conexión TLS y confianza del certificado dependen del operador.
- Los CSV limitan filas, citan celdas y neutralizan prefijos de fórmula; la exportación queda auditada. No se exportan identificadores nacionales, contactos ni campos de observación.
- Evidencias y padrón tienen límites de carga, almacenamiento privado y descarga autorizada. PostgreSQL no recibe puertos publicados.
- Las tablas extensas se desplazan dentro de su región, las vistas muestran alternativa tabular para métricas y respetan etiquetas/roles ARIA. El modo oscuro/claro debe revisarse con contraste AA en el navegador y con teclado/lector de pantalla antes de abrir a usuarios.
- `typecheck` verifica tipos; esta guía no sustituye el smoke-check en una red y datos reales.

## Pendientes externos al código

- El responsable de infraestructura debe aportar certificado TLS confiable, reglas firewall, ACL/retención/cifrado de respaldos, ventana de migración y punto de reversión.
- El propietario debe aprovisionar cuentas iniciales y confirmar su ámbito; no se crean administradores ni datos PSDEL por defecto.
- Correo real permanece desactivado hasta validar secretos SMTP por área.
- No se ejecutó una restauración con un respaldo real, porque el proyecto aún no tiene una copia aprobada de base y evidencias para usar como fuente.
