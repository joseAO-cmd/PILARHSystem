# Auditoría de acciones en consultas

Fecha: 2026-11-17  
Referencia: aplicación Laravel autenticada en `localhost:8000`; reconstrucción Next/Nest autenticada en `localhost:8100` y código de ambos proyectos.

## Resultado por módulo

| Módulo / registro | Acciones de referencia | Acciones de la reconstrucción y paridad |
| --- | --- | --- |
| Actividades | Ver, Editar, Eliminar. En el detalle: agregar participante, agregar por lista, registrar evidencia, Editar, abrir Calidad; participaciones y evidencias tienen sus propias acciones. | La tabla muestra Ver, Editar y Eliminar. Ver carga ficha y participaciones; Editar carga la actividad antes de mostrar el formulario; Eliminar abre confirmación y anula conservando historial. El detalle conserva Agregar participante (alta individual), Agregar por lista (padrón vinculado, con selección múltiple), + Evidencia (alta precargada), Editar y abrir Calidad. Participaciones tienen Detalles, Editar y Eliminar; organización, cargo y observaciones son editables, y asistencia/firma se actualizan en línea. Consultar evidencias y Ver módulo de calidad abren sus vistas filtradas a esa actividad. |
| Personas | Tabla: Ver y Editar. Ficha: Editar y Eliminar. | La tabla conserva Ver y Editar; la ficha ofrece Editar y Eliminar/Reactivar. Eliminar desactiva la ficha y conserva historial. Las acciones de escritura se ocultan si la sesión no creó ni tiene asignada la ficha, salvo administrador. |
| Grupos | Editar y Eliminar; el detalle consulta integrantes y exporta. | Ver (acceso directo al detalle), Editar y Eliminar. Eliminar desactiva el grupo con confirmación para conservar membresías/historial; Reactivar recupera su disponibilidad. El detalle sigue filtrando y exportando integrantes. |
| Evidencias | Descargar/abrir soporte, Editar y Anular. | Descargar o abrir enlace, Editar y Anular. Se agregó edición con metadatos, enlace o reemplazo de archivo, validación de tipo/tamaño y auditoría. Ya anuladas muestran su estado, sin acciones que la API rechazaría. Revisión completa/reapertura queda sólo para administradores. |
| Participaciones dentro de actividad | Detalles, Editar, Eliminar. | Se agregaron los tres botones. Detalles presenta los datos históricos; Editar permite datos observacionales y de organización/cargo. Fecha se mantiene vinculada a la actividad, mientras asistencia y firma se pueden cambiar directamente. Eliminar anula para mantener trazabilidad. |
| Proyectos | Lista: Ver y Editar. Ficha: Editar y Cerrar proyecto. | Ver detalle, Editar y Cerrar proyecto están en la tabla y el detalle. El cierre solicita confirmación y conserva registros; el detalle cambia inmediatamente a cerrado y deja de ofrecer nuevas actividades. Nueva actividad es un acceso directo al formulario con el proyecto precargado. |
| Indicadores | Editar y Desactivar. | Editar y Desactivar/Activar conservan los resultados históricos. |
| Catálogos | Editar y Desactivar. | Editar y Desactivar/Activar; las referencias existentes permanecen válidas. |
| Observaciones, reportes y análisis | Las tablas de consulta no muestran acciones de escritura por fila; exponen exportación, impresión y enlaces de desglose. | Se conservan exportación e impresión; los enlaces de desglose abren reportes de actividad/asistencia. |

## Decisiones de equivalencia

- «Eliminar» en personas, actividades, grupos y participaciones usa la acción segura del sistema nuevo: desactivar o anular con historial, sin borrar permanentemente datos relacionados. El diálogo explica el efecto antes de confirmar.
- La consulta de personas lista sólo registros que el usuario puede consultar; las acciones de edición se muestran únicamente para fichas propias/asignadas o para administradores. Nest vuelve a validar cada operación.
- Se conservaron accesos directos que mantienen el contexto: **Ver** abre el detalle de grupo, **Nueva actividad** precarga el proyecto, **Agregar por lista** registra varias personas de una vez, y los accesos a evidencia/calidad filtran la actividad elegida. No se duplicaron Eliminar/Cerrar en las filas cuando la referencia los ubica dentro de la ficha.
- No se ejecutó ninguna operación de anulación/eliminación sobre los datos existentes durante la inspección.

## Verificación

- Referencia autenticada: la consulta de actividades mostró Ver, Editar y Eliminar en cada registro y filtros/paginación. La reconstrucción autenticada mostró el mismo conjunto de acciones en las filas de actividad.
- Revisión de vistas/rutas antiguas contra handlers, rutas Nest y componentes Next para cada acción de la tabla.
- `npm run typecheck:web`: correcto.
- `npm run typecheck:api`: correcto.
- No se enviaron formularios de escritura ni se alteraron registros reales.
