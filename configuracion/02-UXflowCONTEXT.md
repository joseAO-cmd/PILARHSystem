# Contexto de UI/UX — DataComprehensiveMonitoring

## Propósito y estado

Este documento define la experiencia visual objetivo del software web interno descrito en `01- CONTEXTO DE DESARROLLO.md`. Es una guía de diseño para desarrollo futuro, no evidencia de funcionalidades implementadas. En la revisión actual del repositorio sólo se encontraron documentos de contexto, skills y el logo en `public/`; no hay aplicación web que describir o ejecutar todavía.

## Producto y usuarios

- Sistema interno en español para captura, consulta y análisis de registros de monitoreo.
- Dos ámbitos de información aislados: **CADE** y **PSDEL**. El encabezado debe indicar claramente el ámbito activo; nunca se deben mezclar datos de ambos.
- Roles: administrador y usuario. La navegación y las acciones disponibles dependen del rol. El administrador gestiona usuarios y perfil; el usuario consulta y administra únicamente los datos permitidos de su ámbito.
- La marca e icono del producto deben usar el archivo existente `public/LogoPILARHplano.png`, respetando proporción y espacio alrededor.
- Prioridad de uso: escritorio en monitores de 14 y 16 pulgadas, con adaptación completa a teléfono de aproximadamente 6,2 pulgadas.

## Dirección visual recomendada

La búsqueda de UI/UX Pro Max para paneles internos y operaciones recomendó un dashboard denso de datos con una estética sobria, minimalista y señales semánticas. Para este producto conviene una base profesional de azul petróleo/índigo con neutros cálidos en tema claro; el tema oscuro debe usar superficies azul pizarra diferenciadas. Verde, ámbar y rojo se reservan para estados y deben acompañarse de texto o icono para no depender sólo del color.

### Tokens iniciales

| Token | Claro | Oscuro | Uso |
|---|---|---|---|
| Fondo | `#F5F4F0` | `#101820` | Fondo general, cálido y discreto en claro |
| Superficie | `#FFFFFF` | `#1B2732` | Cards, paneles y formularios |
| Superficie elevada | `#F0EEE8` | `#243442` | Secciones anidadas y controles |
| Texto principal | `#172B3A` | `#F3F6F8` | Títulos y contenido |
| Texto secundario | `#4B5D68` | `#C0CBD2` | Ayuda, metadatos y etiquetas |
| Primario | `#155E75` | `#67C4D5` | Acciones principales y navegación activa |
| Acento | `#0F766E` | `#5AD1B4` | Acción positiva o selección, con moderación |
| Borde | `#D6D9D7` | `#40515E` | Delimitación de superficies |
| Éxito | `#166534` | `#86EFAC` | Estado acompañado de etiqueta |
| Advertencia | `#92400E` | `#FCD34D` | Estado acompañado de etiqueta |
| Error | `#B42318` | `#FDA29B` | Error y acciones destructivas |

Estos valores son una propuesta inicial; verificar contraste WCAG AA (4.5:1 para texto normal) para cada combinación real antes de implementar. Usar variables semánticas, no repetir hex en componentes. Mantener el mismo significado de tokens en ambos temas. Persistir la preferencia de tema y respetar el tema del sistema en primera visita.

### Tipografía, forma e iconos

- Usar una sans serif legible para interfaz y tablas; la combinación recomendada es **Fira Sans** para interfaz y **Fira Code** sólo para identificadores o datos técnicos alineados. Si las fuentes externas no estarán disponibles en el servidor local, incluir fuentes locales aprobadas o una pila de sistema equivalente.
- Escala práctica: 12/14/16/18/24/32 px; texto base de 16 px, interlineado de 1.5 y cifras tabulares en tablas e indicadores.
- Esquinas moderadamente redondeadas (8–12 px), bordes visibles y sombras discretas. Evitar vidrio/blur como tratamiento general: reduce legibilidad en interfaces densas; reservarlo para overlay/modal si el contraste se mantiene.
- Usar una sola familia coherente de iconos SVG. Recomendada: Lucide React; Phosphor también es opción compatible con la skill. Iconos decorativos se ocultan a lectores de pantalla; controles con sólo icono llevan nombre accesible visible para tecnologías asistivas.

## Estructura y navegación

- El flujo final inicia en la pantalla de acceso institucional. Si no hay sesión válida, se muestra sólo login/recuperación y no se presenta el marco, navegación ni contenido del software. Mientras el propietario revisa el borrador visual, se conserva la vista previa abierta; el bloqueo completo se activa cuando indique que ya no necesita esa visibilidad.
- Escritorio: navegación lateral persistente con secciones Registro, Consulta, Análisis y Administración; encabezado con nombre y rol del perfil, ámbito CADE/PSDEL, acceso al perfil y controles de sesión/tema. Mantener siempre visible el ámbito activo.
- Móvil: navegación compacta con botón de menú accesible y panel que no tape el foco; el contenido pasa a una columna. No depender de hover ni usar desplazamiento horizontal para la página.
- Marcar la ubicación actual y mantener navegación consistente entre módulos. Para jerarquías profundas usar breadcrumb y conservar filtros/posición al regresar.
- Mantener rótulos junto a los iconos de navegación. Reservar la acción primaria de cada pantalla para una sola tarea clara.

## Patrones de pantalla

- **Inicio de sesión:** formulario simple, labels persistentes y estados claros. La recuperación por correo es para administradores de CADE/PSDEL; las cuentas estándar solicitan a su administrador un restablecimiento con contraseña temporal, que cambiarán al entrar. La contraseña inicial también obliga a cambiarla en el primer acceso; nunca mostrar ni enviar contraseñas por correo.
- **Gestión de usuarios:** lista con búsqueda, estado habilitado/deshabilitado y acciones de crear/editar/habilitar/deshabilitar. Confirmar acciones que cierran sesiones. Deshabilitar no debe sugerir eliminación de datos.
- **Consulta y análisis:** filtros agrupados por propósito, botón Aplicar/limpiar, resumen de filtros activos y resultados con encabezados persistentes cuando ayuden. En móvil, filtros secundarios se pliegan y se anuncian los resultados actualizados.
- **Tablas:** ordenar con estado accesible (`aria-sort` en web), paginar, mostrar estados vacíos y errores con recuperación. En móvil, convertir cada fila en ficha o permitir scroll sólo dentro de la tabla cuando no haya alternativa, manteniendo visibles los campos clave.
- **Formularios:** agrupar campos relacionados, etiquetas visibles, ayudas junto al campo, validación al salir del campo y errores concretos junto a él. En envíos con varios errores, resumen enfocable y vínculos a campos; conservar valores válidos.
- **Indicadores/gráficos:** usar barras para comparaciones, líneas para tendencia temporal y tablas como alternativa accesible. Mostrar leyenda, unidades, rango temporal y valores; no usar pastel con más de cinco categorías.

## Interacción, estados y movimiento

- Feedback inmediato al guardar, filtrar, iniciar sesión o cambiar de módulo: deshabilitar temporalmente la acción duplicada y mostrar progreso contextual. Usar overlay de carga sólo para operaciones que realmente bloqueen el flujo; no imponer una espera fija de 10–15 segundos si la carga ya terminó. La pantalla de bienvenida solicitada puede mostrar progreso real o una transición breve, con opción de reducir movimiento.
- Animaciones breves de opacidad/transformación para entrada/salida y hover/focus/pressed; no animar dimensiones que muevan el contenido. Respetar `prefers-reduced-motion` y mantener la interfaz utilizable durante transiciones.
- Los controles deben tener foco visible, cursor apropiado y área interactiva suficiente. No usar color como único estado; combinar icono/etiqueta. Los diálogos tienen título, descripción, cierre/cancelación, Escape cuando corresponda y foco administrado.
- Mensajes de éxito/error se anuncian sin robar el foco. Errores especifican causa y recuperación; operaciones destructivas requieren confirmación y, cuando sea viable, opción de deshacer.

## Responsive y accesibilidad

- Enfoque mobile-first con puntos de revisión alrededor de 375, 768, 1024 y 1440 CSS px. Probar las composiciones solicitadas en teléfonos de 6,2 pulgadas y monitores de 14/16 pulgadas, verificando dimensiones CSS reales, zoom y orientación.
- Incluir viewport `width=device-width, initial-scale=1` sin bloquear zoom. Evitar scroll horizontal de página, clipping y etiquetas truncadas sin alternativa para consultar el texto completo.
- Contraste mínimo AA, navegación completa por teclado, orden de foco lógico, `label` asociado a cada campo, nombres accesibles para controles, texto alternativo significativo y regiones/estados ARIA sólo donde aporten semántica.
- En listas extensas, paginar o virtualizar según volumen; reservar espacio para contenido asíncrono y cargar bajo demanda medios no esenciales.

## Tecnologías UI recomendadas

La tecnología base solicitada por el contexto es Next.js con Tailwind CSS. Para un proyecto nuevo, la skill recomienda App Router, componentes de servidor por defecto y componentes cliente sólo donde la interacción lo requiera.

- **Tailwind CSS:** responsive y tokens de tema mediante variables CSS semánticas. Confirmar versión estable al iniciar el proyecto y fijar versiones exactas sin `^`, según el contexto de desarrollo.
- **Lucide React** o **Phosphor React:** iconos SVG consistentes y accesibles.
- **Recharts** (opción recomendada) o **Chart.js:** gráficos de dashboard; decidir e instalar cuando se defina el alcance concreto de visualizaciones.
- **TanStack Table:** opción para tablas con orden, filtros y paginación complejos; evitar si una tabla HTML simple satisface el flujo.
- **React Hook Form + Zod:** opción para formularios largos y validación compartida; alinear validaciones del cliente con las reglas del servidor.
- **Radix UI** (primitivas accesibles) o componentes nativos estilizados con Tailwind para diálogos, menús y popovers. No incorporar varias bibliotecas que resuelvan el mismo componente.
- **Motion** sólo si las transiciones justifican una dependencia; CSS/transitions bastan para feedback sencillo.

Las bibliotecas enumeradas son recomendaciones para evaluar, no dependencias ya aprobadas ni instaladas. Antes de añadir cualquier tecnología no especificada en el contexto, presentar la decisión y su motivo para aprobación.

## Términos del producto

En todos los módulos de consulta y análisis, reemplazar **«otros técnicos»** por **«técnicos de campo»** en etiquetas, filtros, encabezados y ayudas.

## Búsquedas UI/UX Pro Max aplicadas

- `monitoring dashboard internal operations data dense` — dominio `product`: recomendó dashboard denso y escaneable, minimalismo/neutros y estados verde/ámbar/rojo.
- `dashboard responsive accessible filters` — dominio `ux`: nombres accesibles en controles, evitar scroll horizontal de página y configurar viewport.
- `app router responsive server components` — stack `nextjs`: App Router para proyectos nuevos y componentes de servidor por defecto.

La skill ofrece estas recomendaciones generales; la paleta cálida clara y el balance de tonos se adaptaron a la preferencia explícita del contexto de desarrollo. Las recomendaciones no sustituyen pruebas de contraste ni validación visual de la aplicación construida.
