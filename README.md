# DataComprehensiveMonitoring

Reconstrucción limpia del sistema de registro y análisis de monitoreo. Los módulos de negocio actuales corresponden a CADE; PSDEL permanece sin catálogos ni operaciones hasta recibir su contexto funcional.

## Arquitectura

- Interfaz: Next.js App Router, React y Tailwind CSS.
- API: NestJS, organizada por módulos y servicios.
- Persistencia: PostgreSQL 18.6 y Prisma.
- Sesión: identificador aleatorio almacenado en el servidor, cookie `HttpOnly`, `SameSite=Lax` y `Secure` al usar HTTPS.
- Evidencias: archivos privados fuera del contenido público, con autorización de descarga.
- Versiones fijadas en `package.json` y `package-lock.json`; Node.js 26.13.1 en imágenes Docker.

## Desarrollo local

Instala dependencias y configura PostgreSQL de desarrollo:

```powershell
npm ci
Copy-Item apps/api/.env.example apps/api/.env
Copy-Item apps/web/.env.example apps/web/.env.local
```

Completa `POSTGRES_PASSWORD` y `DATABASE_URL` en `apps/api/.env`; usa una contraseña local aleatoria. Inicia PostgreSQL y aplica las migraciones:

```powershell
docker compose --env-file apps/api/.env -f docker-compose.dev.yml up -d postgres
npm run prisma:migrate:deploy --workspace=@dcm/api
```

Inicia la API y la web en dos terminales:

```powershell
npm run dev:api
npm run dev:web
```

La web usa `http://localhost:8100` y la API `http://localhost:8101`. El servidor API escucha sólo en `127.0.0.1` por defecto; configura `API_HOST` únicamente para el entorno de ejecución que lo necesite.

Para cuentas iniciales, configura sólo el ámbito aprobado en las variables `INITIAL_ADMIN_*`, compila la API, ejecuta el inicializador manual y retira esas variables del entorno al terminar. Las cuentas deben cambiar la contraseña temporal al primer acceso. No hay autorregistro.

## Docker de producción

El empaquetado incluye imágenes de web y API, PostgreSQL 18.6, migraciones automáticas, volúmenes separados de base y evidencias, y una red interna sin publicar PostgreSQL ni el puerto de la API.

1. Copia `.env.production.example` a `.env.production` y completa secretos únicos con valores aleatorios URL-safe. Este archivo está ignorado por Git.
2. Configura `WEB_ORIGIN` con el origen HTTPS real. El proxy TLS aprobado debe escuchar en `192.168.0.12:8100` y enviar tráfico a `127.0.0.1:8102`; instala un certificado confiable para el nombre o IP que usarán los equipos.
3. Inicia servicios y migraciones:

   ```powershell
   docker compose --env-file .env.production up -d --build
   ```

4. Para provisionar administradores, coloca temporalmente sus variables en `.env.production` y ejecuta `docker compose --env-file .env.production --profile admin-bootstrap run --rm admin-bootstrap`. Retira las variables iniciales al terminar.
5. El puerto 8101 no se publica al host y PostgreSQL no se publica. Limita el firewall a HTTPS por el puerto aprobado. No expongas directamente los puertos internos.

La recuperación por correo queda apagada hasta definir las credenciales SMTP. El ejemplo no contiene credenciales reales. Configura cuentas SMTP de CADE y PSDEL por separado cuando estén autorizadas.

## Operación y recuperación

Consulta [la guía de operación local](docs/OPERACION-LOCAL.md) para respaldo conjunto de base/evidencias, restauración aislada, actualización, parada, verificación de seguridad y riesgos pendientes.

## Verificaciones de código

```powershell
npm run typecheck:api
npm run typecheck:web
```

El endpoint `/api/status` no incluye datos, credenciales ni detalles de la base. La API sólo inicia cuando Prisma consigue conectarse a PostgreSQL.
