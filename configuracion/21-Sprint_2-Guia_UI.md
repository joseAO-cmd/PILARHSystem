# Sprint 2 — Guía de UI compartida

## Estado

Sprint 2 completado. La dirección de desarrollo actual es `http://localhost:8100`; la API usa `http://localhost:8101`.

La revisión en navegador confirmó que no hay desbordamiento horizontal en los tamaños móvil, tablet y escritorio; la barra lateral ocupa toda la altura desde el borde superior; el logo está en la barra lateral (y dentro del menú móvil); y el menú móvil abre y cierra con Escape. Se comprobó el cambio entre tema claro y oscuro. El 13-nov-2026, por solicitud del propietario, el encabezado se cambió a flujo normal: desaparece al desplazarse por los módulos. Se conserva la barra lateral en la parte superior en escritorio. El tipado web y API pasa.

La última compilación de producción de la web no se pudo repetir mientras el servidor de desarrollo estaba activo: Next.js devolvió `EPERM` al escribir en el mismo directorio `.next`. La compilación de producción ya había pasado antes de estos cambios estructurales; el navegador confirmó que el servidor de desarrollo compila y presenta los cambios actuales. Para repetir la compilación de producción, detén primero el servidor web.

## Estructura

- Tokens de marca/tema: `apps/web/src/design-system/tokens.css`.
- Estilos globales y responsive: `apps/web/src/design-system/base.css` y `components.css`.
- Componentes comunes: `apps/web/src/components/ui/`.
- Marco, navegación y preferencias: `apps/web/src/components/layout/`.
- Next.js organiza rutas con App Router bajo `apps/web/src/app/`; NestJS agrupa el API por módulos bajo `apps/api/src/modules/`.

## Tokens semánticos

| Token CSS | Tema claro | Tema oscuro | Uso |
|---|---|---|---|
| `--color-canvas` | `#F5F4F0` | `#101820` | Fondo de página |
| `--color-surface` | `#FFFFFF` | `#1B2732` | Paneles y controles |
| `--color-surface-raised` | `#F0EEE8` | `#243442` | Superficie anidada |
| `--color-text` | `#172B3A` | `#F3F6F8` | Texto principal |
| `--color-text-muted` | `#4B5D68` | `#C0CBD2` | Texto secundario |
| `--color-primary` | `#155E75` | `#67C4D5` | Acción/navegación principal |
| `--color-primary-contrast` | `#FFFFFF` | `#10232A` | Texto sobre acción primaria |
| `--color-border` | `#7B8987` | `#71828D` | Bordes y controles |
| `--color-success` | `#166534` | `#86EFAC` | Estado acompañado de texto |
| `--color-warning` | `#92400E` | `#FCD34D` | Estado acompañado de texto |
| `--color-danger` | `#B42318` | `#FDA29B` | Error y acción destructiva |

Contraste medido en los pares principales: texto principal/fondo claro 13.22:1; texto secundario/superficie clara 6.85:1; texto blanco/acción primaria clara 7.27:1; texto principal/fondo oscuro 16.49:1; texto secundario/superficie oscura 9.19:1; acción primaria oscura/fondo oscuro 8.89:1. Bordes principales: 3.64:1 en superficie blanca y 3.82:1 en superficie oscura. Los componentes deben consumir estos tokens, no introducir hex locales.

## Componentes

- `Button`: primario/secundario, tipo `button` por defecto, estado de carga (`Procesando…`) y bloqueo durante la operación.
- `FormField`: etiqueta persistente, ayuda, error en línea y asociaciones `aria-describedby`/`aria-invalid`.
- `Notice`: información, éxito, advertencia y error; el color siempre va acompañado de una etiqueta. `announce` activa una región de estado/alerta.
- `DataTable`: caption, encabezados `scope=col`, contenido vacío y región desplazable local para tablas anchas.
- `ConfirmationDialog`: `dialog.showModal()` nativo, descripción vinculada, cancelación por Escape/fondo y botones explícitos.
- `ThemeToggle`: preferencia del sistema en primera visita; alternancia claro/oscuro y persistencia local cuando el navegador permite almacenamiento.

Los iconos de menú y tema son SVG decorativos con `aria-hidden`; sus botones mantienen nombres accesibles. No se añadió biblioteca de iconos: sólo hay controles estructurales básicos en el esqueleto, y el contexto del proyecto pide acordar dependencias adicionales antes de instalarlas.

## Navegación y rutas reservadas

`/`, `/login`, `/perfil`, `/acceso-denegado`, `/estado-error` y 404. Sin autenticación, la interfaz muestra “Sesión no iniciada”, omite usuario/rol/ámbito y mantiene los módulos condicionados a la sesión como informativos. El foco pasa al encabezado principal al cambiar de ruta. La navegación móvil se despliega en el flujo del documento y se cierra con Escape o al cambiar de ruta.

## Responsive, interacción y movimiento

- Móvil hasta 767 px: contenido de una columna, menú debajo de la cabecera, controles con objetivos de al menos 44 px y sin desplazamiento horizontal de página.
- Tablet 768–1023 px: lateral compacto y contenido en dos columnas donde cabe.
- Desde 1024 px: lateral completo y tres tarjetas por fila; el contenido limita su ancho en monitores grandes.
- En escritorio, la barra lateral permanece pegada al borde superior y el encabezado del área de contenido queda fijo durante el desplazamiento. El logo vive en la barra lateral; en móvil aparece en el menú desplegable.
- La única tabla de ejemplo puede desplazarse dentro de su propia región; el documento no cambia su ancho.
- Los cambios de tema/móvil usan controles de teclado, foco visible y estados explícitos. Las animaciones se reducen con `prefers-reduced-motion`.

## Dependencias fijadas en esta base

Next.js `16.4.6`, React/React DOM `19.3.1`, NestJS core/common/platform-express `12.4.2`, CLI NestJS `12.0.12`, Tailwind CSS/PostCSS plugin `4.3.5`, PostCSS `8.5.32`, TypeScript `6.0.2` mediante el alias compatible `@typescript/typescript6`, RxJS `7.8.2`, `reflect-metadata` `0.2.2` y tipos Node `26.6.6`. `package-lock.json` fija el árbol instalado. No se instaló biblioteca de formularios, iconos, gráficos, base de datos o componentes.

Webpack se fija explícitamente para desarrollo/build del frontend porque la primera ejecución con Turbopack falló al producir la ruta de inicio en este entorno Windows; con Webpack la compilación de producción completó correctamente.
