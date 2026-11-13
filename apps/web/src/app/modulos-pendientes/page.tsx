import { Notice } from "@/components/ui/Notice";

export const metadata = { title: "Módulos pendientes" };

export default function ModulesPendingPage() {
  return (
    <section className="page-heading">
      <p className="eyebrow">PSDEL · Configuración pendiente</p>
      <h1 className="page-title">Módulos aún no habilitados</h1>
      <Notice title="Falta el contexto funcional de PSDEL">
        Los módulos de este ámbito se definirán cuando se entregue su contexto. Por ahora, puedes consultar tu perfil o cerrar sesión.
      </Notice>
    </section>
  );
}
