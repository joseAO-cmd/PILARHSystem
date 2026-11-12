# Contexto backend — Laravel Register

## Arquitectura

- Laravel 12 con rutas web (`routes/web.php`), controladores por dominio, modelos Eloquent, servicios para reglas/consultas no triviales, vistas Blade y PostgreSQL 16. Despliegue local descrito por `docker-compose.yml`: app en puerto 8000 y Postgres. Cola configurada como `sync` en compose; sesiones por base de datos. Los `.env` local y el contenedor parecen tener nombres de base divergentes (ver `Dictionary.md`).
- Peticiones web protegidas por CSRF y middleware estándar de Laravel; no hay API pública en las rutas revisadas. Rutas de login usan `guest`; logout requiere `auth`; el resto agrupa `auth` + `password.changed`.
- Clases principales: controladores `Proyecto`, `Persona`, `Actividad`, `Participacion`, `Grupo`, `Indicador`, `Evidencia`, `Catalogo`, `Dashboard`, `Report`, `Observacion`, `Calidad`, `GrupoAnalisis`, `Account`; servicios `AnaliticaService`, `CalidadService`, `EvidenciaService`, `GrupoSyncService`, `IndicadorService`, `ParticipacionService`, `ReportExportService`, `HondurasGeoJsonService`; soporte de filtros/búsqueda/ordenamiento.

## Usuarios, sesión y seguridad

- Autenticación de sesión mediante guard `web` y provider Eloquent `User`. Login valida email/password y usa `Auth::attempt`; sesión se regenera al iniciar y al cambiar contraseña. Fallo devuelve error genérico de credenciales y sólo conserva email.
- Logout cierra guard, invalida sesión y renueva token CSRF. Configuración de sesión: driver `database` por defecto, 120 minutos, no expira necesariamente al cerrar navegador; cookie HTTP-only, SameSite=Lax, cifrado de sesión desactivado por defecto, `secure` depende de variable de entorno.
- Usuarios tienen campo `role` (default `operador`). El menú Blade comprueba `isAdmin()` para mostrar Administración, pero las rutas no aplican middleware/gates/policies por rol; ocultar el enlace no impide el acceso directo por URL.
- Middleware `EnsurePasswordChanged` fuerza el cambio si `must_change_password` está activo, permitiendo sólo las rutas de cambio y salida. Nueva contraseña requiere mínimo 8, letras, mayúsculas/minúsculas, número, símbolo y confirmación; se guarda con `Hash::make`.
- Blade emite token CSRF; los enlaces sensibles y descargas están detrás de autenticación. Archivos de evidencia se guardan en disco local privado y se sirven mediante descarga autenticada; extensiones admitidas enumeradas en `Evidencia` (PDF, imagen, documentos, hojas, texto, video, ODP). La validación concreta de MIME/tamaño reside en controlador/servicio.
- Las páginas de error/validación usan excepciones y validación Laravel; credenciales fallidas reciben mensaje genérico. No se encontró `try/catch` general de negocio en `bootstrap/app.php`; el handler es el estándar Laravel. Mensajes de excepción más específicos se convierten en flash `error`/`warning` y redirecciones en controladores.

## Validación, persistencia y trazabilidad

- Los controladores usan `$request->validate()` con reglas de tipo, formato, máximos, existencia de claves foráneas y unicidad. Error en formulario web redirige con errores y valores anteriores; las vistas muestran `@error` en el campo correspondiente.
- Operaciones relacionadas se agrupan con `DB::transaction()` en actividad, lista de participaciones, persona/membresía, grupos, evidencia y servicio de participación; esto reduce guardados parciales. El fallo de la transacción revierte la escritura de base; operaciones del sistema de archivos requieren compensación específica.
- Códigos de actividad se generan con la secuencia PostgreSQL para no reutilizar código si se elimina una fila; personas/participaciones tienen identificadores funcionales generados desde lógica de modelo/servicio. Integridad respaldada por FKs y restricciones únicas; la duplicidad de asistencia contempla índice parcial y marca `duplicado_confirmado`.
- Auditoría mediante `HistorialCambio` guarda usuario, tipo e ID lógico, campo, valores anterior/nuevo en texto y fecha. El esquema no define FK polimórfica hacia la fila auditada; el actor sí es FK opcional.
- Baja lógica: participaciones se marcan anuladas/inactivas, evidencias usan `anulada`, indicadores se desactivan y proyectos se cierran; esto conserva historia y afecta conteos/reportes. Personas/grupos también tienen estado textual.

## Borradores y datos temporales

- Las listas de participantes de actividad y participación se mantienen en sesión bajo claves con token aleatorio (`actividad_lista.*`, `participaciones_lista.*`). Los endpoints validan el token y los datos; completar el alta realiza una transacción y luego limpia el borrador de sesión.
- Alta rápida de persona recupera contexto de lista de la sesión y, al guardar, la vincula a la lista/organización seleccionada. El borrador no es una tabla persistente: puede caducar al expirar la sesión y no se observan autosaves de otras entidades.
- Filtros persistentes reutilizan sesión vía `PersistentFilters`; al limpiar filtros se elimina el estado correspondiente. No son cookies de preferencias independientes.

## Consultas, combinaciones de tablas y cálculos

- Eloquent define relaciones Persona→participaciones/membresías, Actividad→proyecto, catálogos, indicador/grupo padrón, participaciones y evidencias; Indicador↔Actividad usa pivot `actividad_indicador`; Grupo→proyecto/dictamen. Controladores cargan relaciones y/o agregan joins para listados.
- Dashboard/analítica agrupan eventos, asistentes, personas únicas y ubicación por proyecto/período; servicios especializados centralizan agregados. IndicadorService calcula resultados al consultar en lugar de almacenar el valor de avance.
- Métodos de medición disponibles: `personas_unicas`, `participaciones`, `asistentes`, `actividades`, `personas_nuevas`. Actividades con estado catálogo `borrador` se excluyen de consolidados. Asistentes son participaciones activas con `asistio=true`; persona única se calcula por ID, no por fila de asistencia.
- Calidad cruza actividad con evidencia vigente, participación y requisitos de captura para encontrar faltantes. Reportes y análisis consultan varias entidades y tienen exportación CSV/XLSX; `ReportExportService` genera archivo temporal y descarga.
- Ubicación usa registros capturados en actividad/persona y GeoJSON estático de límites hondureños para el mapa. El código incluye normalización/búsqueda textual y ordenamiento de técnicos.

## Procesos especiales

- `EvidenciaService` coordina archivo y registro en transacción; en reemplazo puede eliminar el archivo anterior. La descarga comprueba existencia y responde como archivo adjunto.
- `GrupoSyncService` y migraciones conectan datos de padrón importados con grupos/miembros y actividades. Se mantienen membresías de padrón y manuales por separado para distinguir fuente y corrección operativa.
- Migraciones fechadas hasta 2026-11-11 agregan padrones, segmentos, grupos, dictámenes, memberships y relación muchos-a-muchos de actividad/indicador. Hay una migración correctiva de texto español.
- `bdFuncional.sql` es un dump/DDL inicial montado en Docker sólo al inicializar volumen; migraciones posteriores siguen siendo necesarias para alcanzar el esquema actual.
- La consulta `php artisan migrate:status` desde el contenedor de la app no pudo ejecutarse porque Laravel lanzó `Class "Laravel\\Pail\\PailServiceProvider" not found`. Esto impidió verificar la conexión y el estado que reporta el runtime desde Artisan; el inventario de datos se tomó directamente de PostgreSQL.

## Observaciones que requieren atención

1. El esquema consultado no incluyó `actividades.indicador_id`, `actividades.grupo_padron_id` ni `personas.tipo_registro`, pese a que migraciones y código sí los declaran. La tabla `migrations` sólo registra cambios hasta el 5-oct-2026. Un despliegue con ese esquema puede fallar al guardar/consultar relaciones o usar filtros; reconciliar migraciones antes de considerar el código y los datos alineados.
2. El contenedor tiene base `registro_monitoreo`; `.env` consultado declara `monitoring_register`. Confirmar cuál configuración usa la app para impedir que los documentos se interpreten contra una base distinta.
3. `role` está almacenado y usado para ocultar opciones del menú, pero no hay reglas de autorización en rutas. Si se requiere separación administrador/operador, hace falta formalizar middleware/policies y mapear rutas.
4. `historial_cambios` está disponible como modelo, pero revisar controladores específicos para asegurar que cada cambio sensible lo registra de manera uniforme.
