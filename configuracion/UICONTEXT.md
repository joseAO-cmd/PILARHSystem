# Contexto de UI/UX — Laravel Register

## Alcance

Lectura de rutas, controladores y vistas Blade del proyecto activo (12-nov-2026). La aplicación es un sistema interno en español, renderizado principalmente en el servidor por Laravel; cada navegación/formulario produce una respuesta HTML y normalmente redirige con mensajes flash. No se observó una SPA ni un framework de frontend; Vite carga JS/CSS pequeño y las interacciones dinámicas se implementan con JavaScript nativo.

## Marco visual y navegación

- Todas las pantallas autenticadas comparten `layouts/app.blade.php`: barra lateral fija (240 px), cabecera superior, contenido, pie y mensajes de estado. Marca/logotipo, nombre del sistema, usuario actual, acceso a Cuenta y cierre de sesión aparecen en el chrome común.
- Menú por grupos desplegables: Registro (atajos de alta), Consultar (personas, actividades, grupos, evidencias), Análisis (dashboard, indicadores, reportes, observaciones, participaciones de grupos, calidad) y Administración (Proyecto y Configuración, visible sólo para administradores). El elemento actual se resalta.
- Tipografía Inter con Nunito Sans de respaldo, colores institucionales en `public/css/system-colors.css`, tarjetas, formularios y botones con variaciones primaria/secundaria/peligro. Las tarjetas elevan sombra al pasar el puntero; transiciones cortas y estados focus visibles.
- Tablas dentro de contenedor con desplazamiento horizontal; paginación Laravel. Los reportes tienen anchos de columna y reglas de ajuste de texto en móvil.
- En viewport pequeño aparece botón menú: el sidebar se desliza y se cierra al hacer clic fuera. La página mantiene estructura de escritorio adaptada; tablas extensas conservan scroll horizontal. La barra superior y filtros/tablas deben leerse como responsive parcial, no hay evidencia de diseño móvil independiente.
- Se respetan `prefers-reduced-motion` en avisos y el código etiqueta regiones/diálogos con atributos ARIA. Formularios conservan `old()` al volver de validación.

## Pantallas, secciones y principales acciones

| Sección / rutas | Contenido e interacción |
|---|---|
| Acceso (`/login`) | Formulario de correo y contraseña, opción recordar sesión, errores de credenciales y aviso si se exige cambio inicial. Tras autenticación va a la URL pretendida o dashboard. |
| Cambio de contraseña (`/cambiar-contrasena`) | Pantalla prioritaria para cuentas temporales; contraseña y confirmación. Éxito lleva al tablero. |
| Dashboard (`/dashboard`) | Filtros de proyecto/período/ubicación; indicadores agregados, actividad/participación y gráficos/mapa. El mapa carga GeoJSON de departamentos y municipios mediante `fetch`; si no está disponible se degrada la capa geográfica. Filtros se someten al servidor. |
| Proyectos (`/proyectos`) | Listado, búsqueda/filtros y paginación; alta y edición de datos de proyecto (nombre/código, ejecutor, donante, fechas, objetivos, población, cobertura y responsable); ficha detalle y acción de cierre que solicita confirmación del navegador y conserva histórico. |
| Personas (`/personas`) | Listado con filtros/búsqueda, paginación y acciones de crear, ver y editar ficha. Formulario incluye nombres, apellidos, DNI, sexo, nacimiento, pueblo/etnia, discapacidad, contacto, ubicación, organización, rol, tipo de registro y observaciones. La ficha detalle reúne afiliación e historial relacionado. |
| Grupos (`/grupos`) | Listado filtrable por texto, estado, departamento y dictamen; muestra dictamen, grupo, proyecto, ubicación, observaciones y estado. Alta/edición asigna proyecto, dictamen existente o nuevo, ubicación, observaciones/estado; detalle presenta miembros y permite exportar personas CSV/XLSX. La acción eliminar usa `confirm()` estándar. |
| Actividades (`/actividades`) | Listado con filtros y acciones ver/editar/crear. Formulario se organiza en acordeones: datos generales (proyecto, fecha/horario, responsable, técnicos), clasificación (tipo, componente/resultado/POA, tema/subtema, modalidad/metodología, varios indicadores), ubicación/coordenadas, detalles (objetivo/descripción/notas) y participantes. En creación se puede elegir grupo del padrón y preparar una lista de participantes/personas nuevas; edición permite revisar las asociaciones existentes. Detalle reúne actividad, participantes/asistencia e indicadores/evidencias según contexto. |
| Participaciones (`/participaciones`) | Registro individual o por lista; listado de personas en actividad y detalle/edición. Captura actividad/persona/fecha, asistencia, firma, organización/cargo y observaciones; duplicados requieren confirmación explícita y se identifica sesión/fecha para controlar repetición. La lista guarda selección temporal mientras se completa. |
| Indicadores (`/indicadores`) | Listado ordenable por proyecto/estado con resultados calculados y avance contra meta; formularios para nombre, unidad, tipo de medición, sexo opcional, meta, descripción, orden y proyecto. Desactivar conserva histórico y solicita confirmación. |
| Evidencias (`/evidencias`) | Listado con filtros, estado y actividad; formulario nombre, actividad, tipo, archivo y/o enlace, estado, observación. Extensiones permitidas definidas en modelo; descargas pasan por endpoint autenticado. Anulación confirma con diálogo nativo y conserva registro/archivo. |
| Reportes (`/reportes`) | Panel de opciones para resumen/actividad, asistencia y corte mensual; filtros por período/proyecto y exportación. Vistas detalladas muestran datos consolidados y enlaces a actividad/asistencia; exportaciones CSV/XLSX se descargan como archivo. |
| Análisis de grupos (`/analisis/grupos`) | Filtros y resultados agrupados por dictamen/miembro; navegación hacia miembros, actividades y asistencia, con exportaciones CSV/XLSX de cada nivel. |
| Calidad (`/calidad`) y Observaciones (`/observaciones`) | Panel de control de consistencia/completitud (faltantes de evidencia o datos) y listado de incidencias con filtros/exportación. Señala registros que requieren completar información. |
| Catálogos (`/catalogos`) | Gestión de opciones por tipo: listado, crear, editar, activar/desactivar; campos tipo, nombre, valor, orden y activo. Los valores se usan como opciones en otros módulos. |
| Cuenta (`/cuenta`) | Nombre y cambio de contraseña desde la sesión autenticada; se valida contraseña actual. |

## Controles, estados y mensajes

- Acciones primarias: Guardar/Registrar; secundarias: Volver/Cancelar, Ver/Editar; peligro: desactivar/anular/cerrar/eliminar. Formularios HTML POST/PUT/DELETE con token CSRF y spoofing de método Laravel.
- Éxitos e información se muestran como alertas inline. `warning` y `error` se representan en un overlay modal centrado con blur, foco inicial, botón “Entendido”, cierre con Escape o clic en el fondo. Duplicado puede mostrarse como aviso contextual sin modal. La confirmación de acciones destructivas aún usa el `confirm()` nativo del navegador en varias pantallas.
- Errores de campo se ubican bajo cada control, se marca el input inválido y se conserva entrada previa; errores generales se presentan como alerta. La navegación/guardar suele ser síncrona (ciclo request/redirect); no se encontró patrón global de spinners, polling ni notificaciones en vivo.
- Interacciones asíncronas confirmadas: `fetch` al elegir grupo organizacional en actividad carga participantes compatibles; carga GeoJSON para el mapa. El diseño no depende de dichas peticiones para el guardado principal.
- Formularios extensos de actividad y otros usan acordeones para reducir carga visual. No se observó autosave general. El borrador de listas se guarda en sesión del servidor, no como borrador persistente de actividad en base.

## Límites de esta lectura

Descripción derivada del código y estructura de vistas; no es una prueba manual visual en distintos navegadores/dispositivos. Para una evaluación final de accesibilidad visual, breakpoints y flujos de error conviene revisar la aplicación en ejecución con casos reales.
