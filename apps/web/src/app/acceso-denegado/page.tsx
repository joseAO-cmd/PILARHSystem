import Link from "next/link";
import { Notice } from "@/components/ui/Notice";

export const metadata = { title: "Acceso no disponible" };

export default function AccessDeniedPage() {
  return (
    <section className="panel reserved-state">
      <p className="eyebrow">Permisos</p>
      <h1 className="page-title">No tienes acceso a esta sección</h1>
      <p className="page-description">Si crees que deberías tener acceso, solicita al administrador de tu ámbito que revise tus permisos.</p>
      <Notice title="Protección de datos">Las reglas de acceso limitarán cada solicitud al ámbito y a los registros autorizados de la cuenta.</Notice>
      <div className="action-row"><Link className="button button-secondary" href="/">Volver al inicio</Link></div>
    </section>
  );
}
