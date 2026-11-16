"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AssignmentPicker } from "@/components/registry/AssignmentPicker";
import { RegistryAccessState, RegistryHeader, useRegistryAccess } from "@/components/registry/RegistryAccess";
import { Button } from "@/components/ui/Button";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { FormField } from "@/components/ui/FormField";
import { Notice } from "@/components/ui/Notice";
import { ReportExportActions } from "@/components/registry/ReportExportActions";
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

export function GroupsContent() {
  const { status, user } = useRegistryAccess();
  const admin = user?.role === "administrador";
  const [items, setItems] = useState<RegistryGroup[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [opinions, setOpinions] = useState<GroupOpinion[]>([]);
  const [selected, setSelected] = useState<RegistryGroup | null>(null);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [form, setForm] = useState<Form>(empty);
  const [editing, setEditing] = useState<RegistryGroup | null>(null);
  const [opinionName, setOpinionName] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [personInput, setPersonInput] = useState("");
  const [personQuery, setPersonQuery] = useState("");
  const [people, setPeople] = useState<PersonRow[]>([]);
  const [personId, setPersonId] = useState("");
  const [nameInGroup, setNameInGroup] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [queryGroupHandled, setQueryGroupHandled] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try { const result = await registryApi.groups(search, "all", 1); setItems(result.items); setError(null); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudieron cargar los grupos."); }
    finally { setLoading(false); }
  }, [search]);
  const loadMembers = useCallback(async (id: string) => { try { setMembers(await registryApi.groupMembers(id)); } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudieron cargar los miembros."); } }, []);

  useEffect(() => {
    if (status !== "authenticated") return;
    void load();
    void registryApi.projects("", "active", 1).then((result) => setProjects(result.items)).catch(() => setProjects([]));
    void registryApi.groupOpinions().then(setOpinions).catch(() => setOpinions([]));
  }, [load, status]);
  useEffect(() => {
    if (status !== "authenticated" || queryGroupHandled) return;
    setQueryGroupHandled(true);
    const requestedId = new URLSearchParams(window.location.search).get("group");
    if (!requestedId) return;
    void registryApi.group(requestedId).then((group) => { setSelected(group); return loadMembers(group.id); })
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "No se pudo abrir el grupo solicitado."));
  }, [loadMembers, queryGroupHandled, status]);
  useEffect(() => {
    if (!personQuery) { setPeople([]); return; }
    let cancelled = false;
    void registryApi.people(personQuery, "active", 1).then((result) => { if (!cancelled) setPeople(result.items); }).catch(() => { if (!cancelled) setPeople([]); });
    return () => { cancelled = true; };
  }, [personQuery]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(null); setMessage(null);
    try {
      if (editing) await registryApi.updateGroup(editing.id, { ...form, ...(admin ? {} : { assignedUserIds: undefined }) });
      else await registryApi.createGroup({ ...form, ...(admin ? {} : { assignedUserIds: undefined }) });
      setForm(empty); setEditing(null); setMessage(editing ? "Grupo actualizado." : "Grupo creado."); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo guardar el grupo."); }
    finally { setSaving(false); }
  }

  async function createOpinion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(null);
    try { const created = await registryApi.createGroupOpinion({ name: opinionName }); setOpinions((current) => [...current, created].sort((a, b) => a.name.localeCompare(b.name))); setForm((current) => ({ ...current, opinionId: created.id })); setOpinionName(""); setMessage("Dictamen creado."); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo crear el dictamen."); }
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
    try { await registryApi.setGroupStatus(group.id, group.status === "active" ? "inactive" : "active"); setMessage(group.status === "active" ? "Grupo desactivado; se conservaron sus relaciones." : "Grupo reactivado."); await load(); if (selected?.id === group.id) setSelected({ ...group, status: group.status === "active" ? "inactive" : "active" }); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo cambiar el estado."); }
    finally { setSaving(false); }
  }

  const canEdit = (group: RegistryGroup) => admin || group.createdById === user?.id || group.assignments.some((item) => item.userId === user?.id);
  const columns: DataTableColumn<RegistryGroup>[] = [
    { key: "name", header: "Grupo" }, { key: "opinion", header: "Dictamen", render: (group) => group.opinion?.name ?? "—" },
    { key: "project", header: "Proyecto", render: (group) => group.project?.name ?? "—" },
    { key: "municipality", header: "Ubicación", render: (group) => [group.department, group.municipality, group.community].filter(Boolean).join(" · ") || "—" },
    { key: "_count", header: "Miembros", render: (group) => group._count.members },
    { key: "status", header: "Estado", render: (group) => group.status === "active" ? "Activo" : "Inactivo" },
    { key: "id", header: "Acciones", render: (group) => <div className="registry-row-actions"><Button variant="secondary" onClick={() => { setSelected(group); void loadMembers(group.id); }}>Detalle</Button>{canEdit(group) ? <><Button variant="secondary" onClick={() => { setEditing(group); setForm({ name: group.name, projectId: group.projectId ?? "", opinionId: group.opinionId ?? "", department: group.department ?? "", municipality: group.municipality ?? "", village: group.village ?? "", hamlet: group.hamlet ?? "", community: group.community ?? "", observations: group.observations ?? "", assignedUserIds: group.assignments.map((item) => item.userId) }); }}>Editar</Button><Button variant="secondary" onClick={() => void toggleStatus(group)} disabled={saving}>{group.status === "active" ? "Desactivar" : "Reactivar"}</Button></> : null}</div> },
  ];

  if (status !== "authenticated" || !user) return <RegistryAccessState status={status} />;
  return <div className="registry-workspace">
    <RegistryHeader eyebrow="Gestión · CADE" title="Grupos y miembros" description="Organiza grupos locales y relaciónalos con proyectos, dictámenes y personas autorizadas." area={user.area} />
    {error ? <Notice tone="error" title="No se pudo completar la operación" announce>{error}</Notice> : null}
    {message ? <Notice tone="success" title="Cambios guardados" announce>{message}</Notice> : null}
    {admin ? <section className="panel"><h2 className="panel-heading">Dictámenes de grupo</h2><form className="registry-filters" onSubmit={(event) => void createOpinion(event)}><FormField label="Nombre del dictamen" name="opinion-name" maxLength={255} required value={opinionName} onChange={(event) => setOpinionName(event.target.value)} /><Button type="submit" variant="secondary" loading={saving}>Agregar dictamen</Button></form><p className="panel-description">{opinions.map((opinion) => opinion.name).join(" · ") || "Aún no hay dictámenes configurados."}</p></section> : null}
    <section className="panel"><h2 className="panel-heading">{editing ? "Editar grupo" : "Crear grupo local"}</h2><form className="registry-form" onSubmit={save}><div className="registry-form-grid">
      <FormField label="Nombre del grupo" name="group-name" maxLength={255} required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
      <div className="field"><label htmlFor="group-project" className="field-label">Proyecto relacionado</label><select id="group-project" className="field-control" value={form.projectId} onChange={(event) => setForm({ ...form, projectId: event.target.value })}><option value="">Sin proyecto</option>{projects.map((project) => <option value={project.id} key={project.id}>{project.name}</option>)}</select></div>
      <div className="field"><label htmlFor="group-opinion" className="field-label">Dictamen</label><select id="group-opinion" className="field-control" value={form.opinionId} onChange={(event) => setForm({ ...form, opinionId: event.target.value })}><option value="">Sin dictamen</option>{opinions.map((opinion) => <option value={opinion.id} key={opinion.id}>{opinion.name}</option>)}</select></div>
      <FormField label="Departamento" name="group-department" maxLength={120} value={form.department} onChange={(event) => setForm({ ...form, department: event.target.value })} /><FormField label="Municipio" name="group-municipality" maxLength={120} value={form.municipality} onChange={(event) => setForm({ ...form, municipality: event.target.value })} /><FormField label="Aldea" name="group-village" maxLength={120} value={form.village} onChange={(event) => setForm({ ...form, village: event.target.value })} /><FormField label="Caserío" name="group-hamlet" maxLength={120} value={form.hamlet} onChange={(event) => setForm({ ...form, hamlet: event.target.value })} /><FormField label="Comunidad" name="group-community" maxLength={120} value={form.community} onChange={(event) => setForm({ ...form, community: event.target.value })} />
      <label className="field registry-form-wide"><span className="field-label">Observaciones</span><textarea className="field-control field-textarea" maxLength={10000} value={form.observations} onChange={(event) => setForm({ ...form, observations: event.target.value })} /></label>
      {admin ? <div className="registry-form-wide"><AssignmentPicker enabled value={form.assignedUserIds} onChange={(assignedUserIds) => setForm({ ...form, assignedUserIds })} /></div> : null}
    </div><div className="action-row"><Button type="submit" loading={saving}>{editing ? "Guardar cambios" : "Crear grupo"}</Button>{editing ? <Button variant="secondary" onClick={() => { setEditing(null); setForm(empty); }}>Cancelar</Button> : null}</div></form></section>
    <section className="panel"><div className="registry-list-heading"><div><h2 className="panel-heading">Grupos autorizados</h2><p className="panel-description">{items.length} en esta página; sólo verás registros propios o asignados.</p></div><Button variant="secondary" onClick={() => void load()} loading={loading}>Actualizar</Button></div><form className="registry-filters" onSubmit={(event) => { event.preventDefault(); setSearch(searchInput.trim()); }}><FormField label="Buscar grupo o ubicación" name="group-search" type="search" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} /><Button type="submit" variant="secondary">Buscar</Button></form><DataTable caption={`Grupos autorizados de ${user.area}`} columns={columns} rows={items} rowKey={(group) => group.id} emptyMessage={loading ? "Cargando grupos…" : "No hay grupos que coincidan. Crea uno para empezar."} /></section>
    {selected ? <section className="panel"><div className="registry-list-heading"><div><p className="eyebrow">Detalle del grupo</p><h2 className="panel-heading">{selected.name}</h2><p className="panel-description">{selected.opinion?.name ?? "Sin dictamen"} · {selected.project?.name ?? "Sin proyecto"}</p></div><div className="registry-row-actions"><ReportExportActions csvContent={[["Nombre", "DNI", "Sexo", "Edad", "Organización", "Participaciones", "Nombre en el grupo"], ...members.map((member) => [`${member.person.firstNames} ${member.person.lastNames}`.trim(), member.person.nationalId, member.person.sex?.name, ageAtToday(member.person.birthDate), member.person.organization, member.person._count.participations, member.nameInGroup])].map((row) => row.map(csvCell).join(",")).join("\r\n")} fileBaseName={`integrantes-${selected.name}`} sheetName="Integrantes" /><Button variant="secondary" onClick={() => setSelected(null)}>Cerrar detalle</Button></div></div>{canEdit(selected) ? <form className="participation-add-form" onSubmit={addMember}><div className="field"><label className="field-label" htmlFor="group-person-search">Buscar persona autorizada</label><input id="group-person-search" className="field-control" type="search" value={personInput} maxLength={100} onChange={(event) => setPersonInput(event.target.value)} onBlur={() => setPersonQuery(personInput.trim())} /></div><div className="field"><label className="field-label" htmlFor="group-person-select">Persona</label><select id="group-person-select" className="field-control" value={personId} required onChange={(event) => setPersonId(event.target.value)}><option value="">Selecciona una persona</option>{people.map((person) => <option key={person.id} value={person.id}>{person.personCode} · {person.firstNames} {person.lastNames}</option>)}</select></div><FormField label="Nombre en el grupo (opcional)" name="group-member-name" maxLength={255} value={nameInGroup} onChange={(event) => setNameInGroup(event.target.value)} /><Button type="submit" loading={saving} disabled={!personId}>Asociar persona</Button></form> : null}<DataTable caption={`Miembros de ${selected.name}`} columns={[{ key: "person", header: "Nombre", render: (member) => `${member.person.firstNames} ${member.person.lastNames}` }, { key: "person", header: "DNI", render: (member) => member.person.nationalId ?? "—" }, { key: "person", header: "Sexo", render: (member) => member.person.sex?.name ?? "—" }, { key: "person", header: "Edad", render: (member) => ageAtToday(member.person.birthDate) || "—" }, { key: "person", header: "Organización", render: (member) => member.person.organization ?? "—" }, { key: "person", header: "Participaciones", render: (member) => member.person._count.participations.toLocaleString("es-HN") }, { key: "nameInGroup", header: "Nombre en el grupo" }, { key: "id", header: "Acciones", render: (member) => canEdit(selected) ? <Button variant="secondary" onClick={() => void deactivateMember(member.id)} disabled={saving}>Desactivar</Button> : null }]} rows={members} rowKey={(member) => member.id} emptyMessage="Este grupo aún no tiene miembros autorizados." /></section> : null}
  </div>;
}
