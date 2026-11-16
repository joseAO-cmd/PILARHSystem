"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { RegistryAccessState, RegistryHeader, useRegistryAccess } from "@/components/registry/RegistryAccess";
import { Button } from "@/components/ui/Button";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { FormField } from "@/components/ui/FormField";
import { Notice } from "@/components/ui/Notice";
import { ReportExportActions } from "@/components/registry/ReportExportActions";
import { registryApi, type GroupParticipationPage, type GroupParticipationRow, type Project } from "@/lib/registry-api";

export function GroupParticipationsContent() {
  const { status, user } = useRegistryAccess();
  const [projects, setProjects] = useState<Project[]>([]);
  const [result, setResult] = useState<GroupParticipationPage | null>(null);
  const [projectId, setProjectId] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [technician, setTechnician] = useState("");
  const [groupDepartment, setGroupDepartment] = useState("");
  const [opinion, setOpinion] = useState("");
  const [filters, setFilters] = useState<Record<string, string | undefined>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setLoading(true);
    try { setResult(await registryApi.groupParticipations(filters)); setError(null); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudieron cargar las participaciones de grupos."); }
    finally { setLoading(false); }
  }, [filters]);
  useEffect(() => { if (status === "authenticated") { void load(); void registryApi.projects("", "all", 1).then((page) => setProjects(page.items)).catch(() => setProjects([])); } }, [load, status]);
  if (status !== "authenticated" || !user) return <RegistryAccessState status={status} />;
  function apply(event: FormEvent) { event.preventDefault(); setFilters({ projectId, startDate, endDate, technician, groupDepartment, opinion, page: "1" }); }
  function clear() { setProjectId(""); setStartDate(""); setEndDate(""); setTechnician(""); setGroupDepartment(""); setOpinion(""); setFilters({ page: "1" }); }
  const columns: DataTableColumn<GroupParticipationRow>[] = [
    { key: "activity", header: "Grupo", render: (row) => row.activity.rosterGroup?.recordId ?? "—" },
    { key: "activity", header: "Dictamen", render: (row) => row.activity.rosterGroup?.opinionName ?? "—" },
    { key: "activity", header: "Ubicación del grupo", render: (row) => [row.activity.rosterGroup?.department, row.activity.rosterGroup?.municipality].filter(Boolean).join(" · ") || "—" },
    { key: "activity", header: "Actividad", render: (row) => `${row.activity.activityCode} · ${row.activity.project.name}` },
    { key: "participationDate", header: "Fecha", render: (row) => new Date(row.activity.activityDate).toLocaleDateString("es-HN") },
    { key: "activity", header: "Técnico", render: (row) => [row.activity.leadTechnician, ...row.activity.fieldTechnicians].filter(Boolean).join(", ") },
    { key: "person", header: "Persona", render: (row) => `${row.person.firstNames} ${row.person.lastNames}` },
    { key: "attended", header: "Asistencia", render: (row) => row.attended ? "Sí" : "No" },
  ];
  return <div className="registry-workspace">
    <RegistryHeader eyebrow="Análisis · CADE" title="Participaciones de grupos" description="Consulta la asistencia de participantes vinculados a grupos del padrón por proyecto, período, técnico y dictamen." area={user.area} />
    {error ? <Notice tone="error" title="No se pudo completar la consulta" announce>{error}</Notice> : null}
    <section className="panel"><h2 className="panel-heading">Filtros</h2><form className="registry-form" onSubmit={apply}><div className="registry-form-grid">
      <div className="field"><label className="field-label" htmlFor="group-participation-project">Proyecto</label><select id="group-participation-project" className="field-control" value={projectId} onChange={(event) => setProjectId(event.target.value)}><option value="">Todos</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></div>
      <FormField label="Desde" name="group-participation-start" type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
      <FormField label="Hasta" name="group-participation-end" type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} />
      <FormField label="Técnico" name="group-participation-technician" maxLength={120} value={technician} onChange={(event) => setTechnician(event.target.value)} />
      <FormField label="Departamento del grupo" name="group-participation-department" maxLength={255} value={groupDepartment} onChange={(event) => setGroupDepartment(event.target.value)} />
      <FormField label="Dictamen del grupo" name="group-participation-opinion" maxLength={255} value={opinion} onChange={(event) => setOpinion(event.target.value)} />
    </div><div className="action-row"><Button type="submit" loading={loading}>Aplicar filtros</Button><Button type="button" variant="secondary" onClick={clear}>Limpiar</Button></div></form></section>
    <section className="panel"><div className="registry-list-heading"><div><h2 className="panel-heading">Participaciones</h2><p className="panel-description">{result?.total ?? 0} registros autorizados</p></div><ReportExportActions csvUrl={registryApi.reportCsvUrl({ ...filters, entity: "group_participations" })} fileBaseName="participaciones-grupos-cade" sheetName="Participaciones" /></div>
      <DataTable caption="Participaciones de grupos" columns={columns} rows={result?.items ?? []} rowKey={(row) => row.id} emptyMessage={loading ? "Cargando participaciones…" : "No hay participaciones para estos filtros."} />
      {result && result.total > result.pageSize ? <div className="registry-pagination"><Button variant="secondary" disabled={result.page <= 1 || loading} onClick={() => setFilters((value) => ({ ...value, page: String(result.page - 1) }))}>Anterior</Button><span>Página {result.page} de {Math.ceil(result.total / result.pageSize)}</span><Button variant="secondary" disabled={result.page * result.pageSize >= result.total || loading} onClick={() => setFilters((value) => ({ ...value, page: String(result.page + 1) }))}>Siguiente</Button></div> : null}
    </section>
  </div>;
}
