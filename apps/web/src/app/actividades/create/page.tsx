import { ActivitiesContent } from "@/components/registry/ActivitiesContent";

export const metadata = { title: "Registrar actividad" };

export default async function CreateActivityPage({ searchParams }: { searchParams: Promise<{ borrador?: string; persona?: string }> }) {
  const { borrador, persona } = await searchParams;
  return <ActivitiesContent mode="register" registrationDraftId={typeof borrador === "string" ? borrador : undefined} newPersonId={typeof persona === "string" ? persona : undefined} />;
}
