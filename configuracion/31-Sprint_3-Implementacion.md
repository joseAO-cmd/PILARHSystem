# Sprint 3 — Implementación de autenticación

## Estado

Implementación y verificación integral terminadas el 13-nov-2026. El tipado web/API y la compilación NestJS pasan; migración y flujos de autenticación se comprobaron contra PostgreSQL 18.6 en un contenedor y volumen nuevos. No se conectó ni modificó ninguna base histórica.

## Decisiones confirmadas

- Sesiones en servidor con token opaco aleatorio de 256 bits en cookie `HttpOnly`, `SameSite=Lax`, `Path=/` y `Secure` por defecto.
- El navegador nunca determina el rol ni el ámbito. El API busca la sesión y el usuario en PostgreSQL en cada petición; toma `administrador`/`user`, CADE/PSDEL y estado desde la fila vigente del usuario.
- El token de cookie se almacena como SHA-256 en `user_sessions`; los cambios de credencial incrementan `credential_version` y revocan sesiones anteriores. Un token de administrador copiado podría suplantar esa sesión hasta vencer o revocarse, por lo que el plazo de sesión se limita a 12 horas, el límite inactivo a 60 minutos y cada petición vuelve a validar estado/rol.
- Contraseñas de 12 a 128 caracteres, sin reglas de composición; hash scrypt (N=2^17, r=8, p=1), sal aleatoria y comparación de tiempo constante.
- La solicitud de recuperación presenta un mensaje uniforme y sólo emite tokens para administradores activos con SMTP de su ámbito configurado. Tokens aleatorios de un uso, guardados como hash, vencen en 30 minutos y su consumo es atómico. Las sesiones vigentes se invalidan al recuperar la contraseña. Usuarios estándar deben pedir a su administrador un restablecimiento temporal (Sprint 4).
- El propietario confirmó `mail.pilarh.org` por SMTP con puerto `465` (TLS implícito). La cuenta de prueba y su contraseña están configuradas sólo en el `.env` local ignorado por Git, con remitente `@pilarh.org`. El 13-nov-2026 el servidor autenticó y aceptó correos de prueba dirigidos a `SMTP_USER`; `SMTP_ENABLED=true` en la configuración local.
- Sin autorregistro. Un usuario normal sólo accede a sus registros o a los compartidos con él explícitamente; la política incluye operaciones de lectura, edición y anulación. Cada operación de dominio debe invocar esta política y añadir el filtro de ámbito a la consulta.

## Piezas implementadas

- `apps/api/prisma/schema.prisma` y `apps/api/prisma/migrations/20261112170000_auth_foundation/migration.sql`: usuarios, ámbitos/roles, sesiones, recuperación y eventos de seguridad.
- `apps/api/src/modules/auth/`: login/salida, sesión actual, cambio temporal, cambio de contraseña del administrador, recuperación, controles CSRF, limitación de intentos y política central de acceso por rol/ámbito/propiedad.
- `apps/api/src/scripts/initialize-admins.ts`: inicialización manual de cuentas admin CADE y PSDEL. Exige datos de ambos ámbitos, marca contraseña temporal, y se detiene si ya existe cualquiera de los correos. No actualiza ni promueve cuentas existentes.
- `apps/web/src/app/login/`, `apps/web/src/app/recuperar-contrasena/`, `apps/web/src/app/cambiar-contrasena/`, `apps/web/src/app/perfil/` y componentes de sesión.
- `apps/web/src/design-system/components.css`: el header queda en el flujo normal y desaparece al desplazarse; el lateral de escritorio permanece arriba.

## Decisión futura de acceso a la interfaz

El producto final debe abrir en la pantalla institucional de inicio de sesión y ocultar todo el software mientras no exista sesión válida. La vista actual puede permanecer accesible durante la etapa de borrador para permitir la inspección visual del propietario. No instalar todavía un bloqueo global de interfaz ni proteger las páginas de vista previa hasta que el propietario solicite activar esta regla.

## Validación realizada

- PostgreSQL 18.6 en Docker: healthcheck saludable, una migración aplicada, base separada por volumen y puerto enlazado sólo a `127.0.0.1:5433`.
- 27 comprobaciones temporales completadas: propietario/asignado/ámbito, estado público, sesión requerida, respuesta uniforme de recuperación con SMTP apagado, login CADE, primer acceso, flags de cookie, identidad leída del servidor, claims añadidos ignorados, cookie manipulada rechazada, CSRF, rotación/revocación de sesión, cambio de contraseña de administrador, límites del usuario normal y token de recuperación inválido.
- Una verificación encontró y corrigió que `/auth/me` bloqueaba las cuentas con cambio temporal pendiente; ahora permite consultar esa sesión para abrir el flujo obligatorio.
- Las cuentas, hash, sesiones y eventos usados en la verificación se eliminaron al terminar. La base quedó sin usuarios ni eventos de prueba.
- La respuesta para contraseña incorrecta se comprobó aparte: HTTP 401 y el mismo mensaje genérico, sin exponer si existe la cuenta.

## Preparación local pendiente

1. El desarrollo local usa el archivo `docker-compose.dev.yml` con PostgreSQL 18.6, una base vacía y el volumen exclusivo `dcm_sprint3_postgres_data`; publica sólo en `127.0.0.1:5433`, separado de las bases históricas. El contenedor `dcm-sprint3-postgres` está iniciado en este equipo.
2. Copiar `apps/api/.env.example` a `apps/api/.env`; definir una contraseña aleatoria local en `POSTGRES_PASSWORD` y usar exactamente el mismo valor en `DATABASE_URL`. El archivo `.env` está ignorado por Git.
3. Desde la raíz, iniciar con `docker compose --env-file apps/api/.env -f docker-compose.dev.yml up -d postgres` y esperar el healthcheck. Al detener temporalmente, usar `docker compose --env-file apps/api/.env -f docker-compose.dev.yml stop postgres`.
4. Ejecutar `npm run prisma:migrate:deploy --workspace=@dcm/api` para aplicar únicamente las migraciones nuevas de esta reconstrucción.
5. Definir temporalmente `INITIAL_ADMIN_CADE_EMAIL`, `INITIAL_ADMIN_CADE_PASSWORD`, `INITIAL_ADMIN_PSDEL_EMAIL` y `INITIAL_ADMIN_PSDEL_PASSWORD` dentro del `.env` local; contraseñas temporales con mínimo 12 caracteres.
6. Ejecutar `npm run build:api` y después `npm run admins:initialize --workspace=@dcm/api`. Quitar los cuatro valores `INITIAL_ADMIN_*` del `.env` al terminar. El primer acceso obligará a cambiar cada contraseña.
7. La configuración SMTP global local fue verificada mediante un correo de prueba directo. Este SMTP global no se usa para recuperación. Los buzones de CADE y PSDEL deben configurarse por separado antes de habilitar sus enlaces. Si el API ya estaba iniciado al cambiar `.env`, reiniciarlo para cargar los cambios; no reiniciar automáticamente el proceso de desarrollo que controle el propietario.
8. Arrancar web en `http://localhost:8100` y API en `http://localhost:8101`; usar el mismo host `localhost` en ambas.

## Límites y seguimiento

- La contraseña SMTP permanece sólo en el `.env` local; no se registró en repositorio, documentación ni salida de comandos.
- `SMTP_USER` global es temporal para pruebas directas y se quitará al cerrar la configuración con su credencial/remitente. No se utiliza para recuperación. Recuperación admin CADE usa `SMTP_USER_CADE` como destino y remitente; PSDEL usa `SMTP_USER_PSDEL` para ambos.
- `SMTP_USER_CADE`/`SMTP_PASSWORD_CADE` y `SMTP_USER_PSDEL`/`SMTP_PASSWORD_PSDEL` siguen vacíos hasta configurar las cuentas de área; mientras tanto, la recuperación de esos administradores no entrega correo.
- La comprobación end-to-end se completó contra la base Docker vacía. El PostgreSQL instalado en el equipo no se usó ni se modificó.
- El límite de intentos reside en memoria del proceso y es adecuado para el servidor local de una sola instancia descrito por el proyecto. Si se despliega en más de una instancia, deberá cambiarse por un contador compartido antes de escalar.
- Las rutas futuras de cuentas del Sprint 4 deben aplicar `RecordAccessPolicy.canManageAccount()` y nunca aceptar rol/ámbito desde el cuerpo del cliente.
- Un correo de prueba fue aceptado por el servidor SMTP. La llegada a la bandeja depende del proveedor; revisar también spam. Las credenciales SMTP por ámbito se activarán al reiniciar la API después de configurarlas.
