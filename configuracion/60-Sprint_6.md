# Sprint 6 — Grupos, padrones, indicadores y evidencias

## Contexto

Completar las relaciones y datos complementarios que alimentan calidad, análisis e historial. El esquema documentado tiene diferencias respecto de migraciones/código y contempla archivos privados; reconciliar y validar antes de introducir nuevas columnas o importar fuentes.

## Subsprints

### 6.1 Grupos y dictámenes

- Implementar grupos locales, grupos de dictamen y relación con proyecto/ubicación.
- Respetar unicidad, estados y bajas conservadoras; validar que grupo y proyecto pertenecen al mismo ámbito.
- Presentar relaciones relevantes en detalle sin exponer datos de otra área.

### 6.2 Padrones y membresías

- Reconciliar tablas de `grupos_padron`, `membresias_padron` y `membresias_manuales` con migraciones activas.
- Definir importación repetible con validación de columnas, formato, encoding, filas inválidas y vista previa antes de confirmar.
- Conservar procedencia/fila fuente y evitar duplicados; separar datos importados de asociaciones/correcciones manuales.
- Tratar datos personales con acceso mínimo y auditoría apropiada.

### 6.3 Indicadores

- Crear/configurar indicadores por proyecto o transversales con unidad, meta, tipo de medición, sexo opcional, orden y estado.
- Vincular actividad e indicador según relación N:M; validar alcance y ámbito.
- Implementar cálculos reproducibles para personas únicas, participaciones, asistentes, actividades y personas nuevas.
- Mostrar fórmula, rango de fechas, filtros y fuente del resultado; no almacenar un agregado desactualizado como verdad.

### 6.4 Evidencias y archivos privados

- Implementar metadatos, tipos admitidos y estados de revisión; validar tamaño, extensión y MIME real.
- Guardar en almacenamiento privado con nombre aleatorio y ruta no controlada por cliente; descargar sólo tras permiso de ámbito, propiedad y rol.
- Proteger enlace externo, evitar esquemas peligrosos y no renderizar contenido activo desde el mismo origen.
- Compensar fallos entre almacenamiento y base; anular conservando historial en vez de borrar inadvertidamente.

### 6.5 Calidad y trazabilidad

- Definir chequeos de integridad y faltantes: actividad sin evidencia, participación, campos clave y relaciones inválidas.
- Mostrar faltantes accionables, distinguiendo error, advertencia e información.
- Asegurar que auditoría identifica actor/entidad/cambio sin almacenar secretos o adjuntos en texto.

## Entregables

- Módulos de grupos, padrón/membresías, indicadores y evidencia.
- Importación validada y repetible con resumen de resultados.
- Cálculos documentados y controles iniciales de calidad de datos.

## Criterios de aceptación

- Importar el mismo archivo dos veces no duplica silenciosamente relaciones ni pierde procedencia.
- Todas las relaciones y descargas respetan el ámbito; archivos no son accesibles por URL pública directa.
- Indicadores usan las reglas documentadas para borradores, anulaciones, asistencia y personas únicas.
- Fallo parcial de archivo/base deja un estado recuperable y trazable.

## Dependencias y bloqueos

Depende de Sprint 5 y de esquema reconciliado. Confirmar límites/tipos de archivo y alcance operativo del proceso de importación antes de cerrar validaciones.
