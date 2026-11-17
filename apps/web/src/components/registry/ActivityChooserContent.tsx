"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { FormField } from "@/components/ui/FormField";
import { Notice } from "@/components/ui/Notice";
import { RegistryAccessState, RegistryHeader, useRegistryAccess } from "@/components/registry/RegistryAccess";
import { registryApi, type ActivityRow } from "@/lib/registry-api";

type ActivityChooserContentProps = {
  flow: "participations" | "attendance";
  initialActivityId?: string;
};

export function ActivityChooserContent({ flow, initialActivityId }: ActivityChooserContentProps) {
  const { status, user } = useRegistryAccess();
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [items, setItems] = useState<ActivityRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (status !== "authenticated") return;
    let cancelled = false;
    setLoading(true);
    const request = initialActivityId
      ? registryApi.activity(initialActivityId).then((activity) => ({ items: [activity], total: 1 }))
      : registryApi.activities(search, "active", page);
    void request
      .then((result) => {
        if (!cancelled) {
          setItems(result.items);
          setTotal(result.total);
          setError(null);
        }
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : "No se pudieron cargar las actividades.");
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [initialActivityId, page, reloadKey, search, status]);

  if (status !== "authenticated" || !user) return <RegistryAccessState status={status} />;

  const attendanceFlow = flow === "attendance";
  const columns: DataTableColumn<ActivityRow>[] = [
    { id: "code", key: "activityCode", header: "Código" },
    { id: "date", key: "activityDate", header: "Fecha", render: (row) => new Date(`${row.activityDate.slice(0, 10)}T00:00:00`).toLocaleDateString("es-HN") },
    { id: "project", key: "projectId", header: "Proyecto", render: (row) => row.project.name },
    { id: "topic", key: "topic", header: "Tema", render: (row) => row.topic || "—" },
    { id: "technician", key: "leadTechnician", header: "Técnico responsable" },
    { id: "actions", key: "id", header: "Acción", render: (row) => <Link className="button button-secondary" href={attendanceFlow ? `/analisis/reportes/${encodeURIComponent(row.id)}` : `/actividades/${encodeURIComponent(row.id)}`}>{attendanceFlow ? "Ver y exportar asistencia" : "Agregar participantes"}</Link> },
  ];

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setSearch(query.trim());
  }

  return <div className="registry-workspace">
    <RegistryHeader
      eyebrow={attendanceFlow ? "Análisis · asistencia" : "Registro · participaciones"}
      title={attendanceFlow ? "Asistencia por actividad" : "Agregar participantes"}
      description={attendanceFlow
        ? "Elige una actividad publicada para consultar y actualizar la lista de asistencia autorizada."
        : "Elige una actividad publicada para agregar personas a su lista de participación."}
      area={user.area}
    />
    {initialActivityId ? <Notice tone="info" title="Actividad seleccionada">Se muestra la actividad solicitada para continuar con este flujo.</Notice> : null}
    {error ? <Notice tone="error" title="No se pudieron cargar las actividades" announce>{error}</Notice> : null}
    <section className="panel">
      <form className="registry-form" onSubmit={apply}>
        <div className="registry-form-grid">
          <FormField label="Buscar actividad" name="activity-search" value={query} maxLength={120} onChange={(event) => setQuery(event.target.value)} />
        </div>
        <div className="action-row"><Button type="submit" loading={loading}>Buscar</Button><Button type="button" variant="secondary" onClick={() => { setQuery(""); setSearch(""); setPage(1); }} disabled={loading}>Limpiar</Button></div>
      </form>
    </section>
    <section className="panel" aria-labelledby="activity-chooser-title">
      <div className="registry-list-heading"><div><h2 id="activity-chooser-title" className="panel-heading">Actividades publicadas</h2><p className="panel-description" aria-live="polite">{total} resultado{total === 1 ? "" : "s"} autorizados</p></div><Button variant="secondary" onClick={() => setReloadKey((current) => current + 1)} loading={loading}>Actualizar</Button></div>
      {items.length ? <DataTable caption="Actividades publicadas disponibles" columns={columns} rows={items} rowKey={(row) => row.id} emptyMessage="No hay actividades disponibles." /> : <Notice tone="info" title={loading ? "Buscando actividades" : "Sin actividades"}>{loading ? "Se están cargando las actividades de tu ámbito." : "No hay actividades publicadas que coincidan con la búsqueda."}</Notice>}
      {total > 20 ? <div className="registry-pagination"><Button variant="secondary" disabled={page <= 1 || loading} onClick={() => setPage((current) => current - 1)}>Anterior</Button><span>Página {page} de {Math.ceil(total / 20)}</span><Button variant="secondary" disabled={page * 20 >= total || loading} onClick={() => setPage((current) => current + 1)}>Siguiente</Button></div> : null}
    </section>
  </div>;
}
