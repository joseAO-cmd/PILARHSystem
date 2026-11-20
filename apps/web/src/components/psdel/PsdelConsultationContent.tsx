"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { RegistryHeader } from "@/components/registry/RegistryAccess";
import { ReportExportActions } from "@/components/registry/ReportExportActions";
import { Button } from "@/components/ui/Button";
import { ConfirmationDialog } from "@/components/ui/ConfirmationDialog";
import { DataTable } from "@/components/ui/DataTable";
import { FormField } from "@/components/ui/FormField";
import { Notice } from "@/components/ui/Notice";
import { psdelApi, type EducationParticipant, type EducationSession, type PsdelEvidence } from "@/lib/psdel-api";
import { usePsdelSessionGate } from "./usePsdelSessionGate";

type View = "groups" | "jornadas" | "participants" | "reports";
const groupHref = "/psdel/grupos";
const consultaFilters: Partial<Record<View, Record<string, string>>> = { groups: { source: "gag" }, jornadas: { source: "education" }, reports: { source: "education" } };
const fields = [
  ["fullName", "Nombre", 255], ["gender", "Genero", 40],
  ["phone", "Celular", 40], ["location", "Lugar", 255], ["economicActivity", "Actividad económica", 255],
] as const;
const groupFields = [["title", "Nombre del grupo"], ["heldAt", "Fecha"], ["municipality", "Municipio"], ["community", "Comunidad"], ["technician", "Técnico"], ["topics", "Tema"], ["observations", "Observaciones"]] as const;
const registrationLabel = (source: string) => source === "gag" ? "GAG y PGAG" : "Educación Financiera";

export function PsdelConsultationContent({ view, id, editing }: { view: View; id?: string; editing?: boolean }) {
  const { gate, session, generalAnalysis } = usePsdelSessionGate(view === "groups" ? "gag" : view === "jornadas" ? "education" : undefined, view === "reports");
  const router = useRouter();
  const admin = session.status === "authenticated" && session.user.role === "administrador";
  const assignedModule = session.user?.psdelModule;
  const allowed = admin || generalAnalysis || (view !== "reports" && Boolean(assignedModule) && !(view === "participants" && editing));
  const canManageSession = (record: EducationSession) => admin || record.createdById === session.user?.id;
  const [groups, setGroups] = useState<EducationSession[]>([]);
  const [people, setPeople] = useState<EducationParticipant[]>([]);
  const [attendance, setAttendance] = useState<Awaited<ReturnType<typeof psdelApi.attendance>>>([]);
  const [evidence, setEvidence] = useState<PsdelEvidence[]>([]);
  const [evidenceError, setEvidenceError] = useState("");
  const [projects, setProjects] = useState<string[]>([]);
  const [project, setProject] = useState("");
  const [page, setPage] = useState(1);
  const [pageCount, setPageCount] = useState(1);
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState("");
  const [until, setUntil] = useState("");
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [form, setForm] = useState<Record<string, string>>({});
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState<{ id: string; name: string } | null>(null);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (gate || session.status !== "authenticated" || !allowed) return;
    let active = true;
    setReady(false); setError("");
    setGroups([]); setPeople([]); setAttendance([]); setEvidence([]); setEvidenceError("");
    async function load() {
      if (view === "participants") {
        const result = id ? { items: [await psdelApi.participant(id)], total: 1, pageSize: 1 } : await psdelApi.participants(filters.search, page);
        if (!active) return;
        setPeople(result.items);
        setPageCount(Math.max(1, Math.ceil(result.total / result.pageSize)));
        const record = result.items[0];
        if (id && record) setForm(Object.fromEntries(fields.map(([key]) => [key, record[key] ?? ""])));
      } else if (id) {
        const [record, rows] = await Promise.all([psdelApi.session(id), editing ? Promise.resolve([]) : psdelApi.attendance(id)]);
        if (!active) return;
        if (record.registrationSource !== consultaFilters[view]?.source) throw new Error("El registro no pertenece a esta consulta.");
        setGroups([record]); setAttendance(rows);
        setForm(Object.fromEntries(groupFields.map(([key]) => [key, key === "heldAt" ? record[key]?.slice(0, 10) ?? "" : record[key] ?? ""])));
        if (!editing && view !== "reports") {
          void Promise.all([
            psdelApi.evidence("education_session", record.id),
            record.gagGroupId ? psdelApi.evidence("gag_group", record.gagGroupId) : [],
          ]).then((lists) => { if (active) setEvidence(lists.flat()); })
            .catch((cause: Error) => { if (active) setEvidenceError(cause.message); });
        }
      } else {
        const result = await psdelApi.sessions(filters.search, { ...filters, ...consultaFilters[view] });
        if (active) setGroups(result.items);
      }
    }
    void load().catch((cause: Error) => { if (active) setError(cause.message); })
      .finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, [allowed, editing, filters, id, page, revision, session.status, session.user?.area, session.user?.id, session.user?.role, assignedModule, view]);

  useEffect(() => {
    if (gate || !allowed || id || view !== "jornadas") return;
    let active = true;
    void psdelApi.registrationOptions().then((result) => {
      if (active) setProjects(result.projects.map(({ name }) => name));
    }).catch(() => { if (active) setProjects([]); });
    return () => { active = false; };
  }, [allowed, id, session.status, session.user?.area, session.user?.id, session.user?.role, assignedModule, view]);

  const base = view === "participants" ? "/psdel/participantes" : view === "reports" ? "/psdel/reportes" : view === "jornadas" ? "/psdel/jornadas" : groupHref;
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!id) return;
    setBusy(true); setError("");
    try {
      const data = { ...form, heldAt: form.heldAt || undefined };
      if (view === "participants") await psdelApi.updateParticipant(id, data);
      else await psdelApi.updateSession(id, data);
      router.push(`${base}/${id}`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudieron guardar los cambios."); }
    finally { setBusy(false); }
  }

  async function archive() {
    if (!pending) return;
    setBusy(true); setError("");
    try {
      await psdelApi.archive(view === "participants" ? "participants" : "sessions", pending.id);
      setPending(null);
      if (id) router.push(base);
      else setRevision((value) => value + 1);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo eliminar el registro."); }
    finally { setBusy(false); }
  }

  if (gate) return gate;
  if (!allowed) return <Notice tone="error" title="Acceso restringido">{view === "reports" || editing ? "Esta sección requiere el rol de coordinador PSDEL." : "Tu cuenta todavía no tiene un módulo PSDEL asignado."}</Notice>;
  const group = id ? groups.find((item) => item.id === id) : undefined;
  const person = id ? people.find((item) => item.id === id) : undefined;
  const canManage = group ? canManageSession(group) : Boolean(person && admin);
  const representatives = group?.gagGroup?.representatives ?? group?.pgag?.representatives;
  if (editing && group && !canManage) return <Notice tone="error" title="Acceso restringido">Tu cuenta puede consultar este registro. Solo su autor o el coordinador puede editarlo.</Notice>;
  const title = editing ? "Editar registro" : group?.title ?? person?.fullName ?? ({ groups: "Grupos GAG y PGAG", jornadas: "Educación Financiera", participants: "Participantes", reports: "Reportes de Educación Financiera" })[view];
  return <div className="registry-workspace">
    <RegistryHeader eyebrow={view === "reports" ? "Análisis · PSDEL" : "Consultar · PSDEL"} title={title} description={group ? `${group.projectName ?? "Educación Financiera"} · ${registrationLabel(group.registrationSource)}` : ""} area="PSDEL" />
    {error ? <Notice tone="error" title="No se pudo completar la operación" announce>{error}</Notice> : null}
    {!ready ? <p role="status">Cargando registros.</p> : null}
    {id ? <div className="action-row no-print"><Link className="button button-secondary" href={editing ? `${base}/${id}` : base}>Volver</Link>{!editing && view !== "reports" && canManage ? <>
      <Link className="button button-secondary" href={`${base}/${id}/editar`}>Editar</Link>
      <Button variant="secondary" disabled={busy} onClick={() => setPending({ id, name: group?.title ?? person?.fullName ?? "Registro" })}>Eliminar</Button>
    </> : null}</div> : <section className="panel no-print">
      <form className="registry-form" onSubmit={(event) => {
        event.preventDefault();
        setPage(1);
        setFilters(Object.fromEntries(Object.entries({ search, from, until, project }).filter(([, value]) => value)));
      }}>
        <div className="registry-form-grid">
          <FormField label="Buscar" name="search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} />
          {view === "jornadas" && projects.length ? <label className="field"><span className="field-label">Proyecto</span>
            <select className="field-control" value={project} onChange={(event) => setProject(event.target.value)}>
              <option value="">Todos los proyectos</option>{projects.map((name) => <option key={name}>{name}</option>)}
            </select>
          </label> : null}
          {view !== "participants" ? <>

            <FormField label="Desde" name="from" type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
            <FormField label="Hasta" name="until" type="date" min={from} value={until} onChange={(event) => setUntil(event.target.value)} />
          </> : null}
        </div>
        <div className="action-row"><Button type="submit">Aplicar filtros</Button><Button variant="secondary" onClick={() => { setSearch(""); setFrom(""); setUntil(""); setProject(""); setPage(1); setFilters({}); }}>Limpiar</Button></div>
      </form>
    </section>}
    {editing && (group || person) ? <section className="panel">
      <form className="registry-form" onSubmit={save}><div className="registry-form-grid">
        {view === "participants" ? fields.map(([key, label, maxLength]) => <FormField key={key} name={key} label={label} maxLength={maxLength} required={key === "fullName"} value={form[key] ?? ""} onChange={(event) => setForm({ ...form, [key]: event.target.value })} />)
          : groupFields.map(([key, label]) => <FormField key={key} name={key} label={label} type={key === "heldAt" ? "date" : "text"} required={key === "title"} value={form[key] ?? ""} onChange={(event) => setForm({ ...form, [key]: event.target.value })} />)}
      </div><div className="action-row"><Button type="submit" loading={busy}>Guardar cambios</Button></div></form>
    </section> : group ? <section className="panel">
      <dl className="report-detail-list">{groupFields.slice(1).map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{key === "heldAt" ? group.heldAt?.slice(0, 10) ?? "—" : group[key] || "—"}</dd></div>)}</dl>
      {Array.isArray(representatives) && representatives.some((item) => item?.name || item?.phone) ? <>
        <h2 className="panel-heading">Representantes</h2>
        <ul>{representatives.map((item, index) => item?.name || item?.phone ? <li key={index}>{[item.name, item.phone].filter(Boolean).join(" · ")}</li> : null)}</ul>
      </> : null}
      {group.pgag?.memberships?.length ? <>
        <h2 className="panel-heading">GAG integrantes</h2>
        <DataTable caption="GAG integrantes" emptyMessage="No hay GAG integrantes registrados." rows={group.pgag.memberships} rowKey={(item) => item.id} columns={[
          { key: "sourceGagName", header: "GAG" },
          { key: "representative", header: "Representante" },
          { key: "womenCount", header: "Socias registradas" },
        ]} />
      </> : null}
      <div className="registry-list-heading"><h2 className="panel-heading">Asistencia</h2><ReportExportActions printDataset csvUrl={psdelApi.exportUrl("attendance", { sessionId: group.id })} fileBaseName="psdel-asistencia" sheetName="Asistencia" /></div>
      <DataTable caption="Asistencia" rows={attendance} rowKey={(item) => item.id} emptyMessage="No hay participantes registrados." columns={[
        { key: "person", header: "Nombre", render: ({ participant }) => generalAnalysis ? participant.fullName : <Link href={`/psdel/participantes/${participant.id}`}>{participant.fullName}</Link> },
        { key: "status", header: "Asistencia", render: (item) => item.status === "attended" ? "Asistió" : item.status },
        { key: "notes", header: "Observaciones" },
      ]} />
      {evidenceError ? <Notice tone="error" title="No se pudieron cargar las evidencias">{evidenceError}</Notice> : null}
      {evidence.length ? <section className="panel panel-subsection">
        <h2 className="panel-heading">Evidencias</h2>
        <ul className="quality-issue-list">{evidence.map((item) => <li key={item.id}>
          <strong>{item.name}</strong>{item.observations ? <span>{item.observations}</span> : null}
          {item.hasFile ? <a href={psdelApi.downloadEvidenceUrl(item.id)}>{item.originalName || "Descargar archivo"}</a>
            : item.externalUrl ? <a href={item.externalUrl} target="_blank" rel="noreferrer">Abrir enlace</a> : null}
        </li>)}</ul>
      </section> : null}
    </section> : person ? <section className="panel"><dl className="report-detail-list">{fields.map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{person[key] || "—"}</dd></div>)}</dl></section>
      : !id ? <section className="panel">
        <div className="registry-list-heading"><h2 className="panel-heading">{view === "participants" ? "Listado de participantes" : view === "jornadas" ? "Actividades de Educación Financiera" : "Listado de grupos"}</h2><ReportExportActions printDataset csvUrl={psdelApi.exportUrl(view === "participants" ? "participants" : "sessions", { ...filters, ...consultaFilters[view] })} fileBaseName={view === "participants" ? "psdel-participantes" : view === "jornadas" ? "psdel-educacion-financiera" : "psdel-grupos"} sheetName={view === "participants" ? "Participantes" : view === "jornadas" ? "Educación Financiera" : "Grupos"} /></div>
        {view === "participants" ? <><DataTable caption="Participantes" rows={people} rowKey={(item) => item.id} emptyMessage="No hay participantes para estos filtros." columns={[
          { key: "fullName", header: "Nombre", render: (row) => <Link href={`${base}/${row.id}`}>{row.fullName}</Link> }, { key: "location", header: "Lugar" },
        ]} />{pageCount > 1 ? <div className="registry-pagination">
          <Button variant="secondary" disabled={!ready || page <= 1} onClick={() => setPage(page - 1)}>Anterior</Button>
          <span>Página {page} de {pageCount}</span>
          <Button variant="secondary" disabled={!ready || page >= pageCount} onClick={() => setPage(page + 1)}>Siguiente</Button>
        </div> : null}</> : <DataTable caption="Grupos" rows={groups} rowKey={(item) => item.id} emptyMessage="No hay grupos para estos filtros." columns={[
          { key: "title", header: "Grupo", render: (row) => <Link href={`${base}/${row.id}`}>{row.title}</Link> },
          { key: "registrationSource", header: "Registro", render: (row) => row.registrationSource === "gag" ? row.pgagId ? "PGAG" : "GAG" : "Educación Financiera" },
          { key: "projectName", header: "Proyecto", render: (row) => row.projectName ?? "Educación Financiera" },
          { key: "municipality", header: "Municipio" }, { key: "heldAt", header: "Fecha", render: (row) => row.heldAt?.slice(0, 10) ?? "—" },
          ...(view === "groups" ? [{ key: "memberships", header: "GAG integrantes", render: (row: EducationSession) => row.pgag?._count?.memberships ?? 0 }] : []),
          { key: "count", header: "Participantes", render: (row) => row._count?.attendances ?? 0 },
          { id: "actions", key: "actions", header: "Acciones", render: (row) => <div className="registry-row-actions"><Link className="button button-secondary" href={`${base}/${row.id}`}>{view === "reports" ? "Ver asistencia" : "Ver"}</Link>{view !== "reports" && canManageSession(row) ? <><Link className="button button-secondary" href={`${base}/${row.id}/editar`}>Editar</Link><Button variant="secondary" onClick={() => setPending({ id: row.id, name: row.title })}>Eliminar</Button></> : null}</div> },
        ]} />}
      </section> : null}
    <ConfirmationDialog open={Boolean(pending)} title="Eliminar registro" description={`${pending?.name ?? ""} dejará de aparecer en la consulta. Se conservará el historial.`} confirmLabel="Eliminar" destructive onCancel={() => setPending(null)} onConfirm={() => { if (!busy) void archive(); }} />
  </div>;
}
