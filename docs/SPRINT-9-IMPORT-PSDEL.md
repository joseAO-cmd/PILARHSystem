# Preparación e importación local de datos PSDEL

El importador está separado de la API de CADE. No ejecuta automáticamente al iniciar la aplicación y sólo abre `PSDEL_DATABASE_URL`.

## Preparar los libros

Instala la dependencia en el entorno local:

```powershell
python -m pip install -r PSDEL/requirements-import.txt
python PSDEL/prepare-import.py
```

El segundo paso genera `PSDEL/psdel-import.json`, ignorado por Git. La herramienta sólo informa conteos agregados; no imprime nombres, teléfonos ni celdas del libro.

## Estado de la carga local

La conexión PSDEL está configurada en `apps/api/.env`, fuera de Git. La base independiente se ejecuta en el servicio `postgres-psdel` del compose de desarrollo, puerto `5435`; CADE conserva su propia base. No se utiliza `DATABASE_URL` para la importación PSDEL.

El administrador inicial PSDEL configurado localmente fue verificado. Se aplicaron las tres migraciones PSDEL y se importaron los dos libros. Conteos verificados directamente en PostgreSQL:

| Tabla | Filas |
|---|---:|
| Grupos GAG | 75 |
| Reportes trimestrales GAG | 177 |
| Grupos retirados | 4 |
| PGAG | 4 |
| Integrantes PGAG | 27 |
| Participantes de jornadas | 561 |

La base registra cuatro versiones/intentos de importación. El primero fue parcial; posteriormente el mapeo de columnas del GAG fue corregido y se reejecutaron las mismas fuentes en Sprint 11. La versión `v4` actualizó los registros existentes con claves de origen; no duplicó GAG, informes, grupos retirados, PGAG, membresías ni participantes. Se corrigió también el tipo textual de antigüedad del grupo.

El importador registra la huella de ambos libros. Si se vuelve a ejecutar con los mismos archivos, no duplica ni sobrescribe. Si los libros cambian, se crea una nueva importación y los registros con clave de origen se actualizan; por eso se debe revisar el mapeo y respaldar la base antes de importar una versión distinta.

## Cobertura y límites del mapeo

- GAG: grupo y datos trimestrales Q1–Q4, incluido el año que figure en cada hoja y sus totales mensuales disponibles.
- Retiros: grupos retirados y sus campos históricos principales.
- PGAG: datos de plataforma y GAG asociados, representantes y valores principales.
- Jornadas de educación financiera: catálogo de participantes. El libro no aporta sesiones/fechas de asistencia; éstas se registran desde el sistema.

El preparador normaliza espacios en los nombres de pestañas y aplica el único año declarado en el libro a las pestañas trimestrales que no repiten ese encabezado. Los campos de comunidad y ratio GAG admiten el rango completo de valores encontrados; se conservaron los valores fuente sin truncarlos.
