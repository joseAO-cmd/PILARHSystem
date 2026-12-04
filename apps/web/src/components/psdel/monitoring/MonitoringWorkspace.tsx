"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Notice } from "@/components/ui/Notice";
import { useAuthSession } from "@/components/layout/AuthSessionProvider";
import { canAccessPsdelModule, type PsdelModule, type SignedInUser } from "@/lib/auth-api";
import { monitoring, type Kind, type Row, type Workspace } from "@/lib/psdel-monitoring-api";
import { MonitoringAnalysis } from "./MonitoringAnalysis";
import { MonitoringAuxiliary, MonitoringConsultation, MonitoringDetail, MonitoringRseActivities, RecordButtons, RecordTable, useRemoval } from "./MonitoringConsultation";
import { MonitoringForm } from "./MonitoringForm";
import { ExtraRegistryRoute, extraPersonReturn } from "./ExtraRegistryRoute";
import { areas, consultations, formUrl, registrationItems, root, type Consultation } from "./monitoring-view";

function Missing({ denied = false }: { denied?: boolean }) {
  return <Notice tone="error" title={denied ? "Acceso restringido" : "Registro o sección no disponible"}>
    {denied ? "Tu cuenta no tiene acceso a esta sección de PSDEL." : "Revisa el enlace o vuelve a la sección correspondiente."}
  </Notice>;
}

function canWrite(user: SignedInUser, kind: Kind, workspace: Workspace) {
  if (user.role === "administrador") return true;
  if (kind === "extra-person") return Boolean(user.psdelModule);
  const area = workspace.forms[kind].area;
  if (!area || !canAccessPsdelModule(user, area)) return false;
  return area !== "rse" || kind === "rse-project" || kind === "rse-activity";
}

function Registration({ area, user, workspace }: { area: PsdelModule; user: SignedInUser; workspace: Workspace }) {
  return <>
    <header className="monitoring-heading"><h1 className="page-title">Registro · {workspace.areas[area]}</h1></header>
    <div className="monitoring-card-grid">{registrationItems[area].filter(({ kind }) => canWrite(user, kind, workspace)).map(({ kind, label }) =>
      <section key={kind} className="panel monitoring-stack">
        <h2 className="panel-heading">{label}</h2>
        <div><Link className={kind === "rse-investment" ? "button button-primary monitoring-register-investment" : "button button-primary"}
          href={formUrl(kind)}>Registrar {kind.endsWith("-person") ? "persona" : label.toLocaleLowerCase("es-HN")}</Link></div>
      </section>)}</div>
  </>;
}

function Catalogs({ workspace, category, id, refresh }: { workspace: Workspace; category?: string; id?: string; refresh: () => void }) {
  const base = `${root}/configuracion`;
  const path = `${base}/${category}`;
  const removal = useRemoval(refresh);
  if (!category) return <>
    <header className="monitoring-heading"><h1 className="page-title">Configuración</h1></header>
    <div className="monitoring-card-grid">{Object.entries(workspace.catalogLabels).map(([value, title]) => <section className="panel monitoring-stack" key={value}>
      <h2 className="panel-heading">{title}</h2>
      <div><Link className="button button-secondary" href={`${base}/${value}`}>Ver opciones<span className="sr-only"> de {title}</span></Link></div>
    </section>)}</div>
  </>;
  if (!Object.hasOwn(workspace.catalogLabels, category)) return <Missing />;
  const title = workspace.catalogLabels[category];
  const rows = workspace.rows.filter((row) => row.kind === "catalog" && row.data.category === category).sort((a, b) => a.name.localeCompare(b.name, "es-HN"));
  const selected = id ? rows.find((row) => row.id === id) : undefined;
  const codes = workspace.fixedCatalogCodes[category];
  const canAdd = !codes || Object.keys(codes).some((code) => !rows.some((row) => row.data.code === code));
  const actions = (row: Row, detail = false) => <RecordButtons row={row} path={detail ? undefined : `${path}/${row.id}`}
    edit={formUrl("catalog", { edit: row.id, category, returnTo: path })}
    remove={() => removal.ask(row, detail ? path : undefined)} />;
  if (id && !selected) return <Missing />;
  return <>
    <header className="monitoring-heading"><Link href={id ? path : base}>Volver a {id ? title : "Configuración"}</Link><h1 className="page-title">{selected?.name ?? title}</h1></header>
    <section className="panel monitoring-stack">
      {removal.dialog}
      {selected ? <><p>{selected.name}</p>{actions(selected, true)}</> : <>
        {!canAdd ? <p className="panel-description">Todas las opciones de esta categoría están registradas.</p>
          : <div><Link className="button button-primary" href={formUrl("catalog", { category, returnTo: path })}>Agregar opción</Link></div>}
        <RecordTable title={title} rows={rows} columns={[{ label: "Opción", get: (row) => row.name }]} actions={actions} />
      </>}
    </section>
  </>;
}

function WorkspacePage({ segments, query, user }: { segments: string[]; query: Record<string, string>; user: SignedInUser }) {
  const [workspace, setWorkspace] = useState<Workspace>();
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const refresh = () => setVersion((current) => current + 1);
  const [page, detail, id] = segments;
  const rseRegistration = page === "registro" && detail === "formulario" && id === "rse-project";
  useEffect(() => {
    let live = true;
    void monitoring.workspace(rseRegistration).then((data) => { if (live) { setWorkspace(data); setError(""); } })
      .catch((cause) => { if (live) setError(cause instanceof Error ? cause.message : "No se pudo cargar la sección."); });
    return () => { live = false; };
  }, [version, rseRegistration]);
  if (error) return <Notice tone="error" title="No se pudo cargar PSDEL" announce>{error}<div className="action-row">
    <button type="button" className="button button-secondary" onClick={refresh}>Reintentar</button></div></Notice>;
  if (!workspace) return <p role="status">Cargando PSDEL…</p>;

  if (page === "registro" && detail === "formulario") {
    if (!id || !Object.hasOwn(workspace.forms, id)) return <Missing />;
    const kind = id as Kind;
    if (!canWrite(user, kind, workspace)) return <Missing denied />;
    const editing = query.edit ? workspace.rows.find((row) => row.id === query.edit && row.kind === kind) : undefined;
    if (query.edit && !editing) return <Missing />;
    if (editing && !editing.editable) return <Missing denied />;
    const returnTo = /^\/psdel\/(?:grupos|jornadas|rse|participantes|configuracion|indicadores|control-monetario)(?:\/[a-zA-Z0-9-]+)*$/.test(query.returnTo ?? "")
      ? query.returnTo : undefined;
    const source = workspace.forms[kind].area;
    const contextBack = kind.endsWith("-person") && !editing ? extraPersonReturn(query) : undefined;
    const back = contextBack ?? returnTo ?? (source ? `${root}/registro/${source}` : kind === "extra-person" ? `${root}/registro/personas` : undefined);
    const [formTitle, formArea] = workspace.forms[kind].title.split(" · ");
    return <>
      <header className="monitoring-heading">{back ? <Link href={back}>Volver</Link> : null}<h1 className="page-title">{editing ? "Editar" : "Registrar"} {formTitle.toLocaleLowerCase("es-HN")}{formArea ? " · " + formArea : ""}</h1></header>
      <MonitoringForm workspace={workspace} kind={kind} editing={editing} query={query} afterSave={returnTo} afterCancel={back} />
    </>;
  }
  if (page === "registro") {
    const area = areas.find((item) => item.id === detail);
    if (!area || id) return <Missing />;
    return canAccessPsdelModule(user, area.id) ? <Registration area={area.id} user={user} workspace={workspace} /> : <Missing denied />;
  }
  if (page === "configuracion") return user.role === "administrador"
    ? <Catalogs workspace={workspace} category={detail} id={id} refresh={refresh} /> : <Missing denied />;
  if (!page || !Object.hasOwn(consultations, page)) return <Missing />;

  const consultation = page as Consultation;
  const { area, kind } = consultations[consultation];
  if (area && !canAccessPsdelModule(user, area)) return <Missing denied />;
  if (!detail) return <MonitoringConsultation name={consultation} workspace={workspace} user={user} refresh={refresh} />;
  const auxiliary = page === "grupos" && detail === "proyectos" ? { kind: "gag-project" as const, title: "Proyectos trimestrales de GAG y PGAG" }
    : page === "rse" && (detail === "donantes" || detail === "proveedores") && user.role === "administrador" ? { kind: "rse-provider" as const, title: "Donantes" }
      : page === "rse" && detail === "inversiones" && user.role === "administrador" ? { kind: "rse-investment" as const, title: "Inversiones" } : null;
  if (auxiliary) return <MonitoringAuxiliary {...auxiliary} workspace={workspace} id={id} base={`${root}/${page}/${detail}`} refresh={refresh} />;
  if (page === "rse" && detail === "actividades" && id) {
    const activity = workspace.rows.find((item) => item.kind === "rse-activity" && item.id === id);
    return activity ? <MonitoringDetail workspace={workspace} row={activity} consultation="rse" refresh={refresh} /> : <Missing />;
  }
  if (page === "rse" && id === "actividades") {
    const project = workspace.rows.find((item) => item.kind === "rse-project" && item.id === detail);
    return project && segments.length === 3 ? <MonitoringRseActivities project={project} workspace={workspace} refresh={refresh} /> : <Missing />;
  }
  if (id) return <Missing />;
  const row = workspace.rows.find((item) => item.id === detail && (kind ? item.kind === kind : ["gag-person", "education-person", "extra-person"].includes(item.kind)));
  return row ? <MonitoringDetail workspace={workspace} row={row} consultation={consultation} refresh={refresh} canAddBeneficiary={user.role === "administrador"} /> : <Missing />;
}

export function MonitoringWorkspace({ segments, query }: { segments: string[]; query: Record<string, string> }) {
  const { user, status } = useAuthSession();
  if (status !== "authenticated" || !user || user.mustChangePassword) return null;
  const [page, detail, projectId] = segments;
  const overview = page === "analisis" || page === "reportes";
  const administration = page === "indicadores" || page === "control-monetario";
  if (user.role === "administrador_general" ? !overview && !administration : user.area !== "PSDEL") return <Missing denied />;
  if (user.role === "user" && (administration || page === "configuracion" || !user.psdelModule)) return <Missing denied />;
  if (page === "control-monetario" && segments.length > 3) return <Missing />;
  if (page === "registro" && ["personas", "proyectos-extras", "actividades-extras"].includes(detail)) {
    return <ExtraRegistryRoute key={`${segments.join("/")}${new URLSearchParams(query)}`} segments={segments} query={query} user={user} />;
  }
  return <div className="monitoring-workspace">
    {overview || administration ? <MonitoringAnalysis key={segments.join("/")} mode={page} user={user}
      indicatorId={page === "indicadores" ? detail : undefined} initialArea={page === "reportes" && detail === "gag" ? "gag" : undefined}
      financeId={page === "control-monetario" ? detail : undefined} financeProjectId={page === "control-monetario" ? projectId : undefined} />
      : <WorkspacePage key={`${segments.join("/")}?${new URLSearchParams(query)}`} segments={segments} query={query} user={user} />}
  </div>;
}
