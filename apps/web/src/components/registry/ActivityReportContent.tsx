"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { Notice } from "@/components/ui/Notice";
import { RegistryAccessState, RegistryHeader, useRegistryAccess } from "@/components/registry/RegistryAccess";
import { ReportExportActions } from "@/components/registry/ReportExportActions";
import { registryApi, type ActivityRow, type Evidence, type Participation } from "@/lib/registry-api";

const dateLabel = (value: string) => new Date(`${value.slice(0, 10)}T00:00:00.000Z`).toLocaleDateString("es-HN", { timeZone: "UTC" });
const display = (value: string | null | undefined) => value?.trim() || "—";

export function ActivityReportContent({ activityId, attendance = false, filters = {} }: { activityId: string; attendance?: boolean; filters?: Record<string, string> }) {
  const { status, user } = useRegistryAccess();
  const [evidences, setEvidences] = useState<Evidence[]>([]);
  const [activity, setActivity] = useState<ActivityRow | null>(null);
  const [participations, setParticipations] = useState<Participation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (status !== "authenticated") return;
    let cancelled = false;
    setLoading(true);
    void Promise.all([registryApi.activity(activityId), registryApi.participations(activityId), attendance ? Promise.resolve([]) : registryApi.evidences(activityId)])
      .then(([activityResult, participationResult, evidenceResult]) => {
        if (cancelled) return;
        setActivity(activityResult);
        setEvidences(evidenceResult);
        setParticipations(participationResult.filter((item) => item.status === "active"));
        setError(null);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : "No se pudo abrir el reporte de actividad.");
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [activityId, attendance, status]);

  if (status !== "authenticated" || !user) return <RegistryAccessState status={status} />;

  const reportParams = new URLSearchParams(filters);
  const reportQuery = reportParams.size ? `?${reportParams}` : "";

  function participantAge(item: Participation) {
    if (!item.person.birthDate || !activity) return "-";
    const date = activity.activityDate.slice(0, 10);
    const birth = item.person.birthDate.slice(0, 10);
    return Math.max(0, Number(date.slice(0, 4)) - Number(birth.slice(0, 4)) - Number(date.slice(5) < birth.slice(5)));
  }

  const columns: DataTableColumn<Participation>[] = [
    { id: "name", key: "personId", header: "Nombre", render: (item) => `${item.person.firstNames} ${item.person.lastNames}`.trim() },
    { key: "person", header: "Identidad", render: (item) => item.person.nationalId ?? "-" },
    { key: "person", header: "Sexo", render: (item) => item.person.sex?.name ?? "-" },
    { key: "person", header: "Edad", render: participantAge },
    { key: "organization", header: "Organización", render: (item) => item.organization ?? item.person.organization ?? "-" },
    { id: "attended", key: "attended", header: "Asistencia", render: (item) => item.attended ? "Asistió" : "No asistió" },
    { key: "observations", header: "Observaciones" },
  ];

  if (attendance) {
    const attendanceColumns: DataTableColumn<Participation>[] = [
      { key: "id", header: "N.º", render: (item) => participations.indexOf(item) + 1 },
      ...columns.slice(0, 5),
      { key: "signatureRecorded", header: "Firma", render: (item) => item.signatureRecorded ? "Registrada" : "________________" },
    ];
    return <div className="registry-workspace">
      <div className="no-print"><RegistryHeader eyebrow="Reportes · CADE" title="Lista de asistencia" description={activity?.project.name ?? ""} area={user.area} /></div>
      <div className="attendance-print-brand"><img src="/LogoPILARHplano.png" width={90} height={40} alt="PILARH" /><span>Sistema de Registro · Lista de asistencia</span></div>
      <div className="action-row no-print">
        <Link className="button button-secondary" href={`/analisis/reportes/${encodeURIComponent(activityId)}${reportQuery}`}>Volver al reporte</Link>
        {activity ? <ReportExportActions csvUrl={registryApi.reportCsvUrl({ ...filters, entity: "attendance", activityId })} fileBaseName={`lista-asistencia-${activity.activityCode}`} sheetName="Lista de asistencia" /> : null}
      </div>
      {error ? <Notice tone="error" title="No se pudo abrir la lista" announce>{error}</Notice> : null}
      {loading ? <p role="status">Cargando lista de asistencia.</p> : null}
      {activity ? <section className="panel attendance-report"><header><h2>Lista de asistencia</h2><p>{activity.project.name}</p><p>{activity.activityCode} · {display(activity.topic)}</p>
        <p>{dateLabel(activity.activityDate)} · {[activity.department, activity.municipality, activity.community].filter(Boolean).join(", ")}</p>
        <p>Técnico principal: {activity.leadTechnician} · Técnicos de campo: {activity.fieldTechnicians.join(", ") || "-"}</p></header>
        <DataTable caption="Lista de asistencia" columns={attendanceColumns} rows={participations} rowKey={(item) => item.id} emptyMessage="No hay participantes registrados." />
      </section> : null}
    </div>;
  }

  return <div className="registry-workspace">
    <RegistryHeader eyebrow="Reportes · CADE" title="Reporte de actividad" description="Detalle autorizado de la actividad, su ubicación y las participaciones registradas." area={user.area} />
    {error ? <Notice tone="error" title="No se pudo abrir el reporte" announce>{error}</Notice> : null}
    {loading ? <Notice title="Cargando reporte" announce>Consultando la actividad y sus participaciones autorizadas.</Notice> : null}
    {activity ? <>
      <section className="panel">
        <div className="registry-list-heading"><div><h2 className="panel-heading">{activity.activityCode} · {display(activity.topic)}</h2><p className="panel-description">{activity.project.name} · {dateLabel(activity.activityDate)} · {activity.status === "active" ? "Publicada" : activity.status === "draft" ? "Borrador" : "Anulada"}</p></div><div className="registry-row-actions"><Link className="button button-secondary" href={`/analisis/reportes${reportQuery}`}>Volver a reportes</Link>{user.role !== "administrador_general" ? <Link className="button button-secondary" href={`/actividades/${encodeURIComponent(activity.id)}`}>Abrir actividad</Link> : null}<ReportExportActions csvUrl={registryApi.reportCsvUrl({ ...filters, entity: "activity_detail", activityId: activity.id })} fileBaseName={`reporte-${activity.activityCode}`} sheetName="Reporte de actividad" /></div></div>
        <div className="architecture-grid">
          <article className="architecture-card"><h3>Clasificación</h3><dl><dt>Tipo</dt><dd>{display(activity.type?.name)}</dd><dt>Modalidad</dt><dd>{display(activity.modality?.name)}</dd><dt>Componente</dt><dd>{display(activity.component)}</dd><dt>Resultado</dt><dd>{display(activity.result)}</dd><dt>Indicadores asociados</dt><dd>{activity.activityIndicators.length.toLocaleString("es-HN")}</dd></dl></article>
          <article className="architecture-card"><h3>Equipo y horario</h3><dl><dt>Técnico principal</dt><dd>{activity.leadTechnician}</dd><dt>Técnicos de campo</dt><dd>{activity.fieldTechnicians.join(", ") || "—"}</dd><dt>Inicio</dt><dd>{display(activity.startTime)}</dd><dt>Finalización</dt><dd>{display(activity.endTime)}</dd></dl></article>
          <article className="architecture-card"><h3>Ubicación</h3><dl><dt>Departamento</dt><dd>{display(activity.department)}</dd><dt>Municipio</dt><dd>{display(activity.municipality)}</dd><dt>Comunidad</dt><dd>{display(activity.community)}</dd><dt>Aldea / caserío</dt><dd>{[activity.village, activity.hamlet].filter(Boolean).join(" · ") || "—"}</dd></dl></article>
        </div>
      </section>
      <section className="panel"><h2 className="panel-heading">Objetivo y desarrollo</h2><dl className="report-detail-list"><dt>Objetivo</dt><dd>{display(activity.objective)}</dd><dt>Descripción</dt><dd>{display(activity.description)}</dd><dt>Tema</dt><dd>{display(activity.topic)}{activity.subtopic ? ` · ${activity.subtopic}` : ""}</dd><dt>Metodología</dt><dd>{display(activity.methodology)}</dd><dt>Observaciones</dt><dd>{display(activity.observations)}</dd></dl></section>
      <section className="panel"><div className="registry-list-heading"><div><h2 className="panel-heading">Participaciones</h2><p className="panel-description">{participations.length.toLocaleString("es-HN")} registros activos · {participations.filter((item) => item.attended).length.toLocaleString("es-HN")} asistencias confirmadas</p></div><Link className="button button-secondary" href={`/analisis/reportes/${encodeURIComponent(activity.id)}/asistencia${reportQuery}`}>Abrir reporte de asistencia</Link></div>
        <DataTable caption={`Participaciones de ${activity.activityCode}`} columns={columns} rows={participations} rowKey={(item) => item.id} emptyMessage="La actividad todavía no tiene participaciones activas." />
      </section>
      <section className="panel"><h2 className="panel-heading">Evidencias</h2>
        {evidences.length ? <ul className="quality-issue-list">{evidences.map((item) => <li key={item.id}>
          <div><strong>{item.type} · {item.name}</strong><p>{item.reviewStatus === "complete" ? "Revisión completa" : "Revisión pendiente"}</p>
            {item.hasFile ? <a href={registryApi.evidenceDownloadUrl(item.id)}>Descargar archivo</a> : item.externalUrl ? <a href={item.externalUrl} target="_blank" rel="noreferrer">Abrir enlace</a> : null}
          </div>
        </li>)}</ul> : <p>No hay evidencias vigentes para esta actividad.</p>}
      </section>
    </> : null}
  </div>;
}
