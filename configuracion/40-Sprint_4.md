# Sprint 4 — Ámbitos CADE/PSDEL y administración de cuentas

## Contexto

Implementar la frontera de datos más importante del producto. Cada cuenta opera en un ámbito y ninguna ruta, relación, filtro o exportación puede cruzarlo. Las cuentas de administradores de área se inicializan desde el entorno; sus valores se solicitarán al propietario cuando toque configurarlos.

## Subsprints

### 4.1 Modelar ámbitos y pertenencia

- Definir catálogos/IDs estables para CADE y PSDEL y una pertenencia explícita de cuenta.
- Añadir `area_id`/ámbito a entidades de negocio según el diseño acordado; documentar entidades compartidas y cómo impedir que se usen para inferir el otro ámbito.
- Añadir FKs, índices y restricciones de consistencia para relaciones dentro del mismo ámbito donde el motor lo permita; completar validación de dominio en servidor.
- Preparar backfill controlado de datos existentes sólo después de mapeo aprobado y respaldo.

### 4.2 Aplicar aislamiento en todas las operaciones

- Resolver el ámbito desde la cuenta autenticada en servidor, nunca desde parámetro cliente sin verificar.
- Aplicar alcance obligatorio a listados, detalle, búsqueda, conteos, dashboard, filtros, archivos, exportaciones y APIs internas.
- Validar pertenencia al mismo ámbito en cada FK al crear/editar (proyecto, actividad, persona, participación, grupo, indicador, evidencia).
- Garantizar que editar identificadores manipulados no permita leer ni modificar el área opuesta.

### 4.3 Inicializar administradores de área

- Crear proceso idempotente de bootstrap para administradores CADE y PSDEL mediante variables secretas del entorno.
- Pedir al propietario los valores requeridos al llegar a este subsprint; nunca volcar valores a archivos versionados, terminales compartidas o logs.
- Rechazar configuración incompleta o duplicada con error claro y seguro.
- Asegurar que una cuenta admin sólo administra usuarios del ámbito propio.

### 4.4 Gestión de usuarios

- Crear listado paginado con búsqueda, rol, área y estado; limitar el ámbito de los resultados.
- Permitir crear/editar, deshabilitar y reactivar; validaciones servidoras y protección contra elevar el rol propio o cambiar ámbito sin permiso explícito.
- Al deshabilitar, impedir nuevas peticiones y revocar sesiones existentes; preservar datos y propiedad histórica.
- Mostrar confirmación clara y explicar que la información registrada se conserva.
- Permitir al administrador del ámbito restablecer la contraseña de un usuario estándar mediante una credencial temporal generada de forma segura; revelarla sólo una vez al administrador para entrega directa al usuario, nunca enviarla por correo ni registrarla en logs.
- Marcar la credencial como temporal, exigir el cambio antes de abrir módulos y revocar todas las sesiones anteriores del usuario.

### 4.5 Matriz de propiedad y aislamiento

- Administrador ve registros de todos los usuarios de su área; usuario estándar ve sólo los propios y los relacionados según la matriz de Sprint 1.
- Aplicar propiedad también a hijos y procesos auxiliares; evitar que IDs conocidos permitan saltar de registro.
- Auditar cambios de rol, área, estado y concesión de acceso con actor y fecha.

## Entregables

- Modelo de ámbitos y migración/backfill aprobado.
- Protección central de ámbito y pruebas negativas automatizadas/manuales reproducibles.
- Bootstrap de administradores configurado por entorno.
- Gestión de usuarios con conservación de datos y cierre de sesiones.

## Criterios de aceptación

- Una cuenta de CADE no obtiene filas, conteos, archivos ni metadatos de PSDEL, y viceversa, incluso con URL/ID alterado.
- Admin de área no administra cuentas de la otra área; usuario no obtiene registros ajenos.
- Deshabilitación bloquea nueva sesión y sesión vigente; reactivación recupera acceso al historial preservado.
- Los secretos de bootstrap no están en el repositorio ni quedan expuestos en mensajes de error.

## Dependencias y bloqueos

Depende de matriz de permisos y modelo de datos aprobados. Se necesita confirmación del propietario para asignar datos existentes a CADE/PSDEL y para proveer secretos en el entorno seguro.
