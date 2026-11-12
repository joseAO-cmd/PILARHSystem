import Link from "next/link";
import { Notice } from "@/components/ui/Notice";

export const metadata = { title: "Inicio de sesión" };

export default function LoginPage() {
  return (
    <section className="panel reserved-state">
      <p className="eyebrow">Acceso seguro</p>
      <h1 className="page-title">Inicio de sesión</h1>
      <p className="page-description">El formulario de acceso se habilitará en el Sprint 3, cuando estén listas las sesiones y las políticas de autorización.</p>
      <Notice title="Acceso aún no habilitado">Esta pantalla no solicita ni procesa credenciales durante el Sprint 2.</Notice>
      <div className="action-row"><Link className="button button-secondary" href="/">Volver al inicio</Link></div>
    </section>
  );
}
