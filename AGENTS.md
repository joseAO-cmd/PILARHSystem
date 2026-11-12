# Instrucciones permanentes del proyecto

Estas instrucciones aplican a cada tarea realizada en este repositorio y deben leerse al iniciar un nuevo chat.

## Contexto de producto

- Antes de ejecutar, crear, modificar, eliminar o resolver algo, consulta `configuracion/00-Contexto_Desarrollo.md` y los documentos funcionales relacionados. Usa como contexto base los cinco documentos fuente: `01- CONTEXTO DE DESARROLLO.md`, `02-UXflowCONTEXT.md`, `BACKENDCONTEXT.md`, `UICONTEXT.md` y `Dictionary.md`.
- Respeta el aislamiento entre CADE y PSDEL, los roles y permisos, la propiedad de registros, la privacidad y las reglas de integridad descritas en `configuracion/`.
- Arquitectura objetivo indicada por el propietario: Next.js para frontend, NestJS para backend y PostgreSQL. Organiza el código en módulos y capas. Los documentos de Laravel/Blade son contexto histórico y no cambian esta arquitectura objetivo.
- Mantén secretos y credenciales fuera del código, Markdown, logs y repositorio.

## Frontend y UX

- Para cualquier trabajo de interfaz, aplica siempre `.agents/skills/ui-ux-pro-max/SKILL.md`. Consulta su guía y búsquedas pertinentes cuando la tarea cambie estructura, estilo, interacción o experiencia.
- Sigue también `configuracion/02-UXflowCONTEXT.md` y `configuracion/UICONTEXT.md` según corresponda. Conserva accesibilidad, diseño adaptable y consistencia visual.

## Proceso

- Revisa los documentos y el estado actual del proyecto antes de actuar; conserva las decisiones existentes y limita cambios al alcance pedido.
- Sigue los sprints en orden según `configuracion/10-Sprint_1.md` a `configuracion/80-Sprint_8.md`.
- Al completar un sprint, comunícalo al propietario para que pueda guardarlo personalmente en un repositorio. No asumas que un sprint queda guardado/versionado automáticamente.
- Si hay varias opciones que cambian decisiones de producto o arquitectura y no están resueltas por estas instrucciones, consulta al propietario.
