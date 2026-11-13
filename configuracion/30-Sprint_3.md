# Sprint 3 — Autenticación, recuperación y autorización

> Base de autenticación implementada el 13-nov-2026. La compilación y el tipado pasan; falta ejecutar la comprobación integral contra la base local vacía cuando PostgreSQL esté disponible. Ver `31-Sprint_3-Implementacion.md` para decisiones, preparación y límites.

## Contexto

Construir identidad y sesión antes de abrir datos de negocio. La interfaz nunca es la barrera de seguridad: la autorización vive en servidor y se aplica en cada endpoint, descarga y exportación. Respetar el cambio obligatorio de credencial temporal y la recuperación institucional.

## Subsprints

### 3.1 Modelo de usuario y credenciales

- Normalizar roles aceptados a `administrador` y `user`; planificar conversión explícita del valor legado `operador` si hay datos.
- Añadir estado habilitado/deshabilitado y bandera de credencial temporal/cambio requerido si el esquema aprobado no los tiene.
- Guardar sólo hash adaptativo, nunca texto plano; filtrar campos sensibles de serialización y asignación masiva.
- Crear usuarios sólo desde acción autorizada de administrador, sin registro público.

### 3.2 Inicio y cierre de sesión

- Crear formulario con labels, mensajes genéricos ante credenciales incorrectas y soporte de gestores de contraseñas/pegar.
- Regenerar sesión al autenticar y cambiar contraseña; invalidar sesión y CSRF al salir.
- Configurar cookie HttpOnly, SameSite y Secure según HTTPS; establecer caducidad y rotación apropiadas al entorno aprobado.
- Aplicar limitación de intentos y registrar eventos de seguridad sin revelar si una cuenta existe.

### 3.3 Cambio de contraseña temporal y perfil

- En primer acceso con credencial temporal, bloquear navegación de negocio hasta cambio satisfactorio.
- Evitar volver a forzar el cambio en siguientes accesos una vez consumida la marca temporal.
- Permitir cambio propio a administrador desde perfil; al usuario normal reservar cambio para el flujo de recuperación requerido.
- Invalidar otras sesiones tras modificación de credencial de acuerdo con política acordada.

### 3.4 Recuperación institucional en vivo

- Permitir solicitud sólo para administradores; mostrar respuesta uniforme para evitar revelar existencia de la cuenta. Usuarios estándar contactan al administrador de su ámbito.
- Enviar enlace/token de un solo uso, aleatorio, limitado por tiempo y vinculado a la cuenta administradora; usar el buzón y remitente SMTP del ámbito, nunca el SMTP global de pruebas. No enviar contraseñas.
- Al aceptar, mostrar automáticamente formulario de nueva clave en la sesión/página actual sin requerir recarga manual.
- Consumir el token de forma atómica y rechazar expirado, reutilizado, cuenta deshabilitada o token de otra cuenta.
- Definir proveedor, remitente y variables de correo con el propietario antes de habilitar envío real; usar entorno de desarrollo de correo en desarrollo.

### 3.5 Políticas y middleware

- Crear políticas centralizadas para rol, estado de cuenta, ámbito y propiedad.
- Proteger rutas de backend; ocultar opciones en menú sólo como mejora de experiencia, nunca como autorización.
- Aplicar protección CSRF a cambios de estado/formulario y escaping contra XSS; parametrizar consultas.
- Usar respuestas 403/404 con manejo consistente y sin filtrar existencia de recursos protegidos cuando convenga.

## Entregables

- Flujos de login, logout, primer acceso, perfil y recuperación.
- Políticas servidoras y configuración documentada de sesión/correo.
- Migraciones de usuarios revisadas y plan de conversión de roles, si aplica.

## Criterios de aceptación

- Acceso directo por URL y petición manipulada no evita restricciones de rol, estado o cambio requerido.
- El usuario no puede registrarse ni cambiar credencial desde perfil; solicita al administrador un restablecimiento temporal. Sólo administradores completan recuperación propia con token válido.
- El administrador puede cambiar su clave y los tokens usados, vencidos o repetidos se rechazan.
- El contenido sensible no aparece en logs, respuestas de error ni almacenamiento de contraseñas.

## Dependencias y bloqueos

Depende de Sprint 2 y de la decisión de correo. Los parámetros de correo se configuran desde secretos del entorno; no incluir valores reales en documentación.
