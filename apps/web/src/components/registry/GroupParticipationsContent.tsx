"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { RegistryAccessState, RegistryHeader, useRegistryAccess } from "@/components/registry/RegistryAccess";
import { Button } from "@/components/ui/Button";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { FormField } from "@/components/ui/FormField";
import { Notice } from "@/components/ui/Notice";
import { ReportExportActions } from "@/components/registry/ReportExportActions";

function participationLevel(total: number, maximum: number) {
  if (total > 0 && total === maximum) return { tone: "highest", label: "Máxima participación" };
  if (total > 1) return { tone: "intermediate", label: "Participación intermedia" };
  return { tone: "low", label: "Baja participación" };
}
import { registryApi, type GroupOpinion, type GroupParticipationRow, type Project, type RegistryGroup } from "@/lib/registry-api";

export function GroupParticipationsContent({ dictionary = "", memberGroup = "", activityId = "", initial = {} }: {
  dictionary?: string; memberGroup?: string; activityId?: string; initial?: Record<string, string>;
} = {}) {
  const { status, user } = useRegistryAccess();
  const [projects, setProjects] = useState<Project[]>([]);
  const [localGroups, setLocalGroups] = useState<RegistryGroup[]>([]);
  const [rows, setRows] = useState<GroupParticipationRow[]>([]);
  const [projectId, setProjectId] = useState(initial.projectId ?? "");
  const [date, setDate] = useState(initial.startDate ?? "");
  const [technician, setTechnician] = useState(initial.technician ?? "");
  const [groupDepartment, setGroupDepartment] = useState(initial.groupDepartment ?? "");
  const [opinion, setOpinion] = useState(initial.opinion ?? "");
  const [count, setCount] = useState(initial.count ?? "");
  const [opinions, setOpinions] = useState<GroupOpinion[]>([]);
  const [departments, setDepartments] = useState<string[]>([]);
  const [technicians, setTechnicians] = useState<string[]>([]);
  const [filters, setFilters] = useState<Record<string, string | undefined>>(initial);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { count: _count, ...query } = filters;
      if (dictionary) query.opinion = dictionary;
      const first = await registryApi.groupParticipations({ ...query, page: "1" });
      const items = [...first.items];
      for (let page = 2; page <= Math.ceil(first.total / first.pageSize); page++) {
        const next = await registryApi.groupParticipations({ ...query, page: String(page) });
        items.push(...next.items);
      }
      setRows(items); setError(null);
    }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudieron cargar las participaciones de grupos."); }
    finally { setLoading(false); }
  }, [dictionary, filters]);
  useEffect(() => { if (status === "authenticated") void load(); }, [load, status]);
  useEffect(() => {
    if (status !== "authenticated" || dictionary) return;
    void registryApi.projects("", "all", 1).then((page) => setProjects(page.items)).catch(() => setProjects([]));
    void registryApi.groupOpinions().then((result) => {
      setOpinions(result);
      setDepartments([...new Set(result.flatMap((item) => item.department ? [item.department] : []))].sort((a, b) => a.localeCompare(b, "es")));
    }).catch(() => setOpinions([]));
    void registryApi.reportFilterOptions().then((result) => setTechnicians(result.technicians)).catch(() => setTechnicians([]));
  }, [dictionary, status]);
  useEffect(() => {
    if (status !== "authenticated") return;
    let cancelled = false;
    const query = { opinionId: dictionary || filters.opinion };
    async function loadGroups() {
      const first = await registryApi.groups("", "all", 1, query);
      const items = [...first.items];
      for (let page = 2; page <= Math.ceil(first.total / first.pageSize) && !cancelled; page++) {
        const next = await registryApi.groups("", "all", page, query);
        items.push(...next.items);
      }
      if (!cancelled) setLocalGroups(items);
    }
    void loadGroups().catch(() => { if (!cancelled) setLocalGroups([]); });
    return () => { cancelled = true; };
  }, [dictionary, filters.opinion, status]);
  if (status !== "authenticated" || !user) return <RegistryAccessState status={status} />;

  function route(parts: string[] = [], values = filters) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(values)) if (value) query.set(key, value);
    return `/analisis/grupos${parts.length ? "/" + parts.map(encodeURIComponent).join("/") : ""}${query.size ? "?" + query : ""}`;
  }

  function apply(event: FormEvent) {
    event.preventDefault();
    const next = { projectId, startDate: date, endDate: date, technician, groupDepartment, opinion, count };
    setFilters(next);
    window.history.replaceState(null, "", route([], next));
  }

  function clear() {
    setProjectId(""); setDate(""); setTechnician(""); setGroupDepartment(""); setOpinion(""); setCount(""); setFilters({});
    window.history.replaceState(null, "", "/analisis/grupos");
  }
  type ActivitySummary = { id: string; rows: GroupParticipationRow[] };
  const summarized = new Map<string, Map<string, Map<string, ActivitySummary>>>();
  for (const row of rows) {
    const group = row.activity.group;
    const name = group.opinionId;
    const groups = summarized.get(name) ?? new Map<string, Map<string, ActivitySummary>>();
    const activities = groups.get(group.id) ?? new Map<string, ActivitySummary>();
    const activity = activities.get(row.activity.id) ?? { id: row.activity.id, rows: [] };
    activity.rows.push(row);
    activities.set(activity.id, activity);
    groups.set(group.id, activities);
    summarized.set(name, groups);
  }
  const matchingOpinions = opinions
    .filter((item) => (!filters.opinion || item.id === filters.opinion) && (!filters.groupDepartment || item.department === filters.groupDepartment))
    .map((item) => {
      const memberActivities = [...(summarized.get(item.id)?.values() ?? [])];
      const records = memberActivities.flatMap((activities) => [...activities.values()]);
      return { ...item, records, total: Math.max(0, ...memberActivities.map((activities) => activities.size)) };
    })
    .filter((item) => (!filters.technician || item.total > 0) && (!filters.projectId || localGroups.some((group) => group.opinionId === item.id && group.projectId === filters.projectId)));
  const maximum = matchingOpinions.reduce((max, item) => Math.max(max, item.total), 0);
  const opinionSummaries = matchingOpinions
    .filter((item) => !filters.count || item.total === Number(filters.count))
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, "es-HN"));
  const groups = summarized.get(dictionary);
  const backPath = activityId ? [dictionary, "miembros", memberGroup] : memberGroup ? [dictionary, "miembros"] : [];
  const members = localGroups.filter((group) => group.opinionId === dictionary && (!filters.projectId || group.projectId === filters.projectId));
  const memberMaximum = members.reduce((max, group) => Math.max(max, groups?.get(group.id)?.size ?? 0), 0);
  const selectedMember = members.find((group) => group.id === memberGroup);
  const activities = selectedMember ? groups?.get(memberGroup) ?? new Map<string, ActivitySummary>() : undefined;
  const attendance = activities?.get(activityId)?.rows;
  const location = (row: GroupParticipationRow) => {
    const group = row.activity.group;
    return [group?.department, group?.municipality].filter(Boolean).join(" · ") || "Sin ubicación";
  };
  const attendeeColumns: DataTableColumn<GroupParticipationRow>[] = [
    { key: "person", header: "ID", render: (row) => row.person.personCode },
    { key: "person", header: "Nombre", render: (row) => `${row.person.firstNames} ${row.person.lastNames}` },
    { key: "person", header: "DNI", render: (row) => row.person.nationalId ?? "-" },
    { key: "organization", header: "Organización" },
    { key: "attended", header: "Asistencia", render: () => "Sí" },
  ];
  const csvRows: (number | string)[][] = attendance
    ? [["ID", "Nombre", "DNI", "Organización", "Asistencia"], ...attendance.map((row) => [row.person.personCode, `${row.person.firstNames} ${row.person.lastNames}`, row.person.nationalId ?? "", row.organization ?? "", "Sí"])]
    : activities
      ? [["ID", "Actividad", "Fecha", "Técnico principal", "Proyecto", "Ubicación", "Asistentes del grupo", "Participaciones"], ...[...activities.values()].map(({ rows }) => [rows[0].activity.activityCode, rows[0].activity.topic || rows[0].activity.thematicArea || "Actividad", rows[0].activity.activityDate.slice(0, 10), rows[0].activity.leadTechnician, rows[0].activity.project.name, [rows[0].activity.department, rows[0].activity.municipality, rows[0].activity.community].filter(Boolean).join(", "), new Set(rows.map((row) => row.person.personCode)).size, 1])]
      : dictionary
        ? [["Grupo según miembro", "Actividades realizadas", "Proyecto", "Ubicación", "Participaciones", "Asistentes del grupo"], ...members.map((group) => {
          const entries = groups?.get(group.id);
          const records = [...(entries?.values() ?? [])].flatMap((entry) => entry.rows);
          return [group.name, entries?.size ?? 0, group.project?.name ?? "-", [group.department, group.municipality].filter(Boolean).join(", "), entries?.size ?? 0, new Set(records.map((row) => row.person.personCode)).size];
        })]
        : [["Grupo por dictamen", "Participaciones", "Ubicación", "Técnicos de campo"], ...opinionSummaries.map(({ name, records, total }) => [
          name,
          total,
          [...new Set(records.map(({ rows }) => location(rows[0])))].join(", "),
          [...new Set(records.flatMap(({ rows }) => rows[0].activity.fieldTechnicians))].join(", "),
        ])];
  const csvContent = csvRows.map((row) => row.map((value) => {
    let cell = String(value);
    if (/^[\s\u0000-\u001f]*[=+@-]/.test(cell)) cell = `'${cell}`;
    return `"${cell.replaceAll('"', '""')}"`;
  }).join(",")).join("\r\n");

  return <div className="registry-workspace">
    <RegistryHeader eyebrow="Análisis · CADE" title="Participaciones de grupos" description="Una actividad cuenta como participación del grupo cuando asistieron al menos tres personas distintas del grupo." area={user.area} />
    {error ? <Notice tone="error" title="No se pudo completar la consulta" announce>{error}</Notice> : null}
    {!dictionary ? <section className="panel no-print"><h2 className="panel-heading">Filtros</h2><form className="registry-form" onSubmit={apply}><div className="registry-form-grid">
      <div className="field"><label className="field-label" htmlFor="group-participation-project">Proyecto</label><select id="group-participation-project" className="field-control" value={projectId} onChange={(event) => setProjectId(event.target.value)}><option value="">Todos</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></div>
      <FormField label="Cantidad de participaciones" name="group-participation-count" type="number" min={0} step={1} value={count} onChange={(event) => setCount(event.target.value)} />
      <FormField label="Fecha de actividad" name="group-participation-date" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
      <div className="field"><label className="field-label" htmlFor="group-participation-technician">Técnico de campo</label><select id="group-participation-technician" className="field-control" value={technician} onChange={(event) => setTechnician(event.target.value)}><option value="">Todos</option>{technicians.map((name) => <option key={name}>{name}</option>)}<option value="__sin_tecnico_asignado">Sin técnico de campo asignado</option></select></div>
      <div className="field"><label className="field-label" htmlFor="group-participation-department">Departamento del grupo</label><select id="group-participation-department" className="field-control" value={groupDepartment} onChange={(event) => setGroupDepartment(event.target.value)}><option value="">Todos</option>{departments.map((name) => <option key={name}>{name}</option>)}</select></div>
      <div className="field"><label className="field-label" htmlFor="group-participation-opinion">Grupo por dictamen</label><select id="group-participation-opinion" className="field-control" value={opinion} onChange={(event) => setOpinion(event.target.value)}><option value="">Todos</option>{opinions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
    </div><div className="action-row"><Button type="submit" loading={loading}>Aplicar filtros</Button><Button type="button" variant="secondary" onClick={clear}>Limpiar</Button></div></form></section> : null}
    <section className="panel">
      <div className="registry-list-heading">
        <h2 className="panel-heading">{attendance ? "Asistencia del grupo" : activities ? "Actividades del grupo" : dictionary ? "Grupos según miembro" : "Grupos por dictamen"}</h2>
        {dictionary ? <Link className="button button-secondary" href={route(backPath)}>Volver</Link> : null}
        <ReportExportActions printDataset csvContent={csvContent} fileBaseName={attendance ? "asistencia-grupo" : activities ? "actividades-grupo" : dictionary ? "grupos-miembro" : "participaciones-grupos-cade"} sheetName={attendance ? "Asistencia del grupo" : activities ? "Actividades del grupo" : dictionary ? "Grupos miembro" : "Participaciones de grupos"} />
      </div>
      {loading ? <p role="status">Cargando participaciones.</p> : null}
      {!dictionary ? <div className="architecture-grid">
        {opinionSummaries.map(({ id, name, total, records }) => {
          const departments = [...new Set(records.map(({ rows }) => location(rows[0])))];
          const technicians = [...new Set(records.flatMap(({ rows }) => rows[0].activity.fieldTechnicians))];
          const level = participationLevel(total, maximum);
          return <article className="architecture-card participation-card" data-level={level.tone} key={id}><h3>{name}</h3><p><strong>{total} {total === 1 ? "participación" : "participaciones"}</strong> · {level.label}</p><p>{departments.join(", ")}</p><p>Técnicos de campo: {technicians.join(", ") || "-"}</p><Link className="button button-secondary" href={route([id, "miembros"])}>Ver grupos miembro</Link></article>;
        })}
      </div> : null}
      {dictionary && !memberGroup ? <div className="architecture-grid">
        {members.map((group) => {
          const total = groups?.get(group.id)?.size ?? 0;
          const level = participationLevel(total, memberMaximum);
          return <article className="architecture-card participation-card" data-level={level.tone} key={group.id}>
            <h3>{group.name}</h3><p>{[group.department, group.municipality].filter(Boolean).join(", ") || "Sin ubicación"}</p><p><strong>{total} {total === 1 ? "participación" : "participaciones"}</strong> · {level.label}</p>
            <Link className="button button-secondary" href={route([dictionary, "miembros", group.id])}>Ver actividades</Link>
          </article>;
        })}
      </div> : null}
      {activities && !activityId ? <DataTable caption="Actividades que califican" rows={[...activities.values()]} rowKey={(item) => item.id} emptyMessage="No hay actividades." columns={[
        { key: "id", header: "Actividad", render: (item) => item.rows[0].activity.activityCode },
        { key: "id", header: "Fecha", render: (item) => item.rows[0].activity.activityDate.slice(0, 10) },
        { key: "id", header: "Proyecto", render: (item) => item.rows[0].activity.project.name },
        { key: "id", header: "Asistentes del grupo", render: (item) => new Set(item.rows.map((row) => row.person.personCode)).size },
        { id: "actions", key: "id", header: "Acciones", render: (item) => <Link className="button button-secondary" href={route([dictionary, "miembros", memberGroup, "actividades", item.id])}>Ver asistencia</Link> },
      ]} /> : null}
      {attendance ? <DataTable caption="Asistentes del grupo" rows={attendance} columns={attendeeColumns} rowKey={(row) => row.id} emptyMessage="No hay asistentes." /> : null}
      {!loading && ((!dictionary && !opinionSummaries.length) || (dictionary && !memberGroup && !members.length) || (memberGroup && !activities) || (activityId && !attendance)) ? <p>No hay participaciones para estos filtros.</p> : null}
    </section>
  </div>;
}
