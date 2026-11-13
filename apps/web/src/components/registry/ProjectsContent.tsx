"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { ConfirmationDialog } from "@/components/ui/ConfirmationDialog";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { FormField } from "@/components/ui/FormField";
import { Notice } from "@/components/ui/Notice";
import { RegistryAccessState, RegistryHeader, useRegistryAccess } from "@/components/registry/RegistryAccess";
import { registryApi, type Project } from "@/lib/registry-api";

type ProjectForm = { name: string; code: string; implementingOrganization: string; donor: string; startDate: string; endDate: string; generalObjective: string; targetPopulation: string; geographicCoverage: string; monitoringLead: string };
const emptyForm: ProjectForm = { name: "", code: "", implementingOrganization: "", donor: "", startDate: "", endDate: "", generalObjective: "", targetPopulation: "", geographicCoverage: "", monitoringLead: "" };
const projectForm = (project: Project): ProjectForm => ({
  name: project.name, code: project.code ?? "", implementingOrganization: project.implementingOrganization,
  donor: project.donor ?? "", startDate: project.startDate.slice(0, 10), endDate: project.endDate?.slice(0, 10) ?? "",
  generalObjective: project.generalObjective ?? "", targetPopulation: project.targetPopulation ?? "",
  geographicCoverage: project.geographicCoverage ?? "", monitoringLead: project.monitoringLead ?? "",
});

export function ProjectsContent() {
  const { status, user } = useRegistryAccess();
  const admin = user?.role === "administrador";
  const [items, setItems] = useState<Project[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [filterStatus, setFilterStatus] = useState<"all" | "active" | "inactive">("active");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [form, setForm] = useState<ProjectForm>(emptyForm);
  const [editing, setEditing] = useState<Project | null>(null);
  const [closing, setClosing] = useState<Project | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await registryApi.projects(search, admin ? filterStatus : "active", page);
      setItems(result.items);
      setTotal(result.total);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudieron cargar los proyectos.");
    } finally { setLoading(false); }
  }, [admin, filterStatus, page, search]);

  useEffect(() => { if (status === "authenticated") void load(); }, [status, load]);

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true); setError(null); setMessage(null);
    try {
      if (editing) await registryApi.updateProject(editing.id, form);
      else await registryApi.createProject(form);
      setEditing(null); setForm(emptyForm); setMessage(editing ? "Se guardaron los cambios del proyecto." : "Se creó el proyecto.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo guardar el proyecto.");
    } finally { setSaving(false); }
  }

  async function handleClose() {
    if (!closing) return;
    setSaving(true); setError(null); setMessage(null);
    try {
      await registryApi.closeProject(closing.id);
      setMessage("Se cerró el proyecto. Su historial permanece disponible para consulta.");
      setClosing(null); await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo cerrar el proyecto.");
    } finally { setSaving(false); }
  }

  const columns: DataTableColumn<Project>[] = [
    { key: "name", header: "Proyecto" },
    { key: "code", header: "Código" },
    { key: "implementingOrganization", header: "Organización ejecutora" },
    { key: "startDate", header: "Período", render: (project) => `${project.startDate.slice(0, 10)}${project.endDate ? ` – ${project.endDate.slice(0, 10)}` : " en curso"}` },
    { key: "status", header: "Estado", render: (project) => <span className="status-pill">{project.status === "active" ? "Activo" : "Cerrado"}</span> },
    { key: "id", header: "Acciones", render: (project) => admin && project.status === "active" ? <div className="registry-row-actions"><Button variant="secondary" onClick={() => { setEditing(project); setForm(projectForm(project)); }}>Editar</Button><Button variant="secondary" onClick={() => setClosing(project)}>Cerrar proyecto</Button></div> : null },
  ];

  if (status !== "authenticated" || !user) return <RegistryAccessState status={status} />;

  return (
    <div className="registry-workspace">
      <RegistryHeader eyebrow="Registro · proyectos" title="Proyectos" description="Consulta proyectos de tu ámbito. La administración puede crear, actualizar y cerrar proyectos sin eliminar su historial." area={user.area} />
      {error ? <Notice tone="error" title="No se pudo completar la operación" announce>{error}</Notice> : null}
      {message ? <Notice tone="success" title="Proyecto actualizado" announce>{message}</Notice> : null}
      {admin ? <section className="panel" aria-labelledby="project-form-title">
        <h2 id="project-form-title" className="panel-heading">{editing ? "Editar proyecto" : "Crear proyecto"}</h2>
        <form className="registry-form" onSubmit={handleSave}>
          <div className="registry-form-grid">
            <FormField label="Nombre del proyecto" name="project-name" maxLength={255} required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
            <FormField label="Código institucional" name="project-code" maxLength={80} value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value })} />
            <FormField label="Organización ejecutora" name="project-organization" maxLength={255} required value={form.implementingOrganization} onChange={(event) => setForm({ ...form, implementingOrganization: event.target.value })} />
            <FormField label="Donante" name="project-donor" maxLength={255} value={form.donor} onChange={(event) => setForm({ ...form, donor: event.target.value })} />
            <FormField label="Fecha de inicio" name="project-start" type="date" required value={form.startDate} onChange={(event) => setForm({ ...form, startDate: event.target.value })} />
            <FormField label="Fecha de finalización" name="project-end" type="date" value={form.endDate} onChange={(event) => setForm({ ...form, endDate: event.target.value })} />
            <FormField label="Responsable de monitoreo" name="project-lead" maxLength={255} value={form.monitoringLead} onChange={(event) => setForm({ ...form, monitoringLead: event.target.value })} />
            <label className="field registry-form-wide"><span className="field-label">Objetivo general</span><textarea className="field-control field-textarea" maxLength={10000} value={form.generalObjective} onChange={(event) => setForm({ ...form, generalObjective: event.target.value })} /></label>
            <label className="field"><span className="field-label">Población objetivo</span><textarea className="field-control field-textarea" maxLength={10000} value={form.targetPopulation} onChange={(event) => setForm({ ...form, targetPopulation: event.target.value })} /></label>
            <label className="field"><span className="field-label">Cobertura geográfica</span><textarea className="field-control field-textarea" maxLength={10000} value={form.geographicCoverage} onChange={(event) => setForm({ ...form, geographicCoverage: event.target.value })} /></label>
          </div>
          <div className="action-row"><Button type="submit" loading={saving}>{editing ? "Guardar cambios" : "Crear proyecto"}</Button>{editing ? <Button variant="secondary" onClick={() => { setEditing(null); setForm(emptyForm); }}>Cancelar edición</Button> : null}</div>
        </form>
      </section> : null}
      <section className="panel" aria-labelledby="projects-list-title">
        <div className="registry-list-heading"><div><h2 id="projects-list-title" className="panel-heading">Proyectos de {user.area}</h2><p className="panel-description">{total} proyecto{total === 1 ? "" : "s"}</p></div><Button variant="secondary" onClick={() => void load()} loading={loading}>Actualizar</Button></div>
        <form className="registry-filters" onSubmit={(event) => { event.preventDefault(); setPage(1); setSearch(searchInput.trim()); }}><FormField label="Buscar proyecto" name="project-search" type="search" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} /><Button variant="secondary" type="submit">Buscar</Button>{admin ? <div className="field"><label className="field-label" htmlFor="project-status-filter">Estado</label><select id="project-status-filter" className="field-control" value={filterStatus} onChange={(event) => { setFilterStatus(event.target.value as typeof filterStatus); setPage(1); }}><option value="active">Activos</option><option value="inactive">Cerrados</option><option value="all">Todos</option></select></div> : null}</form>
        <DataTable caption={`Proyectos de ${user.area}`} columns={columns} rows={items} rowKey={(project) => project.id} emptyMessage={loading ? "Cargando proyectos…" : admin ? "Aún no hay proyectos en este ámbito. Puedes crear el primero arriba." : "No hay proyectos activos disponibles en este ámbito."} />
        {total > 20 ? <div className="registry-pagination"><Button variant="secondary" disabled={page === 1} onClick={() => setPage((value) => value - 1)}>Anterior</Button><span>Página {page} de {Math.ceil(total / 20)}</span><Button variant="secondary" disabled={page * 20 >= total} onClick={() => setPage((value) => value + 1)}>Siguiente</Button></div> : null}
      </section>
      <ConfirmationDialog open={closing !== null} title="Cerrar proyecto" description={`El proyecto “${closing?.name ?? ""}” conservará actividades y registros vinculados. No se podrán crear nuevas actividades en él.`} confirmLabel="Cerrar proyecto" destructive onConfirm={() => void handleClose()} onCancel={() => setClosing(null)} />
    </div>
  );
}
