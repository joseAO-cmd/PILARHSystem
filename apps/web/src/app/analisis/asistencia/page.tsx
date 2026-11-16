import { ConsultationContent } from "@/components/registry/ConsultationContent";

export const metadata = { title: "Reporte de asistencia" };

export default async function AttendanceReportPage({ searchParams }: { searchParams: Promise<{ activityId?: string }> }) {
  const { activityId } = await searchParams;
  return <ConsultationContent initialEntity="participations" initialActivityId={activityId} title="Reporte de asistencia" description="Consulta participaciones y asistencia por proyecto, período y ubicación; descarga resultados para el ámbito autorizado." />;
}
