# Auditoría de pantallas de consulta

Fecha: 2026-11-17  
Comparación: vistas Laravel CADE en `E:/MonitoringRegister/LaravelRegister` y pantallas Next/Nest actuales.

## Resultado

En Laravel, **Personas**, **Actividades**, **Grupos** y **Proyectos** abrían una ficha en una ruta propia. La reconstrucción mostraba varias fichas al final del mismo listado. Los botones y enlaces de consulta ya navegan a páginas dedicadas; dichas páginas ocultan el listado y ofrecen regreso al módulo.

| Módulo | Flujo histórico | Flujo nuevo después del ajuste |
| --- | --- | --- |
| Actividades | `/actividades/{id}` con información, participaciones, asistencia/firma, evidencias y acciones. | `/actividades/[activityId]`; ficha separada, participantes y acciones. Enlaces antiguos `?activity=` redirigen a esta ruta. |
| Personas | `/personas/{id}` con ficha e historial. | `/personas/[personId]`; ficha e historial separados. El enlace de actividad del historial abre su ficha. |
| Grupos | `/grupos/{id}` con integrantes, filtros, exportación e impresión. | `/grupos/[groupId]`; detalle e integrantes separados. El nombre del grupo enlaza al detalle. |
| Proyectos | `/proyectos/{id}` con campos y actividades relacionadas. | `/proyectos/[projectId]`; ficha y actividades separadas. |
| Evidencias | La consulta es un listado; no existe pantalla histórica `show`. Descargar abre el soporte autorizado, y el código de actividad abre su ficha. | Se conserva el listado con Descargar/Abrir enlace, edición, revisión y anulación; se agregó la columna Actividad, que abre `/actividades/[activityId]`. |
| Reportes y asistencia | Rutas de desglose para reporte de actividad y asistencia. | Mantienen pantallas dedicadas (`/analisis/reportes/[activityId]` y flujo de asistencia). Sus enlaces a la actividad usan la ficha nueva. |
| Calidad | Listado de señales enlazado a actividades. | “Abrir actividad” navega a `/actividades/[activityId]`. |
| PSDEL | No existe implementación Laravel de referencia; los flujos se derivan de los libros XLSX aprobados para PSDEL. | Se mantiene separado y sin extrapolarle las pantallas CADE. |

## Archivos principales

- Rutas dedicadas: `apps/web/src/app/actividades/[activityId]/page.tsx`, `personas/[personId]/page.tsx`, `grupos/[groupId]/page.tsx`, `proyectos/[projectId]/page.tsx`.
- Componentes de consulta: `ActivitiesContent.tsx`, `PeopleContent.tsx`, `GroupsContent.tsx`, `ProjectsContent.tsx`, `EvidencesContent.tsx`.
- Los endpoints siguen aplicando el área y permisos del usuario; las rutas no reemplazan la autorización de servidor.

## Validación y límite

- `npm run typecheck:web`: correcto.
- `git diff --check` en los archivos de esta revisión: correcto.
- El navegador de prueba local redirigió a login sin sesión, así que no se pudo completar una inspección visual autenticada del nuevo flujo. No se modificaron registros.
