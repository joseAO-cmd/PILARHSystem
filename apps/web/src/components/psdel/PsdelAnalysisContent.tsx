"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { RegistryHeader } from "@/components/registry/RegistryAccess";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { DataTable } from "@/components/ui/DataTable";
import { Notice } from "@/components/ui/Notice";
import { usePsdelSessionGate } from "./usePsdelSessionGate";
import { psdelApi } from "@/lib/psdel-api";

export function PsdelAnalysisContent() {
  const { gate, session, generalAnalysis } = usePsdelSessionGate(undefined, true);
  const [summary, setSummary] = useState<Awaited<ReturnType<typeof psdelApi.summary>> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [inputs, setInputs] = useState({ search: "", source: "", from: "", until: "" });
  const [filters, setFilters] = useState<Record<string, string>>({});
  const admin = generalAnalysis || (session.status === "authenticated" && session.user.area === "PSDEL" && session.user.role === "administrador");
  useEffect(() => {
    if (!admin) return;
    let active = true;
    setSummary(null); setError(null);
    void psdelApi.summary(filters).then((result) => { if (active) setSummary(result); })
      .catch((cause: Error) => { if (active) setError(cause.message); });
    return () => { active = false; };
  }, [admin, filters]);
  if (gate) return gate;
  if (!admin) return <Notice tone="error" title="Acceso restringido">Esta sección requiere el rol de coordinador PSDEL.</Notice>;
  return <div className="registry-workspace">
    <RegistryHeader eyebrow="Análisis · PSDEL" title="Resumen PSDEL" description="Totales calculados directamente desde los registros autorizados de la base PSDEL." area="PSDEL" />
    <div className="action-row no-print"><Link className="button button-secondary" href="/psdel/reportes">Reportes de Educación Financiera</Link><Link className="button button-secondary" href="/psdel/reportes/gag">Reportes de GAG y PGAG</Link></div>
    <section className="panel no-print">
      <h2 className="panel-heading">Período y alcance</h2>
      <form className="registry-form" onSubmit={(event) => { event.preventDefault(); setFilters(Object.fromEntries(Object.entries(inputs).filter(([, value]) => value))); }}>
        <div className="registry-form-grid">
          <FormField label="Grupo o proyecto" name="search" type="search" value={inputs.search} onChange={(event) => setInputs({ ...inputs, search: event.target.value })} />
          <label className="field"><span className="field-label">Registro</span><select className="field-control" value={inputs.source} onChange={(event) => setInputs({ ...inputs, source: event.target.value })}><option value="">Todos</option><option value="gag">GAG y PGAG</option><option value="education">Educación Financiera</option></select></label>
          <FormField label="Desde" name="from" type="date" value={inputs.from} onChange={(event) => setInputs({ ...inputs, from: event.target.value })} />
          <FormField label="Hasta" name="until" type="date" min={inputs.from} value={inputs.until} onChange={(event) => setInputs({ ...inputs, until: event.target.value })} />
        </div>
        <div className="action-row"><Button type="submit">Aplicar filtros</Button><Button variant="secondary" onClick={() => { setInputs({ search: "", source: "", from: "", until: "" }); setFilters({}); }}>Limpiar</Button><Button variant="secondary" disabled={!summary} onClick={() => window.print()}>Imprimir / Guardar PDF</Button></div>
      </form>
    </section>
    {error ? <Notice tone="error" title="No se pudo cargar el resumen" announce>{error}</Notice> : null}
    {summary ? <>
      <div className="architecture-grid analysis-metrics" aria-label="Resumen de registros PSDEL">
        <article className="architecture-card"><h2>Grupos registrados</h2><p className="analysis-metric-value">{summary.sessions}</p></article>
        <article className="architecture-card"><h2>Participantes</h2><p className="analysis-metric-value">{summary.participants}</p></article>
        <article className="architecture-card"><h2>Asistencias</h2><p className="analysis-metric-value">{summary.attendances}</p></article>
      </div>
      <div className="architecture-grid">
        {[
          { title: "Grupos por módulo", values: summary.bySource.map(({ source, total }) => ({ label: source === "gag" ? "GAG y PGAG" : "Educación Financiera", total })) },
          { title: "Organizaciones históricas", values: [{ label: "GAG", total: summary.gags }, { label: "PGAG", total: summary.pgags }, { label: "Retirados", total: summary.retiredGroups }] },
          { title: "Participación registrada", values: [{ label: "Personas", total: summary.participants }, { label: "Asistencias", total: summary.attendances }] },
        ].map(({ title, values }) => <section key={title} className="panel">
          <h2 className="panel-heading">{title}</h2>
          {values.map(({ label, total }) => <div key={label} className="dashboard-indicator-row">
            <div><span>{label}</span><strong>{total.toLocaleString("es-HN")}</strong></div>
            <progress value={total} max={Math.max(1, ...values.map((row) => row.total))} aria-label={label} />
          </div>)}
        </section>)}
      </div>
      <section className="panel">
        <h2 className="panel-heading">Grupos por módulo de registro</h2>
        <DataTable caption="Grupos por módulo de registro" rows={summary.bySource} rowKey={(row) => row.source} emptyMessage="No hay grupos para estos filtros." columns={[
          { key: "source", header: "Módulo", render: ({ source }) => source === "gag" ? "GAG y PGAG" : "Educación Financiera" },
          { key: "total", header: "Grupos" },
        ]} />
      </section>
      <section className="panel">
        <h2 className="panel-heading">Totales históricos</h2>
        <dl className="report-detail-list"><dt>GAG</dt><dd>{summary.gags}</dd><dt>PGAG</dt><dd>{summary.pgags}</dd><dt>Grupos retirados</dt><dd>{summary.retiredGroups}</dd><dt>Informes trimestrales</dt><dd>{summary.quarterReports}</dd></dl>
      </section>
    </> : !error ? <p className="panel-description" role="status">Calculando resumen.</p> : null}
    {summary && !summary.gags && !summary.pgags && !summary.participants && !summary.sessions ? <Notice title="PSDEL está listo para capturar datos">Los archivos fuente aún no se han importado. Puedes empezar registrando grupos y participantes; el resumen se actualizará con los nuevos registros.</Notice> : null}
  </div>;
}
