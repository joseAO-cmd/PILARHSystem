"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { RegistryAccessState, RegistryHeader, useRegistryAccess } from "@/components/registry/RegistryAccess";
import { Button } from "@/components/ui/Button";
import { DataTable } from "@/components/ui/DataTable";
import { FormField } from "@/components/ui/FormField";
import { Notice } from "@/components/ui/Notice";
import { ReportExportActions } from "@/components/registry/ReportExportActions";
import { DashboardVisuals } from "@/components/registry/DashboardVisuals";
import { HondurasLocationFields } from "@/components/registry/HondurasLocationFields";
import { registryApi, type AnalysisDashboard, type CatalogItem, type Indicator, type MonthlyReportDetails, type Project, type ReportActivityPage, reportFilterKeys } from "@/lib/registry-api";

function MonthlyReportPanel({ projects, indicators, initialFilters, inheritedFilters = {} }: { projects: Project[]; indicators: Indicator[]; initialFilters?: Record<string, string>; inheritedFilters?: Record<string, string | undefined> }) {
  const router = useRouter();
  const [month, setMonth] = useState(initialFilters?.month ?? new Date().toISOString().slice(0, 7));
  const [projectId, setProjectId] = useState(initialFilters?.projectId ?? "");
  const [peopleAge, setPeopleAge] = useState(initialFilters?.peopleAge ?? "");
  const [indicatorId, setIndicatorId] = useState(initialFilters?.indicatorId ?? "");
  const [department, setDepartment] = useState(initialFilters?.department ?? "");
  const [municipality, setMunicipality] = useState(initialFilters?.municipality ?? "");
  const [result, setResult] = useState<AnalysisDashboard | null>(null);
  const [details, setDetails] = useState<MonthlyReportDetails | null>(null);
  const [applied, setApplied] = useState<Record<string, string> | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function generate(event: FormEvent) {
    event.preventDefault();
    const filters = { ...inheritedFilters, ...initialFilters, month, projectId, peopleAge, indicatorId, department, municipality };
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) if (value) query.set(key, value);
    router.push(`/analisis/reportes/mensual?${query}`);
  }

  useEffect(() => {
    if (!initialFilters?.month) return;
    let active = true;
    setLoading(true);
    void Promise.all([registryApi.analysisDashboard(initialFilters), registryApi.monthlyReportDetails(initialFilters)]).then(([data, monthly]) => {
      if (active) { setResult(data); setDetails(monthly); setApplied(initialFilters); setError(null); }
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : "No se pudo generar el reporte mensual.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [initialFilters]);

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
    [],
    ["Desglose", "Categoría", "Personas"],
    ...[["Sexo", result.charts.bySex], ["Edad", result.charts.byAge], ["Municipio", result.charts.byMunicipality], ["Temática", details?.thematic ?? []]].flatMap(([label, values]) => (values as { label: string; value: number }[]).map((row) => [label, row.label, row.value])),
    [],
    ["Indicador", "Unidad", "Resultado mensual", "Meta"],
    ...result.charts.indicators.map((row) => [row.label, row.unit, row.value, row.target]),
    [],
    ["Técnico de campo", "Actividades", "Participaciones", "Ubicaciones"],
    ...(details?.technicians ?? []).map((row) => [row.name, row.activities, row.participations, row.locations.join("; ")]),
    [],
    ["Grupo capacitado", "Actividades", "Participaciones", "Personas únicas", "Personas nuevas"],
    ...(details?.trained ?? []).map((row) => [row.name, row.activities, row.participations, row.people, row.newPeople]),
    [],
    ["Grupo no capacitado", "Ubicación"],
    ...(details?.untrained ?? []).map((row) => [row.name, row.location]),
  ].map((row) => row.map((value) => {
    let text = value === null || value === undefined ? "" : String(value);
    if (/^[\s\u0000-\u001f]*[=+\-@]/.test(text)) text = `'${text}`;
    return `"${text.replaceAll('"', '""')}"`;
  }).join(",")).join("\r\n") : undefined;
  return <section className="panel">
    <div className="registry-list-heading"><div><h2 className="panel-heading">Reporte mensual</h2><p className="panel-description">Resume actividades, participaciones y asistencias según el período y los criterios seleccionados.</p></div>{csvContent ? <ReportExportActions csvContent={csvContent} fileBaseName={`reporte-mensual-cade-${applied?.month ?? "periodo"}`} sheetName="Reporte mensual" /> : null}</div>
    {error ? <Notice tone="error" title="No se pudo generar el reporte" announce>{error}</Notice> : null}
    {initialFilters ? <Link className="button button-secondary no-print" href="/analisis/reportes">Volver a reportes</Link> : null}
    <form className="registry-form no-print" onSubmit={generate}><div className="registry-form-grid">
      <FormField label="Mes" name="monthly-report-month" type="month" value={month} onChange={(event) => setMonth(event.target.value)} required />
      <div className="field"><label htmlFor="monthly-report-project" className="field-label">Proyecto</label><select id="monthly-report-project" className="field-control" value={projectId} onChange={(event) => setProjectId(event.target.value)}><option value="">Todos los proyectos</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></div>
      <div className="field"><label htmlFor="monthly-report-age" className="field-label">Antigüedad de personas</label><select id="monthly-report-age" className="field-control" value={peopleAge} onChange={(event) => setPeopleAge(event.target.value)}><option value="">Todas</option><option value="new">Personas nuevas</option><option value="roster">Personas del padrón</option></select></div>
      <div className="field"><label htmlFor="monthly-report-indicator" className="field-label">Indicador</label><select id="monthly-report-indicator" className="field-control" value={indicatorId} onChange={(event) => setIndicatorId(event.target.value)}><option value="">Todos los indicadores</option>{indicators.map((indicator) => <option key={indicator.id} value={indicator.id}>{indicator.name}</option>)}</select></div>
      <HondurasLocationFields prefix="monthly-report-location" department={department} municipality={municipality} onDepartmentChange={setDepartment} onMunicipalityChange={setMunicipality} />
    </div><div className="action-row"><Button type="submit" loading={loading}>{initialFilters ? "Actualizar reporte" : "Generar reporte"}</Button></div></form>
    {result ? <div className="monthly-report-results">
      <p className="panel-description">Período {applied?.month} · {result.totals.activities.toLocaleString("es-HN")} actividades</p>
      <div className="architecture-grid analysis-metrics" aria-label="Resumen del reporte mensual">
        <article className="architecture-card"><h3>Actividades</h3><p className="analysis-metric-value">{result.totals.activities.toLocaleString("es-HN")}</p></article>
        <article className="architecture-card"><h3>Participaciones</h3><p className="analysis-metric-value">{result.totals.participations.toLocaleString("es-HN")}</p></article>
        <article className="architecture-card"><h3>Asistencias</h3><p className="analysis-metric-value">{result.totals.attendees.toLocaleString("es-HN")}</p></article>
        <article className="architecture-card"><h3>Personas únicas</h3><p className="analysis-metric-value">{result.totals.uniquePeople.toLocaleString("es-HN")}</p></article>
      </div>
      <h3>Desglose de participantes</h3>
      <div className="architecture-grid">
        {[
          { title: "Por sexo", rows: result.charts.bySex },
          { title: "Por grupo de edad", rows: result.charts.byAge },
          { title: "Por municipio", rows: result.charts.byMunicipality },
          { title: "Por temática", rows: details?.thematic ?? [] },
        ].map(({ title, rows }) => <section className="architecture-card" key={title}><h4>{title}</h4>
          {rows.length ? <dl className="report-detail-list">{rows.map((row) => <div key={row.label}><dt>{row.label}</dt><dd>{row.value.toLocaleString("es-HN")}</dd></div>)}</dl> : <p>Sin datos.</p>}
        </section>)}
      </div>
      <h3>Indicadores y avance de metas</h3>
      <DataTable caption="Indicadores y avance de metas" rows={result.charts.indicators} rowKey={(row) => row.id} emptyMessage="No hay indicadores activos." columns={[
        { key: "label", header: "Indicador" }, { key: "unit", header: "Unidad" },
        { key: "value", header: "Resultado del mes" }, { key: "target", header: "Meta" },
        { key: "id", header: "Avance mensual", render: (row) => row.target > 0 ? `${Math.round(row.value / row.target * 100)}%` : "Sin meta" },
      ]} />
      <h3>Actividades del período por técnico de campo</h3>
      <DataTable caption="Actividades por técnico de campo" rows={details?.technicians ?? []} rowKey={(row) => row.name} emptyMessage="No hay técnicos de campo en el período." columns={[
        { key: "name", header: "Técnico" }, { key: "activities", header: "Actividades impartidas" },
        { key: "participations", header: "Participaciones" }, { key: "locations", header: "Ubicaciones", render: (row) => row.locations.join(", ") || "-" },
      ]} />
      <h3>Grupos capacitados</h3>
      <DataTable caption="Grupos capacitados" rows={details?.trained ?? []} rowKey={(row) => row.name} emptyMessage="No hay grupos con participaciones en el período." columns={[
        { key: "name", header: "Grupo u organización" }, { key: "activities", header: "Actividades" },
        { key: "participations", header: "Participaciones" }, { key: "people", header: "Personas únicas" }, { key: "newPeople", header: "Personas nuevas" },
      ]} />
      <h3>Grupos no capacitados</h3>
      <DataTable caption="Grupos no capacitados" rows={details?.untrained ?? []} rowKey={(row) => `${row.name}-${row.location}`} emptyMessage="No hay grupos pendientes de capacitación para estos filtros." columns={[
        { key: "name", header: "Grupo u organización" }, { key: "location", header: "Ubicación" },
      ]} />
    </div> : <p className="field-helper" role="status">{initialFilters ? loading ? "Generando el reporte." : "Selecciona un mes en Reportes." : "Selecciona los criterios y genera el reporte para ver los resultados."}</p>}
  </section>;
}

export function MonthlyReportContent({ filters }: { filters: Record<string, string> }) {
  const { status, user } = useRegistryAccess();
  const [projects, setProjects] = useState<Project[]>([]);
  const [indicators, setIndicators] = useState<Indicator[]>([]);
  useEffect(() => {
    if (status !== "authenticated") return;
    void registryApi.projects("", "all", 1).then((page) => setProjects(page.items)).catch(() => setProjects([]));
    void registryApi.indicators().then((page) => setIndicators(page.items)).catch(() => setIndicators([]));
  }, [status]);
  if (status !== "authenticated" || !user) return <RegistryAccessState status={status} />;
  return <div className="registry-workspace"><RegistryHeader eyebrow="Reportes · CADE" title="Reporte mensual" description={filters.month ?? ""} area={user.area} /><MonthlyReportPanel projects={projects} indicators={indicators} initialFilters={filters} /></div>;
}

export function AnalysisContent({ title = "Análisis de monitoreo", initialFilters = {} }: { title?: string; initialFilters?: Record<string, string> } = {}) {
  const { status, user } = useRegistryAccess();
  const [dashboard, setDashboard] = useState<AnalysisDashboard | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [indicators, setIndicators] = useState<Indicator[]>([]);
  const [activityTypes, setActivityTypes] = useState<CatalogItem[]>([]);
  const [reportOptions, setReportOptions] = useState<{ communities: string[]; technicians: string[]; organizations: string[] }>({ communities: [], technicians: [], organizations: [] });
  const [sexes, setSexes] = useState<CatalogItem[]>([]);
  const [projectId, setProjectId] = useState(initialFilters.projectId ?? "");
  const [startDate, setStartDate] = useState(initialFilters.startDate ?? "");
  const [endDate, setEndDate] = useState(initialFilters.endDate ?? "");
  const [department, setDepartment] = useState(initialFilters.department ?? "");
  const [municipality, setMunicipality] = useState(initialFilters.municipality ?? "");
  const [extended, setExtended] = useState<Record<string, string>>(Object.fromEntries(Object.entries(initialFilters).filter(([key]) => !["projectId", "startDate", "endDate", "department", "municipality"].includes(key))));
  const [filters, setFilters] = useState<Record<string, string | undefined>>(initialFilters);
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
    if (title !== "Reportes") void load();
    void registryApi.projects("", "all", 1).then((page) => setProjects(page.items)).catch(() => setProjects([]));
    void registryApi.indicators({}, false).then((page) => setIndicators(page.items)).catch(() => setIndicators([]));
    void registryApi.catalogs("activity_type").then((items) => setActivityTypes(items.filter((item) => item.isActive))).catch(() => setActivityTypes([]));
    if (title === "Reportes") void registryApi.reportFilterOptions().then(setReportOptions).catch(() => undefined);
    void registryApi.catalogs("sex").then((items) => setSexes(items.filter((item) => item.isActive))).catch(() => setSexes([]));
  }, [load, status, title]);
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
  const locationsByDepartment = new Map<string, { department: string; municipalities: Set<string>; activities: number }>();
  for (const location of dashboard?.byLocation ?? []) {
    const key = location.department.trim().toLocaleLowerCase("es");
    const department = locationsByDepartment.get(key) ?? { department: location.department, municipalities: new Set<string>(), activities: 0 };
    department.municipalities.add(location.municipality.trim());
    department.activities += location.activities;
    locationsByDepartment.set(key, department);
  }
  const locationSummary = [...locationsByDepartment.values()].sort((a, b) => a.department.localeCompare(b.department, "es"));

  if (status !== "authenticated" || !user) return <RegistryAccessState status={status} />;

  function apply(event: FormEvent) {
    event.preventDefault();
    const next: Record<string, string | undefined> = { projectId: projectId || undefined, startDate: startDate || undefined, endDate: endDate || undefined, department: department.trim() || undefined, municipality: municipality.trim() || undefined, ...Object.fromEntries(Object.entries(extended).map(([key, value]) => [key, value.trim() || undefined])) };
    setFilters(next);
    if (title === "Reportes") {
      const params = new URLSearchParams();
      for (const key of reportFilterKeys) {
        const value = next[key];
        if (value) params.set(key, value);
      }
      window.history.replaceState(null, "", params.size ? `/analisis/reportes?${params}` : "/analisis/reportes");
    }
    setReportPage(1);
  }
  function clear() { setProjectId(""); setStartDate(""); setEndDate(""); setDepartment(""); setMunicipality(""); setExtended({}); setFilters({}); setReportPage(1); if (title === "Reportes") window.history.replaceState(null, "", "/analisis/reportes"); }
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
  const reportQuery = reportParams.size ? `?${reportParams}` : "";
  const printProject = projects.find((project) => project.id === filters.projectId);
  const printFilters = [
    ["Proyecto", printProject?.name ?? (filters.projectId ? "Proyecto seleccionado" : "")],
    ["Desde", filters.startDate], ["Hasta", filters.endDate], ["Mes", filters.month],
    ["Departamento", filters.department], ["Municipio", filters.municipality],
    ["Comunidad", filters.community], ["Técnico de campo", filters.technician],
    ["Tema", filters.topic], ["Organización", filters.organization],
    ["Indicador", indicators.find((item) => item.id === filters.indicatorId)?.name],
    ["Tipo de actividad", activityTypes.find((item) => item.id === filters.activityTypeId)?.name],
    ["Sexo", sexes.find((item) => item.id === filters.sexCatalogId)?.name],
    ["Grupo de edad", filters.ageGroup],
    ["Antigüedad", filters.peopleAge === "new" ? "Personas nuevas" : filters.peopleAge === "roster" ? "Personas del padrón" : ""],
  ].flatMap(([label, value]) => value ? [`${label}: ${value}`] : []);
  return <div className={title === "Reportes" ? "registry-workspace" : "registry-workspace dashboard-workspace"}>
    {title !== "Reportes" ? <header className="dashboard-print-header">
      <div className="dashboard-print-brand"><img src="/LogoPILARHplano.png" width={90} height={40} alt="PILARH" /><span>Sistema de Registro · Dashboard</span></div>
      <h1>Seguimiento del proyecto</h1>
      <p><strong>Filtros aplicados:</strong> {printFilters.join(" · ") || "Ninguno"}</p>
      <h2>{printProject?.name ?? "Todos los proyectos"}</h2>
      {printProject ? <p>Período: {printProject.startDate.slice(0, 10)} – {printProject.endDate?.slice(0, 10) ?? "Sin fecha final"}{printProject.monitoringLead ? ` · Responsable de monitoreo: ${printProject.monitoringLead}` : ""}</p> : null}
      {dashboard ? <p>Última actualización: {new Date(dashboard.generatedAt).toLocaleString("es-HN")}</p> : null}
    </header> : null}
    <div className={title === "Reportes" ? undefined : "no-print"}><RegistryHeader eyebrow="Análisis · CADE" title={title === "Reportes" ? "Reportes del proyecto" : title} description={title === "Reportes" ? "Consulta indicadores y resultados por período para descargar reportes del ámbito autorizado." : "Resumen de actividades publicadas, participación y asistencia para el ámbito autorizado."} area={user.area} /></div>
    <div className="analysis-export-toolbar no-print" aria-label="Exportar análisis">
      {title === "Reportes" ? <ReportExportActions printDataset csvUrl={registryApi.reportCsvUrl({ ...Object.fromEntries(reportParams), entity: "activities" })} fileBaseName="reporte-actividades-cade" sheetName="Actividades" /> : <Button variant="secondary" onClick={() => window.print()}>Imprimir / Guardar PDF</Button>}
    </div>
    {error ? <Notice tone="error" title="No se pudo cargar el análisis" announce>{error}</Notice> : null}
    {title === "Reportes" ? <div className="no-print"><MonthlyReportPanel projects={projects} indicators={indicators} inheritedFilters={filters} /></div> : null}
    <section className="panel no-print"><h2 className="panel-heading">{title === "Reportes" ? "Filtrar actividades para reportes" : "Período y alcance"}</h2><form className="registry-form" onSubmit={apply}><div className="registry-form-grid">
      <div className="field"><label htmlFor="analysis-project" className="field-label">Proyecto</label><select id="analysis-project" className="field-control" value={projectId} onChange={(event) => setProjectId(event.target.value)}><option value="">Todos los proyectos</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></div>
      <FormField label="Desde" name="analysis-start" type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
      <FormField label="Hasta" name="analysis-end" type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} />
      <HondurasLocationFields prefix="analysis" department={department} municipality={municipality} onDepartmentChange={(value) => { setDepartment(value); setMunicipality(""); }} onMunicipalityChange={setMunicipality} />
      <FormField label="Mes" name="analysis-month" type="month" value={extended.month ?? ""} onChange={(event) => setExtraFilter("month", event.target.value)} />
      {title === "Reportes" ? <div className="field"><label className="field-label" htmlFor="analysis-community">Comunidad</label><select id="analysis-community" className="field-control" value={extended.community ?? ""} onChange={(event) => setExtraFilter("community", event.target.value)}><option value="">Todos</option>{extended.community && !reportOptions.communities.includes(extended.community) ? <option>{extended.community}</option> : null}{reportOptions.communities.map((option) => <option key={option}>{option}</option>)}</select></div> : <FormField label="Comunidad" name="analysis-community" value={extended.community ?? ""} maxLength={200} onChange={(event) => setExtraFilter("community", event.target.value)} />}
      {title === "Reportes" ? <div className="field"><label className="field-label" htmlFor="analysis-technician">Técnico</label><select id="analysis-technician" className="field-control" value={extended.technician ?? ""} onChange={(event) => setExtraFilter("technician", event.target.value)}><option value="">Todos</option>{extended.technician && !reportOptions.technicians.includes(extended.technician) ? <option>{extended.technician}</option> : null}{reportOptions.technicians.map((option) => <option key={option}>{option}</option>)}</select></div> : <FormField label="Técnico de campo" name="analysis-technician" value={extended.technician ?? ""} maxLength={120} onChange={(event) => setExtraFilter("technician", event.target.value)} />}
      <FormField label="Tema" name="analysis-topic" value={extended.topic ?? ""} maxLength={255} onChange={(event) => setExtraFilter("topic", event.target.value)} />
      {title === "Reportes" ? <div className="field"><label className="field-label" htmlFor="analysis-organization">Organización</label><select id="analysis-organization" className="field-control" value={extended.organization ?? ""} onChange={(event) => setExtraFilter("organization", event.target.value)}><option value="">Todos</option>{extended.organization && !reportOptions.organizations.includes(extended.organization) ? <option>{extended.organization}</option> : null}{reportOptions.organizations.map((option) => <option key={option}>{option}</option>)}</select></div> : <FormField label="Organización" name="analysis-organization" value={extended.organization ?? ""} maxLength={255} onChange={(event) => setExtraFilter("organization", event.target.value)} />}
      <div className="field"><label htmlFor="analysis-indicator" className="field-label">Indicador</label><select id="analysis-indicator" className="field-control" value={extended.indicatorId ?? ""} onChange={(event) => setExtraFilter("indicatorId", event.target.value)}><option value="">Todos los indicadores</option>{indicators.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
      <div className="field"><label htmlFor="analysis-activity-type" className="field-label">Tipo de actividad</label><select id="analysis-activity-type" className="field-control" value={extended.activityTypeId ?? ""} onChange={(event) => setExtraFilter("activityTypeId", event.target.value)}><option value="">Todos los tipos</option>{activityTypes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
      <div className="field"><label htmlFor="analysis-sex" className="field-label">Sexo</label><select id="analysis-sex" className="field-control" value={extended.sexCatalogId ?? ""} onChange={(event) => setExtraFilter("sexCatalogId", event.target.value)}><option value="">Todos</option>{sexes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
      <div className="field"><label htmlFor="analysis-age-group" className="field-label">Grupo de edad</label><select id="analysis-age-group" className="field-control" value={extended.ageGroup ?? ""} onChange={(event) => setExtraFilter("ageGroup", event.target.value)}><option value="">Todas las edades</option>{["0-5", "6-11", "12-17", "18-29", "30-59", "60+"].map((value) => <option key={value} value={value}>{value} años</option>)}</select></div>
      <div className="field"><label htmlFor="analysis-people-age" className="field-label">Antigüedad</label><select id="analysis-people-age" className="field-control" value={extended.peopleAge ?? ""} onChange={(event) => setExtraFilter("peopleAge", event.target.value)}><option value="">Todos los registros</option><option value="new">Personas nuevas</option><option value="roster">Personas del padrón</option></select></div>
    </div><div className="action-row"><Button type="submit" loading={loading}>{title === "Reportes" ? "Filtrar" : "Aplicar filtros"}</Button><Button type="button" variant="secondary" onClick={clear}>Limpiar</Button></div></form>
      {title !== "Reportes" ? <p className="panel-description">{dashboard ? `Ámbito ${dashboard.area} · Actualizado ${new Date(dashboard.generatedAt).toLocaleString("es-HN")}` : "Las métricas se calcularán con los filtros aplicados."}</p> : null}
    </section>
    {title !== "Reportes" ? <>
    <section className="architecture-grid analysis-metrics" aria-label="Métricas del período">{metrics.map((metric) => <article className="architecture-card" key={metric.label}><h2>{metric.label}</h2><p className="analysis-metric-value" aria-live="polite">{loading ? "…" : metric.value.toLocaleString("es-HN")}</p><p>{metric.definition}</p></article>)}</section>
    {dashboard ? <DashboardVisuals data={dashboard} /> : null}
    <section className="panel"><div className="registry-list-heading"><div><h2 className="panel-heading">Resultados por proyecto</h2><p className="panel-description">Cada fila usa el mismo rango y filtros indicados arriba.</p></div></div>
      {dashboard?.byProject.length ? <div className="table-scroll-region" tabIndex={0} aria-label="Tabla de resultados por proyecto"><table className="data-table"><caption className="sr-only">Actividades y participaciones por proyecto</caption><thead><tr><th scope="col">Proyecto</th><th scope="col">Actividades</th><th scope="col">Participaciones</th><th scope="col">Asistencias</th></tr></thead><tbody>{dashboard.byProject.map((project) => <tr key={project.id}><th scope="row">{project.name}</th><td data-label="Actividades">{project.activities.toLocaleString("es-HN")}</td><td data-label="Participaciones">{project.participations.toLocaleString("es-HN")}</td><td data-label="Asistencias">{project.attendees.toLocaleString("es-HN")}</td></tr>)}</tbody></table></div> : <Notice title={loading ? "Calculando métricas" : "Sin actividad en el período"}>{loading ? "Se están procesando los registros autorizados." : "No hay actividades publicadas que coincidan con los filtros."}</Notice>}
    </section>
    <section className="panel"><div className="registry-list-heading"><div><h2 className="panel-heading">Distribución por ubicación</h2><p className="panel-description">Departamentos y municipios con actividades en el período.</p></div></div>
      {locationSummary.length ? <div className="table-scroll-region" tabIndex={0} aria-label="Tabla de actividades por ubicación"><table className="data-table"><caption className="sr-only">Actividades por departamento y municipio</caption><thead><tr><th scope="col">Departamento</th><th scope="col">Municipios</th><th scope="col">Actividades</th></tr></thead><tbody>{locationSummary.map((location) => <tr key={location.department}><th scope="row">{location.department}</th><td data-label="Municipios">{[...location.municipalities].sort((a, b) => a.localeCompare(b, "es")).join(", ")}</td><td data-label="Actividades">{location.activities.toLocaleString("es-HN")}</td></tr>)}</tbody></table></div> : <p className="panel-description">No hay ubicaciones para mostrar con estos filtros.</p>}
    </section>
    </> : null}
    {title === "Reportes" ? <section className="panel">
      <div className="registry-list-heading"><div><h2 className="panel-heading">Actividades filtradas</h2><p className="panel-description" aria-live="polite">{reportActivities?.total.toLocaleString("es-HN") ?? "—"} resultados con los filtros aplicados.</p></div></div>
      {reportError ? <Notice tone="error" title="No se pudo cargar el reporte" announce>{reportError}</Notice> : null}
      {reportActivities?.items.length ? <div className="table-scroll-region" tabIndex={0} aria-label="Tabla de actividades filtradas"><table className="data-table"><caption className="sr-only">Actividades filtradas para reportes</caption><thead><tr><th scope="col">Actividad</th><th scope="col">Proyecto</th><th scope="col">Fecha</th><th scope="col">Tema</th><th scope="col">Municipio</th><th scope="col">Reportes</th><th scope="col" className="report-print-total">Personas</th></tr></thead><tbody>{reportActivities.items.map((item) => <tr key={item.id}><th scope="row">{item.activityCode}</th><td data-label="Proyecto">{item.project.name}</td><td data-label="Fecha">{new Date(`${item.activityDate.slice(0, 10)}T00:00:00.000Z`).toLocaleDateString("es-HN", { timeZone: "UTC" })}</td><td data-label="Tema">{item.topic ?? "—"}</td><td data-label="Municipio">{item.municipality ?? "—"}</td><td data-label="Reportes"><div className="registry-row-actions"><Link className="button button-secondary" href={`/analisis/reportes/${encodeURIComponent(item.id)}${reportQuery}`}>Reporte</Link><Link className="button button-secondary" href={`/analisis/reportes/${encodeURIComponent(item.id)}/asistencia${reportQuery}`}>Asistencia</Link></div></td><td data-label="Personas" className="report-print-total">{item.participantCount.toLocaleString("es-HN")}</td></tr>)}</tbody></table></div> : <Notice tone="info" title={reportLoading ? "Cargando actividades" : "Sin actividades"}>{reportLoading ? "Se están aplicando los filtros al ámbito autorizado." : "No hay actividades que coincidan con los filtros actuales."}</Notice>}
      {reportActivities && reportActivities.total > reportActivities.pageSize ? <div className="registry-pagination"><Button variant="secondary" disabled={reportPage <= 1 || reportLoading} onClick={() => setReportPage((value) => Math.max(1, value - 1))}>Anterior</Button><span>Página {reportActivities.page} de {Math.ceil(reportActivities.total / reportActivities.pageSize)}</span><Button variant="secondary" disabled={reportPage * reportActivities.pageSize >= reportActivities.total || reportLoading} onClick={() => setReportPage((value) => value + 1)}>Siguiente</Button></div> : null}
    </section> : null}
  </div>;
}
