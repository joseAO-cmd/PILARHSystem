"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { ConfirmationDialog } from "@/components/ui/ConfirmationDialog";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { FormField } from "@/components/ui/FormField";
import { FormErrorDialog, isClientRequestError, useFormErrorDialog } from "@/components/ui/FormErrorDialog";
import { Notice } from "@/components/ui/Notice";
import { IndicatorSelectionDialog, MissingFieldsDialog, ParticipantObservationDialog } from "@/components/registry/ActivityDialogs";
import { AssignmentPicker } from "@/components/registry/AssignmentPicker";
import { ActivityFormFields, type ActivityForm } from "@/components/registry/ActivityFormFields";
import { RegistryAccessState, RegistryHeader, useRegistryAccess } from "@/components/registry/RegistryAccess";
import { activityRegistrationDraftKey, outsideRosterObservation, readActivityRegistrationDraft, rosterParticipantLimit, type ActivityRegistrationDraft, type RosterParticipantDetails } from "@/lib/activity-registration-draft";
import { formatIndicatorNames } from "@/lib/format-indicator-names";
import { extraRegistryApi, registryApi, type ActivityRow, type Evidence, type QualityIssue, type CatalogItem, type Indicator, type Participation, type Person, type PersonRow, type Project, type RosterGroupOption, type RosterParticipant, type RosterPerson } from "@/lib/registry-api";

type DraftPerson = Pick<Person, "id" | "personCode" | "firstNames" | "lastNames" | "nationalId">;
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

export function ActivitiesContent({ mode = "consult", detailId, participationView, participationId, registrationDraftId, newPersonId, extras = false }: { participationView?: string; participationId?: string; mode?: "register" | "consult" | "edit"; detailId?: string; registrationDraftId?: string; newPersonId?: string; extras?: boolean }) {
  const router = useRouter();
  const api = extras ? extraRegistryApi : registryApi;
  const activityBase = extras ? "/psdel/registro/actividades-extras" : "/actividades";
  const projectBase = extras ? "/psdel/registro/proyectos-extras" : "/proyectos";
  const personBase = extras ? "/psdel/registro/personas" : "/personas/create";
  const { status, user } = useRegistryAccess(false, extras ? "PSDEL" : "CADE");
  const admin = user?.role === "administrador";
  const [items, setItems] = useState<ActivityRow[]>([]);
  const [projects, setProjects] = useState<Array<Pick<Project, "id" | "name" | "code">>>([]);
  const [projectOptionsStatus, setProjectOptionsStatus] = useState<"loading" | "loaded" | "error">("loading");
  const [types, setTypes] = useState<CatalogItem[]>([]);
  const [modalities, setModalities] = useState<CatalogItem[]>([]);
  const [indicators, setIndicators] = useState<Indicator[]>([]);
  const [rosterGroups, setRosterGroups] = useState<RosterGroupOption[]>([]);
  const [rosterMembers, setRosterMembers] = useState<RosterParticipant[]>([]);
  const [rosterPersonIds, setRosterPersonIds] = useState<string[]>([]);
  const [rosterDetails, setRosterDetails] = useState<Record<string, RosterParticipantDetails>>({});
  const [observationPersonId, setObservationPersonId] = useState<string | null>(null);
  const [participationDetails, setParticipationDetails] = useState<Participation | null>(null);
  const [editingParticipation, setEditingParticipation] = useState<Participation | null>(null);
  const [participationForm, setParticipationForm] = useState({ organization: "", jobRole: "", observations: "", attended: true, signatureRecorded: false });
  const activityHref = detailId ? `${activityBase}/${encodeURIComponent(detailId)}` : activityBase;
  const [activityEvidence, setActivityEvidence] = useState<Evidence[] | null>(null);
  const [activityQuality, setActivityQuality] = useState<QualityIssue[] | null>(null);
  const [detailWarnings, setDetailWarnings] = useState<string[]>([]);
  const [additionalPeople, setAdditionalPeople] = useState<DraftPerson[]>([]);
  const rosterDraftKey = `dcm:${extras ? 'psdel-extra-activity' : 'activity'}-roster:${user?.id ?? ""}:${detailId ?? ""}`;
  const showRosterAdd = participationView === "lista";
  const [missingActivityFields, setMissingActivityFields] = useState<string[]>([]);
  const [newRegistrationPeople, setNewRegistrationPeople] = useState<RosterPerson[]>([]);
  const [restoringRegistrationDraft, setRestoringRegistrationDraft] = useState(Boolean(registrationDraftId));
  const [rosterSearch, setRosterSearch] = useState("");
  const [indicatorPickerOpen, setIndicatorPickerOpen] = useState(false);
  const [rosterMembersLoading, setRosterMembersLoading] = useState(false);
  const [rosterMembersError, setRosterMembersError] = useState<{ message: string; modal: boolean; dismissed: boolean } | null>(null);
  const [people, setPeople] = useState<PersonRow[]>([]);
  const [participations, setParticipations] = useState<Participation[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [filterOptions, setFilterOptions] = useState<{ departments: string[]; technicians: string[]; groups: { id: string; name: string }[] }>({ departments: [], technicians: [], groups: [] });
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
  const [groupInput, setGroupInput] = useState("");
  const [groupFilter, setGroupFilter] = useState("");
  const [technicianFilter, setTechnicianFilter] = useState("");
  const [form, setForm] = useState<ActivityForm>(blank);
  const [formStep, setFormStep] = useState(0);
  const activityFormRef = useRef<HTMLFormElement>(null);
  const firstInvalidActivityField = useRef<HTMLElement | null>(null);
  const activityStepRef = useRef<HTMLParagraphElement>(null);
  const previousFormStep = useRef(formStep);

  useEffect(() => {
    if (restoringRegistrationDraft || previousFormStep.current === formStep) return;
    previousFormStep.current = formStep;
    activityStepRef.current?.focus();
  }, [formStep, restoringRegistrationDraft]);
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
  const listRequest = useRef(0);
  const [listRevision, setListRevision] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { formErrorDialog, reportFormError } = useFormErrorDialog(setError);
  const [message, setMessage] = useState<string | null>(null);
  const [queryActivityHandled, setQueryActivityHandled] = useState(false);
  const [queryProjectHandled, setQueryProjectHandled] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);

  const selectedRosterGroup = rosterGroups.find((group) => group.id === form.rosterGroupId);
  const registrationMembers = useMemo(() => {
    const newRegistrationPersonIds = new Set(newRegistrationPeople.map(({ id }) => id));
    return [
      ...newRegistrationPeople.map((person) => ({ person, reportedAge: null })),
      ...rosterMembers.filter(({ person }) => !newRegistrationPersonIds.has(person.id)),
    ].sort((a, b) => a.person.firstNames.localeCompare(b.person.firstNames, "es-HN")
      || a.person.lastNames.localeCompare(b.person.lastNames, "es-HN"));
  }, [newRegistrationPeople, rosterMembers]);
  const observedPerson = observationPersonId
    ? registrationMembers.find(({ person }) => person.id === observationPersonId)?.person ?? additionalPeople.find(({ id }) => id === observationPersonId)
    : undefined;

  const load = useCallback(async () => {
    const request = ++listRequest.current;
    setLoading(true);
    try {
      const result = await api.activities(search, filterStatus, page, { activityDate: activityDateFilter, department: departmentFilter, projectId: projectFilter, technician: technicianFilter, groupId: groupFilter });
      if (request !== listRequest.current) return;
      setItems(result.items);
      setTotal(result.total);
      if (!result.items.length && page > 1) setPage(Math.max(1, Math.ceil(result.total / result.pageSize)));
      setError(null);
    } catch (cause) {
      if (request === listRequest.current) setError(cause instanceof Error ? cause.message : "No se pudieron cargar las actividades.");
    } finally {
      if (request === listRequest.current) setLoading(false);
    }
  }, [activityDateFilter, departmentFilter, filterStatus, groupFilter, page, projectFilter, search, technicianFilter]);

  useEffect(() => {
    if (status === "authenticated" && mode === "consult" && !detailId) void load();
  }, [detailId, listRevision, load, mode, status]);

  useEffect(() => {
    if (status !== "authenticated") return;
    let cancelled = false;
    setProjectOptionsStatus("loading");
    void api.projectOptions().then((options) => {
      if (cancelled) return;
      setProjects(options);
      setProjectOptionsStatus("loaded");
    }).catch(() => {
      if (cancelled) return;
      setProjectOptionsStatus("error");
    });
    return () => { cancelled = true; };
  }, [status, user?.id]);

  useEffect(() => {
    if (status === "authenticated") {
      if (mode === "register" && !registrationDraftId && !queryProjectHandled) {
        const requestedProject = new URLSearchParams(window.location.search).get("project");
        if (requestedProject) setForm((current) => ({ ...current, projectId: requestedProject }));
        setQueryProjectHandled(true);
      }
      void api.catalogs("activity_type").then((result) => setTypes(result.filter((item) => item.isActive))).catch(() => setTypes([]));
      void api.catalogs("modality").then((result) => setModalities(result.filter((item) => item.isActive))).catch(() => setModalities([]));
      void api.indicators().then((result) => setIndicators(result.items.filter((item) => item.isActive))).catch(() => setIndicators([]));
      void api.rosterGroups().then(setRosterGroups).catch(() => setRosterGroups([]));
    }
  }, [admin, mode, queryProjectHandled, registrationDraftId, status, user?.area]);

  useEffect(() => {
    if (mode !== "register") {
      setRosterPersonIds([]);
      setRosterDetails({});
      setRosterSearch("");
    }
    setRosterMembersError(null);
    setRosterMembers([]);
    if (!form.rosterGroupId || status !== "authenticated") { setRosterMembersLoading(false); return; }
    let cancelled = false;
    setRosterMembersLoading(true);
    void api.rosterParticipants(form.rosterGroupId)
      .then((result) => { if (!cancelled) setRosterMembers(result); })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setRosterMembersError({
            message: cause instanceof Error && cause.message ? cause.message : "No se pudo cargar la lista de integrantes.",
            modal: isClientRequestError(cause),
            dismissed: false,
          });
        }
      })
      .finally(() => { if (!cancelled) setRosterMembersLoading(false); });
    return () => { cancelled = true; };
  }, [form.rosterGroupId, mode, status, user?.area]);

  useEffect(() => {
    if (!registrationDraftId || status !== "authenticated" || !user?.id) return;
    let active = true;
    setRestoringRegistrationDraft(true);
    async function restoreDraft(userId: string, draftId: string) {
      try {
        const draft = readActivityRegistrationDraft(userId, draftId, extras);
        if (!draft) throw new Error("No se pudo recuperar el borrador de la actividad.");
        setForm(draft.form);
        setFormStep(1);
        setRosterSearch(draft.search);
        setRosterPersonIds(draft.personIds);
        setRosterDetails(draft.details);
        setNewRegistrationPeople(draft.newPeople);
        if (!newPersonId || draft.newPeople.some(({ id }) => id === newPersonId)) return;
        const person = await api.person(newPersonId);
        if (!active) return;
        const sameOrganization = person.organization?.toLocaleLowerCase("es") === draft.organization.toLocaleLowerCase("es");
        const allowedOrganization = extras
          ? person.extraOrganizationId === draft.form.rosterGroupId || person.extraOrganizationId == null
          : sameOrganization;
        if (person.createdById !== userId || person.status !== "active" || !allowedOrganization) {
          throw new Error("No se pudo agregar la nueva persona a la organización de esta actividad.");
        }
        const { id, personCode, firstNames, lastNames, nationalId, organization, birthDate } = person;
        setNewRegistrationPeople([{ id, personCode, firstNames, lastNames, nationalId, organization, birthDate }, ...draft.newPeople]);
        setRosterPersonIds([...new Set([...draft.personIds, id])]);
        setRosterDetails({ ...draft.details, [id]: { observations: outsideRosterObservation, signatureRecorded: true } });
        setRosterSearch("");
        setMessage("La persona se registró y quedó seleccionada para la actividad.");
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "No se pudo recuperar el borrador de la actividad.");
      } finally {
        if (active) setRestoringRegistrationDraft(false);
      }
    }
    void restoreDraft(user.id, registrationDraftId);
    return () => { active = false; };
  }, [api, extras, newPersonId, registrationDraftId, status, user?.area, user?.id]);

  useEffect(() => {
    if (!showRosterAdd || rosterMembersLoading || !form.rosterGroupId || !user) return;
    let active = true;
    try {
      const draft = JSON.parse(sessionStorage.getItem(rosterDraftKey) ?? "{}") as {
        ids?: string[]; details?: Record<string, RosterParticipantDetails>; people?: DraftPerson[];
      };
      const id = new URLSearchParams(window.location.search).get("persona");
      const people = draft.people ?? [];
      const ids = draft.ids ?? [];
      const details = draft.details ?? {};
      setRosterPersonIds(ids); setRosterDetails(details); setAdditionalPeople(people);
      if (id && !people.some((person) => person.id === id)) {
        void api.person(id).then((person) => {
          if (!active) return;
          const { id: personId, personCode, firstNames, lastNames, nationalId } = person;
          const nextPeople = [...people, { id: personId, personCode, firstNames, lastNames, nationalId }];
          const nextIds = [...new Set([...ids, id])];
          const nextDetails = { ...details, [id]: { observations: outsideRosterObservation, signatureRecorded: true } };
          setAdditionalPeople(nextPeople); setRosterPersonIds(nextIds); setRosterDetails(nextDetails);
          sessionStorage.setItem(rosterDraftKey, JSON.stringify({ ids: nextIds, details: nextDetails, people: nextPeople }));
        }).catch(() => { if (active) setError("No se pudo agregar la nueva persona al borrador."); });
      }
    } catch { sessionStorage.removeItem(rosterDraftKey); }
    return () => { active = false; };
  }, [form.rosterGroupId, rosterDraftKey, rosterMembersLoading, showRosterAdd, user]);

  function saveRosterDraft() {
    sessionStorage.setItem(rosterDraftKey, JSON.stringify({ ids: rosterPersonIds, details: rosterDetails, people: additionalPeople }));
  }

  function registerRosterPerson() {
    const organization = selectedRosterGroup?.opinionName?.trim() || selectedRosterGroup?.recordId.trim();
    if (!user || !organization || rosterPersonIds.length >= rosterParticipantLimit) return;
    try {
      const draftId = registrationDraftId && /^[0-9a-f]{32}$/.test(registrationDraftId)
        ? registrationDraftId
        : Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
      const draft: ActivityRegistrationDraft = { form, organization, personIds: rosterPersonIds, details: rosterDetails, newPeople: newRegistrationPeople, search: rosterSearch };
      sessionStorage.setItem(activityRegistrationDraftKey(user.id, draftId, extras), JSON.stringify(draft));
      router.push(extras ? `${personBase}?borrador=${draftId}` : `${personBase}?actividad=${draftId}`);
    } catch {
      setError("No se pudo conservar el borrador para registrar una persona. Los datos siguen en este formulario.");
    }
  }

  function clearRegistrationDraft() {
    if (!registrationDraftId || !user) return;
    try { sessionStorage.removeItem(activityRegistrationDraftKey(user.id, registrationDraftId, extras)); }
    catch { /* The browser may have disabled storage since opening the draft. */ }
  }

  function changeRegistrationRosterGroup(rosterGroupId: string) {
    if (rosterGroupId === form.rosterGroupId) return;
    setForm((current) => ({ ...current, rosterGroupId }));
    setRosterPersonIds([]);
    setRosterDetails({});
    setRosterSearch("");
    setNewRegistrationPeople([]);
  }

  useEffect(() => {
    if (detailId) setQueryActivityHandled(false);
  }, [detailId]);

  useEffect(() => {
    if (status !== "authenticated" || queryActivityHandled) return;
    const queryId = new URLSearchParams(window.location.search).get("activity");
    if (!detailId && queryId) { router.replace(`${activityBase}/${encodeURIComponent(queryId)}`); return; }
    setQueryActivityHandled(true);
    const requestedId = detailId;
    if (!requestedId) return;
    setDetailLoading(true);
    if (mode === "edit") {
      void api.activity(requestedId).then((activity) => {
        if (activity.status === "cancelled" || !canEditActivity(activity, user?.id, admin)) {
          setError("No tienes permiso para editar esta actividad.");
          return;
        }
        setEditing(activity);
        setForm(toForm(activity));
        setShowForm(true);
      }).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "No se pudo cargar la actividad para editar."))
        .finally(() => setDetailLoading(false));
      return;
    }
    void Promise.all([api.activity(requestedId), api.participations(requestedId)])
      .then(([activity, roster]) => { setSelected(activity); setParticipations(roster);
        if (participationView === "lista") setForm((current) => ({ ...current, rosterGroupId: activity.rosterGroupId ?? "" }));
        const participant = roster.find((row) => row.id === participationId);
        if (participant && participationView === "editar") startParticipationEdit(participant);
        if (participant && participationView === "detalle") setParticipationDetails(participant); })
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "No se pudo abrir la actividad solicitada."))
      .finally(() => setDetailLoading(false));
  }, [admin, detailId, mode, participationView, participationId, queryActivityHandled, router, status, user?.id]);

  useEffect(() => {
    if (mode !== "consult" || !selected || showForm) return;
    activityDetailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [mode, selected, showForm]);

  useEffect(() => {
    if (status !== "authenticated" || !personQuery) { setPeople([]); return; }
    let cancelled = false;
    void api.people(personQuery, "active", 1).then((result) => { if (!cancelled) setPeople(result.items); }).catch(() => { if (!cancelled) setPeople([]); });
    return () => { cancelled = true; };
  }, [personQuery, status]);

  useEffect(() => {
    if (status !== "authenticated" || mode !== "consult" || detailId) return;
    void api.activityFilterOptions().then(setFilterOptions).catch((cause: unknown) => {
      setError(cause instanceof Error ? cause.message : "No se pudieron cargar los filtros.");
    });
  }, [detailId, listRevision, mode, status]);

  async function saveActivity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(null); setMessage(null);
    const { assignedUserIds, fieldTechnicians, latitude, longitude, status: activityStatus, ...fields } = form;
    const rosterParticipants = rosterPersonIds.map((personId) => ({ personId, observations: rosterDetails[personId]?.observations ?? "", signatureRecorded: rosterDetails[personId]?.signatureRecorded ?? true }));
    const data = { ...fields, status: activityStatus, rosterGroupId: form.rosterGroupId || null, fieldTechnicians: fieldTechnicians.split(",").map((name) => name.trim()).filter(Boolean), latitude: latitude || undefined, longitude: longitude || undefined, ...(admin ? { assignedUserIds } : {}), ...(!editing ? { rosterParticipants } : {}) };
    try {
      const saved = editing ? await api.updateActivity(editing.id, data) : await api.createActivity(data);
      clearRegistrationDraft();
      setEditing(null); setShowForm(false); setForm(blank); setSelected(saved);
      setMessage(editing ? "Se guardaron los cambios." : activityStatus === "active" ? `La actividad se registró y publicó con ${rosterParticipants.length} participante${rosterParticipants.length === 1 ? "" : "s"}.` : `La actividad se registró como borrador con ${rosterParticipants.length} participante${rosterParticipants.length === 1 ? "" : "s"}. Puedes publicarla cuando esté lista.`);
      if (mode === "edit" || mode === "register") { router.push(`${activityBase}/${encodeURIComponent(saved.id)}`); return; }
      await Promise.all([load(), refreshParticipations(saved.id)]);
    } catch (cause) { reportFormError(cause, "No se pudo guardar la actividad."); }
    finally { setSaving(false); }
  }

  async function refreshParticipations(activityId: string) {
    try { setParticipations(await api.participations(activityId)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo cargar la lista de participación."); }
  }

  async function publishActivity(activity: ActivityRow) {
    setSaving(true); setError(null); setMessage(null);
    try {
      setSelected(await api.setActivityStatus(activity.id, "active"));
      setMessage("La actividad se publicó.");
    } catch (cause) { reportFormError(cause, "No se pudo publicar la actividad."); }
    finally { setSaving(false); }
  }

  async function removeActivity(activity: ActivityRow) {
    if (saving) return;
    setPending(null); setSaving(true); setError(null); setMessage(null);
    try {
      await api.removeActivity(activity.id);
      if (detailId) {
        setSelected(null);
        setParticipations([]);
        setActivityEvidence(null);
        setActivityQuality(null);
        router.replace(activityBase);
        return;
      }
      listRequest.current += 1;
      setItems((current) => current.filter(({ id }) => id !== activity.id));
      setListRevision((current) => current + 1);
      setMessage("La actividad se eliminó.");
    } catch (cause) { reportFormError(cause, "No se pudo eliminar la actividad."); }
    finally { setSaving(false); }
  }

  useEffect(() => {
    if (extras || status !== "authenticated" || !detailId || participationView || mode !== "consult") return;
    let active = true;
    setActivityEvidence(null); setActivityQuality(null); setDetailWarnings([]);
    void api.evidences(detailId, false)
      .then((rows) => { if (active) setActivityEvidence(rows); })
      .catch(() => { if (active) setDetailWarnings((current) => [...current, "No se pudieron consultar las evidencias."]); });
    void api.quality({ activityId: detailId })
      .then((result) => { if (active) setActivityQuality(result.items); })
      .catch(() => { if (active) setDetailWarnings((current) => [...current, "No se pudo consultar la calidad del registro."]); });
    return () => { active = false; };
  }, [api, detailId, extras, mode, participationView, status]);

  async function addParticipation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selected || !participantId) return;
    setSaving(true); setError(null); setMessage(null);
    try {
      await api.createParticipation(selected.id, { personId: participantId, participationDate: selected.activityDate.slice(0, 10), duplicateConfirmed, duplicateReason });
      setParticipantId(""); setDuplicateConfirmed(false); setDuplicateReason(""); setPersonQuery(""); setPersonSearch("");
      setMessage("Se agregó la persona a la lista de participación."); router.push(activityHref);
    } catch (cause) { reportFormError(cause, "No se pudo registrar la participación."); }
    finally { setSaving(false); }
  }

  async function updateAttendance(participation: Participation, field: "attended" | "signatureRecorded", value: boolean) {
    if (!selected) return;
    setSaving(true); setError(null);
    try { await api.updateParticipation(selected.id, participation.id, { [field]: value }); await refreshParticipations(selected.id); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo actualizar la asistencia."); }
    finally { setSaving(false); }
  }

  function startParticipationEdit(participation: Participation) {
    setEditingParticipation(participation);
    setParticipationForm({ organization: participation.organization ?? "", jobRole: participation.jobRole ?? "", observations: participation.observations ?? "", attended: participation.attended, signatureRecorded: participation.signatureRecorded });
    setParticipationDetails(null);
  }

  async function saveParticipationEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || !editingParticipation) return;
    setSaving(true); setError(null);
    try {
      await api.updateParticipation(selected.id, editingParticipation.id, participationForm);
      await refreshParticipations(selected.id);
      setEditingParticipation(null);
      router.push(activityHref);
    } catch (cause) { reportFormError(cause, "No se pudo actualizar la participación."); }
    finally { setSaving(false); }
  }

  async function addRosterParticipations() {
    if (!selected || !rosterPersonIds.length) return;
    setSaving(true); setError(null);
    try {
      const selectedPeople = rosterPersonIds;
      await api.addRosterParticipations(selected.id, selectedPeople.map((personId) => ({ personId, observations: rosterDetails[personId]?.observations ?? "", signatureRecorded: rosterDetails[personId]?.signatureRecorded ?? true })));
      setRosterPersonIds([]); setRosterDetails({}); sessionStorage.removeItem(rosterDraftKey); router.push(activityHref);
      await refreshParticipations(selected.id);
      setMessage(`${selectedPeople.length} participante${selectedPeople.length === 1 ? "" : "s"} agregado${selectedPeople.length === 1 ? "" : "s"} desde la lista.`);
    } catch (cause) { reportFormError(cause, "No se pudieron agregar las personas seleccionadas."); }
    finally { setSaving(false); }
  }

  async function cancelParticipation() {
    if (!pending?.participation || !selected) return;
    const participation = pending.participation; setPending(null); setSaving(true); setError(null);
    try { await api.cancelParticipation(selected.id, participation.id); setMessage("La participación se anuló; su historial quedó conservado."); await refreshParticipations(selected.id); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo anular la participación."); }
    finally { setSaving(false); }
  }

  function nextActivityStep() {
    const currentForm = activityFormRef.current;
    if (!currentForm) return;
    const invalidFields = Array.from(currentForm.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("[required]"))
      .filter((field) => !field.disabled && !field.validity.valid);
    if (invalidFields.length) {
      firstInvalidActivityField.current = invalidFields[0];
      const labels = invalidFields.map((field) => field.labels?.[0]?.textContent?.replace("*", "").trim() || field.name || "Campo requerido");
      setMissingActivityFields([...new Set(labels)]);
      return;
    }
    setFormStep((step) => Math.min(1, step + 1));
  }

  const columns: DataTableColumn<ActivityRow>[] = [
    { key: "activityDate", header: "Fecha", render: (activity) => activity.activityDate.slice(0, 10) },
    { key: "project", header: "Proyecto", render: (activity) => activity.project.name },
    { key: "fieldTechnicians", header: "Técnicos de campo", render: (activity) => activity.fieldTechnicians.join(", ") || "—" },
    { key: "rosterGroup", header: "Organización", render: ({ rosterGroup }) => rosterGroup?.opinionName || rosterGroup?.recordId || "—" },
    { key: "activityIndicators", header: "Indicadores", render: (activity) => formatIndicatorNames(activity.activityIndicators.map(({ indicator }) => indicator.name)) },
    { id: "actions", key: "id", header: "Acciones", render: (activity) => <div className="registry-row-actions"><Link className="button button-secondary" href={`${activityBase}/${encodeURIComponent(activity.id)}`}>Ver</Link>{activity.status !== "cancelled" && canEditActivity(activity, user?.id, admin) ? <Link className="button button-secondary" href={`${activityBase}/${encodeURIComponent(activity.id)}/edit`}>Editar</Link> : null}{canEditActivity(activity, user?.id, admin) ? <Button variant="secondary" disabled={saving} onClick={() => setPending({ activity })}>Eliminar</Button> : null}</div> },
  ];

  if (status !== "authenticated" || !user) return <RegistryAccessState status={status} />;
  return (
    <div className="registry-workspace">
      <RegistryHeader eyebrow={mode === "register" ? "Registro · actividades" : detailId ? "Consulta · actividad" : "Consultar · actividades"} title={mode === "edit" ? "Editar actividad" : mode === "register" ? "Registrar actividad" : detailId ? "Ficha de actividad" : extras ? "Actividades en proyectos extras" : "Actividades"} description={mode === "register" ? "Completa los datos, selecciona una organización y marca a las personas que participarán." : detailId ? "Consulta los datos y participaciones de esta actividad." : "Consulta las actividades autorizadas, revisa sus detalles y administra su estado."} area={user.area} />
      {formErrorDialog}
      <FormErrorDialog
        message={(mode === "register" && formStep === 1 || showRosterAdd) && rosterMembersError?.modal && !rosterMembersError.dismissed ? rosterMembersError.message : null}
        onClose={() => setRosterMembersError((current) => current && { ...current, dismissed: true })}
      />
      {error ? <Notice tone="error" title="No se pudo completar la operación" announce>{error}</Notice> : null}
      {detailId && detailLoading ? <Notice title="Cargando actividad" announce>Estamos cargando la ficha y las participaciones autorizadas.</Notice> : null}
      {message ? <Notice tone="success" title="Cambio guardado" announce>{message}</Notice> : null}
      {projectOptionsStatus === "error" ? <Notice tone="error" title="No se pudieron cargar los proyectos" announce>Recarga la página para volver a consultar los proyectos activos.</Notice> : null}
      {projectOptionsStatus === "loaded" && projects.length === 0 ? <Notice tone="warning" title="No hay proyectos activos">Puedes <Link href={`${projectBase}/create`}>registrar un proyecto</Link> para usarlo en esta actividad.</Notice> : null}
      {restoringRegistrationDraft ? <Notice title="Recuperando el borrador" announce>Estamos recuperando los datos de la actividad y su lista de personas.</Notice> : null}
      {showForm && !restoringRegistrationDraft ? <section className="panel activity-form-panel" aria-labelledby="activity-form-title"><h2 id="activity-form-title" className="panel-heading activity-form-title">{editing ? `Editar ${editing.activityCode}` : "Registrar actividad"}</h2>{mode !== "edit" ? <><ol className="activity-stepper" aria-label="Pasos para registrar una actividad">{["Información de la actividad", "Selección de personas"].map((title, index) => <li key={title} aria-current={formStep === index ? "step" : undefined} className={formStep === index ? "is-current" : formStep > index ? "is-complete" : ""}><span className="activity-step-number">{index + 1}</span><span>{title}</span></li>)}</ol><p ref={activityStepRef} className="panel-description activity-current-step" tabIndex={-1}>Paso {formStep + 1} de 2 · { ["Información de la actividad", "Selección de personas"][formStep] }</p></> : null}<form ref={activityFormRef} className="registry-form" onSubmit={saveActivity}>
        <div className="registry-form-grid">
          {formStep === 0 ? <ActivityFormFields
            form={form} setForm={setForm} projects={projects} types={types} modalities={modalities}
            indicators={indicators} rosterGroups={rosterGroups} showRoster editing={editing}
            onRosterGroupChange={changeRegistrationRosterGroup}
            openIndicatorPicker={() => setIndicatorPickerOpen(true)}
          /> : null}
          {formStep === 1 ? <>
          {!editing && form.rosterGroupId ? <div className="registry-form-wide"><div className="roster-member-picker">
            <div className="registry-list-heading"><div><h3 className="panel-heading">Selección de personas</h3><p className="panel-description" aria-live="polite">{rosterPersonIds.length} personas seleccionadas de {registrationMembers.length}.</p></div><div className="registry-row-actions"><Button type="button" variant="secondary" disabled={!selectedRosterGroup || rosterPersonIds.length >= rosterParticipantLimit} onClick={registerRosterPerson}>Agregar nuevo participante</Button><Button type="button" variant="secondary" disabled={rosterMembersLoading || registrationMembers.length === 0 || registrationMembers.length > rosterParticipantLimit} onClick={() => setRosterPersonIds(registrationMembers.map((item) => item.person.id))}>Seleccionar todas</Button><Button type="button" variant="secondary" disabled={rosterPersonIds.length === 0} onClick={() => setRosterPersonIds([])}>Limpiar selección</Button></div></div>
            <FormField label="Buscar persona" name="activity-roster-search" type="search" value={rosterSearch} onChange={(event) => setRosterSearch(event.target.value)} />
            {rosterMembersError && !rosterMembersError.modal ? <Notice tone="error" title="No se pudo cargar la organización" announce>{rosterMembersError.message}</Notice> : null}
            {rosterMembersLoading ? <p className="field-helper" role="status">Cargando integrantes…</p> : null}
            {registrationMembers.length ? <div className="table-scroll-region" role="region" aria-label="Lista de personas de la organización" tabIndex={0}><table className="data-table"><caption className="sr-only">Personas integrantes de la organización seleccionada</caption><thead><tr><th scope="col">Nombre</th><th scope="col">DNI</th><th scope="col">Organización</th><th scope="col">Edad</th><th scope="col">Observaciones</th><th scope="col">Firma</th><th scope="col">Seleccionar</th></tr></thead><tbody>{registrationMembers.filter((item) => `${item.person.personCode} ${item.person.firstNames} ${item.person.lastNames} ${item.person.nationalId ?? ""}`.toLocaleLowerCase("es").includes(rosterSearch.trim().toLocaleLowerCase("es"))).map((item) => { const personId = item.person.id; const details = rosterDetails[personId] ?? { observations: "", signatureRecorded: true }; return <tr key={personId}><th scope="row">{item.person.firstNames} {item.person.lastNames}</th><td data-label="DNI">{item.person.nationalId ?? "—"}</td><td data-label="Organización">{item.person.organization ?? selectedRosterGroup?.opinionName ?? selectedRosterGroup?.recordId ?? "—"}</td><td data-label="Edad">{reportedAge(item.person.birthDate, item.reportedAge)}</td><td data-label="Observaciones" data-action-cell="true"><Button type="button" variant="secondary" onClick={() => setObservationPersonId(personId)}>{details.observations ? "Editar" : "Agregar"}</Button></td><td data-label="Firma"><select className="field-control" aria-label={`Firma registrada: ${item.person.firstNames} ${item.person.lastNames}`} value={String(details.signatureRecorded)} onChange={(event) => setRosterDetails((current) => ({ ...current, [personId]: { ...details, signatureRecorded: event.target.value === "true" } }))}><option value="true">Sí</option><option value="false">No</option></select></td><td data-label="Seleccionar"><label className="activity-person-toggle"><input type="checkbox" aria-label={`Seleccionar ${item.person.firstNames} ${item.person.lastNames}`} checked={rosterPersonIds.includes(personId)} disabled={!rosterPersonIds.includes(personId) && rosterPersonIds.length >= rosterParticipantLimit} onChange={(event) => setRosterPersonIds((current) => event.target.checked ? [...current, personId] : current.filter((id) => id !== personId))} /></label></td></tr>; })}</tbody></table></div> : !rosterMembersError && !rosterMembersLoading ? <p className="registry-empty-state">Esta organización no tiene personas registradas.</p> : null}
          </div></div> : null}
          {admin ? <div className="registry-form-wide"><AssignmentPicker loadUsers={api.assignableUsers} enabled={admin} value={form.assignedUserIds} onChange={(assignedUserIds) => setForm({ ...form, assignedUserIds })} /></div> : null}
          <div className="registry-form-wide"><Notice title="Registro completo">La actividad y las personas seleccionadas se guardarán juntas. Luego podrás revisar asistencia y publicar cuando esté lista.</Notice></div>
          </> : null}
        </div>
        <div className="action-row">
          {formStep > 0 ? <Button type="button" variant="secondary" onClick={() => setFormStep(0)}>Volver</Button> : null}
          {/* Give each action its own button so advancing cannot trigger the submit button's default action. */}
          {formStep === 0 && mode !== "edit" ? (
            <Button key="next-step" type="button" onClick={nextActivityStep}>Siguiente: seleccionar personas</Button>
          ) : (
            <Button key="save-activity" type="submit" loading={saving}>{editing ? "Guardar cambios" : "Registrar actividad"}</Button>
          )}
          <Button type="button" variant="secondary" onClick={() => { if (mode === "edit") router.push(`${activityBase}/${encodeURIComponent(detailId ?? "")}`); else if (mode === "register") { clearRegistrationDraft(); router.push(activityBase); } else { setShowForm(false); setEditing(null); setForm(blank); setFormStep(0); } }}>Cancelar</Button>
        </div>
      </form></section> : null}

    {mode === "consult" && !detailId ? <section className="panel" aria-labelledby="activity-list-title"><div className="registry-list-heading"><div><h2 id="activity-list-title" className="panel-heading">Actividades autorizadas de {user.area}</h2><p className="panel-description">{total} actividad{total === 1 ? "" : "es"}</p></div><div className="registry-row-actions">{!showForm ? <Link className="button button-secondary" href={`${activityBase}/create`}>Nueva actividad</Link> : null}<Button variant="secondary" onClick={() => void load()} loading={loading}>Actualizar</Button></div></div>
        <form className="registry-filters registry-list-filters" onSubmit={(event) => { event.preventDefault(); setPage(1); setSearch(searchInput.trim()); setActivityDateFilter(activityDateInput); setDepartmentFilter(departmentInput.trim()); setProjectFilter(projectFilterInput); setTechnicianFilter(technicianInput.trim()); setGroupFilter(groupInput); }}>
          <FormField label="Buscar ID, tema o responsable" type="search" name="activity-search" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} />
          <FormField label="Fecha" type="date" name="activity-date-filter" value={activityDateInput} onChange={(event) => setActivityDateInput(event.target.value)} />
          <div className="field"><label className="field-label" htmlFor="activity-department-filter">Departamento</label><select className="field-control" id="activity-department-filter" value={departmentInput} onChange={(event) => setDepartmentInput(event.target.value)}><option value="">Todos</option>{filterOptions.departments.map((option) => <option key={option}>{option}</option>)}</select></div>
          <div className="field"><label htmlFor="activity-project-filter" className="field-label">Proyecto</label><select id="activity-project-filter" className="field-control" value={projectFilterInput} onChange={(event) => setProjectFilterInput(event.target.value)}><option value="">Todos los proyectos</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.code ? `${project.code} · ` : ""}{project.name}</option>)}</select></div>
          <div className="field"><label className="field-label" htmlFor="activity-technician-filter">Técnico de campo</label><select className="field-control" id="activity-technician-filter" value={technicianInput} onChange={(event) => setTechnicianInput(event.target.value)}><option value="">Todos</option>{filterOptions.technicians.map((option) => <option key={option}>{option}</option>)}</select></div>
          <div className="field"><label htmlFor="activity-filter-status" className="field-label">Estado</label><select id="activity-filter-status" className="field-control" value={filterStatus} onChange={(event) => { setFilterStatus(event.target.value as typeof filterStatus); setPage(1); }}><option value="all">Todos</option><option value="active">Publicadas</option><option value="inactive">{extras ? "Borradores" : "Anuladas"}</option></select></div>
          <div className="field"><label className="field-label" htmlFor="activity-group-filter">Grupo</label><select className="field-control" id="activity-group-filter" value={groupInput} onChange={(event) => setGroupInput(event.target.value)}><option value="">Todos</option>{filterOptions.groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}</select></div>
          <div className="registry-row-actions"><Button type="submit" variant="secondary">Aplicar filtros</Button><Button type="button" variant="secondary" onClick={() => { setSearchInput(""); setSearch(""); setActivityDateInput(""); setActivityDateFilter(""); setDepartmentInput(""); setDepartmentFilter(""); setProjectFilterInput(""); setProjectFilter(""); setTechnicianInput(""); setTechnicianFilter(""); setGroupInput(""); setGroupFilter(""); setFilterStatus("all"); setPage(1); }}>Limpiar</Button></div>
        </form>
        <DataTable className="activities-table" caption={`Actividades autorizadas de ${user.area}`} columns={columns} rows={items} rowKey={(activity) => activity.id} emptyMessage={loading ? "Cargando actividades…" : "No hay actividades que coincidan. Puedes crear un borrador arriba."} />
        {total > 20 ? <div className="registry-pagination"><Button variant="secondary" disabled={page === 1} onClick={() => setPage((value) => value - 1)}>Anterior</Button><span>Página {page} de {Math.ceil(total / 20)}</span><Button variant="secondary" disabled={page * 20 >= total} onClick={() => setPage((value) => value + 1)}>Siguiente</Button></div> : null}
      </section> : null}

      {mode === "consult" && detailId && selected && !showForm && !participationView ? <section ref={activityDetailRef} className="panel activity-detail-panel" aria-labelledby="activity-detail-title" tabIndex={-1}><div className="registry-list-heading"><div><Link className="button button-secondary" href={activityBase}>← Volver a actividades</Link><p className="eyebrow">{selected.activityCode}</p><h2 id="activity-detail-title" className="panel-heading">{selected.topic || selected.leadTechnician}</h2><p className="panel-description">{selected.project.name} · {selected.status === "draft" ? "Borrador" : selected.status === "active" ? "Publicada" : "Anulada"}</p></div><div className="registry-row-actions">{selected.status !== "cancelled" && canEditActivity(selected, user.id, admin) ? <><Link className="button button-secondary" href={`${activityBase}/${encodeURIComponent(selected.id)}/edit`}>Editar</Link>{!extras ? <Link className="button button-secondary" href={`/evidencias/create?origen=actividad&activity=${encodeURIComponent(selected.id)}`}>+ Evidencia</Link> : null}{selected.rosterGroupId ? <Link className="button button-secondary" href={`${activityHref}/participantes/lista`}>Agregar por lista</Link> : null}</> : null}{selected.status === "draft" && admin ? <Button disabled={saving} onClick={() => void publishActivity(selected)}>Publicar</Button> : null}{canEditActivity(selected, user.id, admin) ? <Button variant="secondary" disabled={saving} onClick={() => setPending({ activity: selected })}>Eliminar</Button> : null}{!extras ? <><Link className="button button-secondary" href={`/evidencias?activity=${encodeURIComponent(selected.id)}`}>Consultar evidencias</Link><Link className="button button-secondary" href={`/calidad?activityId=${encodeURIComponent(selected.id)}`}>Ver módulo de calidad</Link></> : null}</div></div>
        <dl className="activity-header-details">
          <div><dt>Fecha</dt><dd>{selected.activityDate.slice(0, 10)}</dd></div>
          <div><dt>Técnico principal</dt><dd>{selected.leadTechnician || "—"}</dd></div>
          <div><dt>Técnicos de campo</dt><dd>{selected.fieldTechnicians.join(", ") || "—"}</dd></div>
          <div><dt>Organización</dt><dd>{selected.rosterGroup?.opinionName || selected.rosterGroup?.recordId || "—"}</dd></div>
          <div><dt>Ubicación</dt><dd>{[selected.department, selected.municipality, selected.village, selected.hamlet, selected.community].filter(Boolean).join(", ") || "—"}</dd></div>
          <div><dt>Indicadores asociados</dt><dd>{selected.activityIndicators.map(({ indicator }) => indicator.name).join(", ") || "—"}</dd></div>
          <div className="activity-header-observations"><dt>Observaciones generales</dt><dd>{selected.observations || "Sin observaciones"}</dd></div>
        </dl>
        <h3 className="panel-heading registry-subheading">Participaciones y asistencia</h3>
        {detailWarnings.length ? <Notice tone="error" title="Consulta de la actividad">{detailWarnings.join(" ")}</Notice> : null}
        {!extras ? <section className="panel panel-subsection">
          <h3 className="panel-heading">Calidad del registro</h3>
          {selected.status !== "active" ? <p>El diagnóstico está disponible para actividades publicadas.</p> : activityQuality ? <>
            <span className="status-pill">{activityQuality.some((issue) => issue.severity === "warning") ? "Incompleta" : activityQuality.length ? "Con observaciones" : "Completa"}</span>
            {activityQuality.length ? <ul className="quality-issue-list">{activityQuality.map((issue) => <li key={issue.code}><strong>{issue.label}</strong><span>{issue.detail}</span></li>)}</ul> : <p>No se encontraron señales de revisión.</p>}
          </> : null}
          <Link className="button button-secondary" href={`/calidad?activityId=${encodeURIComponent(selected.id)}`}>Ver módulo de calidad</Link>
        </section> : null}
        {selected.status !== "cancelled" && canEditActivity(selected, user.id, admin) ? <Link className="button button-secondary" href={`${activityHref}/participantes/nuevo`}>Agregar participante</Link> : null}
        {participations.length ? <div className="table-scroll-region" role="region" aria-label="Lista de participaciones; en móvil cada fila se muestra como una tarjeta." tabIndex={0}><table className="data-table"><caption className="sr-only">Participaciones y asistencia de {selected.activityCode}</caption><thead><tr><th scope="col">Persona</th><th scope="col">Documento</th><th scope="col">Asistió</th><th scope="col">Firma registrada</th><th scope="col">Estado</th><th scope="col">Acciones</th></tr></thead><tbody>{participations.map((participation) => <tr key={participation.id} className={!participation.person.importedMembership ? "person-row-new" : undefined}><td data-label="Persona">{participation.person.firstNames} {participation.person.lastNames} <small className="block">{participation.person.personCode}</small></td><td data-label="Documento">{participation.person.nationalId ?? "—"}</td><td data-label="Asistió"><input aria-label={`Asistió: ${participation.person.firstNames} ${participation.person.lastNames}`} type="checkbox" checked={participation.attended} disabled={participation.status !== "active" || saving || !canEditActivity(selected, user.id, admin)} onChange={(event) => void updateAttendance(participation, "attended", event.target.checked)} /></td><td data-label="Firma registrada"><input aria-label={`Firma registrada: ${participation.person.firstNames} ${participation.person.lastNames}`} type="checkbox" checked={participation.signatureRecorded} disabled={participation.status !== "active" || saving || !canEditActivity(selected, user.id, admin)} onChange={(event) => void updateAttendance(participation, "signatureRecorded", event.target.checked)} /></td><td data-label="Estado"><span className="status-pill">{participation.status === "active" ? "Activa" : "Anulada"}{participation.duplicateConfirmed ? " · Duplicado autorizado" : ""}</span></td><td data-label="Acciones" data-action-cell="true"><div className="registry-row-actions"><Link className="button button-secondary" href={`${activityHref}/participantes/detalle/${participation.id}`}>Detalles</Link>{participation.status === "active" && selected.status !== "cancelled" && canEditActivity(selected, user.id, admin) ? <><Link className="button button-secondary" href={`${activityHref}/participantes/editar/${participation.id}`}>Editar</Link><Button variant="secondary" onClick={() => setPending({ participation })}>Eliminar</Button></> : null}</div></td></tr>)}</tbody></table></div> : <p className="registry-empty-state">Todavía no hay participaciones. Usa Agregar participante para buscar una persona autorizada.</p>}
        {!extras ? <section className="panel panel-subsection">
          <h3 className="panel-heading">Evidencias{activityEvidence ? ` (${activityEvidence.length})` : ""}</h3>
          {activityEvidence?.length ? <ul className="quality-issue-list">{activityEvidence.map((item) => <li key={item.id}>
            <strong>{item.name}</strong><span>{item.reviewStatus === "complete" ? "Completa" : "Pendiente"}</span>
            {item.hasFile ? <a href={api.evidenceDownloadUrl(item.id)}>{item.originalName || "Descargar archivo"}</a> : item.externalUrl ? <a href={item.externalUrl} target="_blank" rel="noreferrer">Abrir enlace</a> : null}
            {canEditActivity(selected, user.id, admin) ? <Link className="button button-secondary" href={`/evidencias/${item.id}/edit`}>Editar</Link> : null}
          </li>)}</ul> : activityEvidence ? <p>No hay evidencias registradas.</p> : null}
        </section> : null}
      </section> : null}

      <ParticipantObservationDialog
        open={observationPersonId !== null}
        personName={observedPerson ? `${observedPerson.firstNames} ${observedPerson.lastNames}` : ""}
        value={observationPersonId ? rosterDetails[observationPersonId]?.observations ?? "" : ""}
        onCancel={() => setObservationPersonId(null)}
        onSave={(observations) => {
          if (observationPersonId) setRosterDetails((current) => ({ ...current, [observationPersonId]: { ...(current[observationPersonId] ?? { signatureRecorded: true }), observations } }));
          setObservationPersonId(null);
        }}
      />
      <IndicatorSelectionDialog open={indicatorPickerOpen} indicators={indicators.filter((item) => !item.projectId || item.projectId === form.projectId)} value={form.indicatorIds} onCancel={() => setIndicatorPickerOpen(false)} onSave={(indicatorIds) => { setForm((current) => ({ ...current, indicatorIds })); setIndicatorPickerOpen(false); }} />
      <MissingFieldsDialog fields={missingActivityFields} onDismiss={() => setMissingActivityFields([])} onClose={() => {
        const field = firstInvalidActivityField.current;
        if (!field) return;
        const section = field.closest("details");
        if (section) section.open = true;
        field.focus();
        field.scrollIntoView({ block: "center" });
        firstInvalidActivityField.current = null;
      }} />
      {participationView && selected ? <section className="panel">
      {participationId && !participations.some((row) => row.id === participationId) ? <Notice tone="error" title="Participación no disponible">No se encontró la participación en esta actividad.</Notice> : null}
      <Link className="button button-secondary" href={activityHref}>Volver a la actividad</Link>
      <h2 className="panel-heading">{participationView === "nuevo" ? "Agregar participante" : participationView === "lista" ? "Agregar participantes por lista" : participationView === "editar" ? "Editar participación" : "Detalles de participación"}</h2>
        {participationView === "nuevo" && selected.status !== "cancelled" && canEditActivity(selected, user.id, admin) ? <form className="participation-add-form" onSubmit={addParticipation}><div className="field"><label htmlFor="participant-search" className="field-label">Buscar persona autorizada</label><input id="participant-search" className="field-control" type="search" maxLength={100} value={personSearch} onChange={(event) => setPersonSearch(event.target.value)} onBlur={() => { if (personSearch.trim()) setPersonQuery(personSearch.trim()); }} /></div><div className="field"><label htmlFor="participant-id" className="field-label">Persona</label><select id="participant-id" className="field-control" required value={participantId} onChange={(event) => setParticipantId(event.target.value)}><option value="">Selecciona una persona</option>{people.map((person) => <option key={person.id} value={person.id}>{person.personCode} · {person.firstNames} {person.lastNames}</option>)}</select></div>{admin ? <label className="assignment-option"><input type="checkbox" checked={duplicateConfirmed} onChange={(event) => setDuplicateConfirmed(event.target.checked)} /><span>Confirmar participación duplicada</span></label> : null}{duplicateConfirmed ? <FormField label="Motivo de la excepción" name="duplicate-reason" maxLength={500} required value={duplicateReason} onChange={(event) => setDuplicateReason(event.target.value)} /> : null}<Button type="submit" loading={saving} disabled={!participantId}>Agregar participante</Button></form> : null}
        {showRosterAdd && canEditActivity(selected, user.id, admin) ? <section className="panel panel-subsection"><div className="registry-list-heading"><div><h4 className="panel-heading">Agregar participantes por lista</h4><p className="panel-description">Se muestran las personas del grupo asociado. Las personas ya registradas no se pueden volver a seleccionar.</p></div><div className="action-row"><Link className="button button-secondary" onClick={saveRosterDraft} href={extras ? `${personBase}?lista=${encodeURIComponent(selected.id)}` : `${activityHref}/participantes/lista/persona-nueva`}>Registrar nueva persona</Link><Button type="button" variant="secondary" onClick={() => { saveRosterDraft(); router.push(activityHref); }}>Guardar borrador y salir</Button></div></div><FormField label="Buscar persona" name="activity-roster-search" type="search" value={rosterSearch} onChange={(event) => setRosterSearch(event.target.value)} />{rosterMembersLoading ? <p className="field-helper" role="status">Cargando integrantes del padrón…</p> : rosterMembersError ? (rosterMembersError.modal ? null : <Notice tone="error" title="No se pudo cargar el padrón">{rosterMembersError.message}</Notice>) : (rosterMembers.length || additionalPeople.length) ? <div className="table-scroll-region" role="region" aria-label="Personas disponibles del grupo" tabIndex={0}><table className="data-table"><thead><tr><th scope="col">Persona</th><th scope="col">DNI</th><th scope="col">Observaciones</th><th scope="col">Firma</th><th scope="col">Seleccionar</th></tr></thead><tbody>{[...rosterMembers, ...additionalPeople.filter((person) => !rosterMembers.some((member) => member.person.id === person.id)).map((person) => ({ person, memberName: null }))].filter((member) => `${member.memberName ?? ""} ${member.person.personCode} ${member.person.firstNames} ${member.person.lastNames} ${member.person.nationalId ?? ""}`.toLocaleLowerCase("es").includes(rosterSearch.trim().toLocaleLowerCase("es"))).map((member) => { const personId = member.person.id; const alreadyRegistered = participations.some((participation) => participation.personId === personId && participation.status === "active"); const details = rosterDetails[personId] ?? { observations: "", signatureRecorded: true }; return <tr key={personId}><th scope="row">{member.memberName || `${member.person.firstNames} ${member.person.lastNames}`}</th><td data-label="DNI">{member.person.nationalId ?? "—"}</td><td data-label="Observaciones" data-action-cell="true"><Button type="button" variant="secondary" disabled={alreadyRegistered} onClick={() => setObservationPersonId(personId)}>{details.observations ? "Editar" : "Agregar"}</Button></td><td data-label="Firma"><select className="field-control" aria-label={`Firma registrada: ${member.person.firstNames} ${member.person.lastNames}`} value={String(details.signatureRecorded)} disabled={alreadyRegistered} onChange={(event) => setRosterDetails((current) => ({ ...current, [personId]: { ...details, signatureRecorded: event.target.value === "true" } }))}><option value="true">Sí</option><option value="false">No</option></select></td><td data-label="Seleccionar"><input type="checkbox" aria-label={`Seleccionar ${member.person.firstNames} ${member.person.lastNames}`} checked={rosterPersonIds.includes(personId)} disabled={alreadyRegistered || !rosterPersonIds.includes(personId) && rosterPersonIds.length >= 1000} onChange={(event) => setRosterPersonIds((current) => event.target.checked ? [...current, personId] : current.filter((id) => id !== personId))} /></td></tr>; })}</tbody></table></div> : <Notice tone="info" title="Grupo sin integrantes">No hay integrantes disponibles en el padrón de esta organización.</Notice>}<div className="action-row"><Button type="button" loading={saving} disabled={!rosterPersonIds.length || rosterMembersLoading} onClick={() => void addRosterParticipations()}>Agregar {rosterPersonIds.length} participante{rosterPersonIds.length === 1 ? "" : "s"}</Button><Button type="button" variant="secondary" onClick={() => router.push(activityHref)}>Cancelar</Button></div></section> : null}
        {participationDetails ? <section className="panel panel-subsection"><div className="registry-list-heading"><div><h4 className="panel-heading">Detalles de participación · {participationDetails.participationCode}</h4><p className="panel-description">{participationDetails.person.firstNames} {participationDetails.person.lastNames}</p></div><Button variant="secondary" onClick={() => router.push(activityHref)}>Cerrar detalles</Button></div><dl className="report-detail-list"><dt>Actividad</dt><dd>{selected.activityCode}</dd><dt>Identidad</dt><dd>{participationDetails.person.nationalId ?? "-"}</dd><dt>Sexo</dt><dd>{participationDetails.person.sex?.name ?? "-"}</dd><dt>Fecha de nacimiento</dt><dd>{participationDetails.person.birthDate?.slice(0, 10) ?? "-"}</dd><dt>Fecha de sesión</dt><dd>{participationDetails.participationDate.slice(0, 10)}</dd><dt>Asistencia</dt><dd>{participationDetails.attended ? "Asistió" : "No asistió"}</dd><dt>Firma registrada</dt><dd>{participationDetails.signatureRecorded ? "Sí" : "No"}</dd><dt>Organización en ese momento</dt><dd>{participationDetails.organization || "—"}</dd><dt>Cargo / rol en ese momento</dt><dd>{participationDetails.jobRole || "—"}</dd><dt>Registro duplicado confirmado</dt><dd>{participationDetails.duplicateConfirmed ? "Sí" : "No"}</dd><dt>Estado</dt><dd>{participationDetails.status === "active" ? "Activa" : "Anulada"}</dd><dt>Observaciones</dt><dd>{participationDetails.observations || "Sin observaciones"}</dd></dl></section> : null}
        {editingParticipation && canEditActivity(selected, user.id, admin) ? <section className="panel panel-subsection"><h4 className="panel-heading">Editar participación · {editingParticipation.participationCode}</h4><p className="panel-description">Fecha de sesión: {editingParticipation.participationDate.slice(0, 10)}. La fecha corresponde a la actividad.</p><form className="registry-form" onSubmit={saveParticipationEdit}><div className="registry-form-grid">
          <label className="field checkbox-field"><input type="checkbox" checked={participationForm.attended} onChange={(event) => setParticipationForm({ ...participationForm, attended: event.target.checked })} />Asistió</label>
          <label className="field checkbox-field"><input type="checkbox" checked={participationForm.signatureRecorded} onChange={(event) => setParticipationForm({ ...participationForm, signatureRecorded: event.target.checked })} />Firma registrada</label><FormField label="Organización en ese momento" name="participation-organization" maxLength={255} value={participationForm.organization} onChange={(event) => setParticipationForm((current) => ({ ...current, organization: event.target.value }))} /><FormField label="Cargo / rol en ese momento" name="participation-job-role" maxLength={255} value={participationForm.jobRole} onChange={(event) => setParticipationForm((current) => ({ ...current, jobRole: event.target.value }))} /><label className="field registry-form-wide"><span className="field-label">Observaciones</span><textarea className="field-control field-textarea" maxLength={10000} value={participationForm.observations} onChange={(event) => setParticipationForm((current) => ({ ...current, observations: event.target.value }))} /></label></div><div className="action-row"><Button type="submit" loading={saving}>Guardar cambios</Button><Button type="button" variant="secondary" onClick={() => router.push(activityHref)}>Cancelar</Button></div></form></section> : null}
    </section> : null}
    <ConfirmationDialog open={Boolean(pending?.activity)} title="Eliminar actividad" description={`Se eliminará definitivamente la actividad ${pending?.activity?.activityCode ?? ""}, junto con sus participaciones${extras ? "." : " y evidencias."}`} confirmLabel="Eliminar actividad" destructive onConfirm={() => pending?.activity && void removeActivity(pending.activity)} onCancel={() => setPending(null)} />
      <ConfirmationDialog open={Boolean(pending?.participation)} title="Eliminar participación" description="Se anulará para conservar el historial, y dejará de contar como participación activa ni como asistencia." confirmLabel="Eliminar participación" destructive onConfirm={() => void cancelParticipation()} onCancel={() => setPending(null)} />
    </div>
  );
}
