import Link from "next/link";
import { Notice } from "@/components/ui/Notice";

export const metadata = { title: "No se pudo completar la acción" };

export default function ErrorStatePage() {
  return (
    <section className="panel reserved-state">
      <p className="eyebrow">Estado del sistema</p>
      <h1 className="page-title">No se pudo completar la acción</h1>
      <p className="page-description">Vuelve a intentarlo. Si el problema continúa, contacta al administrador del sistema.</p>
      <Notice title="Estado no confirmado">Antes de repetir una acción, revisa si pudo completarse. Esta pantalla no muestra detalles internos del servidor.</Notice>
      <div className="action-row"><Link className="button button-primary" href="/">Volver al inicio</Link></div>
    </section>
  );
}
