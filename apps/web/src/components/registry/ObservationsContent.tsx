"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { RegistryAccessState, RegistryHeader, useRegistryAccess } from "@/components/registry/RegistryAccess";
import { Button } from "@/components/ui/Button";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { FormField } from "@/components/ui/FormField";
import { Notice } from "@/components/ui/Notice";
import { ReportExportActions } from "@/components/registry/ReportExportActions";
import { registryApi, type ObservationPage, type ObservationRow, type Project } from "@/lib/registry-api";

export function ObservationsContent() {
  const { status, user } = useRegistryAccess();
  const [projects, setProjects] = useState<Project[]>([]);
  const [result, setResult] = useState<ObservationPage | null>(null);
  const [projectId, setProjectId] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [technician, setTechnician] = useState("");
  const [department, setDepartment] = useState("");
  const [municipality, setMunicipality] = useState("");
  const [filters, setFilters] = useState<Record<string, string | undefined>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setLoading(true);
    try { setResult(await registryApi.observations(filters)); setError(null); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudieron cargar las observaciones."); }
    finally { setLoading(false); }
  }, [filters]);
  useEffect(() => { if (status === "authenticated") { void load(); void registryApi.projects("", "all", 1).then((page) => setProjects(page.items)).catch(() => setProjects([])); } }, [load, status]);
  if (status !== "authenticated" || !user) return <RegistryAccessState status={status} />;
  function apply(event: FormEvent) { event.preventDefault(); setFilters({ projectId, startDate, endDate, technician, department, municipality, page: "1" }); }
  function clear() { setProjectId(""); setStartDate(""); setEndDate(""); setTechnician(""); setDepartment(""); setMunicipality(""); setFilters({ page: "1" }); }
  const columns: DataTableColumn<ObservationRow>[] = [
    { key: "activity", header: "Actividad", render: (row) => row.activity.activityCode },
    { id: "date", key: "activity", header: "Fecha", render: (row) => new Date(row.activity.activityDate).toLocaleDateString("es-HN") },
    { id: "project", key: "activity", header: "Proyecto", render: (row) => row.activity.project.name },
    { id: "person", key: "person", header: "Participante", render: (row) => `${row.person.firstNames} ${row.person.lastNames}` },
    { id: "national-id", key: "person", header: "DNI", render: (row) => row.person.nationalId || "—" },
    { key: "observations", header: "Observaciones", render: (row) => row.observations || "—" },
  ];
  return <div className="registry-workspace">
    <RegistryHeader eyebrow="Análisis · CADE" title="Observaciones" description="Consulta comentarios registrados en cada participación, con filtros por período, proyecto, técnico y ubicación." area={user.area} />
    {error ? <Notice tone="error" title="No se pudo completar la consulta" announce>{error}</Notice> : null}
    <section className="panel"><h2 className="panel-heading">Filtros</h2><form className="registry-form" onSubmit={apply}><div className="registry-form-grid">
      <div className="field"><label className="field-label" htmlFor="observation-project">Proyecto</label><select id="observation-project" className="field-control" value={projectId} onChange={(event) => setProjectId(event.target.value)}><option value="">Todos</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></div>
      <FormField label="Desde" name="observation-start" type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
      <FormField label="Hasta" name="observation-end" type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} />
      <FormField label="Técnico" name="observation-technician" maxLength={120} value={technician} onChange={(event) => setTechnician(event.target.value)} />
      <FormField label="Departamento" name="observation-department" maxLength={120} value={department} onChange={(event) => setDepartment(event.target.value)} />
      <FormField label="Municipio" name="observation-municipality" maxLength={120} value={municipality} onChange={(event) => setMunicipality(event.target.value)} />
    </div><div className="action-row"><Button type="submit" loading={loading}>Aplicar filtros</Button><Button type="button" variant="secondary" onClick={clear}>Limpiar</Button></div></form></section>
    <section className="panel"><div className="registry-list-heading"><div><h2 className="panel-heading">Observaciones registradas</h2><p className="panel-description">{result?.total ?? 0} observaciones autorizadas</p></div><ReportExportActions csvUrl={registryApi.reportCsvUrl({ ...filters, entity: "observations" })} fileBaseName="observaciones-cade" sheetName="Observaciones" /></div>
      <DataTable caption="Observaciones de actividades" columns={columns} rows={result?.items ?? []} rowKey={(row) => row.id} emptyMessage={loading ? "Cargando observaciones…" : "No hay observaciones para estos filtros."} />
      {result && result.total > result.pageSize ? <div className="registry-pagination"><Button variant="secondary" disabled={result.page <= 1 || loading} onClick={() => setFilters((value) => ({ ...value, page: String(result.page - 1) }))}>Anterior</Button><span>Página {result.page} de {Math.ceil(result.total / result.pageSize)}</span><Button variant="secondary" disabled={result.page * result.pageSize >= result.total || loading} onClick={() => setFilters((value) => ({ ...value, page: String(result.page + 1) }))}>Siguiente</Button></div> : null}
    </section>
  </div>;
}
