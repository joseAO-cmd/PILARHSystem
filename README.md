# DataComprehensiveMonitoring

Reconstrucción limpia del sistema interno de registro y análisis de monitoreo para CADE y PSDEL.

## Tecnología

- Web: Next.js App Router, React y Tailwind CSS.
- API: NestJS modular.
- Datos: PostgreSQL; la conexión y el modelo de negocio se incorporarán en los sprints correspondientes.
- Monorepo: npm workspaces con versiones fijadas y `package-lock.json`.
- Desarrollo y build web usan Webpack explícitamente para evitar un fallo del proceso Turbopack al compilar CSS en este entorno Windows.
- Node.js recomendado: 26.13.1 LTS. El API NestJS 12 requiere ESM compatible; la versión local 24.16 también satisface los requisitos actuales.

## Desarrollo local

Instala dependencias desde la raíz con `npm install`. Después, abre dos terminales desde la raíz:

```powershell
npm run dev:api
```

```powershell
npm run dev:web
```

La interfaz de pruebas queda en `http://localhost:8100` y el endpoint informativo de API en `http://localhost:8101/api/status`. Ese endpoint sólo confirma que NestJS responde; no representa disponibilidad de PostgreSQL. La dirección `192.168.0.12:8100` se reservará para el despliegue final.

Variables de entorno de ejemplo por servicio:

- Web: copia `apps/web/.env.example` a `apps/web/.env.local`.
- API: copia `apps/api/.env.example` a `apps/api/.env`.

Los archivos `.env` no deben contenerse en Git ni compartirse. Los ejemplos sólo incluyen valores locales no sensibles. La API limita CORS al origen web configurado y ambos servidores de desarrollo escuchan en `127.0.0.1`.

## Diseño compartido

Los tokens de ambos temas están en `apps/web/src/design-system/tokens.css`; estilos base y componentes, en `apps/web/src/design-system/`. Los componentes accesibles reutilizables viven en `apps/web/src/components/ui/`. El logotipo servido por Next.js conserva el archivo original de `public/LogoPILARHplano.png`.

El tema inicial sigue la preferencia del sistema, el control permite elegir claro u oscuro y la selección queda guardada localmente. La navegación de negocio se mantiene como pendiente hasta validar una sesión; no se muestra un usuario, rol o ámbito inventado.

## Dependencias principales fijadas

Next.js `16.4.6`, React `19.3.1`, NestJS `12.4.2`, Tailwind CSS `4.3.5`, PostCSS `8.5.32` y TypeScript `6.0.2`.

NestJS 12 requiere TypeScript 6 en su flujo de compilación actual. Se fija `@typescript/typescript6` como alias `typescript` para mantener la compilación compatible, aunque el paquete `typescript` publica TypeScript 7. Las versiones se fijaron sin rangos y se actualizarán de forma deliberada.

## Alcance del esqueleto

Rutas reservadas: inicio, `/login`, `/perfil`, `/acceso-denegado`, `/estado-error` y página 404. La autenticación, autorización, datos reales, conexión PostgreSQL, archivos y administración se implementan en sprints posteriores.
