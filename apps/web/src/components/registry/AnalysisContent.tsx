"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { RegistryAccessState, RegistryHeader, useRegistryAccess } from "@/components/registry/RegistryAccess";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { Notice } from "@/components/ui/Notice";
import { registryApi, type AnalysisDashboard, type Project } from "@/lib/registry-api";

export function AnalysisContent() {
  const { status, user } = useRegistryAccess();
  const [dashboard, setDashboard] = useState<AnalysisDashboard | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectId, setProjectId] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [department, setDepartment] = useState("");
  const [municipality, setMunicipality] = useState("");
  const [filters, setFilters] = useState<Record<string, string | undefined>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try { setDashboard(await registryApi.analysisDashboard(filters)); setError(null); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo calcular el resumen."); }
    finally { setLoading(false); }
  }, [filters]);
  useEffect(() => {
    if (status !== "authenticated") return;
    void load();
    void registryApi.projects("", "all", 1).then((page) => setProjects(page.items)).catch(() => setProjects([]));
  }, [load, status]);
  if (status !== "authenticated" || !user) return <RegistryAccessState status={status} />;

  function apply(event: FormEvent) {
    event.preventDefault();
    const next = { projectId: projectId || undefined, startDate: startDate || undefined, endDate: endDate || undefined, department: department.trim() || undefined, municipality: municipality.trim() || undefined };
    setFilters(next);
  }
  function clear() { setProjectId(""); setStartDate(""); setEndDate(""); setDepartment(""); setMunicipality(""); setFilters({}); }
  const metrics = [
    { label: "Actividades", value: dashboard?.totals.activities ?? 0, definition: "Publicadas; se excluyen borradores y anuladas." },
    { label: "Participaciones", value: dashboard?.totals.participations ?? 0, definition: "Participaciones activas asociadas a actividades publicadas." },
    { label: "Asistencias", value: dashboard?.totals.attendees ?? 0, definition: "Participaciones activas con asistencia confirmada." },
    { label: "Personas únicas", value: dashboard?.totals.uniquePeople ?? 0, definition: "Cada persona asistente se cuenta una sola vez en el período." },
  ];
  const reportParams = new URLSearchParams(Object.entries(filters).filter(([, value]) => value).map(([key, value]) => [key, value as string]));
  return <div className="registry-workspace">
    <RegistryHeader eyebrow="Análisis · CADE" title="Análisis de monitoreo" description="Resumen de actividades publicadas, participación y asistencia para el ámbito autorizado." area={user.area} />
    {error ? <Notice tone="error" title="No se pudo cargar el análisis" announce>{error}</Notice> : null}
    <section className="panel"><h2 className="panel-heading">Período y alcance</h2><form className="registry-form" onSubmit={apply}><div className="registry-form-grid">
      <div className="field"><label htmlFor="analysis-project" className="field-label">Proyecto</label><select id="analysis-project" className="field-control" value={projectId} onChange={(event) => setProjectId(event.target.value)}><option value="">Todos los proyectos</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></div>
      <FormField label="Desde" name="analysis-start" type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
      <FormField label="Hasta" name="analysis-end" type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} />
      <FormField label="Departamento" name="analysis-department" value={department} maxLength={120} onChange={(event) => setDepartment(event.target.value)} />
      <FormField label="Municipio" name="analysis-municipality" value={municipality} maxLength={120} onChange={(event) => setMunicipality(event.target.value)} />
    </div><div className="action-row"><Button type="submit" loading={loading}>Aplicar filtros</Button><Button type="button" variant="secondary" onClick={clear}>Limpiar</Button></div></form>
      <p className="panel-description">{dashboard ? `Ámbito ${dashboard.area} · Actualizado ${new Date(dashboard.generatedAt).toLocaleString("es-HN")}` : "Las métricas se calcularán con los filtros aplicados."}</p>
    </section>
    <section className="architecture-grid analysis-metrics" aria-label="Métricas del período">{metrics.map((metric) => <article className="architecture-card" key={metric.label}><h2>{metric.label}</h2><p className="analysis-metric-value" aria-live="polite">{loading ? "…" : metric.value.toLocaleString("es-HN")}</p><p>{metric.definition}</p></article>)}</section>
    <section className="panel"><div className="registry-list-heading"><div><h2 className="panel-heading">Resultados por proyecto</h2><p className="panel-description">Cada fila usa el mismo rango y filtros indicados arriba.</p></div><a className="button button-secondary" href={registryApi.reportCsvUrl({ entity: "activities", ...Object.fromEntries(reportParams) })}>Descargar actividades CSV</a></div>
      {dashboard?.byProject.length ? <div className="table-scroll-region" tabIndex={0} aria-label="Tabla desplazable de resultados por proyecto"><table className="data-table"><caption className="sr-only">Actividades y participaciones por proyecto</caption><thead><tr><th scope="col">Proyecto</th><th scope="col">Actividades</th><th scope="col">Participaciones</th><th scope="col">Asistencias</th></tr></thead><tbody>{dashboard.byProject.map((project) => <tr key={project.id}><th scope="row">{project.name}</th><td>{project.activities.toLocaleString("es-HN")}</td><td>{project.participations.toLocaleString("es-HN")}</td><td>{project.attendees.toLocaleString("es-HN")}</td></tr>)}</tbody></table></div> : <Notice title={loading ? "Calculando métricas" : "Sin actividad en el período"}>{loading ? "Se están procesando los registros autorizados." : "No hay actividades publicadas que coincidan con los filtros."}</Notice>}
    </section>
    <section className="panel"><div className="registry-list-heading"><div><h2 className="panel-heading">Distribución por ubicación</h2><p className="panel-description">Se muestran hasta 20 ubicaciones con actividad en el período.</p></div><a className="button button-secondary" href={registryApi.reportCsvUrl({ entity: "participations", ...Object.fromEntries(reportParams) })}>Descargar participaciones CSV</a></div>
      {dashboard?.byLocation.length ? <div className="table-scroll-region" tabIndex={0} aria-label="Tabla desplazable por ubicación"><table className="data-table"><caption className="sr-only">Actividades por departamento y municipio</caption><thead><tr><th scope="col">Departamento</th><th scope="col">Municipio</th><th scope="col">Actividades</th></tr></thead><tbody>{dashboard.byLocation.map((location, index) => <tr key={`${location.department}-${location.municipality}-${index}`}><th scope="row">{location.department}</th><td>{location.municipality}</td><td>{location.activities.toLocaleString("es-HN")}</td></tr>)}</tbody></table></div> : <p className="panel-description">No hay ubicaciones para mostrar con estos filtros.</p>}
    </section>
  </div>;
}
