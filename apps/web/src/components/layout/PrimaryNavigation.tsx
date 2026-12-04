"use client";

import { cadeDashboardPath, canAccessPsdelModule, generalAnalysisArea, psdelAnalysisPages, psdelModuleLabels } from "@/lib/auth-api";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { SignOutButton } from "./SignOutButton";
import { useAuthSession } from "./AuthSessionProvider";

function Item({ href, children, active, exact = false }: { href: string; children: ReactNode; active: boolean; exact?: boolean }) {
  const pathname = usePathname();
  const selected = active || pathname === href || (!exact && href !== "/" && pathname.startsWith(`${href}/`));
  return <li><Link className="nav-link" href={href} aria-current={selected ? "page" : undefined}>{children}</Link></li>;
}

function Section({ title, active, children }: { title: string; active: boolean; children: ReactNode }) {
  return <details className="nav-section" open={active}><summary className="nav-section-summary">{title}</summary><ul className="nav-list">{children}</ul></details>;
}

export function PrimaryNavigation() {
  const currentPath = usePathname();
  const { status, user } = useAuthSession();
  const authenticated = status === "authenticated";
  const hasCadeModules = authenticated && user.area === "CADE";
  const hasPsdelModules = authenticated && user.area === "PSDEL";
  const registrationPath = ["/actividades/create", "/personas/create", "/grupos", "/participaciones", "/evidencias", "/proyectos/create"].some((path) => currentPath.startsWith(path));
  const consultationPath = !currentPath.endsWith("/create") && ["/personas", "/actividades", "/grupos", "/evidencias", "/proyectos"].some((path) => currentPath.startsWith(path));
  const analysisPath = currentPath === "/" || ["/analisis", "/indicadores", "/observaciones", "/calidad"].some((path) => currentPath.startsWith(path));
  const adminPath = currentPath.startsWith("/administracion");
  const general = authenticated && user.role === "administrador_general";
  const cadeAnalysis = <>
    <Item href={cadeDashboardPath} active={currentPath === "/"} exact>Dashboard</Item>
    <Item href="/indicadores" active={false}>Indicadores</Item>
    <Item href="/analisis/reportes" active={false}>Reportes</Item>
    <Item href="/observaciones" active={false}>Observaciones</Item>
    <Item href="/analisis/grupos" active={false}>Participaciones de grupos</Item>
    <Item href="/calidad" active={false}>Calidad de datos</Item>
  </>;
  const psdelAnalysis = psdelAnalysisPages
    .filter(({ administratorsOnly }) => !administratorsOnly || user?.role !== "user")
    .map(({ href, label }) => <Item key={href} href={href} active={false}>{label}</Item>);
  return <>
    {general ? <>
      <Section title="Análisis CADE" active={generalAnalysisArea(currentPath) === "CADE"}>{cadeAnalysis}</Section>
      <Section title="Análisis PSDEL" active={generalAnalysisArea(currentPath) === "PSDEL"}>{psdelAnalysis}</Section>
    </> : hasCadeModules ? <>
      <Section title="Registro" active={registrationPath}>
        <Item href="/proyectos/create" active={false}>Registrar proyecto</Item>
        <Item href="/actividades/create" active={false}>Registrar actividad</Item>
        <Item href="/personas/create" active={false}>Registrar persona</Item>
          <Item href="/grupos/create" active={false}>Registrar grupo</Item>
        <Item href="/participaciones/crear" active={false}>Agregar participante</Item>
          <Item href="/evidencias/create" active={false}>Registrar evidencia</Item>
      </Section>
      <Section title="Consultar" active={consultationPath}>
        <Item href="/proyectos" exact active={false}>Proyectos</Item>
        <Item href="/personas" exact active={false}>Personas</Item>
        <Item href="/actividades" exact active={false}>Actividades</Item>
        <Item href="/grupos" exact active={false}>Grupos</Item>
        <Item href="/evidencias" exact active={false}>Evidencias</Item>
      </Section>
      <Section title="Análisis" active={analysisPath}>
        {cadeAnalysis}
      </Section>
      {user.role === "administrador" ? <Section title="Administración" active={adminPath}>
        <Item href="/administracion/catalogos" active={false}>Configuración</Item>
        <Item href="/administracion/usuarios" active={false}>Cuentas de usuario</Item>
      </Section> : null}
    </> : hasPsdelModules ? <>
      {(user.role === "administrador" || user.psdelModule) ? <>
        <Section title="Registro" active={currentPath.startsWith("/psdel/registro")}>
          <Item href="/psdel/registro/proyectos-extras" active={false}>Proyectos extras</Item>
          <Item href="/psdel/registro/actividades-extras" active={false}>Actividades en proyectos extras</Item>
          <Item href="/psdel/registro/personas" active={false}>Personas</Item>
          {canAccessPsdelModule(user, "gag") ? <Item href="/psdel/registro/gag" active={false}>GAG y PGAG</Item> : null}
          {canAccessPsdelModule(user, "education") ? <Item href="/psdel/registro/education" active={false}>{psdelModuleLabels.education}</Item> : null}
          {canAccessPsdelModule(user, "rse") ? <Item href="/psdel/registro/rse" active={false}>RSE</Item> : null}
        </Section>
        <Section title="Consultar" active={["grupos", "jornadas", "rse", "participantes"].some((path) => currentPath.startsWith(`/psdel/${path}`))}>
          {canAccessPsdelModule(user, "gag") ? <Item href="/psdel/grupos" active={false}>GAG y PGAG</Item> : null}
          {canAccessPsdelModule(user, "education") ? <Item href="/psdel/jornadas" active={false}>{psdelModuleLabels.education}</Item> : null}
          {canAccessPsdelModule(user, "rse") ? <Item href="/psdel/rse" active={false}>RSE</Item> : null}
          <Item href="/psdel/participantes" active={false}>Personas</Item>
        </Section>
        <Section title="Análisis" active={generalAnalysisArea(currentPath) === "PSDEL"}>{psdelAnalysis}</Section>
      </> : null}
      {user.role === "administrador" ? <Section title="Administración" active={adminPath || currentPath.startsWith("/psdel/configuracion")}>
        <Item href="/psdel/configuracion" active={false}>Configuración</Item>
        <Item href="/administracion/usuarios" active={false}>Cuentas de usuario</Item>
      </Section> : null}
    </> : authenticated ? null : <div>
      <p className="sidebar-label">Módulos disponibles</p>
      <ul className="nav-list" aria-label="Módulos disponibles después de iniciar sesión"><li className="nav-soon"><span>Registro</span><small>Disponible al validar la sesión</small></li></ul>
    </div>}
    {authenticated ? <>
      <p className="sidebar-note">Sesión activa · {general ? "Administrador General" : user.area}</p>
      <div className="sidebar-account-links">
        <p className="sidebar-label">Cuenta</p>
        <ul className="nav-list" aria-label="Cuenta y sesión">
          <Item href="/perfil" active={false}>Perfil</Item>
          <li><SignOutButton /></li>
        </ul>
      </div>
    </> : null}
  </>;
}
