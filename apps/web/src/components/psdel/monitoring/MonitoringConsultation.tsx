"use client";

import { ExtraPersonActivityHistory } from "./ExtraPersonActivityHistory";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { SignedInUser } from "@/lib/auth-api";
import { monitoring, type Kind, type Option, type Row, type Workspace } from "@/lib/psdel-monitoring-api";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { Notice } from "@/components/ui/Notice";
import { ConfirmationDialog } from "@/components/ui/ConfirmationDialog";
import { ReportExportActions } from "@/components/registry/ReportExportActions";
import { Choice, FilterField } from "./MonitoringFields";
import { catalogLookup, consultations, csvFrom, executedMoney, find, formUrl, formatMoney, location, names, normalized, root, rseActivitiesPath, sumMoney, type Consultation } from "./monitoring-view";

export const linkClass = "button button-secondary";
const addClass = "button button-primary";
const notice = (title: string) => <Notice title={title} tone="error" announce>Vuelve al listado y revisa el registro.</Notice>;
type Column = { label: string; get: (row: Row) => string | number | null | undefined; id?: string; render?: (row: Row) => ReactNode };

export function ExportRecords({ title, columns, rows, extras = [] }: { title: string; columns: Column[]; rows: Row[]; extras?: (string | number | undefined)[][] }) {
  return <ReportExportActions fileBaseName={`psdel-${normalized(title).replace(/[^a-z0-9]+/g, "-")}`} sheetName={title}
    printDataset csvContent={csvFrom(columns.map((column) => column.label), [...rows.map((row) => columns.map((column) => column.get(row))), ...extras])} />;
}

export function Details({ items, className }: { items: [label: string, value: ReactNode, size?: "wide"][]; className?: string }) {
  return <dl className={className ? `monitoring-details ${className}` : "monitoring-details"}>
    {items.map(([label, value, size]) => <div key={label} className={size === "wide" ? "monitoring-detail-wide" : undefined}><dt>{label}</dt><dd>{value ?? "-"}</dd></div>)}
  </dl>;
}

export function recordDetails(row: Row, workspace: Workspace, section?: string): [string, ReactNode][] {
  return workspace.forms[row.kind].fields.filter((field) => !section || (field.section ?? "Datos generales") === section).map((field) => {
    const value = row.data[field.key];
    const output = field.reference ? find(workspace, row.parentId)?.name
      : field.type === "money" ? formatMoney(row.amount)
        : field.category ? catalogLookup(workspace, field.category, value) : value;
    return [field.label, output === "" ? undefined : output];
  });
}

function options(rows: Row[]): Option[] {
  return rows.map((row) => ({ value: row.id, label: row.name })).sort((a, b) => a.label.localeCompare(b.label, "es-HN"));
}
function distinct(list: (string | number | undefined)[], label: (value: string) => string = (value) => value) {
  return [...new Set(list.filter((value) => value !== undefined && value !== "").map(String))]
    .map((value) => ({ value, label: label(value) })).sort((a, b) => a.label.localeCompare(b.label, "es-HN"));
}
const get = (label: string, key: string): Column => ({ label, get: (row) => row.data[key] });
const named = (label: string): Column => ({ label, get: (row) => row.name });
const parent = (label: string, workspace: Workspace): Column => ({ label, get: (row) => find(workspace, row.parentId)?.name });

const gagMoney = [["Ahorro", "savings"], ["Préstamo", "loans"], ["Intereses", "interest"]] as const;
const gagTotals = [["Grupos", "groupsVisited"], ["Participaciones de mujeres", "women"], ...gagMoney] as const;
const rseActivityColumns: Column[] = [
  get("Fecha", "date"), get("Encargado", "lead"), { label: "Monto ejecutado", get: (row) => formatMoney(row.amount) },
  get("Descripción", "description"), get("Observaciones", "notes"),
];

export function useRemoval(refresh: () => void) {
  const router = useRouter();
  const [pending, setPending] = useState<{ row: Row; destination?: string } | null>(null);
  const [error, setError] = useState("");
  const [locked, setLocked] = useState(false);
  const confirm = async () => {
    if (!pending || locked) return;
    setLocked(true); setError("");
    try {
      await monitoring.remove(pending.row);
      setPending(null);
      refresh();
      if (pending.destination) router.push(pending.destination);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo eliminar el registro.");
      setPending(null);
    } finally { setLocked(false); }
  };
  return {
    ask: (row: Row, destination?: string) => setPending({ row, destination }),
    dialog: <>
      {error ? <Notice title="No se pudo eliminar" tone="error" announce>{error}</Notice> : null}
      <ConfirmationDialog open={pending !== null} title="Eliminar registro" description={`¿Deseas eliminar «${pending?.row.name ?? ""}»?`}
        confirmLabel={locked ? "Eliminando…" : "Eliminar"} destructive onCancel={() => { if (!locked) setPending(null); }} onConfirm={() => void confirm()} />
    </>,
  };
}

export function RecordTable({ title, rows, columns, actions, footer, className = "" }: {
  title: string; rows: Row[]; columns: Column[]; actions?: (row: Row) => ReactNode; footer?: ReactNode; className?: string;
}) {
  const tableColumns: DataTableColumn<Row>[] = columns.map((column, index) => ({
    key: String(index), id: column.id, header: column.label, render: column.render ?? ((row) => column.get(row) ?? "—"),
  }));
  if (actions) tableColumns.push({ key: "actions", id: "actions", header: "Acciones", render: actions });
  return <DataTable className={`monitoring-table ${className}`.trim()} caption={title} rows={rows} columns={tableColumns} rowKey={(row) => row.id}
    emptyMessage="No hay registros para mostrar." footer={footer} />;
}

export function RecordButtons({ row, path, edit, remove }: { row: Row; path?: string; edit?: string; remove?: () => void }) {
  return <div className="action-row monitoring-actions">
    {path ? <Link className={linkClass} href={path} aria-label={`Ver ${row.name}`}>Ver</Link> : null}
    {edit ? <Link className={linkClass} href={edit} aria-label={`Editar ${row.name}`}>Editar</Link> : null}
    {remove && row.deletable ? <button type="button" className="button button-danger" aria-label={`Eliminar ${row.name}`} onClick={remove}>Eliminar</button> : null}
  </div>;
}

export function MonitoringConsultation({ name, workspace, user, refresh }: {
  name: Consultation; workspace: Workspace; user: SignedInUser; refresh: () => void;
}) {
  const { title, kind } = consultations[name];
  const removal = useRemoval(refresh);
  const [filters, setFilters] = useState<Record<string, string>>({});
  const base = `${root}/${name}`;
  const rseRestricted = name === "rse" && user.role === "user";
  const people = name === "participantes";
  const gag = name === "grupos";
  const education = name === "jornadas";
  const rse = name === "rse";
  const rows = workspace.rows.filter((row) => kind ? row.kind === kind : ["gag-person", "education-person", "extra-person"].includes(row.kind));
  const activityRows = workspace.rows.filter((row) => row.kind === "gag-activity" || row.kind === "education-activity");
  const gagProjects = workspace.rows.filter((row) => row.kind === "gag-project");
  const rseInvestments = workspace.rows.filter((row) => row.kind === "rse-investment");
  const rseProviders = workspace.rows.filter((row) => row.kind === "rse-provider");
  const rseActivities = Map.groupBy(workspace.rows.filter((row) => row.kind === "rse-activity"), (row) => row.parentId);
  const emblematicParents = new Set(workspace.rows.filter((row) => row.kind === "gag-emblematic").map((row) => row.parentId));
  const hasEmblematic = (row: Row) => Boolean(row.data.emblematicName || emblematicParents.has(row.id));
  const otherBeneficiaries = new Map<string, string[]>();
  const participationCounts = new Map<string, number>();
  for (const row of workspace.rows) {
    if (!row.parentId) continue;
    if (row.kind === "rse-beneficiary") {
      const found = otherBeneficiaries.get(row.parentId) ?? [];
      found.push(row.name);
      otherBeneficiaries.set(row.parentId, found);
    }
    if (row.kind === "gag-person" || row.kind === "education-person") {
      participationCounts.set(row.parentId, (participationCounts.get(row.parentId) ?? 0) + 1);
    }
  }
  const beneficiaries = (row: Row) => [names(row), ...(otherBeneficiaries.get(row.id) ?? [])].filter(Boolean);
  const quarter = (row?: Row) => row ? `${row.data.quarter}-${row.data.year}` : "";
  const quarterLabel = (value: string) => {
    const [code, year] = value.split("-");
    return `${catalogLookup(workspace, "quarter", code)} - ${year}`;
  };

  const visible = rows.filter((row) => {
    if (rseRestricted) return true;
    const linked = find(workspace, row.parentId);
    if (filters.department && filters.department !== row.data.department) return false;
    if (gag) return (!filters.project || row.parentId === filters.project) && (!filters.activity || row.id === filters.activity)
      && (!filters.quarter || quarter(linked) === filters.quarter) && (!filters.volunteer || row.data.volunteer === filters.volunteer);
    if (education) return (!filters.activity || filters.activity === row.id) && (!filters.date || filters.date === row.data.date);
    if (rse) return (!filters.project || filters.project === row.id) && (!filters.provider || linked?.parentId === filters.provider)
      && (!filters.investment || row.parentId === filters.investment) && (!filters.date || row.data.startDate === filters.date)
      && (!filters.person || beneficiaries(row).some((person) => normalized(person).includes(normalized(filters.person))));
    return (!filters.register || workspace.forms[row.kind].area === filters.register) && (!filters.activity || row.parentId === filters.activity)
      && (!filters.person || normalized(row.name).includes(normalized(filters.person))) && (!filters.sex || row.data.sex === filters.sex);
  });
  const sex = (row: Row) => catalogLookup(workspace, "sex", row.data.sex);
  const rseExecuted = (row: Row) => executedMoney(sumMoney(rseActivities.get(row.id) ?? []), "");
  const columns: Column[] = gag ? [
    named("Actividad"), get("Municipio", "municipality"),
    { label: "Grupos", get: (row) => row.data.groupsVisited }, get("Participaciones de mujeres", "women"),
    { label: "Actividades emblemáticas", get: (row) => hasEmblematic(row) ? "Sí" : "No",
      render: (row) => hasEmblematic(row) ? <span className="status-pill monitoring-emblematic">Sí</span> : "No" },
    ...gagMoney.map(([label, key]) => ({ label, get: (row: Row) => row.data[key] })),
  ] : education ? [
    named("Actividad"), get("Fecha", "date"), { label: "Ubicación", get: (row) => location(row) },
    { label: "Participaciones", get: (row) => participationCounts.get(row.id) ?? 0 },
  ] : rse ? [
    { ...named("Proyecto"), id: "rse-project" }, { label: "Donante", get: (row) => find(workspace, find(workspace, row.parentId)?.parentId)?.name },
    { label: "Inversión asignada", get: (row) => formatMoney(row.amount) },
    { label: "Inversión ejecutada", get: (row) => formatMoney(sumMoney(rseActivities.get(row.id) ?? [])),
      render: (row) => <strong className="monitoring-executed">{rseExecuted(row)}</strong> },
    { label: "Ubicación", id: "rse-location", get: (row) => location(row, "municipality") },
    { label: "Beneficiario", id: "rse-beneficiary", get: names },
    { label: "Actividades", get: (row) => rseActivities.get(row.id)?.length ?? 0,
      render: (row) => <Link className={linkClass} href={rseActivitiesPath(row.id)} aria-label={`Actividades de ${row.name}`}>
        Actividades ({rseActivities.get(row.id)?.length ?? 0})
      </Link> },
  ] : [
    named("Nombre"), { label: "Sexo", get: sex }, { label: "Ubicación", get: (row) => location(row, row.data.community ? "community" : "municipality") },
    get("Teléfono", "phone"), get("Actividad económica", "economicActivity"),
  ];

  const choice = (key: string, label: string, options: Option[]) => <Choice label={label} value={filters[key] ?? ""}
    onChange={(value) => setFilters((current) => ({ ...current, [key]: value, ...(key === "register" ? { activity: "" } : {}) }))} options={options} />;
  const text = (key: string, label: string, type?: "date", options?: string[]) => <FilterField label={label} value={filters[key] ?? ""} type={type} options={options}
    onChange={(value) => setFilters((current) => ({ ...current, [key]: value }))} />;
  const totals = gagTotals.map(([label, key]) => ({
    label, value: visible.reduce((sum, row) => sum + Number(row.data[key] ?? 0), 0),
  }));
  return <>
    <header className="monitoring-heading"><h1 className="page-title">{title}</h1></header>
    <section className="panel monitoring-stack">
      <div className="action-row">
        {gag ? <Link className={linkClass} href={formUrl("gag-project")}>Agregar proyecto trimestral</Link> : null}
        {gag || education ? <Link className={addClass} href={formUrl(gag ? "gag-activity" : "education-activity")}>Agregar actividad</Link> : null}
        {rse ? <>
          {!rseRestricted ? <Link className={linkClass} href={formUrl("rse-investment")}>Agregar control monetario</Link> : null}
          <Link className={linkClass} href={formUrl("rse-project")}>Agregar proyecto</Link>
          <Link className={addClass} href={formUrl("rse-activity")}>Agregar actividad</Link>
        </> : null}
        {gag ? <Link className={linkClass} href={`${base}/proyectos`}>Proyectos trimestrales registrados</Link> : null}
        {rse && !rseRestricted ? <><Link className={linkClass} href={`${base}/donantes`}>Donantes</Link>
          <Link className={linkClass} href={`${base}/inversiones`}>Inversiones</Link></> : null}
      </div>
      <ExportRecords title={title} columns={columns} rows={visible} extras={gag ? [["Total", "", totals[0].value, totals[1].value, "", ...totals.slice(2).map((item) => item.value)]] : []} />
      {!rseRestricted ? <fieldset className="monitoring-fieldset">
        <legend>Filtros</legend>
        <div className="registry-form-grid">
          {gag ? <>{choice("project", "Proyecto trimestral", options(gagProjects))}{choice("activity", "Actividad", options(rows))}
            {choice("quarter", "Trimestre", distinct(gagProjects.map(quarter), quarterLabel))}{choice("volunteer", "Voluntaria", distinct(rows.map((row) => row.data.volunteer)))}</> : null}
          {education ? <>{choice("activity", "Actividad", options(rows))}{text("date", "Fecha de actividad", "date")}</> : null}
          {rse ? <>{choice("project", "Proyecto", options(rows))}{choice("provider", "Donante", options(rseProviders))}
            {choice("investment", "Nombre de inversión", options(rseInvestments))}{text("person", "Nombre de beneficiario", undefined, distinct(rows.flatMap(beneficiaries)).map((option) => option.label))}
            {text("date", "Fecha de inicio del proyecto", "date")}</> : null}
          {people ? <>{choice("register", "Registro", distinct(rows.map((row) => workspace.forms[row.kind].area), (value) => workspace.areas[value as "gag" | "education"]))}
            {choice("activity", "Actividad", options(activityRows.filter((row) => !filters.register || workspace.forms[row.kind].area === filters.register)))}
            {text("person", "Nombre")}{choice("sex", "Sexo", distinct(rows.map((row) => row.data.sex), (value) => catalogLookup(workspace, "sex", value)))}</> : null}
          {choice("department", "Departamento", workspace.departments.map((value) => ({ value, label: value })))}
        </div>
        {Object.values(filters).some(Boolean) ? <button type="button" className={linkClass} onClick={() => setFilters({})}>Limpiar filtros</button> : null}
      </fieldset> : null}
      {removal.dialog}
      <RecordTable title={title} rows={visible} columns={columns} className={rse ? "monitoring-rse-table" : undefined} actions={(row) =>
        <RecordButtons row={row} path={`${base}/${row.id}`} edit={row.editable ? formUrl(row.kind, { edit: row.id, returnTo: base }) : undefined} remove={row.editable ? () => removal.ask(row) : undefined} />}
        footer={gag ? <tr className="monitoring-totals"><th scope="row" colSpan={2}>Total</th>
          {totals.slice(0, 2).map(({ label, value }) => <td key={label} data-label={label}>{value.toLocaleString("es-HN")}</td>)}
          <td />
          {totals.slice(2).map(({ label, value }) => <td key={label} data-label={label}>{value.toLocaleString("es-HN", { maximumFractionDigits: 10 })}</td>)}<td /></tr> : undefined} />
    </section>
  </>;
}

function RseActivityList({ workspace, project, refresh, standalone = false }: {
  workspace: Workspace; project: Row; refresh: () => void; standalone?: boolean;
}) {
  const removal = useRemoval(refresh);
  const projectPath = `${root}/rse/${project.id}`;
  const current = standalone ? rseActivitiesPath(project.id) : projectPath;
  const activities = workspace.rows.filter((row) => row.kind === "rse-activity" && row.parentId === project.id);
  return <section className="panel monitoring-stack">
    {!standalone ? <h2 className="panel-heading">Actividades</h2> : <div className="action-row">
      <Link className={addClass} href={formUrl("rse-activity", { parent: project.id, returnTo: current })}>Agregar actividad</Link>
    </div>}
    {removal.dialog}
    <Details items={[["Inversión ejecutada", formatMoney(sumMoney(activities))]]} />
    <ExportRecords title={`Actividades - ${project.name}`} columns={rseActivityColumns} rows={activities} />
    <RecordTable title="Actividades del proyecto" columns={rseActivityColumns} rows={activities} actions={(activity) =>
      <RecordButtons row={activity} path={`${root}/rse/actividades/${activity.id}`}
        edit={activity.editable ? formUrl(activity.kind, { edit: activity.id, returnTo: current }) : undefined}
        remove={() => removal.ask(activity)} />} />
  </section>;
}

export function MonitoringRseActivities({ workspace, project, refresh }: { workspace: Workspace; project: Row; refresh: () => void }) {
  return <>
    <header className="monitoring-heading">
      <Link href={`${root}/rse`}>Volver a RSE</Link>
      <h1 className="page-title">Actividades de {project.name}</h1>
    </header>
    <RseActivityList workspace={workspace} project={project} refresh={refresh} standalone />
  </>;
}

export function MonitoringDetail({ workspace, row, consultation, refresh, canAddBeneficiary = false }: {
  workspace: Workspace; row: Row; consultation: Consultation; refresh: () => void; canAddBeneficiary?: boolean;
}) {
  const removal = useRemoval(refresh);
  const base = `${root}/${consultation}`;
  const rseActivity = row.kind === "rse-activity";
  const current = rseActivity ? `${base}/actividades/${row.id}` : `${base}/${row.id}`;
  const back = rseActivity && row.parentId ? rseActivitiesPath(row.parentId) : base;
  const gag = row.kind === "gag-activity";
  const education = row.kind === "education-activity";
  const rse = row.kind === "rse-project";
  const personKind = gag ? "gag-person" : education ? "education-person" : "rse-beneficiary";
  const children = workspace.rows.filter((item) => item.kind === personKind && item.parentId === row.id);
  const childColumns: Column[] = [
    ...(gag || rse ? [get("DNI / RTN", "dni")] : []), named(rse ? "Nombre / institución" : "Nombre y apellido"),
    ...(!rse ? [{ label: "Sexo", get: (person: Row) => catalogLookup(workspace, "sex", person.data.sex) }] : [get("Teléfono", "phone")]),
    ...(gag ? [get("Edad", "age")] : []),
    { label: "Ubicación", get: (item) => location(item, rse ? "community" : "municipality") },
    ...(education ? [get("Actividad económica", "economicActivity")] : []),
  ];
  const isParent = gag || education || rse;
  const fields = workspace.forms[row.kind].fields;
  const emblematicSection = fields.find((field) => field.key === "emblematicName")?.section;
  const extraActivities = gag ? workspace.rows.filter((item) => item.kind === "gag-emblematic" && item.parentId === row.id) : [];
  const sections = [...new Set(fields.map((field) => field.section ?? "Datos generales"))]
    .filter((section) => section !== emblematicSection || row.data.emblematicName || extraActivities.length);
  const ownDetails = recordDetails(row, workspace);
  const linkedProject = gag ? find(workspace, row.parentId) : undefined;
  const extra = linkedProject ? recordDetails(linkedProject, workspace).filter(([label]) => ["Trimestre", "Año"].includes(label)) : [];
  const detailColumns = [...ownDetails, ...extra].map(([label, value]): Column => ({ label, get: () => value === undefined ? "" : String(value) }));
  return <>
    <header className="monitoring-heading"><Link href={back}>{rseActivity ? "Volver a actividades" : `Volver a ${consultations[consultation].title}`}</Link><h1 className="page-title">{row.name}</h1></header>
    <section className="panel monitoring-stack">
      <div className="action-row">
        {isParent && (!rse || canAddBeneficiary) ? <Link className={addClass} href={formUrl(personKind, { parent: row.id, returnTo: current })}>{rse ? "Agregar beneficiario" : "Agregar persona"}</Link> : null}
        {row.editable ? <RecordButtons row={row} edit={formUrl(row.kind, { edit: row.id, returnTo: current })} remove={() => removal.ask(row, back)} /> : null}
        {rse ? <Link className={linkClass} href={formUrl("rse-activity", { parent: row.id, returnTo: current })}>Agregar actividad</Link> : null}
      </div>
      {removal.dialog}
      {isParent || rseActivity ? <ExportRecords title={`Ficha ${row.name}`} columns={detailColumns} rows={[row]} /> : null}
      {sections.map((section) => <section key={section} className="monitoring-stack"><h2 className="panel-heading">{section}</h2>
        <Details items={recordDetails(row, workspace, section)} />
        {section === emblematicSection ? extraActivities.map((activity) => <div className="monitoring-stack" key={activity.id}>
          <Details items={[...recordDetails(activity, workspace, section), ["Observaciones", activity.data.notes]]} />
          <RecordButtons row={activity} edit={activity.editable ? formUrl(activity.kind, { edit: activity.id, returnTo: current }) : undefined}
            remove={() => removal.ask(activity)} />
        </div>) : null}
      </section>)}
      {extra.length ? <section className="monitoring-stack"><h2 className="panel-heading">Datos del proyecto trimestral</h2><Details items={extra} /></section> : null}
    </section>
    {rse ? <RseActivityList workspace={workspace} project={row} refresh={refresh} /> : null}
    {consultation === "participantes" ? <ExtraPersonActivityHistory personId={row.id} /> : null}
    {isParent && (!rse || canAddBeneficiary) ? <section className="panel monitoring-stack">
      <h2 className="panel-heading">{rse ? "Beneficiarios adicionales" : "Personas registradas"}</h2>
      <ExportRecords title={`Personas - ${row.name}`} columns={childColumns} rows={children} />
      <RecordTable title="Personas registradas" columns={childColumns} rows={children} actions={(person) =>
        <RecordButtons row={person} edit={person.editable ? formUrl(person.kind, { edit: person.id, returnTo: current }) : undefined} remove={person.editable ? () => removal.ask(person) : undefined} />} />
    </section> : null}
  </>;
}

export function MonitoringAuxiliary({ workspace, kind, title, base, id, refresh }: {
  workspace: Workspace; kind: Kind; title: string; base: string; id?: string; refresh: () => void;
}) {
  const removal = useRemoval(refresh);
  const rows = workspace.rows.filter((row) => row.kind === kind);
  const row = id ? rows.find((record) => record.id === id) : undefined;
  const destination = `${root}/${kind === "gag-project" ? "grupos" : "rse"}`;
  if (id && !row) return notice("No se encontró el registro.");
  const columns: Column[] = [named("Nombre"), ...(kind === "rse-investment"
    ? [parent("Donante", workspace), get("Fecha", "date"), { label: "Inversión", get: (item: Row) => formatMoney(item.amount) }]
    : [get("Departamento", "department")])];
  return <>
    <header className="monitoring-heading"><Link href={id ? base : destination}>Volver</Link><h1 className="page-title">{row?.name ?? title}</h1></header>
    <section className="panel monitoring-stack">
      {removal.dialog}
      {row ? <>{row.editable ? <RecordButtons row={row} edit={formUrl(kind, { edit: row.id, returnTo: base })} remove={() => removal.ask(row, base)} /> : null}
        <Details items={[
          ...recordDetails(row, workspace),
          ...(kind === "gag-project" ? gagMoney.flatMap(([label, key]): [string, ReactNode][] =>
            row.data[key] === undefined ? [] : [[`${label} histórico del trimestre`, row.data[key]]]) : []),
        ]} /></> : <>
        <div className="action-row"><Link className={addClass} href={formUrl(kind, { returnTo: base })}>Agregar registro</Link></div>
        <RecordTable title={title} columns={columns} rows={rows} actions={(item) => <RecordButtons row={item} path={`${base}/${item.id}`}
          edit={item.editable ? formUrl(kind, { edit: item.id, returnTo: base }) : undefined} remove={item.editable ? () => removal.ask(item) : undefined} />} />
      </>}
    </section>
  </>;
}
