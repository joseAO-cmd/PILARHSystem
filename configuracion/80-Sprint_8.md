# Sprint 8 — Revisión integral y despliegue en red local

## Contexto

Cerrar el producto con revisión de seguridad, consistencia, accesibilidad y operación, y preparar el servidor local solicitado. El despliegue se hace al final, sobre un ambiente aprobado, con respaldo y recuperación comprobables. Una imagen Docker o el proceso equivalente debe fijar versiones y no publicar servicios internos innecesarios.

## Subsprints

### 8.1 Revisión de seguridad integral

- Revisar autenticación, autorización por rol/ámbito/propiedad, manipulación de IDs, rutas directas, acciones masivas y sesiones revocadas.
- Revisar CSRF, XSS, SQL injection, carga/descarga de archivos, restablecimiento, filtración de secretos y respuestas ante errores.
- Confirmar que logs y auditoría no incluyen contraseñas, tokens, datos innecesarios ni secretos de correo.
- Corregir cada hallazgo antes de abrir acceso en red; documentar riesgo residual y responsable.

### 8.2 Revisión de datos y restauración

- Comparar migraciones contra un respaldo de la base objetivo y verificar consistencia de FKs, unicidad, ámbitos y conteos.
- Ejecutar recuperación del respaldo en entorno separado y verificar que abre la aplicación y conserva evidencias privadas.
- Preparar plan de reversión de versión y esquema, con orden de backup, migración, publicación y rollback.
- Confirmar retención y permisos de carpetas de archivos, logs y backups.

### 8.3 Revisión funcional y accesibilidad

- Recorrer login, primer acceso, recuperación sin recarga, gestión, registro, consulta, análisis, exportación, perfil, inhabilitación y reactivación.
- Probar CADE y PSDEL con cuentas de cada rol, incluyendo intentos de cruce y registros ajenos.
- Revisar contraste AA en ambos temas, teclado, foco, labels, resumen de errores, lector/ARIA, zoom y `prefers-reduced-motion`.
- Revisar en 375/768/1024/1440 CSS px, teléfono de 6,2 pulgadas y monitores de 14/16 pulgadas.

### 8.4 Rendimiento y operación

- Revisar consultas lentas e índices; límites de petición, exportaciones, cargas y concurrencia.
- Configurar logs rotados, health check que no revele secretos, monitoreo básico y mensajes operativos.
- Fijar versión de runtime e imagen, dependencias y servicio PostgreSQL; separar archivos privados de contenido público.
- Definir arranque automático, actualización, acceso de red, firewall y responsable operativo.

### 8.5 Despliegue local

- Configurar el servicio para escuchar en la IP local acordada `192.168.0.12` y puerto `8100`; comprobar desde otra estación autorizada.
- Usar TLS si la red/infraestructura lo permite; cuando no, registrar la limitación y mantener credenciales/secrets protegidos.
- Provisionar secretos fuera de Git, incluyendo correo y administradores iniciales CADE/PSDEL. Solicitar al propietario sus valores mediante canal seguro en el momento del provisioning.
- Ejecutar migración aprobada, crear admins iniciales de forma idempotente y realizar smoke-check funcional/seguridad.
- Documentar respaldo, restauración, actualización y parada segura para el equipo que operará el servidor.

## Entregables

- Registro de revisión y hallazgos corregidos; plan de operación/reversión.
- Aplicación accesible en el entorno local acordado con secretos externos.
- Guía operativa para despliegue, backup, restauración, actualización y soporte.

## Criterios de aceptación

- Un cliente autorizado en la red llega a `192.168.0.12:8100`; equipos no autorizados no acceden según la política de red acordada.
- Validación funcional completa sin cruce CADE/PSDEL y con revocación de sesiones.
- Restauración probada en entorno separado, incluidas evidencias.
- No quedan hallazgos críticos abiertos; cualquier riesgo residual tiene aceptación explícita y mitigación documentada.
- No hay secretos en Git, assets públicos, logs o documentos versionados.

## Dependencias y bloqueos

Depende de todos los sprints anteriores, acceso al servidor, aprobación de ventanas de operación, backup, credenciales en almacén seguro y provisión de administradores/correo. La puesta en red es el último paso y no se realiza hasta completar las verificaciones y el plan reversible.
