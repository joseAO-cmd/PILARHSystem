import Link from "next/link";
import { Notice } from "@/components/ui/Notice";

export const metadata = { title: "Perfil" };

export default function ProfilePage() {
  return (
    <section className="panel reserved-state">
      <p className="eyebrow">Cuenta</p>
      <h1 className="page-title">Perfil</h1>
      <Notice title="Perfil disponible tras el acceso">No se muestra información personal hasta validar la sesión.</Notice>
      <div className="action-row"><Link className="button button-secondary" href="/">Volver al inicio</Link></div>
    </section>
  );
}
