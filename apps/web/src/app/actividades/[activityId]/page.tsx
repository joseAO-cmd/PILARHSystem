import { ActivitiesContent } from "@/components/registry/ActivitiesContent";

type ActivityPageProps = { params: Promise<{ activityId: string }> };

export async function generateMetadata({ params }: ActivityPageProps) {
  const { activityId } = await params;
  return { title: `Actividad · ${activityId}` };
}

export default async function ActivityDetailPage({ params }: ActivityPageProps) {
  const { activityId } = await params;
  return <ActivitiesContent mode="consult" detailId={activityId} />;
}
