# Sprint 9 — Auditoría de referencia y alcance de paridad

## Referencia CADE

La auditoría de lectura se realizó en `http://localhost:8000` sin modificar registros. El menú de referencia separa cuatro secciones: Registro, Consultar, Análisis y Administración.

- **Registro:** crear actividad, persona, grupo, participación y evidencia. La actividad usa pasos: identificación, clasificación, ubicación, objetivo/descripción y estado/control; después selecciona participantes y confirma el registro. En clasificación incluye organización, modalidad, indicador, componente, resultado, POA, tema/subtema y metodología.
- **Consultar:** personas, actividades, grupos y evidencias, con búsqueda/lectura y acceso al detalle/edición según el registro.
- **Análisis:** dashboard, indicadores, reportes, observaciones, participaciones de grupos y calidad de datos. El dashboard combina filtros de proyecto, indicador, antigüedad, fecha, mes, ubicación, técnico, tipo, tema, sexo, edad y organización; incluye mapas con acercar, alejar, restablecer y maximizar.
- **Administración:** proyectos y configuración.
- Los formularios de actividad incluyen pasos para participantes y estado/control; las tablas exponen acciones por fila. Las pantallas de reportes contemplan navegación a reportes y asistencia. La pantalla de participaciones de grupos ofrece filtros y exportación CSV, XLSX y PDF. Estos detalles deben revisarse en formularios, modales y exportaciones antes de certificar paridad.

## Comparación con el proyecto reconstruido

La reconstrucción tiene rutas CADE para proyectos, personas, actividades, grupos, evidencias, indicadores, calidad, consulta unificada, análisis, catálogos y padrón. Conserva las validaciones de acceso, propiedad/asignación, estados y exportaciones implementadas en sprints anteriores; la UI usa el sistema visual actual.

En este bloque se añadieron páginas dedicadas para observaciones, participación de grupos, reportes y asistencia. La exportación de asistencia ofrece CSV/XLSX/PDF y conserva búsqueda, proyecto, fechas y ubicación. Se añadió una entrada «Agregar participante», que abre la actividad autorizada antes de registrar la participación. También se reparó la apertura directa desde consultas hacia personas y grupos. El dashboard ahora incorpora los filtros de indicador, grupo de edad, padrón/nuevas personas, mes, comunidad, técnico de campo, tipo de actividad, tema, sexo y organización además de proyecto, fechas y ubicación. Se alinearon los filtros de exportación con los del dashboard.

El formulario de actividad está organizado en cinco pasos y mantiene el flujo posterior para agregar participantes y publicar; también se corrigió la acción «Editar» de la tabla para cargar el registro seleccionado. En creación, una cuenta administradora CADE puede elegir un grupo de padrón y seleccionar integrantes activos; el servidor comprueba ámbito y pertenencia y crea sus participaciones en la misma transacción, sin marcar asistencia. La selección tiene límite de 1,000 personas. Se conserva la selección múltiple de indicadores y el servidor valida que correspondan al proyecto.

El dashboard muestra puntos de actividad, zoom, restablecer y maximizar, además de una tabla accesible. Se incorporaron contornos administrativos hondureños a partir de los GeoJSON del sistema de referencia. Las observaciones ahora corresponden a notas por participación y muestran actividad, fecha, proyecto, participante, DNI y observación, con filtros y exportación. Las acciones de reportes abren el detalle o la asistencia; las consultas conservan destinos para actividades, personas, grupos y participaciones. La administración PSDEL utiliza el servicio y la base independientes del área. Sus exportaciones permiten CSV, XLSX e impresión/guardado como PDF.

La auditoría de referencia cubrió menús, altas principales, detalle de actividades, selección de participantes, filtros de reportes y navegación a reportes/asistencia; la revisión del código reconstruido cubrió los flujos de creación, edición, acciones de fila y destinos de consultas indicados arriba. La referencia presentó rutas antiguas de participaciones y administración que no funcionan al abrirse directamente; el flujo equivalente se ofrece mediante formularios y módulos integrados en la reconstrucción. La inspección actual de los servidores de desarrollo no estuvo disponible al cerrar esta continuación, por lo que los recorridos visuales en vivo y los contenedores no se vuelven a certificar aquí.

## Acuerdos visuales de Sprint 9

- El logo institucional está en el encabezado y vuelve al inicio del área activa; el favicon usa el logo del software.
- Al cambiar de ruta se muestra un estado accesible «Cargando», y el contenido entra con una transición breve de izquierda a derecha.
- Las sombras tenues de los bordes superior/inferior aparecen sólo cuando hay contenido fuera del área visible.
- Se respeta la preferencia de movimiento reducido.

## PSDEL

PSDEL dispone de esquema Prisma y migraciones, base PostgreSQL independiente, usuarios/sesiones propios, y módulos de grupos GAG/PGAG, trimestres, retiros, participantes, jornadas, asistencia, evidencias privadas y exportación CSV/XLSX/PDF. El administrador PSDEL se verificó en su base y los dos libros se importaron. Se corrigió el reconocimiento de la pestaña «I Trimestre » y del año común del libro; se ampliaron los campos numéricos/comunitarios para preservar sus valores. Los conteos finales están documentados en `docs/SPRINT-9-IMPORT-PSDEL.md`. El importador usa exclusivamente `PSDEL_DATABASE_URL` y mantiene la carga separada de CADE.

## Verificación

- `npm run typecheck:api`: correcto.
- `npm run typecheck:web`: correcto.
- `git diff --check`: correcto.
- Sintaxis del preparador Python: correcta; se validó sin abrir los libros.
- Los contenedores `CADE` (puerto `5433`) y `PSDEL` (puerto `5435`) se confirmaron activos y saludables, conservando volúmenes y datos existentes; CADE y PSDEL usan bases y servicios separados.
- Se aplicaron tres migraciones PSDEL; la API compiló correctamente antes de la importación.
- Los conteos se consultaron directamente en las tablas PSDEL; no se leyeron ni imprimieron datos personales.
- Typecheck de API y web correcto tras los cambios de cierre; `git diff --check` sin errores (Git sólo informa conversiones habituales LF/CRLF).
- Al cierre, no había procesos escuchando en `localhost:8100` ni `localhost:8101`; los contenedores de base sí estaban activos y saludables. No se alteraron ni reiniciaron procesos.

## Pendiente para cerrar Sprint 9

Pendiente de verificación operativa cuando se inicien los servidores: recorrido visual en vivo de los módulos CADE/PSDEL. El correo SMTP de prueba tampoco pudo resolverse porque el entorno no encontró DNS para `mail.pilarh.org`; no se entregó ningún mensaje. Los cambios del sprint están implementados y tipados, con estas verificaciones externas registradas como limitaciones del entorno.
