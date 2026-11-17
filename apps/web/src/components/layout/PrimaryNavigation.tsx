"use client";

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
  const registrationPath = ["/actividades/create", "/personas/create", "/grupos", "/participaciones", "/evidencias"].some((path) => currentPath.startsWith(path));
  const consultationPath = !currentPath.endsWith("/create") && ["/personas", "/actividades", "/grupos", "/evidencias"].some((path) => currentPath.startsWith(path));
  const analysisPath = currentPath === "/" || ["/analisis", "/indicadores", "/observaciones", "/calidad"].some((path) => currentPath.startsWith(path));
  const adminPath = ["/administracion", "/proyectos"].some((path) => currentPath.startsWith(path));
  return <>
    {hasCadeModules ? <>
      <Section title="Registro" active={registrationPath}>
        <Item href="/actividades/create" active={false}>Registrar actividad</Item>
        <Item href="/personas/create" active={false}>Registrar persona</Item>
          <Item href="/grupos/create" active={false}>Registrar grupo</Item>
        <Item href="/participaciones/crear" active={false}>Agregar participante</Item>
          <Item href="/evidencias/create" active={false}>Registrar evidencia</Item>
      </Section>
      <Section title="Consultar" active={consultationPath}>
        <Item href="/personas" exact active={false}>Personas</Item>
        <Item href="/actividades" exact active={false}>Actividades</Item>
        <Item href="/grupos" exact active={false}>Grupos</Item>
        <Item href="/evidencias" exact active={false}>Evidencias</Item>
      </Section>
      <Section title="Análisis" active={analysisPath}>
        <Item href="/" active={currentPath === "/"}>Dashboard</Item>
        <Item href="/indicadores" active={false}>Indicadores</Item>
        <Item href="/analisis/reportes" active={false}>Reportes</Item>
        <Item href="/analisis/asistencia" active={false}>Asistencia</Item>
        <Item href="/observaciones" active={false}>Observaciones</Item>
        <Item href="/analisis/grupos" active={false}>Participaciones de grupos</Item>
        <Item href="/calidad" active={false}>Calidad de datos</Item>
      </Section>
      {user.role === "administrador" ? <Section title="Administración" active={adminPath}>
        <Item href="/proyectos" active={false}>Proyectos</Item>
        <Item href="/administracion/catalogos" active={false}>Configuración</Item>
        <Item href="/administracion/padron" active={false}>Importar padrón</Item>
        <Item href="/administracion/usuarios" active={false}>Cuentas de usuario</Item>
      </Section> : null}
    </> : hasPsdelModules ? <>
      <Section title="Registro" active={currentPath.startsWith("/psdel/gags") || currentPath.startsWith("/psdel/jornadas")}>
        <Item href="/psdel/gags" active={false}>GAG y PGAG</Item>
        <Item href="/psdel/jornadas" active={false}>Jornadas y participantes</Item>
      </Section>
      <Section title="Consultar" active={currentPath.startsWith("/psdel/")}>
        <Item href="/psdel/gags" active={false}>Grupos</Item>
        <Item href="/psdel/jornadas" active={false}>Participantes</Item>
      </Section>
      <Section title="Análisis" active={currentPath === "/psdel/analisis"}>
        <Item href="/psdel/analisis" active={false}>Resumen PSDEL</Item>
      </Section>
      {user.role === "administrador" ? <Section title="Administración" active={currentPath.startsWith("/administracion")}>
        <Item href="/administracion/usuarios" active={false}>Cuentas de usuario</Item>
      </Section> : null}
    </> : authenticated ? null : <div>
      <p className="sidebar-label">Módulos disponibles</p>
      <ul className="nav-list" aria-label="Módulos disponibles después de iniciar sesión"><li className="nav-soon"><span>Registro</span><small>Disponible al validar la sesión</small></li></ul>
    </div>}
    {authenticated ? <>
      <p className="sidebar-note">Sesión activa · {user.area}</p>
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
