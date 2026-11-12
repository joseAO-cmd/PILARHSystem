# Sprint 1 — Descubrimiento, arquitectura y datos confiables

> Ejecución completada el 12-nov-2026. Las decisiones y hallazgos están en `11-Sprint_1-Resultados.md`. El propietario confirmó reconstrucción limpia con Next.js + Tailwind, NestJS y PostgreSQL; los datos actuales se cargarán tras finalizar el producto. La verificación de la instancia PostgreSQL exacta y su respaldo se difiere a la preparación de esa carga, ya que no se migrarán datos durante el desarrollo.

## Contexto

Fijar el alcance y despejar contradicciones antes de construir. La documentación inicial propone Next.js; el contexto backend describe Laravel y un esquema PostgreSQL con diferencias entre migraciones y base observada. El workspace disponible aún no contiene la aplicación. Este sprint termina con una decisión verificable y una base de datos entendida, sin migrar ni modificar producción.

## Subsprints

### 1.1 Confirmar alcance y arquitectura

- Acordar si se implementa un producto nuevo con Next.js + Tailwind o se continúa el sistema Laravel + Blade descrito en el contexto.
- Confirmar si la meta es reconstrucción limpia o evolución de un producto con usuarios/datos existentes.
- Confirmar la semántica de `user`/`operador`, el alcance de cada administrador CADE/PSDEL y la regla de propiedad (“sus registros” y registros vinculados).
- Registrar decisiones, responsables, supuestos y decisiones aplazadas. Ninguna ambigüedad se resuelve silenciosamente con una dependencia nueva.

### 1.2 Inventariar código y entorno real

- Inspeccionar árbol de código, configuración, archivos de dependencias, Docker, variables de ejemplo, rutas, modelos y migraciones en el repositorio de implementación elegido.
- No mostrar ni copiar secretos del `.env`. Leer sólo los nombres de variable y confirmar con el propietario qué fuente de datos es autoritativa.
- Determinar qué versión de base hay en el entorno objetivo, qué volúmenes contienen datos y cómo se respalda/restaura.
- Distinguir hallazgos verificados de descripciones heredadas en `BACKENDCONTEXT.md`/`UICONTEXT.md`.

### 1.3 Reconciliar esquema y diccionario

- Comparar esquema real con `Dictionary.md` y migraciones disponibles, incluyendo `actividades.indicador_id`, `actividades.grupo_padron_id`, `personas.tipo_registro` y membresías.
- Resolver la discrepancia de base `monitoring_register` vs. `registro_monitoreo` mediante confirmación, no mediante conjetura.
- Proponer migraciones aditivas y reversibles; identificar columnas faltantes, índices, FKs, datos huérfanos y duplicados antes de tocar datos.
- Crear plan de respaldo, migración, verificación y reversión. No ejecutar cambios sobre una base activa dentro de este sprint.

### 1.4 Definir límites de dominio y datos

- Documentar módulos: cuentas, ámbitos, proyectos, actividades, personas, participaciones, grupos/padrones, indicadores, evidencias, consulta/análisis y auditoría.
- Definir claves de ámbito y cómo se propagan a cada entidad relacionada; ninguna relación puede cruzar CADE y PSDEL.
- Definir matriz rol × acción × ámbito × propietario, incluida exportación y descarga de evidencia.
- Acordar identificadores expuestos, estados y reglas de baja lógica, duplicidad y conteos.

### 1.5 Preparar reglas de proyecto

- Proponer estructura modular por capas ajustada al stack aprobado.
- Establecer convención para migraciones, servicios, políticas, validación, logging y nombres de rutas.
- Definir política de dependencias: versiones estables exactas, lockfile y revisión de necesidad/licencia; no instalar librerías aún.

## Entregables

- Decisión de arquitectura aprobada y nota de alcance.
- Inventario del código y el entorno real, fuente de datos autoritativa identificada.
- Matriz de autorización y diagrama/nota de relaciones con ámbito.
- Informe de diferencias entre esquema y diccionario, con plan de migración, respaldo y reversión.
- Esqueleto de decisiones técnicas (ADR) para decisiones posteriores.

## Criterios de aceptación

- No queda ambigua la elección Laravel o Next.js para arrancar implementación.
- La base correcta y el esquema real están identificados sin exponer secretos.
- CADE/PSDEL, rol y propiedad tienen reglas escritas para lectura, edición, listado, exportación y archivos.
- Riesgos de esquema quedan priorizados y hay plan reversible antes de cualquier migración.

## Dependencias y bloqueos

Requiere acceso de lectura al repositorio y metadatos del entorno de base. La arquitectura y la base actual como fuente de datos fueron confirmadas por el propietario; el nombre/configuración exactos y el respaldo se verificarán antes de la carga posterior. No iniciar una migración ni carga de datos hasta completar ese inventario y aprobar la reversión.
