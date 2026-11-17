"use client";

import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { ConfirmationDialog } from "@/components/ui/ConfirmationDialog";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { FormField } from "@/components/ui/FormField";
import { Notice } from "@/components/ui/Notice";
import { AssignmentPicker } from "@/components/registry/AssignmentPicker";
import { HondurasLocationFields } from "@/components/registry/HondurasLocationFields";
import { RegistryAccessState, RegistryHeader, useRegistryAccess } from "@/components/registry/RegistryAccess";
import { registryApi, type ActivityRow, type ActivityStatus, type CatalogItem, type Indicator, type Participation, type PersonRow, type Project, type RosterGroupOption, type RosterMembership } from "@/lib/registry-api";

type ActivityForm = { projectId: string; rosterGroupId: string; indicatorIds: string[]; activityDate: string; startTime: string; endTime: string; leadTechnician: string; fieldTechnicians: string; typeCatalogId: string; component: string; result: string; operationalPlanActivity: string; thematicArea: string; topic: string; subtopic: string; modalityCatalogId: string; methodology: string; department: string; municipality: string; village: string; hamlet: string; community: string; microbasin: string; latitude: string; longitude: string; objective: string; description: string; observations: string; recordingResponsible: string; status: "draft" | "active"; assignedUserIds: string[] };
type RosterParticipantDetails = { observations: string; signatureRecorded: boolean };
const localToday = () => { const now = new Date(); now.setMinutes(now.getMinutes() - now.getTimezoneOffset()); return now.toISOString().slice(0, 10); };
const blank: ActivityForm = { projectId: "", rosterGroupId: "", indicatorIds: [], activityDate: localToday(), startTime: "", endTime: "", leadTechnician: "", fieldTechnicians: "", typeCatalogId: "", component: "", result: "", operationalPlanActivity: "", thematicArea: "", topic: "", subtopic: "", modalityCatalogId: "", methodology: "", department: "", municipality: "", village: "", hamlet: "", community: "", microbasin: "", latitude: "", longitude: "", objective: "", description: "", observations: "", recordingResponsible: "", status: "draft", assignedUserIds: [] };
function toForm(activity: ActivityRow): ActivityForm { return { projectId: activity.projectId, rosterGroupId: activity.rosterGroupId ?? "", indicatorIds: activity.activityIndicators.map((item) => item.indicatorId), activityDate: activity.activityDate.slice(0, 10), startTime: activity.startTime ?? "", endTime: activity.endTime ?? "", leadTechnician: activity.leadTechnician, fieldTechnicians: activity.fieldTechnicians.join(", "), typeCatalogId: activity.typeCatalogId ?? "", component: activity.component ?? "", result: activity.result ?? "", operationalPlanActivity: activity.operationalPlanActivity ?? "", thematicArea: activity.thematicArea ?? "", topic: activity.topic ?? "", subtopic: activity.subtopic ?? "", modalityCatalogId: activity.modalityCatalogId ?? "", methodology: activity.methodology ?? "", department: activity.department ?? "", municipality: activity.municipality ?? "", village: activity.village ?? "", hamlet: activity.hamlet ?? "", community: activity.community ?? "", microbasin: activity.microbasin ?? "", latitude: activity.latitude?.toString() ?? "", longitude: activity.longitude?.toString() ?? "", objective: activity.objective ?? "", description: activity.description ?? "", observations: activity.observations ?? "", recordingResponsible: activity.recordingResponsible ?? "", status: activity.status === "active" ? "active" : "draft", assignedUserIds: activity.assignments.map((assignment) => assignment.userId) }; }

function canEditActivity(activity: ActivityRow, userId?: string, isAdmin = false) {
  return Boolean(isAdmin || userId && (activity.createdById === userId || activity.assignments.some((assignment) => assignment.userId === userId)));
}

function reportedAge(birthDate: string | null, importedAge: number | null) {
  if (importedAge !== null) return String(importedAge);
  if (!birthDate) return "—";
  const date = new Date(`${birthDate.slice(0, 10)}T00:00:00`);
  const today = new Date();
  let age = today.getFullYear() - date.getFullYear();
  if (today.getMonth() < date.getMonth() || (today.getMonth() === date.getMonth() && today.getDate() < date.getDate())) age--;
  return age >= 0 ? String(age) : "—";
}

export function ActivitiesContent({ mode = "consult", detailId }: { mode?: "register" | "consult"; detailId?: string }) {
  const router = useRouter();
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
  const [rosterDetails, setRosterDetails] = useState<Record<string, RosterParticipantDetails>>({});
  const [observationPersonId, setObservationPersonId] = useState<string | null>(null);
  const [participationDetails, setParticipationDetails] = useState<Participation | null>(null);
  const [editingParticipation, setEditingParticipation] = useState<Participation | null>(null);
  const [participationForm, setParticipationForm] = useState({ organization: "", jobRole: "", observations: "" });
  const [showRosterAdd, setShowRosterAdd] = useState(false);
  const [missingActivityFields, setMissingActivityFields] = useState<string[]>([]);
  const [newRosterPersonOpen, setNewRosterPersonOpen] = useState(false);
  const [rosterSearch, setRosterSearch] = useState("");
  const [indicatorPickerOpen, setIndicatorPickerOpen] = useState(false);
  const [rosterMembersLoading, setRosterMembersLoading] = useState(false);
  const [rosterMembersError, setRosterMembersError] = useState<string | null>(null);
  const [people, setPeople] = useState<PersonRow[]>([]);
  const [participations, setParticipations] = useState<Participation[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [filterStatus, setFilterStatus] = useState<"all" | "active" | "inactive">("all");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [activityDateInput, setActivityDateInput] = useState("");
  const [activityDateFilter, setActivityDateFilter] = useState("");
  const [departmentInput, setDepartmentInput] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("");
  const [projectFilterInput, setProjectFilterInput] = useState("");
  const [projectFilter, setProjectFilter] = useState("");
  const [technicianInput, setTechnicianInput] = useState("");
  const [technicianFilter, setTechnicianFilter] = useState("");
  const [form, setForm] = useState<ActivityForm>(blank);
  const [formStep, setFormStep] = useState(0);
  const activityFormRef = useRef<HTMLFormElement>(null);
  const activityDetailRef = useRef<HTMLElement>(null);
  const [showForm, setShowForm] = useState(mode === "register");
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
  const [queryProjectHandled, setQueryProjectHandled] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try { const result = await registryApi.activities(search, filterStatus, page, { activityDate: activityDateFilter, department: departmentFilter, projectId: projectFilter, technician: technicianFilter }); setItems(result.items); setTotal(result.total); setError(null); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudieron cargar las actividades."); }
    finally { setLoading(false); }
  }, [activityDateFilter, departmentFilter, filterStatus, page, projectFilter, search, technicianFilter]);

  useEffect(() => {
    if (status === "authenticated") {
      if (mode === "register" && !queryProjectHandled) {
        const requestedProject = new URLSearchParams(window.location.search).get("project");
        if (requestedProject) setForm((current) => ({ ...current, projectId: requestedProject }));
        setQueryProjectHandled(true);
      }
      if (!detailId) void load();
      void registryApi.projects("", "active", 1).then((result) => setProjects(result.items)).catch(() => setProjects([]));
      void registryApi.catalogs("activity_type").then((result) => setTypes(result.filter((item) => item.isActive))).catch(() => setTypes([]));
      void registryApi.catalogs("modality").then((result) => setModalities(result.filter((item) => item.isActive))).catch(() => setModalities([]));
      void registryApi.indicators().then((result) => setIndicators(result.items.filter((item) => item.isActive))).catch(() => setIndicators([]));
      if (user?.area === "CADE") void registryApi.rosterGroups().then(setRosterGroups).catch(() => setRosterGroups([]));
    }
  }, [admin, detailId, load, mode, queryProjectHandled, status, user?.area]);

  useEffect(() => {
    setRosterPersonIds([]);
    setRosterDetails({});
    setRosterSearch("");
    setRosterMembersError(null);
    setRosterMembers([]);
    if (user?.area !== "CADE" || !form.rosterGroupId || status !== "authenticated") { setRosterMembers([]); return; }
    let cancelled = false;
    setRosterMembersLoading(true);
    void registryApi.rosterMemberships(form.rosterGroupId)
      .then((result) => { if (!cancelled) setRosterMembers(result); })
      .catch((cause: unknown) => { if (!cancelled) { setRosterMembers([]); setRosterMembersError(cause instanceof Error ? cause.message : "No se pudo cargar la lista de integrantes."); } })
      .finally(() => { if (!cancelled) setRosterMembersLoading(false); });
    return () => { cancelled = true; };
  }, [form.rosterGroupId, status, user?.area]);

  useEffect(() => {
    if (detailId) setQueryActivityHandled(false);
  }, [detailId]);

  useEffect(() => {
    if (status !== "authenticated" || queryActivityHandled) return;
    const queryId = new URLSearchParams(window.location.search).get("activity");
    if (!detailId && queryId) { router.replace(`/actividades/${encodeURIComponent(queryId)}`); return; }
    setQueryActivityHandled(true);
    const requestedId = detailId;
    if (!requestedId) return;
    setDetailLoading(true);
    void Promise.all([registryApi.activity(requestedId), registryApi.participations(requestedId)])
      .then(([activity, roster]) => { setSelected(activity); setParticipations(roster); })
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "No se pudo abrir la actividad solicitada."))
      .finally(() => setDetailLoading(false));
  }, [detailId, queryActivityHandled, router, status]);

  useEffect(() => {
    if (mode !== "consult" || !selected || showForm) return;
    activityDetailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [mode, selected, showForm]);

  useEffect(() => {
    if (status !== "authenticated" || !personQuery) { setPeople([]); return; }
    let cancelled = false;
    void registryApi.people(personQuery, "active", 1).then((result) => { if (!cancelled) setPeople(result.items); }).catch(() => { if (!cancelled) setPeople([]); });
    return () => { cancelled = true; };
  }, [personQuery, status]);

  async function saveActivity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(null); setMessage(null);
    const { assignedUserIds, fieldTechnicians, latitude, longitude, status: activityStatus, ...fields } = form;
    const rosterParticipants = rosterPersonIds.map((personId) => ({ personId, observations: rosterDetails[personId]?.observations ?? "", signatureRecorded: rosterDetails[personId]?.signatureRecorded ?? true }));
    const data = { ...fields, status: activityStatus, rosterGroupId: form.rosterGroupId || null, fieldTechnicians: fieldTechnicians.split(",").map((name) => name.trim()).filter(Boolean), latitude: latitude || undefined, longitude: longitude || undefined, ...(admin ? { assignedUserIds } : {}), ...(!editing && user?.area === "CADE" ? { rosterParticipants } : {}) };
    try {
      const saved = editing ? await registryApi.updateActivity(editing.id, data) : await registryApi.createActivity(data);
      setEditing(null); setShowForm(false); setForm(blank); setSelected(saved);
      setMessage(editing ? "Se guardaron los cambios." : activityStatus === "active" ? `La actividad se registró y publicó con ${rosterParticipants.length} participante${rosterParticipants.length === 1 ? "" : "s"}.` : `La actividad se registró como borrador con ${rosterParticipants.length} participante${rosterParticipants.length === 1 ? "" : "s"}. Puedes publicarla cuando esté lista.`);
      if (!editing && mode === "register") { router.push(`/actividades/${encodeURIComponent(saved.id)}`); return; }
      await Promise.all([load(), refreshParticipations(saved.id)]);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo guardar la actividad."); }
    finally { setSaving(false); }
  }

  async function startEditActivity(row: ActivityRow) {
    setError(null);
    try {
      const activity = await registryApi.activity(row.id);
      setSelected(activity); setEditing(activity); setForm(toForm(activity)); setFormStep(0); setShowForm(true);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo cargar la actividad para editar."); }
  }

  async function refreshParticipations(activityId: string) {
    try { setParticipations(await registryApi.participations(activityId)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo cargar la lista de participación."); }
  }

  async function addNewRosterPerson(input: { firstNames: string; lastNames: string; nationalId: string }) {
    const group = rosterGroups.find((item) => item.id === form.rosterGroupId);
    if (!group) return;
    setSaving(true); setError(null); setMessage(null);
    try {
      const person = await registryApi.createPerson({ firstNames: input.firstNames, lastNames: input.lastNames, nationalId: input.nationalId || undefined, organization: group.opinionName ?? group.recordId });
      setRosterMembers((current) => [{ id: person.id, memberName: null, reportedAge: null, source: "manual", sourceRow: null, person: { id: person.id, personCode: person.personCode, firstNames: person.firstNames, lastNames: person.lastNames, nationalId: person.nationalId, organization: person.organization, birthDate: person.birthDate }, createdAt: person.createdAt }, ...current]);
      setRosterPersonIds((current) => [...new Set([...current, person.id])]);
      setRosterDetails((current) => ({ ...current, [person.id]: { observations: "No existe en el listado inicial", signatureRecorded: true } }));
      setNewRosterPersonOpen(false);
      setMessage("La persona se creó y quedó seleccionada para esta actividad.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo agregar la persona nueva."); }
    finally { setSaving(false); }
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

  function startParticipationEdit(participation: Participation) {
    setEditingParticipation(participation);
    setParticipationForm({ organization: participation.organization ?? "", jobRole: participation.jobRole ?? "", observations: participation.observations ?? "" });
    setParticipationDetails(null);
  }

  async function saveParticipationEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || !editingParticipation) return;
    setSaving(true); setError(null);
    try {
      await registryApi.updateParticipation(selected.id, editingParticipation.id, participationForm);
      await refreshParticipations(selected.id);
      setEditingParticipation(null);
      setMessage("Participación actualizada.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo actualizar la participación."); }
    finally { setSaving(false); }
  }

  async function addRosterParticipations() {
    if (!selected || !rosterPersonIds.length) return;
    setSaving(true); setError(null);
    try {
      const selectedPeople = rosterMembers.filter((member) => rosterPersonIds.includes(member.person.id));
      await registryApi.addRosterParticipations(selected.id, selectedPeople.map((member) => ({ personId: member.person.id, observations: rosterDetails[member.person.id]?.observations ?? "", signatureRecorded: rosterDetails[member.person.id]?.signatureRecorded ?? true })));
      setRosterPersonIds([]); setRosterDetails({}); setShowRosterAdd(false);
      await refreshParticipations(selected.id);
      setMessage(`${selectedPeople.length} participante${selectedPeople.length === 1 ? "" : "s"} agregado${selectedPeople.length === 1 ? "" : "s"} desde la lista.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudieron agregar las personas seleccionadas."); }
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
    const currentForm = activityFormRef.current;
    if (!currentForm) return;
    const missing = Array.from(currentForm.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("[required]"))
      .filter((field) => !field.disabled && !field.checkValidity())
      .map((field) => field.labels?.[0]?.textContent?.replace("*", "").trim() || field.name || "Campo requerido");
    if (missing.length) { setMissingActivityFields([...new Set(missing)]); return; }
    setFormStep((step) => Math.min(1, step + 1));
  }

  const columns: DataTableColumn<ActivityRow>[] = [
    { key: "activityCode", header: "Código" },
    { key: "activityDate", header: "Fecha", render: (activity) => activity.activityDate.slice(0, 10) },
    { key: "project", header: "Proyecto", render: (activity) => activity.project.name },
    { key: "topic", header: "Actividad", render: (activity) => activity.topic || activity.leadTechnician },
    { key: "status", header: "Estado", render: (activity) => <span className="status-pill">{activity.status === "draft" ? "Borrador" : activity.status === "active" ? "Publicada" : "Anulada"}</span> },
    { key: "id", header: "Acciones", render: (activity) => <div className="registry-row-actions"><Link className="button button-secondary" href={`/actividades/${encodeURIComponent(activity.id)}`}>Ver</Link>{activity.status !== "cancelled" && canEditActivity(activity, user?.id, admin) ? <Button variant="secondary" onClick={() => void startEditActivity(activity)}>Editar</Button> : null}{activity.status !== "cancelled" && canEditActivity(activity, user?.id, admin) ? <Button variant="secondary" onClick={() => setPending({ activity })}>Eliminar</Button> : null}</div> },
  ];

  if (status !== "authenticated" || !user) return <RegistryAccessState status={status} />;
  return (
    <div className="registry-workspace">
      <RegistryHeader eyebrow={mode === "register" ? "Registro · actividades" : detailId ? "Consulta · actividad" : "Consultar · actividades"} title={mode === "register" ? "Registrar actividad" : detailId ? "Ficha de actividad" : "Actividades"} description={mode === "register" ? "Completa los datos, selecciona una organización y marca a las personas que participarán." : detailId ? "Consulta los datos y participaciones de esta actividad." : "Consulta las actividades autorizadas, revisa sus detalles y administra su estado."} area={user.area} />
      {error ? <Notice tone="error" title="No se pudo completar la operación" announce>{error}</Notice> : null}
      {detailId && detailLoading ? <Notice title="Cargando actividad" announce>Estamos cargando la ficha y las participaciones autorizadas.</Notice> : null}
      {message ? <Notice tone="success" title="Cambio guardado" announce>{message}</Notice> : null}
      {projects.length === 0 ? <Notice tone="warning" title="No hay proyectos activos">Solicita al administrador que cree un proyecto y las opciones de actividad necesarias para tu ámbito.</Notice> : null}
      {showForm ? <section className="panel" aria-labelledby="activity-form-title"><h2 id="activity-form-title" className="panel-heading">{editing ? `Editar ${editing.activityCode}` : "Registrar actividad"}</h2><ol className="activity-stepper" aria-label="Pasos para registrar una actividad">{["Información de la actividad", "Selección de personas"].map((title, index) => <li key={title} aria-current={formStep === index ? "step" : undefined} className={formStep === index ? "is-current" : formStep > index ? "is-complete" : ""}><span className="activity-step-number">{index + 1}</span><span>{title}</span></li>)}</ol><p className="panel-description" aria-live="polite">Paso {formStep + 1} de 2 · { ["Información de la actividad", "Selección de personas"][formStep] }</p><form ref={activityFormRef} className="registry-form" onSubmit={saveActivity}>
        <div className="registry-form-grid">
          {formStep === 0 ? <>
            <details open className="registry-form-section registry-form-wide"><summary>Identificación</summary><div className="registry-form-grid registry-form-section-content">
              <div className="field"><label className="field-label" htmlFor="activity-project">Proyecto</label><select id="activity-project" className="field-control" required value={form.projectId} onChange={(event) => setForm({ ...form, projectId: event.target.value })}><option value="">Selecciona un proyecto</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.code ? `${project.code} · ` : ""}{project.name}</option>)}</select></div>
              <FormField label="Fecha de actividad" type="date" name="activity-date" required value={form.activityDate} onChange={(event) => setForm({ ...form, activityDate: event.target.value })} />
              <FormField label="Hora de inicio" type="time" name="activity-start" value={form.startTime} onChange={(event) => setForm({ ...form, startTime: event.target.value })} />
              <FormField label="Hora de finalización" type="time" name="activity-end" value={form.endTime} onChange={(event) => setForm({ ...form, endTime: event.target.value })} />
              <FormField label="Técnico responsable" name="activity-lead" maxLength={255} required value={form.leadTechnician} onChange={(event) => setForm({ ...form, leadTechnician: event.target.value })} />
              <FormField label="Otros técnicos" name="activity-technicians" maxLength={2000} value={form.fieldTechnicians} onChange={(event) => setForm({ ...form, fieldTechnicians: event.target.value })} />
            </div></details>
            <details className="registry-form-section registry-form-wide"><summary>Clasificación</summary><div className="registry-form-grid registry-form-section-content">
              <div className="field"><label htmlFor="activity-type" className="field-label">Tipo de actividad</label><select id="activity-type" className="field-control" value={form.typeCatalogId} onChange={(event) => setForm({ ...form, typeCatalogId: event.target.value })}><option value="">Sin especificar</option>{types.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
              {user.area === "CADE" ? <div className="field"><label htmlFor="activity-roster-group" className="field-label">Organización</label><select id="activity-roster-group" className="field-control" required value={form.rosterGroupId} onChange={(event) => setForm({ ...form, rosterGroupId: event.target.value })}><option value="">Selecciona una organización</option>{rosterGroups.map((group) => <option key={group.id} value={group.id}>{group.opinionName ?? group.recordId}</option>)}</select><span className="field-helper">Selecciona la organización para cargar su lista de personas.</span></div> : null}
              <div className="field"><label htmlFor="activity-modality" className="field-label">Modalidad</label><select id="activity-modality" className="field-control" value={form.modalityCatalogId} onChange={(event) => setForm({ ...form, modalityCatalogId: event.target.value })}><option value="">Sin especificar</option>{modalities.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
              {indicators.length ? <div className="field"><span className="field-label">Indicador asociado</span><Button type="button" variant="secondary" onClick={() => setIndicatorPickerOpen(true)}>Mostrar indicadores{form.indicatorIds.length ? ` · ${form.indicatorIds.length} seleccionados` : ""}</Button></div> : null}
              <FormField label="Componente" name="activity-component" maxLength={255} value={form.component} onChange={(event) => setForm({ ...form, component: event.target.value })} />
              <FormField label="Resultado" name="activity-result" maxLength={255} value={form.result} onChange={(event) => setForm({ ...form, result: event.target.value })} />
              <FormField label="Actividad del POA" name="activity-poa" maxLength={255} value={form.operationalPlanActivity} onChange={(event) => setForm({ ...form, operationalPlanActivity: event.target.value })} />
              <FormField label="Área temática" name="activity-thematic-area" maxLength={255} value={form.thematicArea} onChange={(event) => setForm({ ...form, thematicArea: event.target.value })} />
              <FormField label="Tema" name="activity-topic" maxLength={255} value={form.topic} onChange={(event) => setForm({ ...form, topic: event.target.value })} />
              <FormField label="Subtema" name="activity-subtopic" maxLength={255} value={form.subtopic} onChange={(event) => setForm({ ...form, subtopic: event.target.value })} />
              <FormField label="Metodología" name="activity-methodology" maxLength={255} value={form.methodology} onChange={(event) => setForm({ ...form, methodology: event.target.value })} />
            </div></details>
            <details className="registry-form-section registry-form-wide"><summary>Ubicación</summary><div className="registry-form-grid registry-form-section-content">
              <HondurasLocationFields prefix="activity" department={form.department} municipality={form.municipality} onDepartmentChange={(department) => setForm({ ...form, department, municipality: "" })} onMunicipalityChange={(municipality) => setForm({ ...form, municipality })} />
              <FormField label="Aldea" name="activity-village" maxLength={120} value={form.village} onChange={(event) => setForm({ ...form, village: event.target.value })} />
              <FormField label="Caserío" name="activity-hamlet" maxLength={120} value={form.hamlet} onChange={(event) => setForm({ ...form, hamlet: event.target.value })} />
              <FormField label="Comunidad" name="activity-community" maxLength={120} value={form.community} onChange={(event) => setForm({ ...form, community: event.target.value })} />
              <FormField label="Microcuenca" name="activity-microbasin" maxLength={120} value={form.microbasin} onChange={(event) => setForm({ ...form, microbasin: event.target.value })} />
              <FormField label="Latitud" name="activity-latitude" type="number" step="0.000001" min={-90} max={90} value={form.latitude} onChange={(event) => setForm({ ...form, latitude: event.target.value })} />
              <FormField label="Longitud" name="activity-longitude" type="number" step="0.000001" min={-180} max={180} value={form.longitude} onChange={(event) => setForm({ ...form, longitude: event.target.value })} />
            </div></details>
            <details className="registry-form-section registry-form-wide"><summary>Objetivo y Descripción</summary><div className="registry-form-grid registry-form-section-content">
              <label className="field"><span className="field-label">Objetivo</span><textarea className="field-control field-textarea" maxLength={10000} value={form.objective} onChange={(event) => setForm({ ...form, objective: event.target.value })} /></label>
              <label className="field"><span className="field-label">Descripción</span><textarea className="field-control field-textarea" maxLength={30000} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
              <label className="field registry-form-wide"><span className="field-label">Observaciones</span><textarea className="field-control field-textarea" maxLength={10000} value={form.observations} onChange={(event) => setForm({ ...form, observations: event.target.value })} /></label>
            </div></details>
            <details className="registry-form-section registry-form-wide"><summary>Estado y Control</summary><div className="registry-form-grid registry-form-section-content">
              <div className="field"><label className="field-label" htmlFor="activity-status">Estado</label>{editing ? <div className="field-control" id="activity-status" aria-readonly="true">{editing.status === "active" ? "Publicada" : editing.status === "draft" ? "Borrador" : "Anulada"}</div> : <select id="activity-status" className="field-control" value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value as "draft" | "active" })}><option value="draft">Borrador</option><option value="active">Activa</option></select>}</div>
              <FormField label="Responsable del registro" name="activity-recording-responsible" maxLength={255} value={form.recordingResponsible} onChange={(event) => setForm({ ...form, recordingResponsible: event.target.value })} helperText="Si se deja vacío, se registra el correo de tu sesión." />
            </div></details>
          </> : null}
          {formStep === 1 ? <>
          {user.area === "CADE" && !editing && form.rosterGroupId ? <div className="registry-form-wide"><div className="roster-member-picker">
            <div className="registry-list-heading"><div><h3 className="panel-heading">Selección de personas</h3><p className="panel-description" aria-live="polite">{rosterPersonIds.length} personas seleccionadas de {rosterMembers.length}.</p></div><div className="registry-row-actions"><Button type="button" variant="secondary" onClick={() => setNewRosterPersonOpen(true)}>Agregar nuevo participante</Button><Button type="button" variant="secondary" disabled={rosterMembersLoading || rosterMembers.length === 0 || rosterMembers.length > 1000} onClick={() => setRosterPersonIds(rosterMembers.map((item) => item.person.id))}>Seleccionar todas</Button><Button type="button" variant="secondary" disabled={rosterPersonIds.length === 0} onClick={() => setRosterPersonIds([])}>Limpiar selección</Button></div></div>
            <FormField label="Buscar persona" name="activity-roster-search" type="search" value={rosterSearch} onChange={(event) => setRosterSearch(event.target.value)} />
            {rosterMembersError ? <Notice tone="error" title="No se pudo cargar la organización" announce>{rosterMembersError}</Notice> : null}
            {rosterMembersLoading ? <p className="field-helper" role="status">Cargando integrantes…</p> : rosterMembers.length ? <div className="table-scroll-region" role="region" aria-label="Lista de personas de la organización" tabIndex={0}><table className="data-table"><caption className="sr-only">Personas integrantes de la organización seleccionada</caption><thead><tr><th scope="col">Nombre</th><th scope="col">DNI</th><th scope="col">Organización</th><th scope="col">Edad</th><th scope="col">Observaciones</th><th scope="col">Firma</th><th scope="col">Seleccionar</th></tr></thead><tbody>{rosterMembers.filter((item) => `${item.memberName ?? ""} ${item.person.personCode} ${item.person.firstNames} ${item.person.lastNames} ${item.person.nationalId ?? ""}`.toLocaleLowerCase("es").includes(rosterSearch.trim().toLocaleLowerCase("es"))).map((item) => { const personId = item.person.id; const details = rosterDetails[personId] ?? { observations: "", signatureRecorded: true }; const group = rosterGroups.find((candidate) => candidate.id === form.rosterGroupId); return <tr key={personId}><th scope="row">{item.memberName || `${item.person.firstNames} ${item.person.lastNames}`}</th><td data-label="DNI">{item.person.nationalId ?? "—"}</td><td data-label="Organización">{item.person.organization ?? group?.opinionName ?? group?.recordId ?? "—"}</td><td data-label="Edad">{reportedAge(item.person.birthDate, item.reportedAge)}</td><td data-label="Observaciones" data-action-cell="true"><Button type="button" variant="secondary" onClick={() => setObservationPersonId(personId)}>{details.observations ? "Editar" : "Agregar"}</Button></td><td data-label="Firma"><select className="field-control" aria-label={`Firma registrada: ${item.person.firstNames} ${item.person.lastNames}`} value={String(details.signatureRecorded)} onChange={(event) => setRosterDetails((current) => ({ ...current, [personId]: { ...details, signatureRecorded: event.target.value === "true" } }))}><option value="true">Sí</option><option value="false">No</option></select></td><td data-label="Seleccionar"><input type="checkbox" aria-label={`Seleccionar ${item.person.firstNames} ${item.person.lastNames}`} checked={rosterPersonIds.includes(personId)} disabled={!rosterPersonIds.includes(personId) && rosterPersonIds.length >= 1000} onChange={(event) => setRosterPersonIds((current) => event.target.checked ? [...current, personId] : current.filter((id) => id !== personId))} /></td></tr>; })}</tbody></table></div> : !rosterMembersError ? <p className="registry-empty-state">Esta organización no tiene personas registradas.</p> : null}
          </div></div> : null}
          {admin ? <div className="registry-form-wide"><AssignmentPicker enabled={admin} value={form.assignedUserIds} onChange={(assignedUserIds) => setForm({ ...form, assignedUserIds })} /></div> : null}
          <div className="registry-form-wide"><Notice title="Registro completo">La actividad y las personas seleccionadas se guardarán juntas. Luego podrás revisar asistencia y publicar cuando esté lista.</Notice></div>
          </> : null}
        </div>
        <div className="action-row">{formStep > 0 ? <Button type="button" variant="secondary" onClick={() => setFormStep(0)}>Volver</Button> : null}{formStep === 0 ? <Button type="button" onClick={nextActivityStep}>Siguiente: seleccionar personas</Button> : <Button type="submit" loading={saving}>{editing ? "Guardar cambios" : "Registrar actividad"}</Button>}<Button type="button" variant="secondary" onClick={() => { if (mode === "register") router.push("/actividades"); else { setShowForm(false); setEditing(null); setForm(blank); setFormStep(0); } }}>Cancelar</Button></div>
      </form></section> : null}

    {mode === "consult" && !detailId ? <section className="panel" aria-labelledby="activity-list-title"><div className="registry-list-heading"><div><h2 id="activity-list-title" className="panel-heading">Actividades autorizadas de {user.area}</h2><p className="panel-description">{total} actividad{total === 1 ? "" : "es"}</p></div><div className="registry-row-actions">{!showForm ? <Link className="button" href="/actividades/create">Nueva actividad</Link> : null}<Button variant="secondary" onClick={() => void load()} loading={loading}>Actualizar</Button></div></div>
        <form className="registry-filters" onSubmit={(event) => { event.preventDefault(); setPage(1); setSearch(searchInput.trim()); setActivityDateFilter(activityDateInput); setDepartmentFilter(departmentInput.trim()); setProjectFilter(projectFilterInput); setTechnicianFilter(technicianInput.trim()); }}>
          <FormField label="Buscar ID, tema o responsable" type="search" name="activity-search" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} />
          <FormField label="Fecha" type="date" name="activity-date-filter" value={activityDateInput} onChange={(event) => setActivityDateInput(event.target.value)} />
          <FormField label="Departamento" name="activity-department-filter" value={departmentInput} onChange={(event) => setDepartmentInput(event.target.value)} />
          <div className="field"><label htmlFor="activity-project-filter" className="field-label">Proyecto</label><select id="activity-project-filter" className="field-control" value={projectFilterInput} onChange={(event) => setProjectFilterInput(event.target.value)}><option value="">Todos los proyectos</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.code ? `${project.code} · ` : ""}{project.name}</option>)}</select></div>
          <FormField label="Técnico" name="activity-technician-filter" value={technicianInput} onChange={(event) => setTechnicianInput(event.target.value)} />
          <div className="field"><label htmlFor="activity-filter-status" className="field-label">Estado</label><select id="activity-filter-status" className="field-control" value={filterStatus} onChange={(event) => { setFilterStatus(event.target.value as typeof filterStatus); setPage(1); }}><option value="all">Todos</option><option value="active">Publicadas</option><option value="inactive">Anuladas</option></select></div>
          <div className="registry-row-actions"><Button type="submit" variant="secondary">Aplicar filtros</Button><Button type="button" variant="secondary" onClick={() => { setSearchInput(""); setSearch(""); setActivityDateInput(""); setActivityDateFilter(""); setDepartmentInput(""); setDepartmentFilter(""); setProjectFilterInput(""); setProjectFilter(""); setTechnicianInput(""); setTechnicianFilter(""); setFilterStatus("all"); setPage(1); }}>Limpiar</Button></div>
        </form>
        <DataTable caption={`Actividades autorizadas de ${user.area}`} columns={columns} rows={items} rowKey={(activity) => activity.id} emptyMessage={loading ? "Cargando actividades…" : "No hay actividades que coincidan. Puedes crear un borrador arriba."} />
        {total > 20 ? <div className="registry-pagination"><Button variant="secondary" disabled={page === 1} onClick={() => setPage((value) => value - 1)}>Anterior</Button><span>Página {page} de {Math.ceil(total / 20)}</span><Button variant="secondary" disabled={page * 20 >= total} onClick={() => setPage((value) => value + 1)}>Siguiente</Button></div> : null}
      </section> : null}

      {mode === "consult" && selected && !showForm ? <section ref={activityDetailRef} className="panel activity-detail-panel" aria-labelledby="activity-detail-title" tabIndex={-1}><div className="registry-list-heading"><div><Link className="button button-secondary" href="/actividades">← Volver a actividades</Link><p className="eyebrow">{selected.activityCode}</p><h2 id="activity-detail-title" className="panel-heading">{selected.topic || selected.leadTechnician} · {selected.activityDate.slice(0, 10)}</h2><p className="panel-description">{selected.project.name} · {selected.status === "draft" ? "Borrador" : selected.status === "active" ? "Publicada" : "Anulada"}</p></div><div className="registry-row-actions">{selected.status !== "cancelled" && canEditActivity(selected, user.id, admin) ? <><Button variant="secondary" onClick={() => void editActivity()}>Editar</Button><Link className="button button-secondary" href={`/evidencias/create?activity=${encodeURIComponent(selected.id)}`}>+ Evidencia</Link>{selected.rosterGroupId && user.area === "CADE" ? <Button variant="secondary" onClick={() => { setForm((current) => ({ ...current, rosterGroupId: selected.rosterGroupId ?? "" })); setRosterPersonIds([]); setRosterDetails({}); setShowRosterAdd(true); }}>Agregar por lista</Button> : null}</> : null}{selected.status === "draft" && admin ? <Button onClick={() => void changeActivityStatus(selected, "active")}>Publicar</Button> : null}{selected.status !== "cancelled" && canEditActivity(selected, user.id, admin) ? <Button variant="secondary" onClick={() => setPending({ activity: selected })}>Eliminar</Button> : null}<Link className="button button-secondary" href={`/evidencias?activity=${encodeURIComponent(selected.id)}`}>Consultar evidencias</Link><Link className="button button-secondary" href={`/calidad?activityId=${encodeURIComponent(selected.id)}`}>Ver módulo de calidad</Link></div></div>
        <h3 className="panel-heading registry-subheading">Participaciones y asistencia</h3>
        {selected.status !== "cancelled" ? <form className="participation-add-form" onSubmit={addParticipation}><div className="field"><label htmlFor="participant-search" className="field-label">Buscar persona autorizada</label><input id="participant-search" className="field-control" type="search" maxLength={100} value={personSearch} onChange={(event) => setPersonSearch(event.target.value)} onBlur={() => { if (personSearch.trim()) setPersonQuery(personSearch.trim()); }} /></div><div className="field"><label htmlFor="participant-id" className="field-label">Persona</label><select id="participant-id" className="field-control" required value={participantId} onChange={(event) => setParticipantId(event.target.value)}><option value="">Selecciona una persona</option>{people.map((person) => <option key={person.id} value={person.id}>{person.personCode} · {person.firstNames} {person.lastNames}</option>)}</select></div>{admin ? <label className="assignment-option"><input type="checkbox" checked={duplicateConfirmed} onChange={(event) => setDuplicateConfirmed(event.target.checked)} /><span>Confirmar participación duplicada</span></label> : null}{duplicateConfirmed ? <FormField label="Motivo de la excepción" name="duplicate-reason" maxLength={500} required value={duplicateReason} onChange={(event) => setDuplicateReason(event.target.value)} /> : null}<Button type="submit" loading={saving} disabled={!participantId}>Agregar participante</Button></form> : null}
        {participations.length ? <div className="table-scroll-region" role="region" aria-label="Lista de participaciones; en móvil cada fila se muestra como una tarjeta." tabIndex={0}><table className="data-table"><caption className="sr-only">Participaciones y asistencia de {selected.activityCode}</caption><thead><tr><th scope="col">Persona</th><th scope="col">Documento</th><th scope="col">Asistió</th><th scope="col">Firma registrada</th><th scope="col">Estado</th><th scope="col">Acciones</th></tr></thead><tbody>{participations.map((participation) => <tr key={participation.id}><td data-label="Persona">{participation.person.firstNames} {participation.person.lastNames} <small className="block">{participation.person.personCode}</small></td><td data-label="Documento">{participation.person.nationalId ?? "—"}</td><td data-label="Asistió"><input aria-label={`Asistió: ${participation.person.firstNames} ${participation.person.lastNames}`} type="checkbox" checked={participation.attended} disabled={participation.status !== "active" || saving || !canEditActivity(selected, user.id, admin)} onChange={(event) => void updateAttendance(participation, "attended", event.target.checked)} /></td><td data-label="Firma registrada"><input aria-label={`Firma registrada: ${participation.person.firstNames} ${participation.person.lastNames}`} type="checkbox" checked={participation.signatureRecorded} disabled={participation.status !== "active" || saving || !canEditActivity(selected, user.id, admin)} onChange={(event) => void updateAttendance(participation, "signatureRecorded", event.target.checked)} /></td><td data-label="Estado"><span className="status-pill">{participation.status === "active" ? "Activa" : "Anulada"}{participation.duplicateConfirmed ? " · Duplicado autorizado" : ""}</span></td><td data-label="Acciones" data-action-cell="true"><div className="registry-row-actions"><Button variant="secondary" onClick={() => { setParticipationDetails(participation); setEditingParticipation(null); }}>Detalles</Button>{participation.status === "active" && selected.status !== "cancelled" && canEditActivity(selected, user.id, admin) ? <><Button variant="secondary" onClick={() => startParticipationEdit(participation)}>Editar</Button><Button variant="secondary" onClick={() => setPending({ participation })}>Eliminar</Button></> : null}</div></td></tr>)}</tbody></table></div> : <p className="registry-empty-state">Todavía no hay participaciones. Busca una persona autorizada arriba para agregarla.</p>}
        {showRosterAdd ? <section className="panel panel-subsection"><div className="registry-list-heading"><div><h4 className="panel-heading">Agregar participantes por lista</h4><p className="panel-description">Se muestran las personas del grupo asociado. Las personas ya registradas no se pueden volver a seleccionar.</p></div><Button type="button" variant="secondary" onClick={() => setShowRosterAdd(false)}>Cerrar lista</Button></div><FormField label="Buscar persona" name="activity-roster-search" type="search" value={rosterSearch} onChange={(event) => setRosterSearch(event.target.value)} />{rosterMembersLoading ? <p className="field-helper" role="status">Cargando integrantes del padrón…</p> : rosterMembersError ? <Notice tone="error" title="No se pudo cargar el padrón">{rosterMembersError}</Notice> : rosterMembers.length ? <div className="table-scroll-region" role="region" aria-label="Personas disponibles del grupo" tabIndex={0}><table className="data-table"><thead><tr><th scope="col">Persona</th><th scope="col">DNI</th><th scope="col">Observaciones</th><th scope="col">Firma</th><th scope="col">Seleccionar</th></tr></thead><tbody>{rosterMembers.filter((member) => `${member.memberName ?? ""} ${member.person.personCode} ${member.person.firstNames} ${member.person.lastNames} ${member.person.nationalId ?? ""}`.toLocaleLowerCase("es").includes(rosterSearch.trim().toLocaleLowerCase("es"))).map((member) => { const personId = member.person.id; const alreadyRegistered = participations.some((participation) => participation.personId === personId && participation.status === "active"); const details = rosterDetails[personId] ?? { observations: "", signatureRecorded: true }; return <tr key={personId}><th scope="row">{member.memberName || `${member.person.firstNames} ${member.person.lastNames}`}</th><td data-label="DNI">{member.person.nationalId ?? "—"}</td><td data-label="Observaciones" data-action-cell="true"><Button type="button" variant="secondary" disabled={alreadyRegistered} onClick={() => setObservationPersonId(personId)}>{details.observations ? "Editar" : "Agregar"}</Button></td><td data-label="Firma"><select className="field-control" aria-label={`Firma registrada: ${member.person.firstNames} ${member.person.lastNames}`} value={String(details.signatureRecorded)} disabled={alreadyRegistered} onChange={(event) => setRosterDetails((current) => ({ ...current, [personId]: { ...details, signatureRecorded: event.target.value === "true" } }))}><option value="true">Sí</option><option value="false">No</option></select></td><td data-label="Seleccionar"><input type="checkbox" aria-label={`Seleccionar ${member.person.firstNames} ${member.person.lastNames}`} checked={rosterPersonIds.includes(personId)} disabled={alreadyRegistered || !rosterPersonIds.includes(personId) && rosterPersonIds.length >= 1000} onChange={(event) => setRosterPersonIds((current) => event.target.checked ? [...current, personId] : current.filter((id) => id !== personId))} /></td></tr>; })}</tbody></table></div> : <Notice tone="info" title="Grupo sin integrantes">No hay integrantes disponibles en el padrón de esta organización.</Notice>}<div className="action-row"><Button type="button" loading={saving} disabled={!rosterPersonIds.length || rosterMembersLoading} onClick={() => void addRosterParticipations()}>Agregar {rosterPersonIds.length} participante{rosterPersonIds.length === 1 ? "" : "s"}</Button><Button type="button" variant="secondary" onClick={() => setShowRosterAdd(false)}>Cancelar</Button></div></section> : null}
        {participationDetails ? <section className="panel panel-subsection"><div className="registry-list-heading"><div><h4 className="panel-heading">Detalles de participación · {participationDetails.participationCode}</h4><p className="panel-description">{participationDetails.person.firstNames} {participationDetails.person.lastNames}</p></div><Button variant="secondary" onClick={() => setParticipationDetails(null)}>Cerrar detalles</Button></div><dl className="report-detail-list"><dt>Actividad</dt><dd>{selected.activityCode}</dd><dt>Fecha de sesión</dt><dd>{participationDetails.participationDate.slice(0, 10)}</dd><dt>Asistencia</dt><dd>{participationDetails.attended ? "Asistió" : "No asistió"}</dd><dt>Firma registrada</dt><dd>{participationDetails.signatureRecorded ? "Sí" : "No"}</dd><dt>Organización en ese momento</dt><dd>{participationDetails.organization || "—"}</dd><dt>Cargo / rol en ese momento</dt><dd>{participationDetails.jobRole || "—"}</dd><dt>Registro duplicado confirmado</dt><dd>{participationDetails.duplicateConfirmed ? "Sí" : "No"}</dd><dt>Estado</dt><dd>{participationDetails.status === "active" ? "Activa" : "Anulada"}</dd><dt>Observaciones</dt><dd>{participationDetails.observations || "Sin observaciones"}</dd></dl></section> : null}
        {editingParticipation ? <section className="panel panel-subsection"><h4 className="panel-heading">Editar participación · {editingParticipation.participationCode}</h4><p className="panel-description">Fecha de sesión: {editingParticipation.participationDate.slice(0, 10)}. La fecha corresponde a la actividad.</p><form className="registry-form" onSubmit={saveParticipationEdit}><div className="registry-form-grid"><FormField label="Organización en ese momento" name="participation-organization" maxLength={255} value={participationForm.organization} onChange={(event) => setParticipationForm((current) => ({ ...current, organization: event.target.value }))} /><FormField label="Cargo / rol en ese momento" name="participation-job-role" maxLength={255} value={participationForm.jobRole} onChange={(event) => setParticipationForm((current) => ({ ...current, jobRole: event.target.value }))} /><label className="field registry-form-wide"><span className="field-label">Observaciones</span><textarea className="field-control field-textarea" maxLength={10000} value={participationForm.observations} onChange={(event) => setParticipationForm((current) => ({ ...current, observations: event.target.value }))} /></label></div><div className="action-row"><Button type="submit" loading={saving}>Guardar cambios</Button><Button type="button" variant="secondary" onClick={() => setEditingParticipation(null)}>Cancelar</Button></div></form></section> : null}
      </section> : null}

      <ParticipantObservationDialog
        open={observationPersonId !== null}
        personName={rosterMembers.find((member) => member.person.id === observationPersonId)?.memberName || [rosterMembers.find((member) => member.person.id === observationPersonId)?.person.firstNames, rosterMembers.find((member) => member.person.id === observationPersonId)?.person.lastNames].filter(Boolean).join(" ")}
        value={observationPersonId ? rosterDetails[observationPersonId]?.observations ?? "" : ""}
        onCancel={() => setObservationPersonId(null)}
        onSave={(observations) => {
          if (observationPersonId) setRosterDetails((current) => ({ ...current, [observationPersonId]: { ...(current[observationPersonId] ?? { signatureRecorded: true }), observations } }));
          setObservationPersonId(null);
        }}
      />
      <IndicatorSelectionDialog open={indicatorPickerOpen} indicators={indicators.filter((item) => !item.projectId || item.projectId === form.projectId)} value={form.indicatorIds} onCancel={() => setIndicatorPickerOpen(false)} onSave={(indicatorIds) => { setForm((current) => ({ ...current, indicatorIds })); setIndicatorPickerOpen(false); }} />
      <MissingFieldsDialog fields={missingActivityFields} onClose={() => setMissingActivityFields([])} />
      <NewRosterParticipantDialog open={newRosterPersonOpen} loading={saving} onCancel={() => setNewRosterPersonOpen(false)} onSave={(input) => void addNewRosterPerson(input)} />
      <ConfirmationDialog open={Boolean(pending?.activity)} title="Eliminar actividad" description="Se anulará para mantener su trazabilidad junto con las participaciones. Dejará de incluirse en los consolidados." confirmLabel="Eliminar actividad" destructive onConfirm={() => pending?.activity && void changeActivityStatus(pending.activity, "cancelled")} onCancel={() => setPending(null)} />
      <ConfirmationDialog open={Boolean(pending?.participation)} title="Eliminar participación" description="Se anulará para conservar el historial, y dejará de contar como participación activa ni como asistencia." confirmLabel="Eliminar participación" destructive onConfirm={() => void cancelParticipation()} onCancel={() => setPending(null)} />
    </div>
  );
}

function ParticipantObservationDialog({ open, personName, value, onSave, onCancel }: { open: boolean; personName: string; value: string; onSave: (value: string) => void; onCancel: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [draft, setDraft] = useState(value);
  useEffect(() => {
    setDraft(value);
    const dialog = dialogRef.current;
    if (open && dialog && !dialog.open) dialog.showModal();
    if (!open && dialog?.open) dialog.close();
  }, [open, value]);
  return <dialog ref={dialogRef} className="confirmation-dialog" aria-labelledby={titleId} onCancel={(event) => { event.preventDefault(); onCancel(); }} onClick={(event) => { if (event.target === event.currentTarget) onCancel(); }}>
    <h2 id={titleId} className="panel-heading">Observaciones del participante</h2>
    <p className="page-description">{personName}</p>
    <label className="field"><span className="field-label">Observación</span><textarea className="field-control field-textarea" rows={5} maxLength={5000} value={draft} onChange={(event) => setDraft(event.target.value)} /></label>
    <div className="action-row"><Button type="button" variant="secondary" onClick={onCancel}>Cancelar</Button><Button type="button" onClick={() => onSave(draft.trim())}>Guardar</Button></div>
  </dialog>;
}

function IndicatorSelectionDialog({ open, indicators, value, onSave, onCancel }: { open: boolean; indicators: Indicator[]; value: string[]; onSave: (value: string[]) => void; onCancel: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [draft, setDraft] = useState(value);
  useEffect(() => {
    setDraft(value);
    const dialog = dialogRef.current;
    if (open && dialog && !dialog.open) dialog.showModal();
    if (!open && dialog?.open) dialog.close();
  }, [open, value]);
  return <dialog ref={dialogRef} className="confirmation-dialog" aria-labelledby={titleId} onCancel={(event) => { event.preventDefault(); onCancel(); }} onClick={(event) => { if (event.target === event.currentTarget) onCancel(); }}>
    <h2 id={titleId} className="panel-heading">Seleccionar indicadores</h2>
    <p className="page-description">Puedes relacionar varios indicadores con una misma actividad.</p>
    {indicators.length ? <div className="assignment-options">{indicators.map((indicator) => <label className="assignment-option" key={indicator.id}><input type="checkbox" checked={draft.includes(indicator.id)} onChange={(event) => setDraft((current) => event.target.checked ? [...new Set([...current, indicator.id])] : current.filter((id) => id !== indicator.id))} /><span>{indicator.name} · {indicator.unit}</span></label>)}</div> : <p className="registry-empty-state">No hay indicadores activos para este proyecto.</p>}
    <div className="action-row"><Button type="button" variant="secondary" onClick={onCancel}>Cancelar</Button><Button type="button" onClick={() => onSave(draft)}>Aplicar selección</Button></div>
  </dialog>;
}

function NewRosterParticipantDialog({ open, loading, onSave, onCancel }: { open: boolean; loading: boolean; onSave: (person: { firstNames: string; lastNames: string; nationalId: string }) => void; onCancel: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [firstNames, setFirstNames] = useState("");
  const [lastNames, setLastNames] = useState("");
  const [nationalId, setNationalId] = useState("");
  useEffect(() => {
    const dialog = dialogRef.current;
    if (open && dialog && !dialog.open) dialog.showModal();
    if (!open && dialog?.open) dialog.close();
    if (!open) { setFirstNames(""); setLastNames(""); setNationalId(""); }
  }, [open]);
  return <dialog ref={dialogRef} className="confirmation-dialog" aria-labelledby={titleId} onCancel={(event) => { event.preventDefault(); onCancel(); }} onClick={(event) => { if (event.target === event.currentTarget) onCancel(); }}>
    <h2 id={titleId} className="panel-heading">Agregar nuevo participante</h2>
    <p className="page-description">Se guardará la ficha con la organización seleccionada y se agregará a la actividad.</p>
    <form className="registry-form" onSubmit={(event) => { event.preventDefault(); onSave({ firstNames, lastNames, nationalId }); }}>
      <FormField label="Nombres" name="new-roster-first-names" maxLength={255} required value={firstNames} onChange={(event) => setFirstNames(event.target.value)} />
      <FormField label="Apellidos" name="new-roster-last-names" maxLength={255} required value={lastNames} onChange={(event) => setLastNames(event.target.value)} />
      <FormField label="DNI / documento (opcional)" name="new-roster-national-id" maxLength={40} value={nationalId} onChange={(event) => setNationalId(event.target.value)} />
      <div className="action-row"><Button type="button" variant="secondary" onClick={onCancel} disabled={loading}>Cancelar</Button><Button type="submit" loading={loading}>Guardar y agregar</Button></div>
    </form>
  </dialog>;
}

function MissingFieldsDialog({ fields, onClose }: { fields: string[]; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const open = fields.length > 0;
  useEffect(() => {
    const dialog = dialogRef.current;
    if (open && dialog && !dialog.open) dialog.showModal();
    if (!open && dialog?.open) dialog.close();
  }, [open]);
  return <dialog ref={dialogRef} className="confirmation-dialog" role="alertdialog" aria-labelledby={titleId} aria-describedby={descriptionId} onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <h2 id={titleId} className="panel-heading">Completa la información obligatoria</h2>
    <p id={descriptionId} className="page-description">Antes de continuar, revisa estos campos:</p>
    <ul>{fields.map((field) => <li key={field}>{field}</li>)}</ul>
    <div className="action-row"><Button type="button" onClick={onClose}>Entendido</Button></div>
  </dialog>;
}
