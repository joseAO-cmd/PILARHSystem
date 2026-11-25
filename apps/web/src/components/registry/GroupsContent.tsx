"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AssignmentPicker } from "@/components/registry/AssignmentPicker";
import { RegistryAccessState, RegistryHeader, useRegistryAccess } from "@/components/registry/RegistryAccess";
import { Button } from "@/components/ui/Button";
import { ConfirmationDialog } from "@/components/ui/ConfirmationDialog";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { FormField } from "@/components/ui/FormField";
import { useFormErrorDialog } from "@/components/ui/FormErrorDialog";
import { Notice } from "@/components/ui/Notice";
import { ReportExportActions } from "@/components/registry/ReportExportActions";
import { HondurasLocationFields } from "@/components/registry/HondurasLocationFields";
import { registryApi, type GroupOpinion, type PersonRow, type Project, type RegistryGroup } from "@/lib/registry-api";

type Form = { name: string; projectId: string; opinionId: string; department: string; municipality: string; village: string; hamlet: string; community: string; observations: string; assignedUserIds: string[] };
const empty: Form = { name: "", projectId: "", opinionId: "", department: "", municipality: "", village: "", hamlet: "", community: "", observations: "", assignedUserIds: [] };
type GroupMember = Awaited<ReturnType<typeof registryApi.groupMembers>>[number];
const ageAtToday = (birthDate: string | null) => {
  if (!birthDate) return "";
  const birth = new Date(`${birthDate.slice(0, 10)}T00:00:00.000Z`);
  const today = new Date();
  let age = today.getUTCFullYear() - birth.getUTCFullYear();
  if (today.getUTCMonth() < birth.getUTCMonth() || (today.getUTCMonth() === birth.getUTCMonth() && today.getUTCDate() < birth.getUTCDate())) age--;
  return age >= 0 ? String(age) : "";
};
const csvCell = (input: unknown) => {
  let value = input === null || input === undefined ? "" : String(input);
  if (/^[\s\u0000-\u001f]*[=+\-@]/.test(value)) value = `'${value}`;
  return `"${value.replaceAll('"', '""')}"`;
};

export function GroupsContent({ mode = "consult", detailId }: { mode?: "register" | "consult" | "edit"; detailId?: string }) {
  const router = useRouter();
  const { status, user } = useRegistryAccess();
  const admin = user?.role === "administrador";
  const [items, setItems] = useState<RegistryGroup[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [emptyOpinions, setEmptyOpinions] = useState<GroupOpinion[]>([]);
  const [opinions, setOpinions] = useState<GroupOpinion[]>([]);
  const [selected, setSelected] = useState<RegistryGroup | null>(null);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [memberNameFilter, setMemberNameFilter] = useState("");
  const [memberDocumentFilter, setMemberDocumentFilter] = useState("");
  const [memberOrganizationFilter, setMemberOrganizationFilter] = useState("");
  const [memberRegistrationFilter, setMemberRegistrationFilter] = useState<"" | "new" | "old">("");
  const [form, setForm] = useState<Form>(empty);
  const [editing, setEditing] = useState<RegistryGroup | null>(null);
  const [opinionName, setOpinionName] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState<"all" | "active" | "inactive">("all");
  const [departments, setDepartments] = useState<string[]>([]);
  const [opinionError, setOpinionError] = useState<string>();
  const [departmentInput, setDepartmentInput] = useState("");
  const [filterDepartment, setFilterDepartment] = useState("");
  const [filterOpinionId, setFilterOpinionId] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [personInput, setPersonInput] = useState("");
  const [personQuery, setPersonQuery] = useState("");
  const [people, setPeople] = useState<PersonRow[]>([]);
  const [personId, setPersonId] = useState("");
  const [nameInGroup, setNameInGroup] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { formErrorDialog, reportFormError } = useFormErrorDialog(setError);
  const [message, setMessage] = useState<string | null>(null);
  const [queryGroupHandled, setQueryGroupHandled] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [pendingStatus, setPendingStatus] = useState<RegistryGroup | null>(null);

  useEffect(() => {
    if (mode !== "consult" || detailId) return;
    void fetch("/maps/honduras-departments.geojson").then((response) => {
      if (!response.ok) throw new Error("No se pudieron cargar los departamentos.");
      return response.json() as Promise<{ features: { properties: { shapeName: string } }[] }>;
    }).then(({ features }) => setDepartments(features.map(({ properties }) => properties.shapeName).sort((a, b) => a.localeCompare(b, "es"))))
      .catch(() => setDepartments([]));
  }, [detailId, mode]);

  const load = useCallback(async () => {
    setLoading(true);
    try { const result = await registryApi.groups(search, filterStatus, page, { department: filterDepartment, opinionId: filterOpinionId || undefined }); setItems(result.items); setEmptyOpinions(result.emptyOpinions); setTotal(result.total); setError(null); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudieron cargar los grupos."); }
    finally { setLoading(false); }
  }, [filterDepartment, filterOpinionId, filterStatus, page, search]);
  const loadMembers = useCallback(async (id: string) => { try { setMembers(await registryApi.groupMembers(id)); } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudieron cargar los miembros."); } }, []);

  useEffect(() => {
    if (status !== "authenticated") return;
    if (!detailId) void load();
    void registryApi.projects("", "active", 1).then((result) => setProjects(result.items)).catch(() => setProjects([]));
    void registryApi.groupOpinions().then(setOpinions).catch(() => setOpinions([]));
  }, [detailId, load, status]);
  useEffect(() => {
    if (detailId) setQueryGroupHandled(false);
  }, [detailId]);
  useEffect(() => {
    if (status !== "authenticated" || queryGroupHandled) return;
    const queryId = new URLSearchParams(window.location.search).get("group");
    if (!detailId && queryId) { router.replace(`/grupos/${encodeURIComponent(queryId)}`); return; }
    setQueryGroupHandled(true);
    const requestedId = detailId;
    if (!requestedId) return;
    setDetailLoading(true);
    void registryApi.group(requestedId).then((group) => { if (mode === "edit") {
        if (!(admin || group.createdById === user?.id || group.assignments.some((item) => item.userId === user?.id))) {
          setError("No tienes permiso para editar este grupo.");
          return;
        }
        setEditing(group);
        setForm({ name: group.name, projectId: group.projectId ?? "", opinionId: group.opinionId ?? "", department: group.department ?? "", municipality: group.municipality ?? "", village: group.village ?? "", hamlet: group.hamlet ?? "", community: group.community ?? "", observations: group.observations ?? "", assignedUserIds: group.assignments.map((item) => item.userId) });
        return;
      }
      setSelected(group);
      return loadMembers(group.id); })
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "No se pudo abrir el grupo solicitado."))
      .finally(() => setDetailLoading(false));
  }, [admin, detailId, loadMembers, mode, queryGroupHandled, router, status, user?.id]);
  useEffect(() => {
    if (!personQuery) { setPeople([]); return; }
    let cancelled = false;
    void registryApi.people(personQuery, "active", 1).then((result) => { if (!cancelled) setPeople(result.items); }).catch(() => { if (!cancelled) setPeople([]); });
    return () => { cancelled = true; };
  }, [personQuery]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(null); setMessage(null);
    try {
      if (editing) { const updated = await registryApi.updateGroup(editing.id, { ...form, ...(admin ? {} : { assignedUserIds: undefined }) }); setSelected((current) => current?.id === updated.id ? updated : current); }
      else await registryApi.createGroup({ ...form, ...(admin ? {} : { assignedUserIds: undefined }) });
      setForm(empty); setEditing(null); setMessage(editing ? "Grupo actualizado." : "Grupo creado."); await load();
      if (mode === "register" || mode === "edit") router.push("/grupos");
    } catch (cause) { reportFormError(cause, "No se pudo guardar el grupo."); }
    finally { setSaving(false); }
  }

  async function createOpinion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setOpinionError(undefined); setMessage(null);
    try { const created = await registryApi.createGroupOpinion({ name: opinionName }); setOpinions((current) => [...current, created].sort((a, b) => a.name.localeCompare(b.name))); setForm((current) => ({ ...current, opinionId: created.id })); setOpinionName(""); await load(); setMessage("Grupo por dictamen creado."); }
    catch (cause) { setOpinionError(cause instanceof Error ? cause.message : "No se pudo crear el grupo por dictamen."); }
    finally { setSaving(false); }
  }

  async function addMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selected || !personId) return;
    setSaving(true); setError(null);
    try { await registryApi.addGroupMember(selected.id, personId, nameInGroup); setPersonId(""); setNameInGroup(""); setPersonInput(""); setPersonQuery(""); setMessage("Persona asociada al grupo."); await Promise.all([loadMembers(selected.id), load()]); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo asociar la persona."); }
    finally { setSaving(false); }
  }

  async function deactivateMember(memberId: string) {
    if (!selected) return;
    setSaving(true); setError(null);
    try { await registryApi.removeGroupMember(selected.id, memberId); setMessage("Membresía desactivada; el historial se conservó."); await Promise.all([loadMembers(selected.id), load()]); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo actualizar la membresía."); }
    finally { setSaving(false); }
  }

  async function toggleStatus(group: RegistryGroup) {
    setSaving(true); setError(null);
    try { await registryApi.setGroupStatus(group.id, group.status === "active" ? "inactive" : "active"); setMessage(group.status === "active" ? "Grupo eliminado de las opciones activas; se conservaron sus relaciones." : "Grupo reactivado."); await load(); if (selected?.id === group.id) setSelected({ ...group, status: group.status === "active" ? "inactive" : "active" }); setPendingStatus(null); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo cambiar el estado."); }
    finally { setSaving(false); }
  }

  const canEdit = (group: RegistryGroup) => admin || group.createdById === user?.id || group.assignments.some((item) => item.userId === user?.id);
  const visibleMembers = members.filter((member) => {
    const fullName = `${member.person.firstNames} ${member.person.lastNames}`.toLocaleLowerCase("es-HN");
    const nameMatches = !memberNameFilter.trim() || fullName.includes(memberNameFilter.trim().toLocaleLowerCase("es-HN"));
    const documentMatches = !memberDocumentFilter.trim() || member.person.nationalId === memberDocumentFilter.trim();
    const organizationMatches = !memberOrganizationFilter.trim() || (member.person.organization ?? "").toLocaleLowerCase("es-HN").includes(memberOrganizationFilter.trim().toLocaleLowerCase("es-HN"));
    const registrationType = member.person.importedMembership ? "old" : "new";
    return nameMatches && documentMatches && organizationMatches && (!memberRegistrationFilter || registrationType === memberRegistrationFilter);
  });
  const columns: DataTableColumn<RegistryGroup | { id: string; emptyOpinion: GroupOpinion }>[] = [
    { key: "opinion", header: "Grupo por dictamen", render: (group) => "emptyOpinion" in group ? group.emptyOpinion.name : group.opinion?.name ?? "-" },
    { key: "name", header: "Grupo", render: (group) => "emptyOpinion" in group ? "Sin grupos registrados" : <Link href={`/grupos/${encodeURIComponent(group.id)}`}>{group.name}</Link> },
    { key: "project", header: "Proyecto", render: (group) => "emptyOpinion" in group ? "-" : group.project?.name ?? "—" },
    { key: "municipality", header: "Ubicación", render: (group) => "emptyOpinion" in group ? group.emptyOpinion.department ?? "-" : [group.department, group.municipality, group.community].filter(Boolean).join(" · ") || "—" },
    { key: "_count", header: "Miembros", render: (group) => "emptyOpinion" in group ? 0 : group._count.members },
    { key: "status", header: "Estado", render: (group) => "emptyOpinion" in group ? "-" : group.status === "active" ? "Activo" : "Inactivo" },
    { key: "id", header: "Acciones", render: (group) => "emptyOpinion" in group || !canEdit(group) ? null : <div className="registry-row-actions">
      {group.status === "active" ? <Link className="button button-secondary" href={`/grupos/${encodeURIComponent(group.id)}/importar`} aria-label={`Añadir personas a ${group.name}`}>Añadir</Link> : null}
      <Link className="button button-secondary" href={`/grupos/${encodeURIComponent(group.id)}/edit`}>Editar</Link>
      <Button variant="secondary" onClick={() => setPendingStatus(group)} disabled={saving}>{group.status === "active" ? "Eliminar" : "Reactivar"}</Button>
    </div> },
  ];

  if (status !== "authenticated" || !user) return <RegistryAccessState status={status} />;
  return <div className="registry-workspace">
    <RegistryHeader eyebrow={mode === "register" ? "Registro · grupos" : detailId ? "Consulta · grupo" : "Consultar · grupos"} title={mode === "edit" ? "Editar grupo" : mode === "register" ? "Registrar grupo" : detailId ? "Ficha del grupo" : "Grupos y miembros"} description={mode === "register" ? "Registra un grupo local en tu ámbito y define su proyecto, dictamen y ubicación." : detailId ? "Consulta los datos e integrantes autorizados del grupo." : "Consulta grupos locales, su relación con proyectos y las personas autorizadas."} area={user.area} />
    {formErrorDialog}
    {error ? <Notice tone="error" title="No se pudo completar la operación" announce>{error}</Notice> : null}
    {detailId && detailLoading ? <Notice title="Cargando grupo" announce>Estamos cargando la ficha y sus integrantes autorizados.</Notice> : null}
    {message ? <Notice tone="success" title="Cambios guardados" announce>{message}</Notice> : null}
    {mode === "consult" && admin && !detailId ? <section className="panel"><div className="registry-list-heading"><h2 className="panel-heading">Grupos por dictamen</h2><Link className="button button-secondary" href="/grupos/dictamenes">Ver</Link></div><form className="registry-filters" onSubmit={(event) => void createOpinion(event)}><FormField label="Grupo por dictamen" name="opinion-name" maxLength={255} required value={opinionName} error={opinionError} onChange={(event) => { setOpinionName(event.target.value); setOpinionError(undefined); }} /><Button type="submit" variant="secondary" loading={saving}>Agregar grupo por dictamen</Button></form></section> : null}
    {mode === "register" || editing ? <section className="panel"><h2 className="panel-heading">{editing ? `Editar grupo ${editing.name}` : "Registrar grupo"}</h2><form className="registry-form" onSubmit={save}><div className="registry-form-grid">
      <FormField label="Nombre del grupo" name="group-name" maxLength={255} required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
      <div className="field"><label htmlFor="group-project" className="field-label">Proyecto relacionado</label><select id="group-project" className="field-control" value={form.projectId} onChange={(event) => setForm({ ...form, projectId: event.target.value })}><option value="">Sin proyecto</option>{projects.map((project) => <option value={project.id} key={project.id}>{project.name}</option>)}</select></div>
      <div className="field"><label htmlFor="group-opinion" className="field-label">Grupo por dictamen</label><select id="group-opinion" className="field-control" value={form.opinionId} onChange={(event) => setForm({ ...form, opinionId: event.target.value })}><option value="">Sin dictamen</option>{opinions.map((opinion) => <option value={opinion.id} key={opinion.id}>{opinion.name}</option>)}</select></div>
      <HondurasLocationFields prefix="group" municipalityAsText department={form.department} municipality={form.municipality} onDepartmentChange={(department) => setForm((current) => ({ ...current, department }))} onMunicipalityChange={(municipality) => setForm((current) => ({ ...current, municipality }))} /><FormField label="Aldea" name="group-village" maxLength={120} value={form.village} onChange={(event) => setForm({ ...form, village: event.target.value })} /><FormField label="Caserío" name="group-hamlet" maxLength={120} value={form.hamlet} onChange={(event) => setForm({ ...form, hamlet: event.target.value })} /><FormField label="Comunidad" name="group-community" maxLength={120} value={form.community} onChange={(event) => setForm({ ...form, community: event.target.value })} />
      <label className="field registry-form-wide"><span className="field-label">Observaciones</span><textarea className="field-control field-textarea" maxLength={10000} value={form.observations} onChange={(event) => setForm({ ...form, observations: event.target.value })} /></label>
      {admin ? <div className="registry-form-wide"><AssignmentPicker enabled value={form.assignedUserIds} onChange={(assignedUserIds) => setForm({ ...form, assignedUserIds })} /></div> : null}
    </div><div className="action-row"><Button type="submit" loading={saving}>{editing ? "Guardar cambios" : "Registrar grupo"}</Button>{editing ? <Button type="button" variant="secondary" onClick={() => { router.push("/grupos"); }}>Cancelar edición</Button> : <Button type="button" variant="secondary" onClick={() => router.push("/grupos")}>Cancelar</Button>}</div></form></section> : null}
    {mode === "consult" && !detailId ? <section className="panel"><div className="registry-list-heading"><div><h2 className="panel-heading">Grupos autorizados</h2><p className="panel-description">{total.toLocaleString("es-HN")} grupos encontrados; sólo verás registros propios o asignados.</p></div><div className="registry-row-actions"><Link className="button" href="/grupos/create">Registrar grupo</Link><Button variant="secondary" onClick={() => void load()} loading={loading}>Actualizar</Button></div></div><form className="registry-filters" onSubmit={(event) => { event.preventDefault(); setPage(1); setSearch(searchInput.trim()); setFilterDepartment(departmentInput.trim()); }}><FormField label="Buscar grupo, ubicación u observaciones" name="group-search" type="search" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} /><div className="field"><label className="field-label" htmlFor="group-department-filter">Departamento</label><select className="field-control" id="group-department-filter" value={departmentInput} onChange={(event) => setDepartmentInput(event.target.value)}><option value="">Todos</option>{departments.map((department) => <option key={department}>{department}</option>)}</select></div><div className="field"><label htmlFor="group-opinion-filter" className="field-label">Grupo por dictamen</label><select id="group-opinion-filter" className="field-control" value={filterOpinionId} onChange={(event) => { setFilterOpinionId(event.target.value); setPage(1); }}><option value="">Todos</option>{opinions.map((opinion) => <option value={opinion.id} key={opinion.id}>{opinion.name}</option>)}</select></div><div className="field"><label htmlFor="group-status-filter" className="field-label">Estado</label><select id="group-status-filter" className="field-control" value={filterStatus} onChange={(event) => { setFilterStatus(event.target.value as typeof filterStatus); setPage(1); }}><option value="all">Todos</option><option value="active">Activos</option><option value="inactive">Inactivos</option></select></div><Button type="submit" variant="secondary">Aplicar filtros</Button></form><DataTable caption={`Grupos autorizados de ${user.area}`} columns={columns} rows={[...items, ...emptyOpinions.map((emptyOpinion) => ({ id: emptyOpinion.id, emptyOpinion }))]} rowKey={(group) => group.id} emptyMessage={loading ? "Cargando grupos…" : "No hay grupos que coincidan. Crea uno para empezar."} />{total > 20 ? <div className="registry-pagination"><Button variant="secondary" disabled={page === 1} onClick={() => setPage((value) => value - 1)}>Anterior</Button><span>Página {page} de {Math.ceil(total / 20)}</span><Button variant="secondary" disabled={page * 20 >= total} onClick={() => setPage((value) => value + 1)}>Siguiente</Button></div> : null}</section> : null}
    {mode === "consult" && selected ? <section className="panel"><div className="registry-list-heading"><div><Link className="button button-secondary" href="/grupos">← Volver a grupos</Link><p className="eyebrow">Detalle del grupo</p><h2 className="panel-heading">{selected.name}</h2><p className="panel-description">{selected.opinion?.name ?? "Sin dictamen"} · {selected.project?.name ?? "Sin proyecto"}</p></div><div className="registry-row-actions"><ReportExportActions csvContent={[["Nombre", "DNI", "Sexo", "Edad", "Organización", "Participaciones", "Nombre en el grupo", "Antigüedad"], ...visibleMembers.map((member) => [`${member.person.firstNames} ${member.person.lastNames}`.trim(), member.person.nationalId, member.person.sex?.name, ageAtToday(member.person.birthDate), member.person.organization, member.person._count.participations, member.nameInGroup, member.person.importedMembership ? "Antigua" : "Nueva"])].map((row) => row.map(csvCell).join(",")).join("\r\n")} fileBaseName={`integrantes-${selected.name}`} sheetName="Integrantes" /><Button variant="secondary" onClick={() => window.print()}>Imprimir / Guardar PDF</Button></div></div>{canEdit(selected) ? <form className="participation-add-form" onSubmit={addMember}><div className="field"><label className="field-label" htmlFor="group-person-search">Buscar persona autorizada</label><input id="group-person-search" className="field-control" type="search" value={personInput} maxLength={100} onChange={(event) => setPersonInput(event.target.value)} onBlur={() => setPersonQuery(personInput.trim())} /></div><div className="field"><label className="field-label" htmlFor="group-person-select">Persona</label><select id="group-person-select" className="field-control" value={personId} required onChange={(event) => setPersonId(event.target.value)}><option value="">Selecciona una persona</option>{people.map((person) => <option key={person.id} value={person.id}>{person.personCode} · {person.firstNames} {person.lastNames}</option>)}</select></div><FormField label="Nombre en el grupo (opcional)" name="group-member-name" maxLength={255} value={nameInGroup} onChange={(event) => setNameInGroup(event.target.value)} /><Button type="submit" loading={saving} disabled={!personId}>Asociar persona</Button></form> : null}<div className="registry-filters"><FormField label="Nombre o apellidos" name="group-member-name-filter" type="search" value={memberNameFilter} onChange={(event) => setMemberNameFilter(event.target.value)} /><FormField label="DNI exacto" name="group-member-document-filter" value={memberDocumentFilter} onChange={(event) => setMemberDocumentFilter(event.target.value)} /><FormField label="Organización" name="group-member-organization-filter" value={memberOrganizationFilter} onChange={(event) => setMemberOrganizationFilter(event.target.value)} /><div className="field"><label className="field-label" htmlFor="group-member-registration-filter">Antigüedad</label><select id="group-member-registration-filter" className="field-control" value={memberRegistrationFilter} onChange={(event) => setMemberRegistrationFilter(event.target.value as typeof memberRegistrationFilter)}><option value="">Todas</option><option value="new">Nueva</option><option value="old">Antigua</option></select></div><Button type="button" variant="secondary" onClick={() => { setMemberNameFilter(""); setMemberDocumentFilter(""); setMemberOrganizationFilter(""); setMemberRegistrationFilter(""); }}>Limpiar filtros</Button><span className="panel-description">{visibleMembers.length} de {members.length} personas</span></div><DataTable caption={`Miembros de ${selected.name}`} columns={[{ key: "name", header: "Nombre", render: (member) => `${member.person.firstNames} ${member.person.lastNames}` }, { key: "nationalId", header: "DNI", render: (member) => member.person.nationalId ?? "—" }, { key: "sex", header: "Sexo", render: (member) => member.person.sex?.name ?? "—" }, { key: "age", header: "Edad", render: (member) => ageAtToday(member.person.birthDate) || "—" }, { key: "organization", header: "Organización", render: (member) => member.person.organization ?? "—" }, { key: "participations", header: "Participaciones", render: (member) => member.person._count.participations.toLocaleString("es-HN") }, { key: "nameInGroup", header: "Nombre en el grupo" }, { key: "registrationType", header: "Antigüedad", render: (member) => member.person.importedMembership ? "Antigua" : "Nueva" }, { key: "id", header: "Acciones", render: (member) => member.canDeactivate && canEdit(selected) ? <Button variant="secondary" onClick={() => void deactivateMember(member.id)} disabled={saving}>Desactivar</Button> : null }]} rows={visibleMembers} rowKey={(member) => member.id} emptyMessage="No se encontraron personas con los filtros seleccionados." /></section> : null}
    <ConfirmationDialog open={pendingStatus !== null} title={pendingStatus?.status === "active" ? "Eliminar grupo" : "Reactivar grupo"} description={pendingStatus?.status === "active" ? `“${pendingStatus.name}” se desactivará para que no aparezca en nuevos registros. Sus integrantes y su historial se conservarán.` : `“${pendingStatus?.name ?? ""}” volverá a estar disponible para nuevos registros.`} confirmLabel={pendingStatus?.status === "active" ? "Eliminar grupo" : "Reactivar grupo"} destructive={pendingStatus?.status === "active"} onConfirm={() => pendingStatus && void toggleStatus(pendingStatus)} onCancel={() => setPendingStatus(null)} />
  </div>;
}
