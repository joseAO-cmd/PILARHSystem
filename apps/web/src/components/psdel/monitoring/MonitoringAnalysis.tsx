"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { DataTable } from "@/components/ui/DataTable";
import { BarChart, HondurasDepartmentMap } from "@/components/registry/DashboardVisuals";
import { ReportExportActions } from "@/components/registry/ReportExportActions";
import type { SignedInUser } from "@/lib/auth-api";
import { monitoring, type Analysis, type Row, type Finance, type FinanceProject, type Indicator, type ReportRow } from "@/lib/psdel-monitoring-api";
import { Choice, FilterField } from "./MonitoringFields";
import { Details, RecordButtons, useRemoval } from "./MonitoringConsultation";
import { csvFrom, executedMoney, financePath, formatMoney, formUrl } from "./monitoring-view";

const pointValues = (points: { label: string; total: number }[]) => points.map(({ label, total }) => ({ label, value: total }));
const columns = [
  { key: "type", header: "Tipo" }, { key: "name", header: "Nombre" }, { key: "project", header: "Proyecto" },
  { key: "date", header: "Fecha / año" }, { key: "department", header: "Departamento" }, { key: "total", header: "Total" },
] as const;
const progress = (value: number) => new Intl.NumberFormat("es-HN", { maximumFractionDigits: 1 }).format(value);

function ProgressBar({ label, value }: { label: string; value: number }) {
  const tone = value < 50 ? "danger" : value < 75 ? "warning" : "success";
  return <progress className={`monitoring-finance-${tone}`} value={Math.max(0, Math.min(value, 100))} max={100}
    aria-label={`${label}: ${progress(value)} por ciento`} />;
}

function Indicators({ items, dashboard = false, manage, selected = false }: {
  items: Indicator[]; dashboard?: boolean; manage?: (item: Indicator) => ReactNode; selected?: boolean;
}) {
  return <section className="panel monitoring-stack">
    {dashboard ? <h3 className="panel-heading">Indicadores y metas</h3> : null}
    {items.length ? <div className="monitoring-card-grid">
      {items.map((item) => {
        const percent = 100 * item.current / item.goal;
        return <article className="panel indicator-card monitoring-stack" key={item.id}>
          <div className="registry-list-heading">
            {selected ? null : <h3 className="panel-heading">{item.name}</h3>}
            <span className="status-pill">{item.measurement}</span>
          </div>
          {item.date ? <p className="panel-description"><time dateTime={item.date}>{item.date}</time></p> : null}
          {item.description ? <p className="panel-description">{item.description}</p> : null}
          <p><strong>{item.current.toLocaleString("es-HN")} / {item.goal.toLocaleString("es-HN")}</strong> · {progress(percent)}%</p>
          <ProgressBar label={`Avance de ${item.name}`} value={percent} />
          {manage?.(item)}
        </article>;
      })}
    </div> : <p className="panel-description">Esta sección está vacía.</p>}
  </section>;
}

function FinanceSummary({ item }: { item: Finance }) {
  return <>
    {item.remaining < 10 ? <Notice title="Los fondos están en niveles críticos" tone="warning">Queda menos del 10% de la inversión.</Notice> : null}
    <Details className="monitoring-finance-details" items={[
      ["Inversión monetaria", formatMoney(item.total)], ["Monto total asignado", formatMoney(item.spent)],
      ["Monto total ejecutado", <strong className="monitoring-executed">{executedMoney(item.executed)}</strong>],
      ["Fondos disponibles", formatMoney(item.balance)], ["Finalidad", item.purpose, "wide"],
      ...(item.notes ? [["Observaciones", item.notes] as [string, string]] : []),
    ]} />
    <div>
      <p><strong>{progress(item.remaining)}%</strong> disponible para asignar</p>
      <ProgressBar label="Fondos disponibles para asignar" value={item.remaining} />
    </div>
  </>;
}

function FinanceCard({ item, editable }: { item: Finance; editable: boolean }) {
  return <article className="panel indicator-card monitoring-stack">
    <header>
      <h3 className="panel-heading">{item.name}</h3>
      <p className="panel-description">{[item.provider, item.date].filter(Boolean).join(" · ")}</p>
    </header>
    <FinanceSummary item={item} />
    <div className="action-row monitoring-card-actions">
      {editable ? <Link href={formUrl("rse-investment", { edit: item.id, returnTo: financePath })}
        className="button button-secondary" aria-label={`Editar ${item.name}`}>Editar</Link> : null}
      <Link className="button button-secondary" href={`${financePath}/${item.id}`} aria-label={`Detalles de ${item.name}`}>Detalles</Link>
    </div>
  </article>;
}

function FinanceProjectCard({ project, path, editable, selected = false }: {
  project: FinanceProject; path: string; editable: boolean; selected?: boolean;
}) {
  const Heading = selected ? "h2" : "h3";
  return <article className="panel indicator-card monitoring-stack">
    <Heading className="panel-heading">{project.name}</Heading>
    <Details items={[["Monto asignado", formatMoney(project.assigned)], ["Monto ejecutado", formatMoney(project.executed)]]} />
    <div>
      <p><strong>{progress(project.remaining)}%</strong> disponible para ejecutar</p>
      <ProgressBar label={`Fondos disponibles de ${project.name}`} value={project.remaining} />
    </div>
    {selected ? <section className="monitoring-stack">
      <h3 className="panel-heading">Actividades</h3>
      <DataTable caption={`Actividades de ${project.name}`} columns={[
        { key: "name", header: "Actividad" }, { key: "date", header: "Fecha" },
        { key: "amount", header: "Monto ejecutado", render: (activity) => formatMoney(activity.amount) },
      ]} rows={project.activities} rowKey={(activity) => activity.id} emptyMessage="No hay actividades registradas." />
    </section> : null}
    {editable || !selected ? <div className="action-row monitoring-card-actions">
      {!selected ? <Link className="button button-secondary" href={path} aria-label={`Detalles de ${project.name}`}>Detalles</Link> : null}
      {editable ? <Link className="button button-secondary" href={formUrl("rse-project", { edit: project.id, returnTo: path })}
        aria-label={`Editar ${project.name}`}>Editar</Link> : null}
    </div> : null}
  </article>;
}

function FinanceDetail({ item, project, editable }: { item: Finance; project?: FinanceProject; editable: boolean }) {
  const path = `${financePath}/${item.id}`;
  return <>
    <header className="panel indicator-card monitoring-stack">
      <div className="monitoring-heading">
        <Link href={project ? path : financePath}>{project ? "Volver a proyectos" : "Volver a control monetario"}</Link>
        <h1 className="page-title">{item.name}</h1>
      </div>
      <p className="panel-description">{[item.provider, item.date].filter(Boolean).join(" · ")}</p>
      <FinanceSummary item={item} />
    </header>
    {project ? <FinanceProjectCard project={project} path={`${path}/${project.id}`} editable={editable} selected />
      : <section className="monitoring-stack">
        <h2 className="panel-heading">Proyectos</h2>
        {item.projects.length ? <div className="monitoring-card-grid monitoring-finance-grid">
          {item.projects.map((entry) => <FinanceProjectCard key={entry.id} project={entry} path={`${path}/${entry.id}`} editable={editable} />)}
        </div> : <p className="panel-description">No hay proyectos asociados.</p>}
      </section>}
  </>;
}

function FinanceCards({ items, compact = false, editable = false }: { items: Finance[]; compact?: boolean; editable?: boolean }) {
  return <section className="panel monitoring-stack">
    {compact ? <h3 className="panel-heading">Control monetario</h3> : null}
    {items.length ? <div className="monitoring-card-grid monitoring-finance-grid">{items.map((item) => <FinanceCard key={item.id} item={item} editable={editable} />)}</div>
      : <p className="panel-description">No hay controles monetarios registrados.</p>}
  </section>;
}

type Mode = "analisis" | "reportes" | "indicadores" | "control-monetario";
const titles: Record<Mode, string> = { analisis: "Dashboard", reportes: "Reportes", indicadores: "Indicadores", "control-monetario": "Control monetario" };

export function MonitoringAnalysis({ mode, user, initialArea, indicatorId, financeId, financeProjectId }: {
  mode: Mode; user: SignedInUser; initialArea?: string; indicatorId?: string; financeId?: string; financeProjectId?: string;
}) {
  const areaParam = mode === "control-monetario" ? "rse" : user.role === "user" ? user.psdelModule ?? "" : initialArea ?? "";
  const [filters, setFilters] = useState({ area: areaParam, project: "", from: "", to: "" });
  const [applied, setApplied] = useState(filters);
  const [data, setData] = useState<Analysis>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const refresh = () => { setError(""); setBusy(true); setApplied((current) => ({ ...current })); };
  const removal = useRemoval(refresh);
  function indicatorActions(item: Indicator) {
    const path = `/psdel/indicadores/${item.id}`;
    const editable = user.role === "administrador";
    const row: Row = { ...item, kind: "indicator", data: {}, amount: null, parentId: null, editable: true, deletable: true };
    return <RecordButtons row={row} path={indicatorId ? undefined : path}
      edit={editable ? formUrl("indicator", { edit: item.id, returnTo: path }) : undefined}
      remove={editable ? () => removal.ask(row, indicatorId ? "/psdel/indicadores" : undefined) : undefined} />;
  }
  useEffect(() => {
    let live = true;
    void monitoring.analysis(applied).then((result) => { if (live) setData(result); })
      .catch((cause) => { if (live) setError(cause instanceof Error ? cause.message : "No se pudo cargar el análisis."); })
      .finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [applied]);

  function apply(event: FormEvent) {
    event.preventDefault();
    if (filters.from && filters.to && filters.from > filters.to) { setError("La fecha final debe ser igual o posterior a la fecha de inicio."); return; }
    setError(""); setBusy(true); setApplied({ ...filters });
  }

  const title = titles[mode];
  const sections = data?.sections ?? [];
  if (financeId) {
    if (busy) return <p role="status">Cargando control monetario.</p>;
    const item = sections.find((section) => section.area === "rse")?.finance.find((entry) => entry.id === financeId);
    const project = financeProjectId ? item?.projects.find((entry) => entry.id === financeProjectId) : undefined;
    if (error || !item || (financeProjectId && !project)) return <>
      <Link href={financePath}>Volver a control monetario</Link>
      <Notice title="Detalle no disponible" tone="error" announce>{error || "No se encontró el control monetario o el proyecto solicitado."}</Notice>
    </>;
    return <FinanceDetail item={item} project={project} editable={user.role === "administrador"} />;
  }
  const summaryRows = sections.flatMap((section) => section.reportingRows.map((row) => [section.label, ...columns.map((column) => row[column.key])]));
  const dashboardRows = sections.flatMap((section) => [
    ...Object.entries(section.totals).map(([key, value]) => [section.label, "Resumen", ({ projects: "Proyectos", activities: "Actividades", people: "Personas", attendance: "Asistencias" })[key], value, ""]),
    ...section.department.map((item) => [section.label, "Departamento", item.label, item.total, ""]),
    ...section.breakdown.map((item) => [section.label, "Distribución", item.label, item.total, ""]),
    ...section.monthly.map((item) => [section.label, "Período", item.label, item.total, ""]),
    ...section.participation.map((item) => [section.label, "Participación", item.label, item.total, ""]),
    ...section.indicators.map((item) => [section.label, "Indicador", item.name, item.current, item.goal]),
    ...(section.financeSummary ? [[section.label, "Control monetario", "Total del período", section.financeSummary.spent, section.financeSummary.total]] : []),
    ...section.finance.map((item) => [section.label, "Control monetario", item.name, item.spent, item.total]),
  ]);
  const change = (key: "project" | "area" | "from" | "to", value: string) =>
    setFilters((current) => ({ ...current, [key]: value, ...(key === "area" ? { project: "" } : {}) }));
  if (indicatorId) {
    const item = sections.flatMap((section) => section.indicators).find((indicator) => indicator.id === indicatorId);
    return <>
      <header className="monitoring-heading"><Link href="/psdel/indicadores">Volver a indicadores</Link><h1 className="page-title">{item?.name ?? "Indicador"}</h1></header>
      {removal.dialog}
      {busy ? <p role="status">Cargando indicador.</p> : error || !item
        ? <Notice title="Indicador no disponible" tone="error" announce>{error || "No se encontró el indicador."}</Notice>
        : <Indicators items={[item]} selected manage={user.role === "administrador" ? indicatorActions : undefined} />}
    </>;
  }
  return <>
    {removal.dialog}
    <header className="monitoring-heading"><h1 className="page-title">{title}</h1>
      {mode === "indicadores" && user.role === "administrador" ? <Link href={formUrl("indicator")} className="button button-primary">Crear indicador</Link> : null}
    </header>
    {mode !== "control-monetario" ? <form className="panel registry-form no-print" onSubmit={apply}>
      <h2 className="panel-heading">Filtros</h2>
      <div className="registry-form-grid">
        <Choice label="Área" value={filters.area} disabled={user.role === "user"} onChange={(value) => change("area", value)} options={data?.areas ?? []} />
        <Choice label={filters.area === "gag" ? "Proyecto trimestral" : "Proyecto"} value={filters.project} onChange={(value) => change("project", value)}
          options={(data?.projects ?? []).filter((project) => !filters.area || project.area === filters.area).map((project) => ({ value: project.id, label: project.name }))} />
        <FilterField type="date" label="Fecha de inicio" value={filters.from} onChange={(value) => change("from", value)} />
        <FilterField type="date" label="Fecha final" value={filters.to} onChange={(value) => change("to", value)} />
      </div>
      <div className="action-row"><Button type="submit" loading={busy}>Aplicar filtros</Button></div>
    </form> : null}
    {error ? <Notice title="No se pudo completar la solicitud" tone="error" announce>{error}</Notice> : null}
    {busy ? <p role="status">Cargando {title.toLocaleLowerCase("es-HN")}…</p> : null}
    {!busy && !error && (mode === "analisis" || mode === "reportes") ? <ReportExportActions
      fileBaseName={`psdel-${mode}`} sheetName={title} printDataset={mode === "reportes"}
      csvContent={mode === "reportes" ? csvFrom(["Área", ...columns.map((column) => column.header)], summaryRows)
        : csvFrom(["Área", "Tipo", "Concepto", "Total / avance", "Meta / presupuesto"], dashboardRows)} /> : null}
    {!busy && !error && sections.map((section) => <section key={section.area} className="monitoring-stack">
      {mode !== "control-monetario" ? <h2 className="monitoring-section-title">{section.label}</h2> : null}
      {mode === "analisis" ? <>
        <Details items={[[section.area === "gag" ? "Proyectos trimestrales" : "Proyectos", section.totals.projects], ["Actividades", section.totals.activities], ["Personas", section.totals.people], ["Asistencias", section.totals.attendance]]} />
        <div className="monitoring-card-grid">
          <HondurasDepartmentMap title={`${section.area === "rse" ? "Proyectos" : "Actividades"} por departamento`} points={pointValues(section.department)} />
          <BarChart title={section.area === "gag" ? "Actividades por grupo" : section.area === "education" ? "Personas por sexo" : "Proyectos por tipo de beneficio"} points={pointValues(section.breakdown)} />
          <BarChart title={section.area === "gag" ? "Actividades por trimestre" : section.area === "education" ? "Actividades por mes" : "Proyectos por mes"} points={pointValues(section.monthly)} />
          {section.area === "gag" ? <BarChart title="Participación registrada" points={pointValues(section.participation)} /> : null}
        </div>
        <Indicators items={section.indicators} dashboard />
        {section.finance.length ? <FinanceCards items={section.finance} compact editable={user.role === "administrador"} /> : section.financeSummary ? <section className="panel monitoring-stack">
          <h3 className="panel-heading">Control monetario</h3>
          <Details items={[["Inversión monetaria", formatMoney(section.financeSummary.total)], ["Monto total asignado", formatMoney(section.financeSummary.spent)], ["Monto total ejecutado", executedMoney(section.financeSummary.executed)], ["Fondos disponibles", formatMoney(section.financeSummary.balance)]]} />
        </section> : null}
      </> : null}
      {mode === "reportes" ? <section className="panel monitoring-stack">
        <Details items={[[section.area === "gag" ? "Proyectos trimestrales" : "Proyectos", section.totals.projects], ["Actividades", section.totals.activities], ["Personas", section.totals.people]]} />
        <Details items={[
          ["Hombres", section.demographics.men], ["Mujeres", section.demographics.women],
          ["Promedio de edad", section.demographics.averageAge === null ? "Sin datos" : `${progress(section.demographics.averageAge)} años`],
        ]} />
        <DataTable<ReportRow> caption={`Reportes de ${section.label}`} columns={[...columns]} rows={section.reportingRows}
          rowKey={(row) => `${row.type}-${row.name}-${row.date}-${row.department}-${section.reportingRows.indexOf(row)}`}
          emptyMessage="No hay registros para los filtros seleccionados." />
      </section> : null}
      {mode === "indicadores" ? <Indicators items={section.indicators} manage={indicatorActions} /> : null}
      {mode === "control-monetario" ? <FinanceCards items={section.finance} editable={user.role === "administrador"} /> : null}
    </section>)}
  </>;
}
