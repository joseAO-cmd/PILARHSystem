"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { RegistryAccessState, RegistryHeader, useRegistryAccess } from "@/components/registry/RegistryAccess";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { Notice } from "@/components/ui/Notice";
import { ReportExportActions } from "@/components/registry/ReportExportActions";
import { DashboardVisuals } from "@/components/registry/DashboardVisuals";
import { HondurasLocationFields } from "@/components/registry/HondurasLocationFields";
import { registryApi, type AnalysisDashboard, type CatalogItem, type Indicator, type Project, type ReportActivityPage } from "@/lib/registry-api";

function MonthlyReportPanel({ projects, indicators }: { projects: Project[]; indicators: Indicator[] }) {
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [projectId, setProjectId] = useState("");
  const [peopleAge, setPeopleAge] = useState("");
  const [indicatorId, setIndicatorId] = useState("");
  const [department, setDepartment] = useState("");
  const [result, setResult] = useState<AnalysisDashboard | null>(null);
  const [applied, setApplied] = useState<Record<string, string> | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function generate(event: FormEvent) {
    event.preventDefault();
    const filters = { month, projectId, peopleAge, indicatorId, department: department.trim() };
    const clean = Object.fromEntries(Object.entries(filters).filter(([, value]) => value)) as Record<string, string>;
    setLoading(true); setError(null);
    try { setResult(await registryApi.analysisDashboard(clean)); setApplied(clean); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo generar el reporte mensual."); setResult(null); setApplied(null); }
    finally { setLoading(false); }
  }

  const csvContent = result && applied ? [
    ["Reporte mensual CADE"],
    ["Mes", applied.month],
    ["Proyecto", projects.find((project) => project.id === applied.projectId)?.name ?? "Todos"],
    ["Indicador", indicators.find((indicator) => indicator.id === applied.indicatorId)?.name ?? "Todos"],
    ["Antigüedad", applied.peopleAge === "new" ? "Personas nuevas" : applied.peopleAge === "roster" ? "Personas del padrón" : "Todas"],
    ["Departamento", applied.department || "Todos"],
    [],
    ["Proyecto", "Actividades", "Participaciones", "Asistencias"],
    ...result.byProject.map((row) => [row.name, row.activities, row.participations, row.attendees]),
    ["Total", result.totals.activities, result.totals.participations, result.totals.attendees],
    ["Personas únicas", result.totals.uniquePeople],
  ].map((row) => row.map((value) => {
    let text = value === null || value === undefined ? "" : String(value);
    if (/^[\s\u0000-\u001f]*[=+\-@]/.test(text)) text = `'${text}`;
    return `"${text.replaceAll('"', '""')}"`;
  }).join(",")).join("\r\n") : undefined;
  return <section className="panel">
    <div className="registry-list-heading"><div><h2 className="panel-heading">Reporte mensual</h2><p className="panel-description">Resume actividades, participaciones y asistencias según el período y los criterios seleccionados.</p></div>{csvContent ? <ReportExportActions csvContent={csvContent} fileBaseName={`reporte-mensual-cade-${applied?.month ?? "periodo"}`} sheetName="Reporte mensual" /> : null}</div>
    {error ? <Notice tone="error" title="No se pudo generar el reporte" announce>{error}</Notice> : null}
    <form className="registry-form" onSubmit={(event) => void generate(event)}><div className="registry-form-grid">
      <FormField label="Mes" name="monthly-report-month" type="month" value={month} onChange={(event) => setMonth(event.target.value)} required />
      <div className="field"><label htmlFor="monthly-report-project" className="field-label">Proyecto</label><select id="monthly-report-project" className="field-control" value={projectId} onChange={(event) => setProjectId(event.target.value)}><option value="">Todos los proyectos</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></div>
      <div className="field"><label htmlFor="monthly-report-age" className="field-label">Antigüedad de personas</label><select id="monthly-report-age" className="field-control" value={peopleAge} onChange={(event) => setPeopleAge(event.target.value)}><option value="">Todas</option><option value="new">Personas nuevas</option><option value="roster">Personas del padrón</option></select></div>
      <div className="field"><label htmlFor="monthly-report-indicator" className="field-label">Indicador</label><select id="monthly-report-indicator" className="field-control" value={indicatorId} onChange={(event) => setIndicatorId(event.target.value)}><option value="">Todos los indicadores</option>{indicators.map((indicator) => <option key={indicator.id} value={indicator.id}>{indicator.name}</option>)}</select></div>
      <FormField label="Departamento" name="monthly-report-department" value={department} maxLength={120} onChange={(event) => setDepartment(event.target.value)} />
    </div><div className="action-row"><Button type="submit" loading={loading}>Generar reporte</Button></div></form>
    {result ? <div className="panel-subsection">
      <p className="panel-description">Período {applied?.month} · {result.totals.activities.toLocaleString("es-HN")} actividades</p>
      <div className="architecture-grid analysis-metrics" aria-label="Resumen del reporte mensual">
        <article className="architecture-card"><h3>Actividades</h3><p className="analysis-metric-value">{result.totals.activities.toLocaleString("es-HN")}</p></article>
        <article className="architecture-card"><h3>Participaciones</h3><p className="analysis-metric-value">{result.totals.participations.toLocaleString("es-HN")}</p></article>
        <article className="architecture-card"><h3>Asistencias</h3><p className="analysis-metric-value">{result.totals.attendees.toLocaleString("es-HN")}</p></article>
        <article className="architecture-card"><h3>Personas únicas</h3><p className="analysis-metric-value">{result.totals.uniquePeople.toLocaleString("es-HN")}</p></article>
      </div>
      {result.byProject.length ? <div className="table-scroll-region" tabIndex={0} aria-label="Resultados mensuales por proyecto"><table className="data-table"><caption className="sr-only">Resumen mensual por proyecto</caption><thead><tr><th scope="col">Proyecto</th><th scope="col">Actividades</th><th scope="col">Participaciones</th><th scope="col">Asistencias</th></tr></thead><tbody>{result.byProject.map((item) => <tr key={item.id}><th scope="row">{item.name}</th><td data-label="Actividades">{item.activities.toLocaleString("es-HN")}</td><td data-label="Participaciones">{item.participations.toLocaleString("es-HN")}</td><td data-label="Asistencias">{item.attendees.toLocaleString("es-HN")}</td></tr>)}</tbody></table></div> : <Notice title="Sin actividad en el mes">Prueba otro mes o amplía los filtros.</Notice>}
    </div> : <p className="field-helper" role="status">Selecciona los criterios y genera el reporte para ver los resultados.</p>}
  </section>;
}

export function AnalysisContent({ title = "Análisis de monitoreo" }: { title?: string } = {}) {
  const { status, user } = useRegistryAccess();
  const [dashboard, setDashboard] = useState<AnalysisDashboard | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [indicators, setIndicators] = useState<Indicator[]>([]);
  const [activityTypes, setActivityTypes] = useState<CatalogItem[]>([]);
  const [sexes, setSexes] = useState<CatalogItem[]>([]);
  const [projectId, setProjectId] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [department, setDepartment] = useState("");
  const [municipality, setMunicipality] = useState("");
  const [extended, setExtended] = useState<Record<string, string>>({});
  const [filters, setFilters] = useState<Record<string, string | undefined>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reportActivities, setReportActivities] = useState<ReportActivityPage | null>(null);
  const [reportPage, setReportPage] = useState(1);
  const [reportLoading, setReportLoading] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);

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
    void registryApi.indicators({}, false).then((page) => setIndicators(page.items)).catch(() => setIndicators([]));
    void registryApi.catalogs("activity_type").then((items) => setActivityTypes(items.filter((item) => item.isActive))).catch(() => setActivityTypes([]));
    void registryApi.catalogs("sex").then((items) => setSexes(items.filter((item) => item.isActive))).catch(() => setSexes([]));
  }, [load, status]);
  useEffect(() => {
    if (status !== "authenticated" || title !== "Reportes") return;
    let cancelled = false;
    setReportLoading(true);
    void registryApi.reportActivities({ ...filters, page: String(reportPage) })
      .then((result) => { if (!cancelled) { setReportActivities(result); setReportError(null); } })
      .catch((cause: unknown) => { if (!cancelled) setReportError(cause instanceof Error ? cause.message : "No se pudieron cargar las actividades del reporte."); })
      .finally(() => { if (!cancelled) setReportLoading(false); });
    return () => { cancelled = true; };
  }, [filters, reportPage, status, title]);
  if (status !== "authenticated" || !user) return <RegistryAccessState status={status} />;

  function apply(event: FormEvent) {
    event.preventDefault();
    const next = { projectId: projectId || undefined, startDate: startDate || undefined, endDate: endDate || undefined, department: department.trim() || undefined, municipality: municipality.trim() || undefined, ...Object.fromEntries(Object.entries(extended).map(([key, value]) => [key, value.trim() || undefined])) };
    setFilters(next);
    setReportPage(1);
  }
  function clear() { setProjectId(""); setStartDate(""); setEndDate(""); setDepartment(""); setMunicipality(""); setExtended({}); setFilters({}); setReportPage(1); }
  function setExtraFilter(name: string, value: string) { setExtended((current) => ({ ...current, [name]: value })); }
  const metrics = [
    { label: "Actividades", value: dashboard?.totals.activities ?? 0, definition: "Publicadas; se excluyen borradores y anuladas." },
    { label: "Personas únicas", value: dashboard?.totals.uniquePeople ?? 0, definition: "Personas con asistencia confirmada, contadas una vez." },
    { label: "Participaciones", value: dashboard?.totals.participations ?? 0, definition: "Participaciones activas en actividades publicadas." },
    { label: "Asistencias confirmadas", value: dashboard?.totals.attendees ?? 0, definition: "Participaciones activas con asistencia confirmada." },
    { label: "Mujeres", value: dashboard?.charts.bySex.find((item) => /mujer|femenin/i.test(item.label))?.value ?? 0, definition: "Personas únicas con asistencia confirmada." },
    { label: "Hombres", value: dashboard?.charts.bySex.find((item) => /hombre|masculin/i.test(item.label))?.value ?? 0, definition: "Personas únicas con asistencia confirmada." },
  ];
  const reportParams = new URLSearchParams(Object.entries(filters).filter(([, value]) => value).map(([key, value]) => [key, value as string]));
  return <div className="registry-workspace">
    <RegistryHeader eyebrow="Análisis · CADE" title={title} description={title === "Reportes" ? "Consulta indicadores y resultados por período para descargar reportes del ámbito autorizado." : "Resumen de actividades publicadas, participación y asistencia para el ámbito autorizado."} area={user.area} />
    <div className="analysis-export-toolbar no-print" aria-label="Exportar análisis">
      {title === "Reportes" ? <ReportExportActions csvUrl={registryApi.reportCsvUrl({ ...Object.fromEntries(reportParams), entity: "activities" })} fileBaseName="reporte-actividades-cade" sheetName="Actividades" /> : <Button variant="secondary" onClick={() => window.print()}>Imprimir / Guardar PDF</Button>}
    </div>
    {error ? <Notice tone="error" title="No se pudo cargar el análisis" announce>{error}</Notice> : null}
    {title === "Reportes" ? <MonthlyReportPanel projects={projects} indicators={indicators} /> : null}
    <section className="panel"><h2 className="panel-heading">Período y alcance</h2><form className="registry-form" onSubmit={apply}><div className="registry-form-grid">
      <div className="field"><label htmlFor="analysis-project" className="field-label">Proyecto</label><select id="analysis-project" className="field-control" value={projectId} onChange={(event) => setProjectId(event.target.value)}><option value="">Todos los proyectos</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></div>
      <FormField label="Desde" name="analysis-start" type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
      <FormField label="Hasta" name="analysis-end" type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} />
      <HondurasLocationFields prefix="analysis" department={department} municipality={municipality} onDepartmentChange={(value) => { setDepartment(value); setMunicipality(""); }} onMunicipalityChange={setMunicipality} />
      <FormField label="Mes" name="analysis-month" type="month" value={extended.month ?? ""} onChange={(event) => setExtraFilter("month", event.target.value)} />
      <FormField label="Comunidad" name="analysis-community" value={extended.community ?? ""} maxLength={200} onChange={(event) => setExtraFilter("community", event.target.value)} />
      <FormField label="Técnico de campo" name="analysis-technician" value={extended.technician ?? ""} maxLength={120} onChange={(event) => setExtraFilter("technician", event.target.value)} />
      <FormField label="Tema" name="analysis-topic" value={extended.topic ?? ""} maxLength={255} onChange={(event) => setExtraFilter("topic", event.target.value)} />
      <FormField label="Organización" name="analysis-organization" value={extended.organization ?? ""} maxLength={255} onChange={(event) => setExtraFilter("organization", event.target.value)} />
      <div className="field"><label htmlFor="analysis-indicator" className="field-label">Indicador</label><select id="analysis-indicator" className="field-control" value={extended.indicatorId ?? ""} onChange={(event) => setExtraFilter("indicatorId", event.target.value)}><option value="">Todos los indicadores</option>{indicators.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
      <div className="field"><label htmlFor="analysis-activity-type" className="field-label">Tipo de actividad</label><select id="analysis-activity-type" className="field-control" value={extended.activityTypeId ?? ""} onChange={(event) => setExtraFilter("activityTypeId", event.target.value)}><option value="">Todos los tipos</option>{activityTypes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
      <div className="field"><label htmlFor="analysis-sex" className="field-label">Sexo</label><select id="analysis-sex" className="field-control" value={extended.sexCatalogId ?? ""} onChange={(event) => setExtraFilter("sexCatalogId", event.target.value)}><option value="">Todos</option>{sexes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
      <div className="field"><label htmlFor="analysis-age-group" className="field-label">Grupo de edad</label><select id="analysis-age-group" className="field-control" value={extended.ageGroup ?? ""} onChange={(event) => setExtraFilter("ageGroup", event.target.value)}><option value="">Todas las edades</option>{["0-5", "6-11", "12-17", "18-29", "30-59", "60+"].map((value) => <option key={value} value={value}>{value} años</option>)}</select></div>
      <div className="field"><label htmlFor="analysis-people-age" className="field-label">Antigüedad</label><select id="analysis-people-age" className="field-control" value={extended.peopleAge ?? ""} onChange={(event) => setExtraFilter("peopleAge", event.target.value)}><option value="">Todos los registros</option><option value="new">Personas nuevas</option><option value="roster">Personas del padrón</option></select></div>
    </div><div className="action-row"><Button type="submit" loading={loading}>Aplicar filtros</Button><Button type="button" variant="secondary" onClick={clear}>Limpiar</Button></div></form>
      <p className="panel-description">{dashboard ? `Ámbito ${dashboard.area} · Actualizado ${new Date(dashboard.generatedAt).toLocaleString("es-HN")}` : "Las métricas se calcularán con los filtros aplicados."}</p>
    </section>
    <section className="architecture-grid analysis-metrics" aria-label="Métricas del período">{metrics.map((metric) => <article className="architecture-card" key={metric.label}><h2>{metric.label}</h2><p className="analysis-metric-value" aria-live="polite">{loading ? "…" : metric.value.toLocaleString("es-HN")}</p><p>{metric.definition}</p></article>)}</section>
    {dashboard ? <DashboardVisuals data={dashboard} /> : null}
    <section className="panel"><div className="registry-list-heading"><div><h2 className="panel-heading">Resultados por proyecto</h2><p className="panel-description">Cada fila usa el mismo rango y filtros indicados arriba.</p></div></div>
      {dashboard?.byProject.length ? <div className="table-scroll-region" tabIndex={0} aria-label="Tabla de resultados por proyecto"><table className="data-table"><caption className="sr-only">Actividades y participaciones por proyecto</caption><thead><tr><th scope="col">Proyecto</th><th scope="col">Actividades</th><th scope="col">Participaciones</th><th scope="col">Asistencias</th></tr></thead><tbody>{dashboard.byProject.map((project) => <tr key={project.id}><th scope="row">{project.name}</th><td data-label="Actividades">{project.activities.toLocaleString("es-HN")}</td><td data-label="Participaciones">{project.participations.toLocaleString("es-HN")}</td><td data-label="Asistencias">{project.attendees.toLocaleString("es-HN")}</td></tr>)}</tbody></table></div> : <Notice title={loading ? "Calculando métricas" : "Sin actividad en el período"}>{loading ? "Se están procesando los registros autorizados." : "No hay actividades publicadas que coincidan con los filtros."}</Notice>}
    </section>
    <section className="panel"><div className="registry-list-heading"><div><h2 className="panel-heading">Distribución por ubicación</h2><p className="panel-description">Departamentos y municipios con actividades en el período.</p></div></div>
      {dashboard?.byLocation.length ? <div className="table-scroll-region" tabIndex={0} aria-label="Tabla de actividades por ubicación"><table className="data-table"><caption className="sr-only">Actividades por departamento y municipio</caption><thead><tr><th scope="col">Departamento</th><th scope="col">Municipio</th><th scope="col">Actividades</th></tr></thead><tbody>{dashboard.byLocation.map((location, index) => <tr key={`${location.department}-${location.municipality}-${index}`}><th scope="row">{location.department}</th><td data-label="Municipio">{location.municipality}</td><td data-label="Actividades">{location.activities.toLocaleString("es-HN")}</td></tr>)}</tbody></table></div> : <p className="panel-description">No hay ubicaciones para mostrar con estos filtros.</p>}
    </section>
    {title === "Reportes" ? <section className="panel">
      <div className="registry-list-heading"><div><h2 className="panel-heading">Actividades filtradas</h2><p className="panel-description" aria-live="polite">{reportActivities?.total.toLocaleString("es-HN") ?? "—"} resultados con los filtros aplicados.</p></div></div>
      {reportError ? <Notice tone="error" title="No se pudo cargar el reporte" announce>{reportError}</Notice> : null}
      {reportActivities?.items.length ? <div className="table-scroll-region" tabIndex={0} aria-label="Tabla de actividades filtradas"><table className="data-table"><caption className="sr-only">Actividades filtradas para reportes</caption><thead><tr><th scope="col">Actividad</th><th scope="col">Proyecto</th><th scope="col">Fecha</th><th scope="col">Tema</th><th scope="col">Municipio</th><th scope="col">Reportes</th><th scope="col">Personas</th></tr></thead><tbody>{reportActivities.items.map((item) => <tr key={item.id}><th scope="row">{item.activityCode}</th><td data-label="Proyecto">{item.project.name}</td><td data-label="Fecha">{new Date(`${item.activityDate.slice(0, 10)}T00:00:00.000Z`).toLocaleDateString("es-HN")}</td><td data-label="Tema">{item.topic ?? "—"}</td><td data-label="Municipio">{item.municipality ?? "—"}</td><td data-label="Reportes"><div className="registry-row-actions"><Link className="button button-secondary" href={`/analisis/reportes/${encodeURIComponent(item.id)}`}>Reporte</Link><Link className="button button-secondary" href={`/analisis/asistencia?activityId=${encodeURIComponent(item.id)}`}>Asistencia</Link></div></td><td data-label="Personas">{item.participantCount.toLocaleString("es-HN")}</td></tr>)}</tbody></table></div> : <Notice tone="info" title={reportLoading ? "Cargando actividades" : "Sin actividades"}>{reportLoading ? "Se están aplicando los filtros al ámbito autorizado." : "No hay actividades que coincidan con los filtros actuales."}</Notice>}
      {reportActivities && reportActivities.total > reportActivities.pageSize ? <div className="registry-pagination"><Button variant="secondary" disabled={reportPage <= 1 || reportLoading} onClick={() => setReportPage((value) => Math.max(1, value - 1))}>Anterior</Button><span>Página {reportActivities.page} de {Math.ceil(reportActivities.total / reportActivities.pageSize)}</span><Button variant="secondary" disabled={reportPage * reportActivities.pageSize >= reportActivities.total || reportLoading} onClick={() => setReportPage((value) => value + 1)}>Siguiente</Button></div> : null}
    </section> : null}
  </div>;
}
