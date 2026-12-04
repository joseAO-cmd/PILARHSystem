"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { ConfirmationDialog } from "@/components/ui/ConfirmationDialog";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { FormField } from "@/components/ui/FormField";
import { useFormErrorDialog } from "@/components/ui/FormErrorDialog";
import { Notice } from "@/components/ui/Notice";
import { RegistryAccessState, RegistryHeader, useRegistryAccess } from "@/components/registry/RegistryAccess";
import { extraRegistryApi, registryApi, type Project } from "@/lib/registry-api";

type ProjectForm = { status: "active" | "closed"; name: string; code: string; implementingOrganization: string; donor: string; startDate: string; endDate: string; generalObjective: string; targetPopulation: string; geographicCoverage: string; monitoringLead: string };
const emptyForm: ProjectForm = { status: "active", name: "", code: "", implementingOrganization: "", donor: "", startDate: "", endDate: "", generalObjective: "", targetPopulation: "", geographicCoverage: "", monitoringLead: "" };
const projectForm = (project: Project): ProjectForm => ({
  status: project.status, name: project.name, code: project.code ?? "", implementingOrganization: project.implementingOrganization,
  donor: project.donor ?? "", startDate: project.startDate.slice(0, 10), endDate: project.endDate?.slice(0, 10) ?? "",
  generalObjective: project.generalObjective ?? "", targetPopulation: project.targetPopulation ?? "",
  geographicCoverage: project.geographicCoverage ?? "", monitoringLead: project.monitoringLead ?? "",
});

export function ProjectsContent({ detailId, mode = "list", extras = false }: { detailId?: string; mode?: "list" | "create" | "edit"; extras?: boolean } = {}) {
  const router = useRouter();
  const api = extras ? extraRegistryApi : registryApi;
  const base = extras ? "/psdel/registro/proyectos-extras" : "/proyectos";
  const activityBase = extras ? "/psdel/registro/actividades-extras" : "/actividades";
  const { status, user } = useRegistryAccess(false, extras ? "PSDEL" : "CADE");
  const admin = user?.role === "administrador";
  const [items, setItems] = useState<Project[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [filterStatus, setFilterStatus] = useState<"all" | "active" | "inactive">("active");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [form, setForm] = useState<ProjectForm>(emptyForm);
  const [editing, setEditing] = useState<Project | null>(null);
  const [selected, setSelected] = useState<Project | null>(null);
  const [closing, setClosing] = useState<Project | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { formErrorDialog, reportFormError } = useFormErrorDialog(setError);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await api.projects(search, admin ? filterStatus : "active", page);
      setItems(result.items);
      setTotal(result.total);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudieron cargar los proyectos.");
    } finally { setLoading(false); }
  }, [admin, api, filterStatus, page, search]);

  useEffect(() => { if (status === "authenticated" && !detailId && mode === "list") void load(); }, [detailId, status, load, mode]);
  useEffect(() => {
    if (status !== "authenticated" || !detailId) return;
    let cancelled = false;
    setDetailLoading(true);
    void api.project(detailId).then((project) => { if (cancelled) return;
      if (mode !== "edit") { setSelected(project); return; }
      if (!admin || project.status === "closed") { setError("Este proyecto no se puede editar."); return; }
      setEditing(project);
      setForm(projectForm(project)); })
      .catch((cause: unknown) => { if (!cancelled) setError(cause instanceof Error ? cause.message : "No se pudo abrir el proyecto."); })
      .finally(() => { if (!cancelled) setDetailLoading(false); });
    return () => { cancelled = true; };
  }, [admin, api, detailId, mode, status]);

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true); setError(null); setMessage(null);
    try {
      const data = { ...form, endDate: form.endDate || undefined };
      const saved = editing ? await api.updateProject(editing.id, data) : await api.createProject(data);
      router.push(`${base}/${encodeURIComponent(saved.id)}`);
    } catch (cause) {
      reportFormError(cause, "No se pudo guardar el proyecto.");
    } finally { setSaving(false); }
  }

  async function handleClose() {
    if (!closing) return;
    setSaving(true); setError(null); setMessage(null);
    try {
      await api.closeProject(closing.id);
      setMessage("Se cerró el proyecto. Su historial permanece disponible para consulta.");
      setSelected((current) => current?.id === closing.id ? { ...current, status: "closed" } : current);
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
    { key: "id", header: "Acciones", render: (project) => <div className="registry-row-actions"><Link className="button button-secondary" href={`${base}/${encodeURIComponent(project.id)}`}>Ver</Link>{admin && project.status === "active" ? <Link className="button button-secondary" href={`${base}/${encodeURIComponent(project.id)}/edit`}>Editar</Link> : null}</div> },
  ];

  if (status !== "authenticated" || !user) return <RegistryAccessState status={status} />;

  return (
    <div className="registry-workspace">
      <RegistryHeader eyebrow={detailId ? "Administración · proyecto" : "Registro · proyectos"} title={mode === "create" ? "Nuevo proyecto" : mode === "edit" ? "Editar proyecto" : detailId ? "Ficha del proyecto" : extras ? "Proyectos extras" : "Proyectos"} description={detailId ? "Consulta el proyecto y sus actividades autorizadas." : mode === "create" ? "Antes de registrar un proyecto, comprueba si ya existe en el listado." : "Consulta y reutiliza los proyectos compartidos de tu ámbito."} area={user.area} />
      {formErrorDialog}
      {error ? <Notice tone="error" title="No se pudo completar la operación" announce>{error}</Notice> : null}
      {detailId && detailLoading ? <Notice title="Cargando proyecto" announce>Estamos cargando la ficha y sus actividades autorizadas.</Notice> : null}
      {message ? <Notice tone="success" title="Proyecto actualizado" announce>{message}</Notice> : null}
      {(mode === "create" || (admin && editing)) ? <section className="panel" aria-labelledby="project-form-title">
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
            {admin ? <div className="field"><label htmlFor="project-status" className="field-label">Estado</label><select id="project-status" className="field-control" value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value === "closed" ? "closed" : "active" })}><option value="active">Activo</option><option value="closed">Cerrado</option></select></div> : null}
          </div>
          <div className="action-row"><Button type="submit" loading={saving}>{editing ? "Guardar cambios" : "Crear proyecto"}</Button><Link className="button button-secondary" href={editing ? `${base}/${encodeURIComponent(editing.id)}` : base}>Cancelar</Link></div>
        </form>
      </section> : null}
      {!detailId && mode === "list" ? <section className="panel" aria-labelledby="projects-list-title">
        <div className="registry-list-heading"><div><h2 id="projects-list-title" className="panel-heading">Proyectos de {user.area}</h2><p className="panel-description">{total} proyecto{total === 1 ? "" : "s"}</p></div><div className="registry-row-actions"><Link className="button" href={`${base}/create`}>Nuevo proyecto</Link><Button variant="secondary" onClick={() => void load()} loading={loading}>Actualizar</Button></div></div>
        <form className="registry-filters" onSubmit={(event) => { event.preventDefault(); setPage(1); setSearch(searchInput.trim()); }}><FormField label="Buscar proyecto" name="project-search" type="search" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} /><Button variant="secondary" type="submit">Buscar</Button>{admin ? <div className="field"><label className="field-label" htmlFor="project-status-filter">Estado</label><select id="project-status-filter" className="field-control" value={filterStatus} onChange={(event) => { setFilterStatus(event.target.value as typeof filterStatus); setPage(1); }}><option value="active">Activos</option><option value="inactive">Cerrados</option><option value="all">Todos</option></select></div> : null}</form>
        <DataTable caption={`Proyectos de ${user.area}`} columns={columns} rows={items} rowKey={(project) => project.id} emptyMessage={loading ? "Cargando proyectos…" : admin ? "Aún no hay proyectos en este ámbito. Usa Nuevo proyecto para crear el primero." : "No hay proyectos activos disponibles en este ámbito."} />
        {total > 20 ? <div className="registry-pagination"><Button variant="secondary" disabled={page === 1} onClick={() => setPage((value) => value - 1)}>Anterior</Button><span>Página {page} de {Math.ceil(total / 20)}</span><Button variant="secondary" disabled={page * 20 >= total} onClick={() => setPage((value) => value + 1)}>Siguiente</Button></div> : null}
      </section> : null}
      {selected && !editing ? <section className="panel" aria-labelledby="project-detail-title"><div className="registry-list-heading"><div><Link className="button button-secondary" href={base}>← Volver a proyectos</Link><p className="eyebrow">Ficha del proyecto</p><h2 id="project-detail-title" className="panel-heading">{selected.name}</h2></div><div className="registry-row-actions">{admin && selected.status === "active" ? <><Link className="button button-secondary" href={`${base}/${encodeURIComponent(selected.id)}/edit`}>Editar</Link><Button variant="secondary" onClick={() => setClosing(selected)}>Cerrar proyecto</Button></> : null}{selected.status === "active" ? <Link className="button button-secondary" href={`${activityBase}/create?project=${encodeURIComponent(selected.id)}`}>Nueva actividad</Link> : null}</div></div><dl className="report-detail-list"><dt>Código</dt><dd>{selected.code || "—"}</dd><dt>Organización ejecutora</dt><dd>{selected.implementingOrganization}</dd><dt>Donante</dt><dd>{selected.donor || "—"}</dd><dt>Período</dt><dd>{selected.startDate.slice(0, 10)} – {selected.endDate?.slice(0, 10) ?? "En curso"}</dd><dt>Estado</dt><dd>{selected.status === "active" ? "Activo" : "Cerrado"}</dd><dt>Objetivo general</dt><dd>{selected.generalObjective || "—"}</dd><dt>Población objetivo</dt><dd>{selected.targetPopulation || "—"}</dd><dt>Cobertura geográfica</dt><dd>{selected.geographicCoverage || "—"}</dd><dt>Responsable de monitoreo</dt><dd>{selected.monitoringLead || "—"}</dd></dl><div className="registry-list-heading"><h3 className="panel-heading">Actividades registradas ({selected._count?.activities ?? selected.activities?.length ?? 0})</h3></div><DataTable caption={`Actividades del proyecto ${selected.name}`} columns={[{ key: "activityCode", header: "Código" }, { key: "activityDate", header: "Fecha", render: (activity) => activity.activityDate.slice(0, 10) }, { key: "type", header: "Tipo", render: (activity) => activity.type?.name ?? "—" }, { key: "leadTechnician", header: "Responsable técnico" }, { key: "id", header: "Acción", render: (activity) => <Link className="button button-secondary" href={`${activityBase}/${encodeURIComponent(activity.id)}`}>Ver</Link> }]} rows={selected.activities ?? []} rowKey={(activity) => activity.id} emptyMessage="No hay actividades autorizadas registradas para este proyecto." />{(selected._count?.activities ?? selected.activities?.length ?? 0) > 50 ? <p className="panel-description">Se muestran las 50 actividades más recientes.</p> : null}</section> : null}
      <ConfirmationDialog open={closing !== null} title="Cerrar proyecto" description={`El proyecto “${closing?.name ?? ""}” conservará actividades y registros vinculados. No se podrán crear nuevas actividades en él.`} confirmLabel="Cerrar proyecto" destructive onConfirm={() => void handleClose()} onCancel={() => setClosing(null)} />
    </div>
  );
}
