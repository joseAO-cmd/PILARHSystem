import { ConsultationContent } from "@/components/registry/ConsultationContent";

export const metadata = { title: "Agregar participante" };

export default function CreateParticipationPage() {
  return <ConsultationContent initialEntity="participations" title="Agregar participante" description="Busca la actividad en la que se integrará la persona; desde su detalle puedes agregar participantes y registrar asistencia." />;
}
