import Link from "next/link";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { Notice } from "@/components/ui/Notice";

type LayerRow = { layer: string; decision: string; stage: string };

const columns: DataTableColumn<LayerRow>[] = [
  { key: "layer", header: "Capa" },
  { key: "decision", header: "Tecnología" },
  { key: "stage", header: "Estado" },
];

const rows: LayerRow[] = [
  { layer: "Interfaz web", decision: "Next.js + Tailwind CSS", stage: "Estructura base" },
  { layer: "API", decision: "NestJS", stage: "Registro por ámbito y propiedad" },
  { layer: "Persistencia", decision: "PostgreSQL + Prisma", stage: "Migraciones locales aplicadas" },
];

export default function HomePage() {
  return (
    <div className="grid gap-6">
      <section className="page-heading">
        <p className="eyebrow">Plataforma interna</p>
        <h1 className="page-title">Registro y seguimiento de monitoreo</h1>
        <p className="page-description">
          Reconstrucción del sistema operativo de CADE. PSDEL se habilitará cuando se defina su contexto funcional.
        </p>
        <div className="action-row">
          <Link className="button button-primary" href="/login">Ir al inicio de sesión</Link>
          <span className="text-sm text-muted-ink">Usa las credenciales que te proporcionó el administrador de tu ámbito.</span>
        </div>
      </section>

      <Notice title="Área de trabajo sin sesión">
        Los módulos actuales pertenecen al flujo de CADE. PSDEL permanecerá sin módulos operativos hasta recibir y revisar su contexto funcional.
      </Notice>

      <section className="panel" aria-labelledby="architecture-title">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="panel-heading" id="architecture-title">Base técnica</h2>
            <p className="panel-description">Arquitectura acordada para la reconstrucción limpia.</p>
          </div>
          <span className="status-pill">Sprint 5 · Registro operativo</span>
        </div>
        <div className="mt-4">
          <DataTable
            caption="Capas y tecnologías acordadas"
            columns={columns}
            rows={rows}
            rowKey={(row) => row.layer}
            emptyMessage="No hay información de arquitectura disponible."
          />
        </div>
      </section>

      <section className="architecture-grid" aria-label="Capacidades previstas">
        <article className="architecture-card">
          <h3>Registro</h3>
          <p>Actividades, personas y participaciones.</p>
        </article>
        <article className="architecture-card">
          <h3>Consulta y análisis</h3>
          <p>Filtros, indicadores y reportes con alcance por rol y ámbito.</p>
        </article>
        <article className="architecture-card">
          <h3>Acceso por ámbito</h3>
          <p>CADE conserva el contexto histórico. PSDEL queda pendiente de definición y no acepta operaciones de módulos.</p>
        </article>
      </section>
    </div>
  );
}
