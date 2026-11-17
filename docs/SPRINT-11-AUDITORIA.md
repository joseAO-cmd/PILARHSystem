# Sprint 11 — Auditoría de paridad funcional

Fecha de revisión: 16 de noviembre de 2026.

## Referencias examinadas

- Código de Laravel en `E:\MonitoringRegister\LaravelRegister`: `routes/web.php`, controladores y vistas Blade por módulo. La referencia estuvo autenticada en `http://localhost:8000`; se inspeccionó en modo de solo lectura, sin modificar datos. Se revisaron dashboard, lista y flujo de alta de actividades, personas y grupos.
- Libros PSDEL: se leyeron nombres de pestañas y encabezados únicamente. No se imprimieron filas personales.
- Reconstrucción Next.js/NestJS: rutas, componentes, DTO, servicios y esquemas Prisma actuales.
- Reglas de acceso y aislamiento del contexto de desarrollo del proyecto.

## CADE — correspondencia de módulos

| Módulo de referencia | Reconstrucción | Hallazgo de auditoría |
|---|---|---|
| Dashboard | `/` | Se confirmó en referencia el conjunto de filtros, métricas, mapas, gráficos, avance de indicadores, tablas de proyectos y distribución geográfica. La reconstrucción muestra la misma estructura funcional general; queda comparar cada gráfica y su cálculo con los mismos filtros. |
| Proyectos | `/proyectos` | Lista, formulario, detalle/acciones de edición y cierre; se conserva historial. |
| Personas | `/personas` | Lista, búsqueda, alta, detalle/edición y asignaciones. |
| Grupos y padrón | `/grupos`, `/administracion/padron` | Alta, consulta, edición, miembros y exportación; los grupos importados se filtran por pertenencia/autorización. |
| Actividades | `/actividades` | Conserva pasos de identificación, clasificación, ubicación, información y control, selección múltiple de indicadores, grupo del padrón y participantes. |
| Participaciones | `/participaciones/crear`, detalle de actividad | Alta individual/lista, verificación de duplicados, asistencia, edición y anulación. |
| Evidencias | `/evidencias` | Alta, consulta, enlace/archivo privado, descarga autorizada y anulación. |
| Indicadores | `/indicadores` | Alta, consulta, edición y desactivación con datos históricos. |
| Reportes y asistencia | `/analisis/reportes`, `/analisis/asistencia` | Filtros y exportaciones existentes; validar en recorrido autenticado que todos los filtros de la referencia se reflejan en cada salida. |
| Análisis de grupos | `/analisis/grupos` | Jerarquía de dictamen, grupo, actividad y asistencia con exportaciones. |
| Observaciones y calidad | `/observaciones`, `/calidad` | Consultas y filtros implementados; confirmar paridad visual/funcional en ejecución. |
| Catálogos | `/administracion/catalogos` | Administración de opciones del mismo ámbito. |
| Cuenta | `/perfil` | Gestión transversal; no está sujeta a paridad de administración histórica. |

El levantamiento previo de rutas y flujos CADE está ampliado en `docs/SPRINT-9-AUDITORIA.md`. La sesión de referencia autenticada permitió inspección de solo lectura de pantallas operativas; las demás acciones y variantes aún necesitan comparación módulo por módulo.

## PSDEL — campos fuente y cobertura

| Fuente | Cobertura confirmada en encabezados | Estado previo | Trabajo incorporado en esta revisión |
|---|---|---|---|
| Informe GAG, pestañas trimestrales | Identificación, ubicación, reuniones, antigüedad, población, ahorro, interés, multas, capital, préstamos, ratio, representantes, evaluación, capacitación, visitas y observaciones | Faltaba formulario de alta GAG y varios campos de trimestre; parte del mapeo del importador desplazaba columnas | Se añadió antigüedad como texto, alta/edición GAG, formulario trimestral para saldos, montos por mes, evaluación, capacitación y observaciones; se corrigieron índices y conservación de rubros; ahora se puede exportar el detalle trimestral |
| GAG retirados | Tipo, ubicación, fechas, población, ahorros, préstamos y motivo | Formulario ya cubría los encabezados del libro | Sin cambio funcional en esta revisión |
| PGAG | Ubicación, creación, GAG miembros, aportes, inversiones, gestión/roles, coordinación, representantes, voluntaria, evaluación y observaciones | Formulario omitía roles, representantes, voluntaria, frecuencia y rubros; no permitía capturar integrantes | Se agregaron controles, asociación consultable de GAG integrantes, alta/edición de PGAG y captura de evaluación |
| Participación de jornadas | Nombre, género, celular, lugar y actividad económica | Alta y exportación cubrían los encabezados | Sin cambio funcional en esta revisión |
| Jornadas y asistencia | El libro no aporta sesiones ni fechas de asistencia | Captura manual independiente, como se documentó al importar | Se conserva como flujo separado de la lista de personas |

## Incidencia de mapeo del libro GAG

La inspección por índice de columna mostró que el importador anterior guardaba como representante y voluntaria columnas desplazadas, y asignaba valores trimestrales de interés, multas, capital, préstamos, ratio y asistencia desde índices equivocados. También elegía columnas agregadas como parte de los montos mensuales. El cambio versiona la huella lógica a `v3` para que la misma carga idempotente pueda corregir los registros importados sin crear grupos o informes duplicados. La migración de `life_years` es aditiva.

Se generó y validó `Backups/psdel_sprint11_prechange.dump` antes de migrar. Las migraciones aditivas guardan la antigüedad textual; la importación lógica `v4` volvió a procesar los mismos libros y actualizó filas mediante claves de origen sin duplicarlas. Conteos actuales: 75 GAG, 177 informes trimestrales, 4 grupos retirados, 4 PGAG, 27 membresías y 561 participantes. La base registra ahora cuatro versiones/intentos de importación históricos; la fila más nueva corresponde al mapeo corregido.

## Cambios de paridad y adaptación móvil

- Se retiró el módulo «Consulta general» porque no existe en la navegación histórica; se eliminaron rutas, componentes y módulo API asociados.
- Las tablas compartidas ahora presentan cada fila como una tarjeta en pantallas pequeñas. Sus campos conservan etiqueta visible, texto con ajuste de línea y acciones táctiles; las tablas manuales del análisis y actividades exponen las mismas etiquetas móviles.
- La capa de tarjeta sólo cambia la presentación en ancho pequeño; conserva las columnas semánticas y el contenido accesible de escritorio.
- Las rutas de alta de participantes y asistencia ahora usan una selección específica de actividades publicadas; se retiró su dependencia de la consulta general, y el botón continúa al detalle autorizado de la actividad.

## Estado de los subsprints

### Sprint 11A — Paridad funcional CADE

Finalizado el 16 de noviembre de 2026. Se completó la matriz de 17 módulos en `configuracion/111-sprint_11a_paridad_modulos.md`, se incorporaron los filtros faltantes de actividades, personas, grupos y evidencias, el historial autorizado de proyectos y la exportación/impresión filtrada de integrantes. La inspección de navegador fue de solo lectura; no se guardaron, editaron ni anularon datos.

### Sprint 11B — Reglas de experiencia móvil

Pendiente de iniciar por instrucción del propietario. Alcance registrado: guía de diseño móvil, accesibilidad, formularios extensos, tablas, modales, navegación, breakpoints de 375/768/1024/1440 px, tema oscuro, movimiento reducido, y verificación visual de desbordamientos y recortes.

La revisión del informe trimestral y el panel de asistencia en navegador también forma parte de la verificación posterior de Sprint 11B. No se afirma que la validación visual de dispositivos haya ocurrido durante el Sprint 11A.

## Validación del cierre de Sprint 11A

- `npm run prisma:generate:psdel --workspace=@dcm/api`: correcto.
- `npm run typecheck:api`: correcto.
- `npm run typecheck:web`: correcto.
- `git diff --check` en los archivos fuente modificados de esta revisión: correcto.
- `npm run prisma:migrate:psdel:deploy --workspace=@dcm/api`: migraciones aditivas correctas.
- La importación PSDEL versión `v4` terminó con los mismos conteos fuente y sin exponer datos personales en consola.
- `pg_restore --list` reconoció 108 objetos del respaldo antes de la migración.
- No se ejecutaron pruebas automatizadas.
