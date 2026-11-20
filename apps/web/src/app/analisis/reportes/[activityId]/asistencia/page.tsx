import { ActivityReportContent } from "@/components/registry/ActivityReportContent";

import { readReportFilters } from "@/lib/registry-api";

export const metadata = { title: "Reporte de asistencia" };

export default async function AttendanceReportPage({ params, searchParams }: { params: Promise<{ activityId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { activityId } = await params;
  return <ActivityReportContent activityId={activityId} filters={readReportFilters(await searchParams)} attendance />;
}
