"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { Notice } from "@/components/ui/Notice";
import { RegistryAccessState, RegistryHeader, useRegistryAccess } from "@/components/registry/RegistryAccess";
import { ReportExportActions } from "@/components/registry/ReportExportActions";
import { registryApi, type ActivityRow, type Participation } from "@/lib/registry-api";

const dateLabel = (value: string) => new Date(`${value.slice(0, 10)}T00:00:00.000Z`).toLocaleDateString("es-HN");
const display = (value: string | null | undefined) => value?.trim() || "—";

export function ActivityReportContent({ activityId }: { activityId: string }) {
  const { status, user } = useRegistryAccess();
  const [activity, setActivity] = useState<ActivityRow | null>(null);
  const [participations, setParticipations] = useState<Participation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (status !== "authenticated") return;
    let cancelled = false;
    setLoading(true);
    void Promise.all([registryApi.activity(activityId), registryApi.participations(activityId)])
      .then(([activityResult, participationResult]) => {
        if (cancelled) return;
        setActivity(activityResult);
        setParticipations(participationResult.filter((item) => item.status === "active"));
        setError(null);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : "No se pudo abrir el reporte de actividad.");
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [activityId, status]);

  if (status !== "authenticated" || !user) return <RegistryAccessState status={status} />;

  const columns: DataTableColumn<Participation>[] = [
    { key: "participationCode", header: "Código" },
    { id: "name", key: "personId", header: "Participante", render: (item) => `${item.person.firstNames} ${item.person.lastNames}`.trim() },
    { key: "organization", header: "Organización" },
    { key: "jobRole", header: "Cargo" },
    { id: "attended", key: "attended", header: "Asistencia", render: (item) => item.attended ? "Asistió" : "No asistió" },
  ];

  return <div className="registry-workspace">
    <RegistryHeader eyebrow="Reportes · CADE" title="Reporte de actividad" description="Detalle autorizado de la actividad, su ubicación y las participaciones registradas." area={user.area} />
    {error ? <Notice tone="error" title="No se pudo abrir el reporte" announce>{error}</Notice> : null}
    {loading ? <Notice title="Cargando reporte" announce>Consultando la actividad y sus participaciones autorizadas.</Notice> : null}
    {activity ? <>
      <section className="panel">
        <div className="registry-list-heading"><div><h2 className="panel-heading">{activity.activityCode} · {display(activity.topic)}</h2><p className="panel-description">{activity.project.name} · {dateLabel(activity.activityDate)} · {activity.status === "active" ? "Publicada" : activity.status === "draft" ? "Borrador" : "Anulada"}</p></div><div className="registry-row-actions"><Link className="button button-secondary" href="/analisis/reportes">Volver a reportes</Link><Link className="button button-secondary" href={`/actividades/${encodeURIComponent(activity.id)}`}>Abrir actividad</Link><ReportExportActions csvUrl={registryApi.reportCsvUrl({ entity: "attendance", activityId: activity.id })} fileBaseName={`lista-asistencia-${activity.activityCode}`} sheetName="Lista de asistencia" /></div></div>
        <div className="architecture-grid">
          <article className="architecture-card"><h3>Clasificación</h3><dl><dt>Tipo</dt><dd>{display(activity.type?.name)}</dd><dt>Modalidad</dt><dd>{display(activity.modality?.name)}</dd><dt>Componente</dt><dd>{display(activity.component)}</dd><dt>Resultado</dt><dd>{display(activity.result)}</dd><dt>Indicadores asociados</dt><dd>{activity.activityIndicators.length.toLocaleString("es-HN")}</dd></dl></article>
          <article className="architecture-card"><h3>Equipo y horario</h3><dl><dt>Técnico responsable</dt><dd>{activity.leadTechnician}</dd><dt>Técnicos de campo</dt><dd>{activity.fieldTechnicians.join(", ") || "—"}</dd><dt>Inicio</dt><dd>{display(activity.startTime)}</dd><dt>Finalización</dt><dd>{display(activity.endTime)}</dd></dl></article>
          <article className="architecture-card"><h3>Ubicación</h3><dl><dt>Departamento</dt><dd>{display(activity.department)}</dd><dt>Municipio</dt><dd>{display(activity.municipality)}</dd><dt>Comunidad</dt><dd>{display(activity.community)}</dd><dt>Aldea / caserío</dt><dd>{[activity.village, activity.hamlet].filter(Boolean).join(" · ") || "—"}</dd></dl></article>
        </div>
      </section>
      <section className="panel"><h2 className="panel-heading">Objetivo y desarrollo</h2><dl className="report-detail-list"><dt>Objetivo</dt><dd>{display(activity.objective)}</dd><dt>Descripción</dt><dd>{display(activity.description)}</dd><dt>Tema</dt><dd>{display(activity.topic)}{activity.subtopic ? ` · ${activity.subtopic}` : ""}</dd><dt>Metodología</dt><dd>{display(activity.methodology)}</dd><dt>Observaciones</dt><dd>{display(activity.observations)}</dd></dl></section>
      <section className="panel"><div className="registry-list-heading"><div><h2 className="panel-heading">Participaciones</h2><p className="panel-description">{participations.length.toLocaleString("es-HN")} registros activos · {participations.filter((item) => item.attended).length.toLocaleString("es-HN")} asistencias confirmadas</p></div><Link className="button button-secondary" href={`/analisis/asistencia?activityId=${encodeURIComponent(activity.id)}`}>Abrir reporte de asistencia</Link></div>
        <DataTable caption={`Participaciones de ${activity.activityCode}`} columns={columns} rows={participations} rowKey={(item) => item.id} emptyMessage="La actividad todavía no tiene participaciones activas." />
      </section>
    </> : null}
  </div>;
}
