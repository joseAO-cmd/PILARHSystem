# Auditoría de mapas GeoJSON del dashboard

## Comparación con la referencia Laravel

Se revisaron `resources/views/dashboard.blade.php`, `app/Services/AnaliticaService.php` y `app/Services/HondurasGeoJsonService.php` del sistema anterior. La referencia carga dos límites cartográficos independientes: ADM1 con 18 departamentos y ADM2 con 298 municipios. Primero presenta departamentos; al elegir uno, cambia el mapa al conjunto de municipios de ese departamento. Cada forma muestra conteos y distingue zonas con y sin registros. El resumen geográfico de personas prioriza la ubicación de la persona y usa la actividad como alternativa cuando falta.

## Hallazgos en el proyecto nuevo

- Los GeoJSON sí estaban publicados en `apps/web/public/maps` y sus hashes coinciden con los archivos de referencia. El fallo no era ausencia de cartografía.
- El mapa dibujaba los contornos de todos los municipios sobre el mapa departamental, sin cambiar de nivel ni filtrar municipios por el departamento seleccionado.
- El total municipal se infería sólo de los datos y no informaba cuántos departamentos/municipios estaban cubiertos, cuáles carecían de datos ni cuántas ubicaciones estaban incompletas o no emparejaban con el GeoJSON.
- La tabla de distribución repetía el prefijo «Departamento» en cada fila y no señalaba el estado de cobertura cartográfica.
- La inferencia municipio–departamento en campos de ubicación dependía sólo de un punto central; formas cóncavas o multipolígonos podían quedar fuera de su departamento.

## Cambios realizados

- Se verificó la cartografía ya publicada contra la fuente de referencia: 18 departamentos y 298 municipios. El dashboard ahora comprueba esos conteos antes de renderizar.
- Los mapas de actividades y personas ahora separan ADM1 y ADM2. Seleccionar un departamento abre sólo sus municipios; selector, navegación de regreso y selección de municipio mantienen la jerarquía explícita.
- Cada mapa informa cobertura frente al inventario GeoJSON, zonas con/sin registros, registros sin ubicación suficiente y nombres que no coinciden con la cartografía. Los conteos siguen los filtros del dashboard y el ámbito autorizado devuelto por API.
- El mapa ajusta la proyección al conjunto de límites visible; los polígonos tienen foco y selección por teclado. Se incluye atribución de fuentes y licencia que ya mostraba la referencia.
- La tabla de distribución muestra departamento y municipio directamente, sin prefijo engañoso.
- Los campos de ubicación siguen usando los GeoJSON existentes, y asignan municipios mediante punto representativo con búsqueda de respaldo por intersección de vértices.

## Validación

- GeoJSON: 18 departamentos y 298 municipios; hashes idénticos a la referencia; `npm run typecheck:web` correcto.
- `git diff --check` de los componentes revisados no encontró errores de whitespace; Git sólo advirtió la normalización de fin de línea en dos archivos ya editados.
- No se enviaron escrituras a la aplicación. La vista interactiva no se pudo verificar en el navegador local desde esta sesión; requiere volver a cargar el dashboard con los servicios activos.

## Alcance y limitaciones

La cobertura mide departamentos/municipios que tienen al menos un conteo asociado en el resultado filtrado. Un registro puede tener departamento válido y municipio faltante: cuenta para cobertura departamental y se señala como ubicación insuficiente para el detalle municipal. El cotejo de geometrías no cambia las etiquetas almacenadas en la base.
