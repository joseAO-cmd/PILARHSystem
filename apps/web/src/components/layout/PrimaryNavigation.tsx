"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const groups = ["Registro", "Consulta", "Análisis", "Administración"];

export function PrimaryNavigation() {
  const currentPath = usePathname();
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
          <li><Link className="nav-link" href="/login" aria-current={currentPath === "/login" ? "page" : undefined}>Iniciar sesión</Link></li>
        </ul>
      </div>
      <div>
        <p className="sidebar-label">Módulos</p>
        <ul className="nav-list" aria-label="Módulos disponibles tras autenticarse">
          {groups.map((group) => <li className="nav-soon" key={group}><span>{group}</span><small>Tras acceso</small></li>)}
        </ul>
      </div>
      <p className="sidebar-note">El rol y el ámbito se mostrarán después de validar la sesión.</p>
    </>
  );
}
