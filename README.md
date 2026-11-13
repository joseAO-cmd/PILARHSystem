# DataComprehensiveMonitoring

Reconstrucción limpia del sistema interno de registro y análisis de monitoreo para CADE y PSDEL.

## Tecnología

- Web: Next.js App Router, React y Tailwind CSS.
- API: NestJS modular.
- Datos: PostgreSQL con Prisma; el esquema de identidad y sesiones está implementado. El modelo de negocio se incorporará en los sprints correspondientes.
- Monorepo: npm workspaces con versiones fijadas y `package-lock.json`.
- Desarrollo y build web usan Webpack explícitamente para evitar un fallo del proceso Turbopack al compilar CSS en este entorno Windows.
- Node.js recomendado: 26.13.1 LTS. El API NestJS 12 requiere ESM compatible; la versión local 24.16 también satisface los requisitos actuales.

## Desarrollo local

Instala dependencias desde la raíz con `npm install`. Para la base local, copia `apps/api/.env.example` a `apps/api/.env`, crea una contraseña aleatoria y úsala en `POSTGRES_PASSWORD` y en `DATABASE_URL`. Después inicia el contenedor de desarrollo:

```powershell
docker compose --env-file apps/api/.env -f docker-compose.dev.yml up -d postgres
npm run prisma:migrate:deploy --workspace=@dcm/api
```

La base `datacomprehensivemonitoring_dev` usa PostgreSQL 18.6, el volumen `dcm_sprint3_postgres_data` y `127.0.0.1:5433`. Es independiente de cualquier base histórica. No cambies la publicación del puerto a `0.0.0.0`.

Para crear las dos cuentas administradoras iniciales, establece temporalmente en `apps/api/.env` las variables `INITIAL_ADMIN_CADE_EMAIL`, `INITIAL_ADMIN_CADE_PASSWORD`, `INITIAL_ADMIN_PSDEL_EMAIL` e `INITIAL_ADMIN_PSDEL_PASSWORD`. Luego ejecuta:

```powershell
npm run build:api
npm run admins:initialize --workspace=@dcm/api
```

El inicializador sólo crea las cuentas si ninguno de los correos existe, y exige cambio de contraseña en el primer acceso. Retira las variables `INITIAL_ADMIN_*` del archivo al terminar. El correo de recuperación permanece apagado hasta configurar SMTP localmente.

Después, abre dos terminales desde la raíz:

```powershell
npm run dev:api
```

```powershell
npm run dev:web
```

La interfaz queda en `http://localhost:8100` y el API en `http://localhost:8101`; ambos deben usar el mismo nombre de host `localhost`. El endpoint `http://localhost:8101/api/status` sólo confirma que NestJS responde, no la disponibilidad de PostgreSQL. La dirección `192.168.0.12:8100` se reserva para el despliegue final.

Variables de entorno de ejemplo por servicio:

- Web: copia `apps/web/.env.example` a `apps/web/.env.local`.
- API: copia `apps/api/.env.example` a `apps/api/.env`.

Los archivos `.env` no deben contenerse en Git ni compartirse. Los ejemplos sólo incluyen nombres y placeholders. La API limita CORS al origen web configurado y escucha en `127.0.0.1`.

## Diseño compartido

Los tokens de ambos temas están en `apps/web/src/design-system/tokens.css`; estilos base y componentes, en `apps/web/src/design-system/`. Los componentes accesibles reutilizables viven en `apps/web/src/components/ui/`. El logotipo servido por Next.js conserva el archivo original de `public/LogoPILARHplano.png`.

El tema inicial sigue la preferencia del sistema, el control permite elegir claro u oscuro y la selección queda guardada localmente. La navegación de negocio se mantiene como pendiente hasta validar una sesión; no se muestra un usuario, rol o ámbito inventado.

## Dependencias principales fijadas

Next.js `16.4.6`, React `19.3.1`, NestJS `12.4.2`, Tailwind CSS `4.3.5`, PostCSS `8.5.32` y TypeScript `6.0.2`.

NestJS 12 requiere TypeScript 6 en su flujo de compilación actual. Se fija `@typescript/typescript6` como alias `typescript` para mantener la compilación compatible, aunque el paquete `typescript` publica TypeScript 7. Las versiones se fijaron sin rangos y se actualizarán de forma deliberada.

## Alcance del esqueleto

Rutas disponibles de acceso: inicio, `/login`, `/perfil`, `/cambiar-contrasena` y `/recuperar-contrasena`. La autenticación usa sesiones del servidor y cookies HttpOnly; la autorización valida rol, ámbito CADE/PSDEL y propiedad. El registro y consulta de datos de negocio, archivos privados y administración de cuentas se implementarán en sprints posteriores.

Requisito de acceso final: el inicio de sesión será la pantalla previa y sin una sesión válida sólo se mostrará login/recuperación, nunca los módulos ni el marco del software. Durante la revisión del borrador visual la vista previa permanece abierta a solicitud del propietario; no se activará el bloqueo global hasta que indique que ya no lo necesita.
