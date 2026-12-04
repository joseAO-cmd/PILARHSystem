"use client";

import Link from "next/link";
import { ActivitiesContent } from "@/components/registry/ActivitiesContent";
import { ProjectsContent } from "@/components/registry/ProjectsContent";
import { Notice } from "@/components/ui/Notice";
import { canAccessPsdelModule, type SignedInUser } from "@/lib/auth-api";
import type { Kind } from "@/lib/psdel-monitoring-api";
import { formUrl } from "./monitoring-view";

const activitiesPath = "/psdel/registro/actividades-extras";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const draftId = /^[0-9a-f]{32}$/;

export function extraPersonReturn(query: Record<string, string>) {
  if (draftId.test(query.borrador ?? "")) return `${activitiesPath}/create?borrador=${query.borrador}`;
  if (uuid.test(query.lista ?? "")) return `${activitiesPath}/${query.lista}/participantes/lista`;
}

function PersonRegistration({ user, query }: { user: SignedInUser; query: Record<string, string> }) {
  const back = extraPersonReturn(query);
  const choices: { kind: Kind; label: string }[] = [
    ...(canAccessPsdelModule(user, "gag") ? [{ kind: "gag-person" as const, label: "GAG y PGAG" }] : []),
    ...(canAccessPsdelModule(user, "education") ? [{ kind: "education-person" as const, label: "Educación Financiera" }] : []),
    ...(user.role === "administrador" || user.psdelModule === "rse" ? [{ kind: "extra-person" as const, label: "Proyectos extras" }] : []),
  ];
  const formQuery: Record<string, string> = back ? draftId.test(query.borrador ?? "") ? { borrador: query.borrador } : { lista: query.lista } : {};
  return <>
    <header className="monitoring-heading">
      {back ? <Link href={back}>Volver a la actividad</Link> : null}
      <h1 className="page-title">Registro de personas</h1>
    </header>
    <div className="monitoring-card-grid">{choices.map(({ kind, label }) => <section className="panel monitoring-stack" key={kind}>
      <h2 className="panel-heading">{label}</h2>
      <div><Link className="button button-primary" href={formUrl(kind, formQuery)}>Registrar persona<span className="sr-only"> de {label}</span></Link></div>
    </section>)}</div>
  </>;
}

export function ExtraRegistryRoute({ segments, query, user }: { segments: string[]; query: Record<string, string>; user: SignedInUser }) {
  const [, module, id, sub, action, participationId] = segments;
  if (module === "personas" && !id) return <PersonRegistration user={user} query={query} />;
  if (module === "proyectos-extras") {
    if (!id) return <ProjectsContent extras />;
    if (id === "create" && !sub) return <ProjectsContent extras mode="create" />;
    if (uuid.test(id) && (!sub || sub === "edit") && !action) return <ProjectsContent extras detailId={id} mode={sub ? "edit" : "list"} />;
  }
  if (module === "actividades-extras") {
    if (!id) return <ActivitiesContent extras />;
    if (id === "create" && !sub) return <ActivitiesContent extras mode="register" registrationDraftId={query.borrador} newPersonId={query.persona} />;
    if (uuid.test(id)) {
      if (!sub || sub === "edit" && !action) return <ActivitiesContent extras detailId={id} mode={sub ? "edit" : "consult"} />;
      if (sub === "participantes" && ((action === "nuevo" || action === "lista") && !participationId ||
          (action === "editar" || action === "detalle") && participationId && uuid.test(participationId))) {
        return <ActivitiesContent extras detailId={id} participationView={action} participationId={participationId} />;
      }
    }
  }
  return <Notice tone="error" title="Sección no disponible">Revisa el enlace del registro.</Notice>;
}
