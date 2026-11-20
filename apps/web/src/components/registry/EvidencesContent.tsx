"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ConfirmationDialog } from "@/components/ui/ConfirmationDialog";
import { Button } from "@/components/ui/Button";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { FormField } from "@/components/ui/FormField";
import { Notice } from "@/components/ui/Notice";
import { RegistryAccessState, RegistryHeader, useRegistryAccess } from "@/components/registry/RegistryAccess";
import { registryApi, type ActivityRow, type CatalogItem, type Evidence } from "@/lib/registry-api";
import { ApiRequestError } from "@/lib/auth-api";

const MAX_SIZE = 30 * 1024 * 1024;
type Form = { name: string; type: string; reviewStatus: "pending" | "complete"; externalUrl: string; observations: string; file: File | null };
const blank: Form = { name: "", type: "", reviewStatus: "pending", externalUrl: "", observations: "", file: null };

export function EvidencesContent({ mode = "consult", editId }: { mode?: "register" | "consult" | "edit"; editId?: string }) {
  const router = useRouter();
  const { status, user } = useRegistryAccess();
  const admin = user?.role === "administrador";
  const [activities, setActivities] = useState<ActivityRow[]>([]);
  const [projectFilter, setProjectFilter] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [items, setItems] = useState<Evidence[]>([]);
  const [types, setTypes] = useState<CatalogItem[]>([]);
  const [form, setForm] = useState<Form>(blank);
  const [editing, setEditing] = useState<Evidence | null>(null);
  const [voiding, setVoiding] = useState<Evidence | null>(null);
  const [errorDialog, setErrorDialog] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [queryHandled, setQueryHandled] = useState(false);
  const [searchInput, setSearchInput] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "pending" | "complete">("all");
  const [typeFilter, setTypeFilter] = useState("");
  const [includeVoided, setIncludeVoided] = useState(false);

  const loadActivities = useCallback(async () => {
    try { const first = await registryApi.activities("", "all", 1); const pageCount = Math.ceil(first.total / first.pageSize); const rest = await Promise.all(Array.from({ length: Math.max(0, pageCount - 1) }, (_, index) => registryApi.activities("", "all", index + 2))); setActivities([...first.items, ...rest.flatMap((page) => page.items)]); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudieron cargar las actividades."); }
  }, []);
  const load = useCallback(async () => {
    if (mode !== "consult") return;
    setLoading(true); setError(null);
    try { setItems(selectedId ? await registryApi.evidences(selectedId, includeVoided) : await registryApi.allEvidences(includeVoided)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudieron cargar las evidencias."); }
    finally { setLoading(false); }
  }, [includeVoided, mode, selectedId]);
  useEffect(() => { if (status === "authenticated") { void loadActivities(); void registryApi.catalogs("evidence_type").then((result) => setTypes(result.filter((item) => item.isActive))).catch(() => setTypes([])); } }, [loadActivities, status]);
  useEffect(() => {
    if (status !== "authenticated" || queryHandled) return;
    setQueryHandled(true);
    const activityId = new URLSearchParams(window.location.search).get("activity");
    if (activityId) setSelectedId(activityId);
  }, [queryHandled, status]);
  useEffect(() => { if (status === "authenticated") void load(); }, [load, status]);

  useEffect(() => {
    if (status !== "authenticated" || mode !== "edit" || !editId) return;
    let active = true;
    setLoading(true);
    void registryApi.evidenceForEdit(editId).then((item) => {
      if (!active) return;
      setEditing(item);
      setSelectedId(item.activityId);
      setForm({ name: item.name, type: item.type, reviewStatus: item.reviewStatus, externalUrl: item.externalUrl ?? "", observations: item.observations ?? "", file: null });
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : "No se pudo cargar la evidencia.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [editId, mode, status]);

  function selectFile(file: File | null) {
    if (file && file.size > MAX_SIZE) { setErrorDialog("El archivo supera el máximo de 30 MB. Reduce el tamaño y vuelve a seleccionarlo. No se envió al servidor."); setForm((current) => ({ ...current, file: null })); return; }
    setForm((current) => ({ ...current, file })); setErrorDialog(null);
  }

  function registrationDestination(fallback: string) {
    const query = new URLSearchParams(window.location.search);
    const sourceActivity = query.get("activity");
    return query.get("origen") === "actividad" && sourceActivity ? `/actividades/${encodeURIComponent(sourceActivity)}` : fallback;
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selectedId) return;
    setSaving(true); setError(null); setMessage(null);
    try {
      if (editing) {
        await registryApi.updateEvidence(editing.id, { ...form, file: form.file ?? undefined });
        router.push(`/actividades/${encodeURIComponent(editing.activityId)}`);
        return;
      } else {
        await registryApi.addEvidence(selectedId, { ...form, file: form.file ?? undefined });
        setMessage("Evidencia registrada de forma privada.");
      }
      setForm(blank); setEditing(null); await load(); if (mode === "register") router.push(registrationDestination(`/evidencias?activity=${encodeURIComponent(selectedId)}`));
    }
    catch (cause) { setErrorDialog(cause instanceof ApiRequestError && cause.status === 413 || cause instanceof Error && /too large|file size|límite de tamaño/i.test(cause.message) ? "El archivo supera el máximo de 30 MB. Reduce el archivo y vuelve a seleccionarlo. No se guardó ningún archivo." : cause instanceof Error ? cause.message : "No se pudo registrar el archivo. Revisa el tipo y el límite de 30 MB."); }
    finally { setSaving(false); }
  }

  async function updateReview(item: Evidence, reviewStatus: "pending" | "complete") {
    setSaving(true); setError(null);
    try { await registryApi.setEvidenceStatus(item.id, reviewStatus); setMessage(reviewStatus === "complete" ? "Evidencia marcada como completa." : "Revisión devuelta a pendiente."); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo actualizar la revisión."); }
    finally { setSaving(false); }
  }

  async function voidEvidence() {
    if (!voiding) return;
    setSaving(true); setError(null); setVoiding(null);
    try { await registryApi.voidEvidence(voiding.id); setMessage("Evidencia anulada; su historial se conservó."); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo anular la evidencia."); }
    finally { setSaving(false); }
  }

  function canEdit(item: Evidence) {
    const activity = activities.find((candidate) => candidate.id === item.activityId);
    return Boolean(activity && activity.status !== "cancelled" && (admin || activity.createdById === user?.id || activity.assignments.some((assignment) => assignment.userId === user?.id)));
  }

  const columns: DataTableColumn<Evidence>[] = [
    { key: "name", header: "Evidencia" },
    { key: "originalName", header: "Archivo", render: (item) => item.isVoided ? item.originalName ?? "-" : item.hasFile ? <a href={registryApi.evidenceDownloadUrl(item.id)}>{item.originalName || item.name}</a> : item.externalUrl ? <a href={item.externalUrl} target="_blank" rel="noreferrer">{item.originalName || "Enlace externo"}</a> : item.originalName ? <span>{item.originalName} <small>(archivo no disponible)</small></span> : "-" },
    { key: "reviewStatus", header: "Revisión", render: (item) => item.reviewStatus === "complete" ? "Completa" : "Pendiente" },
    { key: "id", header: "Acciones", render: (item) => <div className="registry-row-actions">{!item.isVoided && canEdit(item) ? <Link className="button button-secondary" href={`/evidencias/${encodeURIComponent(item.id)}/edit`}>Editar</Link> : null}{!item.isVoided && admin && item.reviewStatus === "pending" ? <Button variant="secondary" onClick={() => void updateReview(item, "complete")} disabled={saving}>Marcar completa</Button> : null}{!item.isVoided && item.reviewStatus === "complete" && admin ? <Button variant="secondary" onClick={() => void updateReview(item, "pending")} disabled={saving}>Reabrir revisión</Button> : null}{!item.isVoided && canEdit(item) ? <Button variant="secondary" onClick={() => setVoiding(item)} disabled={saving}>Anular</Button> : item.isVoided ? <span className="status-pill">Anulada</span> : null}</div> },
  ];
  const visibleItems = items.filter((item) => {
    const matchesProject = !projectFilter || activities.some((activity) => activity.id === item.activityId && activity.projectId === projectFilter);
    const matchesStatus = statusFilter === "all" || item.reviewStatus === statusFilter;
    const matchesType = !typeFilter || item.type === typeFilter;
    const query = searchInput.trim().toLocaleLowerCase("es");
    const matchesSearch = !query || [item.name, item.type, item.originalName ?? ""].some((value) => value.toLocaleLowerCase("es").includes(query));
    return matchesProject && matchesStatus && matchesType && matchesSearch;
  });
  const filteredActivities = activities.filter((activity) => activity.status !== "cancelled" && (!projectFilter || activity.projectId === projectFilter));

  if (status !== "authenticated" || !user) return <RegistryAccessState status={status} />;
  return <div className="registry-workspace">
    <RegistryHeader eyebrow={mode === "register" ? "Registro · evidencias" : "Consultar · evidencias"} title={mode === "edit" ? "Editar evidencia" : mode === "register" ? "Registrar evidencia" : "Evidencias"} description={mode === "register" ? "Adjunta documentos, imágenes o enlaces a una actividad autorizada." : "Consulta y descarga evidencias de las actividades autorizadas."} area={user.area} />
    {mode === "edit" && loading ? <Notice title="Cargando evidencia" announce>Estamos cargando los datos de la evidencia.</Notice> : null}
    {error ? <Notice tone="error" title="No se pudo completar la operación" announce>{error}</Notice> : null}
    {message ? <Notice tone="success" title="Cambios guardados" announce>{message}</Notice> : null}
    {mode === "register" ? <section className="panel"><div className="registry-form-grid registry-form-grid-compact"><div className="field"><label htmlFor="evidence-activity" className="field-label">Actividad</label><select id="evidence-activity" className="field-control" value={selectedId} onChange={(event) => setSelectedId(event.target.value)}><option value="">Selecciona una actividad autorizada</option>{filteredActivities.map((activity) => <option value={activity.id} key={activity.id}>{activity.activityCode} · {activity.topic || activity.leadTechnician} · {activity.activityDate.slice(0, 10)}</option>)}</select></div></div></section> : null}
    {((mode === "register" && selectedId) || (mode === "edit" && editing)) ? <section className="panel"><h2 className="panel-heading">{editing ? `Editar evidencia · ${editing.name}` : "Agregar evidencia"}</h2><p className="panel-description">Máximo 30 MB. Se aceptan documentos PDF, Word, Excel, PowerPoint, texto e imágenes comunes. El servidor valida el contenido y el tipo real del archivo.{editing?.hasFile ? ` Archivo actual: ${editing.originalName ?? "adjunto"}.` : ""}</p><form className="registry-form" onSubmit={save}><div className="registry-form-grid">
      <FormField label="Nombre descriptivo" name="evidence-name" maxLength={255} required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
      <div className="field"><label htmlFor="evidence-type" className="field-label">Tipo de evidencia</label><select id="evidence-type" className="field-control" required value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })}><option value="">Selecciona tipo</option>{editing && !types.some((item) => item.name === editing.type) ? <option value={editing.type}>{editing.type}</option> : null}{types.map((item) => <option key={item.id} value={item.name}>{item.name}</option>)}</select></div>
      <label className="field"><span className="field-label">Documento o imagen</span><input className="field-control" type="file" accept=".pdf,.doc,.docx,.odt,.xls,.xlsx,.ods,.csv,.ppt,.pptx,.odp,.txt,.rtf,.md,.xml,.json,.svg,.jpg,.jpeg,.png,.gif,.webp,.bmp,.tif,.tiff,.avif,.heic,.heif,.ico" onChange={(event) => { selectFile(event.currentTarget.files?.[0] ?? null); event.currentTarget.value = ""; }} /><span className="field-helper">{form.file ? `${form.file.name} · ${(form.file.size / (1024 * 1024)).toFixed(2)} MB` : "No adjuntaste un archivo."}</span></label>
      <FormField label="Enlace externo HTTPS (opcional)" name="evidence-url" type="url" maxLength={2048} value={form.externalUrl} onChange={(event) => setForm({ ...form, externalUrl: event.target.value })} />
      <label className="field registry-form-wide"><span className="field-label">Observaciones</span><textarea className="field-control field-textarea" maxLength={10000} value={form.observations} onChange={(event) => setForm({ ...form, observations: event.target.value })} /></label>
    </div><div className="action-row"><Button type="submit" loading={saving} disabled={!editing && !form.file && !form.externalUrl.trim()}>{editing ? "Guardar cambios" : "Guardar evidencia"}</Button>{editing ? <Button type="button" variant="secondary" onClick={() => router.push(`/actividades/${encodeURIComponent(editing.activityId)}`)}>Cancelar edición</Button> : <><Button type="button" variant="secondary" onClick={() => setForm(blank)}>Limpiar</Button><Button type="button" variant="secondary" onClick={() => router.push(registrationDestination("/evidencias"))}>Cancelar</Button></>}</div></form></section> : null}
    {mode === "consult" ? <section className="panel"><div className="registry-list-heading"><div><h2 className="panel-heading">Evidencias</h2><p className="panel-description">{visibleItems.length} resultado{visibleItems.length === 1 ? "" : "s"}; {includeVoided ? "se incluyen anuladas" : "las anuladas están ocultas"}.</p></div><div className="registry-row-actions"><Link className="button" href={`/evidencias/create${selectedId ? `?activity=${encodeURIComponent(selectedId)}` : ""}`}>Registrar evidencia</Link><Button variant="secondary" onClick={() => void load()} loading={loading}>Actualizar</Button></div></div><div className="registry-filters evidence-filters"><div className="field"><label htmlFor="evidence-project-filter" className="field-label">Proyecto</label><select id="evidence-project-filter" className="field-control" value={projectFilter} onChange={(event) => { setProjectFilter(event.target.value); if (selectedId && !activities.some((activity) => activity.id === selectedId && (!event.target.value || activity.projectId === event.target.value))) setSelectedId(""); }}><option value="">Todos los proyectos</option>{[...new Map(activities.map((activity) => [activity.projectId, activity.project])).entries()].map(([id, project]) => <option key={id} value={id}>{project.name}</option>)}</select></div><div className="field"><label htmlFor="evidence-activity-filter" className="field-label">Actividad</label><select id="evidence-activity-filter" className="field-control" value={selectedId} onChange={(event) => setSelectedId(event.target.value)}><option value="">Todas las actividades</option>{filteredActivities.map((activity) => <option value={activity.id} key={activity.id}>{activity.activityCode} · {activity.topic || activity.leadTechnician} · {activity.activityDate.slice(0, 10)}</option>)}</select></div><div className="evidence-search"><FormField label="Buscar evidencia o archivo" name="evidence-search" type="search" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} /></div><div className="field"><label htmlFor="evidence-type-filter" className="field-label">Tipo</label><select id="evidence-type-filter" className="field-control" value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)}><option value="">Todos los tipos</option>{types.map((type) => <option key={type.id} value={type.name}>{type.name}</option>)}</select></div><div className="field"><label htmlFor="evidence-review-filter" className="field-label">Estado</label><select id="evidence-review-filter" className="field-control" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}><option value="all">Todos</option><option value="pending">Pendientes</option><option value="complete">Completas</option></select></div><label className="field checkbox-field"><input type="checkbox" checked={includeVoided} onChange={(event) => setIncludeVoided(event.target.checked)} /><span>Mostrar anuladas</span></label></div><DataTable caption="Evidencias autorizadas" className="evidence-table" columns={columns} rows={visibleItems} rowKey={(item) => item.id} emptyMessage={loading ? "Cargando evidencias…" : selectedId ? "No hay evidencias para estos filtros." : "Selecciona una actividad para consultar evidencias."} /></section> : null}
    <ConfirmationDialog open={voiding !== null} title="Anular evidencia" description={`“${voiding?.name ?? ""}” dejará de aparecer en registros vigentes. El archivo y su trazabilidad se conservarán.`} confirmLabel="Anular evidencia" destructive onConfirm={() => void voidEvidence()} onCancel={() => setVoiding(null)} />
    <ConfirmationDialog open={errorDialog !== null} title="No se pudo procesar el archivo" description={errorDialog ?? ""} confirmLabel="Entendido" cancelLabel="Cerrar" onConfirm={() => setErrorDialog(null)} onCancel={() => setErrorDialog(null)} />
  </div>;
}
