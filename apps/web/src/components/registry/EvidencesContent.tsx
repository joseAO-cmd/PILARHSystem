"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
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

export function EvidencesContent() {
  const { status, user } = useRegistryAccess();
  const admin = user?.role === "administrador";
  const [activities, setActivities] = useState<ActivityRow[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [items, setItems] = useState<Evidence[]>([]);
  const [types, setTypes] = useState<CatalogItem[]>([]);
  const [form, setForm] = useState<Form>(blank);
  const [voiding, setVoiding] = useState<Evidence | null>(null);
  const [errorDialog, setErrorDialog] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadActivities = useCallback(async () => {
    try { const result = await registryApi.activities("", "active", 1); setActivities(result.items.filter((item) => item.status !== "cancelled")); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudieron cargar las actividades."); }
  }, []);
  const load = useCallback(async () => {
    if (!selectedId) { setItems([]); return; }
    setLoading(true); setError(null);
    try { setItems(await registryApi.evidences(selectedId)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudieron cargar las evidencias."); }
    finally { setLoading(false); }
  }, [selectedId]);
  useEffect(() => { if (status === "authenticated") { void loadActivities(); void registryApi.catalogs("evidence_type").then((result) => setTypes(result.filter((item) => item.isActive))).catch(() => setTypes([])); } }, [loadActivities, status]);
  useEffect(() => { if (status === "authenticated") void load(); }, [load, status]);

  function selectFile(file: File | null) {
    if (file && file.size > MAX_SIZE) { setErrorDialog("El archivo supera el máximo de 30 MB. Reduce el tamaño y vuelve a seleccionarlo. No se envió al servidor."); setForm((current) => ({ ...current, file: null })); return; }
    setForm((current) => ({ ...current, file })); setErrorDialog(null);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selectedId) return;
    setSaving(true); setError(null); setMessage(null);
    try { await registryApi.addEvidence(selectedId, { ...form, file: form.file ?? undefined }); setForm(blank); setMessage("Evidencia registrada de forma privada."); await load(); }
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

  const columns: DataTableColumn<Evidence>[] = [
    { key: "name", header: "Evidencia" }, { key: "type", header: "Tipo" },
    { key: "originalName", header: "Archivo", render: (item) => item.originalName ?? (item.externalUrl ? "Enlace externo" : "—") },
    { key: "fileSize", header: "Tamaño", render: (item) => item.fileSize ? `${(Number(item.fileSize) / (1024 * 1024)).toFixed(2)} MB` : "—" },
    { key: "reviewStatus", header: "Revisión", render: (item) => item.reviewStatus === "complete" ? "Completa" : "Pendiente" },
    { key: "id", header: "Acciones", render: (item) => <div className="registry-row-actions">{item.hasFile ? <a className="button button-secondary" href={registryApi.evidenceDownloadUrl(item.id)}>Descargar</a> : item.externalUrl ? <a className="button button-secondary" href={item.externalUrl} target="_blank" rel="noreferrer">Abrir enlace</a> : null}{admin && item.reviewStatus === "pending" ? <Button variant="secondary" onClick={() => void updateReview(item, "complete")} disabled={saving}>Marcar completa</Button> : null}{item.reviewStatus === "complete" && admin ? <Button variant="secondary" onClick={() => void updateReview(item, "pending")} disabled={saving}>Reabrir revisión</Button> : null}<Button variant="secondary" onClick={() => setVoiding(item)} disabled={saving}>Anular</Button></div> },
  ];

  if (status !== "authenticated" || !user) return <RegistryAccessState status={status} />;
  return <div className="registry-workspace">
    <RegistryHeader eyebrow="Registro · CADE" title="Evidencias" description="Adjunta documentos e imágenes a actividades autorizadas. Los archivos quedan fuera de la carpeta pública y las descargas vuelven a validar permisos." area={user.area} />
    {error ? <Notice tone="error" title="No se pudo completar la operación" announce>{error}</Notice> : null}
    {message ? <Notice tone="success" title="Cambios guardados" announce>{message}</Notice> : null}
    <section className="panel"><div className="registry-form-grid registry-form-grid-compact"><div className="field"><label htmlFor="evidence-activity" className="field-label">Actividad</label><select id="evidence-activity" className="field-control" value={selectedId} onChange={(event) => setSelectedId(event.target.value)}><option value="">Selecciona una actividad autorizada</option>{activities.map((activity) => <option value={activity.id} key={activity.id}>{activity.activityCode} · {activity.topic || activity.leadTechnician} · {activity.activityDate.slice(0, 10)}</option>)}</select></div></div></section>
    {selectedId ? <section className="panel"><h2 className="panel-heading">Agregar evidencia</h2><p className="panel-description">Máximo 30 MB. Se aceptan documentos PDF, Word, Excel, PowerPoint, texto e imágenes comunes. El servidor valida el contenido y el tipo real del archivo.</p><form className="registry-form" onSubmit={save}><div className="registry-form-grid">
      <FormField label="Nombre descriptivo" name="evidence-name" maxLength={255} required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
      <div className="field"><label htmlFor="evidence-type" className="field-label">Tipo de evidencia</label><select id="evidence-type" className="field-control" required value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })}><option value="">Selecciona tipo</option>{types.map((item) => <option key={item.id} value={item.name}>{item.name}</option>)}</select></div>
      <label className="field"><span className="field-label">Documento o imagen</span><input className="field-control" type="file" accept=".pdf,.doc,.docx,.odt,.xls,.xlsx,.ods,.csv,.ppt,.pptx,.odp,.txt,.rtf,.md,.xml,.json,.svg,.jpg,.jpeg,.png,.gif,.webp,.bmp,.tif,.tiff,.avif,.heic,.heif,.ico" onChange={(event) => { selectFile(event.currentTarget.files?.[0] ?? null); event.currentTarget.value = ""; }} /><span className="field-helper">{form.file ? `${form.file.name} · ${(form.file.size / (1024 * 1024)).toFixed(2)} MB` : "No adjuntaste un archivo."}</span></label>
      <FormField label="Enlace externo HTTPS (opcional)" name="evidence-url" type="url" maxLength={2048} value={form.externalUrl} onChange={(event) => setForm({ ...form, externalUrl: event.target.value })} />
      <label className="field registry-form-wide"><span className="field-label">Observaciones</span><textarea className="field-control field-textarea" maxLength={10000} value={form.observations} onChange={(event) => setForm({ ...form, observations: event.target.value })} /></label>
    </div><div className="action-row"><Button type="submit" loading={saving} disabled={!form.file && !form.externalUrl.trim()}>Guardar evidencia</Button><Button type="button" variant="secondary" onClick={() => setForm(blank)}>Limpiar</Button></div></form></section> : null}
    <section className="panel"><div className="registry-list-heading"><div><h2 className="panel-heading">Evidencias activas</h2><p className="panel-description">Los registros anulados se conservan y no aparecen en esta lista.</p></div><Button variant="secondary" onClick={() => void load()} loading={loading} disabled={!selectedId}>Actualizar</Button></div><DataTable caption="Evidencias de la actividad seleccionada" columns={columns} rows={items} rowKey={(item) => item.id} emptyMessage={loading ? "Cargando evidencias…" : selectedId ? "No hay evidencias registradas para esta actividad." : "Selecciona una actividad para consultar evidencias."} /></section>
    <ConfirmationDialog open={voiding !== null} title="Anular evidencia" description={`“${voiding?.name ?? ""}” dejará de aparecer en registros vigentes. El archivo y su trazabilidad se conservarán.`} confirmLabel="Anular evidencia" destructive onConfirm={() => void voidEvidence()} onCancel={() => setVoiding(null)} />
    <ConfirmationDialog open={errorDialog !== null} title="No se pudo procesar el archivo" description={errorDialog ?? ""} confirmLabel="Entendido" cancelLabel="Cerrar" onConfirm={() => setErrorDialog(null)} onCancel={() => setErrorDialog(null)} />
  </div>;
}
