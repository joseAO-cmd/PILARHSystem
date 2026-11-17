import { ActivityChooserContent } from "@/components/registry/ActivityChooserContent";

export const metadata = { title: "Reporte de asistencia" };

export default async function AttendanceReportPage({ searchParams }: { searchParams: Promise<{ activityId?: string }> }) {
  const { activityId } = await searchParams;
  return <ActivityChooserContent flow="attendance" initialActivityId={activityId} />;
}
