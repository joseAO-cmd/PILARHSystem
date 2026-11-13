# Contexto de desarrollo — DataComprehensiveMonitoring

## Objetivo y fuente de verdad

Este documento y los sprints siguientes convierten en un plan ejecutable los cinco documentos de contexto: `01- CONTEXTO DE DESARROLLO.md`, `02-UXflowCONTEXT.md`, `BACKENDCONTEXT.md`, `UICONTEXT.md` y `Dictionary.md`. Las reglas funcionales y de seguridad prevalecen sobre decisiones cosméticas. Los documentos describen distintos estados: el contexto inicial propone Next.js, Tailwind y PostgreSQL; `BACKENDCONTEXT.md` describe una aplicación Laravel 12 ya existente en otro estado del proyecto y `UICONTEXT.md` documenta sus vistas Blade. Al momento de preparar este plan, el workspace contiene la documentación y `public/`, pero no el código de dicha aplicación. No presentar la descripción de Laravel como código verificado en este workspace.

### Decisión de arquitectura

La arquitectura objetivo confirmada por el propietario es **Next.js para el frontend, NestJS para el backend y PostgreSQL**. No mezclarla con Laravel/Blade: esos documentos describen un estado histórico/contextual y no código verificado en este workspace. Usar Tailwind según el requerimiento inicial de frontend. No iniciar una migración de datos desde el sistema descrito en Laravel sin inventario, mapeo y aprobación. Mantener PostgreSQL y las reglas funcionales como invariantes salvo decisión explícita.

## Producto y límites

- Aplicación interna, en español, para registrar, consultar y analizar actividades de monitoreo, personas, participaciones, grupos, indicadores y evidencias.
- Dos ámbitos independientes: **CADE** y **PSDEL**. Cada cuenta pertenece al ámbito asignado y no puede leer ni inferir registros del otro. El encabezado siempre identifica el ámbito activo.
- Dos roles de aplicación: `administrador` y `user` (en documentación técnica existente también aparece `operador`; normalizar el nombre y los datos en una migración explícita). Los administradores gestionan cuentas del ámbito que les corresponde; los usuarios no se autorregistran. El usuario estándar sólo accede a sus registros; un administrador consulta todos los del ámbito propio.
- Conservar datos al deshabilitar una cuenta y revocar sus sesiones activas. El usuario recupera su historial si se reactiva.
- En consultas y análisis usar **técnicos de campo**, nunca «otros técnicos» como texto de interfaz.
- Usar el logotipo existente `public/LogoPILARHplano.png`, conservando proporción y área de respiro.
- **Acceso final:** el inicio de sesión es la pantalla previa del sistema. Sin una sesión válida no se muestra ningún módulo, navegación ni contenido del software; se presenta únicamente el acceso institucional. Durante la etapa de borrador/inspección visual se conserva la vista previa abierta para que el propietario pueda revisar el avance. No activar el bloqueo global hasta que el propietario indique que ya no necesita esa visibilidad.
- Instalación para red local en `192.168.0.12:8100` al final del desarrollo. No publicar secretos ni credenciales en el repositorio.

## Capas y responsabilidades

Organizar el código en módulos por dominio y límites claros, adaptados al stack aprobado:

1. **Presentación:** páginas, componentes, formularios, navegación, estados accesibles y validación de experiencia.
2. **Aplicación:** casos de uso y coordinación de transacciones, autorización y resultados.
3. **Dominio:** reglas de negocio, políticas de acceso, invariantes, cálculos de indicadores y estados.
4. **Infraestructura:** PostgreSQL, correo, archivos privados, sesiones, configuración, logging y adaptadores externos.

Mantener las reglas críticas en el servidor aunque se oculten acciones en la UI. Reutilizar servicios para operaciones no triviales y evitar controladores/componentes con consultas o políticas duplicadas. El acceso a datos debe incorporar el ámbito como condición obligatoria, no como filtro opcional de interfaz.

## Tecnologías y dependencias

- Base relacional: PostgreSQL. Preservar claves foráneas, restricciones únicas, índices adecuados y transacciones para escrituras relacionadas.
- Stack web: Next.js + Tailwind para frontend; NestJS para backend; PostgreSQL para persistencia.
- Fijar dependencias a versiones estables exactas (sin `^` ni `~`) y guardar el lockfile. Verificar versiones vigentes cuando comience la implementación; no inventar versiones en este plan.
- No añadir tecnologías no solicitadas sin explicar su necesidad y obtener decisión del propietario. Las bibliotecas de UI recomendadas en el contexto visual son opciones, no dependencias aprobadas.
- En Next.js, usar rutas y componentes de servidor por defecto; componentes cliente sólo para interacciones. En NestJS, mantener módulos por dominio, validación y autorización en servidor, con servicios enfocados y límites claros entre aplicación e infraestructura.

## Seguridad: condiciones que no deben fallar

- Identidad y rol se obtienen de la sesión validada en servidor; nunca confiar en `role`, `user_id`, `area_id` ni permisos enviados por el cliente.
- Autorizar cada ruta y cada operación de lectura/escritura con rol, ámbito y propiedad del registro. Las comprobaciones deben cubrir acceso directo por URL, exportaciones, archivos y llamadas asíncronas.
- Aislar CADE/PSDEL en consultas y en las relaciones entre registros; validar que las referencias relacionadas pertenecen al mismo ámbito. Rechazar por defecto si falta el ámbito.
- Usar IDs no predecibles cuando sean IDs expuestos, pero no tratar UUID/hash como sustituto de autorización. Evitar asignación masiva de rol, ámbito, propiedad o estado protegido.
- Contraseñas con hash adaptativo provisto por el framework. Forzar cambio sólo en el primer acceso cuando la cuenta tenga credencial temporal; usuarios estándar no cambian su contraseña desde perfil y solicitan el restablecimiento temporal a su administrador. Administradores cambian su propia contraseña desde perfil y pueden usar la recuperación institucional autorizada.
- Restablecimiento de contraseña: usuarios estándar no solicitan recuperación por correo; contactan a su administrador de ámbito, quien establece una contraseña temporal desde administración y el usuario debe cambiarla al siguiente inicio. Los administradores pueden solicitar un token aleatorio de un solo uso, con caducidad y consumo atómico; el mensaje es uniforme y nunca revela la existencia de cuenta. No enviar contraseñas por correo.
- La recuperación del administrador CADE se envía al buzón `SMTP_USER_CADE` y sale desde esa misma cuenta; PSDEL usa `SMTP_USER_PSDEL` como destino y remitente. El SMTP global actual es únicamente para pruebas directas y nunca se usa para recuperación.
- Cookies de sesión `HttpOnly`, `SameSite` apropiado y `Secure` en HTTPS; regenerar identificador después de login y cambio de credencial, invalidar al cerrar sesión. CSRF en formularios/cambios de estado. XSS: escape de salida y sanitización sólo cuando se permita HTML enriquecido. SQL: consultas parametrizadas/ORM; nunca concatenar entrada del usuario.
- Deshabilitar cuenta revoca/invalida sesiones vigentes en la siguiente petición y cuanto antes en todos los clientes activos; la operación no elimina ni reasigna datos.
- Validar entradas en servidor, límites de tamaño y tipo MIME real para archivos; guardar evidencia fuera del directorio público y descargar sólo tras autorización.
- Registrar acciones sensibles en auditoría sin guardar contraseñas, tokens, secretos ni contenido excesivo. Errores al usuario no exponen stack traces, SQL, rutas ni configuración.
- Cargar asignaciones iniciales de administradores CADE/PSDEL mediante variables de entorno/secrets del entorno. Solicitar al propietario sus valores cuando la implementación llegue a la inicialización de cuentas; nunca escribirlos en Markdown, código, logs o Git.

## Datos y reglas de integridad

- Usar `Dictionary.md` como inventario funcional inicial, no como garantía de que la base desplegada coincide. Antes de migraciones hacer respaldo, comparar esquema real y revisar el estado de migraciones.
- Resolver discrepancias registradas: base `.env` `monitoring_register` frente a contenedor `registro_monitoreo`; faltan en el esquema consultado `actividades.indicador_id`, `actividades.grupo_padron_id` y `personas.tipo_registro`; la tabla de migraciones no refleja cambios más nuevos.
- Conservar los códigos funcionales únicos (`ACT-…`, `P-…` y participación), las FKs y reglas de duplicidad. No basar claves públicas en conteos susceptibles a concurrencia.
- Participaciones anuladas no cuentan; asistentes requieren participación activa y `asistio = true`; duplicados requieren excepción explícita. Actividades en borrador no forman parte de consolidados.
- Evidencias se anulan conservando trazabilidad; indicadores se desactivan; cerrar proyectos conserva histórico. Operaciones DB + archivos deben tener compensación ante fallo parcial.
- Registrar cambios sensibles con actor, entidad, campo y fecha. El esquema de auditoría polimórfica no garantiza FK a la entidad; evaluar integridad y retención antes de ampliar su uso.

## UI/UX y accesibilidad

Tomar `02-UXflowCONTEXT.md` como especificación visual futura y `UICONTEXT.md` como descripción histórica del Blade documentado. La guía recomendada es un dashboard interno sobrio y denso en datos, con tokens semánticos, superficies separadas y una sola familia de iconos SVG. Paleta propuesta: claro cálido `#F5F4F0`/blanco, texto `#172B3A`, primario petróleo `#155E75`; oscuro `#101820`/`#1B2732`, texto `#F3F6F8`, primario `#67C4D5`. Éxito/advertencia/error se acompañan con etiqueta o icono. Verificar contraste AA en combinaciones reales antes de cerrar estilos.

- Escritorio: navegación lateral por Registro, Consulta, Análisis y Administración; cabecera con nombre, rol, ámbito, perfil y sesión. Móvil: una columna y menú accesible, sin hover como requisito ni scroll horizontal de página.
- Diseñar en anchos cercanos a 375, 768, 1024 y 1440 CSS px; revisar teléfono de 6,2 pulgadas y monitores de 14/16 pulgadas, zoom y orientación.
- Tipografía sans legible, base de 16 px y escala 12/14/16/18/24/32; radios 8–12 px; iconos consistentes y controles de sólo icono con nombre accesible.
- Labels persistentes, errores al lado del campo, foco visible, orden de teclado lógico, tablas con estado de orden accesible, estados vacíos y alternativas de tabla para gráficos.
- Feedback inmediato y loaders sólo mientras exista trabajo real; no detener la experiencia 10–15 segundos después de cargar. Respetar `prefers-reduced-motion`, zoom y contraste; no usar color como único indicador.
- Referencia visual específica de la bienvenida: texto solicitado, saludo ilustrado mediante icono SVG coherente y barra basada en progreso real o transición breve. Evitar emoji como icono estructural.

## Forma de trabajo y definición de terminado

1. Confirmar arquitectura, ámbito de alcance, reglas de propiedad y discrepancias de datos antes de escribir código o migrar datos.
2. Trabajar cada sprint en ramas/cambios acotados; revisar diff y mantener una nota de decisiones y riesgos.
3. Los sprints describen entregables y criterios de aceptación. No ejecutar cambios de producción ni desplegar sin completar revisión de seguridad, respaldo/plan de reversión y aprobación operativa correspondiente.
4. Cada entrega debe incluir migraciones reproducibles, validación del lado servidor, autorización, estados de error/éxito, accesibilidad aplicable y documentación de configuración.
5. Para cambios de seguridad, validar además intentos negativos (rol/ámbito/propiedad alterados, URL directa, token vencido/reutilizado, cuenta deshabilitada). Para datos, comprobar relaciones, transacciones y compatibilidad con registros existentes.
6. “Completo” exige criterios del sprint satisfechos, revisión del diff y registro claro de pendientes; no significa que una recomendación de biblioteca esté aprobada.

## Archivos del plan

Los sprints se ejecutan en orden. Cada uno tiene su contexto, subsprints detallados, entregables, dependencias y criterios de aceptación:

1. `10-Sprint_1.md` — descubrimiento, arquitectura y base de datos confiable.
2. `20-Sprint_2.md` — esqueleto, diseño y componentes compartidos.
3. `30-Sprint_3.md` — autenticación, recuperación y autorización.
4. `40-Sprint_4.md` — aislamiento CADE/PSDEL y administración de cuentas.
5. `50-Sprint_5.md` — registro de actividades, personas y participaciones.
6. `60-Sprint_6.md` — grupos, padrones, indicadores y evidencias.
7. `70-Sprint_7.md` — consulta, análisis, calidad y reportes.
8. `80-Sprint_8.md` — accesibilidad, seguridad, rendimiento y despliegue local.

