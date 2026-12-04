"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { ConfirmationDialog } from "@/components/ui/ConfirmationDialog";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { FormField } from "@/components/ui/FormField";
import { useFormErrorDialog } from "@/components/ui/FormErrorDialog";
import { Notice } from "@/components/ui/Notice";
import { AssignmentPicker } from "@/components/registry/AssignmentPicker";
import { HondurasLocationFields } from "@/components/registry/HondurasLocationFields";
import { ReportExportActions } from "@/components/registry/ReportExportActions";
import { RegistryAccessState, RegistryHeader, useRegistryAccess } from "@/components/registry/RegistryAccess";
import { readActivityRegistrationDraft } from "@/lib/activity-registration-draft";
import { formatIndicatorNames } from "@/lib/format-indicator-names";
import { registryApi, type CatalogItem, type GroupOpinion, type Person, type PersonRow } from "@/lib/registry-api";

type PersonForm = { firstNames: string; lastNames: string; nationalId: string; sexCatalogId: string; birthDate: string; ethnicGroup: string; disability: string; phone: string; email: string; department: string; municipality: string; village: string; hamlet: string; community: string; organization: string; jobRole: string; observations: string; assignedUserIds: string[] };
const blank: PersonForm = { firstNames: "", lastNames: "", nationalId: "", sexCatalogId: "", birthDate: "", ethnicGroup: "", disability: "", phone: "", email: "", department: "", municipality: "", village: "", hamlet: "", community: "", organization: "", jobRole: "", observations: "", assignedUserIds: [] };
function toForm(person: Person): PersonForm { return { firstNames: person.firstNames, lastNames: person.lastNames, nationalId: person.nationalId ?? "", sexCatalogId: person.sexCatalogId ?? "", birthDate: person.birthDate?.slice(0, 10) ?? "", ethnicGroup: person.ethnicGroup ?? "", disability: person.disability ?? "", phone: person.phone ?? "", email: person.email ?? "", department: person.department ?? "", municipality: person.municipality ?? "", village: person.village ?? "", hamlet: person.hamlet ?? "", community: person.community ?? "", organization: person.organization ?? "", jobRole: person.jobRole ?? "", observations: person.observations ?? "", assignedUserIds: person.assignments.map((assignment) => assignment.userId) }; }
function calculateAge(birthDate: string) { const birth = new Date(`${birthDate.slice(0, 10)}T00:00:00`); const today = new Date(); let age = today.getFullYear() - birth.getFullYear(); if (today.getMonth() < birth.getMonth() || (today.getMonth() === birth.getMonth() && today.getDate() < birth.getDate())) age--; return age >= 0 ? age : "—"; }

export function PeopleContent({ mode = "consult", detailId, activityRosterId, activityRegistrationId }: { activityRegistrationId?: string; activityRosterId?: string; mode?: "register" | "consult" | "edit"; detailId?: string }) {
  const router = useRouter();
  const { status, user } = useRegistryAccess();
  const admin = user?.role === "administrador";
  const registrationDraftHref = activityRegistrationId ? `/actividades/create?borrador=${encodeURIComponent(activityRegistrationId)}` : null;
  const [activityOrganization, setActivityOrganization] = useState<string | null>(null);
  const [items, setItems] = useState<PersonRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [filterStatus, setFilterStatus] = useState<"all" | "active" | "inactive">("all");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [documentInput, setDocumentInput] = useState("");
  const [documentError, setDocumentError] = useState<string>();
  const [organizations, setOrganizations] = useState<string[]>([]);
  const [documentFilter, setDocumentFilter] = useState("");
  const [organizationInput, setOrganizationInput] = useState("");
  const [organizationFilter, setOrganizationFilter] = useState("");
  const [registrationTypeInput, setRegistrationTypeInput] = useState<"" | "new" | "old">("");
  const [registrationTypeFilter, setRegistrationTypeFilter] = useState<"" | "new" | "old">("");
  const [participationCountInput, setParticipationCountInput] = useState("");
  const [participationCount, setParticipationCount] = useState("");
  const [sexCatalog, setSexCatalog] = useState<CatalogItem[]>([]);
  const [opinions, setOpinions] = useState<GroupOpinion[]>([]);
  const organizationOptions = useMemo(() => [...opinions].sort((a, b) => a.name.localeCompare(b.name, "es-HN")), [opinions]);
  const [form, setForm] = useState<PersonForm>(blank);
  const [editing, setEditing] = useState<Person | null>(null);
  const [selectedPerson, setSelectedPerson] = useState<Person | null>(null);
  const [showForm, setShowForm] = useState(mode === "register");
  const [pending, setPending] = useState<PersonRow | null>(null);
  const [loading, setLoading] = useState(false);
  const listRequest = useRef(0);
  const [listRevision, setListRevision] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { formErrorDialog, reportFormError } = useFormErrorDialog(setError);
  const [message, setMessage] = useState<string | null>(null);
  const [queryPersonHandled, setQueryPersonHandled] = useState(false);

  const peopleFilters = useMemo(() => ({
    nationalId: documentFilter,
    organization: organizationFilter,
    registrationType: registrationTypeFilter || undefined,
    participationCount: participationCount || undefined,
  }), [documentFilter, organizationFilter, registrationTypeFilter, participationCount]);

  const load = useCallback(async () => {
    const request = ++listRequest.current;
    setLoading(true);
    try {
      const result = await registryApi.people(search, filterStatus, page, peopleFilters);
      if (request !== listRequest.current) return;
      setItems(result.items);
      setTotal(result.total);
      if (!result.items.length && page > 1) setPage(Math.max(1, Math.ceil(result.total / result.pageSize)));
      setError(null);
    } catch (cause) {
      if (request === listRequest.current) setError(cause instanceof Error ? cause.message : "No se pudieron cargar las personas.");
    } finally {
      if (request === listRequest.current) setLoading(false);
    }
  }, [filterStatus, page, peopleFilters, search]);
  useEffect(() => {
    if (status === "authenticated" && !detailId && mode === "consult") void load();
  }, [detailId, listRevision, load, mode, status]);
  useEffect(() => { if (status === "authenticated") { void registryApi.catalogs("sex").then((items) => setSexCatalog(items.filter((item) => item.isActive))).catch(() => setSexCatalog([])); void registryApi.groupOpinions().then(setOpinions).catch(() => setOpinions([])); } }, [status]);

  useEffect(() => {
    if (status !== "authenticated" || !activityRegistrationId || !user?.id) return;
    setActivityOrganization(null);
    try {
      const draft = user.area === "CADE" ? readActivityRegistrationDraft(user.id, activityRegistrationId) : null;
      if (draft?.organization) {
        setActivityOrganization(draft.organization);
        return;
      }
    } catch { /* Show the same message when the draft is missing or unreadable. */ }
    setError("No se pudo recuperar la actividad. Vuelve al registro de actividades para continuar.");
  }, [activityRegistrationId, status, user?.area, user?.id]);

  useEffect(() => {
    if (status !== "authenticated" || mode !== "consult" || detailId) return;
    void registryApi.personOrganizations().then(setOrganizations).catch((cause: unknown) => {
      setError(cause instanceof Error ? cause.message : "No se pudieron cargar las organizaciones.");
    });
  }, [detailId, listRevision, mode, status]);

  useEffect(() => {
    if (status !== "authenticated" || queryPersonHandled) return;
    const queryId = new URLSearchParams(window.location.search).get("person");
    if (!detailId && queryId) { router.replace(`/personas/${encodeURIComponent(queryId)}`); return; }
    setQueryPersonHandled(true);
    const requestedId = detailId;
    if (!requestedId) return;
    void registryApi.person(requestedId).then((person) => {
      if (mode === "edit") {
        setEditing(person);
        setForm(toForm(person));
        setShowForm(true);
      } else setSelectedPerson(person);
    })
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "No se pudo abrir la ficha solicitada."));
  }, [detailId, mode, queryPersonHandled, router, status]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || registrationDraftHref && !activityOrganization) return;
    setSaving(true); setError(null); setMessage(null);
    const { assignedUserIds, ...fields } = form;
    try {
      if (editing) { const updated = await registryApi.updatePerson(editing.id, { ...fields, ...(admin ? { assignedUserIds } : {}) }); setSelectedPerson((current) => current?.id === updated.id ? updated : current); }
      else {
        const person = await registryApi.createPerson({ ...fields, organization: activityOrganization ?? fields.organization, ...(admin ? { assignedUserIds } : {}) });
        if (registrationDraftHref) {
          router.replace(`${registrationDraftHref}&persona=${encodeURIComponent(person.id)}`);
          return;
        }
        if (activityRosterId) {
          router.push(`/actividades/${encodeURIComponent(activityRosterId)}/participantes/lista?persona=${encodeURIComponent(person.id)}`);
          return;
        }
      }
      setMessage(editing ? "Se actualizaron los datos de la persona." : "Se creó la ficha de persona."); setEditing(null); setForm(blank); setShowForm(false); await load();
      if (mode === "edit") router.push(`/personas/${encodeURIComponent(detailId ?? "")}`);
      else if (mode === "register") router.push("/personas");
    } catch (cause) { reportFormError(cause, "No se pudo guardar la ficha."); }
    finally { setSaving(false); }
  }

  async function removePerson() {
    if (!pending || saving) return;
    const person = pending; setPending(null); setSaving(true); setError(null); setMessage(null);
    try {
      await registryApi.removePerson(person.id);
      if (detailId) {
        setSelectedPerson(null);
        router.replace("/personas");
        return;
      }
      listRequest.current += 1;
      setItems((current) => current.filter(({ id }) => id !== person.id));
      setListRevision((current) => current + 1);
      setMessage("La ficha se eliminó.");
    } catch (cause) { reportFormError(cause, "No se pudo eliminar la ficha."); }
    finally { setSaving(false); }
  }

  const columns: DataTableColumn<PersonRow>[] = [
    { key: "lastNames", header: "Nombre", render: (person) => `${person.firstNames} ${person.lastNames}` },
    { key: "nationalId", header: "Documento" },
    { key: "sex", header: "Sexo", render: (person) => person.sex?.name ?? "—" },
    { key: "organization", header: "Organización" },
    { key: "_count", header: "Participaciones", render: (person) => (person._count?.participations ?? 0).toLocaleString("es-HN") },
    {
      key: "indicatorNames",
      header: "Indicadores",
      render: (person) => formatIndicatorNames(person.indicatorNames),
    },
    { id: "actions", key: "id", header: "Acciones", render: (person) => <div className="registry-row-actions"><Link className="button button-secondary" href={`/personas/${encodeURIComponent(person.id)}`}>Ver</Link>{(admin || person.createdById === user?.id || person.assignments.some((assignment) => assignment.userId === user?.id)) ? <><Link className="button button-secondary" href={`/personas/${encodeURIComponent(person.id)}/edit`}>Editar</Link><Button variant="secondary" disabled={saving} onClick={() => setPending(person)}>Eliminar</Button></> : null}</div> },
  ];

  if (status !== "authenticated" || !user) return <RegistryAccessState status={status} />;
  return (
    <div className="registry-workspace">
      <RegistryHeader eyebrow={mode === "register" ? "Registro · personas" : detailId ? "Consulta · persona" : "Consultar · personas"} title={mode === "edit" ? "Editar persona" : mode === "register" ? "Registrar persona" : detailId ? "Ficha de persona" : "Personas"} description={mode === "register" ? "Registra una ficha para usarla en actividades y participaciones de tu ámbito." : detailId ? "Consulta los datos y el historial autorizado de esta persona." : "Consulta las fichas disponibles y actualiza las que tienes autorización para administrar."} area={user.area} />
      {formErrorDialog}
      {error ? <Notice tone="error" title="No se pudo completar la operación" announce>{error}</Notice> : null}
      {detailId && !selectedPerson && !editing && !error ? <Notice title="Cargando ficha" announce>Estamos cargando los datos y participaciones autorizadas.</Notice> : null}
      {message ? <Notice tone="success" title="Ficha actualizada" announce>{message}</Notice> : null}
      {showForm ? <section className="panel" aria-labelledby="person-form-title"><h2 id="person-form-title" className="panel-heading">{editing ? `Ficha ${editing.personCode}` : "Registrar persona"}</h2>
        {!editing ? <Notice tone="info" title="Código de persona">El código se genera automáticamente. El número de identidad ayuda a localizar fichas y completar datos al registrar actividades.</Notice> : null}
        <form className="registry-form" onSubmit={save}>
          <div className="registry-form-grid">
            <details open className="registry-form-section registry-form-wide"><summary>Identificación y Datos Personales</summary><div className="registry-form-grid registry-form-section-content">
              <FormField label="Nombres" name="person-first-names" maxLength={255} required value={form.firstNames} onChange={(event) => setForm({ ...form, firstNames: event.target.value })} />
              <FormField label="Apellidos" name="person-last-names" maxLength={255} required value={form.lastNames} onChange={(event) => setForm({ ...form, lastNames: event.target.value })} />
              <FormField label="Número de Identidad / DNI" name="person-document" maxLength={40} value={form.nationalId} onChange={(event) => setForm({ ...form, nationalId: event.target.value })} helperText="Utilizado para localizar fichas y autocompletar en el registro de actividades." />
              <div className="field"><label htmlFor="person-sex" className="field-label">Sexo</label><select id="person-sex" className="field-control" value={form.sexCatalogId} onChange={(event) => setForm({ ...form, sexCatalogId: event.target.value })}><option value="">Selecciona una opción</option>{editing?.sexCatalogId && editing.sex && !sexCatalog.some((item) => item.id === editing.sexCatalogId) ? <option value={editing.sexCatalogId}>{editing.sex.name} · opción inactiva</option> : null}{sexCatalog.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
              <div><FormField label="Fecha de nacimiento" name="person-birth-date" type="date" value={form.birthDate} onChange={(event) => setForm({ ...form, birthDate: event.target.value })} helperText="La edad se calculará automáticamente." />{form.birthDate ? <p className="field-helper">Edad calculada: {calculateAge(form.birthDate)} años</p> : null}</div>
              <FormField label="Pueblo / Etnia" name="person-ethnic-group" maxLength={255} value={form.ethnicGroup} onChange={(event) => setForm({ ...form, ethnicGroup: event.target.value })} />
              <FormField label="Discapacidad" name="person-disability" maxLength={255} value={form.disability} onChange={(event) => setForm({ ...form, disability: event.target.value })} helperText="Describir si aplica o dejar en blanco." />
            </div></details>
            <details className="registry-form-section registry-form-wide"><summary>Información de Contacto</summary><div className="registry-form-grid registry-form-section-content">
              <FormField label="Teléfono" name="person-phone" type="tel" maxLength={80} value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} />
              <FormField label="Correo electrónico" name="person-email" type="email" maxLength={254} value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
            </div></details>
            <details className="registry-form-section registry-form-wide"><summary>Ubicación</summary><div className="registry-form-grid registry-form-section-content">
              <HondurasLocationFields prefix="person" municipalityAsText department={form.department} municipality={form.municipality} onDepartmentChange={(department) => setForm((current) => ({ ...current, department }))} onMunicipalityChange={(municipality) => setForm((current) => ({ ...current, municipality }))} />
              <FormField label="Aldea" name="person-village" maxLength={120} value={form.village} onChange={(event) => setForm({ ...form, village: event.target.value })} />
              <FormField label="Caserío" name="person-hamlet" maxLength={120} value={form.hamlet} onChange={(event) => setForm({ ...form, hamlet: event.target.value })} />
              <FormField label="Comunidad" name="person-community" maxLength={120} value={form.community} onChange={(event) => setForm({ ...form, community: event.target.value })} />
            </div></details>
            <details className="registry-form-section registry-form-wide"><summary>Organización y Observaciones</summary><div className="registry-form-grid registry-form-section-content">
              {registrationDraftHref ? (
                <FormField label="Organización" name="person-activity-organization" value={activityOrganization ?? ""} readOnly helperText="Organización seleccionada en la actividad." />
              ) : <>
                <div className="field"><label htmlFor="person-organization-existing" className="field-label">Organización existente</label><select id="person-organization-existing" className="field-control" value={opinions.some((opinion) => opinion.name === form.organization) ? form.organization : ""} onChange={(event) => setForm({ ...form, organization: event.target.value })}><option value="">Selecciona una organización</option>{organizationOptions.map((opinion) => <option key={opinion.id} value={opinion.name}>{opinion.name}</option>)}</select></div>
                <FormField label="Organización nueva" name="person-organization-new" maxLength={255} value={opinions.some((opinion) => opinion.name === form.organization) ? "" : form.organization} onChange={(event) => setForm({ ...form, organization: event.target.value })} placeholder="Escriba una organización nueva" />
              </>}
              <FormField label="Cargo / Rol" name="person-job-role" maxLength={255} value={form.jobRole} onChange={(event) => setForm({ ...form, jobRole: event.target.value })} />
              <label className="field registry-form-wide"><span className="field-label">Observaciones</span><textarea className="field-control field-textarea" maxLength={10000} value={form.observations} onChange={(event) => setForm({ ...form, observations: event.target.value })} /></label>
            </div></details>
            {admin ? <div className="registry-form-wide"><AssignmentPicker enabled={admin} value={form.assignedUserIds} onChange={(assignedUserIds) => setForm({ ...form, assignedUserIds })} /></div> : null}
          </div>
          <div className="action-row"><Button type="submit" loading={saving} disabled={Boolean(registrationDraftHref && !activityOrganization)}>{editing ? "Guardar cambios" : "Registrar persona"}</Button><Button type="button" variant="secondary" onClick={() => { if (registrationDraftHref) router.replace(registrationDraftHref); else if (mode === "edit") router.push(`/personas/${encodeURIComponent(detailId ?? "")}`); else if (mode === "register") router.push(activityRosterId ? `/actividades/${encodeURIComponent(activityRosterId)}/participantes/lista` : "/personas"); else { setEditing(null); setForm(blank); setShowForm(false); } }} disabled={saving}>Cancelar</Button></div>
        </form></section> : null}
      {mode === "consult" && !detailId ? <section className="panel" aria-labelledby="people-list-title"><div className="registry-list-heading"><div><h2 id="people-list-title" className="panel-heading">Personas autorizadas de {user.area}</h2><p className="panel-description">{total} ficha{total === 1 ? "" : "s"} disponible{total === 1 ? "" : "s"}</p></div><div className="registry-row-actions"><Link className="button" href="/personas/create">Registrar persona</Link><Button variant="secondary" onClick={() => void load()} loading={loading}>Actualizar</Button></div></div>
        <form className="registry-filters registry-list-filters" onSubmit={(event) => { event.preventDefault(); if (documentInput.trim() && !/^\d{4}/.test(documentInput.trim())) { setDocumentError("Ingresa al menos los primeros cuatro dígitos del DNI."); return; } setDocumentError(undefined); setPage(1); setSearch(searchInput.trim()); setDocumentFilter(documentInput.trim()); setOrganizationFilter(organizationInput.trim()); setRegistrationTypeFilter(registrationTypeInput); setParticipationCount(participationCountInput === "" ? "" : String(Number(participationCountInput))); }}><FormField label="Nombre o apellidos" name="people-search" type="search" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} /><FormField label="DNI" name="people-document-filter" value={documentInput} maxLength={40} error={documentError} onChange={(event) => { setDocumentInput(event.target.value); setDocumentError(undefined); }} /><div className="field"><label className="field-label" htmlFor="people-organization-filter">Organización</label><select id="people-organization-filter" className="field-control" value={organizationInput} onChange={(event) => setOrganizationInput(event.target.value)}><option value="">Todas</option>{organizations.map((organization) => <option key={organization}>{organization}</option>)}</select></div><div className="field"><label className="field-label" htmlFor="people-registration-type">Antigüedad</label><select id="people-registration-type" className="field-control" value={registrationTypeInput} onChange={(event) => setRegistrationTypeInput(event.target.value as typeof registrationTypeInput)}><option value="">Todas</option><option value="new">Nueva</option><option value="old">Antigua</option></select></div><FormField label="Cantidad de participaciones" name="people-participation-count" type="number" min={0} max={2147483647} step={1} value={participationCountInput} onChange={(event) => setParticipationCountInput(event.target.value)} /><div className="field"><label className="field-label" htmlFor="people-status">Estado</label><select id="people-status" className="field-control" value={filterStatus} onChange={(event) => { setFilterStatus(event.target.value as typeof filterStatus); setPage(1); }}><option value="all">Todas</option><option value="active">Activas</option><option value="inactive">Inactivas</option></select></div><div className="registry-row-actions"><Button type="submit" variant="secondary">Aplicar filtros</Button><Button type="button" variant="secondary" onClick={() => { setSearchInput(""); setSearch(""); setDocumentInput(""); setDocumentError(undefined); setDocumentFilter(""); setOrganizationInput(""); setOrganizationFilter(""); setRegistrationTypeInput(""); setRegistrationTypeFilter(""); setParticipationCountInput(""); setParticipationCount(""); setFilterStatus("all"); setPage(1); }}>Limpiar</Button></div></form>
        <ReportExportActions printDataset csvUrl={registryApi.peopleCsvUrl(search, filterStatus, peopleFilters)} fileBaseName="personas-cade" sheetName="Personas CADE" />
        <DataTable className="people-table" caption={`Personas autorizadas de ${user.area}`} columns={columns} rows={items} rowKey={(person) => person.id} rowClassName={(person) => person.registrationType === "new" ? "person-row-new" : undefined} emptyMessage={loading ? "Cargando fichas…" : "No hay personas que coincidan. Crea una ficha o revisa tus filtros."} />
        {total > 20 ? <div className="registry-pagination"><Button variant="secondary" disabled={page === 1} onClick={() => setPage((value) => value - 1)}>Anterior</Button><span>Página {page} de {Math.ceil(total / 20)}</span><Button variant="secondary" disabled={page * 20 >= total} onClick={() => setPage((value) => value + 1)}>Siguiente</Button></div> : null}
      </section> : null}
      {mode === "consult" && detailId && selectedPerson && !showForm ? <section className="panel" aria-labelledby="person-detail-title"><div className="registry-list-heading"><div><Link className="button button-secondary" href="/personas">← Volver a personas</Link><p className="eyebrow">Ficha de persona</p><h2 id="person-detail-title" className="panel-heading">{selectedPerson.firstNames} {selectedPerson.lastNames}</h2><p className="panel-description">{selectedPerson.personCode} · {selectedPerson.status === "active" ? "Activa" : "Inactiva"}</p></div><div className="registry-row-actions">{(admin || selectedPerson.createdById === user.id || selectedPerson.assignments.some((assignment) => assignment.userId === user.id)) ? <><Link className="button button-secondary" href={`/personas/${encodeURIComponent(selectedPerson.id)}/edit`}>Editar ficha</Link><Button type="button" variant="secondary" onClick={() => setPending(selectedPerson)} disabled={saving}>Eliminar</Button></> : null}</div></div><dl className="report-detail-list"><dt>Documento</dt><dd>{selectedPerson.nationalId || "—"}</dd><dt>Sexo</dt><dd>{selectedPerson.sex?.name || "—"}</dd><dt>Fecha de nacimiento / edad</dt><dd>{selectedPerson.birthDate ? `${selectedPerson.birthDate.slice(0, 10)} · ${calculateAge(selectedPerson.birthDate.slice(0, 10))} años` : "—"}</dd><dt>Pueblo / etnia</dt><dd>{selectedPerson.ethnicGroup || "—"}</dd><dt>Discapacidad</dt><dd>{selectedPerson.disability || "—"}</dd><dt>Organización / cargo</dt><dd>{[selectedPerson.organization, selectedPerson.jobRole].filter(Boolean).join(" · ") || "—"}</dd><dt>Teléfono / correo</dt><dd>{[selectedPerson.phone, selectedPerson.email].filter(Boolean).join(" · ") || "—"}</dd><dt>Ubicación</dt><dd>{[selectedPerson.department, selectedPerson.municipality, selectedPerson.village, selectedPerson.hamlet, selectedPerson.community].filter(Boolean).join(" · ") || "—"}</dd><dt>Observaciones</dt><dd>{selectedPerson.observations || "—"}</dd></dl><div className="registry-list-heading"><div><h3 className="panel-heading">Historial de participaciones</h3><p className="panel-description">Se muestran hasta 25 participaciones permitidas en tu ámbito.</p></div></div><DataTable caption={`Historial de participaciones de ${selectedPerson.personCode}`} columns={[{ key: "participationDate", header: "Fecha", render: (item) => item.participationDate.slice(0, 10) }, { key: "activity", header: "Actividad", render: (item) => <Link href={`/actividades/${encodeURIComponent(item.activity.id)}`}>{item.activity.activityCode}</Link> }, { key: "activity", header: "Proyecto", render: (item) => item.activity.project.name }, { key: "organization", header: "Organización" }, { key: "attended", header: "Asistencia", render: (item) => item.attended ? "Asistió" : "No asistió" }]} rows={selectedPerson.participations ?? []} rowKey={(item) => item.id} emptyMessage="No hay participaciones autorizadas para esta ficha." /></section> : null}
      <ConfirmationDialog open={pending !== null} title="Eliminar persona" description={`Se eliminará definitivamente la ficha ${pending?.personCode ?? ""}, junto con sus participaciones y vínculos con grupos.`} confirmLabel="Eliminar persona" destructive onConfirm={() => void removePerson()} onCancel={() => setPending(null)} />
    </div>
  );
}
