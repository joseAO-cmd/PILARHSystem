"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { RegistryAccessState, RegistryHeader, useRegistryAccess } from "@/components/registry/RegistryAccess";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { Notice } from "@/components/ui/Notice";
import { ReportExportActions } from "@/components/registry/ReportExportActions";
import { registryApi, type ConsultationEntity, type ConsultationPage, type Project } from "@/lib/registry-api";

const entityNames: Record<ConsultationEntity, string> = { activities: "Actividades", people: "Personas", groups: "Grupos", participations: "Participaciones", evidences: "Evidencias" };
const columns: Record<ConsultationEntity, string[]> = {
  activities: ["Código", "Fecha", "Proyecto", "Tema", "Técnico responsable", "Técnicos de campo", "Municipio", "Estado"],
  people: ["Código", "Nombre", "Organización", "Departamento", "Municipio", "Estado"],
  groups: ["Grupo", "Proyecto", "Integrantes", "Departamento", "Municipio", "Estado"],
  participations: ["Código", "Fecha", "Actividad", "Persona", "Asistencia", "Estado"],
  evidences: ["Evidencia", "Tipo", "Actividad", "Revisión", "Fecha", "Estado"],
};
const sortOptions: Record<ConsultationEntity, Array<{ value: string; label: string }>> = {
  activities: [{ value: "date", label: "Fecha" }, { value: "name", label: "Tema" }, { value: "code", label: "Código" }],
  people: [{ value: "name", label: "Nombre" }, { value: "code", label: "Código" }],
  groups: [{ value: "name", label: "Nombre" }, { value: "date", label: "Fecha de creación" }],
  participations: [{ value: "date", label: "Fecha" }, { value: "name", label: "Persona" }, { value: "code", label: "Código" }],
  evidences: [{ value: "date", label: "Fecha" }, { value: "name", label: "Nombre" }, { value: "code", label: "Actividad" }],
};

function value(row: Record<string, unknown>, key: string) {
  if (key === "date") return row.activityDate ?? row.participationDate ?? row.createdAt;
  if (key === "name") return row.topic ?? row.name ?? row.firstNames ?? row.participationCode;
  if (key === "code") return row.activityCode ?? row.personCode ?? row.participationCode;
  if (key === "status") {
    const status = row.status ?? (row.isVoided ? "cancelled" : "active");
    return status === "active" ? "Activo" : status === "draft" ? "Borrador" : status === "cancelled" ? "Anulado" : status === "inactive" ? "Inactivo" : String(status);
  }
  if (key === "project") return (row.project as { name?: string } | null)?.name ?? "—";
  if (key === "count") return (row._count as { members?: number } | undefined)?.members ?? 0;
  if (key === "person") { const person = row.person as { firstNames?: string; lastNames?: string } | undefined; return person ? `${person.firstNames ?? ""} ${person.lastNames ?? ""}`.trim() : "—"; }
  if (key === "activity") { const activity = row.activity as { activityCode?: string; topic?: string } | undefined; return activity ? `${activity.activityCode ?? ""} · ${activity.topic ?? "Actividad"}` : "—"; }
  if (key === "fieldTechnicians") return Array.isArray(row.fieldTechnicians) ? row.fieldTechnicians.join(", ") || "—" : "—";
  if (key === "attended") return row.attended ? "Sí" : "No";
  if (key === "isVoided") return row.isVoided ? "Anulada" : "Vigente";
  if (key === "reviewStatus") return row.reviewStatus === "complete" ? "Completa" : "Pendiente";
  const raw = row[key];
  if (raw === null || raw === undefined || raw === "") return "—";
  if (raw instanceof Date || (typeof raw === "string" && /Date$|At$/.test(key))) return new Date(String(raw)).toLocaleDateString("es-HN");
  return String(raw);
}

function fieldKeys(entity: ConsultationEntity) {
  return entity === "activities" ? ["activityCode", "activityDate", "project", "topic", "leadTechnician", "fieldTechnicians", "municipality", "status"]
    : entity === "people" ? ["personCode", "fullName", "organization", "department", "municipality", "status"]
      : entity === "groups" ? ["name", "project", "count", "department", "municipality", "status"]
        : entity === "participations" ? ["participationCode", "participationDate", "activity", "person", "attended", "status"]
          : ["name", "type", "activity", "reviewStatus", "createdAt", "isVoided"];
}

function cell(row: Record<string, unknown>, key: string) {
  if (key === "fullName") return `${String(row.firstNames ?? "")} ${String(row.lastNames ?? "")}`.trim() || "—";
  return String(value(row, key));
}

function rowHref(entity: ConsultationEntity, row: Record<string, unknown>) {
  const id = String(row.id ?? "");
  const activity = row.activity as { id?: string } | undefined;
  if (entity === "activities") return `/actividades?activity=${encodeURIComponent(id)}`;
  if (entity === "people") return `/personas?person=${encodeURIComponent(id)}`;
  if (entity === "groups") return `/grupos?group=${encodeURIComponent(id)}`;
  return `/actividades?activity=${encodeURIComponent(activity?.id ?? "")}`;
}

export function ConsultationContent({ initialEntity = "activities", initialActivityId, title, description }: { initialEntity?: ConsultationEntity; initialActivityId?: string; title?: string; description?: string } = {}) {
  const { status, user } = useRegistryAccess();
  const [entity, setEntity] = useState<ConsultationEntity>(initialEntity);
  const [result, setResult] = useState<ConsultationPage | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [search, setSearch] = useState("");
  const [projectId, setProjectId] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [department, setDepartment] = useState("");
  const [municipality, setMunicipality] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sortBy, setSortBy] = useState("date");
  const [sortDirection, setSortDirection] = useState("desc");
  const [filters, setFilters] = useState<Record<string, string>>({ entity: initialEntity, ...(initialActivityId ? { activityId: initialActivityId } : {}), page: "1", sortBy: "date", sortDirection: "desc", status: "all" });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setLoading(true);
    try { setResult(await registryApi.consultation(filters)); setError(null); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo realizar la consulta."); }
    finally { setLoading(false); }
  }, [filters]);
  useEffect(() => { if (status === "authenticated") { void load(); void registryApi.projects("", "all", 1).then((page) => setProjects(page.items)).catch(() => setProjects([])); } }, [load, status]);

  if (status !== "authenticated" || !user) return <RegistryAccessState status={status} />;
  const activeFilters = Object.entries(filters).filter(([key, value]) => value && key !== "page" && key !== "entity" && key !== "activityId" && !(key === "status" && value === "all") && !(key === "sortBy" && value === sortOptions[entity][0]?.value) && !(key === "sortDirection" && value === "desc"));
  const filterLabels: Record<string, string> = { search: "Búsqueda", projectId: "Proyecto", startDate: "Desde", endDate: "Hasta", department: "Departamento", municipality: "Municipio", status: "Estado", sortBy: "Orden", sortDirection: "Dirección" };
  const filterValue = (key: string, value: string) => key === "projectId" ? projects.find((project) => project.id === value)?.name ?? value : key === "status" ? value === "active" ? "Activos" : value === "inactive" ? "Inactivos o anulados" : "Todos" : key === "sortBy" ? sortOptions[entity].find((option) => option.value === value)?.label ?? value : value === "asc" ? "Ascendente" : value === "desc" ? "Descendente" : value;
  function apply(event: FormEvent) {
    event.preventDefault();
    setFilters({ entity, ...(initialActivityId ? { activityId: initialActivityId } : {}), search, projectId, startDate, endDate, department, municipality, status: statusFilter, sortBy, sortDirection, page: "1" });
  }
  function clear() {
    setSearch(""); setProjectId(""); setStartDate(""); setEndDate(""); setDepartment(""); setMunicipality(""); setStatusFilter("all"); setSortBy("date"); setSortDirection("desc");
    setFilters({ entity, ...(initialActivityId ? { activityId: initialActivityId } : {}), page: "1", sortBy: "date", sortDirection: "desc", status: "all" });
  }
  const attendanceExportFilters = {
    entity: "participations",
    search: filters.search,
    projectId: filters.projectId,
    startDate: filters.startDate,
    endDate: filters.endDate,
    department: filters.department,
    municipality: filters.municipality,
  };
  return <div className="registry-workspace">
    <RegistryHeader eyebrow="Consulta · CADE" title={title ?? "Consulta de registros"} description={description ?? "Busca registros autorizados y combina filtros por proyecto, fecha y ubicación."} area={user.area} />
    {error ? <Notice tone="error" title="No se pudo cargar la consulta" announce>{error}</Notice> : null}
    {initialActivityId ? <Notice tone="info" title="Asistencia de la actividad seleccionada">Se muestran las participaciones asociadas a la actividad solicitada. Puedes combinar esta referencia con los filtros disponibles.</Notice> : null}
    <section className="panel">
      <div className="field"><label className="field-label" htmlFor="consult-entity">Tipo de registro</label><select id="consult-entity" className="field-control" value={entity} onChange={(event) => { const next = event.target.value as ConsultationEntity; const supported = sortOptions[next].some((option) => option.value === sortBy); const nextSort = supported ? sortBy : sortOptions[next][0].value; setEntity(next); setSortBy(nextSort); setFilters((current) => ({ ...current, entity: next, sortBy: nextSort, page: "1" })); }}>{Object.entries(entityNames).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></div>
      <form className="registry-form mt-4" onSubmit={apply}>
        <div className="registry-form-grid">
          <FormField label="Buscar" name="consult-search" value={search} maxLength={120} onChange={(event) => setSearch(event.target.value)} />
          <div className="field"><label htmlFor="consult-project" className="field-label">Proyecto</label><select id="consult-project" className="field-control" value={projectId} onChange={(event) => setProjectId(event.target.value)}><option value="">Todos los proyectos</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></div>
          <FormField label="Desde" name="consult-start" type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
          <FormField label="Hasta" name="consult-end" type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} />
          <FormField label="Departamento" name="consult-department" value={department} maxLength={120} onChange={(event) => setDepartment(event.target.value)} />
          <FormField label="Municipio" name="consult-municipality" value={municipality} maxLength={120} onChange={(event) => setMunicipality(event.target.value)} />
          <div className="field"><label htmlFor="consult-status" className="field-label">Estado</label><select id="consult-status" className="field-control" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">Todos</option><option value="active">Activos</option><option value="inactive">Inactivos o anulados</option></select></div>
          <div className="field"><label htmlFor="consult-sort" className="field-label">Ordenar por</label><select id="consult-sort" className="field-control" value={sortBy} onChange={(event) => setSortBy(event.target.value)}>{sortOptions[entity].map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></div>
          <div className="field"><label htmlFor="consult-direction" className="field-label">Dirección</label><select id="consult-direction" className="field-control" value={sortDirection} onChange={(event) => setSortDirection(event.target.value)}><option value="desc">Más reciente / Z–A</option><option value="asc">Más antiguo / A–Z</option></select></div>
        </div>
        <div className="action-row"><Button type="submit" loading={loading}>Aplicar filtros</Button><Button type="button" variant="secondary" onClick={clear}>Limpiar</Button></div>
      </form>
      {activeFilters.length ? <div className="active-filter-list" aria-label="Filtros activos">{activeFilters.map(([key, value]) => <span className="status-pill" key={key}>{filterLabels[key] ?? key}: {filterValue(key, value)}</span>)}</div> : null}
    </section>
    <section className="panel">
      <div className="registry-list-heading"><div><h2 className="panel-heading">{entityNames[entity]}</h2><p className="panel-description" aria-live="polite">{result?.total ?? 0} resultados autorizados · Página {result?.page ?? 1}</p></div><div className="registry-row-actions">{entity === "participations" ? <ReportExportActions csvUrl={registryApi.reportCsvUrl(attendanceExportFilters)} fileBaseName="asistencia-cade" sheetName="Asistencia" /> : null}<Button variant="secondary" onClick={() => void load()} loading={loading}>Actualizar</Button></div></div>
      {result?.items.length ? <div className="table-scroll-region" tabIndex={0} aria-label={`Tabla desplazable de resultados: ${entityNames[entity]}`}><table className="data-table"><caption className="sr-only">Resultados de consulta de {entityNames[entity].toLowerCase()}</caption><thead><tr>{columns[entity].map((label) => <th key={label} scope="col">{label}</th>)}<th scope="col">Detalle</th></tr></thead><tbody>{result.items.map((row, index) => <tr key={String(row.id ?? index)}>{fieldKeys(entity).map((key) => <td key={key}>{cell(row, key)}</td>)}<td><Link className="button button-secondary" href={rowHref(entity, row)}>Abrir</Link></td></tr>)}</tbody></table></div> : <Notice tone="info" title={loading ? "Buscando registros" : "Sin resultados"}>{loading ? "Se están consultando únicamente registros autorizados." : "Cambia los filtros o limpia la búsqueda para ver más registros."}</Notice>}
      {result && result.total > result.pageSize ? <div className="registry-pagination"><Button variant="secondary" disabled={result.page <= 1 || loading} onClick={() => setFilters((current) => ({ ...current, page: String(result.page - 1) }))}>Anterior</Button><span>Página {result.page} de {Math.ceil(result.total / result.pageSize)}</span><Button variant="secondary" disabled={result.page * result.pageSize >= result.total || loading} onClick={() => setFilters((current) => ({ ...current, page: String(result.page + 1) }))}>Siguiente</Button></div> : null}
    </section>
  </div>;
}
