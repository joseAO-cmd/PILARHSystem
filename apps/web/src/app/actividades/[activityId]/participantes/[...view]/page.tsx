import { notFound } from "next/navigation";
import { PeopleContent } from "@/components/registry/PeopleContent";
import { ActivitiesContent } from "@/components/registry/ActivitiesContent";

export default async function ParticipationPage({ params }: { params: Promise<{ activityId: string; view: string[] }> }) {
  const { activityId, view: [mode, id, ...rest] } = await params;
  if (mode === "lista" && id === "persona-nueva" && !rest.length) return <PeopleContent mode="register" activityRosterId={activityId} />;
  if (rest.length || !((["nuevo", "lista"].includes(mode) && !id) || (["editar", "detalle"].includes(mode) && id))) notFound();
  return <ActivitiesContent detailId={activityId} participationView={mode} participationId={id} />;
}
