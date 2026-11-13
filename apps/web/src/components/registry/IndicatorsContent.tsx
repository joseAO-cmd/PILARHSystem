"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { RegistryAccessState, RegistryHeader, useRegistryAccess } from "@/components/registry/RegistryAccess";
import { Button } from "@/components/ui/Button";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { FormField } from "@/components/ui/FormField";
import { Notice } from "@/components/ui/Notice";
import { registryApi, type CatalogItem, type Indicator, type IndicatorMeasurement, type Project } from "@/lib/registry-api";

const measurementLabels: Record<IndicatorMeasurement, string> = { unique_people: "Personas únicas", participations: "Participaciones", attendees: "Asistencias", activities: "Actividades", new_people: "Personas nuevas" };
type Form = { name: string; unit: string; target: string; description: string; measurement: IndicatorMeasurement; sexCatalogId: string; projectId: string; sortOrder: string };
const blank: Form = { name: "", unit: "personas", target: "0", description: "", measurement: "unique_people", sexCatalogId: "", projectId: "", sortOrder: "0" };

export function IndicatorsContent() {
  const { status, user } = useRegistryAccess();
  const admin = user?.role === "administrador";
  const [items, setItems] = useState<Indicator[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [sexOptions, setSexOptions] = useState<CatalogItem[]>([]);
  const [editing, setEditing] = useState<Indicator | null>(null);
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
    void load();
    void registryApi.projects("", "active", 1).then((result) => setProjects(result.items)).catch(() => setProjects([]));
    void registryApi.catalogs("sex").then((result) => setSexOptions(result.filter((item) => item.isActive))).catch(() => setSexOptions([]));
  }, [load, status]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(null); setMessage(null);
    const data = { ...form, target: Number(form.target), sortOrder: Number(form.sortOrder), sexCatalogId: form.sexCatalogId || undefined, projectId: form.projectId || undefined };
    try {
      if (editing) await registryApi.updateIndicator(editing.id, data); else await registryApi.createIndicator(data);
      setMessage(editing ? "Indicador actualizado." : "Indicador creado; su resultado se calcula al consultar."); setEditing(null); setForm(blank); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo guardar el indicador."); }
    finally { setSaving(false); }
  }

  async function toggle(item: Indicator) {
    setSaving(true); setError(null);
    try { await registryApi.setIndicatorActive(item.id, !item.isActive); setMessage(item.isActive ? "Indicador desactivado; el historial se conservó." : "Indicador activado."); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo cambiar el estado."); }
    finally { setSaving(false); }
  }

  const columns: DataTableColumn<Indicator>[] = [
    { key: "name", header: "Indicador" }, { key: "project", header: "Proyecto", render: (item) => item.project?.name ?? "Transversal" },
    { key: "measurement", header: "Medición", render: (item) => measurementLabels[item.measurement] },
    { key: "value", header: "Resultado", render: (item) => `${item.value.toLocaleString("es-HN")} ${item.unit}${item.sex ? ` · ${item.sex.name}` : ""}` },
    { key: "target", header: "Meta", render: (item) => `${Number(item.target).toLocaleString("es-HN")} ${item.unit}` },
    { key: "value", id: "progress", header: "Avance", render: (item) => { const percentage = Number(item.target) > 0 ? Math.min(100, Math.round(item.value / Number(item.target) * 100)) : 0; return <div className="indicator-progress"><progress value={percentage} max={100} aria-label={`Avance de ${item.name}: ${percentage}%`} /><span>{Number(item.target) > 0 ? `${percentage}%` : "Sin meta"}</span></div>; } },
    { key: "isActive", header: "Estado", render: (item) => item.isActive ? "Activo" : "Inactivo" },
    { key: "id", header: "Acciones", render: (item) => admin ? <div className="registry-row-actions"><Button variant="secondary" onClick={() => { setEditing(item); setForm({ name: item.name, unit: item.unit, target: String(item.target), description: item.description ?? "", measurement: item.measurement, sexCatalogId: item.sexCatalogId ?? "", projectId: item.projectId ?? "", sortOrder: String(item.sortOrder) }); }}>Editar</Button><Button variant="secondary" onClick={() => void toggle(item)} disabled={saving}>{item.isActive ? "Desactivar" : "Activar"}</Button></div> : null },
  ];
  if (status !== "authenticated" || !user) return <RegistryAccessState status={status} />;
  return <div className="registry-workspace">
    <RegistryHeader eyebrow="Análisis · CADE" title="Indicadores" description="Los resultados se calculan desde actividades publicadas y participaciones activas. Cada fórmula y filtro aplicado se muestra aquí." area={user.area} />
    {error ? <Notice tone="error" title="No se pudo completar la operación" announce>{error}</Notice> : null}
    {message ? <Notice tone="success" title="Cambios guardados" announce>{message}</Notice> : null}
    <section className="panel"><h2 className="panel-heading">Filtros de cálculo</h2><form className="registry-form" onSubmit={(event) => { event.preventDefault(); setPeriod({ projectId, startDate, endDate, department: department.trim(), municipality: municipality.trim() }); }}><div className="registry-form-grid registry-form-grid-compact"><div className="field"><label htmlFor="indicator-project-filter" className="field-label">Proyecto</label><select id="indicator-project-filter" className="field-control" value={projectId} onChange={(event) => setProjectId(event.target.value)}><option value="">Todos los proyectos</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></div><FormField label="Desde" name="indicator-start" type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} /><FormField label="Hasta" name="indicator-end" type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} /><FormField label="Departamento" name="indicator-department" maxLength={120} value={department} onChange={(event) => setDepartment(event.target.value)} /><FormField label="Municipio" name="indicator-municipality" maxLength={120} value={municipality} onChange={(event) => setMunicipality(event.target.value)} /></div><div className="action-row"><Button type="submit">Aplicar filtros</Button><Button type="button" variant="secondary" onClick={() => { setProjectId(""); setStartDate(""); setEndDate(""); setDepartment(""); setMunicipality(""); setPeriod({ projectId: "", startDate: "", endDate: "", department: "", municipality: "" }); }}>Limpiar filtros</Button>{admin ? <label className="assignment-option"><input type="checkbox" checked={includeInactive} onChange={(event) => setIncludeInactive(event.target.checked)} /><span>Incluir desactivados</span></label> : null}</div></form><p className="panel-description">Período: {period.startDate || "sin inicio"} a {period.endDate || "hoy"}. Actividades en borrador/anuladas y participaciones anuladas se excluyen. Asistencia requiere estado activo y asistencia confirmada.</p></section>
    {admin ? <section className="panel"><h2 className="panel-heading">{editing ? "Editar indicador" : "Configurar indicador"}</h2><form className="registry-form" onSubmit={save}><div className="registry-form-grid"><FormField label="Nombre" name="indicator-name" maxLength={255} required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /><FormField label="Unidad de medida" name="indicator-unit" maxLength={255} required value={form.unit} onChange={(event) => setForm({ ...form, unit: event.target.value })} /><FormField label="Meta" name="indicator-target" type="number" min={0} step="0.01" required value={form.target} onChange={(event) => setForm({ ...form, target: event.target.value })} /><div className="field"><label htmlFor="indicator-measurement" className="field-label">Tipo de medición</label><select id="indicator-measurement" className="field-control" value={form.measurement} onChange={(event) => setForm({ ...form, measurement: event.target.value as IndicatorMeasurement, ...(event.target.value === "activities" ? { sexCatalogId: "" } : {}) })}>{Object.entries(measurementLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></div><div className="field"><label htmlFor="indicator-config-project" className="field-label">Alcance del proyecto</label><select id="indicator-config-project" className="field-control" value={form.projectId} onChange={(event) => setForm({ ...form, projectId: event.target.value })}><option value="">Transversal</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></div>{form.measurement !== "activities" ? <div className="field"><label htmlFor="indicator-sex" className="field-label">Segmento por sexo (opcional)</label><select id="indicator-sex" className="field-control" value={form.sexCatalogId} onChange={(event) => setForm({ ...form, sexCatalogId: event.target.value })}><option value="">Sin segmentación</option>{sexOptions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div> : null}<FormField label="Orden" name="indicator-order" type="number" min={0} max={10000} value={form.sortOrder} onChange={(event) => setForm({ ...form, sortOrder: event.target.value })} /><label className="field registry-form-wide"><span className="field-label">Definición del indicador</span><textarea className="field-control field-textarea" maxLength={10000} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label></div><div className="action-row"><Button type="submit" loading={saving}>{editing ? "Guardar cambios" : "Crear indicador"}</Button>{editing ? <Button type="button" variant="secondary" onClick={() => { setEditing(null); setForm(blank); }}>Cancelar edición</Button> : null}</div></form></section> : null}
    <section className="panel"><div className="registry-list-heading"><div><h2 className="panel-heading">Resultados calculados</h2><p className="panel-description">{items.length} indicadores disponibles</p></div><Button variant="secondary" onClick={() => void load()} loading={loading}>Actualizar resultados</Button></div><DataTable caption={`Indicadores calculados de ${user.area}`} columns={columns} rows={items} rowKey={(item) => item.id} emptyMessage={loading ? "Calculando…" : "No hay indicadores configurados para este ámbito o proyecto."} /></section>
    {items.some((item) => item.measurement === "new_people") ? <p className="field-helper">“Personas nuevas” cuenta personas cuya primera participación activa y autorizada en actividades asociadas al indicador ocurre en el período consultado. El cálculo usa todo el historial visible del ámbito.</p> : null}
  </div>;
}
