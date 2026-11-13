"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SignOutButton } from "./SignOutButton";
import { useAuthSession } from "./AuthSessionProvider";

const groups = ["Registro", "Consulta", "Análisis", "Administración"];

export function PrimaryNavigation() {
  const currentPath = usePathname();
  const { status, user } = useAuthSession();
  const authenticated = status === "authenticated";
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
          {authenticated ? (
            <li><Link className="nav-link" href="/perfil" aria-current={currentPath === "/perfil" ? "page" : undefined}>Perfil</Link></li>
          ) : (
            <li><Link className="nav-link" href="/login" aria-current={currentPath === "/login" ? "page" : undefined}>Iniciar sesión</Link></li>
          )}
          {authenticated && user.role === "administrador" ? <li><Link className="nav-link" href="/administracion/usuarios" aria-current={currentPath.startsWith("/administracion/usuarios") ? "page" : undefined}>Cuentas de usuario</Link></li> : null}
          {authenticated ? <li><SignOutButton /></li> : null}
        </ul>
      </div>
      <div>
        <p className="sidebar-label">Módulos previstos</p>
        <ul className="nav-list" aria-label="Módulos aún no disponibles">
          {groups.map((group) => <li className="nav-soon" key={group}><span>{group}</span><small>Próximamente</small></li>)}
        </ul>
      </div>
      <p className="sidebar-note">{authenticated ? `Sesión activa · ${user.area}` : "El rol y el ámbito sólo aparecen después de validar la sesión."}</p>
    </>
  );
}
