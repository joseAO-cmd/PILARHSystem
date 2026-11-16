"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { ConfirmationDialog } from "@/components/ui/ConfirmationDialog";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { FormField } from "@/components/ui/FormField";
import { Notice } from "@/components/ui/Notice";
import { AssignmentPicker } from "@/components/registry/AssignmentPicker";
import { RegistryAccessState, RegistryHeader, useRegistryAccess } from "@/components/registry/RegistryAccess";
import { registryApi, type ActivityRow, type ActivityStatus, type CatalogItem, type Indicator, type Participation, type PersonRow, type Project, type RosterGroupOption, type RosterMembership } from "@/lib/registry-api";

type ActivityForm = { projectId: string; rosterGroupId: string; indicatorIds: string[]; activityDate: string; startTime: string; endTime: string; leadTechnician: string; fieldTechnicians: string; typeCatalogId: string; component: string; result: string; operationalPlanActivity: string; thematicArea: string; topic: string; subtopic: string; modalityCatalogId: string; methodology: string; department: string; municipality: string; village: string; hamlet: string; community: string; microbasin: string; latitude: string; longitude: string; objective: string; description: string; observations: string; assignedUserIds: string[] };
const blank: ActivityForm = { projectId: "", rosterGroupId: "", indicatorIds: [], activityDate: "", startTime: "", endTime: "", leadTechnician: "", fieldTechnicians: "", typeCatalogId: "", component: "", result: "", operationalPlanActivity: "", thematicArea: "", topic: "", subtopic: "", modalityCatalogId: "", methodology: "", department: "", municipality: "", village: "", hamlet: "", community: "", microbasin: "", latitude: "", longitude: "", objective: "", description: "", observations: "", assignedUserIds: [] };
function toForm(activity: ActivityRow): ActivityForm { return { projectId: activity.projectId, rosterGroupId: activity.rosterGroupId ?? "", indicatorIds: activity.activityIndicators.map((item) => item.indicatorId), activityDate: activity.activityDate.slice(0, 10), startTime: activity.startTime ?? "", endTime: activity.endTime ?? "", leadTechnician: activity.leadTechnician, fieldTechnicians: activity.fieldTechnicians.join(", "), typeCatalogId: activity.typeCatalogId ?? "", component: activity.component ?? "", result: activity.result ?? "", operationalPlanActivity: activity.operationalPlanActivity ?? "", thematicArea: activity.thematicArea ?? "", topic: activity.topic ?? "", subtopic: activity.subtopic ?? "", modalityCatalogId: activity.modalityCatalogId ?? "", methodology: activity.methodology ?? "", department: activity.department ?? "", municipality: activity.municipality ?? "", village: activity.village ?? "", hamlet: activity.hamlet ?? "", community: activity.community ?? "", microbasin: activity.microbasin ?? "", latitude: activity.latitude?.toString() ?? "", longitude: activity.longitude?.toString() ?? "", objective: activity.objective ?? "", description: activity.description ?? "", observations: activity.observations ?? "", assignedUserIds: activity.assignments.map((assignment) => assignment.userId) }; }

export function ActivitiesContent() {
  const { status, user } = useRegistryAccess();
  const admin = user?.role === "administrador";
  const [items, setItems] = useState<ActivityRow[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [types, setTypes] = useState<CatalogItem[]>([]);
  const [modalities, setModalities] = useState<CatalogItem[]>([]);
  const [indicators, setIndicators] = useState<Indicator[]>([]);
  const [rosterGroups, setRosterGroups] = useState<RosterGroupOption[]>([]);
  const [rosterMembers, setRosterMembers] = useState<RosterMembership[]>([]);
  const [rosterPersonIds, setRosterPersonIds] = useState<string[]>([]);
  const [rosterSearch, setRosterSearch] = useState("");
  const [rosterMembersLoading, setRosterMembersLoading] = useState(false);
  const [people, setPeople] = useState<PersonRow[]>([]);
  const [participations, setParticipations] = useState<Participation[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [filterStatus, setFilterStatus] = useState<"all" | "active" | "inactive">("all");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [form, setForm] = useState<ActivityForm>(blank);
  const [formStep, setFormStep] = useState(0);
  const activityFormRef = useRef<HTMLFormElement>(null);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<ActivityRow | null>(null);
  const [selected, setSelected] = useState<ActivityRow | null>(null);
  const [personSearch, setPersonSearch] = useState("");
  const [personQuery, setPersonQuery] = useState("");
  const [participantId, setParticipantId] = useState("");
  const [duplicateConfirmed, setDuplicateConfirmed] = useState(false);
  const [duplicateReason, setDuplicateReason] = useState("");
  const [pending, setPending] = useState<{ activity?: ActivityRow; participation?: Participation } | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [queryActivityHandled, setQueryActivityHandled] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try { const result = await registryApi.activities(search, filterStatus, page); setItems(result.items); setTotal(result.total); setError(null); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudieron cargar las actividades."); }
    finally { setLoading(false); }
  }, [filterStatus, page, search]);

  useEffect(() => {
    if (status === "authenticated") {
      void load();
      void registryApi.projects("", "active", 1).then((result) => setProjects(result.items)).catch(() => setProjects([]));
      void registryApi.catalogs("activity_type").then((result) => setTypes(result.filter((item) => item.isActive))).catch(() => setTypes([]));
      void registryApi.catalogs("modality").then((result) => setModalities(result.filter((item) => item.isActive))).catch(() => setModalities([]));
      void registryApi.indicators().then((result) => setIndicators(result.items.filter((item) => item.isActive))).catch(() => setIndicators([]));
      if (admin) void registryApi.rosterGroups().then(setRosterGroups).catch(() => setRosterGroups([]));
    }
  }, [admin, load, status]);

  useEffect(() => {
    setRosterPersonIds([]);
    setRosterSearch("");
    if (!admin || !form.rosterGroupId || status !== "authenticated") { setRosterMembers([]); return; }
    let cancelled = false;
    setRosterMembersLoading(true);
    void registryApi.rosterMemberships(form.rosterGroupId)
      .then((result) => { if (!cancelled) setRosterMembers(result); })
      .catch(() => { if (!cancelled) setRosterMembers([]); })
      .finally(() => { if (!cancelled) setRosterMembersLoading(false); });
    return () => { cancelled = true; };
  }, [admin, form.rosterGroupId, status]);

  useEffect(() => {
    if (status !== "authenticated" || queryActivityHandled) return;
    setQueryActivityHandled(true);
    const requestedId = new URLSearchParams(window.location.search).get("activity");
    if (!requestedId) return;
    void Promise.all([registryApi.activity(requestedId), registryApi.participations(requestedId)])
      .then(([activity, roster]) => { setSelected(activity); setParticipations(roster); })
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "No se pudo abrir la actividad solicitada."));
  }, [queryActivityHandled, status]);

  useEffect(() => {
    if (status !== "authenticated" || !personQuery) { setPeople([]); return; }
    let cancelled = false;
    void registryApi.people(personQuery, "active", 1).then((result) => { if (!cancelled) setPeople(result.items); }).catch(() => { if (!cancelled) setPeople([]); });
    return () => { cancelled = true; };
  }, [personQuery, status]);

  async function saveActivity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(null); setMessage(null);
    const { assignedUserIds, fieldTechnicians, latitude, longitude, ...fields } = form;
    const data = { ...fields, rosterGroupId: form.rosterGroupId || null, fieldTechnicians: fieldTechnicians.split(",").map((name) => name.trim()).filter(Boolean), latitude: latitude || undefined, longitude: longitude || undefined, ...(admin ? { assignedUserIds } : {}), ...(!editing && admin ? { rosterPersonIds } : {}) };
    try {
      const saved = editing ? await registryApi.updateActivity(editing.id, data) : await registryApi.createActivity(data);
      setEditing(null); setShowForm(false); setForm(blank); setSelected(saved);
      setMessage(saved.status === "draft" ? "Se guardó el borrador. Puedes revisarlo y publicarlo cuando esté completo." : "Se guardaron los cambios.");
      await Promise.all([load(), refreshParticipations(saved.id)]);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo guardar la actividad."); }
    finally { setSaving(false); }
  }

  async function openActivity(row: ActivityRow) {
    setError(null);
    try { const [activity, roster] = await Promise.all([registryApi.activity(row.id), registryApi.participations(row.id)]); setSelected(activity); setParticipations(roster); setShowForm(false); setEditing(null); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo abrir la actividad."); }
  }

  async function refreshParticipations(activityId: string) {
    try { setParticipations(await registryApi.participations(activityId)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo cargar la lista de participación."); }
  }

  async function editActivity() {
    if (!selected) return;
    try { const activity = await registryApi.activity(selected.id); setEditing(activity); setForm(toForm(activity)); setFormStep(0); setShowForm(true); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo cargar la actividad para editar."); }
  }

  async function changeActivityStatus(activity: ActivityRow, newStatus: ActivityStatus) {
    setPending(null); setSaving(true); setError(null); setMessage(null);
    try { const updated = await registryApi.setActivityStatus(activity.id, newStatus); setSelected(updated); setMessage(newStatus === "active" ? "La actividad se publicó." : "La actividad se anuló y su historial se conservó."); await load(); await refreshParticipations(updated.id); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo cambiar el estado."); }
    finally { setSaving(false); }
  }

  async function addParticipation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selected || !participantId) return;
    setSaving(true); setError(null); setMessage(null);
    try {
      await registryApi.createParticipation(selected.id, { personId: participantId, participationDate: selected.activityDate.slice(0, 10), duplicateConfirmed, duplicateReason });
      setParticipantId(""); setDuplicateConfirmed(false); setDuplicateReason(""); setPersonQuery(""); setPersonSearch("");
      setMessage("Se agregó la persona a la lista de participación."); await refreshParticipations(selected.id);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo registrar la participación."); }
    finally { setSaving(false); }
  }

  async function updateAttendance(participation: Participation, field: "attended" | "signatureRecorded", value: boolean) {
    if (!selected) return;
    setSaving(true); setError(null);
    try { await registryApi.updateParticipation(selected.id, participation.id, { [field]: value }); await refreshParticipations(selected.id); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo actualizar la asistencia."); }
    finally { setSaving(false); }
  }

  async function cancelParticipation() {
    if (!pending?.participation || !selected) return;
    const participation = pending.participation; setPending(null); setSaving(true); setError(null);
    try { await registryApi.cancelParticipation(selected.id, participation.id); setMessage("La participación se anuló; su historial quedó conservado."); await refreshParticipations(selected.id); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo anular la participación."); }
    finally { setSaving(false); }
  }

  function nextActivityStep() {
    if (formStep === 0 && !activityFormRef.current?.reportValidity()) return;
    setFormStep((step) => Math.min(4, step + 1));
  }

  const columns: DataTableColumn<ActivityRow>[] = [
    { key: "activityCode", header: "Código" },
    { key: "activityDate", header: "Fecha", render: (activity) => activity.activityDate.slice(0, 10) },
    { key: "project", header: "Proyecto", render: (activity) => activity.project.name },
    { key: "topic", header: "Actividad", render: (activity) => activity.topic || activity.leadTechnician },
    { key: "status", header: "Estado", render: (activity) => <span className="status-pill">{activity.status === "draft" ? "Borrador" : activity.status === "active" ? "Publicada" : "Anulada"}</span> },
    { key: "id", header: "Acciones", render: (activity) => <div className="registry-row-actions"><Button variant="secondary" onClick={() => void openActivity(activity)}>Abrir</Button>{activity.status !== "cancelled" ? <Button variant="secondary" onClick={() => void openActivity(activity).then(() => { setEditing(activity); setForm(toForm(activity)); setFormStep(0); setShowForm(true); })}>Editar</Button> : null}</div> },
  ];

  if (status !== "authenticated" || !user) return <RegistryAccessState status={status} />;
  return (
    <div className="registry-workspace">
      <RegistryHeader eyebrow="Registro · actividades" title="Actividades" description="Guarda primero como borrador, agrega las participaciones y publica cuando la captura esté completa. Los borradores no se incluyen en consolidados." area={user.area} />
      {error ? <Notice tone="error" title="No se pudo completar la operación" announce>{error}</Notice> : null}
      {message ? <Notice tone="success" title="Cambio guardado" announce>{message}</Notice> : null}
      {projects.length === 0 ? <Notice tone="warning" title="No hay proyectos activos">Solicita al administrador que cree un proyecto y las opciones de actividad necesarias para tu ámbito.</Notice> : null}
      {showForm ? <section className="panel" aria-labelledby="activity-form-title"><h2 id="activity-form-title" className="panel-heading">{editing ? `Editar ${editing.activityCode}` : "Nueva actividad"}</h2><ol className="activity-stepper" aria-label="Pasos para registrar una actividad">{["Identificación", "Clasificación", "Ubicación", "Objetivo y descripción", "Estado y control"].map((title, index) => <li key={title} aria-current={formStep === index ? "step" : undefined} className={formStep === index ? "is-current" : formStep > index ? "is-complete" : ""}><span className="activity-step-number">{index + 1}</span><span>{title}</span></li>)}</ol><p className="panel-description" aria-live="polite">Paso {formStep + 1} de 5 · { ["Identificación", "Clasificación", "Ubicación", "Objetivo y descripción", "Estado y control"][formStep] }</p><form ref={activityFormRef} className="registry-form" onSubmit={saveActivity}>
        <div className="registry-form-grid">
          {formStep === 0 ? <>
          <div className="field"><label className="field-label" htmlFor="activity-project">Proyecto</label><select id="activity-project" className="field-control" required value={form.projectId} onChange={(event) => setForm({ ...form, projectId: event.target.value })}><option value="">Selecciona un proyecto</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.code ? `${project.code} · ` : ""}{project.name}</option>)}</select></div>
          <FormField label="Fecha de actividad" type="date" name="activity-date" required value={form.activityDate} onChange={(event) => setForm({ ...form, activityDate: event.target.value })} />
          <FormField label="Hora de inicio" type="time" name="activity-start" value={form.startTime} onChange={(event) => setForm({ ...form, startTime: event.target.value })} />
          <FormField label="Hora de finalización" type="time" name="activity-end" value={form.endTime} onChange={(event) => setForm({ ...form, endTime: event.target.value })} />
          <FormField label="Técnico responsable" name="activity-lead" maxLength={255} required value={form.leadTechnician} onChange={(event) => setForm({ ...form, leadTechnician: event.target.value })} />
          <FormField label="Técnicos de campo (separados por coma)" name="activity-technicians" maxLength={2000} value={form.fieldTechnicians} onChange={(event) => setForm({ ...form, fieldTechnicians: event.target.value })} />
          </> : null}
          {formStep === 1 ? <>
          <div className="field"><label htmlFor="activity-type" className="field-label">Tipo de actividad</label><select id="activity-type" className="field-control" value={form.typeCatalogId} onChange={(event) => setForm({ ...form, typeCatalogId: event.target.value })}><option value="">Sin especificar</option>{types.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
          <div className="field"><label htmlFor="activity-modality" className="field-label">Modalidad</label><select id="activity-modality" className="field-control" value={form.modalityCatalogId} onChange={(event) => setForm({ ...form, modalityCatalogId: event.target.value })}><option value="">Sin especificar</option>{modalities.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
          {admin ? <div className="field"><label htmlFor="activity-roster-group" className="field-label">Grupo del padrón (opcional)</label><select id="activity-roster-group" className="field-control" value={form.rosterGroupId} onChange={(event) => setForm({ ...form, rosterGroupId: event.target.value })}><option value="">Sin vincular</option>{rosterGroups.map((group) => <option key={group.id} value={group.id}>{group.recordId} · {group.organizationType ?? group.opinionName ?? "Grupo"} ({group._count.memberships})</option>)}</select><span className="field-helper">Al seleccionar un grupo, podrás elegir sus integrantes en el último paso.</span></div> : null}
          {indicators.length ? <fieldset className="assignment-picker registry-form-wide"><legend>Indicadores relacionados</legend><p className="field-helper">Los indicadores asociados se usan para calcular resultados desde las participaciones activas.</p><div className="assignment-options">{indicators.filter((item) => !item.projectId || item.projectId === form.projectId).map((item) => <label className="assignment-option" key={item.id}><input type="checkbox" checked={form.indicatorIds.includes(item.id)} onChange={(event) => setForm({ ...form, indicatorIds: event.target.checked ? [...new Set([...form.indicatorIds, item.id])] : form.indicatorIds.filter((id) => id !== item.id) })} /><span>{item.name} · {item.unit}</span></label>)}</div></fieldset> : null}
          <FormField label="Componente" name="activity-component" maxLength={255} value={form.component} onChange={(event) => setForm({ ...form, component: event.target.value })} />
          <FormField label="Resultado" name="activity-result" maxLength={255} value={form.result} onChange={(event) => setForm({ ...form, result: event.target.value })} />
          <FormField label="Actividad del POA" name="activity-poa" maxLength={255} value={form.operationalPlanActivity} onChange={(event) => setForm({ ...form, operationalPlanActivity: event.target.value })} />
          <FormField label="Área temática" name="activity-thematic-area" maxLength={255} value={form.thematicArea} onChange={(event) => setForm({ ...form, thematicArea: event.target.value })} />
          <FormField label="Tema" name="activity-topic" maxLength={255} value={form.topic} onChange={(event) => setForm({ ...form, topic: event.target.value })} />
          <FormField label="Subtema" name="activity-subtopic" maxLength={255} value={form.subtopic} onChange={(event) => setForm({ ...form, subtopic: event.target.value })} />
          <FormField label="Metodología" name="activity-methodology" maxLength={255} value={form.methodology} onChange={(event) => setForm({ ...form, methodology: event.target.value })} />
          </> : null}
          {formStep === 2 ? <>
          <FormField label="Departamento" name="activity-department" maxLength={120} value={form.department} onChange={(event) => setForm({ ...form, department: event.target.value })} />
          <FormField label="Municipio" name="activity-municipality" maxLength={120} value={form.municipality} onChange={(event) => setForm({ ...form, municipality: event.target.value })} />
          <FormField label="Aldea" name="activity-village" maxLength={120} value={form.village} onChange={(event) => setForm({ ...form, village: event.target.value })} />
          <FormField label="Caserío" name="activity-hamlet" maxLength={120} value={form.hamlet} onChange={(event) => setForm({ ...form, hamlet: event.target.value })} />
          <FormField label="Comunidad" name="activity-community" maxLength={120} value={form.community} onChange={(event) => setForm({ ...form, community: event.target.value })} />
          <FormField label="Microcuenca" name="activity-microbasin" maxLength={120} value={form.microbasin} onChange={(event) => setForm({ ...form, microbasin: event.target.value })} />
          <FormField label="Latitud" name="activity-latitude" type="number" step="0.000001" min={-90} max={90} value={form.latitude} onChange={(event) => setForm({ ...form, latitude: event.target.value })} />
          <FormField label="Longitud" name="activity-longitude" type="number" step="0.000001" min={-180} max={180} value={form.longitude} onChange={(event) => setForm({ ...form, longitude: event.target.value })} />
          </> : null}
          {formStep === 3 ? <>
          <label className="field"><span className="field-label">Objetivo</span><textarea className="field-control field-textarea" maxLength={10000} value={form.objective} onChange={(event) => setForm({ ...form, objective: event.target.value })} /></label>
          <label className="field"><span className="field-label">Descripción</span><textarea className="field-control field-textarea" maxLength={30000} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
          </> : null}
          {formStep === 4 ? <>
          <label className="field registry-form-wide"><span className="field-label">Observaciones</span><textarea className="field-control field-textarea" maxLength={10000} value={form.observations} onChange={(event) => setForm({ ...form, observations: event.target.value })} /></label>
          {admin && !editing && form.rosterGroupId ? <div className="registry-form-wide"><div className="roster-member-picker"><div className="registry-list-heading"><div><h3 className="panel-heading">Integrantes del grupo</h3><p className="panel-description" aria-live="polite">{rosterPersonIds.length} seleccionados de {rosterMembers.length} disponibles. Se agregarán a la actividad sin marcar asistencia.</p><p className="field-helper">Puedes seleccionar hasta 1,000 integrantes por actividad.</p></div><div className="registry-row-actions"><Button type="button" variant="secondary" disabled={rosterMembersLoading || rosterMembers.length === 0 || rosterMembers.length > 1000} onClick={() => setRosterPersonIds(rosterMembers.map((item) => item.person.id))}>Seleccionar todos</Button><Button type="button" variant="secondary" disabled={rosterPersonIds.length === 0} onClick={() => setRosterPersonIds([])}>Limpiar selección</Button></div></div><FormField label="Buscar integrante" name="activity-roster-search" type="search" value={rosterSearch} onChange={(event) => setRosterSearch(event.target.value)} />{rosterMembersLoading ? <p className="field-helper" role="status">Cargando integrantes del grupo…</p> : rosterMembers.length ? <div className="roster-member-list" role="group" aria-label="Selecciona integrantes del padrón">{rosterMembers.filter((item) => `${item.memberName ?? ""} ${item.person.personCode} ${item.person.firstNames} ${item.person.lastNames}`.toLocaleLowerCase("es").includes(rosterSearch.trim().toLocaleLowerCase("es"))).map((item) => <label className="roster-member-option" key={item.person.id}><input type="checkbox" checked={rosterPersonIds.includes(item.person.id)} disabled={!rosterPersonIds.includes(item.person.id) && rosterPersonIds.length >= 1000} onChange={(event) => setRosterPersonIds((current) => event.target.checked ? [...current, item.person.id] : current.filter((id) => id !== item.person.id))} /><span><strong>{item.memberName || `${item.person.firstNames} ${item.person.lastNames}`}</strong><small>{item.person.personCode} · {item.source === "imported" ? "Padrón importado" : "Integrante agregado"}</small></span></label>)}</div> : <p className="registry-empty-state">Este grupo no tiene integrantes activos disponibles.</p>}</div></div> : null}
          {admin ? <div className="registry-form-wide"><AssignmentPicker enabled={admin} value={form.assignedUserIds} onChange={(assignedUserIds) => setForm({ ...form, assignedUserIds })} /></div> : null}
          <div className="registry-form-wide"><Notice title="Guardado y publicación">La actividad se guardará como borrador. Después podrás agregar participantes, verificar asistencia y publicar el registro.</Notice></div>
          </> : null}
        </div>
        <div className="action-row">{formStep > 0 ? <Button type="button" variant="secondary" onClick={() => setFormStep((step) => Math.max(0, step - 1))}>Anterior</Button> : null}{formStep < 4 ? <Button type="button" onClick={nextActivityStep}>Siguiente</Button> : <Button type="submit" loading={saving}>{editing ? "Guardar cambios" : "Guardar borrador"}</Button>}<Button type="button" variant="secondary" onClick={() => { setShowForm(false); setEditing(null); setForm(blank); setFormStep(0); }}>Cancelar</Button></div>
      </form></section> : null}

      <section className="panel" aria-labelledby="activity-list-title"><div className="registry-list-heading"><div><h2 id="activity-list-title" className="panel-heading">Actividades autorizadas de {user.area}</h2><p className="panel-description">{total} actividad{total === 1 ? "" : "es"}</p></div><div className="registry-row-actions">{!showForm ? <Button onClick={() => { setShowForm(true); setEditing(null); setFormStep(0); setForm({ ...blank, projectId: projects[0]?.id ?? "" }); }}>Nueva actividad</Button> : null}<Button variant="secondary" onClick={() => void load()} loading={loading}>Actualizar</Button></div></div>
        <form className="registry-filters" onSubmit={(event) => { event.preventDefault(); setPage(1); setSearch(searchInput.trim()); }}><FormField label="Buscar código, técnico o tema" type="search" name="activity-search" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} /><Button type="submit" variant="secondary">Buscar</Button><div className="field"><label htmlFor="activity-filter-status" className="field-label">Estado</label><select id="activity-filter-status" className="field-control" value={filterStatus} onChange={(event) => { setFilterStatus(event.target.value as typeof filterStatus); setPage(1); }}><option value="all">Todos</option><option value="active">Publicadas</option><option value="inactive">Anuladas</option></select></div></form>
        <DataTable caption={`Actividades autorizadas de ${user.area}`} columns={columns} rows={items} rowKey={(activity) => activity.id} emptyMessage={loading ? "Cargando actividades…" : "No hay actividades que coincidan. Puedes crear un borrador arriba."} />
        {total > 20 ? <div className="registry-pagination"><Button variant="secondary" disabled={page === 1} onClick={() => setPage((value) => value - 1)}>Anterior</Button><span>Página {page} de {Math.ceil(total / 20)}</span><Button variant="secondary" disabled={page * 20 >= total} onClick={() => setPage((value) => value + 1)}>Siguiente</Button></div> : null}
      </section>

      {selected && !showForm ? <section className="panel" aria-labelledby="activity-detail-title"><div className="registry-list-heading"><div><p className="eyebrow">{selected.activityCode}</p><h2 id="activity-detail-title" className="panel-heading">{selected.topic || selected.leadTechnician} · {selected.activityDate.slice(0, 10)}</h2><p className="panel-description">{selected.project.name} · {selected.status === "draft" ? "Borrador" : selected.status === "active" ? "Publicada" : "Anulada"}</p></div><div className="registry-row-actions">{selected.status !== "cancelled" ? <Button variant="secondary" onClick={() => void editActivity()}>Editar</Button> : null}{selected.status === "draft" ? <Button onClick={() => void changeActivityStatus(selected, "active")}>Publicar</Button> : null}{selected.status === "active" ? <Button variant="secondary" onClick={() => setPending({ activity: selected })}>Anular actividad</Button> : null}</div></div>
        <h3 className="panel-heading registry-subheading">Participaciones y asistencia</h3>
        {selected.status !== "cancelled" ? <form className="participation-add-form" onSubmit={addParticipation}><div className="field"><label htmlFor="participant-search" className="field-label">Buscar persona autorizada</label><input id="participant-search" className="field-control" type="search" maxLength={100} value={personSearch} onChange={(event) => setPersonSearch(event.target.value)} onBlur={() => { if (personSearch.trim()) setPersonQuery(personSearch.trim()); }} /></div><div className="field"><label htmlFor="participant-id" className="field-label">Persona</label><select id="participant-id" className="field-control" required value={participantId} onChange={(event) => setParticipantId(event.target.value)}><option value="">Selecciona una persona</option>{people.map((person) => <option key={person.id} value={person.id}>{person.personCode} · {person.firstNames} {person.lastNames}</option>)}</select></div>{admin ? <label className="assignment-option"><input type="checkbox" checked={duplicateConfirmed} onChange={(event) => setDuplicateConfirmed(event.target.checked)} /><span>Confirmar participación duplicada</span></label> : null}{duplicateConfirmed ? <FormField label="Motivo de la excepción" name="duplicate-reason" maxLength={500} required value={duplicateReason} onChange={(event) => setDuplicateReason(event.target.value)} /> : null}<Button type="submit" loading={saving} disabled={!participantId}>Agregar participante</Button></form> : null}
        {participations.length ? <div className="table-scroll-region" role="region" aria-label="Lista de participaciones; desplaza sólo esta tabla si es necesario." tabIndex={0}><table className="data-table"><caption className="sr-only">Participaciones y asistencia de {selected.activityCode}</caption><thead><tr><th scope="col">Persona</th><th scope="col">Documento</th><th scope="col">Asistió</th><th scope="col">Firma registrada</th><th scope="col">Estado</th><th scope="col">Acciones</th></tr></thead><tbody>{participations.map((participation) => <tr key={participation.id}><td>{participation.person.firstNames} {participation.person.lastNames} <small className="block">{participation.person.personCode}</small></td><td>{participation.person.nationalId ?? "—"}</td><td><input aria-label={`Asistió: ${participation.person.firstNames} ${participation.person.lastNames}`} type="checkbox" checked={participation.attended} disabled={participation.status !== "active" || saving} onChange={(event) => void updateAttendance(participation, "attended", event.target.checked)} /></td><td><input aria-label={`Firma registrada: ${participation.person.firstNames} ${participation.person.lastNames}`} type="checkbox" checked={participation.signatureRecorded} disabled={participation.status !== "active" || saving} onChange={(event) => void updateAttendance(participation, "signatureRecorded", event.target.checked)} /></td><td><span className="status-pill">{participation.status === "active" ? "Activa" : "Anulada"}{participation.duplicateConfirmed ? " · Duplicado autorizado" : ""}</span></td><td>{participation.status === "active" && selected.status !== "cancelled" ? <Button variant="secondary" onClick={() => setPending({ participation })}>Anular</Button> : null}</td></tr>)}</tbody></table></div> : <p className="registry-empty-state">Todavía no hay participaciones. Busca una persona autorizada arriba para agregarla.</p>}
      </section> : null}

      <ConfirmationDialog open={Boolean(pending?.activity)} title="Anular actividad" description="La actividad y sus participaciones conservarán el historial. No se incluirá en consolidados." confirmLabel="Anular actividad" destructive onConfirm={() => pending?.activity && void changeActivityStatus(pending.activity, "cancelled")} onCancel={() => setPending(null)} />
      <ConfirmationDialog open={Boolean(pending?.participation)} title="Anular participación" description="Se conservará la relación histórica, pero ya no contará como participación activa ni como asistencia." confirmLabel="Anular participación" destructive onConfirm={() => void cancelParticipation()} onCancel={() => setPending(null)} />
    </div>
  );
}
