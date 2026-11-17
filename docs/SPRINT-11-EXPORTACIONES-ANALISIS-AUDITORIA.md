# Auditoría de exportaciones de Análisis

## Funcionalidad de la referencia

Se revisaron los flujos de exportación de Laravel en `dashboard.blade.php`, `reportes/index.blade.php`, `reportes/actividad.blade.php`, `reportes/asistencia.blade.php`, `observaciones/index.blade.php` y `analisis/grupos*.blade.php`, junto con las rutas/controladores de reportes.

| Pantalla | Exportación de referencia |
|---|---|
| Dashboard | Imprimir / Guardar PDF, respetando filtros aplicados |
| Reportes | CSV, XLSX e imprimir / Guardar PDF, respetando filtros |
| Detalle de actividad | CSV, XLSX e imprimir / Guardar PDF |
| Lista de asistencia | CSV, XLSX e imprimir / Guardar PDF; incluye identidad, sexo, edad, organización, asistencia, firma y observaciones |
| Observaciones | CSV, XLSX e imprimir / Guardar PDF, con filtros |
| Participaciones de grupos | CSV, XLSX e imprimir / Guardar PDF, con filtros; vistas de detalle exportan sus datos correspondientes |
| Indicadores y calidad | La referencia no presenta botones de exportación en esas pantallas |

## Cambios en la reconstrucción

- El dashboard ahora presenta la acción visible **Imprimir / Guardar PDF**.
- Reportes presenta CSV/XLSX/PDF en la parte superior y transmite los filtros activos a la exportación de actividades.
- El detalle de actividad incluye CSV/XLSX/PDF para la lista de asistencia. El selector de asistencia ahora abre ese reporte y no la consulta general de actividades.
- Se añadió `activityId` validado al endpoint de exportación. El tipo `attendance` limita filas a esa actividad y usa los filtros de área y propiedad del usuario, igual que otras exportaciones autorizadas.
- La lista exportada contiene actividad, proyecto, fecha, equipo técnico, código de participación, nombre, identificación, sexo, edad, organización, asistencia, firma y observaciones. Se mantiene la protección contra fórmulas CSV, el límite de 5,000 filas y la auditoría de la acción.
- Observaciones y participaciones de grupos ya contaban con CSV/XLSX/PDF filtrados; sus controles se conservaron. Indicadores y calidad no recibieron controles nuevos porque la referencia no los tiene.

## Validación

- `npm run typecheck:api`: correcto.
- `npm run typecheck:web`: correcto.
- `git diff --check` sobre los archivos intervenidos: correcto (Git informó únicamente la conversión habitual LF/CRLF).
- No se ejecutaron pruebas automatizadas ni se generaron archivos usando datos personales.
