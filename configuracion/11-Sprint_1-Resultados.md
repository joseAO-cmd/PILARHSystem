# Sprint 1 — Resultados y decisiones

**Estado: completado (12-nov-2026).** Las decisiones de alcance y arquitectura están registradas. No se conectó ni modificó ninguna base de datos; la incorporación de datos históricos se hará después de finalizar el producto.

## 1.1 Alcance y arquitectura

- **Decisión confirmada por el propietario (12-nov-2026):** producto web con Next.js + Tailwind en frontend, NestJS en backend y PostgreSQL. Laravel/Blade queda como documentación de un estado histórico, no como arquitectura objetivo. No se inicia migración de datos desde ese sistema sin inventario, mapeo y aprobación.
- **Alcance funcional documentado:** sistema interno en español para gestionar actividades de monitoreo, personas, participaciones, grupos/padrones, indicadores, evidencias, consultas, análisis y auditoría. Los ámbitos CADE y PSDEL permanecen aislados.
- **Roles de producto:** `administrador` y `user`. El rol técnico histórico `operador` necesita mapeo explícito en caso de reutilizar cuentas o datos. No hay autorregistro; los administradores gestionan cuentas de su propio ámbito. Deshabilitar cuenta conserva datos e invalida sesiones.
- **Decisión confirmada por el propietario (12-nov-2026):** reconstrucción completamente limpia. La información de la base actual se incorporará una vez finalizado el nuevo proyecto; no se conectará, copiará ni migrará la base histórica durante la construcción. El workspace actual no contiene el código de la aplicación Laravel.
- **Decisión confirmada por el propietario (12-nov-2026):** un usuario estándar puede crear, consultar, editar y anular sus propios registros. En registros compartidos, sólo puede acceder si fue asignado explícitamente. El administrador tiene acceso a los registros del ámbito propio.

## 1.2 Inventario local verificado

- En la raíz hay `.gitignore`, `README.md`, `AGENTS.md`, `configuracion/`, `.agents/` y `public/`.
- `configuracion/` contiene documentos de requisitos, UX, backend, diccionario de datos y ocho planes de sprint. `public/` contiene el logo institucional referenciado por el contexto.
- No se encontraron en el workspace `package.json`, archivos de aplicación Next.js/NestJS, `docker-compose`, código Laravel, migraciones ejecutables, archivos `.env.example` ni configuración de conexión a PostgreSQL.
- Git está inicializado y la rama reportada es `main` con upstream `origin/main`; los documentos/contextos actuales aparecen como archivos no rastreados en el estado observado. No se creó commit.
- No se leyeron ni mostraron secretos. No hay configuración local disponible para identificar una conexión de base de datos.

## 1.3 Evidencia documental de base y esquema

El propietario confirmó que la base de datos actual es la fuente de información para una carga posterior al terminar el producto. `Dictionary.md` registra una consulta a PostgreSQL en el contenedor `registro_monitoreo_db`, base `registro_monitoreo`, esquema `public`, con 23 tablas (12-nov-2026). `BACKENDCONTEXT.md` también registra que una configuración Laravel declara `monitoring_register`. El workspace no ofrece conexión para volver a inspeccionar esos entornos; por tanto, se toma el diccionario como inventario documental para planificación, y se verificará la instancia exacta y el esquema al preparar la carga final. Estos datos no son dependencia de la reconstrucción.

Discrepancias descritas que deberán comprobarse contra la fuente antes de la carga final:

1. La configuración Laravel documentada declara `monitoring_register`, mientras el contenedor inventariado usa `registro_monitoreo`.
2. El diccionario informa que faltan en el esquema consultado `actividades.indicador_id`, `actividades.grupo_padron_id` y `personas.tipo_registro`, pese a estar declaradas en código/migraciones. También hay migraciones registradas hasta octubre aunque se describen tablas/cambios posteriores.
3. Debe comprobarse la constraint real de `actividades.grupo_padron_id` y detectar huérfanos/duplicados antes de proponer DDL.
4. `Dictionary.md` enumera relaciones y reglas heredadas; no prueba que la base disponible hoy coincida con esa descripción.

### Plan seguro para la carga posterior (fuera del desarrollo de la aplicación)

1. Al finalizar el producto, confirmar la instancia/base fuente exacta y obtener autorización de lectura/exportación; resolver entonces la discrepancia `monitoring_register` vs `registro_monitoreo`.
2. Obtener respaldo verificable de la fuente y probar restauración en un entorno aislado; no se ejecuta migración en producción.
3. Inventariar y exportar datos necesarios, protegidos, con metadatos de esquema y conteos; minimizar exposición de datos personales.
4. Mapear al esquema nuevo, documentar transformaciones y medir huérfanos/duplicados antes de cargar.
5. Preparar carga repetible en un entorno de ensayo, controles de integridad y reporte de conciliación. Aprobación del propietario antes de cargar el entorno final, con respaldo y plan de reversión.

## 1.4 Límites de dominio y autorización (base para aprobación)

### Módulos

Identidad/cuentas, ámbitos, proyectos, actividades, personas, participaciones, grupos/padrones y membresías, indicadores, evidencias, consultas/análisis/reportes y auditoría. Los módulos de consulta no constituyen una vía de acceso aparte: heredan las mismas políticas de ámbito, rol y propiedad.

### Invariantes de ámbito

- El ámbito confiable proviene de la cuenta/sesión validada en servidor; no se acepta `area_id`, rol o propietario enviado por el cliente como autoridad.
- Toda búsqueda, relación, exportación y descarga queda limitada al ámbito de la sesión. Toda FK entre entidades de negocio debe pertenecer al mismo ámbito; se rechaza la operación si falta contexto o hay mezcla.
- El ámbito activo se muestra en la interfaz, pero ocultar datos/acciones en UI no reemplaza autorización del servidor.
- **Pendiente de diseño de datos:** determinar si cada entidad lleva `area_id` directo, si se deriva de proyecto/actividad u otra relación, y cómo se garantiza la invariante también en la base PostgreSQL.

### Matriz provisional de permisos

`A` = administrador del mismo ámbito; `U` = usuario estándar del mismo ámbito. El filtrado por ámbito aplica en todas las celdas. “Propios” significa registros cuya propiedad queda asociada al usuario en servidor, sujeto a definición de registros vinculados.

| Acción | A | U | Límite/nota |
|---|---|---|---|
| Consultar/listar registros de negocio | Todos los del ámbito | Propios | Sin inferir ni enumerar registros del otro ámbito |
| Crear registro | En el ámbito propio | En el ámbito propio | El actor/ámbito se establece en servidor |
| Ver, editar o anular registro | Todos los del ámbito | Propios | Baja lógica/conservación histórica donde lo establece el dominio; propiedad vinculada pendiente de aprobación |
| Buscar, analizar o exportar | Todos los del ámbito | Sólo datos propios | Exportación usa exactamente el mismo alcance que pantalla/API |
| Ver/descargar evidencia | Evidencias autorizadas del ámbito | Evidencias de registros propios autorizados | Archivo privado; validar autorización al descargar |
| Crear/editar/deshabilitar cuentas | Cuentas del ámbito propio | No permitido | No autorregistro; deshabilitar conserva información y revoca sesiones |
| Cambiar contraseña | La propia | Sólo primer acceso/recuperación institucional | U no cambia desde perfil; administrador sí puede cambiar la propia |
| Cambiar ámbito/rol o administrar CADE y PSDEL simultáneamente | No permitido como operación ordinaria | No permitido | Asignación inicial de administradores desde secrets de entorno; sin escalada por entrada del cliente |

La matriz refleja las decisiones confirmadas por el propietario y debe implementarse en policies/endpoints del servidor.

### Datos y estados a conservar

- Códigos funcionales únicos `ACT-…`, `P-…` y participación; evitar generar identificadores expuestos mediante conteos concurrentes.
- Participación anulada no cuenta; asistentes requieren participación activa y `asistio=true`; duplicados sólo con excepción explícita; actividades borrador fuera de consolidados.
- Evidencia se anula con trazabilidad; indicadores se desactivan; cerrar proyecto conserva histórico; deshabilitar usuario no elimina/reasigna datos.
- Auditar cambios sensibles con actor, entidad, campo y fecha, sin secretos/tokens ni contenido excesivo.

## 1.5 Decisiones técnicas iniciales (ADR)

- Módulos por dominio y capas: presentación Next.js; API/casos de uso NestJS; dominio/policies y validación de servidor; infraestructura PostgreSQL, archivos privados, correo, sesiones y auditoría.
- Dependencias fijadas a versión estable exacta y lockfile. No se instalaron paquetes. Cada biblioteca adicional se justifica y se acuerda según `AGENTS.md` y `configuracion/03-DevInstructions.md`.
- Autorización en cada endpoint/caso de uso; validación de DTO en servidor, consultas parametrizadas/ORM, secretos por entorno, cookies seguras/CSRF según estrategia de sesión elegida, archivos privados y logs sin datos sensibles.
- La estrategia de identidad/sesión (sesión server-side o tokens en cookie segura) y cualquier infraestructura adicional quedan para un ADR específico; no se asume JWT ni una biblioteca antes de decidir su necesidad.
- Interfaz conforme al contexto de UI/UX y la skill `.agents/skills/ui-ux-pro-max/SKILL.md`; esta tarea no implementó interfaz.

## Carga de datos al finalizar el producto

Antes de incorporar la información al producto terminado, confirmar cuál instancia/base contiene los datos fuente y aclarar `monitoring_register` frente a `registro_monitoreo`; hacer respaldo, mapear al esquema nuevo, ensayar la carga y documentar conciliación y reversión. Esto queda fuera del desarrollo de la reconstrucción y no bloquea el Sprint 2.

No se deben proporcionar credenciales por chat ni escribirlas en este archivo.
