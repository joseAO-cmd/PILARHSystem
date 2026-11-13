"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SignOutButton } from "./SignOutButton";
import { useAuthSession } from "./AuthSessionProvider";

export function PrimaryNavigation() {
  const currentPath = usePathname();
  const { status, user } = useAuthSession();
  const authenticated = status === "authenticated";
  const hasModules = authenticated && user.area === "CADE";
  return (
    <>
      <div>
        <p className="sidebar-label">General</p>
        <ul className="nav-list">
          <li>
            <Link className="nav-link" href="/" aria-current={currentPath === "/" ? "page" : undefined}>
              Inicio
            </Link>
          </li>
        </ul>
      </div>
      {hasModules ? <div>
        <p className="sidebar-label">Registro</p>
        <ul className="nav-list" aria-label="Módulos de registro">
          <li><Link className="nav-link" href="/proyectos" aria-current={currentPath === "/proyectos" ? "page" : undefined}>Proyectos</Link></li>
          <li><Link className="nav-link" href="/personas" aria-current={currentPath === "/personas" ? "page" : undefined}>Personas</Link></li>
          <li><Link className="nav-link" href="/actividades" aria-current={currentPath === "/actividades" ? "page" : undefined}>Actividades</Link></li>
          <li><Link className="nav-link" href="/grupos" aria-current={currentPath === "/grupos" ? "page" : undefined}>Grupos</Link></li>
          <li><Link className="nav-link" href="/evidencias" aria-current={currentPath === "/evidencias" ? "page" : undefined}>Evidencias</Link></li>
          <li><Link className="nav-link" href="/indicadores" aria-current={currentPath === "/indicadores" ? "page" : undefined}>Indicadores</Link></li>
          <li><Link className="nav-link" href="/calidad" aria-current={currentPath === "/calidad" ? "page" : undefined}>Calidad</Link></li>
        </ul>
      </div> : !authenticated ? <div>
        <p className="sidebar-label">Módulos previstos</p>
        <ul className="nav-list" aria-label="Módulos aún no disponibles"><li className="nav-soon"><span>Registro</span><small>Disponible al iniciar sesión</small></li></ul>
      </div> : null}
      {hasModules && user.role === "administrador" ? <div>
        <p className="sidebar-label">Administración</p>
        <ul className="nav-list" aria-label="Administración del ámbito">
          <li><Link className="nav-link" href="/administracion/usuarios" aria-current={currentPath.startsWith("/administracion/usuarios") ? "page" : undefined}>Cuentas de usuario</Link></li>
          <li><Link className="nav-link" href="/administracion/catalogos" aria-current={currentPath.startsWith("/administracion/catalogos") ? "page" : undefined}>Catálogos</Link></li>
          <li><Link className="nav-link" href="/administracion/padron" aria-current={currentPath.startsWith("/administracion/padron") ? "page" : undefined}>Importar padrón</Link></li>
        </ul>
      </div> : null}
      {hasModules ? <div>
        <p className="sidebar-label">Consulta y análisis</p>
        <ul className="nav-list" aria-label="Consulta y análisis">
          <li><Link className="nav-link" href="/consultas" aria-current={currentPath === "/consultas" ? "page" : undefined}>Consultar registros</Link></li>
          <li><Link className="nav-link" href="/analisis" aria-current={currentPath === "/analisis" ? "page" : undefined}>Análisis y reportes</Link></li>
        </ul>
      </div> : null}
      <p className="sidebar-note">{authenticated ? user.area === "PSDEL" ? "PSDEL · Módulos pendientes de contexto funcional." : `Sesión activa · ${user.area}` : "El rol y el ámbito sólo aparecen después de validar la sesión."}</p>
      {authenticated ? <div className="sidebar-account-links">
        <p className="sidebar-label">Cuenta</p>
        <ul className="nav-list" aria-label="Cuenta y sesión">
          <li><Link className="nav-link" href="/perfil" aria-current={currentPath === "/perfil" ? "page" : undefined}>Perfil</Link></li>
          <li><SignOutButton /></li>
        </ul>
      </div> : null}
    </>
  );
}
