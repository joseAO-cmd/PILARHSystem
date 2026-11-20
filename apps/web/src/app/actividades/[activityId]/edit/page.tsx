import { ActivitiesContent } from "@/components/registry/ActivitiesContent";

export const metadata = { title: "Editar actividad" };

export default async function EditActivityPage({ params }: { params: Promise<{ activityId: string }> }) {
  const { activityId } = await params;
  return <ActivitiesContent mode="edit" detailId={activityId} />;
}
