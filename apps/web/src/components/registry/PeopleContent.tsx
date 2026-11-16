"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { ConfirmationDialog } from "@/components/ui/ConfirmationDialog";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { FormField } from "@/components/ui/FormField";
import { Notice } from "@/components/ui/Notice";
import { AssignmentPicker } from "@/components/registry/AssignmentPicker";
import { RegistryAccessState, RegistryHeader, useRegistryAccess } from "@/components/registry/RegistryAccess";
import { registryApi, type CatalogItem, type Person, type PersonRow } from "@/lib/registry-api";

type PersonForm = { firstNames: string; lastNames: string; nationalId: string; sexCatalogId: string; birthDate: string; ethnicGroup: string; disability: string; phone: string; email: string; department: string; municipality: string; village: string; hamlet: string; community: string; organization: string; jobRole: string; observations: string; assignedUserIds: string[] };
const blank: PersonForm = { firstNames: "", lastNames: "", nationalId: "", sexCatalogId: "", birthDate: "", ethnicGroup: "", disability: "", phone: "", email: "", department: "", municipality: "", village: "", hamlet: "", community: "", organization: "", jobRole: "", observations: "", assignedUserIds: [] };
function toForm(person: Person): PersonForm { return { firstNames: person.firstNames, lastNames: person.lastNames, nationalId: person.nationalId ?? "", sexCatalogId: person.sexCatalogId ?? "", birthDate: person.birthDate?.slice(0, 10) ?? "", ethnicGroup: person.ethnicGroup ?? "", disability: person.disability ?? "", phone: person.phone ?? "", email: person.email ?? "", department: person.department ?? "", municipality: person.municipality ?? "", village: person.village ?? "", hamlet: person.hamlet ?? "", community: person.community ?? "", organization: person.organization ?? "", jobRole: person.jobRole ?? "", observations: person.observations ?? "", assignedUserIds: person.assignments.map((assignment) => assignment.userId) }; }

export function PeopleContent() {
  const { status, user } = useRegistryAccess();
  const admin = user?.role === "administrador";
  const [items, setItems] = useState<PersonRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [filterStatus, setFilterStatus] = useState<"all" | "active" | "inactive">("all");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [sexCatalog, setSexCatalog] = useState<CatalogItem[]>([]);
  const [form, setForm] = useState<PersonForm>(blank);
  const [editing, setEditing] = useState<Person | null>(null);
  const [pending, setPending] = useState<PersonRow | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [queryPersonHandled, setQueryPersonHandled] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try { const result = await registryApi.people(search, filterStatus, page); setItems(result.items); setTotal(result.total); setError(null); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudieron cargar las personas."); }
    finally { setLoading(false); }
  }, [filterStatus, page, search]);
  useEffect(() => { if (status === "authenticated") { void load(); void registryApi.catalogs("sex").then((items) => setSexCatalog(items.filter((item) => item.isActive))).catch(() => setSexCatalog([])); } }, [load, status]);

  useEffect(() => {
    if (status !== "authenticated" || queryPersonHandled) return;
    setQueryPersonHandled(true);
    const requestedId = new URLSearchParams(window.location.search).get("person");
    if (!requestedId) return;
    void registryApi.person(requestedId).then((person) => { setEditing(person); setForm(toForm(person)); })
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "No se pudo abrir la ficha solicitada."));
  }, [queryPersonHandled, status]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(null); setMessage(null);
    const { assignedUserIds, ...fields } = form;
    try {
      if (editing) await registryApi.updatePerson(editing.id, { ...fields, ...(admin ? { assignedUserIds } : {}) });
      else await registryApi.createPerson({ ...fields, ...(admin ? { assignedUserIds } : {}) });
      setMessage(editing ? "Se actualizaron los datos de la persona." : "Se creó la ficha de persona."); setEditing(null); setForm(blank); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo guardar la ficha."); }
    finally { setSaving(false); }
  }

  async function startEdit(row: PersonRow) {
    setError(null);
    try { const person = await registryApi.person(row.id); setEditing(person); setForm(toForm(person)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo abrir la ficha."); }
  }

  async function toggleStatus() {
    if (!pending) return;
    const person = pending; setPending(null); setSaving(true); setError(null); setMessage(null);
    try { await registryApi.setPersonStatus(person.id, person.status === "active" ? "inactive" : "active"); setMessage(person.status === "active" ? "La ficha quedó inactiva; su historial se conserva." : "La ficha volvió a estar activa."); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo cambiar el estado de la ficha."); }
    finally { setSaving(false); }
  }

  const columns: DataTableColumn<PersonRow>[] = [
    { key: "personCode", header: "Código" },
    { key: "lastNames", header: "Nombre", render: (person) => `${person.firstNames} ${person.lastNames}` },
    { key: "nationalId", header: "Documento" },
    { key: "organization", header: "Organización" },
    { key: "status", header: "Estado", render: (person) => <span className="status-pill">{person.status === "active" ? "Activa" : "Inactiva"}</span> },
    { key: "id", header: "Acciones", render: (person) => <div className="registry-row-actions"><Button variant="secondary" onClick={() => void startEdit(person)}>Ver / editar</Button><Button variant="secondary" onClick={() => setPending(person)}>{person.status === "active" ? "Desactivar" : "Reactivar"}</Button></div> },
  ];

  if (status !== "authenticated" || !user) return <RegistryAccessState status={status} />;
  return (
    <div className="registry-workspace">
      <RegistryHeader eyebrow="Registro · personas" title="Personas" description="Crea y administra fichas dentro de tu ámbito. Las búsquedas y los documentos quedan limitados a los registros autorizados." area={user.area} />
      {error ? <Notice tone="error" title="No se pudo completar la operación" announce>{error}</Notice> : null}
      {message ? <Notice tone="success" title="Ficha actualizada" announce>{message}</Notice> : null}
      <section className="panel" aria-labelledby="person-form-title"><h2 id="person-form-title" className="panel-heading">{editing ? `Ficha ${editing.personCode}` : "Nueva persona"}</h2><form className="registry-form" onSubmit={save}>
        <div className="registry-form-grid">
          <FormField label="Nombres" name="person-first-names" maxLength={255} required value={form.firstNames} onChange={(event) => setForm({ ...form, firstNames: event.target.value })} />
          <FormField label="Apellidos" name="person-last-names" maxLength={255} required value={form.lastNames} onChange={(event) => setForm({ ...form, lastNames: event.target.value })} />
          <FormField label="DNI / documento (opcional)" name="person-document" maxLength={40} value={form.nationalId} onChange={(event) => setForm({ ...form, nationalId: event.target.value })} />
          <div className="field"><label htmlFor="person-sex" className="field-label">Sexo</label><select id="person-sex" className="field-control" value={form.sexCatalogId} onChange={(event) => setForm({ ...form, sexCatalogId: event.target.value })}><option value="">Sin especificar</option>{editing?.sexCatalogId && editing.sex && !sexCatalog.some((item) => item.id === editing.sexCatalogId) ? <option value={editing.sexCatalogId}>{editing.sex.name} · opción inactiva</option> : null}{sexCatalog.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
          <FormField label="Fecha de nacimiento" name="person-birth-date" type="date" value={form.birthDate} onChange={(event) => setForm({ ...form, birthDate: event.target.value })} />
          <FormField label="Pueblo o etnia" name="person-ethnic-group" maxLength={255} value={form.ethnicGroup} onChange={(event) => setForm({ ...form, ethnicGroup: event.target.value })} />
          <FormField label="Discapacidad (opcional)" name="person-disability" maxLength={255} value={form.disability} onChange={(event) => setForm({ ...form, disability: event.target.value })} />
          <FormField label="Teléfono" name="person-phone" type="tel" maxLength={80} value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} />
          <FormField label="Correo" name="person-email" type="email" maxLength={254} value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
          <FormField label="Departamento" name="person-department" maxLength={120} value={form.department} onChange={(event) => setForm({ ...form, department: event.target.value })} />
          <FormField label="Municipio" name="person-municipality" maxLength={120} value={form.municipality} onChange={(event) => setForm({ ...form, municipality: event.target.value })} />
          <FormField label="Aldea" name="person-village" maxLength={120} value={form.village} onChange={(event) => setForm({ ...form, village: event.target.value })} />
          <FormField label="Caserío" name="person-hamlet" maxLength={120} value={form.hamlet} onChange={(event) => setForm({ ...form, hamlet: event.target.value })} />
          <FormField label="Comunidad" name="person-community" maxLength={120} value={form.community} onChange={(event) => setForm({ ...form, community: event.target.value })} />
          <FormField label="Organización" name="person-organization" maxLength={255} value={form.organization} onChange={(event) => setForm({ ...form, organization: event.target.value })} />
          <FormField label="Cargo o rol" name="person-job-role" maxLength={255} value={form.jobRole} onChange={(event) => setForm({ ...form, jobRole: event.target.value })} />
          <label className="field registry-form-wide"><span className="field-label">Observaciones</span><textarea className="field-control field-textarea" maxLength={10000} value={form.observations} onChange={(event) => setForm({ ...form, observations: event.target.value })} /></label>
          {admin ? <div className="registry-form-wide"><AssignmentPicker enabled={admin} value={form.assignedUserIds} onChange={(assignedUserIds) => setForm({ ...form, assignedUserIds })} /></div> : null}
        </div>
        <div className="action-row"><Button type="submit" loading={saving}>{editing ? "Guardar cambios" : "Crear ficha"}</Button>{editing ? <Button variant="secondary" onClick={() => { setEditing(null); setForm(blank); }}>Cancelar edición</Button> : null}</div>
      </form></section>
      <section className="panel" aria-labelledby="people-list-title"><div className="registry-list-heading"><div><h2 id="people-list-title" className="panel-heading">Personas autorizadas de {user.area}</h2><p className="panel-description">{total} ficha{total === 1 ? "" : "s"} disponible{total === 1 ? "" : "s"}</p></div><Button variant="secondary" onClick={() => void load()} loading={loading}>Actualizar</Button></div>
        <form className="registry-filters" onSubmit={(event) => { event.preventDefault(); setPage(1); setSearch(searchInput.trim()); }}><FormField label="Buscar por nombre o documento" name="people-search" type="search" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} /><Button type="submit" variant="secondary">Buscar</Button><div className="field"><label className="field-label" htmlFor="people-status">Estado</label><select id="people-status" className="field-control" value={filterStatus} onChange={(event) => { setFilterStatus(event.target.value as typeof filterStatus); setPage(1); }}><option value="all">Todas</option><option value="active">Activas</option><option value="inactive">Inactivas</option></select></div></form>
        <DataTable caption={`Personas autorizadas de ${user.area}`} columns={columns} rows={items} rowKey={(person) => person.id} emptyMessage={loading ? "Cargando fichas…" : "No hay personas que coincidan. Crea una ficha o revisa tus filtros."} />
        {total > 20 ? <div className="registry-pagination"><Button variant="secondary" disabled={page === 1} onClick={() => setPage((value) => value - 1)}>Anterior</Button><span>Página {page} de {Math.ceil(total / 20)}</span><Button variant="secondary" disabled={page * 20 >= total} onClick={() => setPage((value) => value + 1)}>Siguiente</Button></div> : null}
      </section>
      <ConfirmationDialog open={pending !== null} title={pending?.status === "active" ? "Desactivar ficha" : "Reactivar ficha"} description={pending?.status === "active" ? `La ficha ${pending?.personCode ?? ""} quedará inactiva y no aparecerá en nuevos registros. Su historial se conservará.` : `La ficha ${pending?.personCode ?? ""} volverá a estar disponible.`} confirmLabel={pending?.status === "active" ? "Desactivar" : "Reactivar"} destructive={pending?.status === "active"} onConfirm={() => void toggleStatus()} onCancel={() => setPending(null)} />
    </div>
  );
}
