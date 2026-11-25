"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { RegistryAccessState, RegistryHeader, useRegistryAccess } from "@/components/registry/RegistryAccess";
import { Button } from "@/components/ui/Button";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { FormField } from "@/components/ui/FormField";
import { Notice } from "@/components/ui/Notice";
import { ReportExportActions } from "@/components/registry/ReportExportActions";
import { registryApi, type ObservationPage, type ObservationRow, type ActivityRow } from "@/lib/registry-api";

export function ObservationsContent({ detailId, initialFilters = {} }: { detailId?: string; initialFilters?: Record<string, string> } = {}) {
  const { status, user } = useRegistryAccess();
  const [activities, setActivities] = useState<Pick<ActivityRow, "id" | "activityCode" | "topic" | "thematicArea">[]>([]);
  const [technicians, setTechnicians] = useState<string[]>([]);
  const [result, setResult] = useState<ObservationPage | null>(null);
  const [activityId, setActivityId] = useState("");
  const [observationText, setObservationText] = useState("");
  const [registrationDate, setRegistrationDate] = useState("");
  const [technician, setTechnician] = useState("");
  const [filters, setFilters] = useState<Record<string, string | undefined>>({ ...initialFilters, activityId: detailId });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setLoading(true);
    try { setResult(await registryApi.observations(filters)); setError(null); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudieron cargar las observaciones."); }
    finally { setLoading(false); }
  }, [filters]);
  useEffect(() => {
    if (status !== "authenticated") return;
    void registryApi.observationActivities().then(setActivities).catch(() => setActivities([]));
    void registryApi.reportFilterOptions().then((options) => setTechnicians(options.technicians)).catch(() => setTechnicians([]));
  }, [status]);
  useEffect(() => { if (status === "authenticated") void load(); }, [load, status]);
  if (status !== "authenticated" || !user) return <RegistryAccessState status={status} />;
  function apply(event: FormEvent) { event.preventDefault(); setFilters({ activityId, observationText, registrationDate, technician, page: "1" }); }
  function clear() { setActivityId(""); setObservationText(""); setRegistrationDate(""); setTechnician(""); setFilters({ page: "1" }); }
  const observedActivities = [...new Map((result?.items ?? []).map(({ activity }) => [activity.id, activity])).values()];
  const columns: DataTableColumn<ObservationRow>[] = [
    { key: "activity", header: "Actividad", render: (row) => `${row.activity.activityCode} · ${row.activity.topic || row.activity.thematicArea || "Actividad"}` },
    { id: "date", key: "activity", header: "Fecha", render: (row) => new Date(row.activity.activityDate).toLocaleDateString("es-HN", { timeZone: "UTC" }) },
    { id: "project", key: "activity", header: "Proyecto", render: (row) => row.activity.project.name },
    { id: "person", key: "person", header: "Participante", render: (row) => `${row.person.firstNames} ${row.person.lastNames}` },
    { id: "national-id", key: "person", header: "DNI", render: (row) => row.person.nationalId || "—" },
    { key: "observations", header: "Observaciones", render: (row) => row.observations || "—" },
  ];
  return <div className="registry-workspace">
    <RegistryHeader eyebrow="Análisis · CADE" title="Observaciones de participantes" description="Consulta comentarios registrados en cada participación, con filtros por texto, actividad, fecha de registro y técnico." area={user.area} />
    {error ? <Notice tone="error" title="No se pudo completar la consulta" announce>{error}</Notice> : null}
    {detailId ? <Link className="button button-secondary no-print" href="/observaciones">Volver a observaciones</Link> : <section className="panel no-print"><h2 className="panel-heading">Filtros</h2><form className="registry-form" onSubmit={apply}><div className="registry-form-grid">
      <FormField label="Buscar observación" name="observation-text" type="search" maxLength={1000} value={observationText} onChange={(event) => setObservationText(event.target.value)} />
      <div className="field"><label className="field-label" htmlFor="observation-activity">Actividad</label><select id="observation-activity" className="field-control" value={activityId} onChange={(event) => setActivityId(event.target.value)}><option value="">Todas</option>{activities.map((activity) => <option key={activity.id} value={activity.id}>{activity.activityCode} · {activity.topic ?? activity.thematicArea ?? "Sin tema"}</option>)}</select></div>
      <FormField label="Fecha de registro" name="observation-date" type="date" value={registrationDate} onChange={(event) => setRegistrationDate(event.target.value)} />
      <div className="field"><label className="field-label" htmlFor="observation-technician">Técnico de campo</label><select id="observation-technician" className="field-control" value={technician} onChange={(event) => setTechnician(event.target.value)}><option value="">Todos</option>{technicians.map((name) => <option key={name}>{name}</option>)}</select></div>
    </div><div className="action-row"><Button type="submit" loading={loading}>Aplicar filtros</Button><Button type="button" variant="secondary" onClick={clear}>Limpiar</Button></div></form></section>}
    <section className="panel"><div className="registry-list-heading"><div><h2 className="panel-heading">Observaciones registradas</h2><p className="panel-description">{result?.total ?? 0} observaciones autorizadas</p></div><ReportExportActions printDataset csvUrl={registryApi.reportCsvUrl({ ...Object.fromEntries(Object.entries(filters).filter(([key]) => key !== "page")), entity: "observations" })} fileBaseName="observaciones-cade" sheetName="Observaciones" /></div>
      {!detailId ? <div className="architecture-grid no-print" aria-label="Actividades con observaciones">
        {!loading && observedActivities.length === 0 ? <p>No hay observaciones para estos filtros.</p> : null}
        {observedActivities.map((activity) => <article key={activity.id} className="architecture-card">
          <h3>{activity.activityCode} · {activity.topic || activity.thematicArea || "Actividad"}</h3>
          <p>{activity.project.name} · {activity.activityDate.slice(0, 10)}</p>
          <p>{activity.observations?.trim() || "No tiene observaciones generales"}</p>
          <Link className="button button-secondary" href={`/observaciones/${encodeURIComponent(activity.id)}?${new URLSearchParams(Object.entries(filters).flatMap(([key, value]) => value && key !== "page" && key !== "activityId" ? [[key, value]] : [])).toString()}`}>Ver observaciones de participantes</Link>
        </article>)}
      </div> : null}
      {detailId ? <DataTable caption="Personas con observaciones" columns={[
        { key: "person", header: "ID", render: (row) => row.person.personCode },
        ...columns.slice(3),
      ]} rows={result?.items ?? []} rowKey={(row) => row.id} emptyMessage="No hay personas con observaciones." /> : null}
      <div className={detailId ? "no-print" : "observation-print-table"}><DataTable caption="Observaciones de actividades" columns={columns} rows={result?.items ?? []} rowKey={(row) => row.id} emptyMessage={loading ? "Cargando observaciones…" : "No hay observaciones para estos filtros."} /></div>
      {result && result.total > result.pageSize ? <div className="registry-pagination"><Button variant="secondary" disabled={result.page <= 1 || loading} onClick={() => setFilters((value) => ({ ...value, page: String(result.page - 1) }))}>Anterior</Button><span>Página {result.page} de {Math.ceil(result.total / result.pageSize)}</span><Button variant="secondary" disabled={result.page * result.pageSize >= result.total || loading} onClick={() => setFilters((value) => ({ ...value, page: String(result.page + 1) }))}>Siguiente</Button></div> : null}
    </section>
  </div>;
}
