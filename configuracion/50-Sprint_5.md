# Sprint 5 — Registro de actividades, personas y participaciones

## Contexto

Implementar el flujo operativo central y preservar reglas históricas del diccionario. Formularios por pasos o grupos manejables deben ayudar a completar registros sin perder datos. Las escrituras relacionadas deben ser atómicas y respetar ámbito, propiedad y auditoría.

## Subsprints

### 5.1 Catálogos y proyectos necesarios

- Revisar catálogos existentes (tipo, sexo, modalidad, estado, edad) y decidir qué administra el sistema.
- Mostrar sólo opciones activas; proteger las desactivaciones para no romper registros históricos.
- Implementar listado y detalle de proyectos con fechas, estado y ámbito; cierre conserva datos.
- Aplicar las reglas de administración de catálogos/proyectos definidas por la matriz, sin asumir que todo usuario puede editarlos.

### 5.2 Personas

- Crear alta, edición, búsqueda y detalle con validaciones, DNI opcional único, ubicación y campos del diccionario.
- Generar `id_persona` de forma segura ante concurrencia y sin reutilizar códigos borrados.
- Conservar valores válidos tras errores y asociar errores concretos a cada campo.
- Evitar mostrar datos personales innecesarios en listados, logs o exportaciones.

### 5.3 Actividades

- Crear alta/edición/detalle para proyecto, fecha/horario, responsable, técnicos de campo, tipo, metodología, ubicación, objetivos, estado y relaciones vigentes.
- Usar «técnicos de campo» en UI de consulta/análisis; revisar alias de importación y compatibilidad con columna heredada `otros_tecnicos` sin renombrar datos precipitadamente.
- Generar `id_actividad` con secuencia o mecanismo transaccional seguro y único.
- Excluir borradores de consolidaciones, pero permitir su consulta autorizada si el flujo lo requiere.

### 5.4 Participaciones y asistencia

- Registrar participantes vinculados a actividad y proyecto; permitir borrador de captura y alta rápida si el flujo aprobado lo requiere.
- Aplicar unicidad de participación activa por persona/actividad/sesión salvo duplicado confirmado con justificación.
- Registrar asistencia y firma como datos separados; contar asistente sólo con estado activo y asistencia verdadera.
- Ejecutar operaciones multiparte en transacción y limpiar borrador sólo después de confirmar.

### 5.5 Auditoría y baja lógica

- Registrar quién creó/editó/anuló datos sensibles y cuándo; no guardar secretos en historial.
- Anular participación conservando relación/histórico; impedir eliminación física accidental.
- Añadir protección ante doble envío y mensajes de confirmación/resultado.

### 5.6 Experiencia responsive de registro

- Formulario segmentado con labels, ayuda y resumen de errores enfocable; cargar dependencias de campos con estado visible.
- En móvil, priorizar campos clave y evitar paneles densos; validar teclado, lector y orden de foco.
- Progreso de guardado real, preservación de datos ante error y estado vacío explicativo.

## Entregables

- Flujos de proyecto, personas, actividad y participación/asistencia.
- Reglas de duplicidad, códigos, conteo y baja lógica implementadas en servidor y base.
- Auditoría y formularios accesibles en tamaños móvil/escritorio.

## Criterios de aceptación

- No se crean FKs cruzadas de ámbito ni se accede a filas fuera del permiso de usuario.
- Dos envíos simultáneos no producen códigos repetidos ni duplicidad activa no autorizada.
- Fallo en escritura relacionada deja datos consistentes; el borrador no desaparece ante error.
- Estados borrador/anulado y asistencia producen los conteos especificados.

## Dependencias y bloqueos

Depende de Sprint 4 y de la reconciliación del esquema. Resolver antes las columnas faltantes y determinar cómo mapear el campo heredado `otros_tecnicos`.
