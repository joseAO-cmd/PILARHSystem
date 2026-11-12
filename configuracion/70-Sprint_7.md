# Sprint 7 — Consulta, análisis, calidad y reportes

## Contexto

Hacer que los datos autorizados sean fáciles de encontrar e interpretar. Los filtros y agregados también son superficie de seguridad: sus conteos, sugerencias, exportaciones y gráficas deben aplicar el mismo ámbito y propiedad que los listados.

## Subsprints

### 7.1 Consultas y filtros

- Implementar consulta de actividades, personas, grupos, participaciones y evidencias con búsqueda, orden, paginación y filtros de propósito.
- Mantener filtros/posición al volver cuando no filtre datos de terceros; ofrecer limpiar y mostrar filtros activos.
- Parametrizar ordenamiento y filtros permitidos; limitar longitud y frecuencia de búsqueda.
- Sustituir etiquetas «otros técnicos» por «técnicos de campo» en campos visibles, ayudas, encabezados y exportaciones.

### 7.2 Dashboard y métricas

- Mostrar métricas por proyecto, período y ubicación con definición visible y fecha/rango aplicado.
- Diferenciar actividad, participación, asistencia y persona única; excluir borradores/anulados según reglas.
- Incluir tabla alternativa y leyendas para gráficos, unidades y valores; no usar sólo color.
- Evitar revelar valores del área opuesta mediante agregados pequeños o filtros indirectos.

### 7.3 Reportes y exportaciones

- Implementar CSV/XLSX según alcance aprobado, con nombres seguros de archivo, encabezados, codificación y límites de filas.
- Aplicar autorización a cada exportación; proteger contra fórmulas ejecutables en hojas de cálculo y exposición de campos personales.
- Registrar quién exportó, cuándo, ámbito y filtros relevantes sin almacenar el contenido completo.
- Entregar descargas grandes con progreso/errores y autorización en el momento de generar y descargar.

### 7.4 Vista de calidad

- Priorizar faltantes y duplicados con enlaces a corrección autorizada.
- Diferenciar problemas corregibles de estados informativos y ofrecer filtros consistentes.
- Medir que los resultados de calidad no cuentan evidencia anulada ni participación inactiva.

### 7.5 Ajustes de rendimiento y accesibilidad

- Revisar consultas SQL, índices, N+1, paginación, carga de relaciones y límites de exportación.
- Usar skeleton/progreso sólo en carga real; reservar espacio para contenido asíncrono.
- Probar teclado, lector de pantalla, encabezados ordenables accesibles y alternativa tabular de visualizaciones.

## Entregables

- Módulos de consulta y análisis con filtros claros, indicadores y estados vacíos.
- Reportes/exportaciones protegidos y definición funcional de métricas.
- Resumen de rendimiento y accesibilidad encontrado durante revisión.

## Criterios de aceptación

- Resultados, contadores, sugerencias, gráficos y archivos obedecen ámbito, rol y propiedad.
- Filtros combinados no causan errores ni conteos contradictorios; reset devuelve un estado útil.
- Exportación escapa valores peligrosos y excluye datos sin autorización.
- La página sigue operable con teclado y a 375 px, además de escritorio.

## Dependencias y bloqueos

Depende de Sprint 5 y 6, y de definiciones de indicadores/privacidad. No incorporar librerías de gráficos o tablas sin confirmar necesidad y costo.
