# Diccionario de datos — Registro de Monitoreo

## Alcance y fuente

Inventario consultado en PostgreSQL del contenedor `registro_monitoreo_db`, base `registro_monitoreo`, esquema `public`, el 12 de noviembre de 2026. Contiene 23 tablas: tablas de negocio, migraciones y soporte de Laravel. Tipos, nulabilidad y relaciones reflejan la base activa; las descripciones son interpretación funcional contrastada con modelos, migraciones y servicios Laravel. `?` indica que la columna admite `NULL`; los identificadores `id` son claves sustitutas. `timestamp without time zone` es el tipo real de fechas/horas de auditoría.

## Mapa de relaciones

- `proyectos` 1:N `actividades`; 1:N `indicadores`; 1:N `participaciones`; 1:N `grupos`.
- `catalogos` 1:N `personas` mediante `sexo_id`; 1:N `actividades` mediante `tipo_actividad_id`, `modalidad_id`, `estado_id`; 1:N `indicadores` mediante `sexo_id`.
- `actividades` 1:N `participaciones`, 1:N `evidencias`; N:M `indicadores` por `actividad_indicador`; N:1 `grupos_padron` mediante `grupo_padron_id` (FK presente en código/migraciones; confirmar constraint activa en la sección de discrepancias).
- `personas` 1:N `participaciones`; 1:1 opcional con `membresias_padron` y con `membresias_manuales` (cada tabla tiene `persona_id` único).
- `grupos_padron` 1:N con ambas tablas de membresía.
- `grupos_dictamenes` 1:N `grupos`; `users` 1:N `evidencias` vía `registrado_por` y 1:N `historial_cambios` vía `user_id`.
- `historial_cambios.entidad_tipo` + `entidad_id` es una referencia polimórfica lógica sin FK a cada tabla de negocio.

## Tablas de negocio

### `actividades` — eventos, talleres, visitas y reuniones

PK `id`; único `id_actividad`; FK `proyecto_id → proyectos.id` (RESTRICT), `tipo_actividad_id`, `modalidad_id`, `estado_id → catalogos.id` (SET NULL); `indicador_id → indicadores.id` y `grupo_padron_id → grupos_padron.id` se declaran en migraciones. Campos:

| Campo | Tipo | Nulo | Significado |
|---|---|---:|---|
| `id` | bigint | No | Identificador interno autoincremental. |
| `id_actividad` | varchar(255) | No | Código público, generado como `ACT-00001`. |
| `proyecto_id` | bigint | No | Proyecto al que pertenece. |
| `fecha` | date | No | Fecha de realización. |
| `hora_inicio`, `hora_finalizacion` | time | Sí | Horario del evento. |
| `responsable_tecnico` | varchar(255) | No | Técnico principal responsable. |
| `otros_tecnicos` | text | Sí | Otros técnicos asociados. |
| `tipo_actividad_id` | bigint | Sí | Catálogo `tipo_actividad`. |
| `componente`, `resultado`, `actividad_poa` | varchar(255) | Sí | Vinculación al marco lógico/plan operativo. |
| `area_tematica`, `tema`, `subtema` | varchar(255) | Sí | Clasificación temática. |
| `modalidad_id` | bigint | Sí | Catálogo de modalidad. |
| `metodologia` | varchar(255) | Sí | Método de trabajo. |
| `departamento`, `municipio`, `aldea`, `caserio`, `comunidad`, `microcuenca` | varchar(255) | Sí | Ubicación administrativa/local. |
| `latitud`, `longitud` | numeric | Sí | Coordenadas del evento. |
| `objetivo`, `descripcion`, `observaciones` | text | Sí | Propósito, detalle y notas. |
| `estado_id` | bigint | Sí | Catálogo `estado_actividad`; valor `borrador` excluido de los consolidados. |
| `responsable_registro` | varchar(255) | Sí | Nombre o identificación textual de quien registró (sin FK). |
| `fecha_registro` | timestamp | Sí | Momento de registro funcional. |
| `created_at`, `updated_at` | timestamp | Sí | Marcas Laravel. |

El código espera además un `indicador_id` legado y `grupo_padron_id`, declarados por migraciones que no aparecen aplicadas en la tabla `migrations` activa; ninguno de esos campos figura en la estructura actual consultada. La relación N:M `actividad_indicador` sí existe.

### `catalogos` — listas de opciones administrables

PK `id`; único compuesto `(tipo,nombre)`. Valores de tipo conocidos: tipo de actividad, sexo, modalidad, estado de actividad, rango de edad, tipo/estado de evidencia.

| Campo | Tipo | Nulo | Significado |
|---|---|---:|---|
| `id` | bigint | No | Identificador. |
| `tipo` | varchar(255) | No | Grupo semántico del elemento. |
| `nombre` | varchar(255) | No | Etiqueta presentada en interfaz. |
| `valor` | varchar(255) | Sí | Código alternativo utilizado por reglas de negocio. |
| `orden` | integer | No | Orden de presentación (default 0). |
| `activo` | boolean | No | Si aparece como opción vigente (default true). |
| `created_at`, `updated_at` | timestamp | Sí | Auditoría Laravel. |

### `evidencias` — archivos/enlaces vinculados a actividades

PK `id`; FK `actividad_id → actividades.id` (RESTRICT), `registrado_por → users.id` (SET NULL).

| Campo | Tipo | Nulo | Significado |
|---|---|---:|---|
| `id` | bigint | No | Identificador. |
| `actividad_id` | bigint | No | Actividad asociada. |
| `tipo` | varchar(255) | No | Clasificación: lista, fotografía, video, informe, acta, georreferencia, producto u otro. |
| `archivo_path` | varchar(255) | Sí | Ruta privada del archivo en disco local. |
| `enlace` | varchar(255) | Sí | URL de evidencia externa. |
| `estado` | varchar(255) | No | Estado de revisión (`pendiente` por defecto; también `completa`). |
| `observaciones` | text | Sí | Notas. |
| `created_at`, `updated_at` | timestamp | Sí | Fechas Laravel. |
| `nombre` | varchar(255) | No | Nombre descriptivo mostrado. |
| `archivo_nombre` | varchar(255) | Sí | Nombre original del archivo. |
| `archivo_tamano` | bigint | Sí | Tamaño del archivo en bytes. |
| `registrado_por` | bigint | Sí | Usuario que añadió la evidencia. |
| `anulada` | boolean | No | Baja lógica, default false; se conserva la trazabilidad. |

### `grupos` — grupos locales/miembros de dictamen

PK `id`; `nombre` único; FK `proyecto_id → proyectos.id` y `grupo_dictamen_id → grupos_dictamenes.id` (SET NULL).

| Campo | Tipo | Nulo | Significado |
|---|---|---:|---|
| `id` | bigint | No | Identificador. |
| `nombre` | varchar(255) | No | Nombre del grupo. |
| `departamento`, `municipio`, `aldea`, `caserio`, `comunidad` | varchar(255) | Sí | Ubicación del grupo. |
| `observaciones` | text | Sí | Notas. |
| `estado` | varchar(255) | No | Estado operativo (`activo` por defecto). |
| `created_at`, `updated_at` | timestamp | Sí | Fechas Laravel. |
| `proyecto_id` | bigint | Sí | Proyecto asociado. |
| `grupo_dictamen_id` | bigint | Sí | Grupo de referencia/dictamen asociado. |

### `grupos_dictamenes` — grupos de referencia de dictamen

PK `id`; `nombre` único.

| Campo | Tipo | Nulo | Significado |
|---|---|---:|---|
| `id` | bigint | No | Identificador. |
| `nombre` | varchar(255) | No | Nombre oficial de referencia. |
| `departamento` | varchar(255) | Sí | Departamento asociado. |
| `created_at`, `updated_at` | timestamp | Sí | Fechas Laravel. |

### `grupos_padron` — organizaciones importadas desde padrón fuente

PK `id`; `record_id` único. Contiene metadatos importados del padrón.

| Campo | Tipo | Nulo | Significado |
|---|---|---:|---|
| `id` | bigint | No | Identificador interno. |
| `record_id` | varchar(255) | No | Clave del registro fuente. |
| `tipo_perfil`, `tipo_organizacion` | varchar(255) | Sí | Clasificación fuente. |
| `departamento_ajustado`, `departamento` | varchar(255) | Sí | Departamento original/normalizado. |
| `tecnico` | varchar(255) | Sí | Técnico asignado en fuente. |
| `municipio`, `aldea`, `caserio` | varchar(255) | Sí | Ubicación fuente. |
| `representante` | varchar(255) | Sí | Representante registrado. |
| `dni_representante`, `telefono_representante` | varchar(255) | Sí | Identificación y contacto del representante. |
| `nombre_dictamen` | varchar(255) | Sí | Nombre de grupo en dictamen fuente. |
| `created_at`, `updated_at` | timestamp | Sí | Fechas de importación/actualización. |

### `historial_cambios` — auditoría de modificaciones

PK `id`; FK `user_id → users.id` (SET NULL); índice lógico por `(entidad_tipo,entidad_id)`.

| Campo | Tipo | Nulo | Significado |
|---|---|---:|---|
| `id` | bigint | No | Identificador. |
| `user_id` | bigint | Sí | Usuario que hizo el cambio. |
| `entidad_tipo` | varchar(255) | No | Tabla/tipo lógico de entidad. |
| `entidad_id` | bigint | No | ID de fila afectada; sin FK polimórfica. |
| `campo` | varchar(255) | No | Campo modificado. |
| `valor_anterior`, `valor_nuevo` | text | Sí | Valores antes/después serializados a texto. |
| `created_at` | timestamp | No | Instante de auditoría; no hay `updated_at`. |

### `indicadores` — metas y método de medición

PK `id`; FK `proyecto_id → proyectos.id`, `sexo_id → catalogos.id` (SET NULL).

| Campo | Tipo | Nulo | Significado |
|---|---|---:|---|
| `id` | bigint | No | Identificador. |
| `proyecto_id` | bigint | Sí | Proyecto (nulo permite alcance transversal). |
| `nombre` | varchar(255) | No | Etiqueta del indicador. |
| `unidad_medida` | varchar(255) | No | Unidad de reporte. |
| `meta` | numeric | No | Meta objetivo (default 0; esquema numérico, precisión definida por migración como 10,2). |
| `descripcion` | text | Sí | Definición/alcance. |
| `activo` | boolean | No | Si se ofrece para uso/reportes. |
| `created_at`, `updated_at` | timestamp | Sí | Fechas Laravel. |
| `tipo_medicion` | varchar(255) | No | Regla: personas únicas, participaciones, asistentes, actividades o personas nuevas. |
| `sexo_id` | bigint | Sí | Segmento opcional por sexo; catálogo. |
| `orden` | integer | No | Orden de presentación (default 0). |

El resultado se calcula desde la actividad/participación, no se almacena aquí.

### `membresias_manuales` — asociación manual persona–grupo del padrón

PK `id`; `persona_id` único; FK persona/grupo con borrado en cascada.

| Campo | Tipo | Nulo | Significado |
|---|---|---:|---|
| `id` | bigint | No | Identificador. |
| `persona_id` | bigint | No | Persona asociada una sola vez. |
| `grupo_padron_id` | bigint | No | Grupo del padrón asociado. |
| `nombre_grupo_miembro` | varchar(255) | Sí | Etiqueta del grupo miembro. |
| `created_at`, `updated_at` | timestamp | Sí | Fechas Laravel. |

### `membresias_padron` — vínculo persona–grupo importado

PK `id`; `persona_id` y `fila_fuente` únicos; FK persona/grupo con borrado en cascada.

| Campo | Tipo | Nulo | Significado |
|---|---|---:|---|
| `id` | bigint | No | Identificador. |
| `persona_id` | bigint | No | Persona única en el padrón. |
| `grupo_padron_id` | bigint | No | Organización/grupo de fuente. |
| `nombre_grupo_miembro` | varchar(255) | Sí | Nombre del miembro dentro del grupo. |
| `tipo_organizacion` | varchar(255) | Sí | Tipo declarado en fuente. |
| `nombre_capturado` | varchar(255) | Sí | Nombre capturado originalmente. |
| `edad_reportada` | smallint | Sí | Edad declarada en la fuente. |
| `grupo_edad_reportado` | varchar(255) | Sí | Tramo de edad fuente. |
| `grupo_social` | varchar(255) | Sí | Clasificación social. |
| `categoria_beneficiario` | varchar(255) | Sí | Categoría fuente. |
| `fila_fuente` | integer | No | Fila original del archivo, única. |
| `created_at`, `updated_at` | timestamp | Sí | Fechas Laravel. |

### `participaciones` — relación persona–actividad y asistencia

PK `id`; único `id_participacion`; FK `actividad_id → actividades.id` y `persona_id → personas.id` (RESTRICT), `proyecto_id → proyectos.id` (SET NULL). Índice único parcial de negocio limita duplicados no confirmados vigentes por actividad/persona/sesión.

| Campo | Tipo | Nulo | Significado |
|---|---|---:|---|
| `id` | bigint | No | Identificador interno. |
| `id_participacion` | varchar(255) | No | Código público generado. |
| `actividad_id` | bigint | No | Actividad/sesión. |
| `persona_id` | bigint | No | Persona. |
| `proyecto_id` | bigint | Sí | Proyecto redundante útil para consultas. |
| `fecha_participacion` | date | No | Fecha de la sesión. |
| `asistio` | boolean | No | Asistencia confirmada (default true). |
| `firma_registrada` | boolean | No | Evidencia de firma (default false). |
| `duplicado_confirmado` | boolean | No | Excepción explícita a duplicidad (default false). |
| `estado` | varchar(255) | No | Activa/anulada (`activa` por defecto). |
| `organizacion`, `cargo_rol` | varchar(255) | Sí | Copia histórica al momento de registrar. |
| `observaciones` | text | Sí | Notas del registro. |
| `created_at`, `updated_at` | timestamp | Sí | Fechas Laravel. |

### `personas` — ficha maestra de participante

PK `id`; únicos `id_persona` y `dni` (PostgreSQL permite varios `NULL` en DNI); FK `sexo_id → catalogos.id` (SET NULL).

| Campo | Tipo | Nulo | Significado |
|---|---|---:|---|
| `id` | bigint | No | Identificador interno. |
| `id_persona` | varchar(255) | No | Código público interno `P-…`. |
| `nombres`, `apellidos` | varchar(255) | No | Nombre legal/de uso registrado. |
| `dni` | varchar(255) | Sí | Identificación; única cuando se informa. |
| `sexo_id` | bigint | Sí | Catálogo de sexo. |
| `fecha_nacimiento` | date | Sí | Base para edad calculada. |
| `pueblo_etnia`, `discapacidad` | varchar(255) | Sí | Autoidentificación y condición reportadas. |
| `telefono`, `correo` | varchar(255) | Sí | Contacto. |
| `departamento`, `municipio`, `aldea`, `caserio`, `comunidad` | varchar(255) | Sí | Residencia. |
| `organizacion`, `cargo_rol` | varchar(255) | Sí | Afiliación y rol. |
| `estado` | varchar(255) | No | Activo/inactivo (default activo). |
| `observaciones` | text | Sí | Notas. |
| `created_at`, `updated_at` | timestamp | Sí | Fechas Laravel. |
`tipo_registro` se agregó en migración posterior, pero no existe en la estructura activa consultada. El código de reportes lo consulta; requiere reconciliación del despliegue.

### `proyectos` — ficha de proyecto

PK `id`.

| Campo | Tipo | Nulo | Significado |
|---|---|---:|---|
| `id` | bigint | No | Identificador. |
| `nombre` | varchar(255) | No | Nombre oficial. |
| `codigo` | varchar(255) | Sí | Código institucional. |
| `organizacion_ejecutora` | varchar(255) | No | Entidad ejecutora. |
| `donante` | varchar(255) | Sí | Financiador. |
| `fecha_inicio` | date | No | Inicio del período. |
| `fecha_finalizacion` | date | Sí | Fin previsto/real. |
| `objetivo_general`, `poblacion_objetivo`, `departamentos_municipios` | text | Sí | Marco, población y cobertura. |
| `responsable_monitoreo` | varchar(255) | Sí | Responsable de seguimiento. |
| `estado` | varchar(255) | No | Estado (`activo` por defecto; el cierre conserva registros). |
| `created_at`, `updated_at` | timestamp | Sí | Fechas Laravel. |

### `users` — cuentas internas

PK `id`; `email` único.

| Campo | Tipo | Nulo | Significado |
|---|---|---:|---|
| `id` | bigint | No | Identificador. |
| `name` | varchar(255) | No | Nombre mostrado. |
| `email` | varchar(255) | No | Usuario de acceso. |
| `email_verified_at` | timestamp | Sí | Verificación opcional. |
| `password` | varchar(255) | No | Hash de contraseña. |
| `role` | varchar(255) | No | Rol textual, default `operador`; no hay autorización por rol en las rutas revisadas. |
| `must_change_password` | boolean | No | Obliga a cambiar contraseña (default false). |
| `remember_token` | varchar(100) | Sí | Token de sesión persistente Laravel. |
| `created_at`, `updated_at` | timestamp | Sí | Fechas Laravel. |

## Tablas de soporte Laravel

| Tabla | Clave(s) | Campos y propósito |
|---|---|---|
| `actividad_indicador` | PK compuesta (`actividad_id`,`indicador_id`); FKs a actividades e indicadores (CASCADE) | Ambas FK son bigint obligatorias; `created_at`, `updated_at` timestamp nullable. Tabla pivote N:M con trazas. |
| `cache` | PK `key` varchar(255) | `value` text y `expiration` integer, obligatorios; caché de base de datos si se configura. |
| `cache_locks` | PK `key` varchar(255) | `owner` varchar(255), `expiration` integer obligatorios; bloqueos de caché. |
| `failed_jobs` | PK `id`; `uuid` único | `connection`, `queue`, `payload`, `exception` text obligatorios; `failed_at` timestamp obligatorio; trabajos fallidos. |
| `job_batches` | PK `id` varchar(255) | `name`, totales/pending/fallidos, `failed_job_ids`, `created_at` obligatorios; `options`, `cancelled_at`, `finished_at` nullable; lotes de cola. |
| `jobs` | PK `id` bigint | `queue`, `payload`, `attempts`, `available_at`, `created_at` obligatorios; `reserved_at` nullable; cola de tareas. |
| `migrations` | PK `id` integer | `migration` varchar(255), `batch` integer; registro de migraciones aplicadas. |
| `password_reset_tokens` | PK `email` varchar(255) | `token` varchar(255) obligatorio, `created_at` timestamp nullable; tokens de restablecimiento. |
| `sessions` | PK `id` varchar(255) | `user_id` bigint nullable (sin FK), `ip_address` varchar(45) nullable, `user_agent` text nullable, `payload` text y `last_activity` integer obligatorios; sesión web con driver database. |

## Integridad y reglas funcionales observadas

- Las participaciones activas son las contabilizadas; asistencia requiere además `asistio = true`. `duplicado_confirmado` permite una repetición autorizada por excepción.
- Las evidencias se anulan con `anulada`, no se eliminan; los indicadores se desactivan para preservar histórico.
- La actividad consolidada excluye el estado de catálogo cuyo `valor` sea `borrador`.
- Relaciones con catálogos son opcionales para conservar filas si un catálogo desaparece (`SET NULL`).
- La tabla `historial_cambios` identifica la entidad con par tipo/ID y no puede garantizar integridad referencial al registro auditado.

## Puntos a reconciliar

1. El `.env` local declara otra base (`monitoring_register`), pero el contenedor ya iniciado aloja `registro_monitoreo`; el inventario anterior corresponde a esta última, que es la base activa encontrada.
2. Las migraciones hasta 2026-11-11 declaran `actividades.indicador_id`, `actividades.grupo_padron_id` y `personas.tipo_registro`; ninguno figura en las columnas activas. También la tabla `migrations` sólo registra migraciones hasta `2026_10_05_000000_create_padron_membresia_tables`, pese a que varias tablas más nuevas ya existen. Por tanto el esquema real y el código/migraciones están desalineados.
3. El registro previo `docs/diccionario-datos.md` describe sólo una parte del esquema y no incluye las tablas nuevas de grupos/membresías ni las auxiliares.
