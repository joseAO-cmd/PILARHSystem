import { ActivityReportContent } from "@/components/registry/ActivityReportContent";

export const metadata = { title: "Reporte de actividad" };

export default async function ActivityReportPage({ params }: { params: Promise<{ activityId: string }> }) {
  const { activityId } = await params;
  return <ActivityReportContent activityId={activityId} />;
}
