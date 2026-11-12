# Sprint 2 — Esqueleto, diseño y componentes compartidos

## Contexto

Con la arquitectura ya aprobada en Sprint 1, crear una base pequeña y mantenible sobre la que montar flujos. Este sprint entrega la estructura de navegación y el sistema visual, no los módulos de negocio completos. No instalar varias bibliotecas para resolver el mismo problema.

## Subsprints

### 2.1 Crear estructura y configuración

- Crear la aplicación con el stack y versiones estables exactas confirmadas; fijar lockfile y scripts reproducibles.
- Separar presentación, casos de uso/dominio e infraestructura; agrupar por módulos funcionales.
- Centralizar configuración y validarla al arrancar; fallar de forma segura si faltan variables requeridas.
- Separar configuración de desarrollo, pruebas y despliegue; crear `.env.example` sólo con nombres y valores ficticios.

### 2.2 Definir tokens visuales y marca

- Usar `public/LogoPILARHplano.png` respetando aspecto y espacio; confirmar su variante en fondos claros/oscuros.
- Convertir paleta del contexto a variables semánticas por tema: fondo, superficie, texto, borde, primario y estados.
- Revisar contraste AA para texto normal y contraste de controles en ambos temas.
- Elegir tipografía local/disponible para red interna; evitar dependencia de fuentes remotas si la red local no tiene internet.

### 2.3 Construir componentes base accesibles

- Crear botones con estados normal, hover, foco, presionado, carga y deshabilitado; una sola acción primaria por vista.
- Crear campos con label, ayuda, error y estado inválido; tablas con encabezados semánticos y vacíos; alertas y confirmaciones con foco gestionado.
- Seleccionar una sola familia de iconos SVG (la opción recomendada Lucide React; validar necesidad y aprobar dependencia antes de instalar). Controles de icono solos requieren nombre accesible.
- Implementar tokens de movimiento y respeto de `prefers-reduced-motion`; no animar dimensiones que desplacen contenido.

### 2.4 Implementar navegación y marco de aplicación

- Navegación agrupada: Registro, Consulta, Análisis y Administración, condicionada por permisos del servidor.
- Cabecera con identidad, rol y ámbito visible; dejar sin datos hasta que sesión y autorización existan.
- Adaptar lateral persistente en escritorio a menú móvil con foco y cierre accesibles.
- Reservar rutas de inicio, login, perfil y páginas de error/estado.

### 2.5 Definir estados compartidos

- Diseñar estados de carga, vacío, sin permiso, error recuperable, éxito y pérdida de conexión.
- Proporcionar progreso contextual para acciones que esperan; no crear esperas artificiales.
- Mantener mensajes en español claro y términos de producto consistentes.

## Entregables

- Aplicación arrancable en entorno de desarrollo con dependencias fijadas.
- Sistema de tokens para ambos temas, marca y componentes comunes.
- Marco responsive y rutas de esqueleto con estados accesibles.
- Guía breve de componentes/tokens y registro de dependencias aprobadas.

## Criterios de aceptación

- Interfaz usable a 375, 768, 1024 y 1440 CSS px sin desplazamiento horizontal de página.
- Navegación operable por teclado, foco visible, zoom no bloqueado y movimiento reducido respetado.
- Ambos temas mantienen jerarquía, legibilidad y contraste medido; no hay hex dispersos por componente.
- No se muestra información de usuario ni ámbito como si estuviera autenticada antes de validar sesión.

## Dependencias y bloqueos

Depende de la decisión técnica y de diseño de Sprint 1. Si una librería no especificada es necesaria, justificarla y acordarla antes de añadirla.
