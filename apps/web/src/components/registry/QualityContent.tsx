"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { RegistryAccessState, RegistryHeader, useRegistryAccess } from "@/components/registry/RegistryAccess";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { Notice } from "@/components/ui/Notice";
import { registryApi, type Project, type QualityIssue, type QualityPage } from "@/lib/registry-api";

export function QualityContent({ initialActivityId = "" }: { initialActivityId?: string }) {
  const { status, user } = useRegistryAccess();
  const [result, setResult] = useState<QualityPage | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectId, setProjectId] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [filters, setFilters] = useState({ projectId: "", startDate: "", endDate: "", activityId: initialActivityId, page: 1 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setLoading(true);
    try { setResult(await registryApi.quality({ projectId: filters.projectId || undefined, startDate: filters.startDate || undefined, endDate: filters.endDate || undefined, activityId: filters.activityId || undefined, page: String(filters.page) })); setError(null); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo calcular la calidad de los registros."); }
    finally { setLoading(false); }
  }, [filters]);
  useEffect(() => {
    if (status !== "authenticated") return;
    void registryApi.projects("", "all", 1).then((page) => setProjects(page.items)).catch(() => setProjects([]));
  }, [status]);
  useEffect(() => { if (status === "authenticated") void load(); }, [load, status]);

  if (status !== "authenticated" || !user) return <RegistryAccessState status={status} />;
  const grouped = result?.items.reduce<Record<string, QualityIssue[]>>((groups, issue) => { (groups[issue.activityId] ??= []).push(issue); return groups; }, {}) ?? {};
  const reviewedOnPage = result ? Math.min(result.pageSize, Math.max(0, result.totalActivities - (filters.page - 1) * result.pageSize)) : 0;
  const warningCount = result?.items.filter((issue) => issue.severity === "warning").length ?? 0;
  const infoCount = result?.items.filter((issue) => issue.severity === "info").length ?? 0;
  return <div className="registry-workspace">
    <RegistryHeader eyebrow="Revisión · CADE" title="Calidad de datos" description="Identifica campos y relaciones de actividades publicadas que requieren revisión." area={user.area} />
    {error ? <Notice tone="error" title="No se pudo cargar la revisión" announce>{error}</Notice> : null}
    <section className="panel"><h2 className="panel-heading">Filtrar actividades</h2>{filters.activityId ? <p className="panel-description">Revisión enfocada en la actividad abierta. <Link href="/calidad">Ver toda la calidad</Link></p> : null}<form className="registry-form" onSubmit={(event) => { event.preventDefault(); setFilters({ projectId, startDate, endDate, activityId: filters.activityId, page: 1 }); }}><div className="registry-form-grid registry-form-grid-compact"><div className="field"><label htmlFor="quality-project" className="field-label">Proyecto</label><select id="quality-project" className="field-control" value={projectId} onChange={(event) => setProjectId(event.target.value)}><option value="">Todos los proyectos</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></div><FormField label="Desde" name="quality-start" type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} /><FormField label="Hasta" name="quality-end" type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} /></div><div className="action-row"><Button type="submit">Aplicar filtros</Button><Button type="button" variant="secondary" onClick={() => { setProjectId(""); setStartDate(""); setEndDate(""); setFilters({ projectId: "", startDate: "", endDate: "", activityId: "", page: 1 }); }}>Limpiar filtros</Button></div></form><p className="panel-description">Se revisan hasta 20 actividades publicadas por página. Borradores y actividades anuladas quedan excluidos.</p></section>
    <section className="architecture-grid" aria-label="Resumen de señales de calidad"><article className="architecture-card"><h2>Actividades en esta página</h2><p className="analysis-metric-value">{reviewedOnPage}</p></article><article className="architecture-card"><h2>Señales para revisar</h2><p className="analysis-metric-value">{warningCount}</p></article><article className="architecture-card"><h2>Señales informativas</h2><p className="analysis-metric-value">{infoCount}</p></article></section>
    <section className="panel"><div className="registry-list-heading"><div><h2 className="panel-heading">Señales encontradas</h2><p className="panel-description">Las verificaciones se aplican sólo a registros autorizados de {user.area}.</p></div><Button variant="secondary" onClick={() => void load()} loading={loading}>Actualizar</Button></div>{result?.items.length ? <div className="quality-activity-list">{Object.entries(grouped).map(([activityId, issues]) => { const item = issues[0]; return <article className="quality-activity-card" key={activityId}><div className="quality-activity-heading"><div><p className="eyebrow">{item.activityCode} · {new Date(item.date).toLocaleDateString("es-HN", { timeZone: "UTC" })}</p><h3>{item.title}</h3><p className="field-helper">{item.project}</p></div>{user.role !== "administrador_general" ? <Link className="button button-secondary" href={`/actividades/${encodeURIComponent(activityId)}`}>Abrir actividad</Link> : null}</div><ul className="quality-issue-list">{[...issues].sort((a, b) => Number(b.severity === "warning") - Number(a.severity === "warning")).map((issue) => <li key={`${issue.activityId}-${issue.code}`}><span className={`status-pill ${issue.severity === "warning" ? "status-pill-warning" : ""}`}>{issue.severity === "warning" ? "Revisar" : "Informativo"}</span><div><strong>{issue.label}</strong><p>{issue.detail}</p></div></li>)}</ul></article>; })}</div> : <Notice tone={loading ? "info" : "success"} title={loading ? "Revisando registros" : "No se encontraron señales"}>{loading ? "Las actividades autorizadas se están consultando." : "No hay observaciones en esta página de resultados."}</Notice>}{result && result.totalActivities > result.pageSize ? <div className="registry-pagination"><Button variant="secondary" disabled={filters.page <= 1} onClick={() => setFilters((value) => ({ ...value, page: value.page - 1 }))}>Anterior</Button><span>Página {filters.page} · {result.totalActivities} actividades</span><Button variant="secondary" disabled={filters.page * result.pageSize >= result.totalActivities} onClick={() => setFilters((value) => ({ ...value, page: value.page + 1 }))}>Siguiente</Button></div> : null}</section>
  </div>;
}
