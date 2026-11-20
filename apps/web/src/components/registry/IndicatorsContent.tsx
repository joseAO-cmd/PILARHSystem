"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { RegistryAccessState, RegistryHeader, useRegistryAccess } from "@/components/registry/RegistryAccess";
import { Button } from "@/components/ui/Button";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ConfirmationDialog } from "@/components/ui/ConfirmationDialog";
import { HondurasLocationFields } from "@/components/registry/HondurasLocationFields";
import { FormField } from "@/components/ui/FormField";
import { Notice } from "@/components/ui/Notice";
import { registryApi, type CatalogItem, type Indicator, type IndicatorMeasurement, type Project } from "@/lib/registry-api";

const measurementLabels: Record<IndicatorMeasurement, string> = { unique_people: "Personas únicas", participations: "Participaciones", attendees: "Asistencias", activities: "Actividades", new_people: "Personas nuevas" };
type Form = { name: string; unit: string; target: string; description: string; measurement: IndicatorMeasurement; sexCatalogId: string; projectId: string; sortOrder: string };
const blank: Form = { name: "", unit: "personas", target: "0", description: "", measurement: "unique_people", sexCatalogId: "", projectId: "", sortOrder: "0" };

export function IndicatorsContent({ mode = "list", editId }: { mode?: "list" | "create" | "edit"; editId?: string }) {
  const router = useRouter();
  const { status, user } = useRegistryAccess();
  const admin = user?.role === "administrador";
  const [items, setItems] = useState<Indicator[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [sexOptions, setSexOptions] = useState<CatalogItem[]>([]);
  const [pending, setPending] = useState<Indicator | null>(null);
  const [editing, setEditing] = useState<Omit<Indicator, "value"> | null>(null);
  const [form, setForm] = useState<Form>(blank);
  const [includeInactive, setIncludeInactive] = useState(false);
  const [projectId, setProjectId] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [department, setDepartment] = useState("");
  const [municipality, setMunicipality] = useState("");
  const [period, setPeriod] = useState({ projectId: "", startDate: "", endDate: "", department: "", municipality: "" });
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await registryApi.indicators({ ...period, projectId: period.projectId || undefined, startDate: period.startDate || undefined, endDate: period.endDate || undefined, department: period.department || undefined, municipality: period.municipality || undefined }, includeInactive);
      setItems(result.items); setError(null);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudieron calcular los indicadores."); }
    finally { setLoading(false); }
  }, [includeInactive, period]);
  useEffect(() => {
    if (status !== "authenticated") return;
    if (mode === "list") void load();
    void registryApi.projects("", "active", 1).then((result) => setProjects(result.items)).catch(() => setProjects([]));
    void registryApi.catalogs("sex").then((result) => setSexOptions(result.filter((item) => item.isActive))).catch(() => setSexOptions([]));
  }, [load, mode, status]);

  useEffect(() => {
    if (status !== "authenticated" || !admin || mode !== "edit" || !editId) return;
    let active = true;
    setLoading(true);
    void registryApi.indicatorForEdit(editId).then((item) => {
      if (!active) return;
      setEditing(item);
      setForm({ name: item.name, unit: item.unit, target: String(item.target), description: item.description ?? "", measurement: item.measurement, sexCatalogId: item.sexCatalogId ?? "", projectId: item.projectId ?? "", sortOrder: String(item.sortOrder) });
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : "No se pudo cargar el indicador.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [admin, editId, mode, status]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(null); setMessage(null);
    const data = { ...form, target: Number(form.target), sortOrder: Number(form.sortOrder), sexCatalogId: form.sexCatalogId || undefined, projectId: form.projectId || undefined };
    try {
      if (editing) await registryApi.updateIndicator(editing.id, data); else await registryApi.createIndicator(data);
      router.push("/indicadores");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo guardar el indicador."); }
    finally { setSaving(false); }
  }

  async function toggle(item: Indicator) {
    setSaving(true); setError(null);
    try { await registryApi.setIndicatorActive(item.id, !item.isActive); setMessage(item.isActive ? "Indicador desactivado; el historial se conservó." : "Indicador activado."); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo cambiar el estado."); }
    finally { setSaving(false); }
  }

  if (status !== "authenticated" || !user) return <RegistryAccessState status={status} />;
  return <div className="registry-workspace">
    <RegistryHeader eyebrow="Análisis · CADE" title={mode === "edit" ? "Editar indicador" : mode === "create" ? "Nuevo indicador" : "Indicadores y metas"} description="Los resultados se calculan desde actividades publicadas y participaciones activas. Cada fórmula y filtro aplicado se muestra aquí." area={user.area} />
    {error ? <Notice tone="error" title="No se pudo completar la operación" announce>{error}</Notice> : null}
    {message ? <Notice tone="success" title="Cambios guardados" announce>{message}</Notice> : null}
    {mode === "list" ? <section className="panel"><h2 className="panel-heading">Filtros de cálculo</h2><form className="registry-form" onSubmit={(event) => { event.preventDefault(); setPeriod({ projectId, startDate, endDate, department: department.trim(), municipality: municipality.trim() }); }}><div className="registry-form-grid registry-form-grid-compact"><div className="field"><label htmlFor="indicator-project-filter" className="field-label">Proyecto</label><select id="indicator-project-filter" className="field-control" value={projectId} onChange={(event) => setProjectId(event.target.value)}><option value="">Todos los proyectos</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></div><FormField label="Desde" name="indicator-start" type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} /><FormField label="Hasta" name="indicator-end" type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} /><HondurasLocationFields prefix="indicator-location" department={department} municipality={municipality} onDepartmentChange={setDepartment} onMunicipalityChange={setMunicipality} /></div><div className="action-row"><Button type="submit">Aplicar filtros</Button><Button type="button" variant="secondary" onClick={() => { setProjectId(""); setStartDate(""); setEndDate(""); setDepartment(""); setMunicipality(""); setPeriod({ projectId: "", startDate: "", endDate: "", department: "", municipality: "" }); }}>Limpiar filtros</Button>{admin ? <label className="assignment-option"><input type="checkbox" checked={includeInactive} onChange={(event) => setIncludeInactive(event.target.checked)} /><span>Incluir desactivados</span></label> : null}</div></form><p className="panel-description">Período: {period.startDate || "sin inicio"} a {period.endDate || "hoy"}. Actividades en borrador/anuladas y participaciones anuladas se excluyen. Asistencia requiere estado activo y asistencia confirmada.</p></section> : null}
    {mode !== "list" && !admin ? <Notice tone="error" title="Acceso restringido">La configuración de indicadores requiere permisos de administración.</Notice> : null}
    {mode === "edit" && loading ? <p role="status">Cargando indicador.</p> : null}
    {admin && (mode === "create" || editing) ? <section className="panel"><h2 className="panel-heading">{editing ? "Editar indicador" : "Configurar indicador"}</h2><form className="registry-form" onSubmit={save}><div className="registry-form-grid"><FormField label="Nombre" name="indicator-name" maxLength={255} required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /><FormField label="Unidad de medida" name="indicator-unit" maxLength={255} required value={form.unit} onChange={(event) => setForm({ ...form, unit: event.target.value })} /><FormField label="Meta" name="indicator-target" type="number" min={0} step="0.01" required value={form.target} onChange={(event) => setForm({ ...form, target: event.target.value })} /><div className="field"><label htmlFor="indicator-measurement" className="field-label">Tipo de medición</label><select id="indicator-measurement" className="field-control" value={form.measurement} onChange={(event) => setForm({ ...form, measurement: event.target.value as IndicatorMeasurement, ...(event.target.value === "activities" ? { sexCatalogId: "" } : {}) })}>{Object.entries(measurementLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></div><div className="field"><label htmlFor="indicator-config-project" className="field-label">Alcance del proyecto</label><select id="indicator-config-project" className="field-control" value={form.projectId} onChange={(event) => setForm({ ...form, projectId: event.target.value })}><option value="">Transversal</option>{editing?.project && !projects.some((project) => project.id === editing.projectId) ? <option value={editing.projectId ?? ""}>{editing.project.name}</option> : null}{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></div>{form.measurement !== "activities" ? <div className="field"><label htmlFor="indicator-sex" className="field-label">Segmento por sexo (opcional)</label><select id="indicator-sex" className="field-control" value={form.sexCatalogId} onChange={(event) => setForm({ ...form, sexCatalogId: event.target.value })}><option value="">Sin segmentación</option>{sexOptions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div> : null}<FormField label="Orden" name="indicator-order" type="number" min={0} max={10000} value={form.sortOrder} onChange={(event) => setForm({ ...form, sortOrder: event.target.value })} /><label className="field registry-form-wide"><span className="field-label">Definición del indicador</span><textarea className="field-control field-textarea" maxLength={10000} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label></div><div className="action-row"><Button type="submit" loading={saving}>{editing ? "Guardar cambios" : "Crear indicador"}</Button><Link className="button button-secondary" href="/indicadores">Cancelar</Link></div></form></section> : null}
    {mode === "list" ? <>
      <div className="registry-list-heading">
        <h2 className="panel-heading">Resultados calculados</h2>
        <div className="registry-row-actions">
          {admin ? <Link className="button button-secondary" href="/indicadores/create">Nuevo indicador</Link> : null}
          <Button variant="secondary" onClick={() => void load()} loading={loading}>Actualizar resultados</Button>
        </div>
      </div>
      {items.map((item) => {
        const target = Number(item.target);
        const percentage = target > 0 ? Math.round(item.value / target * 100) : 0;
        const reached = target > 0 && item.value >= target;
        const tone = reached ? "success" : percentage >= 50 ? "info" : "warning";
        return <article className={`panel indicator-card indicator-card-${tone}`} key={item.id}>
          <div className="registry-list-heading">
            <div>
              <h3 className="panel-heading">{item.name}</h3>
              <div className="registry-row-actions">
                <span className="status-pill">{measurementLabels[item.measurement]}</span>
                {item.sex ? <span className="status-pill">{item.sex.name}</span> : null}
                {!item.isActive ? <span className="status-pill">Desactivado</span> : null}
                {reached ? <span className="status-pill">Meta alcanzada</span> : null}
              </div>
              <p className="panel-description">Ámbito: {item.project?.name ?? "Transversal"}{item.description ? ` · ${item.description}` : ""}</p>
            </div>
            <div className="indicator-summary">
              <div><strong>{item.value.toLocaleString("es-HN")}</strong><span>de {target.toLocaleString("es-HN")} {item.unit}</span></div>
              <div><strong>{target > 0 ? `${percentage}%` : "Sin meta"}</strong>{target > 0 ? <span>de avance</span> : null}{target > item.value ? <span>Faltan {(target - item.value).toLocaleString("es-HN")}</span> : null}</div>
              {admin ? <div className="registry-row-actions"><Link className="button button-secondary" href={`/indicadores/${encodeURIComponent(item.id)}/edit`}>Editar</Link><Button variant="secondary" onClick={() => setPending(item)} disabled={saving}>{item.isActive ? "Desactivar" : "Activar"}</Button></div> : null}
            </div>
          </div>
          <progress value={Math.min(100, percentage)} max={100} aria-label={`Avance de ${item.name}`} />
        </article>;
      })}
      {!items.length ? <p role="status">{loading ? "Calculando indicadores." : "No hay indicadores para estos filtros."}</p> : null}
      <ConfirmationDialog open={pending !== null} title={pending?.isActive ? "Desactivar indicador" : "Activar indicador"} description={pending?.name ?? ""} confirmLabel={pending?.isActive ? "Desactivar" : "Activar"} onConfirm={() => { if (pending) void toggle(pending); setPending(null); }} onCancel={() => setPending(null)} />
    </> : null}
    {items.some((item) => item.measurement === "new_people") ? <p className="field-helper">“Personas nuevas” cuenta personas cuya primera participación activa y autorizada en actividades asociadas al indicador ocurre en el período consultado. El cálculo usa todo el historial visible del ámbito.</p> : null}
  </div>;
}
